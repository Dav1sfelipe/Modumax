import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { many, one, query, transaction } from '../config/db.js';
import { isConfigured, GatewayError } from '../integrations/mercadopago.js';
import { checkPassword, createSession, destroySession, hashPassword } from '../services/sessions.js';
import { getOrder, recordHistory } from '../services/orders.js';
import { cancelOrder, reconcileOrder, refundOrder } from '../services/payments.js';
import { AppError, notFound, slugify } from '../utils/index.js';
import { logger } from '../utils/logger.js';

const audit = (req, action, entity, entityId, details = {}) => query('INSERT INTO audit_log (admin_id, action, entity, entity_id, details) VALUES ($1,$2,$3,$4,$5)', [req.admin.id, action, entity, entityId == null ? null : String(entityId), details]);
const PER_PAGE = 20;
const paged = (rows, page) => ({ items: rows.map(({ full_count: _c, ...r }) => r), total: rows[0]?.full_count ?? 0, page, pages: Math.ceil((rows[0]?.full_count ?? 0) / PER_PAGE) });
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

// ───────────── Sessão ─────────────
export async function login(req, res) {
  const { email, password } = req.valid.body;
  const admin = await one('SELECT * FROM admin_users WHERE lower(email) = $1 AND active', [email]);
  if (!await checkPassword(password, admin?.password_hash)) {
    logger.warn('admin.login_failed', { ip: req.ip });
    throw new AppError(401, 'BAD_CREDENTIALS', 'E-mail ou senha incorretos.');
  }
  await createSession(res, 'admin', admin.id);
  await query('UPDATE admin_users SET last_login_at = now() WHERE id = $1', [admin.id]);
  logger.info('admin.login', { admin: admin.id });
  res.json({ admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } });
}
export async function logout(req, res) { await destroySession(req, res, 'admin'); res.json({ ok: true }); }
export const me = (req, res) => res.json({ admin: req.admin, payments_configured: isConfigured(), webhook_configured: Boolean(env.mp.webhookSecret), sandbox: env.mp.accessToken.startsWith('TEST-') });

export async function changePassword(req, res) {
  const { password_hash } = await one('SELECT password_hash FROM admin_users WHERE id = $1', [req.admin.id]);
  if (!await checkPassword(req.valid.body.current_password, password_hash)) throw new AppError(422, 'WRONG_PASSWORD', 'Senha atual incorreta.', { fields: { current_password: 'Senha atual incorreta.' } });
  await query('UPDATE admin_users SET password_hash = $2 WHERE id = $1', [req.admin.id, await hashPassword(req.valid.body.password)]);
  await query('DELETE FROM sessions WHERE admin_id = $1', [req.admin.id]);
  await createSession(res, 'admin', req.admin.id);
  res.json({ ok: true });
}

// ───────────── Dashboard ─────────────
export async function dashboard(req, res) {
  const { days } = req.valid.query;
  const [totals, series, top, lowStock, recent] = await Promise.all([
    one(`SELECT
      (SELECT count(*) FROM orders WHERE status = 'confirmed') AS confirmed_sales,
      (SELECT COALESCE(sum(o.total_cents - COALESCE(r.refunded, 0)), 0)::bigint FROM orders o LEFT JOIN LATERAL (SELECT sum(refunded_cents) AS refunded FROM payments WHERE order_id = o.id AND status = 'approved') r ON true WHERE o.status = 'confirmed') AS revenue_cents,
      (SELECT count(*) FROM orders) AS orders,
      (SELECT count(*) FROM orders WHERE status = 'open') AS pending,
      (SELECT count(*) FROM orders WHERE payment_status = 'approved') AS approved,
      (SELECT count(*) FROM orders WHERE status = 'cancelled') AS cancelled,
      (SELECT count(*) FROM orders WHERE status = 'refunded') AS refunded,
      (SELECT count(*) FROM orders WHERE status = 'confirmed' AND fulfillment_status = 'awaiting_processing') AS to_process,
      (SELECT count(*) FROM orders WHERE needs_attention IS NOT NULL) AS attention,
      (SELECT count(*) FROM products WHERE status <> 'archived') AS products,
      (SELECT count(*) FROM product_catalog WHERE status = 'active' AND stock <= low_stock_threshold) AS low_stock,
      (SELECT count(*) FROM users WHERE anonymized_at IS NULL) AS customers`),
    many(`SELECT to_char(d, 'YYYY-MM-DD') AS day, count(o.id) AS sales, COALESCE(sum(o.total_cents), 0)::bigint AS revenue_cents
      FROM generate_series((now() AT TIME ZONE 'America/Sao_Paulo')::date - ($1::int - 1), (now() AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 day') d
      LEFT JOIN orders o ON o.status = 'confirmed' AND (o.paid_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date GROUP BY d ORDER BY d`, [days]),
    many(`SELECT oi.product_name AS name, sum(oi.quantity)::int AS quantity, sum(oi.quantity * oi.unit_price_cents)::bigint AS revenue_cents
      FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status = 'confirmed' AND o.paid_at > now() - make_interval(days => $1)
      GROUP BY oi.product_name ORDER BY quantity DESC, revenue_cents DESC LIMIT 5`, [days]),
    many("SELECT id, name, stock, low_stock_threshold, image_url FROM product_catalog WHERE status = 'active' AND stock <= low_stock_threshold ORDER BY stock, name LIMIT 6"),
    many("SELECT id, customer_name, total_cents, paid_at, fulfillment_status FROM orders WHERE status = 'confirmed' ORDER BY paid_at DESC LIMIT 6"),
  ]);
  res.json({ totals, series, top_products: top, low_stock: lowStock, recent_sales: recent });
}

