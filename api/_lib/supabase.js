import crypto from 'node:crypto';

export function generateLicenseKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `MAP-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeLicenseKey(input) {
  return String(input || '').trim().toUpperCase();
}

export function isValidLicenseKey(key) {
  return /^MAP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key);
}

export function sanitizeText(val, maxLen = 255) {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function createSupabaseClient(env = process.env) {
  const baseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  // Mendukung Secret Key baru (SUPABASE_SECRET_KEY / sb_secret_...) maupun legacy SUPABASE_SERVICE_ROLE_KEY (eyJ...)
  const serviceKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!baseUrl || !serviceKey) {
    const err = new Error('SUPABASE_URL atau SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi');
    err.statusCode = 500;
    throw err;
  }

  // Secret Key baru Supabase (sb_secret_...) bukan JWT — hanya dikirim via header `apikey`.
  // Legacy service_role key (eyJ...) berbentuk JWT — dikirim via `apikey` dan `Authorization: Bearer`.
  const isNewSecretKey = serviceKey.startsWith('sb_secret_');

  async function request(method, table, query = '', body = undefined, extraHeaders = {}) {
    const url = `${baseUrl}/rest/v1/${table}${query ? `?${query}` : ''}`;
    const headers = {
      apikey: serviceKey,
      ...extraHeaders
    };
    if (!isNewSecretKey) {
      headers.Authorization = `Bearer ${serviceKey}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      const msg = (data && (data.message || data.error || data.hint)) || `Supabase error ${response.status}`;
      const err = new Error(msg);
      err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw err;
    }

    return data;
  }

  return {
    select(table, query = '') {
      return request('GET', table, query);
    },
    insert(table, payload, prefer = 'return=representation') {
      return request('POST', table, '', payload, { Prefer: prefer });
    },
    patch(table, query, payload, prefer = 'return=representation') {
      return request('PATCH', table, query, payload, { Prefer: prefer });
    },
    del(table, query, prefer = 'return=representation') {
      return request('DELETE', table, query, undefined, { Prefer: prefer });
    }
  };
}

// ============================================================================
// LOCAL DEV MOCK STORE (ONLY used when DEV_MOCK_MODE=true & VERCEL !== '1')
// Enables local UI inspection & testing without touching production Supabase.
// ============================================================================
let mockStore = null;

function initMockStore() {
  const now = Date.now();
  const day = 86_400_000;
  mockStore = {
    licenses: [
      {
        license_key: 'MAP-7K9P-M2QX-4V8N',
        customer_name: 'Pangkalan Sumber Makmur',
        email: 'sumbermakmur@gmail.com',
        max_devices: 1,
        valid_until: new Date(now + 24 * day).toISOString(),
        is_active: true,
        notes: 'Agen Bandung Timur - WA 081220194412',
        created_at: new Date(now - 6 * day).toISOString(),
        updated_at: new Date(now - 6 * day).toISOString()
      },
      {
        license_key: 'MAP-3H5R-T8WN-9C2K',
        customer_name: 'CV Berkah Gas Abadi',
        email: 'berkahgas.abadi@gmail.com',
        max_devices: 2,
        valid_until: new Date(now + 2 * day).toISOString(),
        is_active: true,
        notes: 'Perlu diingatkan perpanjangan',
        created_at: new Date(now - 28 * day).toISOString(),
        updated_at: new Date(now - 2 * day).toISOString()
      },
      {
        license_key: 'MAP-9W4F-K6YL-2P7D',
        customer_name: 'Pangkalan Jaya Mandiri',
        email: 'jayamandiri.lpg@gmail.com',
        max_devices: 1,
        valid_until: new Date(now + 11 * day).toISOString(),
        is_active: true,
        notes: 'Bekasi Utara',
        created_at: new Date(now - 19 * day).toISOString(),
        updated_at: new Date(now - 19 * day).toISOString()
      },
      {
        license_key: 'MAP-5N8C-Q3JM-6X4B',
        customer_name: 'UD Cahaya Baru',
        email: 'cahayabaru.agen@gmail.com',
        max_devices: 1,
        valid_until: new Date(now - 3 * day).toISOString(),
        is_active: true,
        notes: 'Belum perpanjang bulan ini',
        created_at: new Date(now - 33 * day).toISOString(),
        updated_at: new Date(now - 33 * day).toISOString()
      },
      {
        license_key: 'MAP-2V6D-R9HP-8F5T',
        customer_name: 'Pangkalan Mitra Sejati',
        email: '',
        max_devices: 1,
        valid_until: new Date(now + 15 * day).toISOString(),
        is_active: false,
        notes: 'Dinonaktifkan sementara atas permintaan pelanggan',
        created_at: new Date(now - 45 * day).toISOString(),
        updated_at: new Date(now - 1 * day).toISOString()
      }
    ],
    license_devices: [
      {
        license_key: 'MAP-7K9P-M2QX-4V8N',
        device_id: '3220bf00-b1b5-4e0b-9261-3e6d14b79e5f',
        device_name: 'PC Kasir Utama',
        user_agent: 'Chrome 131 Windows',
        activated_at: new Date(now - 6 * day).toISOString(),
        last_seen_at: new Date(now - 18 * 60_000).toISOString()
      },
      {
        license_key: 'MAP-3H5R-T8WN-9C2K',
        device_id: '8a91cd12-7721-4c9a-8142-9c2a01b37d11',
        device_name: 'Laptop Admin 1',
        user_agent: 'Chrome 131 Windows',
        activated_at: new Date(now - 28 * day).toISOString(),
        last_seen_at: new Date(now - 4 * 3600_000).toISOString()
      },
      {
        license_key: 'MAP-3H5R-T8WN-9C2K',
        device_id: '4f10ea99-2145-41ef-a299-11bc8e02a405',
        device_name: 'HP Android Admin',
        user_agent: 'Kiwi Browser Android',
        activated_at: new Date(now - 12 * day).toISOString(),
        last_seen_at: new Date(now - 52 * 60_000).toISOString()
      },
      {
        license_key: 'MAP-9W4F-K6YL-2P7D',
        device_id: '7d82bc44-0912-4aa1-b310-55ae90f12c88',
        device_name: 'PC Operasional',
        user_agent: 'Chrome 131 Windows',
        activated_at: new Date(now - 18 * day).toISOString(),
        last_seen_at: new Date(now - 9 * 3600_000).toISOString()
      }
    ],
    device_sessions: [
      {
        tenant_id: 'MAP-7K9P-M2QX-4V8N',
        device_id: '3220bf00-b1b5-4e0b-9261-3e6d14b79e5f',
        device_name: 'PC Kasir Utama',
        selected_accounts: ['SUMBER MAKMUR 1', 'SUMBER MAKMUR 2'],
        selected_nik_files: ['nik_1.json', 'nik_2.json'],
        last_active: new Date(now - 18 * 60_000).toISOString()
      }
    ],
    agreements: [
      {
        document_id: 'AGR-20261207-K9M2XP',
        agreement_version: '1.0',
        full_name: 'Hendra Wijaya',
        whatsapp: '081220194412',
        email: 'sumbermakmur@gmail.com',
        agency_name: 'Pangkalan Sumber Makmur',
        city: 'Bandung',
        ip_address: '182.10.66.145',
        pdf_sha256: '6d9762dfa78839d7ea3eea6dae15cae1c616cdfc297d42a3c9f5a767a235c4f3',
        signed_at: new Date(now - 6 * day).toISOString()
      },
      {
        document_id: 'AGR-20261207-R4T8QL',
        agreement_version: '1.0',
        full_name: 'Rina Kusuma',
        whatsapp: '085611920045',
        email: 'rina.pangkalan@gmail.com',
        agency_name: 'Pangkalan Kusuma Sejahtera',
        city: 'Cimahi',
        ip_address: '103.47.132.88',
        pdf_sha256: '4891ad0f881c3fcf985daaf6a3cc5999d2b9caef25a9f93d3ce250a6981570c9',
        signed_at: new Date(now - 2 * 3600_000).toISOString()
      }
    ],
    remote_stop_commands: []
  };
}

