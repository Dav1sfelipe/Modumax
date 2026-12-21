import { many, one } from '../config/db.js';

const CARD = `id, slug, name, short_description, category_name, category_slug, price_cents, promo_price_cents,
  effective_price_cents, discount_percent, available, has_variants, image_url, hover_image_url, is_demo, created_at`;
const LAUNCH_DAYS = 45;

const SORT = {
  relevance: 'available > 0 DESC, sold DESC, created_at DESC, id DESC',
  best_sellers: 'sold DESC, created_at DESC, id DESC',
  newest: 'created_at DESC, id DESC',
  price_asc: 'effective_price_cents ASC, id',
  price_desc: 'effective_price_cents DESC, id',
  discount: 'discount_percent DESC, id',
};
export const SORTS = Object.keys(SORT);

/** Busca sem diferenciar acentos (sem depender de extensões do PostgreSQL). */
const plain = (expr) => `translate(lower(${expr}), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')`;

export async function searchProducts({ q, category, min, max, in_stock, promo, best, launch, sort = 'relevance', page = 1, per_page = 12 }) {
  const where = ['visible'];
  const params = [];
  const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
  for (const term of (q || '').split(/\s+/).filter(Boolean).slice(0, 6)) add(`(${plain("name || ' ' || category_name")} LIKE '%' || ${plain('?::text')} || '%' ESCAPE '\\')`, term.replace(/[\\%_]/g, '\\$&'));
  if (category) add('category_slug = ?', category);
  if (min != null) add('effective_price_cents >= ?', min);
  if (max != null) add('effective_price_cents <= ?', max);
  if (in_stock) where.push('available > 0');
  if (promo) where.push('promo_price_cents IS NOT NULL');
  if (best) where.push('sold > 0');
  if (launch) where.push(`created_at > now() - interval '${LAUNCH_DAYS} days'`);
  const filter = where.join(' AND ');
  const { total } = await one(`SELECT count(*) AS total FROM product_catalog WHERE ${filter}`, params);
  const items = await many(`SELECT ${CARD} FROM product_catalog WHERE ${filter} ORDER BY ${SORT[sort]} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, per_page, (page - 1) * per_page]);
  return { items, total, page, per_page, pages: Math.ceil(total / per_page) };
}

export async function getProductBySlug(slug) {
  const product = await one('SELECT * FROM product_catalog WHERE slug = $1 AND visible', [slug]);
  if (!product) return null;
  const [images, variants, related] = await Promise.all([
    many('SELECT url, alt FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [product.id]),
    many(`SELECT v.id, v.name, v.color_hex, v.price_delta_cents,
            GREATEST(v.stock - COALESCE((SELECT sum(r.quantity) FROM active_reservations r WHERE r.variant_id = v.id), 0), 0)::int AS available
          FROM product_variants v WHERE v.product_id = $1 AND v.active ORDER BY v.sort_order, v.id`, [product.id]),
    many(`SELECT ${CARD} FROM product_catalog WHERE visible AND id <> $1
          ORDER BY (category_id = $2) DESC, available > 0 DESC, sold DESC, id DESC LIMIT 4`, [product.id, product.category_id]),
  ]);
  const { stock: _s, status: _st, low_stock_threshold: _l, visible: _v, sold: _sold, ...publicFields } = product;
  return { ...publicFields, images, variants, related };
}

export const listCategories = () => many(`SELECT c.id, c.name, c.slug, c.icon, count(p.id) AS product_count
  FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.status = 'active'
  WHERE c.active GROUP BY c.id ORDER BY c.sort_order, c.name`);

export const activeBanners = () => many(`SELECT id, image_url, title, subtitle, promo_text, button_label, link_url FROM banners
  WHERE active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) ORDER BY sort_order, id`);

export async function storeInfo() {
  const [settings, shipping] = await Promise.all([
    many('SELECT key, value FROM store_settings'),
    one('SELECT count(*) FILTER (WHERE active) AS active, count(*) AS total FROM shipping_rates'),
  ]);
  return { ...Object.fromEntries(settings.map((s) => [s.key, s.value])), ships_nationwide: shipping.total === 27 && shipping.active === 27 };
}
