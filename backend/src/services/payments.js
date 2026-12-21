// Motor de pagamentos. Regra central: o status "approved" só entra no banco por applyGatewayPayment(),
// alimentada exclusivamente por dados lidos da API do Mercado Pago com a credencial do servidor.
import { env } from '../config/env.js';
import { many, one, query, transaction } from '../config/db.js';
import * as mp from '../integrations/mercadopago.js';
import { sendMail } from '../integrations/mailer.js';
import { AppError, notFound } from '../utils/index.js';
import { logger } from '../utils/logger.js';
import { assertStock, recordHistory, RESERVATION_MINUTES } from './orders.js';

const UUID = /^[0-9a-f-]{36}$/i;
const STATUS_MAP = {
  pending: 'awaiting_payment', in_process: 'awaiting_payment', authorized: 'awaiting_payment',
  approved: 'approved', rejected: 'rejected', cancelled: 'cancelled', refunded: 'refunded', charged_back: 'refunded',
};
const DAY = 86_400_000;

/**
 * Aplica ao banco o estado atual de um pagamento consultado no gateway. Idempotente: pode ser chamada
 * quantas vezes for (webhook repetido, polling, conciliação) sem duplicar venda nem baixa de estoque.
 */
export async function applyGatewayPayment(p, source = 'gateway') {
  const result = await transaction(async (db) => {
    const reference = String(p.external_reference ?? '');
    const order = UUID.test(reference) && await one('SELECT * FROM orders WHERE public_id = $1 FOR UPDATE', [reference], db);
    if (!order) return { ignored: true, reason: 'Pagamento sem pedido correspondente nesta loja' };

    const gatewayId = String(p.id);
    const row = await one('SELECT * FROM payments WHERE gateway_payment_id = $1', [gatewayId], db)
      ?? await one('SELECT * FROM payments WHERE attempt_key::text = $1 AND order_id = $2 AND gateway_payment_id IS NULL', [String(p.metadata?.attempt_key ?? ''), order.id], db)
      ?? await one('INSERT INTO payments (order_id, amount_cents) VALUES ($1, $2) RETURNING *', [order.id, Math.max(Math.round(p.transaction_amount * 100), 1)], db);

    const updatedAt = new Date(p.date_last_updated || p.date_created || Date.now());
    if (row.gateway_updated_at && updatedAt < row.gateway_updated_at) return { orderId: order.id, stale: true };

    const amount = Math.round(p.transaction_amount * 100);
    const disputed = p.status === 'in_mediation';
    const status = disputed ? (row.approved_at ? 'approved' : 'awaiting_payment') : STATUS_MAP[p.status];
    if (!status) throw new Error(`Status desconhecido do gateway: ${p.status}`);
    const pix = p.point_of_interaction?.transaction_data;
    await query(`UPDATE payments SET gateway_payment_id = $2, status = $3, gateway_status = $4, status_detail = $5, method = $6, method_type = $7,
        installments = $8, amount_cents = $9, refunded_cents = $10, pix_qr_code = $11, pix_qr_base64 = $12, ticket_url = $13, expires_at = $14,
        gateway_updated_at = $15, approved_at = COALESCE(approved_at, $16) WHERE id = $1`,
    [row.id, gatewayId, status, p.status, p.status_detail ?? null, p.payment_method_id ?? null, p.payment_type_id ?? null, p.installments ?? null, amount,
      Math.round((p.transaction_amount_refunded ?? 0) * 100), pix?.qr_code ?? null, pix?.qr_code_base64 ?? null,
      p.transaction_details?.external_resource_url ?? pix?.ticket_url ?? null, p.date_of_expiration ?? null, updatedAt,
      status === 'approved' ? p.date_approved ?? new Date() : null], db);

    const flags = [];
    if (disputed) flags.push(`Pagamento ${gatewayId} em disputa no Mercado Pago.`);
    if (p.status === 'charged_back') flags.push(`Pagamento ${gatewayId} sofreu chargeback.`);
    if (status === 'approved' && (amount !== order.total_cents || (p.currency_id && p.currency_id !== 'BRL'))) {
      flags.push(`Pagamento ${gatewayId} aprovado com valor diferente do pedido. Venda NÃO confirmada automaticamente.`);
    }
    if (order.payment_status === 'approved' && status === 'approved' && order.paid_at && row.status !== 'approved') flags.push(`Pagamento em duplicidade (${gatewayId}). Avalie o reembolso.`);

    const outcome = await refreshOrder(db, order, flags, source);
    return { orderId: order.id, ...outcome };
  });

  if (result.ignored) return result;
  if (result.becamePaid) {
    logger.info('payment.approved', { order: result.orderId, payment: String(p.id) });
    notifyPaid(result.orderId).catch((err) => logger.error('mail.order_paid', err));
  }
  return result;
}

