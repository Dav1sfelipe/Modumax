import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boot } from './helper.js';

const t = await boot();
const dbOrder = (id) => t.one('SELECT * FROM orders WHERE id = $1', [id]);

test('o pedido nasce confirmado, a pagar na entrega, baixa o estoque e esvazia o carrinho', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p, 2);
  assert.deepEqual([o.status, o.fulfillment_status, o.paid_at], ['confirmed', 'awaiting_processing', null]);
  assert.equal(o.total_cents, 200000 + 5000 + 20 * 100);
  assert.equal(await t.stockOf(p.id), 3);
  assert.equal((await c.get('/api/cart')).data.count, 0);
  assert.equal('checkout_key' in o, false);
  const viewer = await t.admin('viewer');
  assert.equal((await viewer.get(`/api/admin/orders?view=receivable&q=${o.id}`)).data.total, 1);
});

test('clique duplo em confirmar gera um único pedido e uma única baixa', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  await c.post('/api/cart/items', { product_id: p.id });
  const body = t.checkoutBody(106000);
  const r = await Promise.all([1, 2, 3, 4].map(() => c.post('/api/checkout/orders', body)));
  assert.deepEqual(r.map((x) => x.status), [201, 201, 201, 201]);
  assert.equal(new Set(r.map((x) => x.data.order.id)).size, 1);
  assert.equal(await t.stockOf(p.id), 4);
});

test('variação: o estoque baixa e volta na cor escolhida', async () => {
  const p = await t.product({ stock: 0 });
  const v = await t.one("INSERT INTO product_variants (product_id, name, stock) VALUES ($1,'Azul',3) RETURNING id", [p.id]);
  const stock = async () => (await t.one('SELECT stock FROM product_variants WHERE id = $1', [v.id])).stock;
  const c = await t.customer();
  await c.post('/api/cart/items', { product_id: p.id, variant_id: v.id, quantity: 2 });
  const o = (await c.post('/api/checkout/orders', t.checkoutBody(207000))).data.order;
  assert.equal(await stock(), 1);
  await c.post(`/api/orders/${o.id}/cancel`);
  assert.deepEqual([await stock(), await t.stockOf(p.id)], [3, 0]);
});

test('cliente cancela antes do preparo; o estoque volta uma única vez', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p, 2);
  const r = await Promise.all([1, 2, 3].map(() => c.post(`/api/orders/${o.id}/cancel`)));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409]);
  assert.equal(await t.stockOf(p.id), 5);
  const m = await t.admin('manager');
  assert.equal((await m.post(`/api/admin/orders/${o.id}/payment`, { received: true })).status, 409);
  assert.equal((await m.patch(`/api/admin/orders/${o.id}/fulfillment`, { fulfillment_status: 'shipped' })).status, 409);
});

test('depois do início do preparo só a equipe cancela', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p);
  const m = await t.admin('manager');
  const sent = (await m.patch(`/api/admin/orders/${o.id}/fulfillment`, { fulfillment_status: 'shipped', tracking_code: 'BR123' })).data.order;
  assert.equal(sent.fulfillment_status, 'shipped');
  assert.equal((await c.get(`/api/orders/${o.id}`)).data.order.tracking_code, 'BR123');
  assert.equal((await c.post(`/api/orders/${o.id}/cancel`)).data.error.code, 'ORDER_IN_PROGRESS');
  assert.equal((await c.del('/api/account', { current_password: 'senha1234' })).data.error.code, 'ORDERS_OPEN');
  assert.equal((await m.post(`/api/admin/orders/${o.id}/cancel`)).data.order.status, 'cancelled');
  assert.equal(await t.stockOf(p.id), 5);
});

test('pagamento recebido: só a equipe registra, pode desfazer e reflete nos indicadores', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  const m = await t.admin('manager');
  const totals = async () => (await m.get('/api/admin/dashboard')).data.totals;
  const before = await totals();
  assert.equal((await c.post(`/api/admin/orders/${o.id}/payment`, { received: true })).status, 401);
  assert.equal((await (await t.admin('viewer')).post(`/api/admin/orders/${o.id}/payment`, { received: true })).status, 403);
  const paid = (await m.post(`/api/admin/orders/${o.id}/payment`, { received: true })).data.order;
  assert.ok(paid.paid_at);
  assert.equal(paid.history.at(-1).to_value, 'received');
  const after = await totals();
  assert.equal(after.received_cents - before.received_cents, o.total_cents);
  assert.equal(before.receivable_cents - after.receivable_cents, o.total_cents);
  assert.equal((await m.post(`/api/admin/orders/${o.id}/payment`, { received: false })).data.order.paid_at, null);
  assert.deepEqual(await totals(), before);
  assert.equal((await dbOrder(o.id)).status, 'confirmed');
});

test('pedido de outro cliente é invisível e as rotas de pagamento online não existem mais', async () => {
  const c = await t.customer();
  const o = await t.order(c, await t.product());
  const other = await t.customer();
  assert.equal((await other.get(`/api/orders/${o.id}`)).status, 404);
  assert.equal((await other.post(`/api/orders/${o.id}/cancel`)).status, 404);
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, {})).status, 404);
  assert.equal((await c.get('/api/checkout/config')).status, 404);
  assert.equal((await c.post('/api/webhooks/mercadopago')).status, 404);
  assert.equal((await t.one("SELECT to_regclass('payments') AS x")).x, null);
});

test('exclusão da conta mantém a compra entregue e anonimiza a cancelada', async () => {
  const c = await t.customer();
  const kept = await t.order(c, await t.product());
  const gone = await t.order(c, await t.product());
  await c.post(`/api/orders/${gone.id}/cancel`);
  await (await t.admin('manager')).patch(`/api/admin/orders/${kept.id}/fulfillment`, { fulfillment_status: 'delivered' });
  assert.equal((await c.del('/api/account', { current_password: 'senha1234' })).status, 200);
  assert.equal((await dbOrder(kept.id)).customer_name, 'Ana Teste');
  assert.equal((await dbOrder(gone.id)).customer_name, 'Anonimizado');
});
