import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { env, ROOT } from './config/env.js';
import { one } from './config/db.js';
import { cookies, csrf, errorHandler, limits } from './middlewares/index.js';
import { mercadoPagoWebhook } from './controllers/checkout.js';
import storeRoutes from './routes/store.js';
import adminRoutes from './routes/admin.js';
import { AppError, wrap } from './utils/index.js';

const FRONT = path.join(ROOT, 'frontend');
const page = (name) => (_req, res) => res.sendFile(path.join(FRONT, 'pages', name));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  const mp = ['https://*.mercadopago.com', 'https://*.mercadopago.com.br', 'https://*.mercadolibre.com', 'https://*.mercadolivre.com', 'https://*.mlstatic.com'];
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...mp],
        styleSrc: ["'self'", "'unsafe-inline'", ...mp],     // o Payment Brick injeta estilos
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:', ...mp],
        connectSrc: ["'self'", ...mp],
        frameSrc: mp,
        objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
        ...(env.isProd && { upgradeInsecureRequests: [] }),
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: env.corsOrigins.length ? 'cross-origin' : 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: env.isProd,
  }));
  app.use(compression());

  // ── API ──
  const api = express.Router();
  api.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  api.get('/health', wrap(async (_req, res) => { await one('SELECT 1 AS ok'); res.json({ status: 'ok' }); }));
  // O webhook fica antes do CSRF e do CORS: sua autenticação é a assinatura HMAC.
  api.post('/webhooks/mercadopago', limits.webhook, express.json({ limit: '64kb' }), wrap(mercadoPagoWebhook));
  const allowed = new Set([env.appUrl, ...env.corsOrigins]);
  api.use(cors({ origin: (origin, cb) => cb(null, !origin || allowed.has(origin) ? origin ?? false : false), credentials: true, allowedHeaders: ['content-type', 'x-requested-with'], maxAge: 600 }));
  api.use(limits.api, cookies, csrf, express.json({ limit: '200kb' }));
  api.use('/admin', adminRoutes);
  api.use(storeRoutes);
  api.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Rota não encontrada.')));
  app.use('/api', api);

  // ── Arquivos ──
  app.use('/uploads', express.static(env.uploadsDir, { index: false, maxAge: '30d', immutable: true, fallthrough: false }));
  const cache = { index: false, setHeaders: (res, file) => res.set('cache-control', /\.(woff2|webp|jpg|png)$/.test(file) ? 'public, max-age=2592000' : 'no-cache') };
  for (const dir of ['css', 'js', 'assets']) app.use(`/${dir}`, express.static(path.join(FRONT, dir), cache));

  // ── Páginas ──
  app.get('/', (_req, res) => res.sendFile(path.join(FRONT, 'index.html')));
  // Opcional: o antifraude do Mercado Pago injeta um script embutido, que o CSP bloqueia por padrão.
  if (env.mp.deviceId) app.get('/checkout', (_req, res, next) => { res.set('content-security-policy', res.get('content-security-policy').replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")); next(); });
  const pages = {
    '/produtos': 'produtos.html', '/produto/:slug': 'produto.html', '/carrinho': 'carrinho.html', '/checkout': 'checkout.html', '/pedido/:id': 'pedido.html',
    '/entrar': 'entrar.html', '/cadastro': 'cadastro.html', '/recuperar-senha': 'recuperar-senha.html', '/redefinir-senha': 'redefinir-senha.html',
    '/conta': 'conta.html', '/sobre': 'sobre.html', '/contato': 'contato.html', '/privacidade': 'privacidade.html', '/termos': 'termos.html',
  };
  for (const [route, file] of Object.entries(pages)) app.get(route, page(file));
  const noIndex = (_req, res, next) => { res.set('x-robots-tag', 'noindex'); next(); };
  app.use('/admin', noIndex, express.static(path.join(FRONT, 'admin'), { redirect: true, setHeaders: cache.setHeaders }));
  app.get('/robots.txt', (_req, res) => res.type('text').send('User-agent: *\nDisallow: /admin\nDisallow: /conta\nDisallow: /checkout\nDisallow: /pedido\n'));
  app.get('/favicon.ico', (_req, res) => res.redirect(301, '/assets/icons/favicon.svg'));

  app.use((err, req, res, next) => (req.path.startsWith('/api') || !err.status || err.status >= 500 ? next(err) : res.status(err.status).sendFile(path.join(FRONT, 'pages/404.html'))));
  app.use((req, res) => res.status(404).sendFile(path.join(FRONT, 'pages/404.html')));
  app.use(errorHandler);
  return app;
}
