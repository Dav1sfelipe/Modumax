import pg from 'pg';
import { env } from './env.js';

// bigint (ids e contagens) e numeric cabem com folga em Number nesta aplicação.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.databaseSsl ? { rejectUnauthorized: true } : false,
  max: 12,
  connectionTimeoutMillis: 5000,
});
pool.on('error', (err) => console.error('[pg] conexão ociosa falhou:', err.message));

/** Consultas sempre parametrizadas. `db` pode ser o pool ou um client em transação. */
export const query = (text, params, db = pool) => db.query(text, params);
export const many = async (text, params, db = pool) => (await db.query(text, params)).rows;
export const one = async (text, params, db = pool) => (await db.query(text, params)).rows[0] ?? null;

export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
