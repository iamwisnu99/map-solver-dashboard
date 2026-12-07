/* ============================================================================
 * MAP Solver Admin Dashboard — Telegram Mini App Client (CSP-Strict ES Module)
 * ============================================================================ */

const tg = window.Telegram?.WebApp || null;

const state = {
  auth: null,
  activeTab: 'customers',
  filter: 'all',
  search: '',
  agreementSearch: '',
  summary: null,
  licenses: [],
  agreements: [],
  agreementsLoaded: false,
  selectedKey: null,
  drawerMode: null // 'create' | 'detail' | 'created'
};

// ============================================================================
// DOM Elements
// ============================================================================
const el = {
  authGate: document.getElementById('authGate'),
  authMessage: document.getElementById('authMessage'),
  fallbackLoginForm: document.getElementById('fallbackLoginForm'),
  adminKeyInput: document.getElementById('adminKeyInput'),
  retryAuthBtn: document.getElementById('retryAuthBtn'),
  appShell: document.getElementById('appShell'),
  sidebarAdminName: document.getElementById('sidebarAdminName'),
  sidebarAuthMode: document.getElementById('sidebarAuthMode'),
  navBadgeCustomers: document.getElementById('navBadgeCustomers'),
  navBadgeAgreements: document.getElementById('navBadgeAgreements'),
  pageTitle: document.getElementById('pageTitle'),
  pageSubtitle: document.getElementById('pageSubtitle'),
  refreshBtn: document.getElementById('refreshBtn'),
  openCreateBtn: document.getElementById('openCreateBtn'),
  tabCustomers: document.getElementById('tabCustomers'),
  tabAgreements: document.getElementById('tabAgreements'),
  tabBot: document.getElementById('tabBot'),
  statActive: document.getElementById('statActive'),
  statActiveSub: document.getElementById('statActiveSub'),
  statExpiring: document.getElementById('statExpiring'),
  statExpiringSub: document.getElementById('statExpiringSub'),
  statDevices: document.getElementById('statDevices'),
  statDevicesSub: document.getElementById('statDevicesSub'),
  statRevenue: document.getElementById('statRevenue'),
  statRevenueSub: document.getElementById('statRevenueSub'),
  lastUpdatedLabel: document.getElementById('lastUpdatedLabel'),
  runwayChart: document.getElementById('runwayChart'),
  attentionList: document.getElementById('attentionList'),
  searchInput: document.getElementById('searchInput'),
  customerTableBody: document.getElementById('customerTableBody'),
  customerMobileList: document.getElementById('customerMobileList'),
  customerEmptyState: document.getElementById('customerEmptyState'),
  agreementSearchInput: document.getElementById('agreementSearchInput'),
  agreementTableBody: document.getElementById('agreementTableBody'),
  agreementMobileList: document.getElementById('agreementMobileList'),
  agreementEmptyState: document.getElementById('agreementEmptyState'),
  menuSetupForm: document.getElementById('menuSetupForm'),
  miniAppUrlInput: document.getElementById('miniAppUrlInput'),
  menuButtonTextInput: document.getElementById('menuButtonTextInput'),
  menuScopeSelect: document.getElementById('menuScopeSelect'),
  saveMenuBtn: document.getElementById('saveMenuBtn'),
  botInfoMethod: document.getElementById('botInfoMethod'),
  botInfoAdminId: document.getElementById('botInfoAdminId'),
  botInfoToken: document.getElementById('botInfoToken'),
  botInfoPrice: document.getElementById('botInfoPrice'),
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  drawer: document.getElementById('drawer'),
  drawerTitle: document.getElementById('drawerTitle'),
  drawerSubtitle: document.getElementById('drawerSubtitle'),
  drawerBody: document.getElementById('drawerBody'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  toast: document.getElementById('toast')
};

// ============================================================================
// Utilities
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(num);
}

function formatDateWib(iso, { withTime = false } = {}) {
  if (!iso) return '-';
  try {
    const opts = {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    };
    if (withTime) {
      opts.hour = '2-digit';
      opts.minute = '2-digit';
    }
    const formatted = new Intl.DateTimeFormat('id-ID', opts).format(new Date(iso));
    return withTime ? `${formatted} WIB` : formatted;
  } catch {
    return String(iso);
  }
}

function toDateInputValue(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const wibMs = d.getTime() + 7 * 3600 * 1000;
    return new Date(wibMs).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function statusMeta(status) {
  switch (status) {
    case 'active':
      return { label: 'Aktif', dot: 'dot-active', fillColor: '#15803d' };
    case 'expiring':
      return { label: 'Segera habis', dot: 'dot-expiring', fillColor: '#b45309' };
    case 'expired':
      return { label: 'Kedaluwarsa', dot: 'dot-expired', fillColor: '#dc2626' };
    case 'banned':
      return { label: 'Diblokir', dot: 'dot-banned', fillColor: '#a3a3a3' };
    default:
      return { label: status || '-', dot: 'dot-banned', fillColor: '#a3a3a3' };
  }
}

function haptic(type = 'light') {
  try {
    if (!tg?.HapticFeedback) return;
    if (type === 'success' || type === 'error' || type === 'warning') {
      tg.HapticFeedback.notificationOccurred(type);
    } else {
      tg.HapticFeedback.impactOccurred(type);
    }
  } catch { /* ignore outside Telegram */ }
}

let toastTimer = null;
function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.classList.toggle('is-error', isError);
  el.toast.classList.remove('hidden');
  haptic(isError ? 'error' : 'success');
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 3000);
}

