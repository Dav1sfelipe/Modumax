// Cada arquivo de teste roda em um banco temporário próprio.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { after } from 'node:test';
import dotenv from 'dotenv';
import pg from 'pg';

const file = new URL('../../.env', import.meta.url);
const base = process.env.TEST_DATABASE_URL || (fs.existsSync(file) && dotenv.parse(fs.readFileSync(file)).DATABASE_URL);
if (!base) throw new Error('Defina TEST_DATABASE_URL ou crie o .env com "npm run setup".');

const listen = (server) => new Promise((r) => { server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)); });

export async function boot(extraEnv = {}) {
  const name = `modumax_test_${crypto.randomBytes(5).toString('hex')}`;
  const adminUrl = new URL(base); adminUrl.pathname = '/postgres';
  const root = new pg.Client({ connectionString: adminUrl.href });
  await root.connect();
  await root.query(`CREATE DATABASE ${name} ENCODING 'UTF8' TEMPLATE template0`);
  const dbUrl = new URL(base); dbUrl.pathname = `/${name}`;
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: dbUrl.href, APP_URL: 'http://localhost:3000', ...extraEnv,
  });
  const { pool, one, many, query } = await import('../src/config/db.js');
  await (await import('../src/config/migrator.js')).migrate();
  const { createApp } = await import('../src/app.js');
  const { hashPassword } = await import('../src/services/sessions.js');
  const server = http.createServer(createApp());
  const url = await listen(server);

  after(async () => {
    server.closeAllConnections(); server.close();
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
  /** Coloca no carrinho e cria o pedido. */
  const order = async (c, p, quantity = 1) => {
    const add = await c.post('/api/cart/items', { product_id: p.id, quantity });
    if (add.status !== 201) throw new Error(JSON.stringify(add.data));
    const ship = (await c.post('/api/shipping/quote', { cep: address.cep })).data;
    const r = await c.post('/api/checkout/orders', checkoutBody(add.data.total_cents + ship.cents));
    if (r.status !== 201) throw new Error(JSON.stringify(r.data));
    return r.data.order;
  };

  const stockOf = async (id) => (await one('SELECT stock FROM products WHERE id = $1', [id])).stock;
  return { url, client, customer, admin, product, order, address, checkoutBody, stockOf, one, many, query };
}
