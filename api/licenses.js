import { guardRequest, readJsonBody, sendJson } from './_lib/auth.js';
import {
  getDb,
  generateLicenseKey,
  normalizeLicenseKey,
  isValidLicenseKey,
  sanitizeText
} from './_lib/supabase.js';
import { computeLicenseStatus } from './overview.js';

export default async function handler(req, res) {
  const auth = guardRequest(req, res, {
    allowedMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
    rateBucket: 'licenses',
    maxPerMin: 60
  });
  if (!auth) return;

  const method = (req.method || 'GET').toUpperCase();

  try {
    const db = getDb();

    // ── GET: List all or single license by ?key=MAP-... ──
    if (method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const keyParam = normalizeLicenseKey(url.searchParams.get('key'));

      if (keyParam) {
        if (!isValidLicenseKey(keyParam)) {
          return sendJson(res, 400, { ok: false, error: 'Format License Key tidak valid' });
        }
        const [rows, devices, sessions] = await Promise.all([
          db.select('licenses', `license_key=eq.${encodeURIComponent(keyParam)}&select=*`),
          db.select('license_devices', `license_key=eq.${encodeURIComponent(keyParam)}&select=*`),
          db.select('device_sessions', `tenant_id=eq.${encodeURIComponent(keyParam)}&select=*`)
        ]);
        if (!rows || rows.length === 0) {
          return sendJson(res, 404, { ok: false, error: 'Lisensi tidak ditemukan' });
        }
        const lic = rows[0];
        const { status, daysLeft } = computeLicenseStatus(lic);
        return sendJson(res, 200, {
          ok: true,
          license: {
            ...lic,
            status,
            days_left: daysLeft,
            devices: devices || [],
            device_count: (devices || []).length,
            sessions: sessions || []
          }
        });
      }

      const [rows, devices] = await Promise.all([
        db.select('licenses', 'select=*&order=created_at.desc'),
        db.select('license_devices', 'select=license_key,device_id,device_name,last_seen_at')
      ]);
      const devMap = new Map();
      for (const d of (devices || [])) {
        if (!devMap.has(d.license_key)) devMap.set(d.license_key, []);
        devMap.get(d.license_key).push(d);
      }
      const list = (rows || []).map((lic) => {
        const { status, daysLeft } = computeLicenseStatus(lic);
        const devs = devMap.get(lic.license_key) || [];
        return { ...lic, status, days_left: daysLeft, devices: devs, device_count: devs.length };
      });
      return sendJson(res, 200, { ok: true, licenses: list });
    }

    // ── POST: Create new license ──
    if (method === 'POST') {
      const body = await readJsonBody(req);
      const customerName = sanitizeText(body.customer_name, 160);
      const email = sanitizeText(body.email, 180);
      const notes = sanitizeText(body.notes, 600);
      const days = Math.min(3650, Math.max(1, parseInt(body.days ?? 30, 10) || 30));
      const maxDevices = Math.min(20, Math.max(1, parseInt(body.max_devices ?? 1, 10) || 1));

      if (!customerName || customerName.length < 2) {
        return sendJson(res, 400, { ok: false, error: 'Nama pelanggan minimal 2 karakter' });
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { ok: false, error: 'Format email tidak valid' });
      }

      const licenseKey = generateLicenseKey();
      const validUntil = new Date(Date.now() + days * 86_400_000).toISOString();

      const inserted = await db.insert('licenses', {
        license_key: licenseKey,
        customer_name: customerName,
        email: email || null,
        max_devices: maxDevices,
        valid_until: validUntil,
        is_active: true,
        notes: notes || null
      });

      const created = Array.isArray(inserted) ? inserted[0] : inserted;
      const { status, daysLeft } = computeLicenseStatus(created);
      return sendJson(res, 201, {
        ok: true,
        license: {
          ...created,
          status,
          days_left: daysLeft,
          devices: [],
          device_count: 0,
          sessions: []
        }
      });
    }

    // ── PATCH: Update existing license fields ──
    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const key = normalizeLicenseKey(body.license_key);
      if (!isValidLicenseKey(key)) {
        return sendJson(res, 400, { ok: false, error: 'License Key tidak valid' });
      }

      const updates = { updated_at: new Date().toISOString() };

      if (body.customer_name !== undefined) {
        const name = sanitizeText(body.customer_name, 160);
        if (name.length < 2) {
          return sendJson(res, 400, { ok: false, error: 'Nama pelanggan minimal 2 karakter' });
        }
        updates.customer_name = name;
      }

      if (body.email !== undefined) {
        const email = sanitizeText(body.email, 180);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return sendJson(res, 400, { ok: false, error: 'Format email tidak valid' });
        }
        updates.email = email || null;
      }

      if (body.max_devices !== undefined) {
        const maxDev = parseInt(body.max_devices, 10);
        if (!Number.isFinite(maxDev) || maxDev < 1 || maxDev > 20) {
          return sendJson(res, 400, { ok: false, error: 'Maksimal perangkat harus antara 1 sampai 20' });
        }
        updates.max_devices = maxDev;
      }

      if (body.valid_until !== undefined) {
        const parsedMs = Date.parse(body.valid_until);
        if (!Number.isFinite(parsedMs)) {
          return sendJson(res, 400, { ok: false, error: 'Tanggal masa aktif tidak valid' });
        }
        updates.valid_until = new Date(parsedMs).toISOString();
      }

      if (body.is_active !== undefined) {
        updates.is_active = Boolean(body.is_active);
      }

      if (body.notes !== undefined) {
        const notes = sanitizeText(body.notes, 600);
        updates.notes = notes || null;
      }

      const patched = await db.patch(
        'licenses',
        `license_key=eq.${encodeURIComponent(key)}`,
        updates
      );
      if (!patched || patched.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Lisensi tidak ditemukan' });
      }

      const updated = patched[0];
      const { status, daysLeft } = computeLicenseStatus(updated);
      return sendJson(res, 200, {
        ok: true,
        license: { ...updated, status, days_left: daysLeft }
      });
    }

    // ── DELETE: Permanent delete license (cascades devices, sessions, tenant data) ──
    if (method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const key = normalizeLicenseKey(url.searchParams.get('key'));
      if (!isValidLicenseKey(key)) {
        return sendJson(res, 400, { ok: false, error: 'License Key tidak valid' });
      }

      const removed = await db.del('licenses', `license_key=eq.${encodeURIComponent(key)}`);
      if (!removed || removed.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Lisensi tidak ditemukan' });
      }

      return sendJson(res, 200, {
        ok: true,
        deleted_key: key,
        customer_name: removed[0].customer_name
      });
    }
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      error: err.message || 'Terjadi kesalahan saat memproses lisensi'
    });
  }
}