/** Recalcula os status do pedido a partir de todos os seus pagamentos e dispara os efeitos da transição. */
async function refreshOrder(db, order, flags, source) {
  const payments = await many('SELECT * FROM payments WHERE order_id = $1 AND amount_cents = $2 ORDER BY created_at DESC, id DESC', [order.id, order.total_cents], db);
  const has = (s) => payments.find((p) => p.status === s);
  const lead = has('approved') ?? has('refunded') ?? has('awaiting_payment') ?? payments[0];
  const next = lead?.status ?? order.payment_status;
  const set = { payment_status: next, payment_method: lead?.method_type ?? order.payment_method };
  const becamePaid = next === 'approved' && order.status !== 'confirmed';
  const becameRefunded = next === 'refunded' && order.status !== 'refunded';

  if (becamePaid) {
    if (order.status === 'cancelled') flags.push('Pagamento confirmado depois do cancelamento do pedido. Entregue ou reembolse.');
    set.status = 'confirmed';
    set.paid_at = order.paid_at ?? lead.approved_at ?? new Date();
    set.reserved_until = null;
    set.fulfillment_status = 'awaiting_processing';
    const missing = await takeStock(db, order.id);
    if (missing.length) flags.push(`Estoque insuficiente na confirmação: ${missing.join(', ')}.`);
  } else if (becameRefunded) {
    set.status = 'refunded';
    set.paid_at = order.paid_at ?? lead.approved_at ?? new Date();
    set.reserved_until = null;
    if (['awaiting_processing', 'preparing'].includes(order.fulfillment_status)) {
      set.fulfillment_status = 'cancelled';
      await returnStock(db, order.id);
    } else flags.push('Reembolsado após o envio: ajuste o estoque manualmente quando o produto voltar.');
  } else if (next === 'awaiting_payment' && order.status === 'open') {
    // Mantém o estoque reservado até o vencimento do Pix/boleto ou o fim da análise do cartão.
    set.reserved_until = lead.expires_at ? new Date(new Date(lead.expires_at).getTime() + (lead.method_type === 'ticket' ? 3 * DAY : 10 * 60_000)) : new Date(Date.now() + 3 * DAY);
  }
  if (flags.length) set.needs_attention = [...new Set([...(order.needs_attention?.split('\n') ?? []), ...flags])].join('\n');

  // O carrinho é esvaziado uma única vez, quando o gateway aceita o pagamento.
  if (['pending', 'rejected', 'cancelled'].includes(order.payment_status) && ['awaiting_payment', 'approved'].includes(next)) {
    await query(`DELETE FROM cart_items ci USING carts c, order_items oi WHERE ci.cart_id = c.id AND c.user_id = $1 AND oi.order_id = $2
      AND ci.product_id = oi.product_id AND ci.variant_id IS NOT DISTINCT FROM oi.variant_id`, [order.user_id, order.id], db);
    await query('UPDATE carts SET coupon_id = NULL WHERE user_id = $1', [order.user_id], db);
  }

  const keys = Object.keys(set);
  await query(`UPDATE orders SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [order.id, ...Object.values(set)], db);
  for (const [kind, key] of [['payment', 'payment_status'], ['order', 'status'], ['fulfillment', 'fulfillment_status']]) {
    if (set[key] && set[key] !== order[key]) await recordHistory(db, order.id, kind, order[key], set[key], source, { note: kind === 'payment' ? lead?.status_detail : null });
  }
  return { status: next, becamePaid, becameRefunded };
}

async function lockItems(db, orderId) {
  const items = await many('SELECT * FROM order_items WHERE order_id = $1 AND product_id IS NOT NULL ORDER BY product_id, id', [orderId], db);
  await query('SELECT id FROM products WHERE id = ANY($1) ORDER BY id FOR UPDATE', [items.map((i) => i.product_id)], db);
  return items;
}
const stockTarget = (item) => (item.variant_id ? ['product_variants', item.variant_id] : ['products', item.product_id]);

async function takeStock(db, orderId) {
  const missing = [];
  for (const item of await lockItems(db, orderId)) {
    if (await one("SELECT 1 FROM inventory_movements WHERE order_item_id = $1 AND type = 'sale'", [item.id], db)) continue;
    const [table, targetId] = stockTarget(item);
    const { stock } = await one(`SELECT stock FROM ${table} WHERE id = $1 FOR UPDATE`, [targetId], db);
    const taken = Math.min(stock, item.quantity);
    if (taken < item.quantity) missing.push(`${item.product_name} (faltam ${item.quantity - taken})`);
    await query(`UPDATE ${table} SET stock = stock - $2 WHERE id = $1`, [targetId, taken], db);
    await query("INSERT INTO inventory_movements (product_id, variant_id, order_item_id, type, quantity, stock_after, note) VALUES ($1,$2,$3,'sale',$4,$5,$6)", [item.product_id, item.variant_id, item.id, -taken, stock - taken, `Pedido #${orderId}`], db);
  }
  return missing;
}