async function copyText(text, label = 'Disalin ke clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label);
  }
}

// ============================================================================
// Authenticated API Client
// ============================================================================
function getAuthHeaders() {
  const headers = {};
  if (tg?.initData) {
    headers['X-Telegram-Init-Data'] = tg.initData;
  }
  const savedKey = sessionStorage.getItem('map_admin_key');
  if (savedKey) {
    headers['X-Admin-Key'] = savedKey;
  }
  return headers;
}

async function apiFetch(path, { method = 'GET', body = undefined } = {}) {
  const headers = getAuthHeaders();
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Respons server tidak valid' }));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || `Permintaan gagal (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

// ============================================================================
// Bootstrap & Telegram Mini App Init
// ============================================================================
function initTelegramWebApp() {
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (typeof tg.setHeaderColor === 'function') {
      tg.setHeaderColor('#fafafa');
    }
    if (typeof tg.setBackgroundColor === 'function') {
      tg.setBackgroundColor('#fafafa');
    }
    if (tg.BackButton) {
      tg.BackButton.onClick(() => {
        if (!el.drawer.classList.contains('hidden')) {
          closeDrawer();
        }
      });
    }
  } catch { /* ignore */ }
}

async function bootstrap() {
  initTelegramWebApp();
  try {
    const authRes = await apiFetch('/api/auth-check');
    state.auth = authRes;
    el.authGate.classList.add('hidden');
    el.appShell.classList.remove('hidden');

    const fullName = [authRes.admin?.firstName, authRes.admin?.lastName].filter(Boolean).join(' ') || 'Admin';
    el.sidebarAdminName.textContent = fullName;
    el.sidebarAuthMode.textContent =
      authRes.method === 'telegram' ? 'Telegram terverifikasi'
      : authRes.method === 'dev_mock' ? 'Mode pratinjau lokal'
      : 'Akses browser terverifikasi';

    el.botInfoMethod.textContent = authRes.method;
    el.botInfoAdminId.textContent = authRes.admin?.id || '-';
    el.botInfoToken.textContent = authRes.config?.hasBotToken ? 'Tersambung' : 'Belum diatur';
    el.botInfoPrice.textContent = formatRupiah(authRes.config?.subscriptionPriceIdr || 79000);

    if (window.location.origin.startsWith('https://')) {
      el.miniAppUrlInput.value = window.location.origin;
    }

    await loadOverview();
  } catch (err) {
    el.appShell.classList.add('hidden');
    el.authGate.classList.remove('hidden');
    el.authMessage.textContent = err.message || 'Gagal memverifikasi akses admin';
    if (err.payload?.fallbackEnabled) {
      el.fallbackLoginForm.classList.remove('hidden');
    } else {
      el.fallbackLoginForm.classList.add('hidden');
    }
  }
}

// ============================================================================
// Data Loading
// ============================================================================
async function loadOverview() {
  el.refreshBtn.disabled = true;
  try {
    const data = await apiFetch('/api/overview');
    state.summary = data.summary;
    state.licenses = data.licenses || [];
    el.lastUpdatedLabel.textContent = formatDateWib(data.generatedAt, { withTime: true });
    renderSummary();
    renderRunwayChart();
    renderAttentionList();
    renderCustomers();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.refreshBtn.disabled = false;
  }
}

async function loadAgreements(force = false) {
  if (state.agreementsLoaded && !force) return;
  try {
    const data = await apiFetch('/api/agreements');
    state.agreements = data.agreements || [];
    state.agreementsLoaded = true;
    el.navBadgeAgreements.textContent = String(state.agreements.length);
    renderAgreements();
  } catch (err) {
    showToast(err.message, true);
  }
}

// ============================================================================
// Rendering — Summary, Chart & Attention List
// ============================================================================
function renderSummary() {
  const s = state.summary;
  if (!s) return;
  el.navBadgeCustomers.textContent = String(s.totalLicenses);
  el.navBadgeAgreements.textContent = String(s.agreementsCount);

  el.statActive.textContent = String(s.activeCount);
  el.statActiveSub.textContent = `dari ${s.totalLicenses} total pelanggan`;

  el.statExpiring.textContent = String(s.expiringCount);
  el.statExpiring.classList.toggle('is-warn', s.expiringCount > 0);
  el.statExpiringSub.textContent = s.expiredCount > 0
    ? `${s.expiredCount} sudah kedaluwarsa`
    : 'sisa 1 sampai 3 hari';

  el.statDevices.textContent = String(s.totalDevicesUsed);
  el.statDevicesSub.textContent = `dari ${s.totalDevicesQuota} kuota aktif`;

  el.statRevenue.textContent = formatRupiah(s.estimatedMonthlyRevenueIdr);
  el.statRevenueSub.textContent = `${formatRupiah(s.subscriptionPriceIdr)} per lisensi aktif`;
}

