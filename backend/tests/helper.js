// Cada arquivo de teste roda em um banco temporário próprio e contra um Mercado Pago falso, local.
// O gateway falso existe só aqui: env.js ignora MP_API_BASE fora de NODE_ENV=test.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { after } from 'node:test';
import dotenv from 'dotenv';
import pg from 'pg';

const file = new URL('../../.env', import.meta.url);
const base = process.env.TEST_DATABASE_URL || (fs.existsSync(file) && dotenv.parse(fs.readFileSync(file)).DATABASE_URL);
if (!base) throw new Error('Defina TEST_DATABASE_URL ou crie o .env com "npm run setup".');
const SECRET = 'segredo-de-teste';

function fakeGateway() {
  const payments = new Map();
  const byKey = new Map();
  const state = { payments, calls: { create: 0, get: 0 }, down: false };
  let next = 90000001;
  let clock = Date.now();
  const touch = (p, changes) => Object.assign(p, changes, { date_last_updated: new Date((clock += 1000)).toISOString() });
  state.set = (id, changes) => touch(payments.get(String(id)), changes);
  state.add = (p) => { const id = String(next++); payments.set(id, touch({ id: Number(id), currency_id: 'BRL', metadata: {}, ...p }, {})); return id; };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== 'Bearer TEST-token') return send(401, { message: 'unauthorized' });
    if (state.down) return send(503, { message: 'down' });
    const url = new URL(req.url, 'http://x');
    const [, id, sub] = url.pathname.match(/^\/v1\/payments\/?([^/]*)\/?(.*)$/) ?? [];
    if (req.method === 'POST' && !id) {
      state.calls.create++;
      const key = req.headers['x-idempotency-key'];
      if (!key) return send(400, { message: 'X-Idempotency-Key ausente' });
      if (byKey.has(key)) return send(200, payments.get(byKey.get(key)));
      if (body.token === 'INVALID') return send(400, { message: 'invalid token' });
      const outcome = { REJECT: 'rejected', REVIEW: 'in_process' }[body.token] ?? (body.token ? 'approved' : 'pending');
      const newId = state.add({
        ...body, status: outcome, status_detail: outcome === 'rejected' ? 'cc_rejected_insufficient_amount' : 'accredited',
        payment_type_id: body.token ? 'credit_card' : body.payment_method_id === 'pix' ? 'bank_transfer' : 'ticket',
        date_approved: outcome === 'approved' ? new Date().toISOString() : null,
        point_of_interaction: body.payment_method_id === 'pix' ? { transaction_data: { qr_code: 'PIX-COPIA-E-COLA', qr_code_base64: 'aW1n' } } : undefined,
      });
      byKey.set(key, newId);
      if (body.token === 'TIMEOUT') return send(500, { message: 'timeout' });
      return send(201, payments.get(newId));
    }
    if (id === 'search') return send(200, { results: [...payments.values()].filter((p) => p.external_reference === url.searchParams.get('external_reference')) });
    const p = payments.get(id);
    if (!p) return send(404, { message: 'Payment not found' });
    if (req.method === 'GET') { state.calls.get++; return send(200, p); }
    if (req.method === 'PUT') return send(200, touch(p, { status: 'cancelled' }));
    if (sub === 'refunds') return send(201, touch(p, { status: 'refunded', transaction_amount_refunded: p.transaction_amount }));
    return send(405, {});
  });
  return { state, server };
}

const listen = (server) => new Promise((r) => { server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)); });

