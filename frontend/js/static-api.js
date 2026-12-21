// API da vitrine estática (GitHub Pages). Só é carregada quando a página traz <meta name="modumax-static">.
// Os arquivos em data/ são gerados por backend/scripts/build-pages.js a partir da loja real.
// Leitura do catálogo funciona; tudo que grava (carrinho, conta, pedidos, contato) responde com um aviso.

const MESSAGE = 'Esta é a vitrine estática do GitHub Pages. Carrinho, conta e compras funcionam só na loja completa, com servidor.';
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
  const best = new Set(catalog.best);
  const launch = new Set(catalog.launch);
  const sort = catalog.order[params.get('sort')] ? params.get('sort') : 'relevance';
  const rank = new Map(catalog.order[sort].map((id, i) => [id, i]));
  const items = catalog.items
    .filter((p) => terms.every((t) => plain(`${p.name} ${p.category_name}`).includes(t)))
    .filter((p) => !category || p.category_slug === category)
    .filter((p) => (min === null || p.effective_price_cents >= min) && (max === null || p.effective_price_cents <= max))
    .filter((p) => !flag(params.get('in_stock')) || p.available > 0)
    .filter((p) => !flag(params.get('promo')) || p.promo_price_cents !== null)
    .filter((p) => !flag(params.get('best')) || best.has(p.id))
    .filter((p) => !flag(params.get('launch')) || launch.has(p.id))
    .sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  const perPage = Math.min(Math.max(Number(params.get('per_page')) || 12, 1), 48);
  const page = Math.max(Number(params.get('page')) || 1, 1);
  return { items: items.slice((page - 1) * perPage, page * perPage), total: items.length, page, per_page: perPage, pages: Math.ceil(items.length / perPage) };
}

export async function staticRequest(method, fullPath, base, ApiError) {
  const [path, query = ''] = fullPath.split('?');
  if (method === 'GET') {
    if (['/store', '/home', '/cart'].includes(path)) return load(base, path.slice(1));
    if (path === '/auth/me') return { user: null };
    if (path === '/products') return search(await load(base, 'catalog'), new URLSearchParams(query));
    const product = path.match(/^\/products\/([a-z0-9-]+)$/);
    if (product) {
      try { return await load(base, `products/${product[1]}`); } catch { throw new ApiError(404, { code: 'NOT_FOUND', message: 'Produto não encontrado.' }); }
    }
  }
  throw new ApiError(503, { code: 'STATIC_SHOWCASE', message: MESSAGE });
}