function renderRunwayChart() {
  const b = state.summary?.buckets || { healthy: 0, mid: 0, expiring: 0, expired: 0, banned: 0 };
  const total = Math.max(1, state.summary?.totalLicenses || 0);
  const rows = [
    { label: 'Lebih dari 14 hari', count: b.healthy, fill: '#15803d', dot: 'dot-active' },
    { label: '4 sampai 14 hari', count: b.mid, fill: '#525252', dot: 'dot-active' },
    { label: 'Segera habis (1-3h)', count: b.expiring, fill: '#b45309', dot: 'dot-expiring' },
    { label: 'Kedaluwarsa', count: b.expired, fill: '#dc2626', dot: 'dot-expired' },
    { label: 'Diblokir', count: b.banned, fill: '#a3a3a3', dot: 'dot-banned' }
  ];

  el.runwayChart.innerHTML = `<div class="runway-rows">${rows.map((r) => {
    const pct = Math.round((r.count / total) * 100);
    const barW = r.count > 0 ? Math.max(8, pct * 4) : 0;
    return `
      <div class="runway-row">
        <div class="runway-label">
          <span class="status-dot ${r.dot}"></span>
          <span>${escapeHtml(r.label)}</span>
        </div>
        <div class="runway-track">
          <svg class="bar-svg" viewBox="0 0 400 10" preserveAspectRatio="none" aria-hidden="true">
            <rect x="0" y="0" width="400" height="10" rx="5" fill="#f4f4f5"/>
            <rect x="0" y="0" width="${barW}" height="10" rx="5" fill="${r.fill}"/>
          </svg>
        </div>
        <div class="runway-count">${r.count} (${pct}%)</div>
      </div>
    `;
  }).join('')}</div>`;
}

function renderAttentionList() {
  const urgent = state.licenses
    .filter((l) => l.status === 'expiring' || l.status === 'expired')
    .sort((a, b) => a.days_left - b.days_left)
    .slice(0, 5);

  if (urgent.length === 0) {
    el.attentionList.innerHTML = `<div class="attention-empty">Semua lisensi aktif berada dalam masa aman.</div>`;
    return;
  }

  el.attentionList.innerHTML = urgent.map((lic) => {
    const meta = statusMeta(lic.status);
    const dayLabel = lic.days_left <= 0 ? `Lewat ${Math.abs(lic.days_left)} hari` : `Sisa ${lic.days_left} hari`;
    return `
      <button type="button" class="attention-item" data-open-detail="${escapeHtml(lic.license_key)}">
        <div class="min-w-0">
          <div class="attention-name">${escapeHtml(lic.customer_name)}</div>
          <div class="attention-meta">${escapeHtml(lic.license_key)}</div>
        </div>
        <div class="status-cell">
          <span class="status-dot ${meta.dot}"></span>
          <span class="mono-text text-xs">${escapeHtml(dayLabel)}</span>
        </div>
      </button>
    `;
  }).join('');
}

// ============================================================================
// Rendering — Customer Table & Mobile Rows
// ============================================================================
function getFilteredLicenses() {
  const q = state.search.trim().toLowerCase();
  return state.licenses.filter((lic) => {
    if (state.filter === 'active' && lic.status !== 'active' && lic.status !== 'expiring') return false;
    if (state.filter === 'expiring' && lic.status !== 'expiring') return false;
    if (state.filter === 'expired' && lic.status !== 'expired') return false;
    if (state.filter === 'banned' && lic.status !== 'banned') return false;
    if (!q) return true;
    return (
      (lic.customer_name || '').toLowerCase().includes(q) ||
      (lic.license_key || '').toLowerCase().includes(q) ||
      (lic.email || '').toLowerCase().includes(q) ||
      (lic.notes || '').toLowerCase().includes(q)
    );
  });
}

