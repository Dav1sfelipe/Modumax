// Visão geral e clientes.
import { $, api, busy, date, dateTime, digits, html, icon, img, masks, mount, on } from '../core.js';

export const pager = (d) => d.pages > 1 && html`<div class="pager"><span>Página ${d.page} de ${d.pages}, ${d.total} registros</span><div><button class="btn btn-soft btn-sm" type="button" data-page="${d.page - 1}" ${d.page <= 1 && html`disabled`}>Anterior</button><button class="btn btn-soft btn-sm" type="button" data-page="${d.page + 1}" ${d.page >= d.pages && html`disabled`}>Próxima</button></div></div>`;

// ───────────── Visão geral ─────────────
export async function dashboard(root) {
  const { totals: t, low_stock: low, messages, whatsapp } = await api.get('/admin/dashboard');
  const kpi = (label, value, href, cls = '') => html`<a class="kpi ${cls}" href="${href}"><span>${label}</span><strong class="tnum">${value}</strong></a>`;
  mount(root, html`<div class="view-head"><h1>Visão geral</h1></div><div class="stack">
    ${!whatsapp && html`<div class="verdict">${icon('whatsapp')}<div><strong>Cadastre o WhatsApp da loja</strong>Sem o número, os carrinhos dos clientes não chegam até você. <a class="link" href="#/configuracoes">Abrir configurações</a></div></div>`}
    <section class="kpis" aria-label="Indicadores">${kpi('Produtos cadastrados', t.products, '#/produtos')}${kpi('Estoque baixo', t.low_stock, '#/produtos?low=1', t.low_stock ? 'flag' : '')}${kpi('Mensagens novas', t.new_messages, '#/mensagens', t.new_messages ? 'flag' : '')}${kpi('Clientes com conta', t.customers, '#/clientes')}</section>
    <div class="cols even"><section class="box"><h2>Últimas mensagens</h2>${messages.length ? html`<div class="table-wrap"><table><tbody>${messages.map((m) => html`<tr><td><a href="#/mensagens">${m.subject}</a><small>${m.name}</small></td><td class="num"><small>${dateTime(m.created_at)}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">As mensagens da página de contato aparecem aqui.</p>`}</section>
      <section class="box"><h2>Estoque baixo</h2>${low.length ? html`<div class="table-wrap"><table><tbody>${low.map((p) => html`<tr><td><a class="row-product" href="#/produto/${p.id}"><img src="${img(p.image_url, 120, 100)}" alt="">${p.name}</a></td><td class="num"><strong>${p.stock}</strong><small>mínimo ${p.low_stock_threshold}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">Todos os produtos acima do mínimo.</p>`}</section></div></div>`);
}

// ───────────── Clientes ─────────────
export async function customers(root) {
  const f = { q: '', page: 1 };
  mount(root, html`<div class="view-head"><h1>Clientes</h1></div><section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" placeholder="Nome ou e-mail"></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/customers', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Cliente</th><th>Telefone</th><th>Cadastro</th><th class="num">Itens no carrinho</th><th></th></tr></thead><tbody>${d.items.map((c) => html`<tr><td><span><strong>${c.name}</strong><small>${c.email}</small></span></td><td data-l="Telefone">${masks.phone(c.phone)}</td><td data-l="Cadastro">${date(c.created_at)}</td><td data-l="Itens no carrinho" class="num">${c.cart_items}</td><td class="actions"><a class="btn btn-soft btn-sm" href="#/cliente/${c.id}">Ver cliente</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">${f.q ? 'Nenhum cliente encontrado.' : 'Os clientes aparecem aqui quando criarem uma conta.'}</p>`);
  };
  let wait;
  $('form', root).onsubmit = (ev) => ev.preventDefault();
  $('[name=q]', root).oninput = (ev) => { clearTimeout(wait); wait = setTimeout(() => { f.q = ev.target.value; f.page = 1; busy(null, load); }, 300); };
  on(root, 'click', '[data-page]', (b) => { f.page = b.dataset.page; busy(b, load); });
  await load();
}
export async function customer(root, { id }) {
  const { customer: c } = await api.get(`/admin/customers/${digits(id)}`);
  mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/clientes" aria-label="Voltar para clientes">${icon('arrow-left')}</a><h1>${c.name}</h1></div></div><div class="cols">
    <section class="box"><h2>Carrinho atual</h2>${c.cart.length ? html`<div class="table-wrap"><table><tbody>${c.cart.map((i) => html`<tr><td><a class="row-product" href="#/produto/${i.product_id}"><img src="${img(i.image_url, 120, 100)}" alt=""><span>${i.name}<small>${i.sku}${i.variant_name && `, ${i.variant_name}`}</small></span></a></td><td class="num"><strong>${i.quantity}</strong></td></tr>`)}</tbody></table></div>` : html`<p class="empty">O carrinho deste cliente está vazio.</p>`}</section>
    <section class="box"><h2>Dados</h2><dl class="kv"><div><dt>E-mail</dt><dd>${c.email}</dd></div><div><dt>Telefone</dt><dd>${masks.phone(c.phone)}</dd></div><div><dt>Cliente desde</dt><dd>${date(c.created_at)}</dd></div><div><dt>Aceita ofertas</dt><dd>${c.marketing_opt_in ? 'Sim' : 'Não'}</dd></div></dl></section></div>`);
}
