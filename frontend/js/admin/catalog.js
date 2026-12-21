// Produtos, categorias, promoções, banners e cupons.
import { $, api, busy, check, confirmModal, date, dateTime, digits, field, handleForm, html, icon, img, masks, money, mount, on, openModal, pill, toast, toCents } from '../core.js';
import { ctx, route } from './app.js';
import { pager } from './sales.js';

const STATUS = { active: ['Ativo', 'ok'], inactive: ['Inativo', 'warn'], archived: ['Arquivado', ''] };
const number = (v) => (String(v ?? '').trim() === '' ? null : Number(String(v).replace(',', '.')));
const toLocal = (v) => { if (!v) return ''; const d = new Date(v); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const toIso = (v) => (v ? new Date(v).toISOString() : null);
const period = (i) => [i.starts_at && `de ${date(i.starts_at)}`, i.ends_at && `até ${date(i.ends_at)}`].filter(Boolean).join(' ') || 'Sem prazo';

async function sendImages(files) {
  const form = new FormData();
  for (const f of files) form.append('images', f);
  return (await api.post('/admin/uploads', form)).urls;
}

// ───────────── Produtos ─────────────
export async function products(root, { params }) {
  const f = { q: '', category_id: '', status: '', low: '', page: 1, ...Object.fromEntries(params) };
  const { items: cats } = await api.get('/admin/categories');
  mount(root, html`<div class="view-head"><h1>Produtos</h1>${ctx.can('manager') && html`<a class="btn btn-primary" href="#/produto/novo">${icon('plus')} Novo produto</a>`}</div>
    <section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" placeholder="Nome ou SKU"></label><label>Categoria<select name="category_id"><option value="">Todas</option>${cats.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select></label><label>Situação<select name="status"><option value="">Ativos e inativos</option>${Object.entries(STATUS).map(([k, [l]]) => html`<option value="${k}">${l}</option>`)}</select></label><label class="check"><input type="checkbox" name="low" value="1" ${f.low && html`checked`}><span>Só estoque baixo</span></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/products', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Produto</th><th>Categoria</th><th class="num">Preço</th><th class="num">Estoque</th><th class="num">Vendidos</th><th>Situação</th><th></th></tr></thead><tbody>${d.items.map((p) => html`<tr>
      <td><div class="row-product"><img src="${img(p.image_url, 120, 100)}" alt="" loading="lazy"><span><strong>${p.name}</strong><small>${p.sku}${p.is_demo && ', dado de teste'}</small></span></div></td><td data-l="Categoria">${p.category_name}</td>
      <td data-l="Preço" class="num"><span>${money(p.promo_price_cents ?? p.price_cents)}${p.promo_price_cents && html`<small><s>${money(p.price_cents)}</s></small>`}</span></td>
      <td data-l="Estoque" class="num"><span>${p.stock <= p.low_stock_threshold ? html`<span class="pill bad">${p.stock}</span>` : p.stock}${p.available < p.stock && html`<small>${p.stock - p.available} em reserva</small>`}</span></td><td data-l="Vendidos" class="num">${p.sold}</td><td data-l="Situação">${pill(STATUS, p.status)}</td>
      <td class="actions"><a class="btn btn-soft btn-sm" href="#/produto/${p.id}">${ctx.can('manager') ? 'Editar' : 'Ver'}</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">Nenhum produto encontrado.</p>`);
  };
  const form = $('form', root);
  form.onsubmit = (ev) => ev.preventDefault();
  let wait;
  form.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { Object.assign(f, { low: '' }, Object.fromEntries(new FormData(form)), { page: 1 }); busy(null, load); }, 300); };
  on(root, 'click', '[data-page]', (b) => { f.page = b.dataset.page; busy(b, load); });
  await load();
}

