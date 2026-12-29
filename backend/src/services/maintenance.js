import { query } from '../config/db.js';

/** Limpeza periódica de sessões, links de senha vencidos e carrinhos de visitante abandonados. */
export async function maintenance() {
  await query('DELETE FROM sessions WHERE expires_at < now()');
  await query("DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '1 day'");
  await query("DELETE FROM carts WHERE user_id IS NULL AND updated_at < now() - interval '60 days'");
}
