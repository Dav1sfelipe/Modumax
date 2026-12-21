import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { one, query } from '../config/db.js';
import { randomToken, sha256 } from '../utils/index.js';

export const USER_COOKIE = 'mdx_session';
export const ADMIN_COOKIE = 'mdx_admin';
export const CART_COOKIE = 'mdx_cart';
const TTL = { user: 30 * 86_400_000, admin: 12 * 3_600_000 };
const ROUNDS = env.isTest ? 4 : 12;

export const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);
const DUMMY = bcrypt.hashSync('senha-inexistente', ROUNDS);
/** Compara mesmo sem usuário, para o tempo de resposta não revelar se o e-mail existe. */
export const checkPassword = async (plain, hash) => (await bcrypt.compare(plain, hash || DUMMY)) && Boolean(hash);

const options = (kind) => ({
  httpOnly: true, secure: env.isProd,
  sameSite: kind === 'admin' ? 'strict' : 'lax',
  path: kind === 'admin' ? '/api/admin' : '/',
});
const cookieName = (kind) => (kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE);

export async function createSession(res, kind, accountId, db) {
  const token = randomToken();
  await query(`INSERT INTO sessions (token_hash, ${kind}_id, expires_at) VALUES ($1, $2, $3)`, [sha256(token), accountId, new Date(Date.now() + TTL[kind])], db);
  res.cookie(cookieName(kind), token, { ...options(kind), maxAge: TTL[kind] });
}

export async function destroySession(req, res, kind) {
  const token = req.cookies[cookieName(kind)];
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  res.clearCookie(cookieName(kind), options(kind));
}

export async function findSession(kind, token) {
  if (!token) return null;
  if (kind === 'admin') {
    return one(`SELECT a.id, a.name, a.email, a.role FROM sessions s JOIN admin_users a ON a.id = s.admin_id
                WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active`, [sha256(token)]);
  }
  return one(`SELECT u.id, u.name, u.email, u.phone, u.cpf, u.marketing_opt_in FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token_hash = $1 AND s.expires_at > now() AND u.anonymized_at IS NULL`, [sha256(token)]);
}

export const setCartCookie = (res, token) => res.cookie(CART_COOKIE, token, { ...options('user'), maxAge: 60 * 86_400_000 });
export const clearCartCookie = (res) => res.clearCookie(CART_COOKIE, options('user'));
