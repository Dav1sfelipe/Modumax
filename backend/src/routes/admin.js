import { Router } from 'express';
import multer from 'multer';
import { limits, loadAdmin, requireRole, validate } from '../middlewares/index.js';
import { STATES, wrap } from '../utils/index.js';
import * as s from '../utils/schemas.js';
import * as admin from '../controllers/admin.js';

const { z } = s;
const r = Router();
const params = s.idParam;
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const search = z.string().trim().max(120).optional();
const flag = z.enum(['1', '']).optional().transform(Boolean);
const day = z.union([z.literal(''), z.iso.date()]).optional();
const blank = (schema) => z.union([z.literal('').transform(() => undefined), schema]).optional();
const PAYMENT = ['pending', 'awaiting_payment', 'approved', 'rejected', 'cancelled', 'refunded'];
const FULFILLMENT = ['awaiting_processing', 'preparing', 'shipped', 'in_transit', 'delivered', 'cancelled'];

r.post('/login', limits.loginIp, limits.login, validate({ body: z.object({ email: s.email, password: z.string('Informe a senha.').min(1, 'Informe a senha.').max(200) }) }), wrap(admin.login));
r.post('/logout', wrap(admin.logout));

// Tudo daqui em diante exige sessão administrativa; a leitura é liberada a partir de "viewer".
r.use(loadAdmin);
const manager = requireRole('manager');
const owner = requireRole('owner');

r.get('/me', admin.me);
r.post('/password', limits.sensitive, validate({ body: z.object({ current_password: z.string().min(1).max(200), password: s.adminPassword }) }), wrap(admin.changePassword));
r.get('/dashboard', validate({ query: z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }) }), wrap(admin.dashboard));

// ── Pedidos ──
r.get('/orders', validate({ query: z.object({ q: search, view: z.enum(['sales', 'attempts', 'attention', 'all']).default('sales'), payment_status: blank(z.enum(PAYMENT)), fulfillment_status: blank(z.enum(FULFILLMENT)), from: day, to: day, page }) }), wrap(admin.orders));
r.get('/orders/:id', validate({ params }), wrap(admin.order));
r.patch('/orders/:id/fulfillment', manager, validate({ params, body: z.object({ fulfillment_status: z.enum(FULFILLMENT), tracking_code: s.optionalText(80), note: s.optionalText(300) }) }), wrap(admin.updateFulfillment));
r.post('/orders/:id/sync', manager, validate({ params }), wrap(admin.syncOrder));
r.post('/orders/:id/cancel', manager, validate({ params }), wrap(admin.cancel));
r.post('/orders/:id/resolve', manager, validate({ params }), wrap(admin.resolveAttention));
r.post('/orders/:id/refund', owner, validate({ params }), wrap(admin.refund));