const MOVE = { initial: 'Saldo inicial', sale: 'Venda', return: 'Devolução', adjustment: 'Ajuste' };
export async function productForm(root, { id }) {
  const isNew = id === 'novo';
  const [{ items: cats }, loaded] = await Promise.all([api.get('/admin/categories'), isNew ? null : api.get(`/admin/products/${digits(id)}`)]);
  const p = loaded?.product ?? { images: [], variants: [], movements: [], status: 'active', low_stock_threshold: 3 };
  let images = p.images.map(({ url, alt }) => ({ url, alt }));
  let variants = p.variants.map((v) => ({ ...v }));
  const editable = ctx.can('manager');
  const dim = (name, label) => field({ name, label, value: p[name] ?? '', required: false, cls: 'c2', inputmode: 'decimal' });

  mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/produtos" aria-label="Voltar para produtos">${icon('arrow-left')}</a><h1>${isNew ? 'Novo produto' : p.name}</h1>${!isNew && pill(STATUS, p.status)}</div>
      <div>${!isNew && p.status === 'active' && html`<a class="btn btn-soft btn-sm" href="/produto/${p.slug}" target="_blank">Ver na loja</a>`}${!isNew && editable && html`<button class="btn btn-soft btn-sm" type="button" data-promo>${icon('tag')} Criar promoção</button><button class="btn btn-danger btn-sm" type="button" data-delete>${icon('trash-2')} Excluir</button>`}</div></div>
    <form class="cols"><fieldset class="stack plain" ${!editable && html`disabled`}>
      <section class="box"><h2>Informações</h2><div class="form-grid">${field({ name: 'name', label: 'Nome', value: p.name, cls: 'c4', maxlength: 140 })}${field({ name: 'sku', label: 'SKU', value: p.sku, cls: 'c2', maxlength: 40 })}
        ${field({ name: 'short_description', label: 'Resumo', value: p.short_description, required: false, maxlength: 200, hint: 'Aparece no card do produto.' })}${field({ name: 'description', label: 'Descrição completa', type: 'textarea', value: p.description, required: false, maxlength: 6000 })}</div></section>
      <section class="box"><h2>Fotos</h2><div class="images"></div><p class="muted">JPG, PNG ou WebP de até 5 MB. A primeira foto é a principal.</p></section>
      <section class="box"><div class="box-head"><h2>Cores e variações</h2>${editable && html`<button class="btn btn-soft btn-sm" type="button" data-add-variant>${icon('plus')} Adicionar cor</button>`}</div><div id="variants"></div></section>
      <section class="box"><h2>Medidas e material</h2><div class="form-grid">${dim('width_cm', 'Largura (cm)')}${dim('height_cm', 'Altura (cm)')}${dim('depth_cm', 'Profundidade (cm)')}${field({ name: 'weight_kg', label: 'Peso (kg)', value: p.weight_kg ?? '', cls: 'c2', inputmode: 'decimal', hint: 'Usado no frete.' })}${field({ name: 'material', label: 'Material', value: p.material, required: false, cls: 'c4', maxlength: 300 })}</div></section></fieldset>
      <div class="stack"><fieldset class="stack plain" ${!editable && html`disabled`}><section class="box stack"><h2>Venda</h2>${field({ name: 'price_cents', label: 'Preço (R$)', mask: 'money', value: p.price_cents ?? '' })}${p.promo_price_cents && html`<p class="muted">Em promoção por ${money(p.promo_price_cents)}.</p>`}
        ${field({ name: 'category_id', label: 'Categoria', value: p.category_id ?? '', options: [['', 'Escolha'], ...cats.map((c) => [c.id, c.name])] })}${field({ name: 'status', label: 'Situação', value: p.status, options: [['active', 'Ativo: visível na loja'], ['inactive', 'Inativo: oculto'], ['archived', 'Arquivado']] })}
        ${editable && html`<button class="btn btn-primary btn-block" type="submit">${isNew ? 'Cadastrar produto' : 'Salvar alterações'}</button>`}</section>
      <section class="box stack"><h2>Estoque</h2>${isNew ? html`<div id="stock-new">${field({ name: 'stock', label: 'Quantidade inicial', type: 'number', min: 0, value: 0 })}</div>` : html`<p><strong class="tnum">${p.variants.length ? p.variants.filter((v) => v.active).reduce((s, v) => s + v.stock, 0) : p.stock}</strong> em estoque, ${p.available} disponíveis para venda</p>${editable && html`<button class="btn btn-soft" type="button" data-stock>Movimentar estoque</button>`}`}
        ${field({ name: 'low_stock_threshold', label: 'Avisar quando chegar a', type: 'number', min: 0, value: p.low_stock_threshold })}</section></fieldset>
      ${p.movements.length > 0 && html`<section class="box"><h2>Movimentações</h2><ul class="log">${p.movements.slice(0, 12).map((m) => html`<li><strong>${m.quantity > 0 ? '+' : ''}${m.quantity}</strong> ${MOVE[m.type]}${m.variant_name && ` (${m.variant_name})`}, saldo ${m.stock_after}<small>${dateTime(m.created_at)}${m.admin_name && `, ${m.admin_name}`}${m.note && `. ${m.note}`}</small></li>`)}</ul></section>`}</div></form>`);
  const form = $('form', root);

  const drawImages = () => mount($('.images', root), html`${images.map((im, i) => html`<figure><img src="${img(im.url, 300, 250)}" alt="Foto ${i + 1}">${i === 0 && html`<span class="pill main-tag">Principal</span>`}<figcaption>${i > 0 && html`<button class="icon-btn" type="button" data-img-left="${i}" aria-label="Mover para a esquerda">${icon('arrow-left')}</button>`}<button class="icon-btn" type="button" data-img-del="${i}" aria-label="Remover foto">${icon('trash-2')}</button></figcaption></figure>`)}
    ${editable && images.length < 12 && html`<label class="dropzone">${icon('image-plus')}<span>Enviar fotos</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple data-upload></label>`}`);
  const drawVariants = () => {
    mount($('#variants', root), variants.length ? html`${variants.map((v, i) => html`<div class="variant" data-v="${i}">${field({ name: `v${i}_name`, label: 'Cor', value: v.name, maxlength: 60 })}<div class="field"><label>Tom</label><input type="color" name="v${i}_hex" value="${v.color_hex ?? '#E9DDD0'}" aria-label="Tom da cor"></div>${field({ name: `v${i}_delta`, label: 'Acréscimo (R$)', mask: 'money', value: v.price_delta_cents || '', required: false })}
      ${v.id ? html`<div class="field"><span class="label">Estoque</span><span>${v.stock}</span></div>` : field({ name: `v${i}_stock`, label: 'Estoque', type: 'number', min: 0, value: v.stock ?? 0 })}${check({ name: `v${i}_active`, label: 'Ativa', checked: v.active !== false })}<button class="icon-btn" type="button" data-del-variant="${i}" aria-label="Remover cor">${icon('trash-2')}</button></div>`)}` : html`<p class="muted">Produto em versão única. Adicione cores para controlar o estoque de cada uma.</p>`);
    const single = $('#stock-new', root);
    if (single) single.hidden = variants.length > 0;
  };
  const readVariants = () => variants.map((v, i) => { const e = form.elements; return { ...v, name: e[`v${i}_name`].value, color_hex: e[`v${i}_hex`].value, price_delta_cents: toCents(e[`v${i}_delta`].value), stock: v.id ? v.stock : Number(e[`v${i}_stock`].value), active: e[`v${i}_active`].checked }; });
  drawImages();
  drawVariants();

  on(root, 'change', '[data-upload]', (input) => { if (input.files.length) busy(input.closest('label'), async () => { const urls = await sendImages([...input.files].slice(0, 8)); images.push(...urls.map((url) => ({ url, alt: '' }))); images = images.slice(0, 12); drawImages(); }); });
  on(root, 'click', '[data-img-del]', (b) => { images.splice(b.dataset.imgDel, 1); drawImages(); });
  on(root, 'click', '[data-img-left]', (b) => { const i = Number(b.dataset.imgLeft); [images[i - 1], images[i]] = [images[i], images[i - 1]]; drawImages(); });
  on(root, 'click', '[data-add-variant]', () => { variants = [...readVariants(), { name: '', color_hex: '#D9C9B4', price_delta_cents: 0, stock: 0, active: true }]; drawVariants(); });
  on(root, 'click', '[data-del-variant]', (b) => { variants = readVariants(); variants.splice(b.dataset.delVariant, 1); drawVariants(); });
  on(root, 'click', '[data-delete]', async (b) => {
    if (!await confirmModal({ title: 'Excluir produto', message: 'Se o produto já apareceu em algum pedido, ele é arquivado para manter o histórico. Caso contrário, é apagado de vez.', action: 'Excluir', danger: true })) return;
    busy(b, async () => { const r = await api.del(`/admin/products/${p.id}`); toast(r.result === 'archived' ? 'Produto arquivado.' : 'Produto excluído.'); location.hash = '#/produtos'; });
  });
  on(root, 'click', '[data-promo]', () => promotionModal({ product_id: p.id, product_name: p.name }, cats));
  on(root, 'click', '[data-stock]', () => {
    const active = p.variants;
    const d = openModal({ title: 'Movimentar estoque', body: html`<form class="form-grid">${active.length > 0 && field({ name: 'variant_id', label: 'Cor', options: active.map((v) => [v.id, `${v.name} (saldo ${v.stock})`]) })}
      ${field({ name: 'direction', label: 'Tipo', options: [['1', 'Entrada'], ['-1', 'Saída']], cls: 'c3' })}${field({ name: 'amount', label: 'Quantidade', type: 'number', min: 1, value: 1, cls: 'c3' })}${field({ name: 'note', label: 'Motivo', required: false, maxlength: 200 })}<div class="modal-actions"><button class="btn btn-primary" type="submit">Registrar</button></div></form>` });
    handleForm($('form', d), async (v) => { await api.post(`/admin/products/${p.id}/stock`, { variant_id: v.variant_id ? Number(v.variant_id) : null, delta: Number(v.direction) * Number(v.amount), note: v.note }); d.close(); toast('Estoque atualizado.'); route(); });
  });
  handleForm(form, async (v) => {
    const body = {
      sku: v.sku, name: v.name, short_description: v.short_description, description: v.description, category_id: Number(v.category_id), price_cents: toCents(v.price_cents), status: v.status,
      stock: Number(v.stock || 0), low_stock_threshold: Number(v.low_stock_threshold), width_cm: number(v.width_cm), height_cm: number(v.height_cm), depth_cm: number(v.depth_cm), weight_kg: number(v.weight_kg), material: v.material, images,
      variants: readVariants().map(({ id: vid, name, color_hex, price_delta_cents, stock, active }) => ({ id: vid, name, color_hex, price_delta_cents, stock, active })),
    };
    const r = isNew ? await api.post('/admin/products', body) : await api.put(`/admin/products/${p.id}`, body);
    toast(isNew ? 'Produto cadastrado.' : 'Alterações salvas.');
    if (isNew) location.hash = `#/produto/${r.product.id}`; else route();
  });
}

