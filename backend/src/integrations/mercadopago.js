// Cliente da API do Mercado Pago (Payments API) e validação de assinatura dos webhooks.
import crypto from 'node:crypto';
import { env } from '../config/env.js';

export class GatewayError extends Error {
  constructor(message, { status = 0, cause, body } = {}) {
    super(message, { cause });
    this.status = status;
    this.body = body;
    // Sem resposta ou 5xx: não dá para saber se o pagamento foi criado.
    this.uncertain = status === 0 || status >= 500;
  }
}

export const isConfigured = () => Boolean(env.mp.accessToken && env.mp.publicKey);

async function call(method, path, { body, idempotencyKey } = {}) {
  if (!env.mp.accessToken) throw new GatewayError('MP_ACCESS_TOKEN não configurado.', { status: 503 });
  let res;
  try {
    res = await fetch(env.mp.apiBase + path, {
      method,
      signal: AbortSignal.timeout(20_000),
      headers: {
        authorization: `Bearer ${env.mp.accessToken}`,
        ...(body && { 'content-type': 'application/json' }),
        ...(idempotencyKey && { 'x-idempotency-key': idempotencyKey }),
      },
      body: body && JSON.stringify(body),
    });
  } catch (cause) {
    throw new GatewayError('Sem resposta do Mercado Pago.', { cause });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new GatewayError(data?.message || `Mercado Pago respondeu ${res.status}.`, { status: res.status, body: data });
  return data;
}

export const createPayment = (body, idempotencyKey) => call('POST', '/v1/payments', { body, idempotencyKey });
export const getPayment = (id) => call('GET', `/v1/payments/${encodeURIComponent(id)}`);
export const cancelPayment = (id) => call('PUT', `/v1/payments/${encodeURIComponent(id)}`, { body: { status: 'cancelled' }, idempotencyKey: crypto.randomUUID() });
export const refundPayment = (id, idempotencyKey) => call('POST', `/v1/payments/${encodeURIComponent(id)}/refunds`, { body: {}, idempotencyKey });
export const searchByReference = async (reference) => (await call('GET', `/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(reference)}`)).results ?? [];

/**
 * Valida o cabeçalho x-signature ("ts=...,v1=...").
 * Manifesto oficial: id:<data.id da URL>;request-id:<x-request-id>;ts:<ts>;  (partes ausentes são omitidas)
 */
export function verifySignature({ signature, requestId, dataId, secret = env.mp.webhookSecret }) {
  if (!secret || !signature) return false;
  const parts = Object.fromEntries(String(signature).split(',').map((p) => p.split('=', 2).map((s) => s.trim())));
  if (!parts.ts || !/^[0-9a-f]{64}$/i.test(parts.v1 ?? '')) return false;
  const manifest = `${dataId ? `id:${String(dataId).toLowerCase()};` : ''}${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(parts.v1, 'hex'));
}
