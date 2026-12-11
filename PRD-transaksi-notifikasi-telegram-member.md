# PRD — Alur Transaksi, Invoice Animasi & Suara, Hapus Pakasir, Mode Siang/Malam, Dashboard Member, Bot & Mini App Telegram, Notifikasi Channel

**Branch:** `feat/transaksi-telegram-premium`
**Untuk:** Agent Antigravity — kerjakan repo `wayahetopup1` sesuai dokumen ini, per fase (lihat bagian 12).
**Stack:** React 19 + Vite + Tailwind v4 + `motion` v12 (frontend), Express + TypeScript (backend `backend/src`), MongoDB (data utama), Telegram Bot API.
**Urutan dengan PRD lain:** kerjakan `PRD-fix-digiflazz-order.md` dulu, lalu PRD ini. Token warna & komponen UI mengikuti `PRD-ui-ux-premium-topup.md` ("Midnight Gold").

---

## 0. Ringkasan Pekerjaan

| # | Pekerjaan | Hasil |
|---|---|---|
| A | Rapikan alur transaksi QRIS untuk semua jenis produk | Satu alur jelas: Order → Bayar → Proses → Sukses/Gagal, dengan event terpusat |
| B | Animasi & efek suara invoice/pembayaran | Halaman bayar & invoice terasa premium, ada suara saat lunas/sukses |
| C | Hapus Pakasir permanen | Tidak ada lagi kode, setting, rute, atau test Pakasir |
| D | Perbaiki mode siang/malam | Teks terbaca jelas di mode siang, warna konsisten |
| E | Dashboard member premium | Halaman akun dengan statistik, riwayat, favorit, akun Telegram terhubung |
| F | Bot Telegram premium | Wajib gabung channel, menu lengkap, animasi pesan, sesi tersimpan |
| G | Mini App Telegram premium | SDK aktif, tema ikut Telegram, tombol bawah native, haptic |
| H | Notifikasi channel dengan gambar invoice premium | Semua notifikasi pembayaran & sukses dikirim sebagai gambar invoice |

---

## 1. Temuan Analisa (bug yang harus ikut diperbaiki)

| # | Temuan | Lokasi | Dampak |
|---|---|---|---|
| 1 | `notifyOrderPaid()` dipanggil dengan **objek order parsial** (`{ id, fulfillmentStatus, ... }`) dari `persistOrderState`. `metadata.telegramChatId`, `invoiceNumber`, `targetDestination` tidak ada | `backend/src/services/fulfillment.ts` (persistOrderState), `telegramBot.ts` (notifyOrderPaid) | Pembeli via bot **tidak pernah** dapat notifikasi; pesan admin berisi `undefined` |
| 2 | Tidak ada notifikasi saat QRIS **lunas**; notifikasi hanya saat SUCCESS, dan teksnya tetap "PESANAN DIPROSES" | `qiospay.ts` (reconcile), `telegramBot.ts` | Pembeli tidak tahu pembayaran sudah diterima |
| 3 | Script Telegram WebApp SDK **tidak dimuat** di `index.html`, jadi `window.Telegram.WebApp` selalu kosong | `index.html`, `src/pages/TelegramStorePage.tsx` | Mini App tidak tahu user Telegram, haptic & tema Telegram tidak jalan |
| 4 | QR di bot dibuat lewat `api.qrserver.com` (pihak ketiga) | `telegramBot.ts` (handleTargetInput) | String QRIS pembayaran bocor ke layanan luar, dan QR gagal tampil bila layanan itu down |
| 5 | Sesi belanja bot disimpan di `Map` memori | `telegramBot.ts` (`sessions`, `qrPhotoMsgByOrder`) | Restart server = sesi & ID pesan QR hilang |
| 6 | Webhook Telegram tidak memverifikasi `X-Telegram-Bot-Api-Secret-Token` | `backend/src/index.ts` (`/api/telegram/webhook`) | Siapa pun bisa mengirim update palsu ke bot |
| 7 | Produk premium dari Xaviera (`providerProductId`, mis. `prem-xav-p_viu`) masuk `fulfillPremium()` yang mengambil **stok manual** | `fulfillment.ts` | Order premium Xaviera selalu jatuh ke MANUAL_REVIEW "stok kosong" |
| 8 | Mode gelap hanya menambah class `.dark`, tetapi hampir semua halaman tidak punya varian `dark:` (AkunPage: 0, HomePage: 3), warna hard-coded, dan `index.css` memaksa `input { color:#000 !important }` | `src/index.css`, `ThemeContext.tsx`, halaman publik | Tulisan pudar/tidak terbaca di salah satu mode |
| 9 | Pakasir masih tersebar di 15 file walau gateway aktif hanya Qiospay | lihat bagian 4 | Kode mati, setting membingungkan |
| 10 | Game seperti Mobile Legends butuh User ID **dan** Zone ID; PLN butuh cek nama pelanggan sebelum bayar | form produk & bot | Risiko salah kirim ke akun/meteran orang lain |