export async function boot(extraEnv = {}) {
  const name = `modumax_test_${crypto.randomBytes(5).toString('hex')}`;
  const adminUrl = new URL(base); adminUrl.pathname = '/postgres';
  const root = new pg.Client({ connectionString: adminUrl.href });
  await root.connect();
  await root.query(`CREATE DATABASE ${name} ENCODING 'UTF8' TEMPLATE template0`);
  const dbUrl = new URL(base); dbUrl.pathname = `/${name}`;
  const gateway = fakeGateway();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: dbUrl.href, MP_PUBLIC_KEY: 'TEST-pk', MP_ACCESS_TOKEN: 'TEST-token', MP_WEBHOOK_SECRET: SECRET,
    MP_API_BASE: await listen(gateway.server), APP_URL: 'http://localhost:3000', ...extraEnv,
  });
  const { pool, one, many, query } = await import('../src/config/db.js');
  await (await import('../src/config/migrator.js')).migrate();
  const { createApp } = await import('../src/app.js');
  const { hashPassword } = await import('../src/services/sessions.js');
  const payments = await import('../src/services/payments.js');
  const server = http.createServer(createApp());
  const url = await listen(server);

  after(async () => {
    server.closeAllConnections(); server.close();
    gateway.server.closeAllConnections(); gateway.server.close();
    await pool.end();
    await root.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await root.end();
  });

  // Base mínima
  await query("INSERT INTO categories (name, slug) VALUES ('Sofás','sofas')");
  await query("INSERT INTO shipping_rates VALUES ('SP', 5000, 100, 5, true)");
  const product = async ({ price = 100000, stock = 10, name: n = 'Sofá Teste', weight = 10 } = {}) => {
    const sku = crypto.randomUUID().slice(0, 8);
    return one("INSERT INTO products (sku, slug, name, category_id, price_cents, stock, weight_kg) VALUES ($1,$2,$3,1,$4,$5,$6) RETURNING *", [sku, `p-${sku}`, n, price, stock, weight]);
  };

  /** Cliente HTTP com cookies próprios. */
  const client = () => {
    const jar = new Map();
    const call = async (method, path, body, headers = {}) => {
      const isForm = body instanceof FormData;
      const res = await fetch(url + path, {
        method, redirect: 'manual',
        headers: { 'x-requested-with': 'modumax', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body && !isForm && { 'content-type': 'application/json' }), ...headers },
        body: isForm ? body : body && JSON.stringify(body),
      });
      for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); }
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, headers: res.headers };
    };
    return { jar, get: (p, h) => call('GET', p, undefined, h), post: (p, b = {}, h) => call('POST', p, b, h), patch: (p, b) => call('PATCH', p, b), put: (p, b) => call('PUT', p, b), del: (p, b) => call('DELETE', p, b) };
  };

  const customer = async (name2 = 'Ana Teste') => {
    const c = client();
    c.email = `${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const r = await c.post('/api/auth/register', { name: name2, email: c.email, phone: '11987654321', password: 'senha1234', accept_terms: true });
    if (r.status !== 201) throw new Error(JSON.stringify(r.data));
    c.user = r.data.user;
    return c;
  };
  const admin = async (role = 'owner') => {
    const c = client();
    const email = `${role}-${crypto.randomUUID().slice(0, 6)}@teste.dev`;
    await query('INSERT INTO admin_users (name, email, password_hash, role) VALUES ($1,$2,$3,$4)', [role, email, await hashPassword('admin-senha-1'), role]);
    const r = await c.post('/api/admin/login', { email, password: 'admin-senha-1' });
    if (r.status !== 200) throw new Error(JSON.stringify(r.data));
    return c;
  };

  const address = { cep: '01310-100', street: 'Av. Paulista', number: '1', district: 'Bela Vista', city: 'São Paulo', state: 'SP' };
  const checkoutBody = (total, extra = {}) => ({ checkout_key: crypto.randomUUID(), expected_total_cents: total, customer: { name: 'Ana Teste', phone: '11987654321', cpf: '529.982.247-25' }, address, ...extra });
  /** Coloca no carrinho e cria o pedido (tentativa). */
  const order = async (c, p, quantity = 1) => {
    const add = await c.post('/api/cart/items', { product_id: p.id, quantity });
    if (add.status !== 201) throw new Error(JSON.stringify(add.data));
    const ship = (await c.post('/api/shipping/quote', { cep: address.cep })).data;
    const r = await c.post('/api/checkout/orders', checkoutBody(add.data.total_cents + ship.cents));
    if (r.status !== 201) throw new Error(JSON.stringify(r.data));
    return r.data.order;
  };

  const sign = (dataId, requestId, ts = Date.now(), secret = SECRET) => `ts=${ts},v1=${crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex')}`;
  let notification = 1;
  const webhook = (dataId, { id = notification++, action = 'payment.updated', type = 'payment', signature, requestId = crypto.randomUUID() } = {}) => fetch(`${url}/api/webhooks/mercadopago?data.id=${dataId}&type=${type}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-request-id': requestId, 'x-signature': signature ?? sign(dataId, requestId) },
    body: JSON.stringify({ id, type, action, data: { id: String(dataId) } }),
  }).then(async (r) => ({ status: r.status, data: await r.json() }));

  const stockOf = async (id) => (await one('SELECT stock FROM products WHERE id = $1', [id])).stock;
  const paymentId = async (orderId) => (await one('SELECT gateway_payment_id AS id FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1', [orderId])).id;
  return { url, gateway: gateway.state, client, customer, admin, product, order, address, checkoutBody, sign, webhook, stockOf, paymentId, one, many, query, payments };
}
