// Gráficos em SVG, sem biblioteca. Uma série por gráfico, com tooltip, teclado e tabela alternativa.
import { $, html, money, mount, on, plural } from '../core.js';

const short = (d, opts) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...opts }).format(d).replace('.', '');
const compact = (cents) => (cents >= 100000 ? `R$ ${(cents / 100000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(cents / 100)}`);

/** 7 e 30 dias por dia; 90 por semana; 365 por mês. */
function bucket(series, days) {
  if (days <= 31) return series.map((s) => ({ label: short(new Date(s.day), { day: '2-digit', month: '2-digit' }), full: short(new Date(s.day), { weekday: 'short', day: '2-digit', month: 'short' }), ...s }));
  const groups = new Map();
  series.forEach((s, i) => {
    const d = new Date(s.day);
    const key = days > 100 ? s.day.slice(0, 7) : Math.floor(i / 7);
    const g = groups.get(key) ?? { label: days > 100 ? short(d, { month: 'short' }) : short(d, { day: '2-digit', month: '2-digit' }), full: days > 100 ? short(d, { month: 'long', year: 'numeric' }) : `Semana de ${short(d, { day: '2-digit', month: 'short' })}`, sales: 0, revenue_cents: 0 };
    g.sales += s.sales; g.revenue_cents += s.revenue_cents;
    groups.set(key, g);
  });
  return [...groups.values()];
}
function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

export function revenueChart(root, series, days) {
  const data = bucket(series, days);
  if (!data.some((d) => d.revenue_cents)) { mount(root, html`<p class="empty">Nenhuma venda confirmada neste período.</p>`); return; }
  const W = 820; const H = 270; const L = 68; const B = 28; const T = 10;
  const max = niceMax(Math.max(...data.map((d) => d.revenue_cents)));
  const slot = (W - L) / data.length;
  const bw = Math.min(slot - 2, 34);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const every = Math.ceil(data.length / 8);
  mount(root, html`<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Faturamento confirmado por período">
      ${[0, 0.25, 0.5, 0.75, 1].map((f) => html`<line class="grid" x1="${L}" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="${L - 10}" y="${y(max * f) + 4}" text-anchor="end">${compact(max * f)}</text>`)}
      ${data.map((d, i) => { const h = Math.max(y(0) - y(d.revenue_cents), d.revenue_cents ? 2 : 0); const x = L + slot * i + (slot - bw) / 2; const r = Math.min(4, h, bw / 2); const top = y(0) - h;
    return html`<g class="slot" data-i="${i}" ${d.revenue_cents > 0 && html`tabindex="0" role="img" aria-label="${d.full}: ${money(d.revenue_cents)}, ${plural(d.sales, 'venda', 'vendas')}"`}><rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}"/>${h > 0 && html`<path class="bar" d="M${x} ${y(0)}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z"/>`}${i % every === 0 && html`<text x="${L + slot * (i + 0.5)}" y="${H - 8}" text-anchor="middle">${d.label}</text>`}</g>`; })}</svg><div class="tip" hidden></div></div>
    <details><summary class="link">Ver em tabela</summary><div class="table-wrap"><table><thead><tr><th>Período</th><th class="num">Vendas</th><th class="num">Faturamento</th></tr></thead><tbody>${data.filter((d) => d.sales).map((d) => html`<tr><td>${d.full}</td><td class="num">${d.sales}</td><td class="num">${money(d.revenue_cents)}</td></tr>`)}</tbody></table></div></details>`);
  const chart = $('.chart', root);
  const tip = $('.tip', root);
  const show = (g) => {
    const i = Number(g.dataset.i);
    const d = data[i];
    mount(tip, html`<strong>${money(d.revenue_cents)}</strong>${d.full}, ${plural(d.sales, 'venda', 'vendas')}`);
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    const x = ((L + slot * (i + 0.5)) / W) * chart.clientWidth;
    tip.style.left = `${Math.min(Math.max(x, half), chart.clientWidth - half)}px`;
    tip.style.top = `${(y(d.revenue_cents) / W) * chart.clientWidth - 6}px`;
  };
  on(chart, 'pointerover', '.slot', show);
  on(chart, 'focusin', '.slot', show);
  chart.addEventListener('pointerleave', () => { tip.hidden = true; });
  chart.addEventListener('focusout', () => { tip.hidden = true; });
}

export function topProducts(root, items) {
  if (!items.length) { mount(root, html`<p class="empty">Os campeões de venda aparecem aqui após as primeiras confirmações.</p>`); return; }
  const max = Math.max(...items.map((i) => i.quantity));
  mount(root, html`<ol class="hbars">${items.map((i) => html`<li title="${money(i.revenue_cents)}"><div><span>${i.name}</span><strong class="tnum">${plural(i.quantity, 'un.', 'un.')}</strong></div><i data-w="${(i.quantity / max) * 100}"></i></li>`)}</ol>`);
  root.querySelectorAll('[data-w]').forEach((b) => { b.style.width = `${b.dataset.w}%`; });
}
