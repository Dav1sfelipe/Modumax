// Cálculo de frete. Cada provedor implementa: async quote({ cep, state, weightKg }) => { service, cents, days } | null
// O provedor padrão usa a tabela shipping_rates, editável no painel. Para usar uma transportadora
// (Melhor Envio, Correios...), crie outro objeto com o mesmo contrato e troque `provider`.
import { one } from '../config/db.js';
import { AppError, stateFromCep } from '../utils/index.js';

const tableProvider = {
  async quote({ state, weightKg }) {
    const rate = await one('SELECT * FROM shipping_rates WHERE state = $1 AND active', [state]);
    return rate && { service: 'Entrega padrão', cents: rate.base_cents + Math.ceil(weightKg) * rate.per_kg_cents, days: rate.days };
  },
};
const provider = tableProvider;

export async function quoteShipping(cep, weightKg) {
  const state = stateFromCep(cep);
  if (!state) throw new AppError(422, 'CEP_INVALID', 'CEP inválido. Confira os números.', { fields: { cep: 'CEP inválido.' } });
  const quote = await provider.quote({ cep, state, weightKg });
  if (!quote) throw new AppError(422, 'NO_SHIPPING', `Ainda não entregamos em ${state}. Fale com o atendimento.`);
  return { ...quote, state };
}