export function getDb(env = process.env) {
  if (env.VERCEL !== '1' && env.DEV_MOCK_MODE === 'true') {
    if (!mockStore) initMockStore();
    return createMockDb(mockStore);
  }
  return createSupabaseClient(env);
}

function parseEqFilter(query) {
  const params = new URLSearchParams(query);
  const filters = [];
  for (const [k, v] of params.entries()) {
    if (v.startsWith('eq.')) {
      filters.push([k, v.slice(3)]);
    }
  }
  return filters;
}

function createMockDb(store) {
  return {
    async select(table, query = '') {
      const list = store[table] || [];
      const filters = parseEqFilter(query);
      let result = list.filter((row) => filters.every(([k, v]) => String(row[k]) === String(v)));
      if (query.includes('order=created_at.desc')) {
        result = [...result].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      } else if (query.includes('order=signed_at.desc')) {
        result = [...result].sort((a, b) => Date.parse(b.signed_at) - Date.parse(a.signed_at));
      }
      return result.map((r) => ({ ...r }));
    },
    async insert(table, payload) {
      const list = store[table] || (store[table] = []);
      const items = Array.isArray(payload) ? payload : [payload];
      const nowIso = new Date().toISOString();
      const inserted = items.map((item) => ({
        created_at: nowIso,
        updated_at: nowIso,
        ...item
      }));
      list.unshift(...inserted);
      return inserted.map((r) => ({ ...r }));
    },
    async patch(table, query, payload) {
      const list = store[table] || [];
      const filters = parseEqFilter(query);
      const updated = [];
      for (const row of list) {
        if (filters.every(([k, v]) => String(row[k]) === String(v))) {
          Object.assign(row, payload);
          updated.push({ ...row });
        }
      }
      return updated;
    },
    async del(table, query) {
      const list = store[table] || [];
      const filters = parseEqFilter(query);
      const removed = [];
      store[table] = list.filter((row) => {
        const match = filters.every(([k, v]) => String(row[k]) === String(v));
        if (match) removed.push({ ...row });
        return !match;
      });
      // Emulate ON DELETE CASCADE when deleting a license
      if (table === 'licenses' && removed.length > 0) {
        const keys = new Set(removed.map((r) => r.license_key));
        store.license_devices = (store.license_devices || []).filter((d) => !keys.has(d.license_key));
        store.device_sessions = (store.device_sessions || []).filter((s) => !keys.has(s.tenant_id));
      }
      return removed;
    }
  };
}