function renderCustomers() {
  const list = getFilteredLicenses();

  if (list.length === 0) {
    el.customerTableBody.innerHTML = '';
    el.customerMobileList.innerHTML = '';
    el.customerEmptyState.classList.remove('hidden');
    return;
  }
  el.customerEmptyState.classList.add('hidden');

  const copySvg = `<svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;

  el.customerTableBody.innerHTML = list.map((lic) => {
    const meta = statusMeta(lic.status);
    const barPct = lic.days_left <= 0 ? 0 : Math.min(200, Math.max(8, Math.round((lic.days_left / 30) * 200)));
    const dayStr = lic.days_left <= 0 ? 'Habis' : `${lic.days_left} hari`;
    const subLine = lic.email || lic.notes || 'Tanpa catatan';
    return `
      <tr>
        <td>
          <div class="cell-primary">${escapeHtml(lic.customer_name)}</div>
          <div class="cell-secondary">${escapeHtml(subLine)}</div>
        </td>
        <td>
          <span class="key-chip">
            <span>${escapeHtml(lic.license_key)}</span>
            <button type="button" class="copy-mini" data-copy-key="${escapeHtml(lic.license_key)}" title="Salin License Key" aria-label="Salin License Key">${copySvg}</button>
          </span>
        </td>
        <td>
          <span class="status-cell">
            <span class="status-dot ${meta.dot}"></span>
            <span>${escapeHtml(meta.label)}</span>
          </span>
        </td>
        <td>
          <div class="days-cell">
            <div class="days-top">
              <span>${escapeHtml(dayStr)}</span>
              <span class="days-date">${escapeHtml(formatDateWib(lic.valid_until))}</span>
            </div>
            <div class="days-bar">
              <svg class="bar-svg" viewBox="0 0 200 4" preserveAspectRatio="none" aria-hidden="true">
                <rect x="0" y="0" width="200" height="4" rx="2" fill="#f4f4f5"/>
                <rect x="0" y="0" width="${barPct}" height="4" rx="2" fill="${meta.fillColor}"/>
              </svg>
            </div>
          </div>
        </td>
        <td class="col-num">${lic.device_count}/${lic.max_devices}</td>
        <td class="col-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-open-detail="${escapeHtml(lic.license_key)}">Kelola</button>
        </td>
      </tr>
    `;
  }).join('');

  el.customerMobileList.innerHTML = list.map((lic) => {
    const meta = statusMeta(lic.status);
    const dayStr = lic.days_left <= 0 ? 'Habis' : `Sisa ${lic.days_left} hari`;
    return `
      <div class="mobile-row">
        <div class="mobile-row-top">
          <div class="min-w-0">
            <div class="cell-primary">${escapeHtml(lic.customer_name)}</div>
            <div class="cell-secondary">${escapeHtml(lic.email || lic.notes || formatDateWib(lic.valid_until))}</div>
          </div>
          <span class="status-cell">
            <span class="status-dot ${meta.dot}"></span>
            <span>${escapeHtml(meta.label)}</span>
          </span>
        </div>
        <div class="mobile-row-foot">
          <span class="key-chip">
            <span>${escapeHtml(lic.license_key)}</span>
            <button type="button" class="copy-mini" data-copy-key="${escapeHtml(lic.license_key)}" aria-label="Salin key">${copySvg}</button>
          </span>
          <div class="mobile-row-actions">
            <span class="mono-meta">${escapeHtml(dayStr)} · ${lic.device_count}/${lic.max_devices}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-open-detail="${escapeHtml(lic.license_key)}">Kelola</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ============================================================================
// Rendering — Agreements Tab
// ============================================================================
function renderAgreements() {
  const q = state.agreementSearch.trim().toLowerCase();
  const list = state.agreements.filter((ag) => {
    if (!q) return true;
    return (
      (ag.full_name || '').toLowerCase().includes(q) ||
      (ag.document_id || '').toLowerCase().includes(q) ||
      (ag.whatsapp || '').toLowerCase().includes(q) ||
      (ag.email || '').toLowerCase().includes(q) ||
      (ag.agency_name || '').toLowerCase().includes(q)
    );
  });

  if (list.length === 0) {
    el.agreementTableBody.innerHTML = '';
    el.agreementMobileList.innerHTML = '';
    el.agreementEmptyState.classList.remove('hidden');
    return;
  }
  el.agreementEmptyState.classList.add('hidden');

  el.agreementTableBody.innerHTML = list.map((ag) => `
    <tr>
      <td>
        <div class="cell-primary">${escapeHtml(ag.full_name)}</div>
        <div class="cell-secondary">${escapeHtml([ag.agency_name, ag.city].filter(Boolean).join(' · ') || 'Pribadi')}</div>
      </td>
      <td>
        <span class="mono-text text-sm">${escapeHtml(ag.document_id)}</span>
        <div class="cell-secondary mono-text">IP ${escapeHtml(ag.ip_address || '-')}</div>
      </td>
      <td>
        <div class="mono-text text-sm">${escapeHtml(ag.whatsapp || '-')}</div>
        <div class="cell-secondary">${escapeHtml(ag.email || '-')}</div>
      </td>
      <td class="mono-meta">${escapeHtml(formatDateWib(ag.signed_at, { withTime: true }))}</td>
      <td class="col-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-license-from-agreement="${escapeHtml(ag.document_id)}">Buat lisensi</button>
        <button type="button" class="btn btn-ghost btn-sm" data-delete-agreement="${escapeHtml(ag.document_id)}">Hapus</button>
      </td>
    </tr>
  `).join('');

  el.agreementMobileList.innerHTML = list.map((ag) => `
    <div class="mobile-row">
      <div class="mobile-row-top">
        <div>
          <div class="cell-primary">${escapeHtml(ag.full_name)}</div>
          <div class="cell-secondary">${escapeHtml([ag.agency_name, ag.city].filter(Boolean).join(' · ') || ag.email)}</div>
        </div>
        <span class="mono-meta">${escapeHtml(formatDateWib(ag.signed_at))}</span>
      </div>
      <div class="mobile-row-foot">
        <span class="mono-meta">${escapeHtml(ag.document_id)} · ${escapeHtml(ag.whatsapp || '-')}</span>
        <div class="flex-row">
          <button type="button" class="btn btn-secondary btn-sm" data-license-from-agreement="${escapeHtml(ag.document_id)}">Buat lisensi</button>
          <button type="button" class="btn btn-ghost btn-sm" data-delete-agreement="${escapeHtml(ag.document_id)}">Hapus</button>
        </div>
      </div>
    </div>
  `).join('');
}

// ============================================================================
// Drawer System (Create, Success, Detail/Edit/Delete)
// ============================================================================
function openDrawer(title, subtitle, html) {
  el.drawerTitle.textContent = title;
  el.drawerSubtitle.textContent = subtitle || '';
  el.drawerBody.innerHTML = html;
  el.drawerBackdrop.classList.remove('hidden');
  el.drawer.classList.remove('hidden');
  if (tg?.BackButton) {
    try { tg.BackButton.show(); } catch { /* ignore */ }
  }
}

function closeDrawer() {
  el.drawerBackdrop.classList.add('hidden');
  el.drawer.classList.add('hidden');
  state.selectedKey = null;
  state.drawerMode = null;
  if (tg?.BackButton) {
    try { tg.BackButton.hide(); } catch { /* ignore */ }
  }
}

function openCreateDrawer(prefill = {}) {
  state.drawerMode = 'create';
  const html = `
    <form id="createLicenseForm" class="stack-form">
      <div class="field">
        <label class="field-label" for="createName">Nama pelanggan atau pangkalan</label>
        <input id="createName" type="text" class="input" placeholder="Contoh: Pangkalan Sumber Makmur" value="${escapeHtml(prefill.customer_name || '')}" required minlength="2" maxlength="160">
      </div>

      <div class="field">
        <label class="field-label" for="createEmail">Email pelanggan (opsional)</label>
        <input id="createEmail" type="email" class="input" placeholder="pelanggan@email.com" value="${escapeHtml(prefill.email || '')}" maxlength="180">
      </div>

      <div class="field">
        <label class="field-label" for="createDays">Durasi masa aktif (hari)</label>
        <div class="chip-group" data-duration-presets>
          <button type="button" class="chip-btn" data-set-days="7">7 hari</button>
          <button type="button" class="chip-btn is-selected" data-set-days="30">30 hari</button>
          <button type="button" class="chip-btn" data-set-days="60">60 hari</button>
          <button type="button" class="chip-btn" data-set-days="90">90 hari</button>
        </div>
        <input id="createDays" type="number" class="input mono-input" value="30" min="1" max="3650" required>
      </div>

      <div class="field">
        <label class="field-label" for="createMaxDevices">Kuota perangkat</label>
        <input id="createMaxDevices" type="number" class="input mono-input" value="1" min="1" max="20" required>
        <span class="field-hint">Standar paket Rp 79.000/bulan adalah 1 perangkat.</span>
      </div>

      <div class="field">
        <label class="field-label" for="createNotes">Catatan internal (opsional)</label>
        <textarea id="createNotes" class="input" placeholder="Nomor WhatsApp, kota, atau keterangan pembayaran">${escapeHtml(prefill.notes || '')}</textarea>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" data-close-drawer>Batal</button>
        <button type="submit" id="submitCreateBtn" class="btn btn-primary">Terbitkan lisensi</button>
      </div>
    </form>
  `;
  openDrawer('Tambah pelanggan baru', 'Kode License Key akan dibuat otomatis oleh server', html);
  bindCreateDrawerEvents();
}

function bindCreateDrawerEvents() {
  const form = document.getElementById('createLicenseForm');
  const daysInput = document.getElementById('createDays');
  const presetGroup = form.querySelector('[data-duration-presets]');

  presetGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-set-days]');
    if (!btn) return;
    daysInput.value = btn.dataset.setDays;
    presetGroup.querySelectorAll('.chip-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
    haptic('light');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('submitCreateBtn');
    submitBtn.disabled = true;
    try {
      const res = await apiFetch('/api/licenses', {
        method: 'POST',
        body: {
          customer_name: document.getElementById('createName').value.trim(),
          email: document.getElementById('createEmail').value.trim(),
          days: parseInt(daysInput.value, 10) || 30,
          max_devices: parseInt(document.getElementById('createMaxDevices').value, 10) || 1,
          notes: document.getElementById('createNotes').value.trim()
        }
      });
      await loadOverview();
      openCreatedSuccessDrawer(res.license);
      showToast('Lisensi berhasil diterbitkan');
    } catch (err) {
      showToast(err.message, true);
      submitBtn.disabled = false;
    }
  });
}

