import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boot } from './helper.js';

const t = await boot();

test('catálogo: promoção, filtros, busca sem acento e produto inativo oculto', async () => {
  const a = await t.product({ name: 'Poltrona Avelã', price: 200000 });
  const b = await t.product({ name: 'Mesa Única', price: 50000, stock: 0 });
  await t.query("INSERT INTO promotions (name, product_id, discount_type, discount_value) VALUES ('x',$1,'percent',25)", [a.id]);
  await t.query("INSERT INTO promotions (name, product_id, discount_type, discount_value, starts_at, ends_at) VALUES ('vencida',$1,'percent',90, now() - interval '2 days', now() - interval '1 day')", [a.id]);
  const c = t.client();
  const list = async (q) => (await c.get(`/api/products?${q}`)).data.items.map((i) => i.name);
  const promo = (await c.get('/api/products?promo=1')).data.items[0];
  assert.deepEqual([promo.effective_price_cents, promo.discount_percent], [150000, 25]);
  assert.deepEqual(await list('q=avela'), ['Poltrona Avelã']);
  assert.deepEqual(await list('q=UNICA&in_stock=1'), []);
  assert.deepEqual(await list('min=100000&max=160000'), ['Poltrona Avelã']);
  assert.deepEqual(await list('best=1'), [], 'sem venda confirmada não há mais vendidos');
  assert.equal((await c.get("/api/products?q=%25'%20OR%201=1--")).data.total, 0);
  assert.equal((await c.get('/api/products?sort=;drop')).status, 422);
  await t.query("UPDATE products SET status = 'inactive' WHERE id = $1", [b.id]);
  assert.equal((await c.get(`/api/products/${b.slug}`)).status, 404);
});

test('carrinho: limite de estoque, quantidade e soma ao entrar na conta', async () => {
  const p = await t.product({ stock: 3, price: 10000 });
  const user = await t.customer();
  await user.post('/api/cart/items', { product_id: p.id, quantity: 1 });
  await user.post('/api/auth/logout');
  assert.equal((await user.get('/api/cart')).data.count, 0);

  const add = await user.post('/api/cart/items', { product_id: p.id, quantity: 2 });
  assert.equal(add.data.subtotal_cents, 20000);
  const over = await user.post('/api/cart/items', { product_id: p.id, quantity: 2 });
  assert.deepEqual([over.status, over.data.error.code], [409, 'OUT_OF_STOCK']);
  const item = add.data.items[0].id;
  assert.equal((await user.patch(`/api/cart/items/${item}`, { quantity: 4 })).status, 409);
  assert.equal((await user.patch(`/api/cart/items/${item}`, { quantity: 0 })).status, 422);
  assert.equal((await user.patch(`/api/cart/items/${item}`, { quantity: 3 })).data.count, 3);
  assert.equal((await t.client().patch(`/api/cart/items/${item}`, { quantity: 1 })).status, 404, 'carrinho alheio');

  await user.post('/api/auth/login', { email: user.email, password: 'senha1234' });
  assert.equal((await user.get('/api/cart')).data.count, 3);
  assert.equal((await user.del(`/api/cart/items/${(await user.get('/api/cart')).data.items[0].id}`)).data.count, 0);
});

test('variações: exige a cor e respeita o estoque de cada uma', async () => {
  const p = await t.product({ stock: 0 });
  const v = await t.one("INSERT INTO product_variants (product_id, name, stock, price_delta_cents) VALUES ($1,'Azul',1,5000) RETURNING id", [p.id]);
  const c = t.client();
  assert.equal((await c.post('/api/cart/items', { product_id: p.id })).data.error.code, 'VARIANT_REQUIRED');
  assert.equal((await c.post('/api/cart/items', { product_id: p.id, variant_id: v.id, quantity: 2 })).status, 409);
  assert.equal((await c.post('/api/cart/items', { product_id: p.id, variant_id: v.id })).data.subtotal_cents, 105000);
});

test('última unidade: dois clientes simultâneos, só um reserva', async () => {
  const p = await t.product({ stock: 1 });
  const [a, b] = await Promise.all([t.customer(), t.customer()]);
  await Promise.all([a, b].map((c) => c.post('/api/cart/items', { product_id: p.id })));
  const body = () => t.checkoutBody(100000 + 5000 + 1000);
  const r = await Promise.all([a.post('/api/checkout/orders', body()), b.post('/api/checkout/orders', body())]);
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  // Quem reservou pode voltar ao carrinho e refazer o checkout sem se bloquear.
  const winner = r[0].status === 201 ? a : b;
  assert.equal((await winner.get('/api/cart')).data.has_issues, false);
  assert.equal((await winner.post('/api/checkout/orders', body())).status, 201);
  // Reserva vencida libera a unidade.
  await t.query("UPDATE orders SET reserved_until = now() - interval '1 minute'");
  assert.equal((await (winner === a ? b : a).post('/api/checkout/orders', body())).status, 201);
});

