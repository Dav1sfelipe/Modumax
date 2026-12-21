// Cria (ou redefine a senha de) um administrador proprietário com ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD do .env.
import { assertEnv } from '../src/config/env.js';
import { one, pool, query } from '../src/config/db.js';
import { hashPassword } from '../src/services/sessions.js';
import { adminPassword, email as emailSchema } from '../src/utils/schemas.js';

export async function createAdmin({ reset = true } = {}) {
  const email = emailSchema.parse(process.env.ADMIN_EMAIL);
  if (!reset && await one('SELECT 1 FROM admin_users WHERE lower(email) = $1', [email])) return email;
  const password = adminPassword.safeParse(process.env.ADMIN_PASSWORD);
  if (!password.success) throw new Error(`ADMIN_PASSWORD: ${password.error.issues[0].message}`);
  await query(`INSERT INTO admin_users (name, email, password_hash, role) VALUES ($1,$2,$3,'owner')
    ON CONFLICT (lower(email)) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true`, [process.env.ADMIN_NAME || 'Proprietário', email, await hashPassword(password.data)]);
  return email;
}

if (process.argv[1]?.endsWith('create-admin.js')) {
  try {
    assertEnv();
    console.log(`Administrador pronto: ${await createAdmin()} (senha definida em ADMIN_PASSWORD no .env)`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
