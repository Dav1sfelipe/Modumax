import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import { boot } from './helper.js';

const t = await boot({ TEST_RATE_LIMIT: '1' });
const productBody = (extra = {}) => ({ sku: 'NOVO-1', name: 'Cadeira Ébano', category_id: 1, price_cents: 45000, stock: 8, weight_kg: 5, images: [{ url: '/uploads/a.jpg' }], ...extra });

test('rotas administrativas exigem sessão de administrador; a de cliente não serve', async () => {
  const visitor = t.client();
  const customer = await t.customer();
  for (const path of ['me', 'dashboard', 'products', 'customers', 'promotions', 'settings', 'team', 'messages']) {
    assert.equal((await visitor.get(`/api/admin/${path}`)).status, 401, path);
    assert.equal((await customer.get(`/api/admin/${path}`)).status, 401, path);
  }
  assert.equal((await customer.post('/api/admin/products', productBody())).status, 401);
});

test('permissões por função', async () => {
  const [viewer, manager, owner] = [await t.admin('viewer'), await t.admin('manager'), await t.admin('owner')];
  assert.equal((await viewer.get('/api/admin/products')).status, 200);
  assert.equal((await viewer.post('/api/admin/products', productBody())).status, 403);
  assert.equal((await viewer.post('/api/admin/banners', {})).status, 403);
  assert.equal((await manager.post('/api/admin/products', productBody())).status, 201);
  assert.equal((await manager.get('/api/admin/team')).status, 403);
  assert.equal((await manager.put('/api/admin/settings', {})).status, 403);
  assert.equal((await owner.get('/api/admin/team')).status, 200);
  assert.equal((await viewer.get('/api/admin/me')).data.admin.role, 'viewer');
});

test('produto: criar, editar sem sobrescrever estoque, ajustar, arquivar', async () => {
  const m = await t.admin('manager');
  const p = (await m.post('/api/admin/products', productBody({ sku: 'NOVO-2', name: 'Mesa Ébano' }))).data.product;
  assert.deepEqual([p.slug, p.stock, p.movements[0].type], ['mesa-ebano', 8, 'initial']);
  const edited = (await m.put(`/api/admin/products/${p.id}`, productBody({ sku: 'NOVO-2', name: 'Mesa Ébano', price_cents: 50000, stock: 999 }))).data.product;
  assert.deepEqual([edited.price_cents, edited.stock], [50000, 8]);
  assert.equal((await m.post(`/api/admin/products/${p.id}/stock`, { delta: -9 })).status, 422);
  assert.equal((await m.post(`/api/admin/products/${p.id}/stock`, { delta: 2, note: 'Reposição' })).data.product.stock, 10);
  assert.equal((await m.post('/api/admin/products', productBody({ sku: 'NOVO-2' }))).status, 409);
  assert.equal((await m.post('/api/admin/products', productBody({ sku: 'X9', images: [{ url: 'javascript:alert(1)' }] }))).status, 422);

  // Produto com venda antiga é arquivado, para não apagar o histórico.
  const c = await t.customer();
  const sold = await t.product();
  const old = await t.one(`INSERT INTO orders (user_id, checkout_key, status, fulfillment_status, customer_name, customer_email, customer_phone, customer_cpf, ship_cep, ship_street, ship_number, ship_district, ship_city, ship_state, shipping_service, shipping_days, subtotal_cents, shipping_cents, total_cents)
    VALUES ($1, gen_random_uuid(), 'confirmed', 'delivered', 'A', 'a', '1', '1', '1', 'r', '1', 'd', 'c', 'SP', 'x', 1, 100, 0, 100) RETURNING id`, [c.user.id]);
  await t.query("INSERT INTO order_items (order_id, product_id, product_name, sku, quantity, unit_price_cents, original_price_cents) VALUES ($1,$2,'x','x',1,100,100)", [old.id, sold.id]);
  assert.equal((await m.del(`/api/admin/products/${sold.id}`)).data.result, 'archived');
  assert.equal((await m.del(`/api/admin/products/${p.id}`)).data.result, 'deleted');
});

test('visão geral, carrinho do cliente e número do WhatsApp', async () => {
  const [owner, c, p] = [await t.admin('owner'), await t.customer(), await t.product()];
  await c.post('/api/cart/items', { product_id: p.id, quantity: 3 });
  assert.equal((await owner.get(`/api/admin/customers?q=${c.email}`)).data.items[0].cart_items, 3);
  assert.equal((await owner.get(`/api/admin/customers/${c.user.id}`)).data.customer.cart[0].sku, p.sku);
  assert.equal((await owner.get('/api/admin/dashboard')).data.whatsapp, false);
  const save = (whatsapp) => owner.put('/api/admin/settings', { company_name: 'Loja', email: 'a@b.co', demo_mode: 'false', whatsapp });
  assert.equal((await save('11999')).status, 422);
  assert.equal((await save('55 (11) 90000-0000')).status, 200);
  assert.equal((await owner.get('/api/admin/dashboard')).data.whatsapp, true);
  assert.equal((await c.get('/api/store')).data.store.whatsapp, '5511900000000');
});

test('banner agendado aparece só no período; link inseguro é recusado', async () => {
  const m = await t.admin('manager');
  const base = { image_url: '/uploads/b.jpg', title: 'Verão', link_url: '/produtos' };
  const id = (await m.post('/api/admin/banners', { ...base, starts_at: new Date(Date.now() + 86400000).toISOString() })).data.item.id;
  const shown = async () => (await t.client().get('/api/home')).data.banners.length;
  assert.equal(await shown(), 0);
  await m.put(`/api/admin/banners/${id}`, base);
  assert.equal(await shown(), 1);
  await m.put(`/api/admin/banners/${id}`, { ...base, active: false });
  assert.equal(await shown(), 0);
  for (const link_url of ['javascript:alert(1)', '//mal.example', 'http://mal.example']) assert.equal((await m.post('/api/admin/banners', { ...base, link_url })).status, 422);
});

test('upload confere o conteúdo real do arquivo', async () => {
  const m = await t.admin('manager');
  const send = (bytes, name) => { const f = new FormData(); f.append('images', new Blob([bytes], { type: 'image/png' }), name); return m.post('/api/admin/uploads', f); };
  assert.equal((await send('<script>alert(1)</script>', 'foto.png')).status, 422);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const r = await send(png, '../../x.html');
  assert.equal(r.status, 201);
  assert.match(r.data.urls[0], /^\/uploads\/[\w-]+\.png$/);
  await fs.rm(new URL(`../..${r.data.urls[0]}`, import.meta.url));
});

test('segurança: CSRF, CORS, cabeçalhos e limite de tentativas de login', async () => {
  const c = t.client();
  assert.equal((await c.post('/api/auth/login', { email: 'a@b.co', password: 'x' }, { 'x-requested-with': '' })).data.error.code, 'CSRF');
  const foreign = await c.get('/api/store', { origin: 'https://mal.example' });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  assert.match(foreign.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(foreign.headers.get('x-content-type-options'), 'nosniff');
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await c.post('/api/admin/login', { email: 'forca@bruta.dev', password: 'x' })).status);
  assert.equal(codes[0], 401);
  assert.equal(codes.at(-1), 429);
});
