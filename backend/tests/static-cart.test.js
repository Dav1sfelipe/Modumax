// Carrinho da versão publicada no GitHub Pages: roda no navegador, sem servidor, e precisa seguir as mesmas regras.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const base = { effective_price_cents: 1000, price_cents: 1000, image_url: null, category_name: 'Sofás', short_description: 'x' };
const files = {
  'products/mesa': { ...base, id: 1, slug: 'mesa', sku: 'M1', name: 'Mesa', available: 2, has_variants: false, variants: [] },
  'products/sofa': { ...base, id: 2, slug: 'sofa', sku: 'S1', name: 'Sofá', available: 5, has_variants: true, variants: [{ id: 7, name: 'Azul', available: 1, price_delta_cents: 500 }] },
};
files.catalog = { items: Object.values(files) };
globalThis.fetch = async (url) => { const data = files[url.match(/data\/(.+)\.json$/)[1]]; return { ok: Boolean(data), status: data ? 200 : 404, json: async () => data }; };
class ApiError extends Error { constructor(status, { code, message }) { super(message); this.status = status; this.code = code; } }
const { staticRequest } = await import('../../frontend/js/static-api.js');
const call = (method, path, body) => staticRequest(method, path, '/Modumax', ApiError, body);

test('adiciona, soma, respeita estoque e cor, altera e remove', async () => {
  assert.equal((await call('GET', '/cart')).count, 0);
  await call('POST', '/cart/items', { product_id: 1, quantity: 1 });
  const cart = await call('POST', '/cart/items', { product_id: 1, quantity: 1 });
  assert.deepEqual([cart.count, cart.items.length, cart.items[0].sku], [2, 1, 'M1']);
  await assert.rejects(call('POST', '/cart/items', { product_id: 1, quantity: 1 }), { code: 'OUT_OF_STOCK' });
  await assert.rejects(call('POST', '/cart/items', { product_id: 2 }), { code: 'VARIANT_REQUIRED' });
  await assert.rejects(call('POST', '/cart/items', { product_id: 99 }), { code: 'NOT_FOUND' });
  const two = await call('POST', '/cart/items', { product_id: 2, variant_id: 7, quantity: 1 });
  assert.deepEqual([two.items[1].variant_name, two.items[1].line_total_cents], ['Azul', 1500]);
  assert.equal((await call('PATCH', `/cart/items/${two.items[0].id}`, { quantity: 1 })).count, 2);
  assert.equal((await call('DELETE', `/cart/items/${two.items[0].id}`)).count, 1);
  assert.equal((await call('GET', '/cart')).items[0].slug, 'sofa');
});

test('carrinho corrompido ou com produto fora do catálogo não quebra a página', async () => {
  store.set('modumax-carrinho', JSON.stringify([{ id: 1, slug: 'saiu', variant_id: null, quantity: 1 }]));
  assert.equal((await call('GET', '/cart')).count, 0);
  store.set('modumax-carrinho', '{quebrado');
  assert.equal((await call('GET', '/cart')).count, 0);
  await assert.rejects(call('POST', '/contact', {}), { status: 503 });
});
