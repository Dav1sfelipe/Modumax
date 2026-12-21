import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { parse as parseCookies } from 'cookie';
import { env } from '../config/env.js';
import { AppError } from '../utils/index.js';
import { logger } from '../utils/logger.js';
import { findSession, ADMIN_COOKIE, USER_COOKIE } from '../services/sessions.js';

export const cookies = (req, _res, next) => { req.cookies = parseCookies(req.headers.cookie || ''); next(); };

/** validate({ body, query, params }) — o resultado já convertido fica em req.valid. */
export const validate = (schemas) => (req, _res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
      return next(new AppError(422, 'VALIDATION', Object.values(fields)[0], { fields }));
    }
    req.valid[part] = result.data;
  }
  next();
};

/**
 * CSRF: além do SameSite, toda escrita exige um cabeçalho próprio. Um site de terceiros só
 * conseguiria enviá-lo após preflight, que a política de CORS recusa.
 */
export const csrf = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'modumax') return next(new AppError(403, 'CSRF', 'Requisição não autorizada.'));
  next();
};

export async function loadUser(req, _res, next) {
  try {
    req.user = await findSession('user', req.cookies[USER_COOKIE]);
    next();
  } catch (err) { next(err); }
}
export const requireUser = (req, _res, next) => next(req.user ? undefined : new AppError(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.'));

export async function loadAdmin(req, _res, next) {
  try {
    req.admin = await findSession('admin', req.cookies[ADMIN_COOKIE]);
    next(req.admin ? undefined : new AppError(401, 'UNAUTHENTICATED', 'Sessão administrativa expirada. Entre novamente.'));
  } catch (err) { next(err); }
}

const LEVEL = { viewer: 1, manager: 2, owner: 3 };
/** viewer: consulta · manager: opera a loja · owner: também reembolsos, equipe e configurações. */
export const requireRole = (role) => (req, _res, next) => next(LEVEL[req.admin?.role] >= LEVEL[role]
  ? undefined : new AppError(403, 'FORBIDDEN', 'Seu perfil não tem permissão para esta ação.'));

const limiter = (windowMinutes, limit, keyGenerator) => rateLimit({
  windowMs: windowMinutes * 60_000,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  ...(keyGenerator && { keyGenerator }),
  skip: () => env.isTest && !process.env.TEST_RATE_LIMIT,
  handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMIT', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.')),
});
const ipAndEmail = (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '').toLowerCase().slice(0, 160)}`;

export const limits = {
  api: limiter(1, 300),
  login: limiter(15, 10, ipAndEmail),
  loginIp: limiter(15, 60),
  sensitive: limiter(60, 15),
  payment: limiter(10, 20),
  webhook: limiter(1, 300),
};

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return res.destroy();
  if (err.type === 'entity.parse.failed') err = new AppError(400, 'BAD_JSON', 'JSON inválido.');
  if (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE') err = new AppError(413, 'TOO_LARGE', 'Arquivo grande demais (máximo de 5 MB).');
  if (err.name === 'MulterError' && !err.status) err = new AppError(400, 'UPLOAD', 'Envie até 8 imagens por vez.');
  if (err.code === '23503') err = new AppError(409, 'IN_USE', 'Este registro está em uso ou referencia algo que não existe.');
  if (err.code === '23505') err = new AppError(409, 'DUPLICATE', 'Já existe um registro com estes dados.');
  if (err.code === '23514') err = new AppError(422, 'CONSTRAINT', 'Os dados informados são inconsistentes. Confira valores e datas.');
  if (!(err instanceof AppError)) {
    logger.error('request.failed', err, { method: req.method, path: req.path });
    err = new AppError(500, 'INTERNAL', 'Algo deu errado do nosso lado. Tente novamente em instantes.');
  } else if (err.status === 401 || err.status === 403 || err.status === 429) {
    logger.warn('request.denied', { method: req.method, path: req.path, code: err.code });
  }
  res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.details } });
}
