import { many, one, query, transaction } from '../config/db.js';
import { AppError, notFound } from '../utils/index.js';
import { cartLines, evaluateCoupon } from './cart.js';
import { quoteShipping } from './shipping.js';

export const RESERVATION_MINUTES = 30;

export const recordHistory = (db, orderId, kind, from, to, source, { adminId = null, note = null } = {}) =>
  query('INSERT INTO order_status_history (order_id, kind, from_value, to_value, source, admin_id, note) VALUES ($1,$2,$3,$4,$5,$6,$7)', [orderId, kind, from, to, source, adminId, note], db);

/**
 * Trava os produtos (sempre na mesma ordem, para não haver deadlock) e confere o saldo real,
 * descontando reservas de outros checkouts em andamento.
 */
export async function assertStock(db, lines, ignoreOrderId = 0) {
  const ids = [...new Set(lines.map((l) => l.product_id))].filter(Boolean).sort((a, b) => a - b);
  await query('SELECT id FROM products WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids], db);
  for (const line of lines) {
    const row = await one(`SELECT (COALESCE(v.stock, p.stock) - COALESCE((SELECT sum(r.quantity) FROM active_reservations r
        WHERE r.product_id = p.id AND r.variant_id IS NOT DISTINCT FROM v.id AND r.order_id <> $3), 0))::int AS available
      FROM products p LEFT JOIN product_variants v ON v.id = $2 AND v.product_id = p.id AND v.active
      WHERE p.id = $1 AND p.status = 'active' AND ($2::bigint IS NULL OR v.id IS NOT NULL)`, [line.product_id, line.variant_id, ignoreOrderId], db);
    if (!row || row.available < line.quantity) {
      const left = Math.max(row?.available ?? 0, 0);
      throw new AppError(409, 'OUT_OF_STOCK', `${line.name ?? line.product_name}: ${left ? `restam apenas ${left} em estoque` : 'sem estoque no momento'}.`, { product_id: line.product_id, available: left });
    }
  }
}

/** Cria uma TENTATIVA de compra (status "open"). Só o gateway pode transformá-la em venda. */
export async function createOrder(user, input) {
  const existing = () => one('SELECT id FROM orders WHERE user_id = $1 AND checkout_key = $2', [user.id, input.checkout_key]);
  const repeated = await existing();
  if (repeated) return repeated.id;

  try {
    return await transaction(async (db) => {
      const cart = await one('SELECT * FROM carts WHERE user_id = $1 FOR UPDATE', [user.id], db);

      // Um novo checkout substitui tentativas anteriores do mesmo cliente que não têm pagamento em curso.
      const replaced = await many(`UPDATE orders o SET status = 'cancelled', payment_status = 'cancelled', fulfillment_status = 'cancelled', reserved_until = NULL
        WHERE user_id = $1 AND status = 'open' AND payment_status <> 'awaiting_payment'
          AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('pending','awaiting_payment')) RETURNING id`, [user.id], db);
      for (const { id } of replaced) await recordHistory(db, id, 'order', 'open', 'cancelled', 'system', { note: 'Substituído por um novo checkout do cliente' });

      const lines = await cartLines(cart?.id, user.id, db);
      if (!lines.length) throw new AppError(422, 'EMPTY_CART', 'Seu carrinho está vazio.');
      const variantIssue = lines.find((l) => l.available < l.quantity);
      if (variantIssue) throw new AppError(409, 'OUT_OF_STOCK', `${variantIssue.name}: ${variantIssue.available ? `restam apenas ${variantIssue.available} em estoque` : 'indisponível no momento'}.`, { product_id: variantIssue.product_id, available: variantIssue.available });
      await assertStock(db, lines);

      const subtotal = lines.reduce((s, l) => s + l.unit_price_cents * l.quantity, 0);
      const coupon = await evaluateCoupon(cart.coupon_id, subtotal, { db, lock: true, userId: user.id });
      if (coupon && !coupon.valid) throw new AppError(409, 'COUPON_INVALID', coupon.message);
      const shipping = await quoteShipping(input.address.cep, lines.reduce((s, l) => s + l.weight_kg * l.quantity, 0));
      if (shipping.state !== input.address.state) throw new AppError(422, 'CEP_STATE', 'O CEP informado não pertence ao estado selecionado.', { fields: { 'address.state': 'Não corresponde ao CEP.' } });
      const discount = coupon?.discount_cents ?? 0;
      const total = subtotal - discount + shipping.cents;
      if (total !== input.expected_total_cents) throw new AppError(409, 'PRICE_CHANGED', 'Os valores foram atualizados. Revise o pedido antes de pagar.', { total_cents: total });

      const a = input.address;
      const c = input.customer;
      const order = await one(`INSERT INTO orders (user_id, checkout_key, customer_name, customer_email, customer_phone, customer_cpf,
          ship_cep, ship_street, ship_number, ship_complement, ship_district, ship_city, ship_state, shipping_service, shipping_days,
          subtotal_cents, discount_cents, shipping_cents, total_cents, coupon_id, coupon_code, reserved_until)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21, now() + make_interval(mins => $22)) RETURNING id`,
      [user.id, input.checkout_key, c.name, user.email, c.phone, c.cpf, a.cep, a.street, a.number, a.complement || null, a.district, a.city, a.state,
        shipping.service, shipping.days, subtotal, discount, shipping.cents, total, coupon ? cart.coupon_id : null, coupon?.code ?? null, RESERVATION_MINUTES], db);
      for (const l of lines) {
        await query(`INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, image_url, quantity, unit_price_cents, original_price_cents)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [order.id, l.product_id, l.variant_id, l.name, l.variant_name, l.sku, l.image_url, l.quantity, l.unit_price_cents, l.original_price_cents], db);
      }
      await recordHistory(db, order.id, 'order', null, 'open', 'customer', { note: 'Checkout iniciado' });
      await query('UPDATE users SET phone = COALESCE(phone, $2), cpf = COALESCE(cpf, $3) WHERE id = $1', [user.id, c.phone, c.cpf], db);
      if (input.save_address) {
        await query(`INSERT INTO addresses (user_id, cep, street, number, complement, district, city, state, is_default)
          SELECT $1,$2,$3,$4,$5,$6,$7,$8, NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = $1)
          WHERE NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = $1 AND cep = $2 AND number = $4 AND complement IS NOT DISTINCT FROM $5)`,
        [user.id, a.cep, a.street, a.number, a.complement || null, a.district, a.city, a.state], db);
      }
      return order.id;
    });
  } catch (err) {
    // Clique duplo: a segunda requisição recebe o pedido criado pela primeira.
    if (err.code === '23505') { const row = await existing(); if (row) return row.id; }
    throw err;
  }
}

export async function getOrder(id, { userId, admin = false } = {}) {
  const order = await one(`SELECT * FROM orders WHERE id = $1 ${admin ? '' : 'AND user_id = $2'}`, admin ? [id] : [id, userId]);
  if (!order) throw notFound('Pedido');
  const [items, payments, history] = await Promise.all([
    many('SELECT oi.*, p.slug FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE order_id = $1 ORDER BY oi.id', [id]),
    many('SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC, id DESC', [id]),
    many(`SELECT h.kind, h.from_value, h.to_value, h.source, h.note, h.created_at, a.name AS admin_name FROM order_status_history h
          LEFT JOIN admin_users a ON a.id = h.admin_id WHERE order_id = $1 ORDER BY h.created_at, h.id`, [id]),
  ]);
  if (admin) {
    const webhooks = await many('SELECT id, topic, resource_id, status, attempts, error, received_at, processed_at FROM webhook_events WHERE order_id = $1 ORDER BY received_at DESC LIMIT 30', [id]);
    return { ...order, items, payments, history, webhooks };
  }
  const { needs_attention: _n, checkout_key: _k, public_id: _p, ...visible } = order;
  const current = payments[0] ?? null;
  return {
    ...visible, items,
    payment: current && {
      id: current.gateway_payment_id, status: current.status, status_detail: current.status_detail, method: current.method, method_type: current.method_type,
      installments: current.installments, pix_qr_code: current.pix_qr_code, pix_qr_base64: current.pix_qr_base64, ticket_url: current.ticket_url, expires_at: current.expires_at,
    },
    history: history.filter((h) => h.kind !== 'order').map(({ kind, to_value, created_at }) => ({ kind, to_value, created_at })),
  };
}

export const listUserOrders = (userId) => many(`SELECT o.id, o.created_at, o.total_cents, o.status, o.payment_status, o.fulfillment_status, o.tracking_code,
    (SELECT json_agg(json_build_object('name', product_name, 'image_url', image_url, 'quantity', quantity) ORDER BY id) FROM order_items WHERE order_id = o.id) AS items
  FROM orders o WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [userId]);
