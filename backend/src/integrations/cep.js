// Consulta de CEP (ViaCEP). Se o serviço falhar, o cliente preenche o endereço manualmente.
import { logger } from '../utils/logger.js';

const cache = new Map();

export async function lookupCep(cep) {
  if (cache.has(cep)) return cache.get(cep);
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const result = data.erro ? { found: false } : { found: true, street: data.logradouro || '', district: data.bairro || '', city: data.localidade, state: data.uf };
    if (cache.size > 5000) cache.clear();
    cache.set(cep, result);
    return result;
  } catch (err) {
    logger.warn('cep.lookup_failed', { message: err.message });
    return { found: false, unavailable: true };
  }
}
