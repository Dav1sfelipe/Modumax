import { $, api, digits, field, html, STATES } from '../core.js';

export const addressFields = (a = {}) => html`
  ${field({ name: 'cep', label: 'CEP', mask: 'cep', value: a.cep ?? '', cls: 'c2', autocomplete: 'postal-code', minlength: 9 })}
  ${field({ name: 'street', label: 'Rua', value: a.street, cls: 'c4', autocomplete: 'address-line1', maxlength: 160 })}
  ${field({ name: 'number', label: 'Número', value: a.number, cls: 'c2', maxlength: 20 })}
  ${field({ name: 'complement', label: 'Complemento', value: a.complement, cls: 'c4', required: false, maxlength: 80, autocomplete: 'address-line2' })}
  ${field({ name: 'district', label: 'Bairro', value: a.district, cls: 'c2', maxlength: 80 })}
  ${field({ name: 'city', label: 'Cidade', value: a.city, cls: 'c2', autocomplete: 'address-level2', maxlength: 80 })}
  ${field({ name: 'state', label: 'Estado', value: a.state ?? '', cls: 'c2', options: [['', 'Escolha'], ...STATES.map((s) => [s, s])], autocomplete: 'address-level1' })}`;

/** Preenche o endereço a partir do CEP. Se a consulta falhar, o preenchimento manual continua liberado. */
export function bindCep(form) {
  const input = form.elements.cep;
  let last = digits(input.value);
  input.addEventListener('input', async () => {
    const cep = digits(input.value);
    if (cep.length !== 8 || cep === last) return;
    last = cep;
    const error = $('.error', input.closest('.field'));
    try {
      const a = await api.get(`/shipping/cep/${cep}`);
      if (digits(input.value) !== cep) return;
      form.elements.state.value = a.state;
      if (a.found) {
        for (const k of ['street', 'district', 'city']) if (a[k]) { form.elements[k].value = a[k]; form.elements[k].dispatchEvent(new Event('input', { bubbles: true })); }
        form.elements[a.street ? 'number' : 'street'].focus();
      } else {
        error.textContent = a.unavailable ? 'Consulta de CEP indisponível. Preencha o endereço abaixo.' : 'CEP não encontrado. Confira ou preencha o endereço.';
        form.elements.street.focus();
      }
    } catch (err) { error.textContent = err.message; }
  });
}
export const addressLine = (a) => `${a.street}, ${a.number}${a.complement ? `, ${a.complement}` : ''} - ${a.district}, ${a.city}/${a.state}, CEP ${a.cep.replace(/(\d{5})(\d{3})/, '$1-$2')}`;
