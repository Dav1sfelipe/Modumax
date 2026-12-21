// Mensagens de contato, dados da loja, frete, equipe e senha.
import { $, api, busy, check, dateTime, digits, field, handleForm, html, icon, masks, mount, on, openModal, toast, toCents } from '../core.js';
import { ctx, route } from './app.js';

export async function messages(root) {
  const { items } = await api.get('/admin/messages');
  mount(root, html`<div class="view-head"><h1>Mensagens</h1></div><section class="box">${items.length ? items.map((m) => html`<article class="message"><div class="box-head"><h2>${m.subject}</h2>${m.handled_at ? html`<span class="pill ok">Respondida</span>` : html`<span class="pill warn">Nova</span>`}</div><p>${m.message}</p><p class="muted">${m.name}, <a href="mailto:${m.email}">${m.email}</a>${m.phone && `, ${masks.phone(m.phone)}`}. ${dateTime(m.created_at)}</p>${ctx.can('manager') && html`<div><button class="btn btn-soft btn-sm" type="button" data-msg="${m.id}" data-to="${!m.handled_at}">${m.handled_at ? 'Marcar como nova' : 'Marcar como respondida'}</button></div>`}</article>`) : html`<p class="empty">As mensagens enviadas pela página de contato aparecem aqui.</p>`}</section>`);
  on(root, 'click', '[data-msg]', (b) => busy(b, async () => { await api.patch(`/admin/messages/${b.dataset.msg}`, { handled: b.dataset.to === 'true' }); route(); }));
}

