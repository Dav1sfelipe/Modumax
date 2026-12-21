// Visão geral, pedidos, clientes e registro de webhooks.
import { $, $$, alertBox, api, busy, confirmModal, dateTime, date, digits, field, FULFILLMENT, handleForm, html, icon, img, masks, METHOD, money, mount, on, PAYMENT, pill, plural, toast } from '../core.js';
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
      ${!ctx.info.payments_configured && alertBox('warn', html`<strong>Pagamentos desativados.</strong> Preencha MP_PUBLIC_KEY e MP_ACCESS_TOKEN no arquivo .env e reinicie o servidor.`)}
      ${ctx.info.payments_configured && !ctx.info.webhook_configured && alertBox('warn', html`<strong>Webhook sem assinatura secreta.</strong> Preencha MP_WEBHOOK_SECRET no .env. Até lá, as confirmações dependem da conferência periódica.`)}
      ${t.attention > 0 && alertBox('bad', html`<strong>${plural(t.attention, 'pedido precisa', 'pedidos precisam')} de atenção.</strong> <a class="link" href="#/pedidos?view=attention">Conferir agora</a>`)}
      <section class="kpis" aria-label="Indicadores">
        ${kpi('Faturamento confirmado', money(t.revenue_cents), '#/pedidos?view=sales', 'main')}
        ${kpi('Vendas confirmadas', t.confirmed_sales, '#/pedidos?view=sales')}${kpi('Pedidos registrados', t.orders, '#/pedidos?view=all')}${kpi('Pendentes de pagamento', t.pending, '#/pedidos?view=attempts')}
        ${kpi('Pagamento aprovado', t.approved, '#/pedidos?view=all&payment_status=approved')}${kpi('Cancelados', t.cancelled, '#/pedidos?view=all&payment_status=cancelled')}${kpi('A preparar', t.to_process, '#/pedidos?view=sales&fulfillment_status=awaiting_processing')}
        ${kpi('Clientes', t.customers, '#/clientes')}${kpi('Reembolsados', t.refunded, '#/pedidos?view=all&payment_status=refunded')}${kpi('Produtos cadastrados', t.products, '#/produtos')}${kpi('Estoque baixo', t.low_stock, '#/produtos?low=1', t.low_stock ? 'flag' : '')}</section>
      <div class="cols"><section class="box"><div class="box-head"><h2>Faturamento confirmado</h2><label><span class="sr-only">Período</span><select id="days">${[[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '12 meses']].map(([v, l]) => html`<option value="${v}" ${v === days && html`selected`}>${l}</option>`)}</select></label></div><div id="chart"></div></section>
        <section class="box"><h2>Mais vendidos no período</h2><div id="top"></div></section></div>
      <div class="cols even"><section class="box"><h2>Últimas vendas</h2>${d.recent_sales.length ? html`<div class="table-wrap"><table><tbody>${d.recent_sales.map((o) => html`<tr><td><a href="#/pedido/${o.id}">#${o.id}</a><small>${o.customer_name}</small></td><td>${pill(FULFILLMENT, o.fulfillment_status)}</td><td class="num"><strong>${money(o.total_cents)}</strong><small>${dateTime(o.paid_at)}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">Nenhuma venda confirmada ainda.</p>`}</section>
        <section class="box"><h2>Estoque baixo</h2>${d.low_stock.length ? html`<div class="table-wrap"><table><tbody>${d.low_stock.map((p) => html`<tr><td><a class="row-product" href="#/produto/${p.id}"><img src="${img(p.image_url, 120, 100)}" alt="">${p.name}</a></td><td class="num"><strong>${p.stock}</strong><small>mínimo ${p.low_stock_threshold}</small></td></tr>`)}</tbody></table></div>` : html`<p class="empty">Todos os produtos acima do mínimo.</p>`}</section></div></div>`);
    revenueChart($('#chart', root), d.series, days);
    topProducts($('#top', root), d.top_products);
    $('#days', root).onchange = (ev) => { days = Number(ev.target.value); busy(null, draw); };
  };
  await draw();
}

// ───────────── Pedidos ─────────────
const VIEWS = [['sales', 'Vendas confirmadas'], ['attempts', 'Tentativas sem pagamento'], ['attention', 'Precisam de atenção'], ['all', 'Todos']];
export async function orders(root, { params }) {
  const f = { view: 'sales', q: '', payment_status: '', fulfillment_status: '', from: '', to: '', page: 1, ...Object.fromEntries(params) };
  const select = (name, label, map) => html`<label>${label}<select name="${name}"><option value="">Todos</option>${Object.entries(map).map(([k, [l]]) => html`<option value="${k}" ${f[name] === k && html`selected`}>${l}</option>`)}</select></label>`;
  mount(root, html`<div class="view-head"><h1>Pedidos</h1></div><div class="tabs" role="tablist">${VIEWS.map(([k, l]) => html`<button type="button" role="tab" data-view="${k}" aria-selected="${f.view === k}">${l}</button>`)}</div>
    <section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" value="${f.q}" placeholder="Nome, e-mail ou número do pedido"></label>${select('payment_status', 'Pagamento', PAYMENT)}${select('fulfillment_status', 'Entrega', FULFILLMENT)}<label>De<input type="date" name="from" value="${f.from}"></label><label>Até<input type="date" name="to" value="${f.to}"></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/orders', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Pedido</th><th>Cliente</th><th>Data</th><th>Pagamento</th><th>Entrega</th><th class="num">Total</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>${d.items.map((o) => html`<tr>
        <td><strong>#${o.id}</strong> ${o.attention && html`<span class="pill bad">Atenção</span>`}</td><td data-l="Cliente"><span>${o.customer_name}<small>${o.customer_email}</small></span></td><td data-l="Data"><span>${dateTime(o.created_at)}</span></td>
        <td data-l="Pagamento">${pill(PAYMENT, o.payment_status)}</td><td data-l="Entrega">${o.paid_at ? pill(FULFILLMENT, o.fulfillment_status) : html`<span class="muted">Sem venda</span>`}</td><td data-l="Total" class="num"><strong>${money(o.total_cents)}</strong></td>
        <td class="actions"><a class="btn btn-soft btn-sm" href="#/pedido/${o.id}">Ver detalhes</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">${f.view === 'sales' && !f.q ? 'Nenhuma venda confirmada pelo gateway até agora.' : 'Nenhum pedido encontrado com esses filtros.'}</p>`);
  };
  const form = $('form', root);
  form.onsubmit = (ev) => ev.preventDefault();
  let wait;
  form.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { Object.assign(f, Object.fromEntries(new FormData(form)), { page: 1 }); busy(null, load); }, 300); };
  on(root, 'click', '[data-view]', (b) => { f.view = b.dataset.view; f.page = 1; $$('[data-view]', root).forEach((x) => x.setAttribute('aria-selected', x === b)); busy(null, load); });
  on(root, 'click', '[data-page]', (b) => { f.page = b.dataset.page; busy(b, load); });
  await load();
}