function openCreatedSuccessDrawer(lic) {
  state.drawerMode = 'created';
  const shareText = [
    `Lisensi MAP Solver Aktif`,
    `Pelanggan: ${lic.customer_name}`,
    `License Key: ${lic.license_key}`,
    `Kuota: ${lic.max_devices} perangkat`,
    `Berlaku s/d: ${formatDateWib(lic.valid_until, { withTime: true })}`
  ].join('\n');

  const html = `
    <div class="success-box">
      <h3 class="success-title">Lisensi siap dikirim ke pelanggan</h3>
      <div class="key-banner">
        <span class="key-banner-code">${escapeHtml(lic.license_key)}</span>
        <button type="button" class="btn btn-primary btn-sm" data-copy-key="${escapeHtml(lic.license_key)}">Salin key</button>
      </div>
      <dl class="meta-list">
        <div class="meta-row"><dt>Pelanggan</dt><dd>${escapeHtml(lic.customer_name)}</dd></div>
        <div class="meta-row"><dt>Kuota perangkat</dt><dd class="mono-text">${lic.max_devices} perangkat</dd></div>
        <div class="meta-row"><dt>Berlaku sampai</dt><dd class="mono-text">${escapeHtml(formatDateWib(lic.valid_until, { withTime: true }))}</dd></div>
      </dl>
    </div>

    <div class="stack-form">
      <button type="button" id="copyShareMsgBtn" class="btn btn-secondary btn-full">Salin pesan aktivasi lengkap</button>
      <button type="button" class="btn btn-ghost btn-full" data-open-detail="${escapeHtml(lic.license_key)}">Buka detail pelanggan</button>
      <button type="button" class="btn btn-primary btn-full" data-close-drawer>Selesai</button>
    </div>
  `;
  openDrawer('Lisensi diterbitkan', lic.customer_name, html);
  document.getElementById('copyShareMsgBtn').addEventListener('click', () => {
    copyText(shareText, 'Pesan aktivasi disalin');
  });
}

