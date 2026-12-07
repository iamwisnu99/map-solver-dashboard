import { guardRequest, sendJson } from './_lib/auth.js';
import { getDb, sanitizeText } from './_lib/supabase.js';

export default async function handler(req, res) {
  const auth = guardRequest(req, res, {
    allowedMethods: ['GET', 'DELETE'],
    rateBucket: 'agreements',
    maxPerMin: 60
  });
  if (!auth) return;

  const method = (req.method || 'GET').toUpperCase();

  try {
    const db = getDb();

    if (method === 'GET') {
      const rows = await db.select(
        'agreements',
        'select=document_id,agreement_version,full_name,whatsapp,email,agency_name,city,ip_address,pdf_sha256,signed_at&order=signed_at.desc&limit=200'
      );
      return sendJson(res, 200, { ok: true, agreements: rows || [] });
    }

    if (method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const docId = sanitizeText(url.searchParams.get('id'), 48);
      if (!docId || !/^AGR-[A-Z0-9-]+$/i.test(docId)) {
        return sendJson(res, 400, { ok: false, error: 'Nomor dokumen persetujuan tidak valid' });
      }
      const removed = await db.del('agreements', `document_id=eq.${encodeURIComponent(docId)}`);
      if (!removed || removed.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Dokumen persetujuan tidak ditemukan' });
      }
      return sendJson(res, 200, { ok: true, deleted_id: docId });
    }
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      error: err.message || 'Gagal memproses data persetujuan'
    });
  }
}