// ───────────── Pedidos ─────────────
const VIEW = { sales: "o.paid_at IS NOT NULL", attempts: 'o.paid_at IS NULL', attention: 'o.needs_attention IS NOT NULL', all: 'true' };
export async function orders(req, res) {
  const { q, view, payment_status, fulfillment_status, from, to, page } = req.valid.query;
  const where = [VIEW[view]];
  const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (q) {
    if (/^#?\d{1,12}$/.test(q)) add('o.id = ?::bigint', q.replace('#', ''));
    else add("(o.customer_name ILIKE ? OR o.customer_email ILIKE ?)", like(q));
  }
  if (payment_status) add('o.payment_status = ?', payment_status);
  if (fulfillment_status) add('o.fulfillment_status = ?', fulfillment_status);
  if (from) add("o.created_at >= (?::date::timestamp AT TIME ZONE 'America/Sao_Paulo')", from);
  if (to) add("o.created_at < ((?::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')", to);
  const rows = await many(`SELECT o.id, o.customer_name, o.customer_email, o.created_at, o.paid_at, o.total_cents, o.status, o.payment_status, o.payment_method, o.fulfillment_status,
      o.needs_attention IS NOT NULL AS attention, count(*) OVER () AS full_count
    FROM orders o WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC LIMIT ${PER_PAGE} OFFSET $${params.length + 1}`, [...params, (page - 1) * PER_PAGE]);
  res.json(paged(rows, page));
}
const sendOrder = async (res, id) => res.json({ order: await getOrder(id, { admin: true }) });
export const order = (req, res) => sendOrder(res, req.valid.params.id);

export async function updateFulfillment(req, res) {
  const { id } = req.valid.params;
  const { fulfillment_status: next, tracking_code, note } = req.valid.body;
  await transaction(async (db) => {
    const o = await one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id], db);
    if (!o) throw notFound('Pedido');
    if (o.payment_status !== 'approved') throw new AppError(409, 'NOT_PAID', 'A entrega só avança depois do pagamento aprovado pelo gateway.');
    if (next === 'cancelled') throw new AppError(409, 'REFUND_FIRST', 'Para cancelar um pedido pago, use "Reembolsar".');
    await query('UPDATE orders SET fulfillment_status = $2, tracking_code = $3 WHERE id = $1', [id, next, tracking_code || null], db);
    if (o.fulfillment_status !== next || note) await recordHistory(db, id, 'fulfillment', o.fulfillment_status, next, 'admin', { adminId: req.admin.id, note: note || null });
  });
  await audit(req, 'fulfillment', 'order', id, { status: next });
  await sendOrder(res, id);
}
export async function syncOrder(req, res) {
  try { await reconcileOrder(req.valid.params.id, { all: true }); } catch (err) {
    if (err instanceof GatewayError) throw new AppError(502, 'GATEWAY_UNAVAILABLE', env.mp.accessToken ? `O Mercado Pago não respondeu: ${err.message}` : 'Configure MP_ACCESS_TOKEN no .env para consultar o gateway.');
    throw err;
  }
  await sendOrder(res, req.valid.params.id);
}
export async function cancel(req, res) {
  await cancelOrder(req.valid.params.id, { source: 'admin', adminId: req.admin.id, note: 'Cancelado pela loja' });
  await audit(req, 'cancel', 'order', req.valid.params.id);
  await sendOrder(res, req.valid.params.id);
}
export async function refund(req, res) {
  await audit(req, 'refund', 'order', req.valid.params.id);
  await refundOrder(req.valid.params.id);
  await sendOrder(res, req.valid.params.id);
}
export async function resolveAttention(req, res) {
  await query('UPDATE orders SET needs_attention = NULL WHERE id = $1', [req.valid.params.id]);
  await audit(req, 'resolve_attention', 'order', req.valid.params.id);
  await sendOrder(res, req.valid.params.id);
}