// ───────────── Cadastros em janela ─────────────
function editor({ title, body, path, item, parse, after = route }) {
  const d = openModal({ title, className: 'large', body: html`<form class="form-grid">${body}<div class="modal-actions"><button class="btn btn-soft" type="button" data-close>Cancelar</button><button class="btn btn-primary" type="submit">Salvar</button></div></form>` });
  handleForm($('form', d), async (v) => {
    const data = parse(v);
    if (item?.id) await api.put(`/admin/${path}/${item.id}`, data); else await api.post(`/admin/${path}`, data);
    d.close(); toast('Salvo.'); after();
  });
  return d;
}
const remover = (root, path, message) => on(root, 'click', '[data-del]', async (b) => { if (await confirmModal({ title: 'Excluir', message, action: 'Excluir', danger: true })) busy(b, async () => { await api.del(`/admin/${path}/${b.dataset.del}`); toast('Excluído.'); route(); }); });
const rowActions = (i) => ctx.can('manager') && html`<button class="btn btn-soft btn-sm" type="button" data-edit="${i.id}">Editar</button> <button class="icon-btn" type="button" data-del="${i.id}" aria-label="Excluir">${icon('trash-2')}</button>`;
const newButton = (label) => ctx.can('manager') && html`<button class="btn btn-primary" type="button" data-new>${icon('plus')} ${label}</button>`;
const running = (i) => (i.running ? html`<span class="pill ok">No ar</span>` : !i.active ? html`<span class="pill">Desativado</span>` : i.starts_at && new Date(i.starts_at) > new Date() ? html`<span class="pill info">Agendado</span>` : html`<span class="pill">Encerrado</span>`);
const dates = (i) => html`${field({ name: 'starts_at', label: 'Início', type: 'datetime-local', value: toLocal(i.starts_at), required: false, cls: 'c3' })}${field({ name: 'ends_at', label: 'Término', type: 'datetime-local', value: toLocal(i.ends_at), required: false, cls: 'c3' })}`;
const wire = (root, items, edit) => { on(root, 'click', '[data-new]', () => edit({ active: true })); on(root, 'click', '[data-edit]', (b) => edit(items.find((i) => i.id === Number(b.dataset.edit)))); };