async function openDetailDrawer(licenseKey) {
  state.selectedKey = licenseKey;
  state.drawerMode = 'detail';
  const localLic = state.licenses.find((l) => l.license_key === licenseKey);
  if (localLic) {
    renderDetailDrawerContent(localLic);
  } else {
    openDrawer('Memuat detail', licenseKey, '<p class="card-sub">Mengambil data terbaru...</p>');
  }

  try {
    const res = await apiFetch(`/api/licenses?key=${encodeURIComponent(licenseKey)}`);
    if (state.selectedKey === licenseKey) {
      renderDetailDrawerContent(res.license);
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderDetailDrawerContent(lic) {
  const meta = statusMeta(lic.status);
  const devices = lic.devices || [];

  const devicesHtml = devices.length === 0
    ? `<p class="card-sub">Belum ada perangkat yang mengaktifkan lisensi ini.</p>`
    : devices.map((d) => `
        <div class="device-row">
          <div class="min-w-0">
            <div class="device-name">${escapeHtml(d.device_name || 'Perangkat tanpa nama')}</div>
            <div class="device-id">${escapeHtml(d.device_id)}</div>
            <div class="cell-secondary">Aktif terakhir: ${escapeHtml(formatDateWib(d.last_seen_at, { withTime: true }))}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-unlink-device="${escapeHtml(d.device_id)}">Lepas</button>
        </div>
      `).join('');

  const html = `
    <div class="drawer-section">
      <div class="key-banner">
        <div>
          <div class="key-banner-code">${escapeHtml(lic.license_key)}</div>
          <div class="status-cell mt-1">
            <span class="status-dot ${meta.dot}"></span>
            <span>${escapeHtml(meta.label)} · ${lic.days_left <= 0 ? 'Habis' : `sisa ${lic.days_left} hari`}</span>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-copy-key="${escapeHtml(lic.license_key)}">Salin</button>
      </div>

      <div>
        <div class="field-label mb-2">Perpanjang cepat</div>
        <div class="chip-group">
          <button type="button" class="chip-btn" data-extend-days="7">+7 hari</button>
          <button type="button" class="chip-btn" data-extend-days="30">+30 hari</button>
          <button type="button" class="chip-btn" data-extend-days="60">+60 hari</button>
          <button type="button" class="chip-btn" data-extend-days="90">+90 hari</button>
        </div>
      </div>
    </div>

    <div class="drawer-section">
      <h3 class="drawer-section-title">Ubah data pelanggan</h3>
      <form id="editLicenseForm" class="stack-form">
        <div class="field">
          <label class="field-label" for="editName">Nama pelanggan</label>
          <input id="editName" type="text" class="input" value="${escapeHtml(lic.customer_name)}" required minlength="2" maxlength="160">
        </div>

        <div class="field">
          <label class="field-label" for="editEmail">Email</label>
          <input id="editEmail" type="email" class="input" value="${escapeHtml(lic.email || '')}" maxlength="180" placeholder="pelanggan@email.com">
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label" for="editValidDate">Berlaku sampai (WIB)</label>
            <input id="editValidDate" type="date" class="input mono-input" value="${escapeHtml(toDateInputValue(lic.valid_until))}" required>
          </div>
          <div class="field">
            <label class="field-label" for="editMaxDevices">Kuota perangkat</label>
            <input id="editMaxDevices" type="number" class="input mono-input" value="${lic.max_devices}" min="1" max="20" required>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="editNotes">Catatan</label>
          <textarea id="editNotes" class="input">${escapeHtml(lic.notes || '')}</textarea>
        </div>

        <div class="switch-row">
          <div>
            <div class="device-name">Status akses lisensi</div>
            <div class="cell-secondary">${lic.is_active ? 'Lisensi diizinkan terhubung ke server' : 'Lisensi diblokir dan otomatis berhenti'}</div>
          </div>
          <button type="button" id="toggleBanBtn" class="btn ${lic.is_active ? 'btn-danger-outline' : 'btn-primary'} btn-sm">
            ${lic.is_active ? 'Blokir' : 'Aktifkan'}
          </button>
        </div>

        <div class="form-actions">
          <button type="submit" id="saveEditBtn" class="btn btn-primary btn-full">Simpan perubahan</button>
        </div>
      </form>
    </div>

    <div class="drawer-section">
      <div class="flex-between">
        <h3 class="drawer-section-title">Perangkat terikat (${devices.length}/${lic.max_devices})</h3>
        <div class="flex-row">
          <button type="button" id="remoteStopBtn" class="btn btn-secondary btn-sm">Hentikan bot</button>
          ${devices.length > 0 ? '<button type="button" id="resetAllDevicesBtn" class="btn btn-secondary btn-sm">Reset semua</button>' : ''}
        </div>
      </div>
      ${devicesHtml}
    </div>

    <div class="drawer-section">
      <h3 class="drawer-section-title">Hapus permanen</h3>
      <div class="danger-box">
        <p class="danger-text">Menghapus lisensi akan memutus akses pelanggan seketika serta menghapus seluruh data perangkat, sesi, dan riwayat terkait dari database.</p>
        <div id="deleteStep1">
          <button type="button" id="armDeleteBtn" class="btn btn-danger-outline btn-sm">Hapus pelanggan ini</button>
        </div>
        <div id="deleteStep2" class="hidden flex-wrap-gap">
          <button type="button" id="confirmDeleteBtn" class="btn btn-danger btn-sm">Ya, hapus permanen</button>
          <button type="button" id="cancelDeleteBtn" class="btn btn-secondary btn-sm">Batal</button>
        </div>
      </div>
    </div>
  `;

  openDrawer(lic.customer_name, `Dibuat ${formatDateWib(lic.created_at)}`, html);
  bindDetailDrawerEvents(lic);
}

function bindDetailDrawerEvents(lic) {
  const key = lic.license_key;

  // Quick extend buttons
  el.drawerBody.querySelectorAll('[data-extend-days]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const days = parseInt(btn.dataset.extendDays, 10);
      btn.disabled = true;
      try {
        await apiFetch('/api/license-actions', {
          method: 'POST',
          body: { action: 'extend', license_key: key, days }
        });
        showToast(`Masa aktif diperpanjang +${days} hari`);
        await loadOverview();
        await openDetailDrawer(key);
      } catch (err) {
        showToast(err.message, true);
        btn.disabled = false;
      }
    });
  });

  // Save edit form
  const editForm = document.getElementById('editLicenseForm');
  editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('saveEditBtn');
    saveBtn.disabled = true;
    try {
      const dateStr = document.getElementById('editValidDate').value;
      const validIso = dateStr ? `${dateStr}T23:59:59+07:00` : lic.valid_until;
      await apiFetch('/api/licenses', {
        method: 'PATCH',
        body: {
          license_key: key,
          customer_name: document.getElementById('editName').value.trim(),
          email: document.getElementById('editEmail').value.trim(),
          max_devices: parseInt(document.getElementById('editMaxDevices').value, 10) || 1,
          valid_until: validIso,
          notes: document.getElementById('editNotes').value.trim()
        }
      });
      showToast('Perubahan disimpan');
      await loadOverview();
      await openDetailDrawer(key);
    } catch (err) {
      showToast(err.message, true);
      saveBtn.disabled = false;
    }
  });

  // Toggle ban/unban
  document.getElementById('toggleBanBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await apiFetch('/api/license-actions', {
        method: 'POST',
        body: { action: 'toggle_active', license_key: key, is_active: !lic.is_active }
      });
      showToast(lic.is_active ? 'Lisensi diblokir' : 'Lisensi diaktifkan kembali');
      await loadOverview();
      await openDetailDrawer(key);
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
    }
  });

  // Remote stop
  document.getElementById('remoteStopBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await apiFetch('/api/license-actions', {
        method: 'POST',
        body: { action: 'remote_stop', license_key: key }
      });
      showToast('Perintah hentikan bot terkirim');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  // Reset all devices
  const resetAllBtn = document.getElementById('resetAllDevicesBtn');
  if (resetAllBtn) {
    resetAllBtn.addEventListener('click', async () => {
      resetAllBtn.disabled = true;
      try {
        await apiFetch('/api/license-actions', {
          method: 'POST',
          body: { action: 'reset_devices', license_key: key }
        });
        showToast('Seluruh perangkat berhasil direset');
        await loadOverview();
        await openDetailDrawer(key);
      } catch (err) {
        showToast(err.message, true);
        resetAllBtn.disabled = false;
      }
    });
  }

  // Unlink individual device
  el.drawerBody.querySelectorAll('[data-unlink-device]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const deviceId = btn.dataset.unlinkDevice;
      btn.disabled = true;
      try {
        await apiFetch('/api/license-actions', {
          method: 'POST',
          body: { action: 'reset_devices', license_key: key, device_id: deviceId }
        });
        showToast('Perangkat dilepas');
        await loadOverview();
        await openDetailDrawer(key);
      } catch (err) {
        showToast(err.message, true);
        btn.disabled = false;
      }
    });
  });

  // Two-step delete confirmation
  const step1 = document.getElementById('deleteStep1');
  const step2 = document.getElementById('deleteStep2');
  document.getElementById('armDeleteBtn').addEventListener('click', () => {
    step1.classList.add('hidden');
    step2.classList.remove('hidden');
    haptic('warning');
  });
  document.getElementById('cancelDeleteBtn').addEventListener('click', () => {
    step2.classList.add('hidden');
    step1.classList.remove('hidden');
  });
  document.getElementById('confirmDeleteBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await apiFetch(`/api/licenses?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
      closeDrawer();
      showToast(`Lisensi ${lic.customer_name} dihapus permanen`);
      await loadOverview();
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
    }
  });
}

