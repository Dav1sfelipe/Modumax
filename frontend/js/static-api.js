// API da vitrine estática (GitHub Pages). Só é carregada quando a página traz <meta name="modumax-static">.
// Os arquivos em data/ são gerados por backend/scripts/build-pages.js a partir da loja real.
// Catálogo e carrinho funcionam (o carrinho fica no navegador do visitante); conta e contato exigem o servidor.

const MESSAGE = 'Esta função não está disponível aqui. Fale com a loja pela página de contato.';
const cache = new Map();

function load(base, name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`${base}/data/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    }));
  }
  return cache.get(name);
}

/** Mesmo critério do servidor: sem diferenciar maiúsculas nem acentos. */
const plain = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const flag = (v) => v === '1' || v === 'true';
const cents = (v) => (v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

function search(catalog, params) {
  const terms = plain(params.get('q')).split(/\s+/).filter(Boolean).slice(0, 6);
  const category = params.get('category');
  const min = cents(params.get('min'));
  const max = cents(params.get('max'));
  const launch = new Set(catalog.launch);
  const sort = catalog.order[params.get('sort')] ? params.get('sort') : 'relevance';
  const rank = new Map(catalog.order[sort].map((id, i) => [id, i]));
  const items = catalog.items
    .filter((p) => terms.every((t) => plain(`${p.name} ${p.category_name}`).includes(t)))
    .filter((p) => !category || p.category_slug === category)
    .filter((p) => (min === null || p.effective_price_cents >= min) && (max === null || p.effective_price_cents <= max))
    .filter((p) => !flag(params.get('in_stock')) || p.available > 0)
    .filter((p) => !flag(params.get('promo')) || p.promo_price_cents !== null)
    .filter((p) => !flag(params.get('launch')) || launch.has(p.id))
    .sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  const perPage = Math.min(Math.max(Number(params.get('per_page')) || 12, 1), 48);
  const page = Math.max(Number(params.get('page')) || 1, 1);
  return { items: items.slice((page - 1) * perPage, page * perPage), total: items.length, page, per_page: perPage, pages: Math.ceil(items.length / perPage) };
}

// ───────────── Carrinho no navegador ─────────────
// Guarda só produto, cor e quantidade. O resto vem do catálogo publicado, com as mesmas regras do servidor.
const CART = 'modumax-carrinho';
let memory = []; // usado quando o navegador bloqueia o armazenamento
function readCart() {
  let raw;
  try { raw = localStorage.getItem(CART); } catch { return memory; }
  try {
    const list = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter((e) => e && typeof e.slug === 'string' && Number.isInteger(e.quantity) && e.quantity > 0) : [];
  } catch { return []; }
}
function writeCart(list) {
  memory = list;
  try { localStorage.setItem(CART, JSON.stringify(list)); } catch { /* segue em memória até fechar a página */ }
}

async function summarize(base) {
  const entries = readCart();
  const products = await Promise.all(entries.map((e) => load(base, `products/${e.slug}`).catch(() => null)));
  const items = entries.flatMap((e, n) => {
    const p = products[n];
    const v = p?.variants.find((x) => x.id === e.variant_id);
    if (!p || (p.has_variants && !v)) return []; // saiu do catálogo
    const available = v ? v.available : p.available;
    const extra = v?.price_delta_cents ?? 0;
    const unit = p.effective_price_cents + extra;
    return [{
      id: e.id, product_id: p.id, variant_id: v?.id ?? null, quantity: e.quantity, name: p.name, short_description: p.short_description, category_name: p.category_name,
      slug: p.slug, sku: p.sku, image_url: p.image_url, variant_name: v?.name ?? null, color_hex: v?.color_hex ?? null, available,
      original_price_cents: p.price_cents + extra, unit_price_cents: unit, line_total_cents: unit * e.quantity,
      issue: available === 0 ? 'Produto indisponível no momento.' : available < e.quantity ? `Restam apenas ${available} em estoque.` : null,
    }];
  });
  return { items, count: items.reduce((s, i) => s + i.quantity, 0), total_cents: items.reduce((s, i) => s + i.line_total_cents, 0), has_issues: items.some((i) => i.issue) };
}

async function changeCart(method, itemId, body, base, ApiError) {
  const list = readCart();
  const entry = list.find((e) => e.id === itemId);
  if (method === 'DELETE') { writeCart(list.filter((e) => e !== entry)); return summarize(base); }
  if (itemId && !entry) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Item não encontrado.' });
  const slug = entry?.slug ?? (await load(base, 'catalog')).items.find((p) => p.id === body.product_id)?.slug;
  const p = slug && await load(base, `products/${slug}`).catch(() => null);
  if (!p) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Produto não encontrado.' });
  const variantId = (entry ? entry.variant_id : body.variant_id) ?? null;
  const variant = p.variants.find((v) => v.id === variantId);
  if (p.has_variants && !variant) throw new ApiError(422, { code: 'VARIANT_REQUIRED', message: 'Escolha uma cor disponível.' });
  const same = entry ?? list.find((e) => e.slug === slug && e.variant_id === variantId);
  const wanted = entry ? body.quantity : (same?.quantity ?? 0) + (body.quantity ?? 1);
  const available = Math.min(variant ? variant.available : p.available, 99);
  if (wanted > available && wanted > (entry?.quantity ?? 0)) {
    throw new ApiError(409, { code: 'OUT_OF_STOCK', message: available > 0 ? `Só temos ${available} ${available > 1 ? 'unidades disponíveis' : 'unidade disponível'} deste item.` : 'Este produto está sem estoque no momento.' });
  }
  if (same) same.quantity = wanted;
  else list.push({ id: Math.max(0, ...list.map((e) => e.id)) + 1, slug, variant_id: variantId, quantity: wanted });
  writeCart(list);
  return summarize(base);
}

export async function staticRequest(method, fullPath, base, ApiError, body) {
  const [path, query = ''] = fullPath.split('?');
  if (method === 'GET') {
    if (['/store', '/home'].includes(path)) return load(base, path.slice(1));
    if (path === '/cart') return summarize(base);
    if (path === '/auth/me') return { user: null };
    if (path === '/products') return search(await load(base, 'catalog'), new URLSearchParams(query));
    const product = path.match(/^\/products\/([a-z0-9-]+)$/);
    if (product) {
      try { return await load(base, `products/${product[1]}`); } catch { throw new ApiError(404, { code: 'NOT_FOUND', message: 'Produto não encontrado.' }); }
    }
  }
  const item = path.match(/^\/cart\/items(?:\/(\d+))?$/);
  if (item) return changeCart(method, item[1] ? Number(item[1]) : null, body, base, ApiError);
  throw new ApiError(503, { code: 'STATIC_SHOWCASE', message: MESSAGE });
}