---

## 2. Alur Transaksi Target (Pembeli → QRIS → Produk)

### 2.1 Status order (satu sumber kebenaran: MongoDB)

```
paymentStatus:     PENDING ──(QRIS masuk)──► PAID
                      │
                      └──(lewat batas waktu)──► EXPIRED ──(dana telat masuk)──► MANUAL_REVIEW

fulfillmentStatus: NOT_STARTED ──► PROCESSING ──► SUCCESS
                                        │
                                        ├──► FAILED (ditolak supplier, RC jelas)
                                        └──► MANUAL_REVIEW (butuh admin)
```

Aturan:
- Order dibuat → `PENDING` + `NOT_STARTED`, batas bayar **15 menit** (`expiredAt`).
- Nominal unik (+1 s.d. +999 rupiah) tetap dipakai untuk mencocokkan mutasi QRIS (sudah ada).
- Saat lunas → langsung **auto-fulfill** di proses yang sama, dengan antrean ulang tiap 30 detik untuk order `PAID + NOT_STARTED/QUEUED` (pindahkan loop `processPaidOrdersQueue` dari `worker.ts` ke `index.ts`, karena `worker.ts` tidak dijalankan di PM2).
- Order `PROCESSING` > 5 menit tanpa webhook → cek status ke Digiflazz memakai ref_id yang sama.
- Tidak boleh ada status terminal (SUCCESS/FAILED) yang turun lagi ke PROCESSING (proteksi sudah ada, pertahankan).

### 2.2 Diagram alur

```mermaid
sequenceDiagram
  participant P as Pembeli (Web / Bot / Mini App)
  participant B as Backend
  participant Q as Qiospay (QRIS)
  participant S as Supplier (Digiflazz / Stok Manual / Xaviera)
  participant N as Notifikasi (Web, Bot, Admin, Channel)

  P->>B: Pilih produk + isi tujuan
  B->>B: Validasi tujuan (operator, Zone ID, cek nama PLN)
  B->>B: Buat order PENDING + nominal unik
  B-->>P: QRIS + timer 15 menit
  B->>N: event ORDER_CREATED
  P->>Q: Scan & bayar
  Q-->>B: Callback / mutasi QRIS
  B->>B: Cocokkan nominal → PAID
  B->>N: event PAYMENT_PAID (suara "ding", gambar invoice LUNAS)
  B->>S: Kirim transaksi sesuai jenis produk
  S-->>B: Sukses + SN / kode voucher (langsung atau via webhook)
  B->>N: event FULFILLMENT_SUCCESS (animasi sukses, gambar invoice SUKSES)
```

### 2.3 Aturan per jenis produk

| Jenis | Data tujuan & validasi sebelum bayar | Dikirim ke | Hasil yang diberikan |
|---|---|---|---|
| **Pulsa** | Nomor HP 10–13 digit, awalan 08/628. Operator dideteksi dari prefix (`src/utils/operator.ts`); tolak bila operator ≠ produk | Digiflazz | SN dari operator |
| **Paket Data / Kuota** | Sama dengan pulsa | Digiflazz | SN |
| **Masa Aktif / SMS / Telepon** | Sama dengan pulsa | Digiflazz | SN |
| **Top Up Game** | User ID wajib; **Zone/Server ID** wajib untuk game yang membutuhkan (MLBB, dll). Kirim ke Digiflazz sebagai `customer_no = userId + zoneId` (gabung tanpa spasi). Jika SKU cek-nickname tersedia, tampilkan nickname untuk dikonfirmasi pembeli | Digiflazz | SN / bukti top up |
| **Token PLN** | Nomor meter/ID pelanggan 11–12 digit. Wajib **cek nama pelanggan** (endpoint inquiry PLN Digiflazz) dan tampilkan nama sebelum QRIS dibuat | Digiflazz | **Token 20 digit** ditampilkan besar dengan format `xxxx-xxxx-xxxx-xxxx-xxxx` + tombol salin |
| **E-Wallet** (DANA, OVO, GoPay, ShopeePay) | Nomor HP terdaftar e-wallet | Digiflazz | SN |
| **Voucher digital** | Nomor HP/email untuk pengiriman | Digiflazz | Kode voucher |
| **WiFi voucher (manual)** | Pilih paket/varian | Stok manual (`reserveManualWifiVoucher`) | Kode + password + SSID + URL login |
| **Akun premium (stok manual)** | Email/nomor pembeli | Stok manual (`reserveManualPremiumCredential`) | Data akun + instruksi |
| **Akun premium Xaviera** | Sesuai field yang diminta produk | **Xaviera API** (buat fungsi `fulfillXaviera` di `fulfillment.ts`, rute berdasarkan `product.providerProductId`) | Data akun / status dari Xaviera |