// ───────────── Produtos ─────────────
export async function products(req, res) {
  const { q, category_id, status, low, page } = req.valid.query;
  const where = [status ? 'status = $1' : "status <> COALESCE($1, 'archived')"];
  const params = [status ?? null];
  const add = (sql, v) => { params.push(v); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (q) add('(name ILIKE ? OR sku ILIKE ?)', like(q));
  if (category_id) add('category_id = ?', category_id);
  if (low) where.push('stock <= low_stock_threshold');
  const rows = await many(`SELECT id, sku, name, slug, category_name, price_cents, promo_price_cents, stock, available, low_stock_threshold, has_variants, sold, status, is_demo, image_url,
    count(*) OVER () AS full_count FROM product_catalog WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ${PER_PAGE} OFFSET $${params.length + 1}`, [...params, (page - 1) * PER_PAGE]);
  res.json(paged(rows, page));
}

const fullProduct = async (id) => {
  const p = await one('SELECT p.*, c.sold, c.promo_price_cents, c.available FROM products p JOIN product_catalog c ON c.id = p.id WHERE p.id = $1', [id]);
  if (!p) throw notFound('Produto');
  const [images, variants, movements] = await Promise.all([
    many('SELECT id, url, alt FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [id]),
    many('SELECT id, name, color_hex, price_delta_cents, stock, active FROM product_variants WHERE product_id = $1 ORDER BY sort_order, id', [id]),
    many(`SELECT m.type, m.quantity, m.stock_after, m.note, m.created_at, v.name AS variant_name, a.name AS admin_name FROM inventory_movements m
      LEFT JOIN product_variants v ON v.id = m.variant_id LEFT JOIN admin_users a ON a.id = m.admin_id WHERE m.product_id = $1 ORDER BY m.created_at DESC, m.id DESC LIMIT 30`, [id]),
  ]);
  return { ...p, images, variants, movements };
};
export const product = async (req, res) => res.json({ product: await fullProduct(req.valid.params.id) });

async function uniqueSlug(name, ignoreId, db) {
  const base = slugify(name);
  const taken = new Set((await many('SELECT slug FROM products WHERE slug LIKE $1 AND id <> $2', [`${base}%`, ignoreId ?? 0], db)).map((r) => r.slug));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

const FIELDS = ['sku', 'name', 'short_description', 'description', 'category_id', 'price_cents', 'low_stock_threshold', 'width_cm', 'height_cm', 'depth_cm', 'weight_kg', 'material', 'status'];
/** Cria ou edita. O saldo de itens existentes só muda por movimentação (adjustStock), para não sobrescrever vendas. */
export async function saveProduct(req, res) {
  const b = req.valid.body;
  const editId = req.valid.params?.id;
  const id = await transaction(async (db) => {
    const values = FIELDS.map((f) => b[f] ?? null);
    let productId = editId;
    if (editId) {
      const row = await one(`UPDATE products SET ${FIELDS.map((f, i) => `${f} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING id`, [editId, ...values], db);
      if (!row) throw notFound('Produto');
    } else {
      const stock = b.variants.length ? 0 : b.stock;
      ({ id: productId } = await one(`INSERT INTO products (${FIELDS.join(', ')}, slug, stock) VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(', ')}, $${FIELDS.length + 1}, $${FIELDS.length + 2}) RETURNING id`, [...values, await uniqueSlug(b.name, null, db), stock], db));
      if (stock) await query("INSERT INTO inventory_movements (product_id, type, quantity, stock_after, admin_id, note) VALUES ($1,'initial',$2,$2,$3,'Cadastro do produto')", [productId, stock, req.admin.id], db);
    }
    await query('DELETE FROM product_images WHERE product_id = $1', [productId], db);
    for (const [i, img] of b.images.entries()) await query('INSERT INTO product_images (product_id, url, alt, sort_order) VALUES ($1,$2,$3,$4)', [productId, img.url, img.alt || b.name, i], db);

    const keep = b.variants.map((v) => v.id).filter(Boolean);
    // Variação já vendida é desativada, não apagada, para preservar o histórico.
    await query(`UPDATE product_variants v SET active = false WHERE product_id = $1 AND NOT (id = ANY($2)) AND EXISTS (SELECT 1 FROM order_items WHERE variant_id = v.id)`, [productId, keep], db);
    await query(`DELETE FROM product_variants v WHERE product_id = $1 AND NOT (id = ANY($2)) AND NOT EXISTS (SELECT 1 FROM order_items WHERE variant_id = v.id)`, [productId, keep], db);
    for (const [i, v] of b.variants.entries()) {
      if (v.id) await query('UPDATE product_variants SET name=$3, color_hex=$4, price_delta_cents=$5, active=$6, sort_order=$7 WHERE id = $1 AND product_id = $2', [v.id, productId, v.name, v.color_hex, v.price_delta_cents, v.active, i], db);
      else {
        const created = await one('INSERT INTO product_variants (product_id, name, color_hex, price_delta_cents, stock, active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [productId, v.name, v.color_hex, v.price_delta_cents, v.stock, v.active, i], db);
        if (v.stock) await query("INSERT INTO inventory_movements (product_id, variant_id, type, quantity, stock_after, admin_id, note) VALUES ($1,$2,'initial',$3,$3,$4,'Cadastro da variação')", [productId, created.id, v.stock, req.admin.id], db);
      }
    }
    return productId;
  });
  await audit(req, editId ? 'update' : 'create', 'product', id, { name: b.name, price_cents: b.price_cents });
  res.status(editId ? 200 : 201).json({ product: await fullProduct(id) });
}

export async function setProductStatus(req, res) {
  const { id } = req.valid.params;
  if (!await one('UPDATE products SET status = $2 WHERE id = $1 RETURNING id', [id, req.valid.body.status])) throw notFound('Produto');
  await audit(req, 'status', 'product', id, req.valid.body);
  res.json({ product: await fullProduct(id) });
}

/** Exclui de fato só o que nunca foi pedido; o que tem histórico é arquivado. */
export async function deleteProduct(req, res) {
  const { id } = req.valid.params;
  const used = await one('SELECT 1 FROM order_items WHERE product_id = $1 LIMIT 1', [id]);
  const row = used ? await one("UPDATE products SET status = 'archived' WHERE id = $1 RETURNING id", [id]) : await one('DELETE FROM products WHERE id = $1 RETURNING id', [id]);
  if (!row) throw notFound('Produto');
  await audit(req, used ? 'archive' : 'delete', 'product', id);
  res.json({ result: used ? 'archived' : 'deleted' });
}

export async function adjustStock(req, res) {
  const { id } = req.valid.params;
  const { variant_id, delta, note } = req.valid.body;
  await transaction(async (db) => {
    if (!await one('SELECT id FROM products WHERE id = $1 FOR UPDATE', [id], db)) throw notFound('Produto');
    const row = variant_id
      ? await one('SELECT stock FROM product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE', [variant_id, id], db)
      : await one('SELECT stock FROM products WHERE id = $1', [id], db);
    if (!row) throw notFound('Variação');
    const after = row.stock + delta;
    if (after < 0) throw new AppError(422, 'NEGATIVE_STOCK', `O saldo atual é ${row.stock}; a saída não pode ser maior.`);
    if (variant_id) await query('UPDATE product_variants SET stock = $2 WHERE id = $1', [variant_id, after], db);
    else await query('UPDATE products SET stock = $2 WHERE id = $1', [id, after], db);
    await query("INSERT INTO inventory_movements (product_id, variant_id, type, quantity, stock_after, admin_id, note) VALUES ($1,$2,'adjustment',$3,$4,$5,$6)", [id, variant_id ?? null, delta, after, req.admin.id, note || 'Ajuste manual'], db);
  });
  await audit(req, 'stock', 'product', id, { variant_id, delta });
  res.json({ product: await fullProduct(id) });
}

/** Confere a assinatura binária: a extensão e o Content-Type enviados pelo navegador não são confiáveis. */
function imageExt(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
export async function upload(req, res) {
  if (!req.files?.length) throw new AppError(422, 'NO_FILE', 'Selecione ao menos uma imagem.');
  const files = req.files.map((f) => ({ buffer: f.buffer, ext: imageExt(f.buffer) }));
  if (files.some((f) => !f.ext)) throw new AppError(422, 'BAD_IMAGE', 'Envie imagens JPG, PNG ou WebP.');
  await fs.mkdir(env.uploadsDir, { recursive: true });
  const urls = [];
  for (const f of files) {
    const name = `${crypto.randomUUID()}.${f.ext}`;
    await fs.writeFile(path.join(env.uploadsDir, name), f.buffer);
    urls.push(`/uploads/${name}`);
  }
  res.status(201).json({ urls });
}

// ───────────── Cadastros simples (categorias, promoções, banners, cupons) ─────────────
const RESOURCES = {
  categories: { fields: ['name', 'icon', 'sort_order', 'active'], list: 'SELECT c.*, (SELECT count(*) FROM products WHERE category_id = c.id) AS product_count FROM categories c ORDER BY sort_order, name' },
  promotions: {
    fields: ['name', 'product_id', 'category_id', 'discount_type', 'discount_value', 'starts_at', 'ends_at', 'active'],
    list: `SELECT pr.*, p.name AS product_name, c.name AS category_name, p.price_cents,
      (pr.active AND pr.starts_at <= now() AND (pr.ends_at IS NULL OR pr.ends_at > now())) AS running
      FROM promotions pr LEFT JOIN products p ON p.id = pr.product_id LEFT JOIN categories c ON c.id = pr.category_id ORDER BY pr.active DESC, pr.created_at DESC, pr.id DESC`,
  },
  banners: {
    fields: ['image_url', 'title', 'subtitle', 'promo_text', 'button_label', 'link_url', 'sort_order', 'active', 'starts_at', 'ends_at'],
    list: 'SELECT *, (active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())) AS running FROM banners ORDER BY sort_order, id',
  },
  coupons: {
    fields: ['code', 'discount_type', 'discount_value', 'min_subtotal_cents', 'max_uses', 'starts_at', 'ends_at', 'active'],
    list: "SELECT c.*, (SELECT count(*) FROM orders WHERE coupon_id = c.id AND status = 'confirmed') AS used FROM coupons c ORDER BY active DESC, created_at DESC",
  },
};
export const resource = (table) => {
  const { fields, list } = RESOURCES[table];
  return {
    list: async (_req, res) => res.json({ items: await many(list) }),
    save: async (req, res) => {
      const b = { ...req.valid.body };
      const id = req.valid.params?.id;
      if (table === 'promotions') b.starts_at ??= new Date();
      const cols = [...fields];
      const values = fields.map((f) => b[f] ?? null);
      if (table === 'categories' && !id) { cols.push('slug'); values.push(slugify(b.name)); }
      const row = id
        ? await one(`UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`, [id, ...values])
        : await one(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, values);
      if (!row) throw notFound();
      await audit(req, id ? 'update' : 'create', table, row.id);
      res.status(id ? 200 : 201).json({ item: row });
    },
    remove: async (req, res) => {
      const { id } = req.valid.params;
      if (table === 'categories' && await one('SELECT 1 FROM products WHERE category_id = $1 LIMIT 1', [id])) throw new AppError(409, 'IN_USE', 'Há produtos nesta categoria. Mova-os ou desative a categoria.');
      if (!await one(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id])) throw notFound();
      await audit(req, 'delete', table, id);
      res.json({ ok: true });
    },
  };
};

// ───────────── Clientes e mensagens ─────────────
export async function customers(req, res) {
  const { q, page } = req.valid.query;
  const rows = await many(`SELECT u.id, u.name, u.email, u.phone, u.created_at, count(o.id) FILTER (WHERE o.status = 'confirmed') AS purchases,
      COALESCE(sum(o.total_cents) FILTER (WHERE o.status = 'confirmed'), 0)::bigint AS spent_cents, max(o.paid_at) AS last_purchase, count(*) OVER () AS full_count
    FROM users u LEFT JOIN orders o ON o.user_id = u.id WHERE u.anonymized_at IS NULL AND ($1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1)
    GROUP BY u.id ORDER BY u.created_at DESC, u.id DESC LIMIT ${PER_PAGE} OFFSET $2`, [q ? like(q) : null, (page - 1) * PER_PAGE]);
  res.json(paged(rows, page));
}
export async function customer(req, res) {
  const { id } = req.valid.params;
  const user = await one('SELECT id, name, email, phone, cpf, marketing_opt_in, created_at FROM users WHERE id = $1', [id]);
  if (!user) throw notFound('Cliente');
  const [addresses, list] = await Promise.all([
    many('SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id', [id]),
    many('SELECT id, created_at, paid_at, total_cents, status, payment_status, fulfillment_status FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200', [id]),
  ]);
  res.json({ customer: { ...user, addresses, orders: list } });
}
export const messages = async (_req, res) => res.json({ items: await many('SELECT * FROM contact_messages ORDER BY handled_at IS NOT NULL, created_at DESC LIMIT 200') });
export async function handleMessage(req, res) {
  await query('UPDATE contact_messages SET handled_at = CASE WHEN $2 THEN now() END WHERE id = $1', [req.valid.params.id, req.valid.body.handled]);
  res.json({ ok: true });
}
export const webhookEvents = async (_req, res) => res.json({ items: await many('SELECT id, topic, resource_id, status, attempts, error, order_id, received_at, processed_at FROM webhook_events ORDER BY received_at DESC LIMIT 100') });

// ───────────── Configurações, frete e equipe ─────────────
export const settings = async (_req, res) => res.json({
  settings: Object.fromEntries((await many('SELECT key, value FROM store_settings')).map((s) => [s.key, s.value])),
  shipping: await many('SELECT * FROM shipping_rates ORDER BY state'),
});
export async function saveSettings(req, res) {
  for (const [key, value] of Object.entries(req.valid.body)) await query('INSERT INTO store_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()', [key, String(value)]);
  await audit(req, 'update', 'settings', null, { keys: Object.keys(req.valid.body) });
  await settings(req, res);
}
export async function saveShipping(req, res) {
  await transaction(async (db) => {
    for (const r of req.valid.body.rates) await query('INSERT INTO shipping_rates (state, base_cents, per_kg_cents, days, active) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (state) DO UPDATE SET base_cents = $2, per_kg_cents = $3, days = $4, active = $5', [r.state, r.base_cents, r.per_kg_cents, r.days, r.active], db);
  });
  await audit(req, 'update', 'shipping_rates', null);
  await settings(req, res);
}

const ADMIN_COLS = 'id, name, email, role, active, last_login_at, created_at';
export const team = async (_req, res) => res.json({ items: await many(`SELECT ${ADMIN_COLS} FROM admin_users ORDER BY id`) });
export async function saveAdmin(req, res) {
  const { name, email, role, active, password } = req.valid.body;
  const id = req.valid.params?.id;
  if (!id && !password) throw new AppError(422, 'VALIDATION', 'Defina uma senha inicial.', { fields: { password: 'Defina uma senha inicial.' } });
  if (id === req.admin.id && (role !== 'owner' || !active)) throw new AppError(409, 'SELF_LOCK', 'Você não pode remover o próprio acesso de proprietário.');
  const hash = password ? await hashPassword(password) : null;
  const row = id
    ? await one(`UPDATE admin_users SET name=$2, email=$3, role=$4, active=$5, password_hash = COALESCE($6, password_hash) WHERE id = $1 RETURNING ${ADMIN_COLS}`, [id, name, email, role, active, hash])
    : await one(`INSERT INTO admin_users (name, email, role, active, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING ${ADMIN_COLS}`, [name, email, role, active, hash]);
  if (!row) throw notFound('Administrador');
  if (id && id !== req.admin.id && (password || !active)) await query('DELETE FROM sessions WHERE admin_id = $1', [id]);
  await audit(req, id ? 'update' : 'create', 'admin_user', row.id, { role, active });
  res.status(id ? 200 : 201).json({ item: row });
}
