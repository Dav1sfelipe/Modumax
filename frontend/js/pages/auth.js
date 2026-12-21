import { $, alertBox, api, check, field, handleForm, html, icon, mount } from '../core.js';
import { flashNext, session, start } from '../layout.js';

const params = new URLSearchParams(location.search);
/** Só aceita caminhos internos, para o parâmetro não servir de redirecionamento aberto. */
const wanted = params.get('voltar') ?? '';
const back = /^\/(?![/\\])/.test(wanted) ? wanted : '/conta';
const keep = back === '/conta' ? '' : `?voltar=${encodeURIComponent(back)}`;
const main = $('main');
const page = location.pathname.split('/').at(-1);

await start();
if (session.user && page !== 'redefinir-senha') location.replace(back);
else ({ entrar: login, cadastro: register, 'recuperar-senha': forgot, 'redefinir-senha': reset })[page]();

function frame(title, lead, form) {
  mount(main, html`<div class="auth"><div class="auth-art"><img src="https://images.unsplash.com/photo-1631679706909-1844bbd07221?auto=format&fit=crop&q=75&w=1100&h=1300" alt="" width="1100" height="1300"></div><section class="auth-box"><h1>${title}</h1>${lead && html`<p class="muted">${lead}</p>`}${form}</section></div>`);
  return $('form', main);
}

function login() {
  const form = frame('Entre na sua conta', back === '/checkout' ? 'Para concluir a compra e acompanhar a entrega.' : 'Acompanhe pedidos e endereços salvos.', html`<form class="form-grid">
    ${field({ name: 'email', label: 'E-mail', type: 'email', autocomplete: 'email' })}${field({ name: 'password', label: 'Senha', type: 'password', autocomplete: 'current-password' })}
    <button class="btn btn-primary" type="submit">Entrar</button><p class="auth-links"><a class="link" href="/recuperar-senha">Esqueci minha senha</a><span>Primeira compra? <a class="link" href="/cadastro${keep}">Criar conta</a></span></p></form>`);
  handleForm(form, async (v) => { await api.post('/auth/login', v); location.replace(back); });
}

function register() {
  const form = frame('Crie sua conta', 'Leva menos de um minuto.', html`<form class="form-grid">
    ${field({ name: 'name', label: 'Nome completo', autocomplete: 'name', maxlength: 120 })}
    ${field({ name: 'email', label: 'E-mail', type: 'email', autocomplete: 'email' })}
    ${field({ name: 'phone', label: 'Telefone com DDD', mask: 'phone', type: 'tel', autocomplete: 'tel-national', cls: 'c3' })}
    ${field({ name: 'cpf', label: 'CPF', mask: 'cpf', required: false, cls: 'c3', hint: 'Será pedido no pagamento.' })}
    ${field({ name: 'password', label: 'Senha', type: 'password', autocomplete: 'new-password', minlength: 8, hint: 'Ao menos 8 caracteres, com letras e números.' })}
    ${check({ name: 'accept_terms', label: html`Li e aceito os <a class="link" href="/termos" target="_blank">termos de uso</a> e a <a class="link" href="/privacidade" target="_blank">política de privacidade</a>.` })}
    ${check({ name: 'marketing_opt_in', label: 'Quero receber ofertas por e-mail (opcional).' })}
    <button class="btn btn-primary" type="submit">Criar conta</button><p class="auth-links"><span>Já tem conta? <a class="link" href="/entrar${keep}">Entrar</a></span></p></form>`);
  form.elements.accept_terms.required = true;
  handleForm(form, async (v) => { await api.post('/auth/register', v); flashNext('Conta criada. Boas-vindas!'); location.replace(back); });
}

function forgot() {
  const form = frame('Recupere sua senha', 'Informe o e-mail da conta para receber um link.', html`<form class="form-grid">${field({ name: 'email', label: 'E-mail', type: 'email', autocomplete: 'email' })}
    <button class="btn btn-primary" type="submit">Enviar link</button><p class="auth-links"><a class="link" href="/entrar">Voltar para entrar</a></p></form>`);
  handleForm(form, async (v) => { const r = await api.post('/auth/forgot-password', v); mount(form, html`<div>${alertBox('ok', r.message)}</div>`); });
}

function reset() {
  const token = location.hash.slice(1);
  if (!token) { mount(main, html`<section class="container empty-state">${icon('lock')}<h1>Link incompleto</h1><p>Abra o link recebido por e-mail ou peça um novo.</p><a class="btn btn-primary" href="/recuperar-senha">Pedir novo link</a></section>`); return; }
  history.replaceState(null, '', location.pathname);
  const form = frame('Crie uma nova senha', 'Você será desconectado dos outros aparelhos.', html`<form class="form-grid">${field({ name: 'password', label: 'Nova senha', type: 'password', autocomplete: 'new-password', minlength: 8, hint: 'Ao menos 8 caracteres, com letras e números.' })}<button class="btn btn-primary" type="submit">Salvar nova senha</button></form>`);
  handleForm(form, async (v) => { await api.post('/auth/reset-password', { ...v, token }); flashNext('Senha alterada. Entre com a nova senha.'); location.replace('/entrar'); });
}
