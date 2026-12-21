import { env } from '../config/env.js';
import { one } from '../config/db.js';
import { isConfigured, verifySignature } from '../integrations/mercadopago.js';
import { createOrder, getOrder } from '../services/orders.js';
import { cancelOrder, handleWebhook, payOrder, releasePending, softSync } from '../services/payments.js';
import { AppError, notFound } from '../utils/index.js';
import { logger } from '../utils/logger.js';

const ownOrder = async (req) => {
  const { id } = req.valid.params;
  if (!await one('SELECT 1 FROM orders WHERE id = $1 AND user_id = $2', [id, req.user.id])) throw notFound('Pedido');
  return id;
};
const send = async (req, res, id, status = 200) => res.status(status).json({ order: await getOrder(id, { userId: req.user.id }) });

/** Só a public key vai ao navegador: ela existe para isso. O access token nunca sai do servidor. */
export const paymentConfig = (_req, res) => res.json({ enabled: isConfigured(), public_key: isConfigured() ? env.mp.publicKey : null });

export const create = async (req, res) => send(req, res, await createOrder(req.user, req.valid.body), 201);

export async function show(req, res) {
  const id = await ownOrder(req);
  await softSync(id);
  await send(req, res, id);
}

export async function pay(req, res) {
  const id = await ownOrder(req);
  await payOrder(req.user.id, id, req.valid.body);
  await send(req, res, id);
}

export async function changePayment(req, res) {
  const id = await ownOrder(req);
  await releasePending(id);
  await send(req, res, id);
}

export async function cancel(req, res) {
  const id = await ownOrder(req);
  await cancelOrder(id, { source: 'customer', note: 'Cancelado pelo cliente' });
  await send(req, res, id);
}

/**
 * Webhook do Mercado Pago. O corpo é tratado só como aviso: o id assinado (query string) é
 * consultado na API do gateway, e é essa resposta que atualiza o pedido.
 */
export async function mercadoPagoWebhook(req, res) {
  if (!env.mp.webhookSecret) {
    logger.error('webhook.no_secret', new Error('MP_WEBHOOK_SECRET ausente: notificação recusada'));
    throw new AppError(503, 'WEBHOOK_OFF', 'Webhook não configurado.');
  }
  const single = (v) => (typeof v === 'string' ? v : undefined);
  const dataId = single(req.query['data.id']);
  const requestId = req.get('x-request-id');
  if (!dataId || !/^[\w-]{1,64}$/.test(dataId) || !verifySignature({ signature: req.get('x-signature'), requestId, dataId })) {
    logger.warn('webhook.invalid_signature', { ip: req.ip });
    throw new AppError(401, 'BAD_SIGNATURE', 'Assinatura inválida.');
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const topic = single(body.type) ?? single(req.query.type) ?? 'unknown';
  const action = single(body.action) ?? '';
  const result = await handleWebhook({
    topic: topic.slice(0, 60), resourceId: dataId,
    eventKey: `${topic}:${dataId}:${action}:${body.id ?? requestId ?? ''}`.slice(0, 250),
    payload: { id: body.id, type: topic, action, live_mode: body.live_mode, date_created: body.date_created, data: { id: dataId } },
  });
  logger.info('webhook.received', { topic, resource: dataId, result });
  res.json({ result });
}
