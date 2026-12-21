// Preparação completa em um comando: .env, PostgreSQL local isolado, banco, migrations, dados de teste e administrador.
// Se já existir um .env, ele é respeitado e nada nele é alterado.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(root, '.env');
const secret = () => crypto.randomBytes(18).toString('base64url');

if (!fs.existsSync(envFile)) {
  const content = fs.readFileSync(path.join(root, '.env.example'), 'utf8')
    .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=postgres://modumax:${secret()}@127.0.0.1:5433/modumax`)
    .replace(/^ADMIN_PASSWORD=.*$/m, `ADMIN_PASSWORD=${secret()}7a`);
  fs.writeFileSync(envFile, content, { mode: 0o600 });
  console.log('✔ .env criado com senhas aleatórias');
}

const { env, assertEnv } = await import('../src/config/env.js');
const { pool } = await import('../src/config/db.js');
try {
  assertEnv();
  if (new URL(env.databaseUrl).port === '5433') {
    const { startLocalDb } = await import('./local-db.js');
    console.log(`✔ PostgreSQL local ${startLocalDb()} (porta 5433)`);
  }
  const { createDatabase } = await import('./create-db.js');
  console.log((await createDatabase()) ? '✔ banco criado' : '✔ banco já existia');
  const { migrate } = await import('../src/config/migrator.js');
  await migrate(console.log);
  const { seed } = await import('./seed.js');
  console.log(await seed());
  const { createAdmin } = await import('./create-admin.js');
  console.log(`✔ administrador: ${await createAdmin({ reset: false })} (senha em ADMIN_PASSWORD, no arquivo .env)`);
  console.log('\nPronto! Inicie com: npm start');
} catch (err) {
  console.error(`\nFalha na preparação: ${err.message || err.code}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