Validasi wajib dilakukan **di backend** (bukan hanya di frontend) di endpoint pembuatan order.

### 2.4 Event terpusat (wajib)

Buat `backend/src/services/orderEvents.ts`:

```ts
import { EventEmitter } from 'node:events';
export type OrderEventType =
  | 'ORDER_CREATED' | 'PAYMENT_PAID' | 'PAYMENT_EXPIRED'
  | 'FULFILLMENT_SUCCESS' | 'FULFILLMENT_FAILED' | 'MANUAL_REVIEW';
export const orderEvents = new EventEmitter();
// Selalu kirim order LENGKAP dari MongoDB, bukan patch parsial.
export async function emitOrderEvent(type: OrderEventType, orderId: string) { /* ambil order kanonis lalu emit */ }
```

- `qiospay.ts` → `PAYMENT_PAID` / `PAYMENT_EXPIRED`.
- `fulfillment.ts` → `FULFILLMENT_SUCCESS` / `FULFILLMENT_FAILED` / `MANUAL_REVIEW` (hapus pemanggilan `notifyOrderPaid` dari `persistOrderState`).
- Webhook Digiflazz → event yang sama saat status berubah.
- Pendengar: (1) bot Telegram ke pembeli, (2) admin, (3) channel, (4) web (Server-Sent Events di `GET /api/orders/:id/events`, fallback polling 3 detik).
- Kirim notifikasi **sekali per event per order** (simpan `notifiedEvents: string[]` di order) agar tidak dobel.

---

## 3. Fitur Tambahan Alur Beli

1. **Nomor/ID favorit**: simpan per member (MongoDB, koleksi `favorites`) dan per user Telegram.
2. **Beli lagi** satu ketukan dari riwayat (isi otomatis produk + tujuan).
3. **Batalkan order** yang masih PENDING.
4. **Struk bisa dibagikan**: unduh gambar invoice (PNG yang sama dengan bagian 9) dan tombol bagikan WhatsApp.
5. **Cek status tanpa login**: masukkan nomor invoice (sudah ada di bot, samakan di web).
6. **Pengingat bayar**: bot mengirim pengingat 5 menit sebelum QRIS kedaluwarsa.
7. **Kode promo** tetap seperti sekarang; tampilkan potongan dengan animasi harga coret.

---

## 4. Hapus Pakasir Permanen

Hapus semua kode, setting, dan test Pakasir. Qiospay tetap satu-satunya gateway.

| Lokasi | Tindakan |
|---|---|
| `app/api/payment/pakasir/` (create, webhook, status) | Hapus seluruh folder |
| `api/index.js` (~99 referensi) | Hapus rute, config default, dan field setting Pakasir |
| `src/pages/AdminDashboard.tsx` (~106 referensi) | Hapus tab/form Pakasir, `handleSavePakasirSettings`, state `pakasir*`, dan field `pakasir*` di `handleSaveSettings`; pilihan gateway hanya Qiospay |
| `src/types/index.ts`, `src/services/storage.ts` | Hapus field `pakasir*` dari `AppSettings` dan default |
| `backend/.env.example`, `.env.example` | Hapus baris/komentar Pakasir |
| `supabase_schema.sql`, `public/supabase_schema.sql` | Hapus kolom/komentar Pakasir |
| `PLAN-QIOSPAY-VA.md` | Hapus sebutan Pakasir |
| `scripts/production-safety-regression.mjs`, `tests/settings-persistence.test.ts`, `tests/admin-config-database.test.ts`, `tests/admin-operation-authorization.test.ts`, `tests/storefront-owned-ui.test.mjs` | Hapus/ubah assertion yang menyebut Pakasir; test tetap harus lulus |
| Data setting di MongoDB | Tambah migrasi sekali jalan saat startup: `$unset` semua key berawalan `pakasir` di dokumen settings; set `paymentGatewayProvider = 'QIOSPAY'` |
| `vercel.json` | Pastikan tidak ada rute Pakasir |

