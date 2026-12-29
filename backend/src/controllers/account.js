import { env } from '../config/env.js';
import { many, one, query, transaction } from '../config/db.js';
import { sendMail } from '../integrations/mailer.js';
import { mergeGuestCart } from '../services/cart.js';
import { checkPassword, createSession, destroySession, hashPassword } from '../services/sessions.js';
import { AppError, randomToken, sha256 } from '../utils/index.js';
import { logger } from '../utils/logger.js';

const PROFILE = 'id, name, email, phone, cpf, marketing_opt_in, created_at';

// ───────────── Autenticação ─────────────
export async function register(req, res) {
  const b = req.valid.body;
  const hash = await hashPassword(b.password);
  const user = await one(`INSERT INTO users (name, email, phone, password_hash, terms_accepted_at, marketing_opt_in)
    VALUES ($1,$2,$3,$4,now(),$5) ON CONFLICT (lower(email)) DO NOTHING RETURNING ${PROFILE}`, [b.name, b.email, b.phone, hash, b.marketing_opt_in]);
  if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'Já existe uma conta com este e-mail. Entre ou recupere sua senha.', { fields: { email: 'E-mail já cadastrado.' } });
  await createSession(res, 'user', user.id);
  await mergeGuestCart(req, res, user.id);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const { email, password } = req.valid.body;
  const row = await one(`SELECT ${PROFILE}, password_hash FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL`, [email]);
  if (!await checkPassword(password, row?.password_hash)) throw new AppError(401, 'BAD_CREDENTIALS', 'E-mail ou senha incorretos.');
  const { password_hash: _h, ...user } = row;
  await createSession(res, 'user', user.id);
  await mergeGuestCart(req, res, user.id);
  res.json({ user });
}

export async function logout(req, res) {
  await destroySession(req, res, 'user');
  res.json({ ok: true });
}

export const me = (req, res) => res.json({ user: req.user });

export async function forgotPassword(req, res) {
  const { email } = req.valid.body;
  const user = await one('SELECT id, name FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL', [email]);
  if (user) {
    const token = randomToken();
    await query('DELETE FROM password_reset_tokens WHERE user_id = $1', [user.id]);
    await query("INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')", [sha256(token), user.id]);
    // Token no fragmento (#): não vai para logs de servidor nem para o cabeçalho Referer.
    sendMail({ to: email, subject: 'Redefinição de senha: Modumax', text: `Olá, ${user.name.split(' ')[0]}!\n\nPara criar uma nova senha, acesse em até 1 hora:\n${env.appUrl}/redefinir-senha#${token}\n\nSe não foi você, ignore este e-mail.` });
  }
  // Mesma resposta exista ou não a conta.
  res.json({ message: 'Se houver uma conta com este e-mail, enviaremos um link para criar uma nova senha.' });
}

export async function resetPassword(req, res) {
  const { token, password } = req.valid.body;
  const hash = await hashPassword(password);
  await transaction(async (db) => {
    const row = await one('UPDATE password_reset_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [sha256(token)], db);
    if (!row) throw new AppError(400, 'TOKEN_INVALID', 'Este link expirou ou já foi usado. Solicite um novo.');
    await query('UPDATE users SET password_hash = $2 WHERE id = $1', [row.user_id, hash], db);
    await query('DELETE FROM sessions WHERE user_id = $1', [row.user_id], db);
  });
  res.json({ ok: true });
}

// ───────────── Perfil ─────────────
export async function updateProfile(req, res) {
  const { name, phone, marketing_opt_in } = req.valid.body;
  res.json({ user: await one(`UPDATE users SET name = $2, phone = $3, marketing_opt_in = $4 WHERE id = $1 RETURNING ${PROFILE}`, [req.user.id, name, phone, marketing_opt_in]) });
}

async function confirmPassword(userId, password) {
  const { password_hash } = await one('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!await checkPassword(password, password_hash)) throw new AppError(422, 'WRONG_PASSWORD', 'Senha atual incorreta.', { fields: { current_password: 'Senha atual incorreta.' } });
}

export async function changePassword(req, res) {
  await confirmPassword(req.user.id, req.valid.body.current_password);
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await hashPassword(req.valid.body.password)]);
  await query('DELETE FROM sessions WHERE user_id = $1', [req.user.id]);
  await createSession(res, 'user', req.user.id);
  res.json({ ok: true });
}

// ───────────── LGPD ─────────────
export async function exportData(req, res) {
  const id = req.user.id;
  const [profile, userAddresses, orders, cart] = await Promise.all([
    one(`SELECT ${PROFILE}, terms_accepted_at FROM users WHERE id = $1`, [id]),
    many('SELECT label, cep, street, number, complement, district, city, state FROM addresses WHERE user_id = $1', [id]),
    many('SELECT * FROM orders WHERE user_id = $1 ORDER BY id', [id]),
    many('SELECT p.name, p.sku, v.name AS variant_name, ci.quantity FROM carts c JOIN cart_items ci ON ci.cart_id = c.id JOIN products p ON p.id = ci.product_id LEFT JOIN product_variants v ON v.id = ci.variant_id WHERE c.user_id = $1', [id]),
  ]);
  res.setHeader('content-disposition', 'attachment; filename="meus-dados-modumax.json"');
  res.json({ gerado_em: new Date(), perfil: profile, carrinho: cart, enderecos: userAddresses, pedidos: orders });
}

/** Elimina a conta. Pedidos antigos, de quando o site vendia, são mantidos se confirmados e anonimizados se cancelados. */
export async function deleteAccount(req, res) {
  const id = req.user.id;
  await confirmPassword(id, req.valid.body.current_password);
  await transaction(async (db) => {
    await query(`UPDATE users SET name = 'Conta excluída', email = 'excluido-' || id || '@anonimo.invalid', phone = NULL, cpf = NULL, password_hash = '-',
      marketing_opt_in = false, anonymized_at = now() WHERE id = $1`, [id], db);
    await query(`UPDATE orders SET customer_name = 'Anonimizado', customer_email = 'anonimo@anonimo.invalid', customer_phone = '-', customer_cpf = '00000000000',
      ship_street = '-', ship_number = '-', ship_complement = NULL, ship_district = '-' WHERE user_id = $1 AND status = 'cancelled'`, [id], db);
    for (const table of ['addresses', 'carts', 'sessions', 'password_reset_tokens']) await query(`DELETE FROM ${table} WHERE user_id = $1`, [id], db);
  });
  await destroySession(req, res, 'user');
  logger.info('account.deleted', { user: id });
  res.json({ ok: true });
}
