// Gera a vitrine estática para o GitHub Pages a partir de uma loja em execução.
// Uso: node backend/scripts/build-pages.js --api http://localhost:3000 --base /Modumax --out _site
// - copia o frontend da loja (sem o painel /admin, que depende do servidor);
// - salva em data/ as respostas públicas da API (loja, início, catálogo e cada produto);
// - cria uma página por produto (produto/<slug>.html), já que o Pages não tem rotas dinâmicas;
// - ajusta os caminhos absolutos ("/css/...", "/produtos") para o endereço do Pages ("/Modumax/...").
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const front = path.join(root, 'frontend');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const apiUrl = arg('api', 'http://localhost:3000').replace(/\/+$/, '');
const base = arg('base', '').replace(/\/+$/, '');
const out = path.resolve(arg('out', path.join(root, '_site')));
if (base && !/^\/[\w.-]+(\/[\w.-]+)*$/.test(base)) throw new Error(`--base inválido: ${base}`);

async function get(p) {
  const res = await fetch(`${apiUrl}/api${p}`);
  if (!res.ok) throw new Error(`GET /api${p} respondeu ${res.status}`);
  return res.json();
}

// Rotas e pastas da loja que aparecem como caminhos absolutos no HTML, JS, CSS e nos dados.
const ROUTES = 'css|js|assets|uploads|produtos|produto|carrinho|checkout|pedido|entrar|cadastro|recuperar-senha|redefinir-senha|conta|sobre|contato|privacidade|termos';
const PREFIXED = new RegExp(`(["'\`(])/(?=(?:${ROUTES})(?:[/"'\`?#)]|$))`, 'g');
function rebase(text) {
  if (!base) return text;
  return text
    .replace(PREFIXED, `$1${base}/`)
    .replace(/href="\/"/g, `href="${base}/"`) // link para a página inicial
    .replace(/\['\/', /g, `['${base}/', `) // item "Início" do menu
    .replace(/location\.href = '\/'/g, `location.href = '${base}/'`);
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dst);
    else await fs.copyFile(src, dst);
  }
}

async function rebaseTree(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await rebaseTree(file);
    else if (/\.(html|js|css|json)$/.test(entry.name)) await fs.writeFile(file, rebase(await fs.readFile(file, 'utf8')));
  }
}

const writeJson = async (name, data) => {
  const file = path.join(out, 'data', `${name}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data));
};

// Busca todas as páginas de uma listagem e devolve os produtos na ordem do servidor.
async function listAll(params) {
  const items = [];
  for (let page = 1; ; page++) {
    const data = await get(`/products?${new URLSearchParams({ ...params, per_page: 48, page })}`);
    items.push(...data.items);
    if (page >= data.pages) return items;
  }
}

await fs.rm(out, { recursive: true, force: true });
for (const dir of ['css', 'js', 'assets']) await copyDir(path.join(front, dir), path.join(out, dir));
await fs.rm(path.join(out, 'js', 'admin'), { recursive: true, force: true });
await fs.copyFile(path.join(front, 'index.html'), path.join(out, 'index.html'));
for (const file of await fs.readdir(path.join(front, 'pages'))) await fs.copyFile(path.join(front, 'pages', file), path.join(out, file));

await writeJson('store', await get('/store'));
await writeJson('home', await get('/home'));
await writeJson('cart', await get('/cart'));

const SORTS = ['relevance', 'best_sellers', 'newest', 'price_asc', 'price_desc', 'discount'];
const order = {};
let items = [];
for (const sort of SORTS) {
  const list = await listAll({ sort });
  order[sort] = list.map((p) => p.id);
  if (!items.length) items = list;
}
const best = (await listAll({ best: 1 })).map((p) => p.id);
const launch = (await listAll({ launch: 1 })).map((p) => p.id);
await writeJson('catalog', { items, order, best, launch });

const productPage = await fs.readFile(path.join(front, 'pages', 'produto.html'), 'utf8');
await fs.mkdir(path.join(out, 'produto'), { recursive: true });
for (const { slug } of items) {
  await writeJson(`products/${slug}`, await get(`/products/${encodeURIComponent(slug)}`));
  await fs.writeFile(path.join(out, 'produto', `${slug}.html`), productPage);
}
await fs.rm(path.join(out, 'produto.html'));

// A meta liga o modo vitrine no frontend (frontend/js/static-api.js).
for (const file of (await fs.readdir(out, { recursive: true })).filter((f) => f.endsWith('.html'))) {
  const full = path.join(out, file);
  const html = await fs.readFile(full, 'utf8');
  if (!html.includes('<head>')) throw new Error(`${file} sem <head>`);
  await fs.writeFile(full, html.replace('<head>', `<head>\n  <meta name="modumax-static" content="${base}">`));
}
await rebaseTree(out);
await fs.writeFile(path.join(out, '.nojekyll'), '');

console.log(`✔ vitrine gerada em ${path.relative(root, out) || out}: ${items.length} produtos, base "${base || '/'}"`);
