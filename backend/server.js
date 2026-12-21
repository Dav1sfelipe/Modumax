import { assertEnv, env } from './src/config/env.js';
import { pool } from './src/config/db.js';
import { migrate } from './src/config/migrator.js';
import { createApp } from './src/app.js';
import { isConfigured } from './src/integrations/mercadopago.js';
import { maintenance } from './src/services/payments.js';
import { logger } from './src/utils/logger.js';

try {
  const pending = assertEnv();
  if (pending.length) logger.warn('config.pending', { missing: pending.join(', '), effect: 'checkout e/ou e-mails desativados até configurar' });
  await migrate((m) => logger.info('migration', { m }));
} catch (err) {
  console.error(`\nNão foi possível iniciar: ${err.message || err.code}\nConfira o .env e se o PostgreSQL está em execução (npm run db:local).\n`);
  process.exit(1);
}

const server = createApp().listen(env.port, () => {
  logger.info('server.started', { url: `http://localhost:${env.port}`, admin: `http://localhost:${env.port}/admin` });
  if (!isConfigured()) logger.warn('payments.disabled', { reason: 'MP_PUBLIC_KEY e MP_ACCESS_TOKEN não configurados no .env' });
  else if (!env.mp.webhookSecret) logger.warn('webhook.disabled', { reason: 'MP_WEBHOOK_SECRET não configurado no .env' });
});
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `A porta ${env.port} já está em uso. Altere PORT no .env.` : err.message);
  process.exit(1);
});

const runMaintenance = () => maintenance().catch((err) => logger.error('maintenance.failed', err));
const timer = setInterval(runMaintenance, 5 * 60_000);
setTimeout(runMaintenance, 5000).unref();

function shutdown() {
  clearInterval(timer);
  server.close(() => pool.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (err) => logger.error('unhandled_rejection', err));
