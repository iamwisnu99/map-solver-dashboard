import { guardRequest, readJsonBody, sendJson } from './_lib/auth.js';
import { sanitizeText } from './_lib/supabase.js';

export default async function handler(req, res) {
  const auth = guardRequest(req, res, {
    allowedMethods: ['POST'],
    rateBucket: 'setup-menu',
    maxPerMin: 15
  });
  if (!auth) return;

  const botToken = process.env.ADMIN_TG_BOT_TOKEN || '';
  const adminChatId = String(process.env.ADMIN_TG_CHAT_ID || '').split(',')[0].trim();

  if (!botToken) {
    return sendJson(res, 500, { ok: false, error: 'ADMIN_TG_BOT_TOKEN belum dikonfigurasi di server' });
  }

  try {
    const body = await readJsonBody(req);
    const webAppUrl = sanitizeText(body.url, 300);
    const buttonText = sanitizeText(body.button_text || 'Dashboard', 24) || 'Dashboard';
    const scope = body.scope === 'default' ? 'default' : 'admin_only';

    let parsedUrl;
    try {
      parsedUrl = new URL(webAppUrl);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'URL Mini App tidak valid' });
    }

    if (parsedUrl.protocol !== 'https:') {
      return sendJson(res, 400, { ok: false, error: 'Telegram Mini App wajib menggunakan URL HTTPS' });
    }

    const payload = {
      menu_button: {
        type: 'web_app',
        text: buttonText,
        web_app: { url: parsedUrl.toString() }
      }
    };

    if (scope === 'admin_only' && adminChatId) {
      payload.chat_id = Number(adminChatId) || adminChatId;
    }

    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/setChatMenuButton`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const tgData = await tgRes.json();

    if (!tgRes.ok || !tgData.ok) {
      return sendJson(res, 502, {
        ok: false,
        error: tgData.description || 'Telegram API menolak konfigurasi Menu Button'
      });
    }

    return sendJson(res, 200, {
      ok: true,
      scope,
      button_text: buttonText,
      url: parsedUrl.toString()
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      error: err.message || 'Gagal mengatur Menu Button Telegram'
    });
  }
}
