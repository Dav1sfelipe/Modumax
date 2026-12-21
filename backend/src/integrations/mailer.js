import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const transport = env.smtp.host
  ? nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined })
  : null;

/** Sem SMTP, em desenvolvimento, a mensagem vai só para o console (nunca para o arquivo de log). */
export async function sendMail({ to, subject, text }) {
  if (!transport) {
    if (!env.isProd && !env.isTest) console.log(`\n[e-mail não enviado: SMTP não configurado]\nPara: ${to}\nAssunto: ${subject}\n${text}\n`);
    return false;
  }
  try {
    await transport.sendMail({ from: env.smtp.from, to, subject, text });
    return true;
  } catch (err) {
    logger.error('mail.failed', err);
    return false;
  }
}