export async function categories(root) {
  const { items } = await api.get('/admin/categories');
  mount(root, html`<div class="view-head"><h1>Categorias</h1>${newButton('Nova categoria')}</div><section class="box"><div class="table-wrap"><table class="cards-sm"><thead><tr><th>Categoria</th><th class="num">Produtos</th><th class="num">Ordem</th><th>Situação</th><th></th></tr></thead><tbody>${items.map((c) => html`<tr><td><span class="row-product">${icon(c.icon)}<strong>${c.name}</strong></span></td><td data-l="Produtos" class="num">${c.product_count}</td><td data-l="Ordem" class="num">${c.sort_order}</td><td data-l="Situação">${c.active ? html`<span class="pill ok">Ativa</span>` : html`<span class="pill">Oculta</span>`}</td><td class="actions">${rowActions(c)}</td></tr>`)}</tbody></table></div></section>`);
  const ICONS = [['cat-sofas', 'Sofá'], ['cat-quartos', 'Cama'], ['cat-jantar', 'Mesa de jantar'], ['cat-armarios', 'Armário'], ['cat-paineis', 'TV e rack'], ['cat-escritorio', 'Cadeira de escritório'], ['cat-cozinhas', 'Cozinha'], ['cat-decoracao', 'Luminária']];
  wire(root, items, (c) => editor({ title: c.id ? 'Editar categoria' : 'Nova categoria', path: 'categories', item: c, parse: (v) => ({ ...v, sort_order: Number(v.sort_order) }),
    body: html`${field({ name: 'name', label: 'Nome', value: c.name, maxlength: 60 })}${field({ name: 'icon', label: 'Ícone', value: c.icon, options: ICONS, cls: 'c3' })}${field({ name: 'sort_order', label: 'Ordem de exibição', type: 'number', min: 0, value: c.sort_order ?? items.length, cls: 'c3' })}${check({ name: 'active', label: 'Mostrar na loja', checked: c.active })}` }));
  remover(root, 'categories', 'A categoria será removida do menu. Só é possível se não houver produtos nela.');
}

