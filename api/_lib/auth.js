import crypto from 'node:crypto';

const rateStore = new Map();

export function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(req, { bucket = 'default', max = 60, windowMs = 60_000 } = {}) {
  const ip = getClientIp(req);
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = rateStore.get(key);

  if (!entry || now > entry.resetAt) {
    rateStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: max - 1 };
  }

  entry.count += 1;
  if (entry.count > max) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    };
  }
  return { allowed: true, remaining: Math.max(0, max - entry.count) };
}

export function clearRateLimitStore() {
  rateStore.clear();
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req, maxBytes = 65_536) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      const err = new Error('Payload terlalu besar');
      err.statusCode = 413;
      throw err;
    }
    return req.body ? JSON.parse(req.body) : {};
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Payload terlalu besar');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Format JSON tidak valid');
    err.statusCode = 400;
    throw err;
  }
}

export function isSameOriginAllowed(req) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser / same-origin fetch without Origin
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

function timingSafeHexEqual(aHex, bHex) {
  if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
  const aBuf = Buffer.from(aHex, 'utf8');
  const bBuf = Buffer.from(bHex, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Official Telegram Mini App initData verification:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyTelegramInitData(initData, botToken, { maxAgeSec = 86_400, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  if (!initData || typeof initData !== 'string' || !botToken) {
    return { ok: false, reason: 'missing_credentials' };
  }

  const params = new URLSearchParams(initData);
  const providedHash = params.get('hash');
  if (!providedHash || !/^[a-f0-9]{64}$/i.test(providedHash)) {
    return { ok: false, reason: 'invalid_hash_format' };
  }

  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k === 'hash') continue;
    pairs.push([k, v]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  if (!timingSafeHexEqual(providedHash.toLowerCase(), expectedHash.toLowerCase())) {
    return { ok: false, reason: 'hash_mismatch' };
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, reason: 'missing_auth_date' };
  }
  if (maxAgeSec > 0 && (nowSec - authDate) > maxAgeSec) {
    return { ok: false, reason: 'expired_init_data' };
  }

  let user = null;
  const userRaw = params.get('user');
  if (userRaw) {
    try {
      user = JSON.parse(userRaw);
    } catch {
      return { ok: false, reason: 'invalid_user_json' };
    }
  }
  if (!user || user.id === undefined || user.id === null) {
    return { ok: false, reason: 'missing_user' };
  }

  return {
    ok: true,
    user: {
      id: String(user.id),
      firstName: String(user.first_name || ''),
      lastName: String(user.last_name || ''),
      username: String(user.username || '')
    },
    authDate
  };
}

export function isAdminChatIdAllowed(userId, allowedCsv) {
  if (!allowedCsv || !userId) return false;
  const list = String(allowedCsv)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes(String(userId));
}

export function authenticateAdmin(req, env = process.env) {
  // Strictly local dev preview mode (never active on Vercel production)
  if (env.VERCEL !== '1' && env.DEV_MOCK_MODE === 'true') {
    return {
      ok: true,
      method: 'dev_mock',
      admin: {
        id: String(env.ADMIN_TG_CHAT_ID || '999000111'),
        firstName: 'Admin',
        lastName: 'Lokal',
        username: 'dev_preview'
      }
    };
  }

  const initData = req.headers['x-telegram-init-data'];
  const accessKey = req.headers['x-admin-key'];
  const botToken = env.ADMIN_TG_BOT_TOKEN || '';
  const allowedAdminIds = env.ADMIN_TG_CHAT_ID || '';
  const configuredAccessKey = (env.ADMIN_ACCESS_KEY || '').trim();
  const maxAgeSec = Number(env.TELEGRAM_AUTH_MAX_AGE_SEC || 86_400);

  // 1. Primary: Telegram Mini App signed initData
  if (typeof initData === 'string' && initData.trim()) {
    if (!botToken || !allowedAdminIds) {
      return {
        ok: false,
        status: 500,
        error: 'Server belum dikonfigurasi (ADMIN_TG_BOT_TOKEN / ADMIN_TG_CHAT_ID kosong)'
      };
    }

    const verified = verifyTelegramInitData(initData.trim(), botToken, { maxAgeSec });
    if (!verified.ok) {
      return {
        ok: false,
        status: 401,
        error: verified.reason === 'expired_init_data'
          ? 'Sesi Telegram kedaluwarsa. Tutup lalu buka ulang Mini App'
          : 'Verifikasi Telegram Mini App gagal',
        reason: verified.reason
      };
    }

    if (!isAdminChatIdAllowed(verified.user.id, allowedAdminIds)) {
      return {
        ok: false,
        status: 403,
        error: 'Akun Telegram ini tidak memiliki izin akses admin',
        reason: 'forbidden_chat_id'
      };
    }

    return {
      ok: true,
      method: 'telegram',
      admin: verified.user
    };
  }

  // 2. Optional Fallback: Direct browser access via ADMIN_ACCESS_KEY (only if configured)
  if (typeof accessKey === 'string' && accessKey.trim()) {
    if (!configuredAccessKey) {
      return {
        ok: false,
        status: 403,
        error: 'Akses browser langsung dinonaktifkan. Buka dashboard lewat Bot Telegram'
      };
    }
    const providedHash = crypto.createHash('sha256').update(accessKey.trim()).digest('hex');
    const expectedHash = crypto.createHash('sha256').update(configuredAccessKey).digest('hex');
    if (!timingSafeHexEqual(providedHash, expectedHash)) {
      return {
        ok: false,
        status: 401,
        error: 'Kunci akses admin tidak valid'
      };
    }
    return {
      ok: true,
      method: 'access_key',
      admin: {
        id: String(allowedAdminIds.split(',')[0] || 'browser-admin').trim(),
        firstName: 'Admin',
        lastName: '',
        username: 'browser'
      }
    };
  }

  return {
    ok: false,
    status: 401,
    error: 'Buka dashboard ini melalui Telegram Mini App pada bot admin Anda',
    fallbackEnabled: Boolean(configuredAccessKey)
  };
}

export function guardRequest(req, res, { allowedMethods = ['GET'], rateBucket = 'api', maxPerMin = 90 } = {}) {
  const method = (req.method || 'GET').toUpperCase();
  if (!allowedMethods.includes(method)) {
    res.setHeader('Allow', allowedMethods.join(', '));
    sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan' });
    return null;
  }

  if (!isSameOriginAllowed(req)) {
    sendJson(res, 403, { ok: false, error: 'Origin tidak diizinkan' });
    return null;
  }

  const rl = checkRateLimit(req, { bucket: rateBucket, max: maxPerMin, windowMs: 60_000 });
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    sendJson(res, 429, { ok: false, error: 'Terlalu banyak permintaan. Coba beberapa detik lagi' });
    return null;
  }

  const auth = authenticateAdmin(req);
  if (!auth.ok) {
    sendJson(res, auth.status || 401, {
      ok: false,
      error: auth.error,
      reason: auth.reason || null,
      fallbackEnabled: Boolean(auth.fallbackEnabled)
    });
    return null;
  }

  return auth;
}
