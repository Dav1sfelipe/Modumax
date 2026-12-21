import crypto from 'node:crypto';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}
export const notFound = (what = 'Recurso') => new AppError(404, 'NOT_FOUND', `${what} não encontrado.`);

/** Encaminha rejeições de handlers async para o tratador de erros do Express. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
export const randomToken = () => crypto.randomBytes(32).toString('base64url');
export const digits = (value) => String(value ?? '').replace(/\D/g, '');

export function isValidCpf(value) {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(cpf[len])) return false;
  }
  return true;
}

export const slugify = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';

// Faixas oficiais de CEP por UF: o frete é calculado pela UF do CEP, nunca pela UF informada no formulário.
const CEP_RANGES = [
  ['SP', 1000, 19999], ['RJ', 20000, 28999], ['ES', 29000, 29999], ['MG', 30000, 39999], ['BA', 40000, 48999],
  ['SE', 49000, 49999], ['PE', 50000, 56999], ['AL', 57000, 57999], ['PB', 58000, 58999], ['RN', 59000, 59999],
  ['CE', 60000, 63999], ['PI', 64000, 64999], ['MA', 65000, 65999], ['PA', 66000, 68899], ['AP', 68900, 68999],
  ['AM', 69000, 69299], ['RR', 69300, 69399], ['AM', 69400, 69899], ['AC', 69900, 69999], ['DF', 70000, 72799],
  ['GO', 72800, 72999], ['DF', 73000, 73699], ['GO', 73700, 76799], ['RO', 76800, 76999], ['TO', 77000, 77999],
  ['MT', 78000, 78899], ['MS', 79000, 79999], ['PR', 80000, 87999], ['SC', 88000, 89999], ['RS', 90000, 99999],
];
export function stateFromCep(cep) {
  const prefix = Number(digits(cep).slice(0, 5));
  return CEP_RANGES.find(([, from, to]) => prefix >= from && prefix <= to)?.[0] ?? null;
}
export const STATES = [...new Set(CEP_RANGES.map(([uf]) => uf))].sort();
