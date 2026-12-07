import { guardRequest, sendJson } from './_lib/auth.js';
import { getDb } from './_lib/supabase.js';

export function computeLicenseStatus(lic, nowMs = Date.now()) {
  const validMs = Date.parse(lic.valid_until) || 0;
  const daysLeft = Math.ceil((validMs - nowMs) / 86_400_000);
  if (!lic.is_active) {
    return { status: 'banned', daysLeft };
  }
  if (daysLeft <= 0) {
    return { status: 'expired', daysLeft };
  }
  if (daysLeft <= 3) {
    return { status: 'expiring', daysLeft };
  }
  return { status: 'active', daysLeft };
}

export default async function handler(req, res) {
  const auth = guardRequest(req, res, { allowedMethods: ['GET'], rateBucket: 'overview', maxPerMin: 90 });
  if (!auth) return;

  try {
    const db = getDb();
    const [licensesRaw, devicesRaw, sessionsRaw, agreementsRaw] = await Promise.all([
      db.select('licenses', 'select=*&order=created_at.desc'),
      db.select('license_devices', 'select=license_key,device_id,device_name,user_agent,activated_at,last_seen_at'),
      db.select('device_sessions', 'select=tenant_id,device_id,device_name,selected_accounts,selected_nik_files,last_active'),
      db.select('agreements', 'select=document_id,signed_at&order=signed_at.desc').catch(() => [])
    ]);

    const devicesByKey = new Map();
    for (const d of (devicesRaw || [])) {
      if (!devicesByKey.has(d.license_key)) devicesByKey.set(d.license_key, []);
      devicesByKey.get(d.license_key).push(d);
    }

    const sessionsByKey = new Map();
    for (const s of (sessionsRaw || [])) {
      if (!sessionsByKey.has(s.tenant_id)) sessionsByKey.set(s.tenant_id, []);
      sessionsByKey.get(s.tenant_id).push(s);
    }

    const nowMs = Date.now();
    const priceIdr = Math.max(0, Number(process.env.SUBSCRIPTION_PRICE_IDR || 79_000));

    let activeCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let bannedCount = 0;
    let totalDevicesUsed = 0;
    let totalDevicesQuota = 0;

    // Distribution buckets for the primary chart
    const buckets = {
      healthy: 0,    // > 14 hari
      mid: 0,        // 4 - 14 hari
      expiring: 0,   // 1 - 3 hari
      expired: 0,    // <= 0 hari
      banned: 0
    };

    const licenses = (licensesRaw || []).map((lic) => {
      const { status, daysLeft } = computeLicenseStatus(lic, nowMs);
      const devices = devicesByKey.get(lic.license_key) || [];
      const sessions = sessionsByKey.get(lic.license_key) || [];

      totalDevicesUsed += devices.length;
      if (lic.is_active && daysLeft > 0) {
        totalDevicesQuota += Number(lic.max_devices || 1);
      }

      if (status === 'banned') {
        bannedCount += 1;
        buckets.banned += 1;
      } else if (status === 'expired') {
        expiredCount += 1;
        buckets.expired += 1;
      } else if (status === 'expiring') {
        activeCount += 1;
        expiringCount += 1;
        buckets.expiring += 1;
      } else {
        activeCount += 1;
        if (daysLeft > 14) buckets.healthy += 1;
        else buckets.mid += 1;
      }

      return {
        ...lic,
        status,
        days_left: daysLeft,
        devices,
        device_count: devices.length,
        sessions
      };
    });

    const summary = {
      totalLicenses: licenses.length,
      activeCount,
      expiringCount,
      expiredCount,
      bannedCount,
      totalDevicesUsed,
      totalDevicesQuota,
      agreementsCount: Array.isArray(agreementsRaw) ? agreementsRaw.length : 0,
      estimatedMonthlyRevenueIdr: activeCount * priceIdr,
      subscriptionPriceIdr: priceIdr,
      buckets
    };

    return sendJson(res, 200, {
      ok: true,
      summary,
      licenses,
      generatedAt: new Date(nowMs).toISOString()
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      error: err.message || 'Gagal memuat data ringkasan'
    });
  }
}
