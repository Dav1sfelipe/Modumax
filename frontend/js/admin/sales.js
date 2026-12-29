// Visão geral, pedidos e clientes.
import { $, $$, api, busy, confirmModal, dateTime, date, digits, field, FULFILLMENT, handleForm, html, icon, img, masks, money, mount, on, paidKey, PAYMENT, pill, toast } from '../core.js';
import { ctx } from './app.js';
import { revenueChart, topProducts } from './charts.js';

export const pager = (d) => d.pages > 1 && html`<div class="pager"><span>Página ${d.page} de ${d.pages}, ${d.total} registros</span><div><button class="btn btn-soft btn-sm" type="button" data-page="${d.page - 1}" ${d.page <= 1 && html`disabled`}>Anterior</button><button class="btn btn-soft btn-sm" type="button" data-page="${d.page + 1}" ${d.page >= d.pages && html`disabled`}>Próxima</button></div></div>`;

// ───────────── Visão geral ─────────────
export async function dashboard(root) {
  let days = 30;
  const draw = async () => {
    const d = await api.get('/admin/dashboard', { days });
    const t = d.totals;
    const kpi = (label, value, href, cls = '') => html`<a class="kpi ${cls}" href="${href}"><span>${label}</span><strong class="tnum">${value}</strong></a>`;
    mount(root, html`<div class="view-head"><h1>Visão geral</h1></div><div class="stack">
      <section class="kpis" aria-label="Indicadores">
        ${kpi('Recebido', money(t.received_cents), '#/pedidos?view=active', 'main')}${kpi('A receber na entrega', money(t.receivable_cents), '#/pedidos?view=receivable')}
        ${kpi('Pedidos', t.orders, '#/pedidos?view=active')}${kpi('Novos, a preparar', t.to_process, '#/pedidos?view=active&fulfillment_status=awaiting_processing', t.to_process ? 'flag' : '')}${kpi('Em andamento', t.in_progress, '#/pedidos?view=active')}${kpi('Cancelados', t.cancelled, '#/pedidos?view=cancelled')}
        ${kpi('Clientes', t.customers, '#/clientes')}${kpi('Produtos cadastrados', t.products, '#/produtos')}${kpi('Estoque baixo', t.low_stock, '#/produtos?low=1', t.low_stock ? 'flag' : '')}</section>
      <div class="cols"><section class="box"><div class="box-head"><h2>Valor dos pedidos</h2><label><span class="sr-only">Período</span><select id="days">${[[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '12 meses']].map(([v, l]) => html`<option value="${v}" ${v === days && html`selected`}>${l}</option>`)}</select></label></div><div id="chart"></div></section>
        <section class="box"><h2>Mais vendidos no período</h2><div id="top"></div></section></div>
      <div class="cols even"><section class="box"><h2>Últimos pedidos</h2>${d.recent_sales.length ? html`<div class="table-wrap"><table><tbody>${d.recent_sales.map((o) => html`<tr><td><a href="#/pedido/${o.id}">#${o.id}</a><small>${o.customer_name}</small></td><td>${pill(FULFILLMENT, o.fulfillment_status)}</td><td class="num"><strong>${money(o.total_cents)}</strong><small>${dateTime(o.created_at)}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">Nenhum pedido ainda.</p>`}</section>
        <section class="box"><h2>Estoque baixo</h2>${d.low_stock.length ? html`<div class="table-wrap"><table><tbody>${d.low_stock.map((p) => html`<tr><td><a class="row-product" href="#/produto/${p.id}"><img src="${img(p.image_url, 120, 100)}" alt="">${p.name}</a></td><td class="num"><strong>${p.stock}</strong><small>mínimo ${p.low_stock_threshold}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">Todos os produtos acima do mínimo.</p>`}</section></div></div>`);
    revenueChart($('#chart', root), d.series, days);
    topProducts($('#top', root), d.top_products);
    $('#days', root).onchange = (ev) => { days = Number(ev.target.value); busy(null, draw); };
  };
  await draw();
}

// ───────────── Pedidos ─────────────
const payPill = (o) => (o.status === 'cancelled' ? html`<span class="muted">Sem cobrança</span>` : pill(PAYMENT, paidKey(o)));
const VIEWS = [['active', 'Ativos'], ['receivable', 'A receber'], ['cancelled', 'Cancelados'], ['all', 'Todos']];
export async function orders(root, { params }) {
  const f = { view: 'active', q: '', fulfillment_status: '', from: '', to: '', page: 1, ...Object.fromEntries(params) };
  const select = (name, label, map) => html`<label>${label}<select name="${name}"><option value="">Todos</option>${Object.entries(map).map(([k, [l]]) => html`<option value="${k}" ${f[name] === k && html`selected`}>${l}</option>`)}</select></label>`;
  mount(root, html`<div class="view-head"><h1>Pedidos</h1></div><div class="tabs" role="tablist">${VIEWS.map(([k, l]) => html`<button type="button" role="tab" data-view="${k}" aria-selected="${f.view === k}">${l}</button>`)}</div>
    <section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" value="${f.q}" placeholder="Nome, e-mail ou número do pedido"></label>${select('fulfillment_status', 'Entrega', Object.fromEntries(Object.entries(FULFILLMENT).filter(([k]) => k !== 'cancelled')))}<label>De<input type="date" name="from" value="${f.from}"></label><label>Até<input type="date" name="to" value="${f.to}"></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/orders', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Pedido</th><th>Cliente</th><th>Data</th><th>Pagamento</th><th>Entrega</th><th class="num">Total</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>${d.items.map((o) => html`<tr>
        <td><strong>#${o.id}</strong></td><td data-l="Cliente"><span>${o.customer_name}<small>${o.customer_email}</small></span></td><td data-l="Data"><span>${dateTime(o.created_at)}</span></td>
        <td data-l="Pagamento">${payPill(o)}</td><td data-l="Entrega">${pill(FULFILLMENT, o.fulfillment_status)}</td><td data-l="Total" class="num"><strong>${money(o.total_cents)}</strong></td>
        <td class="actions"><a class="btn btn-soft btn-sm" href="#/pedido/${o.id}">Ver detalhes</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">${f.view === 'active' && !f.q && !f.fulfillment_status ? 'Os pedidos dos clientes aparecem aqui.' : 'Nenhum pedido encontrado com esses filtros.'}</p>`);
  };
  const form = $('form', root);
  form.onsubmit = (ev) => ev.preventDefault();
  let wait;
  form.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { Object.assign(f, Object.fromEntries(new FormData(form)), { page: 1 }); busy(null, load); }, 300); };
  on(root, 'click', '[data-view]', (b) => { f.view = b.dataset.view; f.page = 1; $$('[data-view]', root).forEach((x) => x.setAttribute('aria-selected', x === b)); busy(null, load); });
  on(root, 'click', '[data-page]', (b) => { f.page = b.dataset.page; busy(b, load); });
  await load();
}

const verdict = (o) => {
  if (o.status === 'cancelled') return ['off', 'circle-x', 'Pedido cancelado', 'O estoque foi devolvido. Não conta como venda.'];
  if (o.paid_at) return ['ok', 'circle-check', 'Pagamento recebido', `Registrado em ${dateTime(o.paid_at)}.`];
  return ['', 'banknote', `Receber ${money(o.total_cents)} na entrega`, 'Depois de receber do cliente, clique em "Registrar pagamento".'];
};
const KIND = { payment: ['Pagamento', PAYMENT], fulfillment: ['Entrega', FULFILLMENT], order: ['Pedido', { confirmed: ['Confirmado'], cancelled: ['Cancelado'], open: ['Iniciado'] }] };
const SOURCE = { customer: 'Cliente', system: 'Sistema', admin: 'Equipe' };

export async function order(root, { id }) {
  const draw = (o) => {
    const [cls, ic, title, text] = verdict(o);
    const active = o.status === 'confirmed';
    const manager = ctx.can('manager');
    mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/pedidos" aria-label="Voltar para pedidos">${icon('arrow-left')}</a><h1>Pedido #${o.id}</h1></div><div>
        ${manager && active && html`<button class="btn ${o.paid_at ? 'btn-soft' : 'btn-primary'} btn-sm" type="button" data-act="payment">${o.paid_at ? html`${icon('undo-2')} Desfazer pagamento` : html`${icon('banknote')} Registrar pagamento`}</button><button class="btn btn-danger btn-sm" type="button" data-act="cancel">Cancelar pedido</button>`}</div></div><div class="stack">
      <div class="verdict ${cls}">${icon(ic)}<div><strong>${title}</strong>${text}</div></div>
      <div class="cols"><div class="stack">
        <section class="box"><h2>Produtos</h2><div class="table-wrap"><table><tbody>${o.items.map((i) => html`<tr><td><div class="row-product"><img src="${img(i.image_url, 120, 100)}" alt=""><span>${i.product_name}<small>${i.sku}${i.variant_name && `, ${i.variant_name}`}</small></span></div></td><td class="num">${i.quantity} × ${money(i.unit_price_cents)}</td><td class="num"><strong>${money(i.quantity * i.unit_price_cents)}</strong></td></tr>`)}</tbody></table></div>
          <dl class="kv"><div><dt>Subtotal</dt><dd>${money(o.subtotal_cents)}</dd></div>${o.discount_cents > 0 && html`<div><dt>Desconto</dt><dd>− ${money(o.discount_cents)} (${o.coupon_code})</dd></div>`}<div><dt>Frete</dt><dd>${money(o.shipping_cents)}</dd></div><div class="grand"><dt>Total</dt><dd>${money(o.total_cents)}</dd></div></dl></section>
        <section class="box"><h2>Histórico</h2><ul class="log">${o.history.slice().reverse().map((h) => html`<li><strong>${KIND[h.kind][0]}:</strong> ${KIND[h.kind][1][h.to_value]?.[0] ?? h.to_value}<small>${dateTime(h.created_at)}, ${h.admin_name ?? SOURCE[h.source] ?? h.source}${h.note && `. ${h.note}`}</small></li>`)}</ul></section></div>
        <div class="stack">
        <section class="box"><h2>Entrega</h2>${active && manager ? html`<form class="stack">${field({ name: 'fulfillment_status', label: 'Status da entrega', value: o.fulfillment_status, options: Object.entries(FULFILLMENT).filter(([k]) => k !== 'cancelled').map(([k, [l]]) => [k, l]) })}${field({ name: 'tracking_code', label: 'Código de rastreio', value: o.tracking_code, required: false, maxlength: 80 })}${field({ name: 'note', label: 'Observação interna', required: false, maxlength: 300 })}<button class="btn btn-primary" type="submit">Atualizar entrega</button></form>`
    : html`<p>${pill(FULFILLMENT, o.fulfillment_status)}</p>`}</section>
        <section class="box"><h2>Comprador</h2><dl class="kv"><div><dt>Nome</dt><dd><a href="#/cliente/${o.user_id}">${o.customer_name}</a></dd></div><div><dt>E-mail</dt><dd><a href="mailto:${o.customer_email}">${o.customer_email}</a></dd></div><div><dt>Telefone</dt><dd>${masks.phone(o.customer_phone)}</dd></div><div><dt>CPF</dt><dd>${masks.cpf(o.customer_cpf)}</dd></div><div><dt>ID do cliente</dt><dd>${o.user_id}</dd></div></dl></section>
        <section class="box"><h2>Endereço</h2><p>${o.ship_street}, ${o.ship_number}${o.ship_complement && `, ${o.ship_complement}`}<br>${o.ship_district}<br>${o.ship_city}/${o.ship_state}<br>CEP ${masks.cep(o.ship_cep)}</p><p class="muted">${o.shipping_service}, até ${o.shipping_days} dias úteis</p></section>
        <section class="box"><h2>Registro</h2><dl class="kv"><div><dt>Criado em</dt><dd>${dateTime(o.created_at)}</dd></div><div><dt>Pagamento</dt><dd>${o.paid_at ? dateTime(o.paid_at) : 'Ainda não recebido'}</dd></div></dl></section></div></div></div>`);
    const form = $('form', root);
    if (form) handleForm(form, async (v) => { show((await api.patch(`/admin/orders/${id}/fulfillment`, v)).order); toast('Entrega atualizada.'); });
  };
  let current;
  const show = (o) => { current = o; draw(o); };
  on(root, 'click', '[data-act]', async (b) => {
    if (b.dataset.act === 'cancel') {
      const message = `O estoque é devolvido e o pedido sai das vendas.${current.paid_at ? ' O pagamento já foi registrado: devolva o valor ao cliente.' : ''} Esta ação não pode ser desfeita.`;
      if (!await confirmModal({ title: 'Cancelar pedido', message, action: 'Cancelar pedido', danger: true })) return;
      busy(b, async () => { show((await api.post(`/admin/orders/${id}/cancel`)).order); toast('Pedido cancelado.'); });
      return;
    }
    const received = !current.paid_at;
    busy(b, async () => { show((await api.post(`/admin/orders/${id}/payment`, { received })).order); toast(received ? 'Pagamento registrado.' : 'Registro desfeito.'); });
  });
  show((await api.get(`/admin/orders/${digits(id)}`)).order);
}

// ───────────── Clientes ─────────────
export async function customers(root) {
  const f = { q: '', page: 1 };
  mount(root, html`<div class="view-head"><h1>Clientes</h1></div><section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" placeholder="Nome ou e-mail"></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/customers', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Cliente</th><th>Telefone</th><th>Cadastro</th><th class="num">Compras</th><th class="num">Total gasto</th><th>Última compra</th><th></th></tr></thead><tbody>${d.items.map((c) => html`<tr><td><span><strong>${c.name}</strong><small>${c.email}</small></span></td><td data-l="Telefone">${masks.phone(c.phone)}</td><td data-l="Cadastro">${date(c.created_at)}</td><td data-l="Compras" class="num">${c.purchases}</td><td data-l="Total gasto" class="num">${money(c.spent_cents)}</td><td data-l="Última compra">${c.last_purchase ? date(c.last_purchase) : html`<span class="muted">Nenhuma</span>`}</td><td class="actions"><a class="btn btn-soft btn-sm" href="#/cliente/${c.id}">Ver histórico</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">${f.q ? 'Nenhum cliente encontrado.' : 'Os clientes aparecem aqui quando criarem uma conta.'}</p>`);
  };
  let wait;
  $('form', root).onsubmit = (ev) => ev.preventDefault();
  $('[name=q]', root).oninput = (ev) => { clearTimeout(wait); wait = setTimeout(() => { f.q = ev.target.value; f.page = 1; busy(null, load); }, 300); };
  on(root, 'click', '[data-page]', (b) => { f.page = b.dataset.page; busy(b, load); });
  await load();
}
export async function customer(root, { id }) {
  const { customer: c } = await api.get(`/admin/customers/${digits(id)}`);
  const sales = c.orders.filter((o) => o.status === 'confirmed');
  mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/clientes" aria-label="Voltar para clientes">${icon('arrow-left')}</a><h1>${c.name}</h1></div></div><div class="cols"><section class="box"><h2>Pedidos</h2>${c.orders.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Pedido</th><th>Data</th><th>Pagamento</th><th>Entrega</th><th class="num">Total</th></tr></thead><tbody>${c.orders.map((o) => html`<tr><td><a href="#/pedido/${o.id}">#${o.id}</a></td><td data-l="Data">${dateTime(o.created_at)}</td><td data-l="Pagamento">${payPill(o)}</td><td data-l="Entrega">${pill(FULFILLMENT, o.fulfillment_status)}</td><td data-l="Total" class="num">${money(o.total_cents)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">Este cliente ainda não fez pedidos.</p>`}</section>
    <div class="stack"><section class="box"><h2>Dados</h2><dl class="kv"><div><dt>E-mail</dt><dd>${c.email}</dd></div><div><dt>Telefone</dt><dd>${masks.phone(c.phone)}</dd></div><div><dt>CPF</dt><dd>${c.cpf ? masks.cpf(c.cpf) : 'Não informado'}</dd></div><div><dt>Cliente desde</dt><dd>${date(c.created_at)}</dd></div><div><dt>Compras</dt><dd>${sales.length} (${money(sales.reduce((s, o) => s + o.total_cents, 0))})</dd></div><div><dt>Aceita ofertas</dt><dd>${c.marketing_opt_in ? 'Sim' : 'Não'}</dd></div></dl></section>
      <section class="box"><h2>Endereços</h2>${c.addresses.length ? c.addresses.map((a) => html`<p><strong>${a.label}</strong><br>${a.street}, ${a.number}${a.complement && `, ${a.complement}`}, ${a.district}, ${a.city}/${a.state}, CEP ${masks.cep(a.cep)}</p>`) : html`<p class="muted">Nenhum endereço salvo.</p>`}</section></div></div>`);
}

