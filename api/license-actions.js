import { guardRequest, readJsonBody, sendJson } from './_lib/auth.js';
import { getDb, normalizeLicenseKey, isValidLicenseKey, sanitizeText } from './_lib/supabase.js';
import { computeLicenseStatus } from './overview.js';

export default async function handler(req, res) {
  const auth = guardRequest(req, res, {
    allowedMethods: ['POST'],
    rateBucket: 'license-actions',
    maxPerMin: 40
  });
  if (!auth) return;

  try {
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();
    const key = normalizeLicenseKey(body.license_key);

    if (!isValidLicenseKey(key)) {
      return sendJson(res, 400, { ok: false, error: 'License Key tidak valid' });
    }

    const db = getDb();
    const rows = await db.select('licenses', `license_key=eq.${encodeURIComponent(key)}&select=*`);
    if (!rows || rows.length === 0) {
      return sendJson(res, 404, { ok: false, error: 'Lisensi tidak ditemukan' });
    }
    const lic = rows[0];

    // 1. Perpanjang masa aktif (+days dari max(now, valid_until))
    if (action === 'extend') {
      const days = parseInt(body.days, 10);
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        return sendJson(res, 400, { ok: false, error: 'Durasi perpanjangan harus antara 1 sampai 3650 hari' });
      }
      const baseMs = Math.max(Date.now(), Date.parse(lic.valid_until) || Date.now());
      const newValidUntil = new Date(baseMs + days * 86_400_000).toISOString();

      const patched = await db.patch(
        'licenses',
        `license_key=eq.${encodeURIComponent(key)}`,
        { valid_until: newValidUntil, is_active: true, updated_at: new Date().toISOString() }
      );
      const updated = patched[0];
      const { status, daysLeft } = computeLicenseStatus(updated);
      return sendJson(res, 200, {
        ok: true,
        action: 'extend',
        days_added: days,
        license: { ...updated, status, days_left: daysLeft }
      });
    }

    // 2. Blokir / Aktifkan kembali lisensi
    if (action === 'toggle_active') {
      const targetState = body.is_active !== undefined ? Boolean(body.is_active) : !lic.is_active;
      const patched = await db.patch(
        'licenses',
        `license_key=eq.${encodeURIComponent(key)}`,
        { is_active: targetState, updated_at: new Date().toISOString() }
      );
      const updated = patched[0];
      const { status, daysLeft } = computeLicenseStatus(updated);
      return sendJson(res, 200, {
        ok: true,
        action: 'toggle_active',
        license: { ...updated, status, days_left: daysLeft }
      });
    }

    // 3. Reset semua device atau lepas satu device tertentu
    if (action === 'reset_devices') {
      const deviceId = sanitizeText(body.device_id, 128);
      if (deviceId) {
        await db.del(
          'license_devices',
          `license_key=eq.${encodeURIComponent(key)}&device_id=eq.${encodeURIComponent(deviceId)}`
        );
      } else {
        await db.del('license_devices', `license_key=eq.${encodeURIComponent(key)}`);
      }
      return sendJson(res, 200, {
        ok: true,
        action: 'reset_devices',
        license_key: key,
        removed_device_id: deviceId || 'all'
      });
    }

    // 4. Kirim perintah Remote Stop ke perangkat pelanggan
    if (action === 'remote_stop') {
      const deviceId = sanitizeText(body.device_id, 128) || null;
      const deviceName = sanitizeText(body.device_name, 128) || null;
      await db.insert('remote_stop_commands', {
        tenant_id: key,
        device_id: deviceId,
        device_name: deviceName,
        command: 'stop',
        issued_by: `miniapp:${auth.admin?.id || 'admin'}`
      });
      return sendJson(res, 200, {
        ok: true,
        action: 'remote_stop',
        license_key: key,
        target_device_id: deviceId || 'all'
      });
    }

    return sendJson(res, 400, { ok: false, error: 'Aksi tidak dikenal' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      error: err.message || 'Gagal menjalankan aksi lisensi'
    });
  }
}
