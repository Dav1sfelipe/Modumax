// Cria o banco indicado em DATABASE_URL, caso ainda não exista.
import pg from 'pg';
import { env, assertEnv } from '../src/config/env.js';

export async function createDatabase(url = env.databaseUrl) {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  target.pathname = '/postgres';
  const client = new pg.Client({ connectionString: target.href, ssl: env.databaseSsl ? { rejectUnauthorized: true } : false });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!rowCount) await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)} ENCODING 'UTF8' TEMPLATE template0`);
    return !rowCount;
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith('create-db.js')) {
  try {
    assertEnv();
    console.log((await createDatabase()) ? 'Banco criado.' : 'O banco já existe.');
  } catch (err) {
    console.error('Não foi possível criar o banco:', err.message);
    process.exitCode = 1;
  }
}