async function returnStock(db, orderId) {
  for (const item of await lockItems(db, orderId)) {
    const sale = await one("SELECT quantity FROM inventory_movements WHERE order_item_id = $1 AND type = 'sale' AND NOT EXISTS (SELECT 1 FROM inventory_movements WHERE order_item_id = $1 AND type = 'return')", [item.id], db);
    if (!sale || !sale.quantity) continue;
    const [table, targetId] = stockTarget(item);
    const { stock } = await one(`UPDATE ${table} SET stock = stock + $2 WHERE id = $1 RETURNING stock`, [targetId, -sale.quantity], db);
    await query("INSERT INTO inventory_movements (product_id, variant_id, order_item_id, type, quantity, stock_after, note) VALUES ($1,$2,$3,'return',$4,$5,$6)", [item.product_id, item.variant_id, item.id, -sale.quantity, stock, `Reembolso do pedido #${orderId}`], db);
  }
}

async function notifyPaid(orderId) {
  const o = await one('SELECT id, customer_name, customer_email, total_cents FROM orders WHERE id = $1', [orderId]);
  await sendMail({
    to: o.customer_email,
    subject: `Pagamento confirmado: pedido #${o.id}`,
    text: `Olá, ${o.customer_name.split(' ')[0]}!\n\nRecebemos a confirmação do pagamento do pedido #${o.id}, no valor de ${(o.total_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.\nAcompanhe em ${env.appUrl}/pedido/${o.id}\n\nModumax`,
  });
}

// ───────────── Pagamento iniciado pelo cliente ─────────────

const gatewayDate = (ms) => new Date(ms - 3 * 3_600_000).toISOString().replace('Z', '-03:00');