async function promotionModal(pr, cats, after) {
  const { items } = await api.get('/admin/products', pr.product_id ? { q: pr.product_name } : {});
  const target = pr.category_id ? 'category' : 'product';
  const options = pr.product_id && !items.some((i) => i.id === pr.product_id) ? [{ id: pr.product_id, name: pr.product_name }, ...items] : items;
  const d = editor({ title: pr.id ? 'Editar promoção' : 'Nova promoção', path: 'promotions', item: pr, after,
    body: html`${field({ name: 'name', label: 'Nome interno', value: pr.name ?? (pr.product_name ? `Oferta ${pr.product_name}` : ''), maxlength: 100 })}
      ${field({ name: 'target', label: 'Aplicar em', value: target, options: [['product', 'Um produto'], ['category', 'Uma categoria inteira']], cls: 'c2' })}
      <div class="c4" data-target="product">${field({ name: 'product_id', label: 'Produto', value: pr.product_id ?? '', required: false, options: [['', 'Escolha'], ...options.map((i) => [i.id, i.name])] })}<input type="search" data-find placeholder="Buscar outro produto" aria-label="Buscar produto"></div>
      <div class="c4" data-target="category">${field({ name: 'category_id', label: 'Categoria', value: pr.category_id ?? '', required: false, options: [['', 'Escolha'], ...cats.map((c) => [c.id, c.name])] })}</div>
      ${field({ name: 'discount_type', label: 'Tipo de desconto', value: pr.discount_type ?? 'percent', options: [['percent', 'Percentual'], ['fixed_price', 'Preço promocional']], cls: 'c3' })}
      <div class="c3" data-kind="percent">${field({ name: 'percent', label: 'Desconto (%)', type: 'number', min: 1, max: 90, required: false, value: pr.discount_type === 'fixed_price' ? '' : pr.discount_value ?? '' })}</div>
      <div class="c3" data-kind="fixed_price">${field({ name: 'price', label: 'Preço promocional (R$)', mask: 'money', required: false, value: pr.discount_type === 'fixed_price' ? pr.discount_value : '' })}</div>
      ${dates(pr)}${check({ name: 'active', label: 'Promoção ativa', checked: pr.active ?? true })}`,
    parse: (v) => ({ name: v.name, product_id: v.target === 'product' && v.product_id ? Number(v.product_id) : null, category_id: v.target === 'category' && v.category_id ? Number(v.category_id) : null, discount_type: v.discount_type, discount_value: v.discount_type === 'percent' ? Number(v.percent) : toCents(v.price), starts_at: toIso(v.starts_at), ends_at: toIso(v.ends_at), active: v.active }) });
  const f = $('form', d);
  const sync = () => {
    d.querySelectorAll('[data-target]').forEach((e) => { e.hidden = e.dataset.target !== f.elements.target.value; });
    d.querySelectorAll('[data-kind]').forEach((e) => { e.hidden = e.dataset.kind !== f.elements.discount_type.value; });
  };
  f.addEventListener('change', sync);
  sync();
  let wait;
  $('[data-find]', d).oninput = (ev) => { clearTimeout(wait); wait = setTimeout(async () => { const r = await api.get('/admin/products', { q: ev.target.value }); mount(f.elements.product_id, html`${r.items.map((i) => html`<option value="${i.id}">${i.name}</option>`)}`); }, 300); };
}
export async function promotions(root) {
  const [{ items }, { items: cats }] = await Promise.all([api.get('/admin/promotions'), api.get('/admin/categories')]);
  mount(root, html`<div class="view-head"><h1>Promoções</h1>${newButton('Nova promoção')}</div><section class="box">${items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Promoção</th><th>Aplica-se a</th><th>Desconto</th><th>Período</th><th>Situação</th><th></th></tr></thead><tbody>${items.map((p) => html`<tr><td><strong>${p.name}</strong></td><td data-l="Aplica-se a">${p.product_name ?? `Categoria ${p.category_name}`}</td><td data-l="Desconto">${p.discount_type === 'percent' ? `${p.discount_value}%` : `Por ${money(p.discount_value)}`}</td><td data-l="Período">${period(p)}</td><td data-l="Situação">${running(p)}</td><td class="actions">${rowActions(p)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">Nenhuma promoção cadastrada.</p>`}</section>`);
  wire(root, items, (p) => busy(null, () => promotionModal(p, cats)));
  remover(root, 'promotions', 'O preço volta ao normal imediatamente.');
}

export async function banners(root) {
  const { items } = await api.get('/admin/banners');
  mount(root, html`<div class="view-head"><h1>Banners do carrossel</h1>${newButton('Novo banner')}</div><section class="box">${items.length ? items.map((b) => html`<div class="banner-row"><img src="${img(b.image_url, 500, 214)}" alt=""><div><h3>${b.title}</h3><p class="muted">${b.subtitle}</p><p>${running(b)} <span class="muted">${period(b)}. Ordem ${b.sort_order}. Leva para ${b.link_url}</span></p></div><div class="actions">${rowActions(b)}</div></div>`) : html`<p class="empty">Sem banners, a página inicial começa pelas categorias.</p>`}</section>`);
  wire(root, items, (b) => {
    const d = editor({ title: b.id ? 'Editar banner' : 'Novo banner', path: 'banners', item: b, parse: ({ file: _f, ...v }) => ({ ...v, sort_order: Number(v.sort_order), starts_at: toIso(v.starts_at), ends_at: toIso(v.ends_at) }),
      body: html`<div><img class="preview-img" src="${img(b.image_url, 1000, 380)}" alt="Prévia do banner"></div><label class="dropzone">${icon('image-plus')}<span>Enviar imagem (recomendado 1900 × 800 px, até 5 MB)</span><input type="file" accept="image/jpeg,image/png,image/webp" data-banner-file></label>
        ${field({ name: 'image_url', label: 'Endereço da imagem', value: b.image_url, hint: 'Preenchido automaticamente ao enviar um arquivo.' })}${field({ name: 'title', label: 'Título', value: b.title, maxlength: 90 })}${field({ name: 'subtitle', label: 'Subtítulo', value: b.subtitle, required: false, maxlength: 160 })}
        ${field({ name: 'promo_text', label: 'Selo promocional', value: b.promo_text, required: false, maxlength: 60, hint: 'Ex.: Até 45% OFF em móveis selecionados. O número ganha destaque.' })}${field({ name: 'button_label', label: 'Texto do botão', value: b.button_label, required: false, cls: 'c3', maxlength: 30 })}${field({ name: 'link_url', label: 'Link de destino', value: b.link_url ?? '/produtos', cls: 'c3' })}
        ${dates(b)}${field({ name: 'sort_order', label: 'Ordem', type: 'number', min: 0, value: b.sort_order ?? items.length, cls: 'c2' })}${check({ name: 'active', label: 'Banner ativo', checked: b.active })}` });
    const url = $('[name=image_url]', d);
    const show = () => { $('.preview-img', d).src = img(url.value, 1000, 380); };
    url.onchange = show;
    $('[data-banner-file]', d).onchange = (ev) => busy(ev.target.closest('label'), async () => { if (!ev.target.files[0]) return; [url.value] = await sendImages([ev.target.files[0]]); url.dispatchEvent(new Event('input', { bubbles: true })); show(); });
  });
  remover(root, 'banners', 'O banner sai do carrossel e não pode ser recuperado. Para pausar, desative-o.');
}

export async function coupons(root) {
  const { items } = await api.get('/admin/coupons');
  mount(root, html`<div class="view-head"><h1>Cupons</h1>${newButton('Novo cupom')}</div><section class="box">${items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Código</th><th>Desconto</th><th>Compra mínima</th><th class="num">Usos confirmados</th><th>Período</th><th>Situação</th><th></th></tr></thead><tbody>${items.map((c) => html`<tr><td><strong>${c.code}</strong></td><td data-l="Desconto">${c.discount_type === 'percent' ? `${c.discount_value}%` : money(c.discount_value)}</td><td data-l="Compra mínima">${c.min_subtotal_cents ? money(c.min_subtotal_cents) : 'Sem mínimo'}</td><td data-l="Usos" class="num">${c.used}${c.max_uses && ` de ${c.max_uses}`}</td><td data-l="Período">${period(c)}</td><td data-l="Situação">${c.active ? html`<span class="pill ok">Ativo</span>` : html`<span class="pill">Desativado</span>`}</td><td class="actions">${rowActions(c)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">Nenhum cupom cadastrado.</p>`}</section>`);
  wire(root, items, (c) => {
    const d = editor({ title: c.id ? 'Editar cupom' : 'Novo cupom', path: 'coupons', item: c,
      body: html`${field({ name: 'code', label: 'Código', value: c.code, maxlength: 30 })}${field({ name: 'discount_type', label: 'Tipo', value: c.discount_type ?? 'percent', options: [['percent', 'Percentual'], ['fixed', 'Valor em reais']], cls: 'c3' })}
        <div class="c3" data-kind="percent">${field({ name: 'percent', label: 'Desconto (%)', type: 'number', min: 1, max: 90, required: false, value: c.discount_type === 'fixed' ? '' : c.discount_value ?? '' })}</div><div class="c3" data-kind="fixed">${field({ name: 'value', label: 'Desconto (R$)', mask: 'money', required: false, value: c.discount_type === 'fixed' ? c.discount_value : '' })}</div>
        ${field({ name: 'min', label: 'Compra mínima (R$)', mask: 'money', value: c.min_subtotal_cents || '', required: false, cls: 'c3' })}${field({ name: 'max_uses', label: 'Limite de usos', type: 'number', min: 1, value: c.max_uses ?? '', required: false, cls: 'c3' })}${dates(c)}${check({ name: 'active', label: 'Cupom ativo', checked: c.active })}`,
      parse: (v) => ({ code: v.code, discount_type: v.discount_type, discount_value: v.discount_type === 'percent' ? Number(v.percent) : toCents(v.value), min_subtotal_cents: toCents(v.min), max_uses: v.max_uses ? Number(v.max_uses) : null, starts_at: toIso(v.starts_at), ends_at: toIso(v.ends_at), active: v.active }) });
    const f = $('form', d);
    const sync = () => d.querySelectorAll('[data-kind]').forEach((e) => { e.hidden = e.dataset.kind !== f.elements.discount_type.value; });
    f.addEventListener('change', sync);
    sync();
  });
  remover(root, 'coupons', 'O código deixa de funcionar. Pedidos que já o usaram não mudam.');
}