// ── Produtos ──
const dimension = z.number().positive('Use um valor maior que zero.').max(99_999).nullish();
const count = z.number().int().min(0).max(1_000_000);
const productBody = z.object({
  sku: s.text(2, 40, 'o SKU'), name: s.text(2, 140, 'o nome'), short_description: s.optionalText(200), description: s.optionalText(6000),
  category_id: z.number('Escolha a categoria.').int().positive(), price_cents: s.cents.min(100, 'O preço mínimo é R$ 1,00.'), stock: count.default(0), low_stock_threshold: count.default(3),
  width_cm: dimension, height_cm: dimension, depth_cm: dimension, weight_kg: z.number('Informe o peso.').positive('Informe o peso.').max(9999), material: s.optionalText(300),
  status: z.enum(['active', 'inactive', 'archived']).default('active'),
  images: z.array(z.object({ url: s.imageUrl, alt: s.optionalText(160) })).max(12).default([]),
  variants: z.array(z.object({ id: s.id.nullish(), name: s.text(1, 60, 'o nome da cor'), color_hex: z.string().regex(/^#[0-9a-f]{6}$/i).nullish().transform((v) => v ?? null), price_delta_cents: s.cents.default(0), stock: count.default(0), active: s.bool.default(true) })).max(20).default([]),
});
r.get('/products', validate({ query: z.object({ q: search, category_id: blank(s.id), status: blank(z.enum(['active', 'inactive', 'archived'])), low: flag, page }) }), wrap(admin.products));
r.get('/products/:id', validate({ params }), wrap(admin.product));
r.post('/products', manager, validate({ body: productBody }), wrap(admin.saveProduct));
r.put('/products/:id', manager, validate({ params, body: productBody }), wrap(admin.saveProduct));
r.patch('/products/:id/status', manager, validate({ params, body: z.object({ status: z.enum(['active', 'inactive', 'archived']) }) }), wrap(admin.setProductStatus));
r.delete('/products/:id', manager, validate({ params }), wrap(admin.deleteProduct));
r.post('/products/:id/stock', manager, validate({ params, body: z.object({ variant_id: s.id.nullish(), delta: z.number('Informe a quantidade.').int().min(-100_000).max(100_000).refine((v) => v !== 0, 'Informe uma quantidade diferente de zero.'), note: s.optionalText(200) }) }), wrap(admin.adjustStock));
const images = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 8 } });
r.post('/uploads', manager, images.array('images', 8), wrap(admin.upload));

// ── Cadastros ──
const sort = z.number().int().min(0).max(999).default(0);
const resources = {
  categories: z.object({ name: s.text(2, 60, 'o nome'), icon: z.string().regex(/^cat-[a-z]+$/).default('cat-decoracao'), sort_order: sort, active: s.bool.default(true) }),
  promotions: z.object({
    name: s.text(2, 100, 'o nome'), product_id: s.id.nullish(), category_id: s.id.nullish(), discount_type: z.enum(['percent', 'fixed_price']),
    discount_value: z.number('Informe o desconto.').int().min(1, 'Informe o desconto.').max(100_000_000), starts_at: s.dateTime, ends_at: s.dateTime, active: s.bool.default(true),
  }).superRefine((v, ctx) => {
    if (Boolean(v.product_id) === Boolean(v.category_id)) ctx.addIssue({ code: 'custom', path: ['product_id'], message: 'Escolha um produto ou uma categoria.' });
    if (v.discount_type === 'percent' && v.discount_value > 90) ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'O desconto máximo é 90%.' });
    if (v.discount_type === 'fixed_price' && !v.product_id) ctx.addIssue({ code: 'custom', path: ['discount_type'], message: 'Preço fixo só vale para um produto.' });
    if (v.starts_at && v.ends_at && v.ends_at <= v.starts_at) ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'O término deve ser depois do início.' });
  }),
  banners: z.object({ image_url: s.imageUrl, title: s.text(2, 90, 'o título'), subtitle: s.optionalText(160), promo_text: s.optionalText(60), button_label: s.optionalText(30), link_url: s.linkUrl.default('/produtos'), sort_order: sort, active: s.bool.default(true), starts_at: s.dateTime, ends_at: s.dateTime })
    .refine((v) => !v.starts_at || !v.ends_at || v.ends_at > v.starts_at, { path: ['ends_at'], message: 'O término deve ser depois do início.' }),
  coupons: z.object({
    code: z.string('Informe o código.').trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'Use de 3 a 30 letras, números, - ou _.'), discount_type: z.enum(['percent', 'fixed']),
    discount_value: z.number('Informe o desconto.').int().min(1, 'Informe o desconto.').max(100_000_000), min_subtotal_cents: s.cents.default(0), max_uses: z.number().int().positive().nullish(), starts_at: s.dateTime, ends_at: s.dateTime, active: s.bool.default(true),
  }).refine((v) => v.discount_type !== 'percent' || v.discount_value <= 90, { path: ['discount_value'], message: 'O desconto máximo é 90%.' }),
};
for (const [name, body] of Object.entries(resources)) {
  const c = admin.resource(name);
  r.get(`/${name}`, wrap(c.list));
  r.post(`/${name}`, manager, validate({ body }), wrap(c.save));
  r.put(`/${name}/:id`, manager, validate({ params, body }), wrap(c.save));
  r.delete(`/${name}/:id`, manager, validate({ params }), wrap(c.remove));
}

// ── Clientes, mensagens e registros ──
r.get('/customers', validate({ query: z.object({ q: search, page }) }), wrap(admin.customers));
r.get('/customers/:id', validate({ params }), wrap(admin.customer));
r.get('/messages', wrap(admin.messages));
r.patch('/messages/:id', manager, validate({ params, body: z.object({ handled: s.bool }) }), wrap(admin.handleMessage));
r.get('/webhooks', wrap(admin.webhookEvents));

// ── Configurações e equipe (proprietário) ──
const url = z.union([z.literal(''), z.string().trim().max(300).regex(/^https:\/\/[^\s"'<>]+$/, 'Informe um link https.')]).optional();
r.get('/settings', wrap(admin.settings));
r.put('/settings', owner, validate({
  body: z.object({
    company_name: s.text(2, 120, 'a razão social'), cnpj: s.optionalText(20), phone: s.optionalText(20), whatsapp: z.string().transform((v) => v.replace(/\D/g, '')).refine((v) => v === '' || /^\d{12,13}$/.test(v), 'Use o formato 55 + DDD + número.').optional(),
    email: s.email, address: s.optionalText(200), hours: s.optionalText(120), instagram: url, facebook: url, youtube: url, tiktok: url, demo_mode: z.enum(['true', 'false']),
  }),
}), wrap(admin.saveSettings));
r.put('/shipping', owner, validate({ body: z.object({ rates: z.array(z.object({ state: z.enum(STATES), base_cents: s.cents, per_kg_cents: s.cents, days: z.number().int().min(1).max(120), active: s.bool })).min(1).max(27) }) }), wrap(admin.saveShipping));
r.get('/team', owner, wrap(admin.team));
const teamBody = z.object({ name: s.text(2, 120, 'o nome'), email: s.email, role: z.enum(['owner', 'manager', 'viewer']), active: s.bool.default(true), password: z.union([z.literal('').transform(() => undefined), s.adminPassword]).optional() });
r.post('/team', owner, validate({ body: teamBody }), wrap(admin.saveAdmin));
r.put('/team/:id', owner, validate({ params, body: teamBody }), wrap(admin.saveAdmin));

export default r;
