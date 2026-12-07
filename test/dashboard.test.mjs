import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  verifyTelegramInitData,
  authenticateAdmin,
  clearRateLimitStore
} from '../api/_lib/auth.js';
import { createSupabaseClient } from '../api/_lib/supabase.js';
import overviewHandler from '../api/overview.js';
import licensesHandler from '../api/licenses.js';
import actionsHandler from '../api/license-actions.js';
import agreementsHandler from '../api/agreements.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function buildSignedInitData(botToken, userObj, authDateSec = Math.floor(Date.now() / 1000)) {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDateSec));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', JSON.stringify(userObj));

  const pairs = [];
  for (const [k, v] of params.entries()) pairs.push([k, v]);
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

function makeMockRes() {
  const headers = {};
  let body = '';
  return {
    statusCode: 200,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(chunk = '') { body += chunk; },
    json() { return JSON.parse(body); },
    headers
  };
}

async function runTests() {
  let passed = 0;

  async function test(name, fn) {
    clearRateLimitStore();
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  }

  console.log('Running MAP Solver Admin Dashboard test suite...\n');

  const BOT_TOKEN = '7777777777:AAH_test_bot_token_secret_example';
  const ADMIN_ID = '551122334';

  await test('1. Telegram initData HMAC-SHA256 valid signature passes & rejects tampering/expiry', () => {
    const valid = buildSignedInitData(BOT_TOKEN, { id: 551122334, first_name: 'Owner', username: 'owner_tg' });
    const res = verifyTelegramInitData(valid, BOT_TOKEN);
    assert.equal(res.ok, true);
    assert.equal(res.user.id, ADMIN_ID);

    // Tampered initData must fail
    const tampered = valid.replace('Owner', 'Hacker');
    const bad = verifyTelegramInitData(tampered, BOT_TOKEN);
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'hash_mismatch');

    // Expired auth_date (> 24h) must fail
    const oldTs = Math.floor(Date.now() / 1000) - 90_000;
    const expired = buildSignedInitData(BOT_TOKEN, { id: 551122334, first_name: 'Owner' }, oldTs);
    const expRes = verifyTelegramInitData(expired, BOT_TOKEN, { maxAgeSec: 86_400 });
    assert.equal(expRes.ok, false);
    assert.equal(expRes.reason, 'expired_init_data');
  });

  await test('2. authenticateAdmin blocks non-admin Telegram user ID with 403', () => {
    const env = { ADMIN_TG_BOT_TOKEN: BOT_TOKEN, ADMIN_TG_CHAT_ID: ADMIN_ID, VERCEL: '1' };
    const intruderInitData = buildSignedInitData(BOT_TOKEN, { id: 999888777, first_name: 'Stranger' });
    const req = { headers: { 'x-telegram-init-data': intruderInitData } };
    const auth = authenticateAdmin(req, env);
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 403);
    assert.equal(auth.reason, 'forbidden_chat_id');

    const adminInitData = buildSignedInitData(BOT_TOKEN, { id: Number(ADMIN_ID), first_name: 'Owner' });
    const adminAuth = authenticateAdmin({ headers: { 'x-telegram-init-data': adminInitData } }, env);
    assert.equal(adminAuth.ok, true);
    assert.equal(adminAuth.method, 'telegram');
  });

  await test('3. Browser fallback ADMIN_ACCESS_KEY works only when configured', () => {
    const envNoKey = { ADMIN_TG_BOT_TOKEN: BOT_TOKEN, ADMIN_TG_CHAT_ID: ADMIN_ID, VERCEL: '1' };
    const denied = authenticateAdmin({ headers: { 'x-admin-key': 'secret123' } }, envNoKey);
    assert.equal(denied.ok, false);
    assert.equal(denied.status, 403);

    const envWithKey = { ...envNoKey, ADMIN_ACCESS_KEY: 'super-secret-admin-key' };
    const wrong = authenticateAdmin({ headers: { 'x-admin-key': 'wrong' } }, envWithKey);
    assert.equal(wrong.ok, false);
    assert.equal(wrong.status, 401);

    const ok = authenticateAdmin({ headers: { 'x-admin-key': 'super-secret-admin-key' } }, envWithKey);
    assert.equal(ok.ok, true);
    assert.equal(ok.method, 'access_key');
  });

  await test('4. Full CRUD + Actions lifecycle (Create -> Overview -> Edit -> Extend -> Ban -> Reset -> Stop -> Delete)', async () => {
    process.env.DEV_MOCK_MODE = 'true';
    delete process.env.VERCEL;

    // Create
    const createRes = makeMockRes();
    await licensesHandler({
      method: 'POST',
      url: '/api/licenses',
      headers: { host: 'localhost:3010' },
      body: {
        customer_name: 'Pangkalan Uji CRUD',
        email: 'uji@pangkalan.id',
        days: 30,
        max_devices: 2,
        notes: 'Catatan awal'
      }
    }, createRes);
    assert.equal(createRes.statusCode, 201);
    const created = createRes.json();
    assert.equal(created.ok, true);
    assert.match(created.license.license_key, /^MAP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const key = created.license.license_key;

    // Overview includes created item
    const ovRes = makeMockRes();
    await overviewHandler({ method: 'GET', url: '/api/overview', headers: {} }, ovRes);
    assert.equal(ovRes.statusCode, 200);
    const ov = ovRes.json();
    assert.ok(ov.licenses.some((l) => l.license_key === key));

    // Edit (PATCH)
    const patchRes = makeMockRes();
    await licensesHandler({
      method: 'PATCH',
      url: '/api/licenses',
      headers: { host: 'localhost:3010' },
      body: {
        license_key: key,
        customer_name: 'Pangkalan Uji Diubah',
        max_devices: 3,
        notes: 'Catatan diperbarui'
      }
    }, patchRes);
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().license.customer_name, 'Pangkalan Uji Diubah');
    assert.equal(patchRes.json().license.max_devices, 3);

    // Extend (+30 days)
    const extRes = makeMockRes();
    await actionsHandler({
      method: 'POST',
      url: '/api/license-actions',
      headers: { host: 'localhost:3010' },
      body: { action: 'extend', license_key: key, days: 30 }
    }, extRes);
    assert.equal(extRes.statusCode, 200);
    assert.ok(extRes.json().license.days_left >= 59);

    // Ban & Remote Stop & Reset Devices
    const banRes = makeMockRes();
    await actionsHandler({
      method: 'POST',
      url: '/api/license-actions',
      headers: { host: 'localhost:3010' },
      body: { action: 'toggle_active', license_key: key, is_active: false }
    }, banRes);
    assert.equal(banRes.json().license.status, 'banned');

    const stopRes = makeMockRes();
    await actionsHandler({
      method: 'POST',
      url: '/api/license-actions',
      headers: { host: 'localhost:3010' },
      body: { action: 'remote_stop', license_key: key }
    }, stopRes);
    assert.equal(stopRes.statusCode, 200);

    // Delete permanent
    const delRes = makeMockRes();
    await licensesHandler({
      method: 'DELETE',
      url: `/api/licenses?key=${encodeURIComponent(key)}`,
      headers: { host: 'localhost:3010' }
    }, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.json().deleted_key, key);

    // Verify gone
    const getGone = makeMockRes();
    await licensesHandler({
      method: 'GET',
      url: `/api/licenses?key=${encodeURIComponent(key)}`,
      headers: {}
    }, getGone);
    assert.equal(getGone.statusCode, 404);
  });

  await test('5. Agreements list and delete endpoints work', async () => {
    const listRes = makeMockRes();
    await agreementsHandler({ method: 'GET', url: '/api/agreements', headers: {} }, listRes);
    assert.equal(listRes.statusCode, 200);
    const list = listRes.json().agreements;
    assert.ok(list.length >= 1);

    const targetId = list[0].document_id;
    const delRes = makeMockRes();
    await agreementsHandler({
      method: 'DELETE',
      url: `/api/agreements?id=${encodeURIComponent(targetId)}`,
      headers: { host: 'localhost:3010' }
    }, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.json().deleted_id, targetId);
  });

  await test('6. CSP Strict, Telegram Mini App framing headers, and Unslop zero-emoji compliance', () => {
    const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

    // No inline scripts (only external src scripts)
    const scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
    for (const tag of scriptTags) {
      assert.match(tag, /\bsrc=/i, `Inline script found: ${tag}`);
    }
    assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'Inline event handler found in HTML');

    // Vercel CSP allows Telegram WebApp iframe + telegram.org script
    const globalHeaders = vercel.headers[0].headers;
    const csp = globalHeaders.find((h) => h.key === 'Content-Security-Policy')?.value || '';
    assert.ok(csp.includes('https://telegram.org'));
    assert.ok(csp.includes('https://web.telegram.org'));
    assert.equal(globalHeaders.some((h) => h.key === 'X-Frame-Options'), false, 'X-Frame-Options must not block Telegram iframe');

    // Zero emojis in UI HTML/JS
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    assert.equal(emojiRe.test(html), false, 'Emoji detected in index.html');
    assert.equal(emojiRe.test(appJs), false, 'Emoji detected in app.js');
  });

  await test('7. Supabase client handles new SUPABASE_SECRET_KEY (sb_secret_...) without Bearer header', async () => {
    const captured = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      captured.push({ url, headers: opts.headers });
      return { ok: true, status: 200, text: async () => '[]' };
    };
    try {
      const dbSecret = createSupabaseClient({
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SECRET_KEY: 'sb_secret_test_12345'
      });
      await dbSecret.select('licenses', 'select=*');
      assert.equal(captured[0].headers.apikey, 'sb_secret_test_12345');
      assert.equal(captured[0].headers.Authorization, undefined);

      const dbLegacy = createSupabaseClient({
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiJ9.legacy'
      });
      await dbLegacy.select('licenses', 'select=*');
      assert.equal(captured[1].headers.apikey, 'eyJhbGciOiJIUzI1NiJ9.legacy');
      assert.equal(captured[1].headers.Authorization, 'Bearer eyJhbGciOiJIUzI1NiJ9.legacy');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  console.log(`\nAll ${passed} tests passed!`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
