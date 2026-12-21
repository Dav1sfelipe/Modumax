import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boot } from './helper.js';

const t = await boot();
const card = (token = 'APRO') => ({ payment_method_id: 'visa', token, installments: 1, issuer_id: '25', payer: { email: 'x@teste.dev', identification: { type: 'CPF', number: '52998224725' } } });
const dbOrder = (id) => t.one('SELECT * FROM orders WHERE id = $1', [id]);

test('iniciar o checkout não é venda e não baixa estoque', async () => {
  const p = await t.product({ stock: 5 });
  const o = await t.order(await t.customer(), p, 2);
  assert.equal(o.status, 'open');
  assert.equal(o.payment_status, 'pending');
  assert.equal(o.total_cents, 200000 + 5000 + 20 * 100);
  assert.equal(await t.stockOf(p.id), 5);
  const admin = await t.admin();
  const sales = (await admin.get(`/api/admin/orders?view=sales&q=${o.id}`)).data;
  const attempts = (await admin.get(`/api/admin/orders?view=attempts&q=${o.id}`)).data;
  assert.equal(sales.total, 0);
  assert.equal(attempts.total, 1);
});

test('Pix: pendente até o webhook, depois aprovado, com estoque e painel atualizados', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p, 2);
  const paid = (await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' })).data.order;
  assert.equal(paid.payment_status, 'awaiting_payment');
  assert.equal(paid.payment.pix_qr_code, 'PIX-COPIA-E-COLA');
  assert.equal(await t.stockOf(p.id), 5);
  assert.equal((await c.get('/api/cart')).data.count, 0, 'carrinho esvaziado quando o gateway aceita');

  const id = await t.paymentId(o.id);
  t.gateway.set(id, { status: 'approved', date_approved: new Date().toISOString() });
  const r = await t.webhook(id);
  assert.deepEqual([r.status, r.data.result], [200, 'processed']);
  const row = await dbOrder(o.id);
  assert.deepEqual([row.status, row.payment_status, row.payment_method], ['confirmed', 'approved', 'bank_transfer']);
  assert.ok(row.paid_at);
  assert.equal(await t.stockOf(p.id), 3);
  const admin = await t.admin('viewer');
  assert.equal((await admin.get(`/api/admin/orders?view=sales&q=${o.id}`)).data.total, 1);
});

test('notificações repetidas e simultâneas não duplicam venda nem estoque', async () => {
  const p = await t.product({ stock: 10 });
  const c = await t.customer();
  const o = await t.order(c, p, 3);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  t.gateway.set(id, { status: 'approved', date_approved: new Date().toISOString() });
  const same = await Promise.all([1, 2, 3, 4].map(() => t.webhook(id, { id: 777 })));
  const different = await Promise.all([1, 2, 3, 4].map(() => t.webhook(id)));
  assert.ok([...same, ...different].every((r) => r.status === 200));
  assert.equal((await t.webhook(id, { id: 777 })).data.result, 'duplicate');
  assert.equal(await t.stockOf(p.id), 7);
  assert.equal((await t.one("SELECT count(*) AS n FROM inventory_movements WHERE product_id = $1 AND type = 'sale'", [p.id])).n, 1);
  assert.equal((await t.one('SELECT count(*) AS n FROM payments WHERE order_id = $1', [o.id])).n, 1);
  assert.equal((await t.one("SELECT count(*) AS n FROM order_status_history WHERE order_id = $1 AND to_value = 'approved'", [o.id])).n, 1);
  assert.equal((await t.one("SELECT count(*) AS n FROM webhook_events WHERE event_key LIKE '%:777'")).n, 1);
});

test('webhook com assinatura inválida, ausente ou de outro pagamento é recusado', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  t.gateway.set(id, { status: 'approved' });
  const ts = Date.now();
  for (const signature of ['', 'ts=1,v1=abc', t.sign(id, 'req', ts, 'segredo-errado'), t.sign('999', 'req', ts)]) {
    assert.equal((await t.webhook(id, { signature, requestId: 'req' })).status, 401);
  }
  assert.equal((await dbOrder(o.id)).payment_status, 'awaiting_payment');
});

test('o corpo do webhook não decide nada: vale o que o gateway informa', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  await t.webhook(id, { action: 'payment.approved' });
  assert.equal((await dbOrder(o.id)).payment_status, 'awaiting_payment');
  assert.equal((await t.webhook('123456')).data.result, 'ignored', 'simulação do painel do MP');
  assert.equal((await t.webhook('1', { type: 'merchant_order' })).data.result, 'ignored');
});

test('falha do gateway ao processar o webhook devolve 500 e o reenvio conclui', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  t.gateway.set(id, { status: 'approved' });
  t.gateway.down = true;
  assert.equal((await t.webhook(id, { id: 888 })).status, 500);
  t.gateway.down = false;
  assert.equal((await t.webhook(id, { id: 888 })).data.result, 'processed');
  assert.equal((await dbOrder(o.id)).status, 'confirmed');
});

test('cartão aprovado e recusado; recusado permite nova tentativa sem virar venda', async () => {
  const p = await t.product({ stock: 4 });
  const c = await t.customer();
  const o = await t.order(c, p);
  const refused = (await c.post(`/api/orders/${o.id}/pay`, card('REJECT'))).data.order;
  assert.deepEqual([refused.status, refused.payment_status], ['open', 'rejected']);
  assert.equal(await t.stockOf(p.id), 4);
  const ok = (await c.post(`/api/orders/${o.id}/pay`, card())).data.order;
  assert.deepEqual([ok.status, ok.payment_status], ['confirmed', 'approved']);
  assert.equal(await t.stockOf(p.id), 3);
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, card())).data.error.code, 'ALREADY_PAID');
  const dump = JSON.stringify(await t.many('SELECT * FROM payments WHERE order_id = $1', [o.id]));
  assert.ok(!dump.includes('APRO') && !dump.includes('REJECT'), 'token do cartão não é gravado');
});