Selesai bila `grep -ri pakasir --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist .` tidak menemukan apa pun **kecuali** `backend/data/db.json` / `data/db.json` (data lama; jangan diedit tangan — migrasi di atas yang membersihkan).

---

## 5. Mode Siang & Malam (perbaikan keterbacaan)

### 5.1 Pendekatan
Jangan menambah `dark:` di setiap elemen. Pakai **variabel CSS** yang nilainya berganti per tema, lalu semua komponen memakai token tersebut.

```css
/* src/index.css */
:root, [data-theme="light"] {
  --bg: #FAF8F3;        /* krem lembut, bukan putih silau */
  --surface: #FFFFFF;
  --surface-2: #F3F0E8;
  --border: #E4DFD3;
  --fg: #14161F;        /* teks utama: hampir hitam */
  --fg-muted: #4B5063;  /* teks kedua: kontras ≥ 7:1 di atas --surface */
  --fg-subtle: #6B7087; /* hanya untuk caption */
  --accent: #7C3AED;    /* violet lebih gelap agar terbaca di terang */
  --gold: #A87A1F;      /* emas versi gelap untuk teks di mode terang */
}
[data-theme="dark"] {
  --bg: #07080D;
  --surface: #141724;
  --surface-2: #1E2233;
  --border: #2A2F45;
  --fg: #F4F1EA;
  --fg-muted: #B4B8C7;
  --fg-subtle: #8A8FA3;
  --accent: #A78BFA;
  --gold: #E7C66B;
}
body { background: var(--bg); color: var(--fg); }
```

Daftarkan ke Tailwind v4 lewat `@theme inline { --color-bg: var(--bg); --color-fg: var(--fg); ... }` sehingga kelas `bg-bg`, `text-fg`, `text-fg-muted`, `border-border` dipakai di semua halaman.

### 5.2 Aturan
- `ThemeContext.tsx`: set `document.documentElement.dataset.theme`, default **mengikuti sistem** (`prefers-color-scheme`), tombol toggle tetap ada (ikon matahari/bulan dengan animasi putar 180°).
- Hindari flash warna saat halaman dibuka: script kecil inline di `<head>` `index.html` yang membaca `localStorage` dan memasang `data-theme` sebelum React dimuat.
- Hapus aturan `input ... { color: #000000 !important }` di `index.css`; input memakai `bg-surface text-fg placeholder:text-fg-subtle`.
- Teks di atas gambar/banner: selalu ada overlay gradient gelap, teks tetap putih di kedua mode.
- Teks emas: di mode siang pakai `--gold` gelap (`#A87A1F`), bukan emas terang.
- Font tebal untuk teks penting (harga, total, status) minimal `font-semibold`; ukuran body minimal 14px di HP.
- Shadow di mode siang lebih lembut (`0 8px 24px -12px rgb(20 22 31 / 0.15)`), border tipis wajib agar kartu tidak "hilang" di latar terang.
- Ganti semua hex hard-coded di halaman publik (Home, Pulsa, Kuota, Wifi, Premium, Checkout, Transaksi, Akun, Bantuan, TelegramStore, komponen terkait) ke token.

### 5.3 Kriteria
- Kontras teks utama ≥ 7:1 dan teks kedua ≥ 4.5:1 di **kedua** mode (cek dengan Lighthouse / axe).
- Tidak ada teks putih di atas latar putih atau abu-abu pudar di mode siang (cek manual semua halaman publik di lebar 375px).

---

## 6. Animasi & Efek Suara Pembayaran / Invoice

### 6.1 Animasi (pakai `motion`)

| Momen | Animasi |
|---|---|
| QRIS muncul | Kartu QR naik + fade (300ms), bingkai emas dengan cahaya berputar pelan (conic-gradient, 6 detik/putaran) |
| Menunggu bayar | Ring timer melingkar mengecil; 1 menit terakhir ring berubah amber lalu merah dan berdenyut |
| Status "menunggu" | Tiga titik memantul + teks "Menunggu pembayaran…" |
| **Pembayaran diterima** | Layar flash lembut hijau 150ms → kartu QR berubah (flip 3D 400ms) menjadi kartu "LUNAS" dengan stempel jatuh (scale 1.6→1 + rotate -12°) |
| Proses ke supplier | Stepper timeline: titik aktif berdenyut, garis terisi dari atas ke bawah |
| **Transaksi sukses** | Centang SVG menggambar diri (`pathLength 0→1`, 500ms) → confetti emas 40–60 partikel (canvas sendiri, tanpa library) → nominal count-up |
| SN / token muncul | Efek ketik (typewriter) 25ms/karakter, lalu kotak berkilau sekali |
| Salin SN/token | Ikon salin berubah centang + toast "Tersalin" |
| Gagal | Kartu bergetar horizontal kecil (x: 0,-6,6,-4,4,0) + ikon X merah, teks alasan (dari RC Digiflazz) |
| Kedaluwarsa | QR blur + abu-abu, tombol "Buat QR Baru" muncul |
| Invoice dibuka | Kertas invoice "terbentang" dari atas (scaleY 0→1 dari origin top) dengan tepi bergerigi (zigzag CSS) |

