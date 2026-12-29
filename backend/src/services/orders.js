import { many, one, query, transaction } from '../config/db.js';
import { env } from '../config/env.js';
import { sendMail } from '../integrations/mailer.js';
import { logger } from '../utils/logger.js';
import { AppError, notFound } from '../utils/index.js';
import { cartLines, evaluateCoupon } from './cart.js';
import { quoteShipping } from './shipping.js';

export const recordHistory = (db, orderId, kind, from, to, source, { adminId = null, note = null } = {}) =>
  query('INSERT INTO order_status_history (order_id, kind, from_value, to_value, source, admin_id, note) VALUES ($1,$2,$3,$4,$5,$6,$7)', [orderId, kind, from, to, source, adminId, note], db);

/** Trava os produtos sempre na mesma ordem, para dois pedidos simultâneos não entrarem em deadlock. */
const lockProducts = (db, items) => query('SELECT id FROM products WHERE id = ANY($1) ORDER BY id FOR UPDATE', [[...new Set(items.map((i) => i.product_id).filter(Boolean))].sort((a, b) => a - b)], db);
const stockTarget = (item) => (item.variant_id ? ['product_variants', item.variant_id] : ['products', item.product_id]);

/** Baixa (sale) ou devolve (return) o estoque de um item. O banco garante uma única vez por item. */
async function moveStock(db, orderId, item, type) {
  const [table, targetId] = stockTarget(item);
  const delta = type === 'sale' ? -item.quantity : item.quantity;
  const row = await one(`UPDATE ${table} SET stock = stock + $2 WHERE id = $1 RETURNING stock`, [targetId, delta], db);
  await query('INSERT INTO inventory_movements (product_id, variant_id, order_item_id, type, quantity, stock_after, note) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [item.product_id, item.variant_id, item.id, type, delta, row.stock, `${type === 'sale' ? 'Pedido' : 'Cancelamento do pedido'} #${orderId}`], db);
}

/** Registra o pedido já confirmado e baixa o estoque. O pagamento é feito pessoalmente, na entrega. */
export async function createOrder(user, input) {
  const existing = (db) => one('SELECT id FROM orders WHERE user_id = $1 AND checkout_key = $2', [user.id, input.checkout_key], db);
  const repeated = await existing();
  if (repeated) return repeated.id;

  let created = false;
  const id = await transaction(async (db) => {
    const cart = await one('SELECT * FROM carts WHERE user_id = $1 FOR UPDATE', [user.id], db);
    // Clique duplo: a segunda requisição espera a trava acima e recebe o pedido criado pela primeira.
    const twin = await existing(db);
    if (twin) return twin.id;

    const inCart = await cartLines(cart?.id, db);
    await lockProducts(db, inCart);
    // Relê depois da trava, com o saldo que nenhum outro pedido pode mais alterar.
    const lines = await cartLines(cart?.id, db);
    if (!lines.length) throw new AppError(422, 'EMPTY_CART', 'Seu carrinho está vazio.');
    const variantIssue = lines.find((l) => l.available < l.quantity);
    if (variantIssue) throw new AppError(409, 'OUT_OF_STOCK', `${variantIssue.name}: ${variantIssue.available ? `restam apenas ${variantIssue.available} em estoque` : 'indisponível no momento'}.`, { product_id: variantIssue.product_id, available: variantIssue.available });

    const subtotal = lines.reduce((s, l) => s + l.unit_price_cents * l.quantity, 0);
    const coupon = await evaluateCoupon(cart.coupon_id, subtotal, { db, lock: true });
    if (coupon && !coupon.valid) throw new AppError(409, 'COUPON_INVALID', coupon.message);
    const shipping = await quoteShipping(input.address.cep, lines.reduce((s, l) => s + l.weight_kg * l.quantity, 0));
    if (shipping.state !== input.address.state) throw new AppError(422, 'CEP_STATE', 'O CEP informado não pertence ao estado selecionado.', { fields: { 'address.state': 'Não corresponde ao CEP.' } });
    const discount = coupon?.discount_cents ?? 0;
    const total = subtotal - discount + shipping.cents;
    if (total !== input.expected_total_cents) throw new AppError(409, 'PRICE_CHANGED', 'Os valores foram atualizados. Revise o pedido antes de confirmar.', { total_cents: total });

    const a = input.address;
    const c = input.customer;
    const order = await one(`INSERT INTO orders (user_id, checkout_key, customer_name, customer_email, customer_phone, customer_cpf,
        ship_cep, ship_street, ship_number, ship_complement, ship_district, ship_city, ship_state, shipping_service, shipping_days,
        subtotal_cents, discount_cents, shipping_cents, total_cents, coupon_id, coupon_code)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id`,
    [user.id, input.checkout_key, c.name, user.email, c.phone, c.cpf, a.cep, a.street, a.number, a.complement || null, a.district, a.city, a.state,
      shipping.service, shipping.days, subtotal, discount, shipping.cents, total, coupon ? cart.coupon_id : null, coupon?.code ?? null], db);
    for (const l of lines) {
      const item = await one(`INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, image_url, quantity, unit_price_cents, original_price_cents)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [order.id, l.product_id, l.variant_id, l.name, l.variant_name, l.sku, l.image_url, l.quantity, l.unit_price_cents, l.original_price_cents], db);
      await moveStock(db, order.id, item, 'sale');
    }
    await recordHistory(db, order.id, 'order', null, 'confirmed', 'customer');
    await query('DELETE FROM cart_items WHERE cart_id = $1', [cart.id], db);
    await query('UPDATE carts SET coupon_id = NULL WHERE id = $1', [cart.id], db);
    await query('UPDATE users SET phone = COALESCE(phone, $2), cpf = COALESCE(cpf, $3) WHERE id = $1', [user.id, c.phone, c.cpf], db);
    if (input.save_address) {
      await query(`INSERT INTO addresses (user_id, cep, street, number, complement, district, city, state, is_default)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8, NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = $1)
        WHERE NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = $1 AND cep = $2 AND number = $4 AND complement IS NOT DISTINCT FROM $5)`,
      [user.id, a.cep, a.street, a.number, a.complement || null, a.district, a.city, a.state], db);
    }
    created = true;
    return order.id;
  });
  if (created) notifyCreated(id).catch((err) => logger.error('mail.order_created', err));
  return id;
}

async function notifyCreated(orderId) {
  const o = await one('SELECT id, customer_name, customer_email, total_cents FROM orders WHERE id = $1', [orderId]);
  await sendMail({
    to: o.customer_email,
    subject: `Pedido #${o.id} confirmado`,
    text: `Olá, ${o.customer_name.split(' ')[0]}!\n\nRecebemos o pedido #${o.id}. O total de ${(o.total_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} é pago pessoalmente, na entrega.\nAcompanhe em ${env.appUrl}/pedido/${o.id}\n\nModumax`,
  });
}

/** O cliente cancela enquanto o pedido não começou a ser preparado; a equipe, a qualquer momento. O estoque volta. */
export async function cancelOrder(orderId, { source, adminId = null, note = null }) {
  await transaction(async (db) => {
    const o = await one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId], db);
    if (!o) throw notFound('Pedido');
    if (o.status === 'cancelled') throw new AppError(409, 'ORDER_CLOSED', 'Este pedido já foi cancelado.');
    if (source === 'customer' && (o.fulfillment_status !== 'awaiting_processing' || o.paid_at)) throw new AppError(409, 'ORDER_IN_PROGRESS', 'Este pedido já está em andamento. Fale com o atendimento para cancelar.');
    await query("UPDATE orders SET status = 'cancelled', fulfillment_status = 'cancelled' WHERE id = $1", [orderId], db);
    const items = await many('SELECT * FROM order_items WHERE order_id = $1 AND product_id IS NOT NULL ORDER BY product_id, id', [orderId], db);
    await lockProducts(db, items);
    for (const item of items) if (await one("SELECT 1 FROM inventory_movements WHERE order_item_id = $1 AND type = 'sale'", [item.id], db)) await moveStock(db, orderId, item, 'return');
    await recordHistory(db, orderId, 'order', o.status, 'cancelled', source, { adminId, note });
  });
}