// ============================================================================
// Navigation & Event Listeners
// ============================================================================
const TAB_META = {
  customers: {
    title: 'Pelanggan',
    subtitle: 'Ringkasan lisensi aktif dan perangkat terikat'
  },
  agreements: {
    title: 'Persetujuan',
    subtitle: 'Arsip dokumen persetujuan elektronik UU ITE'
  },
  bot: {
    title: 'Mini App Bot',
    subtitle: 'Hubungkan dashboard ke tombol menu bot Telegram admin'
  }
};

function switchTab(tab) {
  state.activeTab = tab;
  el.pageTitle.textContent = TAB_META[tab].title;
  el.pageSubtitle.textContent = TAB_META[tab].subtitle;

  el.tabCustomers.classList.toggle('hidden', tab !== 'customers');
  el.tabAgreements.classList.toggle('hidden', tab !== 'agreements');
  el.tabBot.classList.toggle('hidden', tab !== 'bot');

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });

  if (tab === 'agreements') {
    loadAgreements();
  }
  haptic('light');
}

document.addEventListener('click', async (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    switchTab(tabBtn.dataset.tab);
    return;
  }

  const filterBtn = e.target.closest('[data-filter]');
  if (filterBtn) {
    state.filter = filterBtn.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('is-active', b === filterBtn));
    renderCustomers();
    haptic('light');
    return;
  }

  const copyBtn = e.target.closest('[data-copy-key]');
  if (copyBtn) {
    copyText(copyBtn.dataset.copyKey, 'License Key disalin');
    return;
  }

  const detailBtn = e.target.closest('[data-open-detail]');
  if (detailBtn) {
    openDetailDrawer(detailBtn.dataset.openDetail);
    return;
  }

  const closeBtn = e.target.closest('[data-close-drawer]');
  if (closeBtn) {
    closeDrawer();
    return;
  }

  const fromAgBtn = e.target.closest('[data-license-from-agreement]');
  if (fromAgBtn) {
    const ag = state.agreements.find((a) => a.document_id === fromAgBtn.dataset.licenseFromAgreement);
    if (ag) {
      openCreateDrawer({
        customer_name: ag.agency_name || ag.full_name,
        email: ag.email || '',
        notes: `Penandatangan: ${ag.full_name} · WA: ${ag.whatsapp || '-'} · Dok: ${ag.document_id}`
      });
    }
    return;
  }

  const delAgBtn = e.target.closest('[data-delete-agreement]');
  if (delAgBtn) {
    const docId = delAgBtn.dataset.deleteAgreement;
    if (!window.confirm(`Hapus arsip persetujuan ${docId} secara permanen?`)) return;
    delAgBtn.disabled = true;
    try {
      await apiFetch(`/api/agreements?id=${encodeURIComponent(docId)}`, { method: 'DELETE' });
      showToast(`Arsip ${docId} dihapus`);
      await loadAgreements(true);
      await loadOverview();
    } catch (err) {
      showToast(err.message, true);
      delAgBtn.disabled = false;
    }
  }
});