test('checkout: idempotente, confere preço, CEP, CPF e exige login', async () => {
  const p = await t.product({ price: 100000 });
  const c = await t.customer();
  await c.post('/api/cart/items', { product_id: p.id });
  const total = 106000;
  assert.equal((await t.client().post('/api/checkout/orders', t.checkoutBody(total))).status, 401);
  assert.equal((await c.post('/api/checkout/orders', t.checkoutBody(1))).data.error.code, 'PRICE_CHANGED');
  const badCpf = t.checkoutBody(total); badCpf.customer.cpf = '11111111111';
  assert.ok((await c.post('/api/checkout/orders', badCpf)).data.error.fields['customer.cpf']);
  assert.equal((await c.post('/api/checkout/orders', t.checkoutBody(total, { address: { ...t.address, state: 'RJ' } }))).data.error.code, 'CEP_STATE');
  assert.equal((await c.post('/api/shipping/quote', { cep: '20040-020' })).data.error.code, 'NO_SHIPPING');
  const body = t.checkoutBody(total);
  const r = await Promise.all([c.post('/api/checkout/orders', body), c.post('/api/checkout/orders', body)]);
  assert.equal(r[0].data.order.id, r[1].data.order.id);
  assert.equal((await t.one('SELECT count(*) AS n FROM orders WHERE user_id = $1', [c.user.id])).n, 1);
});

test('cupom: mínimo, desconto e limite de usos', async () => {
  const p = await t.product({ price: 100000 });
  await t.query("INSERT INTO coupons (code, discount_type, discount_value, min_subtotal_cents, max_uses) VALUES ('DEZ','percent',10,150000,1)");
  const c = await t.customer();
  await c.post('/api/cart/items', { product_id: p.id });
  assert.equal((await c.post('/api/cart/coupon', { code: 'dez' })).status, 422);
  await c.post('/api/cart/items', { product_id: p.id });
  const ok = (await c.post('/api/cart/coupon', { code: 'dez' })).data;
  assert.deepEqual([ok.discount_cents, ok.total_cents], [20000, 180000]);
  const o = (await c.post('/api/checkout/orders', t.checkoutBody(180000 + 7000))).data.order;
  assert.deepEqual([o.coupon_code, o.discount_cents], ['DEZ', 20000]);
  const other = await t.customer();
  await other.post('/api/cart/items', { product_id: p.id, quantity: 2 });
  assert.match((await other.post('/api/cart/coupon', { code: 'DEZ' })).data.error.message, /limite/);
});

test('conta: senha com hash, recuperação de uso único, exportação e exclusão (LGPD)', async () => {
  const c = await t.customer();
  const row = await t.one('SELECT * FROM users WHERE id = $1', [c.user.id]);
  assert.match(row.password_hash, /^\$2[aby]\$/);
  assert.ok(!JSON.stringify((await c.get('/api/auth/me')).data).includes('password'));
  const known = await c.post('/api/auth/forgot-password', { email: c.email });
  const unknown = await c.post('/api/auth/forgot-password', { email: 'ninguem@teste.dev' });
  assert.deepEqual(known.data, unknown.data);

  const { sha256 } = await import('../src/utils/index.js');
  await t.query("INSERT INTO password_reset_tokens VALUES ($1,$2, now() + interval '1 hour')", [sha256('token-de-teste-1234567890'), c.user.id]);
  const reset = () => t.client().post('/api/auth/reset-password', { token: 'token-de-teste-1234567890', password: 'novasenha9' });
  assert.equal((await reset()).status, 200);
  assert.equal((await reset()).status, 400);
  assert.equal((await c.get('/api/account/orders')).status, 401, 'sessões antigas encerradas');
  assert.equal((await c.post('/api/auth/login', { email: c.email, password: 'senha1234' })).status, 401);
  assert.equal((await c.post('/api/auth/login', { email: c.email, password: 'novasenha9' })).status, 200);

  await c.post('/api/account/addresses', t.address);
  assert.equal((await c.get('/api/account/export')).data.enderecos.length, 1);
  assert.equal((await c.del('/api/account', { current_password: 'errada' })).status, 422);
  assert.equal((await c.del('/api/account', { current_password: 'novasenha9' })).status, 200);
  assert.equal((await t.one('SELECT name FROM users WHERE id = $1', [c.user.id])).name, 'Conta excluída');
  assert.equal((await t.one('SELECT count(*) AS n FROM addresses WHERE user_id = $1', [c.user.id])).n, 0);
});

test('endereço de outro cliente não pode ser alterado', async () => {
  const [a, b] = [await t.customer(), await t.customer()];
  const { id } = (await a.post('/api/account/addresses', t.address)).data.address;
  assert.equal((await b.put(`/api/account/addresses/${id}`, t.address)).status, 404);
  await b.del(`/api/account/addresses/${id}`);
  assert.equal((await a.get('/api/account/addresses')).data.addresses.length, 1);
});
