import { Router } from 'express';
import { limits, loadUser, requireUser, validate } from '../middlewares/index.js';
import { wrap } from '../utils/index.js';
import * as s from '../utils/schemas.js';
import { SORTS } from '../models/catalog.js';
import * as store from '../controllers/store.js';
import * as account from '../controllers/account.js';
import * as checkout from '../controllers/checkout.js';

const { z } = s;
const r = Router();
const flag = z.enum(['1', 'true', '0', 'false', '']).optional().transform((v) => v === '1' || v === 'true');
const money = z.coerce.number().int().min(0).max(100_000_000).optional();

// ── Catálogo ──
r.get('/store', wrap(store.store));
r.get('/home', wrap(store.home));
r.get('/products', validate({
  query: z.object({
    q: z.string().trim().max(80).optional(), category: s.slug.optional(), min: money, max: money,
    in_stock: flag, promo: flag, best: flag, launch: flag,
    sort: z.enum(SORTS).optional(), page: z.coerce.number().int().min(1).max(1000).default(1), per_page: z.coerce.number().int().min(1).max(48).default(12),
  }),
}), wrap(store.products));
r.get('/products/:slug', validate({ params: z.object({ slug: s.slug }) }), wrap(store.product));
r.get('/shipping/cep/:cep', validate({ params: z.object({ cep: s.cep }) }), wrap(store.cep));
r.post('/contact', limits.sensitive, validate({
  body: z.object({ name: s.text(2, 120, 'seu nome'), email: s.email, phone: z.union([z.literal(''), s.phone]).optional(), subject: s.text(2, 120, 'o assunto'), message: s.text(10, 3000, 'sua mensagem (mínimo de 10 caracteres)') }),
}), wrap(store.contact));

// ── Autenticação ──
r.post('/auth/register', limits.sensitive, validate({
  body: z.object({
    name: s.name, email: s.email, phone: s.phone, cpf: z.union([z.literal(''), s.cpf]).optional(), password: s.password,
    accept_terms: z.literal(true, 'Aceite os termos para criar a conta.'), marketing_opt_in: s.bool.default(false),
  }),
}), wrap(account.register));
r.post('/auth/login', limits.loginIp, limits.login, validate({ body: z.object({ email: s.email, password: z.string('Informe a senha.').min(1, 'Informe a senha.').max(200) }) }), wrap(account.login));
r.post('/auth/forgot-password', limits.sensitive, validate({ body: z.object({ email: s.email }) }), wrap(account.forgotPassword));
r.post('/auth/reset-password', limits.sensitive, validate({ body: z.object({ token: z.string().min(20).max(100), password: s.password }) }), wrap(account.resetPassword));
r.post('/auth/logout', wrap(account.logout));

// ── Rotas que reconhecem o cliente, se houver sessão ──
r.use(loadUser);
r.get('/auth/me', account.me);
r.get('/cart', wrap(store.getCart));
r.post('/cart/items', validate({ body: z.object({ product_id: s.id, variant_id: s.id.nullish(), quantity: z.number().int().min(1).max(99).default(1) }) }), wrap(store.addToCart));
r.patch('/cart/items/:id', validate({ params: s.idParam, body: z.object({ quantity: z.number().int().min(1).max(99) }) }), wrap(store.updateCartItem));
r.delete('/cart/items/:id', validate({ params: s.idParam }), wrap(store.removeCartItem));
r.post('/cart/coupon', limits.payment, validate({ body: z.object({ code: s.text(2, 40, 'o cupom') }) }), wrap(store.setCoupon));
r.delete('/cart/coupon', wrap(store.unsetCoupon));
r.post('/shipping/quote', validate({ body: z.object({ cep: s.cep, product_id: s.id.optional(), quantity: z.number().int().min(1).max(99).default(1) }) }), wrap(store.shippingQuote));

// ── Área do cliente ──
r.use(['/account', '/checkout', '/orders'], requireUser);
r.patch('/account', validate({ body: z.object({ name: s.name, phone: s.phone, cpf: z.union([z.literal(''), s.cpf]).optional(), marketing_opt_in: s.bool.default(false) }) }), wrap(account.updateProfile));
r.post('/account/password', limits.sensitive, validate({ body: z.object({ current_password: z.string().min(1, 'Informe a senha atual.').max(200), password: s.password }) }), wrap(account.changePassword));
r.delete('/account', limits.sensitive, validate({ body: z.object({ current_password: z.string().min(1, 'Informe a senha.').max(200) }) }), wrap(account.deleteAccount));
r.get('/account/export', wrap(account.exportData));
const addressBody = s.address.extend({ label: s.optionalText(40), is_default: s.bool.default(false) });
r.get('/account/addresses', wrap(account.addresses));
r.post('/account/addresses', validate({ body: addressBody }), wrap(account.saveAddress));
r.put('/account/addresses/:id', validate({ params: s.idParam, body: addressBody }), wrap(account.saveAddress));
r.delete('/account/addresses/:id', validate({ params: s.idParam }), wrap(account.deleteAddress));
r.get('/account/orders', wrap(account.orders));

// ── Checkout e pagamento ──
r.get('/checkout/config', checkout.paymentConfig);
r.post('/checkout/orders', limits.payment, validate({
  body: z.object({
    checkout_key: z.uuid(), expected_total_cents: s.cents, save_address: s.bool.default(false),
    customer: z.object({ name: s.name, phone: s.phone, cpf: s.cpf }), address: s.address,
  }),
}), wrap(checkout.create));
r.get('/orders/:id', validate({ params: s.idParam }), wrap(checkout.show));
r.post('/orders/:id/pay', limits.payment, validate({
  params: s.idParam,
  // Apenas o token do cartão, gerado pelo Mercado Pago no navegador, passa por aqui. Nunca o número.
  body: z.object({
    payment_method_id: z.string().regex(/^[\w-]{2,40}$/), token: z.string().max(200).optional(),
    issuer_id: z.union([z.string().max(20), z.number()]).nullish().transform((v) => (v == null || v === '' ? undefined : String(v))),
    installments: z.coerce.number().int().min(1).max(24).optional(),
    payer: z.object({ email: s.email.optional(), identification: z.object({ type: z.string().max(10), number: z.string().max(20) }).optional() }).optional(),
  }),
}), wrap(checkout.pay));
r.post('/orders/:id/change-payment', limits.payment, validate({ params: s.idParam }), wrap(checkout.changePayment));
r.post('/orders/:id/cancel', limits.payment, validate({ params: s.idParam }), wrap(checkout.cancel));

export default r;
