# MAP Solver — Admin Dashboard (Telegram Mini App)

Dashboard pribadi khusus penjual dan developer MAP Solver untuk mengelola pelanggan, lisensi bulanan, perangkat terikat, dan arsip persetujuan UU ITE langsung dari dalam Telegram (**Mini Apps**).

## Fitur Utama
- **Autentikasi Ketat Telegram Mini App:** Verifikasi kriptografi HMAC-SHA256 `Telegram.WebApp.initData` di server dan dibatasi **hanya** untuk `ADMIN_TG_CHAT_ID`.
- **CRUD Pelanggan & Lisensi Lengkap:**
  - Lihat ringkasan KPI (lisensi aktif, segera habis, perangkat terikat, estimasi omzet bulanan) dan distribusi masa aktif.
  - Buat lisensi baru (`MAP-XXXX-XXXX-XXXX`) lengkap dengan tombol salin pesan aktivasi.
  - Ubah nama pelanggan, email, tanggal berlaku, kuota perangkat, catatan, serta blokir/aktifkan lisensi.
  - Perpanjang cepat (`+7`, `+30`, `+60`, `+90` hari), lepas/reset perangkat, kirim perintah *Remote Stop*, dan hapus permanen (*cascade*).
- **Arsip Persetujuan UU ITE:** Pantau dokumen yang sudah ditandatangani dan buat lisensi 1 klik langsung dari data persetujuan.
- **Pasang Tombol Mini App 1 Klik:** Tab *Mini App Bot* langsung memanggil API `setChatMenuButton` Telegram khusus untuk chat admin.

## Deploy ke Vercel
1. Push folder `map-solver-dashboard` ke repository GitHub privat (atau deploy langsung via `vercel`).
2. Di **Vercel Project Settings -> Environment Variables**, isi variabel berikut (sama dengan project komersial Anda):
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY` *(mendukung format baru `sb_secret_...`; legacy `SUPABASE_SERVICE_ROLE_KEY` juga tetap didukung)*
   - `ADMIN_TG_BOT_TOKEN`
   - `ADMIN_TG_CHAT_ID`
   - `ADMIN_ACCESS_KEY` *(opsional, isi hanya jika ingin bisa membuka dashboard di browser PC di luar Telegram)*
   - `SUBSCRIPTION_PRICE_IDR` *(opsional, default `79000`)*
3. Setelah mendapat URL HTTPS Vercel (contoh: `https://map-solver-dashboard.vercel.app`), hubungkan ke bot Telegram Anda lewat salah satu cara berikut:
   - **Cara 1 (Paling mudah — otomatis dari Dashboard):** Set sementara `ADMIN_ACCESS_KEY`, buka URL Vercel di browser, masuk ke tab **Mini App Bot**, lalu klik **Pasang tombol di bot** (pilih *Hanya chat admin*). Setelah tombol muncul di Telegram, Anda boleh mengosongkan `ADMIN_ACCESS_KEY` agar 100% hanya bisa dibuka lewat Telegram.
   - **Cara 2 (Via `@BotFather`):** Buka `@BotFather` -> `/mybots` -> pilih bot admin Anda -> **Bot Settings** -> **Menu Button** -> **Configure menu button** -> kirim URL HTTPS Vercel -> kirim label `Dashboard`.

## Pengembangan Lokal & Pengujian
```bash
# Jalankan pengujian otomatis (auth HMAC, CRUD, isolasi admin, CSP)
npm test

# Jalankan pratinjau lokal dengan data contoh (tanpa menyentuh Supabase produksi)
$env:DEV_MOCK_MODE="true"; npm run dev
```