el.searchInput.addEventListener('input', (e) => {
  state.search = e.target.value;
  renderCustomers();
});

el.agreementSearchInput.addEventListener('input', (e) => {
  state.agreementSearch = e.target.value;
  renderAgreements();
});

el.openCreateBtn.addEventListener('click', () => openCreateDrawer());
el.closeDrawerBtn.addEventListener('click', closeDrawer);
el.drawerBackdrop.addEventListener('click', closeDrawer);

el.refreshBtn.addEventListener('click', async () => {
  haptic('light');
  await loadOverview();
  if (state.activeTab === 'agreements') {
    await loadAgreements(true);
  }
  showToast('Data diperbarui');
});

el.retryAuthBtn.addEventListener('click', bootstrap);

el.fallbackLoginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = el.adminKeyInput.value.trim();
  if (!key) return;
  sessionStorage.setItem('map_admin_key', key);
  await bootstrap();
});

el.menuSetupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.saveMenuBtn.disabled = true;
  try {
    const res = await apiFetch('/api/setup-menu', {
      method: 'POST',
      body: {
        url: el.miniAppUrlInput.value.trim(),
        button_text: el.menuButtonTextInput.value.trim(),
        scope: el.menuScopeSelect.value
      }
    });
    showToast(`Tombol "${res.button_text}" terpasang di bot Telegram`);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    el.saveMenuBtn.disabled = false;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el.drawer.classList.contains('hidden')) {
    closeDrawer();
  }
});

bootstrap();