Semua animasi mati/sederhana bila `prefers-reduced-motion: reduce`.

### 6.2 Efek suara (website & Mini App)

Buat `src/lib/sound.ts` memakai **Web Audio API** (nada disintesis di kode, jadi tidak ada file berhak cipta dan ukuran 0 KB):

| Suara | Kapan | Karakter |
|---|---|---|
| `tap` | Pilih produk / tombol utama | klik pendek 30ms, sangat pelan |
| `qrReady` | QRIS tampil | nada naik 2 not lembut |
| `paid` | Pembayaran diterima | "ding" kristal 2 not (mis. 880 Hz → 1320 Hz, sine + sedikit reverb) |
| `success` | Transaksi sukses | arpeggio 3 not naik + shimmer |
| `error` | Gagal | 2 not turun, pelan |
| `coin` | Count-up nominal | tik-tik kecil, maksimal 8 kali |

Aturan:
- Browser memblokir suara sebelum ada interaksi: buka `AudioContext` saat ketukan pertama pengguna (tombol beli/bayar), lalu simpan.
- Tombol **suara on/off** di header & halaman bayar; simpan pilihan di `localStorage` (bungkus try/catch). Default **on** di halaman bayar.
- Volume maksimal 0.35; jangan bunyi saat tab tidak aktif kecuali event `paid`/`success`.
- Getaran (`navigator.vibrate`) mengikuti suara di HP: paid = `[30, 40, 30]`, success = `[20, 30, 20, 30, 60]`, error = `[80]`.
- Di Mini App Telegram pakai `Telegram.WebApp.HapticFeedback.notificationOccurred('success'|'error')` sebagai pengganti `vibrate`.
- File audio opsional (`public/sounds/*.mp3`) hanya boleh dari sumber CC0/bebas lisensi atau buatan sendiri, dicatat di `public/sounds/LICENSE.md`.

> Catatan: bot Telegram **tidak bisa** memutar suara otomatis di chat. Bunyi notifikasi di chat/channel berasal dari pengaturan notifikasi HP pengguna. Bot hanya bisa memastikan pesan penting **tidak** dikirim senyap (`disable_notification: false`) dan memakai animasi/efek pesan (bagian 7.5).

---

## 7. Bot Telegram Premium

### 7.1 Wajib gabung channel sebelum memakai bot
- Setting baru (admin): `telegramRequiredChannel` (mis. `@wayahepromo` atau ID `-100...`), `telegramForceJoin` (on/off).
- **Bot harus dijadikan admin** di channel tersebut agar bisa cek keanggotaan.
- Setiap `/start`, perintah lain, callback, dan pembuatan order dari Mini App: panggil `getChatMember(channel, userId)`. Lolos jika status `creator`, `administrator`, atau `member` (juga `restricted` dengan `is_member: true`). Simpan hasil di cache 10 menit per user.
- Jika belum gabung, kirim pesan dengan gambar sambutan + tombol:
  - `📢 Gabung Channel` (url ke channel)
  - `✅ Saya Sudah Gabung` (callback `check_join` → cek ulang; jika lolos, edit pesan jadi menu utama dengan animasi "🔓 Akses dibuka!")
- Parameter `/start` (mis. referral atau `inv_<invoice>`) disimpan lalu dilanjutkan setelah lolos cek.

### 7.2 Daftar perintah (daftarkan dengan `setMyCommands` saat startup)

| Perintah | Fungsi |
|---|---|
| `/start` | Sambutan + cek channel + menu utama |
| `/menu` | Menu utama |
| `/pulsa`, `/kuota`, `/game`, `/pln`, `/ewallet`, `/premium`, `/wifi` | Langsung ke kategori |
| `/cek <invoice>` | Cek status pesanan |
| `/riwayat` | 10 transaksi terakhir user Telegram ini |
| `/favorit` | Nomor/ID favorit, beli cepat |
| `/akun` | Profil, total transaksi, level member, hubungkan akun website |
| `/promo` | Promo & kode diskon aktif |
| `/toko` | Buka Mini App |
| `/cs`, `/bantuan` | Kontak CS & FAQ |

