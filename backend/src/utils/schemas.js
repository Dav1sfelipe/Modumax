// Regras de validação compartilhadas (Zod).
import { z } from 'zod';
import { digits, isValidCpf, STATES } from './index.js';

z.config(z.locales.pt());

const text = (min, max, label) => z.string({ error: `Informe ${label}.` }).trim().min(min, `Informe ${label}.`).max(max, `Máximo de ${max} caracteres.`);
export const optionalText = (max) => z.string().trim().max(max, `Máximo de ${max} caracteres.`).optional().default('');
export const id = z.coerce.number().int().positive();
export const idParam = z.object({ id });
export const bool = z.boolean();
export const cents = z.number({ error: 'Informe um valor válido.' }).int().min(0).max(100_000_000);

export const name = text(3, 120, 'o nome completo').refine((v) => /\S+\s+\S+/.test(v), 'Informe nome e sobrenome.');
export const email = z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().max(160).pipe(z.email('Informe um e-mail válido.'));
export const phone = z.string({ error: 'Informe o telefone.' }).transform(digits).refine((v) => /^[1-9]{2}\d{8,9}$/.test(v), 'Informe o telefone com DDD.');
export const cpf = z.string({ error: 'Informe o CPF.' }).transform(digits).refine(isValidCpf, 'CPF inválido.');
export const password = z.string({ error: 'Informe a senha.' }).min(8, 'A senha precisa ter ao menos 8 caracteres.').max(72, 'Máximo de 72 caracteres.')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Senha longa demais.')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use letras e números na senha.');
export const adminPassword = password.refine((v) => v.length >= 10, 'A senha de administrador precisa ter ao menos 10 caracteres.');
export const cep = z.string({ error: 'Informe o CEP.' }).transform(digits).refine((v) => v.length === 8, 'CEP inválido.');

export const address = z.object({
  cep,
  street: text(2, 160, 'a rua'),
  number: text(1, 20, 'o número'),
  complement: optionalText(80),
  district: text(2, 80, 'o bairro'),
  city: text(2, 80, 'a cidade'),
  state: z.enum(STATES, 'Escolha o estado.'),
});

/** Imagens: arquivo enviado, asset local ou URL https. Bloqueia javascript:, data: e //host. */
export const imageUrl = z.string().trim().max(500).refine((v) => /^\/(uploads|assets)\/[\w./-]+$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v), 'Envie uma imagem ou informe uma URL https.');
export const linkUrl = z.string().trim().max(300).refine((v) => /^\/(?!\/)[^\s"'<>\\]*$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v), 'O link deve começar com / ou https://');
export const dateTime = z.union([z.literal('').transform(() => null), z.null(), z.coerce.date('Data inválida.')]).optional().transform((v) => v ?? null);
export const slug = z.string().trim().regex(/^[a-z0-9-]{1,90}$/);
export { text, z };