function buildBody(order, items, form, attemptKey) {
  const [first, ...rest] = order.customer_name.split(/\s+/);
  const body = {
    transaction_amount: order.total_cents / 100,           // sempre o valor do banco, nunca o do navegador
    description: `Pedido Modumax #${order.id}`,
    external_reference: order.public_id,
    statement_descriptor: 'MODUMAX',
    payment_method_id: form.payment_method_id,
    metadata: { attempt_key: attemptKey, order_id: order.id },
    payer: { email: form.payer?.email || order.customer_email, first_name: first, last_name: rest.join(' '), identification: form.payer?.identification?.number ? form.payer.identification : { type: 'CPF', number: order.customer_cpf } },
    additional_info: { items: items.map((i) => ({ id: i.sku, title: i.product_name, quantity: i.quantity, unit_price: i.unit_price_cents / 100 })) },
  };
  if (env.appUrl.startsWith('https://')) body.notification_url = `${env.appUrl}/api/webhooks/mercadopago?source_news=webhooks`;
  if (form.token) Object.assign(body, { token: form.token, installments: form.installments ?? 1, ...(form.issuer_id && { issuer_id: form.issuer_id }) });
  else if (form.payment_method_id === 'pix') body.date_of_expiration = gatewayDate(Date.now() + RESERVATION_MINUTES * 60_000);
  else {
    body.date_of_expiration = gatewayDate(Date.now() + 3 * DAY);
    body.payer.address = { zip_code: order.ship_cep, street_name: order.ship_street, street_number: order.ship_number, neighborhood: order.ship_district, city: order.ship_city, federal_unit: order.ship_state };
  }
  return body;
}

export async function payOrder(userId, orderId, form) {
  if (!mp.isConfigured()) throw new AppError(503, 'PAYMENTS_OFF', 'O pagamento online ainda não está disponível. Seu pedido ficou salvo.');
  const owned = await one('SELECT id FROM orders WHERE id = $1 AND user_id = $2', [orderId, userId]);
  if (!owned) throw notFound('Pedido');
  // Uma tentativa anterior sem resposta é conferida no gateway antes de abrir outra.
  if (await one("SELECT 1 FROM payments WHERE order_id = $1 AND gateway_payment_id IS NULL AND status = 'pending'", [orderId])) await reconcileOrder(orderId);

  const { order, items, attempt } = await transaction(async (db) => {
    const o = await one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId], db);
    if (o.payment_status === 'approved') throw new AppError(409, 'ALREADY_PAID', 'Este pedido já está pago.');
    if (o.status !== 'open') throw new AppError(409, 'ORDER_CLOSED', 'Este pedido foi encerrado. Refaça a compra pelo carrinho.');
    if (await one("SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('pending','awaiting_payment')", [orderId], db)) {
      throw new AppError(409, 'PAYMENT_IN_PROGRESS', 'Já existe um pagamento em andamento para este pedido.');
    }
    const lines = await many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [orderId], db);
    await assertStock(db, lines, orderId);
    await query('UPDATE orders SET reserved_until = now() + make_interval(mins => $2) WHERE id = $1', [orderId, RESERVATION_MINUTES], db);
    return { order: o, items: lines, attempt: await one('INSERT INTO payments (order_id, amount_cents, method) VALUES ($1,$2,$3) RETURNING *', [orderId, o.total_cents, form.payment_method_id], db) };
  });

  let created;
  try {
    created = await mp.createPayment(buildBody(order, items, form, attempt.attempt_key), attempt.attempt_key);
  } catch (err) {
    if (!(err instanceof mp.GatewayError)) throw err;
    logger.error('gateway.create_failed', err, { order: orderId, status: err.status, detail: err.body?.cause?.[0]?.code });
    if (err.uncertain) throw new AppError(502, 'GATEWAY_UNCERTAIN', 'Não recebemos a resposta do Mercado Pago. Estamos verificando seu pagamento; não pague novamente por enquanto.');
    await query("UPDATE payments SET status = 'cancelled', status_detail = $2 WHERE id = $1 AND gateway_payment_id IS NULL", [attempt.id, `gateway_${err.status}`]);
    throw new AppError(422, 'GATEWAY_REFUSED', err.status === 401 || err.status === 403 ? 'O pagamento está indisponível no momento. Fale com o atendimento.' : 'O Mercado Pago não aceitou os dados do pagamento. Confira e tente de novo.');
  }
  // Consulta independente: o que vale é o estado registrado no gateway.
  const confirmed = await mp.getPayment(created.id).catch(() => created);
  await applyGatewayPayment(confirmed);
}

