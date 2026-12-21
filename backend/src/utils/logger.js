import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

let stream = null;
if (!env.isTest) {
  fs.mkdirSync(env.logsDir, { recursive: true });
  stream = fs.createWriteStream(path.join(env.logsDir, 'app.log'), { flags: 'a' });
}

/** Log estruturado (JSON por linha). Não registrar senhas, tokens, CPF ou corpo de requisições. */
function write(level, event, data = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...data });
  stream?.write(`${line}\n`);
  if (!env.isTest || process.env.TEST_LOGS) (level === 'error' ? console.error : console.log)(line);
}

export const logger = {
  info: (event, data) => write('info', event, data),
  warn: (event, data) => write('warn', event, data),
  error: (event, err, data = {}) => write('error', event, { message: err?.message, code: err?.code, stack: err?.stack, ...data }),
};