Perintah admin (hanya chat ID admin): `/saldo` (deposit Digiflazz), `/statistik`, `/stock`, `/broadcast` (kirim ke channel), `/order <invoice>` (detail + tombol ulangi pemenuhan).

### 7.3 Menu utama (inline keyboard)

```
┌──────────────────────────────┐
│ [🛍️ Buka Toko (Mini App)]     │  ← tombol web_app, paling atas
│ [📱 Pulsa]     [📶 Kuota]     │
│ [🎮 Game]      [⚡ PLN]       │
│ [💳 E-Wallet]  [👑 Premium]   │
│ [📡 WiFi]      [🔥 Promo]     │
│ [🧾 Riwayat]   [⭐ Favorit]   │
│ [🔍 Cek Pesanan] [👤 Akun]    │
│ [💬 CS]        [📢 Channel]   │
└──────────────────────────────┘
```

- Pasang **menu button** chat ke Mini App: `setChatMenuButton({ menu_button: { type: 'web_app', text: 'Toko', web_app: { url } } })`.
- Navigasi memakai `editMessageText`/`editMessageMedia` (satu pesan yang berubah), bukan mengirim pesan baru terus.

### 7.4 Alur beli di bot
1. Pilih kategori → operator/game → daftar produk (harga, badge 🔥 promo, ❌ gangguan).
2. Minta tujuan (dengan contoh format; untuk game minta User ID lalu Zone ID; untuk PLN tampilkan nama pelanggan + tombol `✅ Benar` / `✏️ Ubah`).
3. Ringkasan + tombol `💳 Bayar QRIS` / `🎟️ Pakai Promo` / `❌ Batal`.
4. Kirim **gambar QRIS premium** (dibuat di server, lihat 9.2) dengan caption nominal + batas waktu, tombol `🔄 Cek Status` dan `❌ Batalkan`.
5. Saat lunas: hapus pesan QR, kirim gambar invoice **LUNAS**; saat sukses: kirim gambar invoice **SUKSES** dengan SN/token/kode di caption (format `<code>` agar mudah disalin) + tombol `🔁 Beli Lagi`, `⭐ Simpan Favorit`, `🛍️ Menu`.

### 7.5 Animasi & efek di chat
- `sendChatAction('typing' | 'upload_photo')` sebelum setiap balasan berat.
- **Progress bar teks** yang diedit bertahap saat memproses: `⏳ Memproses ▰▱▱▱▱ 20%` → `▰▰▰▱▱ 60%` → `✅ Selesai ▰▰▰▰▰ 100%` (edit tiap ~600ms, maksimal 5 edit).
- Stiker/GIF animasi buatan sendiri (format `.webm`/`.tgs` atau GIF milik Wayahe) untuk sambutan, lunas, sukses, gagal; simpan `file_id` setelah upload pertama.
- Efek pesan Telegram (`message_effect_id` pada `sendMessage`/`sendPhoto`, hanya chat pribadi) untuk pesan sukses, jika tersedia di versi Bot API yang dipakai; abaikan diam-diam bila ditolak.
- Pesan penting (lunas/sukses/gagal) dikirim dengan `disable_notification: false`.

### 7.6 Teknis
- Pindahkan `sessions` & `qrPhotoMsgByOrder` ke MongoDB (koleksi `telegram_sessions`, TTL 1 jam).
- QR dibuat lokal (paket `qrcode`, sudah ada di frontend; tambah ke backend) — **hapus** pemakaian `api.qrserver.com`.
- Verifikasi webhook: `setWebhook` dengan `secret_token`, lalu tolak request tanpa header `X-Telegram-Bot-Api-Secret-Token` yang cocok.
- Antrean pengiriman (maks ~25 pesan/detik global, 20 pesan/menit per channel) dengan retry bila dapat `429 retry_after`.

---

## 8. Mini App Telegram Premium (`TelegramStorePage.tsx`)

