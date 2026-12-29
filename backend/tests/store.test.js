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
  assert.equal(add.data.total_cents, 20000);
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
  assert.equal((await c.post('/api/cart/items', { product_id: p.id, variant_id: v.id })).data.total_cents, 105000);
});

test('carrinho traz o que a mensagem do WhatsApp precisa e avisa quando o estoque acaba', async () => {
  const p = await t.product({ stock: 2 });
  await t.query("UPDATE products SET short_description = 'Tecido cinza' WHERE id = $1", [p.id]);
  const c = t.client();
  const { items: [i], has_issues } = (await c.post('/api/cart/items', { product_id: p.id, quantity: 2 })).data;
  assert.deepEqual([i.sku, i.slug, i.short_description, i.category_name, i.quantity, i.issue, has_issues], [p.sku, p.slug, 'Tecido cinza', 'Sofás', 2, null, false]);
  await t.query('UPDATE products SET stock = 1 WHERE id = $1', [p.id]);
  const after = (await c.get('/api/cart')).data;
  assert.deepEqual([after.has_issues, after.items[0].issue], [true, 'Restam apenas 1 em estoque.']);
});

test('compra, frete e cupom não existem mais', async () => {
  const c = await t.customer();
  for (const path of ['/api/checkout/orders', '/api/shipping/quote', '/api/cart/coupon']) assert.equal((await c.post(path)).status, 404, path);
  for (const path of ['/api/orders/1', '/api/account/orders', '/api/account/addresses', '/api/shipping/cep/01310100', '/checkout', '/pedido/1']) assert.equal((await c.get(path)).status, 404, path);
  const { store } = (await c.get('/api/store')).data;
  assert.equal('ships_nationwide' in store, false);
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
  assert.equal((await c.get('/api/account/export')).status, 401, 'sessões antigas encerradas');
  assert.equal((await c.post('/api/auth/login', { email: c.email, password: 'senha1234' })).status, 401);
  assert.equal((await c.post('/api/auth/login', { email: c.email, password: 'novasenha9' })).status, 200);

  const p = await t.product({ name: 'Mesa Exportada' });
  await c.post('/api/cart/items', { product_id: p.id });
  assert.equal((await c.get('/api/account/export')).data.carrinho[0].name, 'Mesa Exportada');
  assert.equal((await c.del('/api/account', { current_password: 'errada' })).status, 422);
  assert.equal((await c.del('/api/account', { current_password: 'novasenha9' })).status, 200);
  assert.equal((await t.one('SELECT name FROM users WHERE id = $1', [c.user.id])).name, 'Conta excluída');
  assert.equal((await t.one('SELECT count(*) AS n FROM carts WHERE user_id = $1', [c.user.id])).n, 0);
});