const ROLE = [['viewer', 'Consulta: só visualiza'], ['manager', 'Gerente: opera pedidos e catálogo'], ['owner', 'Proprietário: acesso total']];
export async function settings(root) {
  const owner = ctx.can('owner');
  const [data, team] = await Promise.all([api.get('/admin/settings'), owner ? api.get('/admin/team') : { items: [] }]);
  const s = data.settings;
  const opt = (name, label, extra = {}) => field({ name, label, value: s[name], required: false, cls: 'c3', ...extra });
  mount(root, html`<div class="view-head"><h1>Configurações</h1></div><div class="stack">
    ${owner && html`<form class="box" id="store"><h2>Dados da loja</h2><div class="form-grid">${opt('company_name', 'Nome da empresa', { required: true })}${opt('cnpj', 'CNPJ')}${opt('phone', 'Telefone', { mask: 'phone' })}${opt('whatsapp', 'WhatsApp', { hint: '55 + DDD + número, só dígitos.', inputmode: 'numeric' })}${opt('email', 'E-mail', { required: true, type: 'email' })}${opt('hours', 'Horário de atendimento')}${opt('address', 'Endereço', { cls: '' })}
      ${['instagram', 'facebook', 'youtube', 'tiktok'].map((k) => opt(k, { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok' }[k], { type: 'url', placeholder: 'https://' }))}
      ${check({ name: 'demo_mode', label: 'Mostrar aviso de loja em demonstração no rodapé', checked: s.demo_mode === 'true' })}<div><button class="btn btn-primary" type="submit">Salvar dados</button></div></div></form>
    <form class="box" id="shipping"><h2>Frete por estado</h2><p class="muted">Valor = base + (peso total × valor por kg). Desative os estados que você não atende.</p><div class="table-wrap"><table><thead><tr><th>UF</th><th>Base (R$)</th><th>Por kg (R$)</th><th>Prazo (dias úteis)</th><th>Atende</th></tr></thead><tbody>${data.shipping.map((r) => html`<tr data-uf="${r.state}"><td><strong>${r.state}</strong></td><td><input name="base" data-mask="money" inputmode="numeric" value="${masks.money(String(r.base_cents)) || '0,00'}" aria-label="Base ${r.state}"></td><td><input name="kg" data-mask="money" inputmode="numeric" value="${masks.money(String(r.per_kg_cents)) || '0,00'}" aria-label="Por quilo ${r.state}"></td><td><input name="days" type="number" min="1" max="120" value="${r.days}" aria-label="Prazo ${r.state}"></td><td><input name="active" type="checkbox" ${r.active && html`checked`} aria-label="Atende ${r.state}"></td></tr>`)}</tbody></table></div><p><button class="btn btn-primary" type="submit">Salvar frete</button></p></form>
    <section class="box"><div class="box-head"><h2>Equipe</h2><button class="btn btn-primary btn-sm" type="button" data-new>${icon('plus')} Novo acesso</button></div><div class="table-wrap"><table class="cards-sm"><thead><tr><th>Nome</th><th>Perfil</th><th>Último acesso</th><th>Situação</th><th></th></tr></thead><tbody>${team.items.map((a) => html`<tr><td><span><strong>${a.name}</strong><small>${a.email}</small></span></td><td data-l="Perfil">${ROLE.find(([k]) => k === a.role)[1].split(':')[0]}</td><td data-l="Último acesso">${a.last_login_at ? dateTime(a.last_login_at) : 'Nunca'}</td><td data-l="Situação">${a.active ? html`<span class="pill ok">Ativo</span>` : html`<span class="pill">Bloqueado</span>`}</td><td class="actions"><button class="btn btn-soft btn-sm" type="button" data-edit="${a.id}">Editar</button></td></tr>`)}</tbody></table></div></section>`}
    <form class="box" id="password"><h2>Minha senha</h2><div class="form-grid">${field({ name: 'current_password', label: 'Senha atual', type: 'password', autocomplete: 'current-password', cls: 'c3' })}${field({ name: 'password', label: 'Nova senha', type: 'password', autocomplete: 'new-password', minlength: 10, cls: 'c3', hint: 'Ao menos 10 caracteres, com letras e números.' })}<div><button class="btn btn-primary" type="submit">Alterar senha</button></div></div></form></div>`);

  handleForm($('#password', root), async (v, form) => { await api.post('/admin/password', v); form.reset(); toast('Senha alterada.'); });
  if (!owner) return;
  handleForm($('#store', root), async (v) => { await api.put('/admin/settings', { ...v, whatsapp: digits(v.whatsapp), demo_mode: String(v.demo_mode) }); toast('Dados da loja salvos.'); });
  $('#shipping', root).addEventListener('submit', (ev) => {
    ev.preventDefault();
    const rates = [...root.querySelectorAll('[data-uf]')].map((tr) => ({ state: tr.dataset.uf, base_cents: toCents($('[name=base]', tr).value), per_kg_cents: toCents($('[name=kg]', tr).value), days: Number($('[name=days]', tr).value), active: $('[name=active]', tr).checked }));
    busy(ev.submitter, async () => { await api.put('/admin/shipping', { rates }); toast('Tabela de frete salva.'); });
  });
  const edit = (a = { active: true, role: 'manager' }) => {
    const d = openModal({ title: a.id ? 'Editar acesso' : 'Novo acesso', body: html`<form class="form-grid">${field({ name: 'name', label: 'Nome', value: a.name })}${field({ name: 'email', label: 'E-mail', type: 'email', value: a.email })}${field({ name: 'role', label: 'Perfil', value: a.role, options: ROLE })}${field({ name: 'password', label: a.id ? 'Nova senha' : 'Senha inicial', type: 'password', required: !a.id, minlength: 10, autocomplete: 'new-password', hint: a.id ? 'Deixe em branco para manter a atual.' : 'Ao menos 10 caracteres, com letras e números.' })}${check({ name: 'active', label: 'Acesso liberado', checked: a.active })}<div class="modal-actions"><button class="btn btn-primary" type="submit">Salvar acesso</button></div></form>` });
    handleForm($('form', d), async (v) => { await (a.id ? api.put(`/admin/team/${a.id}`, v) : api.post('/admin/team', v)); d.close(); toast('Acesso salvo.'); route(); });
  };
  on(root, 'click', '[data-new]', () => edit());
  on(root, 'click', '[data-edit]', (b) => edit(team.items.find((a) => a.id === Number(b.dataset.edit))));
}