1. Tambah di `index.html` (sebelum script utama): `<script src="https://telegram.org/js/telegram-web-app.js"></script>`.
2. Saat dibuka: `tg.ready()`, `tg.expand()`, atur `tg.setHeaderColor` / `setBackgroundColor` sesuai tema; tema ikut `tg.colorScheme` (terhubung ke `data-theme` di bagian 5).
3. **Validasi `initData` di backend** (HMAC-SHA256 dengan kunci turunan bot token, sesuai dokumentasi Telegram) di endpoint baru `POST /api/telegram/webapp/auth` → kembalikan sesi member. Jangan percaya `initDataUnsafe` dari frontend.
4. Wajib gabung channel juga berlaku di Mini App (cek lewat backend; tampilkan layar "Gabung channel dulu" dengan tombol `tg.openTelegramLink(channelUrl)` dan "Cek lagi").
5. Pakai tombol native: `MainButton` untuk "Lanjut" / "Bayar Rp xx.xxx" (warna emas/violet, `showProgress()` saat memproses), `BackButton` untuk kembali antar langkah.
6. Haptic: `impactOccurred('light')` saat pilih, `notificationOccurred('success')` saat lunas/sukses, `'error'` saat gagal.
7. Tampilan: header profil (foto & nama Telegram), saldo/level, banner promo swipe, grid kategori, pencarian, produk populer, riwayat singkat, tombol CS. Semua animasi & suara dari bagian 6 ikut aktif.
8. Safe area: hormati `tg.safeAreaInset` / `contentSafeAreaInset` (jika ada) dan `env(safe-area-inset-*)`.
9. Simpan favorit lewat backend (bukan hanya `CloudStorage`) agar sama dengan bot & website.

---

## 9. Notifikasi Channel & Gambar Invoice Premium

### 9.1 Siapa dapat apa

| Event | Pembeli (chat pribadi bot) | Admin (chat admin) | Channel promo (publik) |
|---|---|---|---|
| ORDER_CREATED | Gambar QRIS + caption | Teks singkat (opsional, bisa dimatikan) | — |
| PAYMENT_PAID | Gambar invoice **LUNAS** (data lengkap) | Gambar + detail lengkap | Gambar invoice **LUNAS** versi publik (data disamarkan) |
| FULFILLMENT_SUCCESS | Gambar invoice **SUKSES** + SN/token/kode di caption | Gambar + detail + profit | Gambar invoice **SUKSES** versi publik |
| FULFILLMENT_FAILED / MANUAL_REVIEW | Pesan gagal + alasan + kontak CS | Pesan + tombol "Ulangi" | — (jangan publikasi kegagalan) |
| PAYMENT_EXPIRED | Pesan + tombol "Buat QR Baru" | — | — |

Pembeli dari website yang sudah menghubungkan akun Telegram (bagian 10) juga menerima notifikasi pribadi yang sama.

### 9.2 Gambar invoice (dibuat di server)
- Teknologi: `satori` (JSX → SVG) + `@resvg/resvg-js` (SVG → PNG). Font Plus Jakarta Sans & Sora dibundel di `backend/assets/fonts/` (lisensi OFL).
- Modul: `backend/src/services/invoiceImage.ts` → `renderInvoiceImage(order, { variant: 'paid'|'success'|'qris', audience: 'buyer'|'public' }): Promise<Buffer>`; kirim lewat `sendPhoto` dengan `multipart/form-data` (bukan URL).
- Ukuran 1080×1350 (rasio 4:5, enak di HP).
- Desain "Midnight Gold":
  - Latar gradient ink gelap + pola garis halus, logo Wayahe di kiri atas, label status besar di kanan atas (**LUNAS** hijau / **SUKSES** emas) dengan efek stempel.
  - Kartu kertas invoice dengan tepi zigzag di bawah, berisi: nomor invoice, tanggal & jam WIB, produk + ikon kategori, tujuan, metode bayar (QRIS), subtotal, diskon, **total besar**, SN/token (hanya versi pembeli).
  - Footer: "Terima kasih telah belanja di Wayahe Digital" + username bot + QR kecil ke bot/Mini App.
- Varian `qris`: QR besar di tengah dalam bingkai emas, nominal sangat besar, timer kedaluwarsa (jam), logo QRIS.
- Versi **publik (channel) wajib menyamarkan data**: nomor `0812****4761`, User ID game `12****89`, nama pembeli inisial saja, **tanpa** SN/token/kode voucher/data akun, tanpa nomor invoice lengkap (`INV/…/8384`).
- Cache gambar per order+varian; render ≤ 500ms.

### 9.3 Pengaturan admin
- Toggle: kirim ke channel saat LUNAS / saat SUKSES, kirim ke admin, kirim notifikasi ORDER_CREATED.
- `telegramNotifyChannelId` (boleh sama dengan channel wajib gabung).
- Tombol "Kirim contoh ke channel" untuk tes.

---

## 10. Dashboard Member Premium (`AkunPage.tsx`, `TransaksiPage.tsx`)