/** A equipe registra (ou desfaz) o recebimento do pagamento feito pessoalmente. */
export async function setPaid(orderId, received, adminId) {
  await transaction(async (db) => {
    const o = await one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId], db);
    if (!o) throw notFound('Pedido');
    if (o.status === 'cancelled') throw new AppError(409, 'ORDER_CLOSED', 'Este pedido foi cancelado.');
    if (Boolean(o.paid_at) === received) return;
    await query('UPDATE orders SET paid_at = CASE WHEN $2 THEN now() END WHERE id = $1', [orderId, received], db);
    await recordHistory(db, orderId, 'payment', o.paid_at ? 'received' : 'pending', received ? 'received' : 'pending', 'admin', { adminId });
  });
}

export async function getOrder(id, { userId, admin = false } = {}) {
  const order = await one(`SELECT * FROM orders WHERE id = $1 ${admin ? '' : 'AND user_id = $2'}`, admin ? [id] : [id, userId]);
  if (!order) throw notFound('Pedido');
  const [items, history] = await Promise.all([
    many('SELECT oi.*, p.slug FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE order_id = $1 ORDER BY oi.id', [id]),
    many(`SELECT h.kind, h.from_value, h.to_value, h.source, h.note, h.created_at, a.name AS admin_name FROM order_status_history h
          LEFT JOIN admin_users a ON a.id = h.admin_id WHERE order_id = $1 ORDER BY h.created_at, h.id`, [id]),
  ]);
  if (admin) return { ...order, items, history };
  const { checkout_key: _k, ...visible } = order;
  return { ...visible, items, history: history.map(({ kind, to_value, created_at }) => ({ kind, to_value, created_at })) };
}

export const listUserOrders = (userId) => many(`SELECT o.id, o.created_at, o.total_cents, o.status, o.paid_at, o.fulfillment_status, o.tracking_code,
    (SELECT json_agg(json_build_object('name', product_name, 'image_url', image_url, 'quantity', quantity) ORDER BY id) FROM order_items WHERE order_id = o.id) AS items
  FROM orders o WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [userId]);
