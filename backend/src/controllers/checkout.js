import { one } from '../config/db.js';
import { cancelOrder, createOrder, getOrder } from '../services/orders.js';
import { notFound } from '../utils/index.js';

const ownOrder = async (req) => {
  const { id } = req.valid.params;
  if (!await one('SELECT 1 FROM orders WHERE id = $1 AND user_id = $2', [id, req.user.id])) throw notFound('Pedido');
  return id;
};
const send = async (req, res, id, status = 200) => res.status(status).json({ order: await getOrder(id, { userId: req.user.id }) });

export const create = async (req, res) => send(req, res, await createOrder(req.user, req.valid.body), 201);
export const show = async (req, res) => send(req, res, await ownOrder(req));
export async function cancel(req, res) {
  const id = await ownOrder(req);
  await cancelOrder(id, { source: 'customer', note: 'Cancelado pelo cliente' });
  await send(req, res, id);
}