1. **Kartu member** bergaya kartu premium: gradient + garis emas, nama, ID member, level (Bronze → Silver → Gold → Platinum berdasarkan total transaksi), progres ke level berikutnya (bar animasi).
2. **Statistik**: total transaksi, total belanja bulan ini, transaksi sukses %, grafik mini 7 hari (SVG sederhana, tanpa library baru). Angka count-up.
3. **Pesanan aktif** di paling atas (yang masih menunggu bayar/proses) dengan timer & status live (SSE dari bagian 2.4).
4. **Riwayat**: filter (Semua / Sukses / Proses / Gagal), pencarian invoice/nomor, kartu per transaksi, tombol Beli Lagi, Lihat Invoice, Unduh Gambar Invoice.
5. **Favorit**: daftar nomor/ID dengan label (mis. "HP Ibu", "Akun ML"), tambah/hapus, beli cepat.
6. **Hubungkan Telegram**: tombol membuka `t.me/<bot>?start=link_<token sekali pakai>` → bot menautkan akun → notifikasi pribadi aktif.
7. **Notifikasi & preferensi**: suara on/off, mode siang/malam/otomatis, notifikasi Telegram on/off.
8. **Keamanan**: ganti password, sesi aktif, keluar dari semua perangkat.
9. **Bantuan**: tombol CS, FAQ.
10. Skeleton loading untuk semua bagian; empty state dengan ilustrasi + tombol "Mulai Belanja".

---

## 11. Keamanan & Privasi (wajib)

- Data pembeli di channel publik selalu disamarkan (bagian 9.2).
- `initData` Mini App divalidasi di backend; webhook Telegram memakai `secret_token`.
- Token penautan akun Telegram sekali pakai, kedaluwarsa 10 menit.
- Jangan log token bot, API key, atau isi QRIS lengkap.
- Kredensial yang sudah terlanjur ada di repo (`backend/data/server_config.json`, `backend/data/db.json`) harus diganti (rotate) dan repo dijadikan private (lihat `PRD-fix-digiflazz-order.md` bagian 6).

---

## 12. Fase Pengerjaan

| Fase | Isi | Bagian |
|---|---|---|
| 1 | Hapus Pakasir + migrasi setting | 4 |
| 2 | Event terpusat, perbaikan notifikasi parsial, auto-fulfill & antrean ulang, validasi per produk, Xaviera fulfillment | 1, 2, 3 |
| 3 | Mode siang/malam berbasis token | 5 |
| 4 | Animasi & suara halaman bayar/invoice | 6 |
| 5 | Gambar invoice server + notifikasi pembeli/admin/channel | 9 |
| 6 | Bot Telegram: wajib gabung channel, menu, perintah, sesi MongoDB, QR lokal, webhook secret | 7 |
| 7 | Mini App Telegram | 8 |
| 8 | Dashboard member | 10 |

Setiap fase: `npm run build` dan `cd backend && npm run build` sukses; `npx tsx --test tests/*.test.ts` tidak bertambah gagal (baseline 10 test gagal sebelum pekerjaan ini); tambahkan test untuk logika baru.

---

## 13. Kriteria Selesai

- [ ] `grep -ri pakasir` (di luar `node_modules`, `.git`, `dist`, file data) kosong; admin hanya menampilkan Qiospay.
- [ ] Order bot Telegram: pembeli menerima gambar invoice LUNAS lalu SUKSES dengan SN; admin menerima detail lengkap (tidak ada `undefined`).
- [ ] Channel menerima gambar invoice dengan data tersamarkan; tidak ada SN/token/data akun bocor.
- [ ] User yang belum gabung channel tidak bisa memakai bot maupun Mini App; setelah gabung + "Saya Sudah Gabung", menu langsung terbuka.
- [ ] Mini App mengenali user Telegram (nama & foto tampil), `initData` tervalidasi di backend, MainButton & haptic bekerja.
- [ ] Top up game dengan Zone ID dan token PLN (dengan cek nama) berhasil end-to-end; produk Xaviera dipenuhi lewat API Xaviera.
- [ ] Mode siang: semua teks halaman publik & member memenuhi kontras (≥ 4.5:1), tidak ada flash tema saat load.
- [ ] Suara `paid` & `success` berbunyi setelah interaksi pertama, bisa dimatikan, dan tidak bunyi bila dimatikan.
- [ ] Semua animasi nonaktif saat `prefers-reduced-motion: reduce`.
- [ ] Notifikasi tidak terkirim dobel untuk event yang sama.
- [ ] Webhook Telegram menolak request tanpa secret token yang benar.