/** Consulta no gateway todos os pagamentos ainda indefinidos do pedido. */
export async function reconcileOrder(orderId, { all = false } = {}) {
  const order = await one('SELECT id, public_id FROM orders WHERE id = $1', [orderId]);
  if (!order) throw notFound('Pedido');
  const rows = await many('SELECT * FROM payments WHERE order_id = $1', [orderId]);
  const ids = new Set(rows.filter((r) => r.gateway_payment_id && (all || r.status === 'awaiting_payment')).map((r) => r.gateway_payment_id));
  const unknown = rows.filter((r) => !r.gateway_payment_id && r.status === 'pending');
  if (unknown.length || all) for (const p of await mp.searchByReference(order.public_id)) ids.add(String(p.id));
  for (const id of ids) await applyGatewayPayment(await mp.getPayment(id));
  // Tentativa que nunca chegou ao gateway: libera uma nova após 2 minutos.
  if (unknown.length) await query("UPDATE payments SET status = 'cancelled', status_detail = 'not_created' WHERE order_id = $1 AND gateway_payment_id IS NULL AND status = 'pending' AND created_at < now() - interval '2 minutes'", [orderId]);
}

const lastSync = new Map();
/** Polling da página do pedido: no máximo uma consulta ao gateway a cada 8 s por pedido. Falha não quebra a página. */
export async function softSync(orderId) {
  if (!env.mp.accessToken || Date.now() - (lastSync.get(orderId) ?? 0) < 8000) return;
  if (lastSync.size > 5000) lastSync.clear();
  lastSync.set(orderId, Date.now());
  if (!await one("SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('pending','awaiting_payment')", [orderId])) return;
  await reconcileOrder(orderId).catch((err) => logger.warn('gateway.sync_failed', { order: orderId, message: err.message }));
}

/** Cancela no gateway os pagamentos pendentes (para trocar a forma de pagamento ou cancelar o pedido). */
export async function releasePending(orderId) {
  try {
    await reconcileOrder(orderId);
    for (const p of await many("SELECT gateway_payment_id AS id FROM payments WHERE order_id = $1 AND status = 'awaiting_payment'", [orderId])) {
      await mp.cancelPayment(p.id);
      await applyGatewayPayment(await mp.getPayment(p.id));
    }
  } catch (err) {
    if (!(err instanceof mp.GatewayError)) throw err;
    throw new AppError(502, 'GATEWAY_UNAVAILABLE', 'Não foi possível cancelar o pagamento pendente agora. Tente novamente em instantes.');
  }
  const o = await one("SELECT payment_status, EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('pending','awaiting_payment')) AS busy FROM orders WHERE id = $1", [orderId]);
  if (o.payment_status === 'approved') throw new AppError(409, 'ALREADY_PAID', 'O pagamento deste pedido acabou de ser confirmado.');
  if (o.busy) throw new AppError(409, 'PAYMENT_IN_PROGRESS', 'O pagamento ainda está sendo processado. Aguarde alguns minutos.');
}

export async function cancelOrder(orderId, { source, adminId = null, note = null }) {
  const current = await one('SELECT status FROM orders WHERE id = $1', [orderId]);
  if (!current) throw notFound('Pedido');
  if (current.status !== 'open') throw new AppError(409, 'ORDER_CLOSED', current.status === 'confirmed' ? 'Pedido pago: para cancelar, faça o reembolso.' : 'Este pedido já foi encerrado.');
  await releasePending(orderId);
  await transaction(async (db) => {
    const o = await one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId], db);
    if (o.status !== 'open' || await one("SELECT 1 FROM payments WHERE order_id = $1 AND status IN ('pending','awaiting_payment')", [orderId], db)) throw new AppError(409, 'ORDER_CLOSED', 'O pedido mudou de status. Atualize a página.');
    await query("UPDATE orders SET status = 'cancelled', payment_status = 'cancelled', fulfillment_status = 'cancelled', reserved_until = NULL WHERE id = $1", [orderId], db);
    await recordHistory(db, orderId, 'order', o.status, 'cancelled', source, { adminId, note });
  });
}

