// Base compartilhada entre loja e painel: templates seguros, API, formatação, formulários e avisos.

// ───────────── Templates ─────────────
class Raw { constructor(value) { this.value = value; } toString() { return this.value; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const render = (v) => (Array.isArray(v) ? v.map(render).join('') : v instanceof Raw ? v.value : v === false || v == null ? '' : esc(v));
/** Toda interpolação é escapada (proteção contra XSS). Só outro html`` entra como marcação. */
export const html = (strings, ...values) => new Raw(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
export const icon = (name, cls = '') => html`<svg class="icon ${cls}" aria-hidden="true"><use href="/assets/icons/sprite.svg#${name}"/></svg>`;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const mount = (target, content) => { target.innerHTML = render(content); return target; };
/** Delegação: on(root, 'click', '[data-x]', (el, ev) => ...) */
export const on = (root, type, sel, fn) => root.addEventListener(type, (ev) => { const el = ev.target.closest(sel); if (el && root.contains(el)) fn(el, ev); });

// ───────────── API ─────────────
/** Vitrine estática (GitHub Pages): sem servidor, a página traz esta meta e os dados vêm de arquivos JSON gerados no build. */
const STATIC_BASE = document.querySelector('meta[name="modumax-static"]')?.content;
export const isStatic = STATIC_BASE != null;
export class ApiError extends Error {
  constructor(status, { code = 'NETWORK', message, ...rest } = {}) { super(message || 'Sem conexão com a loja. Verifique sua internet e tente de novo.'); Object.assign(this, { status, code, ...rest }); }
}
async function request(method, path, body) {
  if (isStatic) return (await import('./static-api.js')).staticRequest(method, path, STATIC_BASE, ApiError);
  const form = body instanceof FormData;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: 'same-origin',
      headers: { 'x-requested-with': 'modumax', ...(body && !form && { 'content-type': 'application/json' }) },
      body: form ? body : body && JSON.stringify(body),
    });
  } catch { throw new ApiError(0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error);
  return data;
}
export const api = {
  get: (p, params) => request('GET', params ? `${p}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null && v !== false))}` : p),
  post: (p, b = {}) => request('POST', p, b), put: (p, b) => request('PUT', p, b), patch: (p, b) => request('PATCH', p, b), del: (p, b) => request('DELETE', p, b),
};

// ───────────── Formatação ─────────────
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const money = (cents) => brl.format((cents ?? 0) / 100);
const TZ = 'America/Sao_Paulo';
export const date = (v) => (v ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: TZ }).format(new Date(v)) : '');
export const dateTime = (v) => (v ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: TZ }).format(new Date(v)) : '');
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const digits = (v) => String(v ?? '').replace(/\D/g, '');
export const masks = {
  cpf: (v) => digits(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'),
  cep: (v) => digits(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2'),
  phone: (v) => { const d = digits(v).slice(0, 11); return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3') : d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d{1,4})$/, '$1-$2'); },
  money: (v) => { const d = digits(v).replace(/^0+/, ''); return d ? (Number(d) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''; },
};
export const toCents = (v) => Number(digits(v)) || 0;
export const STATES = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');

/** Pede ao Unsplash a largura certa; imagens próprias passam direto. */
export const img = (url, w = 600, h) => {
  if (!url) return '/assets/images/sem-foto.svg';
  if (!url.startsWith('https://images.unsplash.com/')) return url;
  const u = new URL(url);
  u.searchParams.set('w', w);
  if (h) u.searchParams.set('h', h); else u.searchParams.delete('h');
  return u.href;
};
document.addEventListener('error', (ev) => {
  const el = ev.target;
  if (el instanceof HTMLImageElement && !el.dataset.failed) { el.dataset.failed = '1'; el.removeAttribute('srcset'); el.src = '/assets/images/sem-foto.svg'; }
}, true);

export const PAYMENT = {
  pending: ['Pendente', 'warn'], awaiting_payment: ['Aguardando pagamento', 'warn'], approved: ['Aprovado', 'ok'],
  rejected: ['Recusado', 'bad'], cancelled: ['Cancelado', ''], refunded: ['Reembolsado', 'info'],
};
export const FULFILLMENT = {
  awaiting_processing: ['Aguardando processamento', 'warn'], preparing: ['Em preparação', 'info'], shipped: ['Enviado', 'info'],
  in_transit: ['Em transporte', 'info'], delivered: ['Entregue', 'ok'], cancelled: ['Cancelado', ''],
};
export const METHOD = { credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito', prepaid_card: 'Cartão pré-pago', bank_transfer: 'Pix', ticket: 'Boleto', account_money: 'Saldo Mercado Pago' };
export const pill = (map, key) => html`<span class="pill ${map[key]?.[1] ?? ''}">${map[key]?.[0] ?? key}</span>`;

// ───────────── Avisos ─────────────
export function toast(message, kind = 'ok') {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); }
  // Dentro de um <dialog> aberto, o aviso precisa estar na mesma camada para ser visto.
  ($$('dialog[open]').at(-1) ?? document.body).append(box);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  mount(el, html`${icon(kind === 'bad' ? 'triangle-alert' : 'check')}<span>${message}</span>`);
  box.append(el);
  setTimeout(() => el.remove(), kind === 'bad' ? 6000 : 3500);
}
export const alertBox = (kind, content) => html`<div class="alert ${kind}" role="${kind === 'bad' ? 'alert' : 'status'}">${icon({ bad: 'triangle-alert', warn: 'triangle-alert', ok: 'circle-check' }[kind] ?? 'info')}<div>${content}</div></div>`;

/** Executa uma ação mostrando carregamento no botão e o erro em um aviso. */
export async function busy(button, fn) {
  if (button?.getAttribute('aria-busy') === 'true') return undefined;
  button?.setAttribute('aria-busy', 'true');
  try { return await fn(); } catch (err) {
    if (!(err instanceof ApiError)) console.error(err);
    toast(err instanceof ApiError ? err.message : 'Não foi possível concluir. Recarregue a página e tente de novo.', 'bad');
    return undefined;
  } finally { button?.removeAttribute('aria-busy'); }
}

export function openModal({ title, body, className = '' }) {
  const d = document.createElement('dialog');
  d.className = `modal ${className}`;
  mount(d, html`<div class="modal-head"><h2>${title}</h2><button class="icon-btn" type="button" data-close aria-label="Fechar">${icon('x')}</button></div><div class="modal-body">${body}</div>`);
  on(d, 'click', '[data-close]', () => d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
export const confirmModal = ({ title, message, action, danger = false }) => new Promise((resolve) => {
  const d = openModal({ title, body: html`<p>${message}</p><div class="modal-actions"><button class="btn btn-soft" type="button" data-close>Voltar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-yes>${action}</button></div>` });
  let answer = false;
  $('[data-yes]', d).onclick = () => { answer = true; d.close(); };
  d.addEventListener('close', () => resolve(answer));
});

// ───────────── Formulários ─────────────
let fieldId = 0;
/** field({ name, label, type, value, mask, hint, options, cls, ...atributos }) */
export function field({ name, label, type = 'text', value = '', mask, hint, options, cls = '', required = true, ...attrs }) {
  const id = `f${++fieldId}`;
  const extra = Object.entries(attrs).filter(([, v]) => v !== false && v != null).map(([k, v]) => html` ${k}="${v === true ? '' : v}"`);
  const common = html`id="${id}" name="${name}" aria-describedby="${id}-e" ${required && html`required`} ${mask && html`data-mask="${mask}"`}${extra}`;
  const shown = mask === 'money' ? (value === '' || value == null ? '' : masks.money(String(value))) : mask ? masks[mask](value) : value ?? '';
  const control = options ? html`<select ${common}>${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? '') && html`selected`}>${l}</option>`)}</select>`
    : type === 'textarea' ? html`<textarea ${common}>${shown}</textarea>`
      : type === 'password' ? html`<div class="password"><input type="password" ${common}><button class="icon-btn" type="button" data-reveal aria-label="Mostrar senha">${icon('eye')}</button></div>`
        : html`<input type="${type}" value="${shown}" ${['cpf', 'cep', 'phone', 'money'].includes(mask) && html`inputmode="numeric"`} ${common}>`;
  return html`<div class="field ${cls}"><label for="${id}">${label}${!required && html` <span class="muted">(opcional)</span>`}</label>${control}${hint && html`<span class="hint">${hint}</span>`}<span class="error" id="${id}-e"></span></div>`;
}
export const check = ({ name, label, checked = false, cls = '' }) => html`<div class="field ${cls}"><label class="check"><input type="checkbox" name="${name}" ${checked && html`checked`}><span>${label}</span></label><span class="error"></span></div>`;

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset?.mask) el.value = masks[el.dataset.mask](el.value);
  if (el.getAttribute?.('aria-invalid')) { el.removeAttribute('aria-invalid'); const e = $('.error', el.closest('.field')); if (e) e.textContent = ''; }
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-reveal]');
  if (!b) return;
  const input = b.previousElementSibling;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
  mount(b, icon(show ? 'eye-off' : 'eye'));
});

export function fieldError(form, name, message) {
  const el = form.elements[name];
  const target = el instanceof RadioNodeList ? el[0] : el;
  if (!target) return false;
  target.setAttribute('aria-invalid', 'true');
  const box = $('.error', target.closest('.field') ?? form);
  if (box) box.textContent = message;
  return target;
}
const nativeMessage = (el) => {
  const v = el.validity;
  if (v.valueMissing) return el.type === 'checkbox' ? 'Marque para continuar.' : 'Preencha este campo.';
  if (v.typeMismatch) return el.type === 'email' ? 'Informe um e-mail válido.' : 'Formato inválido.';
  if (v.tooShort) return `Use ao menos ${el.minLength} caracteres.`;
  if (v.rangeUnderflow) return `O mínimo é ${el.min}.`;
  if (v.rangeOverflow) return `O máximo é ${el.max}.`;
  return el.title || 'Valor inválido.';
};
/** Valida no navegador, envia e distribui os erros da API pelos campos. `prefix` remove "customer." etc. */
export function handleForm(form, submit) {
  form.noValidate = true;
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const invalid = [...form.elements].filter((el) => el.name && el.willValidate && !el.validity.valid);
    invalid.forEach((el) => fieldError(form, el.name, nativeMessage(el)));
    if (invalid.length) return void invalid[0].focus();
    const values = Object.fromEntries([...form.elements].filter((el) => el.name && (el.type !== 'radio' || el.checked)).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]));
    await busy(ev.submitter ?? $('[type=submit]', form), async () => {
      try { await submit(values, form); } catch (err) {
        const fields = Object.entries(err.fields ?? {}).map(([k, m]) => fieldError(form, k, m) || fieldError(form, k.split('.').at(-1), m)).filter(Boolean);
        if (!fields.length) throw err;
        fields[0].focus();
      }
    });
  });
}
