import { many, one, query, transaction } from '../config/db.js';
import { AppError, notFound, randomToken, sha256 } from '../utils/index.js';
import { CART_COOKIE, clearCartCookie, setCartCookie } from './sessions.js';

/** Localiza o carrinho do cliente logado ou do visitante. Só cria quando `create` é true. */
export async function resolveCart(req, res, { create = false } = {}) {
  if (req.user) {
    const found = await one('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (found || !create) return found;
    return one('INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING *', [req.user.id]);
  }
  const token = req.cookies[CART_COOKIE];
  const found = token && await one('SELECT * FROM carts WHERE token_hash = $1', [sha256(token)]);
  if (found || !create) return found || null;
  const fresh = randomToken();
  const cart = await one('INSERT INTO carts (token_hash) VALUES ($1) RETURNING *', [sha256(fresh)]);
  setCartCookie(res, fresh);
  return cart;
}

/** Ao entrar na conta, os itens do visitante são somados ao carrinho salvo do cliente. */
export async function mergeGuestCart(req, res, userId) {
  const token = req.cookies[CART_COOKIE];
  if (!token) return;
  await transaction(async (db) => {
    const guest = await one('SELECT * FROM carts WHERE token_hash = $1 FOR UPDATE', [sha256(token)], db);
    if (!guest) return;
    const mine = await one('INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING id', [userId], db);
    await query(`INSERT INTO cart_items (cart_id, product_id, variant_id, quantity)
                 SELECT $1, product_id, variant_id, quantity FROM cart_items WHERE cart_id = $2
                 ON CONFLICT (cart_id, product_id, variant_id) DO UPDATE SET quantity = GREATEST(cart_items.quantity, EXCLUDED.quantity)`, [mine.id, guest.id], db);
    await query('DELETE FROM carts WHERE id = $1', [guest.id], db);
  });
  clearCartCookie(res);
}

const AVAILABLE = 'COALESCE(v.stock, p.stock)';

export async function cartLines(cartId) {
  if (!cartId) return [];
  return many(`SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity, p.name, p.short_description, c.category_name, p.slug, p.sku, c.image_url,
      v.name AS variant_name, v.color_hex,
      c.price_cents + COALESCE(v.price_delta_cents, 0) AS original_price_cents,
      c.effective_price_cents + COALESCE(v.price_delta_cents, 0) AS unit_price_cents,
      CASE WHEN c.visible AND (ci.variant_id IS NULL OR v.active) AND (ci.variant_id IS NOT NULL OR NOT c.has_variants) THEN ${AVAILABLE} ELSE 0 END AS available
    FROM cart_items ci JOIN products p ON p.id = ci.product_id JOIN product_catalog c ON c.id = p.id
    LEFT JOIN product_variants v ON v.id = ci.variant_id
    WHERE ci.cart_id = $1 ORDER BY ci.created_at, ci.id`, [cartId]);
}

export async function summarize(cart) {
  const lines = await cartLines(cart?.id);
  const items = lines.map((l) => ({
    ...l,
    line_total_cents: l.unit_price_cents * l.quantity,
    issue: l.available === 0 ? 'Produto indisponível no momento.' : l.available < l.quantity ? `Restam apenas ${l.available} em estoque.` : null,
  }));
  return {
    items,
    count: items.reduce((s, i) => s + i.quantity, 0),
    total_cents: items.reduce((s, i) => s + i.line_total_cents, 0),
    has_issues: items.some((i) => i.issue),
  };
}

const stockError = (available) => new AppError(409, 'OUT_OF_STOCK', available > 0 ? `Só temos ${available} unidade${available > 1 ? 's' : ''} disponíve${available > 1 ? 'is' : 'l'} deste item.` : 'Este produto está sem estoque no momento.', { available });

async function availability(productId, variantId) {
  const row = await one(`SELECT ${AVAILABLE} AS available, c.has_variants, v.id AS variant_id FROM products p
    JOIN product_catalog c ON c.id = p.id LEFT JOIN product_variants v ON v.product_id = p.id AND v.id = $2 AND v.active
    WHERE p.id = $1 AND c.visible`, [productId, variantId ?? null]);
  if (!row) throw notFound('Produto');
  if (row.has_variants && !row.variant_id) throw new AppError(422, 'VARIANT_REQUIRED', 'Escolha uma cor disponível.');
  if (!row.has_variants && variantId) throw notFound('Variação');
  return row.available;
}

export async function addItem(req, res, { product_id, variant_id, quantity }) {
  const available = await availability(product_id, variant_id);
  const cart = await resolveCart(req, res, { create: true });
  const current = await one('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3', [cart.id, product_id, variant_id ?? null]);
  if ((current?.quantity ?? 0) + quantity > Math.min(available, 99)) throw stockError(available);
  await query(`INSERT INTO cart_items (cart_id, product_id, variant_id, quantity) VALUES ($1,$2,$3,$4)
               ON CONFLICT (cart_id, product_id, variant_id) DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, $5)`, [cart.id, product_id, variant_id ?? null, quantity, Math.min(available, 99)]);
  return summarize(cart);
}

export async function updateItem(req, res, itemId, quantity) {
  const cart = await resolveCart(req, res);
  const item = cart && await one('SELECT * FROM cart_items WHERE id = $1 AND cart_id = $2', [itemId, cart.id]);
  if (!item) throw notFound('Item');
  const available = await availability(item.product_id, item.variant_id);
  if (quantity > item.quantity && quantity > available) throw stockError(available);
  await query('UPDATE cart_items SET quantity = $1 WHERE id = $2', [quantity, itemId]);
  return summarize(cart);
}

export async function removeItem(req, res, itemId) {
  const cart = await resolveCart(req, res);
  if (cart) await query('DELETE FROM cart_items WHERE id = $1 AND cart_id = $2', [itemId, cart.id]);
  return summarize(cart);
}