const VERDICT = {
  confirmed: ['ok', 'circle-check', 'Venda confirmada', (o) => `O Mercado Pago aprovou o pagamento em ${dateTime(o.paid_at)}.`],
  refunded: ['info', 'undo-2', 'Pagamento reembolsado', () => 'O valor foi devolvido ao cliente. Não conta como venda.'],
  cancelled: ['off', 'circle-x', 'Pedido cancelado', () => 'Nenhum pagamento aprovado. Não é uma venda.'],
  open: ['', 'clock', 'Tentativa de compra', (o) => (o.payment_status === 'awaiting_payment' ? 'O cliente gerou o pagamento, mas o Mercado Pago ainda não confirmou. Não envie o produto.' : 'O cliente iniciou o checkout e não concluiu o pagamento. Não é uma venda.')],
};
const KIND = { payment: ['Pagamento', PAYMENT], fulfillment: ['Entrega', FULFILLMENT], order: ['Pedido', { open: ['Tentativa aberta'], confirmed: ['Venda confirmada'], cancelled: ['Cancelado'], refunded: ['Reembolsado'] }] };
const SOURCE = { gateway: 'Mercado Pago', customer: 'Cliente', system: 'Sistema', admin: 'Equipe' };

export async function order(root, { id }) {
  const draw = (o) => {
    const [cls, ic, title, text] = VERDICT[o.status];
    const manager = ctx.can('manager');
    mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/pedidos" aria-label="Voltar para pedidos">${icon('arrow-left')}</a><h1>Pedido #${o.id}</h1></div><div>
        ${manager && html`<button class="btn btn-soft btn-sm" type="button" data-act="sync">${icon('refresh-cw')} Conferir no Mercado Pago</button>`}
        ${manager && o.status === 'open' && html`<button class="btn btn-danger btn-sm" type="button" data-act="cancel">Cancelar pedido</button>`}
        ${ctx.can('owner') && o.status === 'confirmed' && html`<button class="btn btn-danger btn-sm" type="button" data-act="refund">Reembolsar</button>`}</div></div><div class="stack">
      <div class="verdict ${cls}">${icon(ic)}<div><strong>${title}</strong>${text(o)}</div></div>
      ${o.needs_attention && alertBox('bad', html`${o.needs_attention.split('\n').map((l) => html`<div>${l}</div>`)}${manager && html`<button class="link" type="button" data-act="resolve">Marcar como resolvido</button>`}`)}
      <div class="cols"><div class="stack">
        <section class="box"><h2>Produtos</h2><div class="table-wrap"><table><tbody>${o.items.map((i) => html`<tr><td><div class="row-product"><img src="${img(i.image_url, 120, 100)}" alt=""><span>${i.product_name}<small>${i.sku}${i.variant_name && `, ${i.variant_name}`}</small></span></div></td><td class="num">${i.quantity} × ${money(i.unit_price_cents)}</td><td class="num"><strong>${money(i.quantity * i.unit_price_cents)}</strong></td></tr>`)}</tbody></table></div>
          <dl class="kv"><div><dt>Subtotal</dt><dd>${money(o.subtotal_cents)}</dd></div>${o.discount_cents > 0 && html`<div><dt>Desconto</dt><dd>− ${money(o.discount_cents)} (${o.coupon_code})</dd></div>`}<div><dt>Frete</dt><dd>${money(o.shipping_cents)}</dd></div><div class="grand"><dt>Total</dt><dd>${money(o.total_cents)}</dd></div></dl></section>
        <section class="box"><h2>Pagamentos</h2>${o.payments.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Transação</th><th>Forma</th><th>Status</th><th>Detalhe do gateway</th><th class="num">Valor</th></tr></thead><tbody>${o.payments.map((p) => html`<tr><td><strong>${p.gateway_payment_id ?? 'Sem identificador'}</strong><small>${dateTime(p.created_at)}</small></td><td data-l="Forma">${METHOD[p.method_type] ?? p.method ?? 'Não informada'}${p.installments > 1 && ` (${p.installments}x)`}</td><td data-l="Status">${pill(PAYMENT, p.status)}</td><td data-l="Detalhe">${[p.gateway_status, p.status_detail].filter(Boolean).join(' / ')}</td><td data-l="Valor" class="num">${money(p.amount_cents)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">O cliente ainda não tentou pagar.</p>`}</section>
        <section class="box"><h2>Histórico</h2><ul class="log">${o.history.slice().reverse().map((h) => html`<li><strong>${KIND[h.kind][0]}:</strong> ${KIND[h.kind][1][h.to_value]?.[0] ?? h.to_value}<small>${dateTime(h.created_at)}, ${h.admin_name ?? SOURCE[h.source] ?? h.source}${h.note && `. ${h.note}`}</small></li>`)}</ul></section>
        ${o.webhooks.length > 0 && html`<section class="box"><h2>Webhooks recebidos</h2>${webhookTable(o.webhooks)}</section>`}</div>
        <div class="stack">
        <section class="box"><h2>Entrega</h2>${o.payment_status === 'approved' && manager ? html`<form class="stack">${field({ name: 'fulfillment_status', label: 'Status da entrega', value: o.fulfillment_status, options: Object.entries(FULFILLMENT).filter(([k]) => k !== 'cancelled').map(([k, [l]]) => [k, l]) })}${field({ name: 'tracking_code', label: 'Código de rastreio', value: o.tracking_code, required: false, maxlength: 80 })}${field({ name: 'note', label: 'Observação interna', required: false, maxlength: 300 })}<button class="btn btn-primary" type="submit">Atualizar entrega</button></form>`
    : html`<p>${o.paid_at ? pill(FULFILLMENT, o.fulfillment_status) : 'Liberada após a confirmação do pagamento.'}</p>`}</section>
        <section class="box"><h2>Comprador</h2><dl class="kv"><div><dt>Nome</dt><dd><a href="#/cliente/${o.user_id}">${o.customer_name}</a></dd></div><div><dt>E-mail</dt><dd><a href="mailto:${o.customer_email}">${o.customer_email}</a></dd></div><div><dt>Telefone</dt><dd>${masks.phone(o.customer_phone)}</dd></div><div><dt>CPF</dt><dd>${masks.cpf(o.customer_cpf)}</dd></div><div><dt>ID do cliente</dt><dd>${o.user_id}</dd></div></dl></section>
        <section class="box"><h2>Endereço</h2><p>${o.ship_street}, ${o.ship_number}${o.ship_complement && `, ${o.ship_complement}`}<br>${o.ship_district}<br>${o.ship_city}/${o.ship_state}<br>CEP ${masks.cep(o.ship_cep)}</p><p class="muted">${o.shipping_service}, até ${o.shipping_days} dias úteis</p></section>
        <section class="box"><h2>Registro</h2><dl class="kv"><div><dt>Criado em</dt><dd>${dateTime(o.created_at)}</dd></div><div><dt>Confirmado em</dt><dd>${o.paid_at ? dateTime(o.paid_at) : 'Não confirmado'}</dd></div><div><dt>Referência</dt><dd>${o.public_id}</dd></div></dl></section></div></div></div>`);
    const form = $('form', root);
    if (form) handleForm(form, async (v) => { draw((await api.patch(`/admin/orders/${id}/fulfillment`, v)).order); toast('Entrega atualizada.'); });
  };
  const ASK = {
    cancel: { title: 'Cancelar pedido', message: 'A cobrança pendente também é cancelada no Mercado Pago.', action: 'Cancelar pedido', danger: true },
    refund: { title: 'Reembolsar pedido', message: 'O valor total é devolvido ao cliente pelo Mercado Pago. Esta ação não pode ser desfeita.', action: 'Reembolsar valor total', danger: true },
  };
  const DONE = { sync: 'Dados conferidos no Mercado Pago.', cancel: 'Pedido cancelado.', refund: 'Reembolso solicitado.', resolve: 'Aviso resolvido.' };
  on(root, 'click', '[data-act]', async (b) => {
    const act = b.dataset.act;
    if (ASK[act] && !await confirmModal(ASK[act])) return;
    busy(b, async () => { draw((await api.post(`/admin/orders/${id}/${act}`)).order); toast(DONE[act]); });
  });
  draw((await api.get(`/admin/orders/${digits(id)}`)).order);
}

// ───────────── Clientes ─────────────
export async function customers(root) {
  const f = { q: '', page: 1 };
  mount(root, html`<div class="view-head"><h1>Clientes</h1></div><section class="box"><form class="toolbar"><label class="grow">Buscar<input type="search" name="q" placeholder="Nome ou e-mail"></label></form><div id="list"></div></section>`);
  const load = async () => {
    const d = await api.get('/admin/customers', f);
    mount($('#list', root), d.items.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Cliente</th><th>Telefone</th><th>Cadastro</th><th class="num">Compras confirmadas</th><th class="num">Total gasto</th><th>Última compra</th><th></th></tr></thead><tbody>${d.items.map((c) => html`<tr><td><span><strong>${c.name}</strong><small>${c.email}</small></span></td><td data-l="Telefone">${masks.phone(c.phone)}</td><td data-l="Cadastro">${date(c.created_at)}</td><td data-l="Compras" class="num">${c.purchases}</td><td data-l="Total gasto" class="num">${money(c.spent_cents)}</td><td data-l="Última compra">${c.last_purchase ? date(c.last_purchase) : html`<span class="muted">Nenhuma</span>`}</td><td class="actions"><a class="btn btn-soft btn-sm" href="#/cliente/${c.id}">Ver histórico</a></td></tr>`)}</tbody></table></div>${pager(d)}` : html`<p class="empty">${f.q ? 'Nenhum cliente encontrado.' : 'Os clientes aparecem aqui quando criarem uma conta.'}</p>`);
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
  mount(root, html`<div class="view-head"><div><a class="icon-btn" href="#/clientes" aria-label="Voltar para clientes">${icon('arrow-left')}</a><h1>${c.name}</h1></div></div><div class="cols"><section class="box"><h2>Pedidos</h2>${c.orders.length ? html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Pedido</th><th>Data</th><th>Pagamento</th><th>Entrega</th><th class="num">Total</th></tr></thead><tbody>${c.orders.map((o) => html`<tr><td><a href="#/pedido/${o.id}">#${o.id}</a></td><td data-l="Data">${dateTime(o.created_at)}</td><td data-l="Pagamento">${pill(PAYMENT, o.payment_status)}</td><td data-l="Entrega">${o.paid_at ? pill(FULFILLMENT, o.fulfillment_status) : html`<span class="muted">Sem venda</span>`}</td><td data-l="Total" class="num">${money(o.total_cents)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">Este cliente ainda não fez pedidos.</p>`}</section>
    <div class="stack"><section class="box"><h2>Dados</h2><dl class="kv"><div><dt>E-mail</dt><dd>${c.email}</dd></div><div><dt>Telefone</dt><dd>${masks.phone(c.phone)}</dd></div><div><dt>CPF</dt><dd>${c.cpf ? masks.cpf(c.cpf) : 'Não informado'}</dd></div><div><dt>Cliente desde</dt><dd>${date(c.created_at)}</dd></div><div><dt>Compras confirmadas</dt><dd>${sales.length} (${money(sales.reduce((s, o) => s + o.total_cents, 0))})</dd></div><div><dt>Aceita ofertas</dt><dd>${c.marketing_opt_in ? 'Sim' : 'Não'}</dd></div></dl></section>
      <section class="box"><h2>Endereços</h2>${c.addresses.length ? c.addresses.map((a) => html`<p><strong>${a.label}</strong><br>${a.street}, ${a.number}${a.complement && `, ${a.complement}`}, ${a.district}, ${a.city}/${a.state}, CEP ${masks.cep(a.cep)}</p>`) : html`<p class="muted">Nenhum endereço salvo.</p>`}</section></div></div>`);
}

// ───────────── Webhooks ─────────────
const EVENT = { received: ['Recebido', 'warn'], processed: ['Processado', 'ok'], ignored: ['Ignorado', ''], failed: ['Falhou', 'bad'] };
const webhookTable = (items, withOrder) => html`<div class="table-wrap"><table class="cards-sm"><thead><tr><th>Recebido em</th><th>Tópico</th><th>Recurso</th>${withOrder && html`<th>Pedido</th>`}<th>Status</th><th class="num">Entregas</th></tr></thead><tbody>${items.map((e) => html`<tr><td>${dateTime(e.received_at)}</td><td data-l="Tópico">${e.topic}</td><td data-l="Recurso">${e.resource_id}</td>${withOrder && html`<td data-l="Pedido">${e.order_id ? html`<a href="#/pedido/${e.order_id}">#${e.order_id}</a>` : html`<span class="muted">Nenhum</span>`}</td>`}<td data-l="Status"><span>${pill(EVENT, e.status)}${e.error && html`<small>${e.error}</small>`}</span></td><td data-l="Entregas" class="num">${e.attempts}</td></tr>`)}</tbody></table></div>`;
export async function webhooks(root) {
  const { items } = await api.get('/admin/webhooks');
  mount(root, html`<div class="view-head"><h1>Webhooks</h1></div><section class="box stack"><p class="muted">Notificações do Mercado Pago com assinatura válida. Entregas repetidas são contadas, mas processadas uma única vez.</p>${items.length ? webhookTable(items, true) : html`<p class="empty">Nenhuma notificação recebida ainda.</p>`}</section>`);
}
