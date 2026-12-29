import { $, alertBox, api, digits, field, handleForm, html, icon, isStatic, mount } from '../core.js';
import { faq } from '../components/trust.js';
import { session, start } from '../layout.js';

await start();
const { store: s, user } = session;
mount($('main'), html`<div class="container section contact"><div><h1>Fale com a Modumax</h1><p class="lead">Dúvidas sobre medidas, cores ou materiais? Escreva para a gente.</p>
  <ul class="contact-list">
    ${s.whatsapp && html`<li>${icon('whatsapp')}<div><strong>WhatsApp</strong><a href="https://wa.me/${s.whatsapp}" target="_blank" rel="noopener">Iniciar conversa</a></div></li>`}
    ${s.phone && html`<li>${icon('phone')}<div><strong>Telefone</strong><a href="tel:+55${digits(s.phone)}">${s.phone}</a></div></li>`}
    <li>${icon('mail')}<div><strong>E-mail</strong><a href="mailto:${s.email}">${s.email}</a></div></li>
    ${s.address && html`<li>${icon('map-pin')}<div><strong>Endereço</strong><span>${s.address}</span></div></li>`}
    ${s.hours && html`<li>${icon('clock')}<div><strong>Atendimento</strong><span>${s.hours}</span></div></li>`}</ul></div>
  ${!isStatic && html`<form class="panel form-grid"><h2>Envie uma mensagem</h2>
    ${field({ name: 'name', label: 'Nome', value: user?.name, autocomplete: 'name' })}
    ${field({ name: 'email', label: 'E-mail', type: 'email', value: user?.email, autocomplete: 'email', cls: 'c3' })}
    ${field({ name: 'phone', label: 'Telefone', mask: 'phone', type: 'tel', value: user?.phone ?? '', required: false, cls: 'c3' })}
    ${field({ name: 'subject', label: 'Assunto', maxlength: 120 })}
    ${field({ name: 'message', label: 'Mensagem', type: 'textarea', minlength: 10, maxlength: 3000 })}
    <button class="btn btn-primary" type="submit">Enviar mensagem</button></form>`}</div>${faq()}`);
const form = $('form.panel');
if (form) handleForm(form, async (values) => {
  await api.post('/contact', values);
  mount(form, html`<div>${alertBox('ok', html`<strong>Mensagem recebida.</strong><br>Vamos responder no e-mail ${values.email}.`)}</div>`);
});
