import { guardRequest, sendJson } from './_lib/auth.js';

export default async function handler(req, res) {
  const auth = guardRequest(req, res, { allowedMethods: ['GET'], rateBucket: 'auth', maxPerMin: 60 });
  if (!auth) return;

  const priceIdr = Math.max(0, Number(process.env.SUBSCRIPTION_PRICE_IDR || 79_000));
  return sendJson(res, 200, {
    ok: true,
    method: auth.method,
    admin: auth.admin,
    config: {
      subscriptionPriceIdr: priceIdr,
      hasBotToken: Boolean(process.env.ADMIN_TG_BOT_TOKEN),
      hasAccessKeyFallback: Boolean((process.env.ADMIN_ACCESS_KEY || '').trim())
    }
  });
}
