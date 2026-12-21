import { env } from '../config/env.js';
import { many, one, query, transaction } from '../config/db.js';
import { sendMail } from '../integrations/mailer.js';
import { mergeGuestCart } from '../services/cart.js';
import { checkPassword, createSession, destroySession, hashPassword } from '../services/sessions.js';
import { getOrder, listUserOrders } from '../services/orders.js';
import { AppError, notFound, randomToken, sha256 } from '../utils/index.js';
import { logger } from '../utils/logger.js';

const PROFILE = 'id, name, email, phone, cpf, marketing_opt_in, created_at';

// ───────────── Autenticação ─────────────
export async function register(req, res) {
  const b = req.valid.body;
  const hash = await hashPassword(b.password);
  const user = await one(`INSERT INTO users (name, email, phone, cpf, password_hash, terms_accepted_at, marketing_opt_in)
    VALUES ($1,$2,$3,$4,$5,now(),$6) ON CONFLICT (lower(email)) DO NOTHING RETURNING ${PROFILE}`, [b.name, b.email, b.phone, b.cpf || null, hash, b.marketing_opt_in]);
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

// ───────────── Perfil e endereços ─────────────
export async function updateProfile(req, res) {
  const { name, phone, cpf, marketing_opt_in } = req.valid.body;
  res.json({ user: await one(`UPDATE users SET name = $2, phone = $3, cpf = $4, marketing_opt_in = $5 WHERE id = $1 RETURNING ${PROFILE}`, [req.user.id, name, phone, cpf || null, marketing_opt_in]) });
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

export const addresses = async (req, res) => res.json({ addresses: await many('SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id', [req.user.id]) });

export async function saveAddress(req, res) {
  const a = req.valid.body;
  const addressId = req.valid.params?.id;
  const saved = await transaction(async (db) => {
    await query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id], db);
    const { n } = await one('SELECT count(*) AS n FROM addresses WHERE user_id = $1', [req.user.id], db);
    if (!addressId && n >= 20) throw new AppError(422, 'LIMIT', 'Limite de 20 endereços atingido.');
    const isDefault = a.is_default || (!addressId && n === 0);
    if (isDefault) await query('UPDATE addresses SET is_default = false WHERE user_id = $1 AND is_default', [req.user.id], db);
    const values = [req.user.id, a.label || 'Casa', a.cep, a.street, a.number, a.complement || null, a.district, a.city, a.state, isDefault];
    return addressId
      ? one('UPDATE addresses SET label=$2, cep=$3, street=$4, number=$5, complement=$6, district=$7, city=$8, state=$9, is_default = $10 WHERE user_id = $1 AND id = $11 RETURNING *', [...values, addressId], db)
      : one('INSERT INTO addresses (user_id, label, cep, street, number, complement, district, city, state, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', values, db);
  });
  if (!saved) throw notFound('Endereço');
  res.status(addressId ? 200 : 201).json({ address: saved });
}

export async function deleteAddress(req, res) {
  await query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [req.valid.params.id, req.user.id]);
  res.json({ ok: true });
}

export const orders = async (req, res) => res.json({ orders: await listUserOrders(req.user.id) });

// ───────────── LGPD ─────────────
export async function exportData(req, res) {
  const id = req.user.id;
  const [profile, userAddresses, list] = await Promise.all([
    one(`SELECT ${PROFILE}, terms_accepted_at FROM users WHERE id = $1`, [id]),
    many('SELECT label, cep, street, number, complement, district, city, state FROM addresses WHERE user_id = $1', [id]),
    many('SELECT id FROM orders WHERE user_id = $1 ORDER BY id', [id]),
  ]);
  const full = [];
  for (const o of list) full.push(await getOrder(o.id, { userId: id }));
  res.setHeader('content-disposition', 'attachment; filename="meus-dados-modumax.json"');
  res.json({ gerado_em: new Date(), perfil: profile, enderecos: userAddresses, pedidos: full });
}

/** Elimina a conta. Pedidos pagos são mantidos pela obrigação fiscal; tentativas não pagas são anonimizadas. */
export async function deleteAccount(req, res) {
  const id = req.user.id;
  await confirmPassword(id, req.valid.body.current_password);
  if (await one("SELECT 1 FROM orders WHERE user_id = $1 AND (payment_status = 'awaiting_payment' OR (status = 'confirmed' AND fulfillment_status NOT IN ('delivered','cancelled'))) LIMIT 1", [id])) {
    throw new AppError(409, 'ORDERS_OPEN', 'Você tem pedidos em andamento. A conta pode ser excluída depois da entrega.');
  }
  await transaction(async (db) => {
    await query(`UPDATE users SET name = 'Conta excluída', email = 'excluido-' || id || '@anonimo.invalid', phone = NULL, cpf = NULL, password_hash = '-',
      marketing_opt_in = false, anonymized_at = now() WHERE id = $1`, [id], db);
    await query(`UPDATE orders SET status = 'cancelled', payment_status = CASE WHEN payment_status IN ('pending','rejected') THEN 'cancelled' ELSE payment_status END,
      reserved_until = NULL, customer_name = 'Anonimizado', customer_email = 'anonimo@anonimo.invalid', customer_phone = '-', customer_cpf = '00000000000',
      ship_street = '-', ship_number = '-', ship_complement = NULL, ship_district = '-' WHERE user_id = $1 AND paid_at IS NULL`, [id], db);
    for (const table of ['addresses', 'carts', 'sessions', 'password_reset_tokens']) await query(`DELETE FROM ${table} WHERE user_id = $1`, [id], db);
  });
  await destroySession(req, res, 'user');
  logger.info('account.deleted', { user: id });
  res.json({ ok: true });
}
