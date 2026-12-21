import { assertEnv } from '../src/config/env.js';
import { pool } from '../src/config/db.js';
import { migrate } from '../src/config/migrator.js';

try {
  assertEnv();
  const n = await migrate(console.log);
  console.log(n ? `${n} migration(s) aplicada(s).` : 'Banco já está atualizado.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