export async function refundOrder(orderId) {
  const p = await one("SELECT p.* FROM payments p JOIN orders o ON o.id = p.order_id WHERE order_id = $1 AND p.status = 'approved' ORDER BY p.approved_at DESC LIMIT 1", [orderId]);
  if (!p) throw new AppError(409, 'NOT_REFUNDABLE', 'Este pedido não tem pagamento aprovado para reembolsar.');
  try {
    await mp.refundPayment(p.gateway_payment_id, `refund-${p.attempt_key}`);
  } catch (err) {
    if (!(err instanceof mp.GatewayError)) throw err;
    logger.error('gateway.refund_failed', err, { order: orderId });
    throw new AppError(502, 'GATEWAY_REFUSED', `O Mercado Pago não concluiu o reembolso: ${err.message}`);
  }
  await applyGatewayPayment(await mp.getPayment(p.gateway_payment_id));
}

// ───────────── Webhooks ─────────────

/** Recebe uma notificação já autenticada. Retorna o status gravado em webhook_events. */
export async function handleWebhook({ topic, resourceId, eventKey, payload }) {
  const event = await one(`INSERT INTO webhook_events (event_key, topic, resource_id, payload) VALUES ($1,$2,$3,$4)
    ON CONFLICT (gateway, event_key) DO UPDATE SET attempts = webhook_events.attempts + 1 RETURNING *`, [eventKey, topic, resourceId, payload]);
  if (['processed', 'ignored'].includes(event.status)) return 'duplicate';

  const finish = (status, error = null, orderId = null) => query('UPDATE webhook_events SET status = $2, error = $3, order_id = COALESCE($4, order_id), processed_at = now() WHERE id = $1', [event.id, status, error, orderId]);
  if (topic !== 'payment') { await finish('ignored', 'Tópico não utilizado'); return 'ignored'; }
  try {
    const result = await applyGatewayPayment(await mp.getPayment(resourceId));
    await finish(result.ignored ? 'ignored' : 'processed', result.reason ?? null, result.orderId ?? null);
    return result.ignored ? 'ignored' : 'processed';
  } catch (err) {
    if (err instanceof mp.GatewayError && err.status === 404) { await finish('ignored', 'Pagamento inexistente no gateway'); return 'ignored'; }
    await finish('failed', err.message);
    throw err;   // resposta 500: o Mercado Pago reenvia a notificação
  }
}

// ───────────── Rotina periódica ─────────────

/** Rede de segurança para webhooks perdidos e limpeza de tentativas abandonadas. */
export async function maintenance() {
  if (env.mp.accessToken) {
    const rows = await many(`SELECT DISTINCT o.id FROM orders o JOIN payments p ON p.order_id = o.id
      WHERE p.status IN ('pending','awaiting_payment') AND p.created_at > now() - interval '10 days' ORDER BY o.id DESC LIMIT 50`);
    for (const { id } of rows) await reconcileOrder(id).catch((err) => logger.warn('gateway.sync_failed', { order: id, message: err.message }));
  }
  const expired = await many(`UPDATE orders o SET status = 'cancelled', payment_status = 'cancelled', fulfillment_status = 'cancelled', reserved_until = NULL
    WHERE status = 'open' AND created_at < now() - interval '48 hours' AND COALESCE(reserved_until, created_at) < now()
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('pending','awaiting_payment')) RETURNING id`);
  for (const { id } of expired) await recordHistory(undefined, id, 'order', 'open', 'cancelled', 'system', { note: 'Checkout abandonado' });
  await query('DELETE FROM sessions WHERE expires_at < now()');
  await query("DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '1 day'");
  await query("DELETE FROM carts WHERE user_id IS NULL AND updated_at < now() - interval '60 days'");
}
