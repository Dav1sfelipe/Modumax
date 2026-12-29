import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (process.env.NODE_ENV !== 'test') dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

const e = process.env;
const isProd = e.NODE_ENV === 'production';
const isTest = e.NODE_ENV === 'test';

export const env = {
  isProd,
  isTest,
  port: Number(e.PORT || 3000),
  // No Render, RENDER_EXTERNAL_URL traz o endereço público quando APP_URL não é informado.
  appUrl: (e.APP_URL || e.RENDER_EXTERNAL_URL || `http://localhost:${e.PORT || 3000}`).replace(/\/+$/, ''),
  corsOrigins: (e.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: Number(e.TRUST_PROXY || 0),
  databaseUrl: e.DATABASE_URL,
  databaseSsl: e.DATABASE_SSL === 'true',
  uploadsDir: e.UPLOADS_DIR ? path.resolve(e.UPLOADS_DIR) : path.join(ROOT, 'uploads'),
  logsDir: path.join(ROOT, 'logs'),
  smtp: {
    host: e.SMTP_HOST || '',
    port: Number(e.SMTP_PORT || 587),
    user: e.SMTP_USER || '',
    pass: e.SMTP_PASS || '',
    from: e.MAIL_FROM || 'Modumax <nao-responda@modumax.local>',
  },
};

/** Erros impedem a inicialização. Avisos (e-mail ainda não configurado) são devolvidos para registro. */
export function assertEnv() {
  const missing = [];
  const warnings = [];
  if (!env.databaseUrl) missing.push('DATABASE_URL');
  if (isProd) {
    if (!env.appUrl.startsWith('https://')) missing.push('APP_URL (precisa ser https:// em produção)');
    if (!env.smtp.host) warnings.push('SMTP_HOST');   // a loja abre, mas os e-mails não saem
  }
  if (missing.length) throw new Error(`Configuração ausente ou inválida no .env: ${missing.join(', ')}. Veja .env.example.`);
  return warnings;
}
