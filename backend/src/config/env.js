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
  mp: {
    publicKey: e.MP_PUBLIC_KEY || '',
    accessToken: e.MP_ACCESS_TOKEN || '',
    webhookSecret: e.MP_WEBHOOK_SECRET || '',
    deviceId: e.MP_DEVICE_ID === 'true',
    // O endereço do gateway só pode ser trocado na suíte de testes automatizados.
    apiBase: isTest && e.MP_API_BASE ? e.MP_API_BASE : 'https://api.mercadopago.com',
  },
  smtp: {
    host: e.SMTP_HOST || '',
    port: Number(e.SMTP_PORT || 587),
    user: e.SMTP_USER || '',
    pass: e.SMTP_PASS || '',
    from: e.MAIL_FROM || 'Modumax <nao-responda@modumax.local>',
  },
};

/** Erros impedem a inicialização. Avisos (pagamento ou e-mail ainda não configurados) são devolvidos para registro. */
export function assertEnv() {
  const missing = [];
  const warnings = [];
  if (!env.databaseUrl) missing.push('DATABASE_URL');
  if (isProd) {
    if (!env.appUrl.startsWith('https://')) missing.push('APP_URL (precisa ser https:// em produção)');
    // Sem estas chaves a loja abre, mas o checkout fica indisponível (nunca simula pagamentos) e os e-mails não saem.
    const optional = { MP_PUBLIC_KEY: env.mp.publicKey, MP_ACCESS_TOKEN: env.mp.accessToken, MP_WEBHOOK_SECRET: env.mp.webhookSecret, SMTP_HOST: env.smtp.host };
    for (const [key, value] of Object.entries(optional)) if (!value) warnings.push(key);
  }
  if (missing.length) throw new Error(`Configuração ausente ou inválida no .env: ${missing.join(', ')}. Veja .env.example.`);
  return warnings;
}