test('clique duplo em pagar gera uma única cobrança', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  const before = t.gateway.calls.create;
  const r = await Promise.all([1, 2, 3].map(() => c.post(`/api/orders/${o.id}/pay`, card())));
  assert.equal(r.filter((x) => x.status === 200).length, 1);
  assert.equal(t.gateway.calls.create - before, 1);
});

test('gateway sem resposta: a cobrança é localizada depois, sem cobrar duas vezes', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p);
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, card('TIMEOUT'))).data.error.code, 'GATEWAY_UNCERTAIN');
  assert.equal((await dbOrder(o.id)).status, 'open');
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, card())).data.error.code, 'ALREADY_PAID');
  assert.equal(await t.stockOf(p.id), 4);
  assert.equal((await t.one('SELECT count(*) AS n FROM payments WHERE order_id = $1', [o.id])).n, 1);
});

test('pagamento com valor divergente não confirma a venda e fica sinalizado', async () => {
  const p = await t.product({ stock: 5 });
  const o = await t.order(await t.customer(), p);
  const { public_id } = await dbOrder(o.id);
  const id = t.gateway.add({ external_reference: public_id, status: 'approved', transaction_amount: 1, payment_method_id: 'pix' });
  await t.webhook(id);
  const row = await dbOrder(o.id);
  assert.equal(row.status, 'open');
  assert.match(row.needs_attention, /valor diferente/);
  assert.equal(await t.stockOf(p.id), 5);
});

test('estado antigo que chega atrasado não desfaz a aprovação', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  const old = { ...t.gateway.payments.get(id) };
  t.gateway.set(id, { status: 'approved' });
  await t.webhook(id);
  assert.equal((await t.payments.applyGatewayPayment(old)).stale, true);
  assert.equal((await dbOrder(o.id)).payment_status, 'approved');
});

test('reembolso: só o proprietário, devolve o estoque uma única vez e sai do faturamento', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p, 2);
  await c.post(`/api/orders/${o.id}/pay`, card());
  assert.equal(await t.stockOf(p.id), 3);
  assert.equal((await (await t.admin('manager')).post(`/api/admin/orders/${o.id}/refund`)).status, 403);
  const owner = await t.admin();
  const before = (await owner.get('/api/admin/dashboard')).data.totals;
  const r = (await owner.post(`/api/admin/orders/${o.id}/refund`)).data.order;
  assert.deepEqual([r.status, r.payment_status, r.fulfillment_status], ['refunded', 'refunded', 'cancelled']);
  await t.webhook(await t.paymentId(o.id));
  assert.equal(await t.stockOf(p.id), 5);
  const after = (await owner.get('/api/admin/dashboard')).data.totals;
  assert.equal(before.confirmed_sales - after.confirmed_sales, 1);
  assert.equal(before.revenue_cents - after.revenue_cents, o.total_cents);
});

test('trocar Pix por cartão cancela a cobrança anterior no gateway', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const pix = await t.paymentId(o.id);
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, card())).data.error.code, 'PAYMENT_IN_PROGRESS');
  assert.equal((await c.post(`/api/orders/${o.id}/change-payment`)).data.order.payment_status, 'cancelled');
  assert.equal(t.gateway.payments.get(pix).status, 'cancelled');
  assert.equal((await c.post(`/api/orders/${o.id}/pay`, card())).data.order.status, 'confirmed');
});

test('Pix pago depois do cancelamento vira venda e é sinalizado', async () => {
  const p = await t.product({ stock: 5 });
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  const id = await t.paymentId(o.id);
  assert.equal((await c.post(`/api/orders/${o.id}/cancel`)).data.order.status, 'cancelled');
  t.gateway.set(id, { status: 'approved' });
  await t.webhook(id);
  const row = await dbOrder(o.id);
  assert.equal(row.status, 'confirmed');
  assert.match(row.needs_attention, /depois do cancelamento/);
  assert.equal(await t.stockOf(p.id), 4);
});

test('rotina periódica confirma pagamento cujo webhook se perdeu', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  await c.post(`/api/orders/${o.id}/pay`, { payment_method_id: 'pix' });
  t.gateway.set(await t.paymentId(o.id), { status: 'approved' });
  await t.payments.maintenance();
  assert.equal((await dbOrder(o.id)).status, 'confirmed');
});

test('pedido de outro cliente é invisível; entrega só avança depois do pagamento', async () => {
  const p = await t.product();
  const c = await t.customer();
  const o = await t.order(c, p);
  const other = await t.customer();
  assert.equal((await other.get(`/api/orders/${o.id}`)).status, 404);
  assert.equal((await other.post(`/api/orders/${o.id}/pay`, card())).status, 404);
  assert.equal((await other.post(`/api/orders/${o.id}/cancel`)).status, 404);
  const m = await t.admin('manager');
  assert.equal((await m.patch(`/api/admin/orders/${o.id}/fulfillment`, { fulfillment_status: 'shipped' })).data.error.code, 'NOT_PAID');
  await c.post(`/api/orders/${o.id}/pay`, card());
  const sent = (await m.patch(`/api/admin/orders/${o.id}/fulfillment`, { fulfillment_status: 'shipped', tracking_code: 'BR123' })).data.order;
  assert.deepEqual([sent.fulfillment_status, sent.payment_status], ['shipped', 'approved']);
  assert.equal((await c.get(`/api/orders/${o.id}`)).data.order.tracking_code, 'BR123');
});
