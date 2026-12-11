# PRD — Redesign UI/UX Premium WayaheTopup

**Branch:** `feat/premium-ui`
**Untuk:** Agent Antigravity — kerjakan redesign tampilan website top up `wayahetopup1` sesuai dokumen ini.
**Stack yang sudah ada (jangan ganti):** React 19 + Vite, Tailwind CSS v4 (`@import "tailwindcss"`), `motion` v12 (Framer Motion), `lucide-react`.
**Jangan sentuh:** logika backend, alur pembayaran Qiospay, alur Digiflazz, dan `AdminDashboard.tsx` (di luar scope, kecuali warna token global).

---

## 1. Tujuan

1. Tampilan **premium, elegan, dan terpercaya** seperti platform top up besar (pola umum: hero promo, grid produk berlogo, deteksi operator otomatis, checkout cepat 3 langkah, status transaksi real-time).
2. **Mobile-first**: 80%+ pembeli pakai HP. Satu tangan, tombol di zona jempol, checkout ≤ 30 detik.
3. Animasi halus yang terasa mahal, bukan ramai: 60 fps, ramah baterai, hormati `prefers-reduced-motion`.
4. Konsisten: satu design system (token warna, font, radius, shadow) dipakai di semua halaman.

> Catatan: gunakan **pola UX** yang umum di situs top up premium sebagai inspirasi, tetapi **jangan menyalin** logo, ilustrasi, teks, atau layout persis milik merek lain. Semua aset visual harus milik Wayahe atau berlisensi bebas.

## 2. Masalah Tampilan Saat Ini

- 5 font dimuat sekaligus (Inter, Outfit, Plus Jakarta Sans, Space Grotesk, Syne) → berat dan tidak konsisten.
- Warna hard-coded acak (`bg-[#080B12]`, `bg-[#0B0F17]`, `slate-900`, dll.) dan aturan CSS `!important` untuk warna input.
- `HomePage.tsx` 2.500+ baris → sulit dirawat; komponen kartu produk/hero tidak dipakai ulang.
- Belum ada skeleton loading, empty state, dan feedback sentuh yang jelas di HP.

## 3. Design System — "Midnight Gold"

Nuansa: gelap elegan (navy-hitam), aksen **emas champagne** untuk premium, **violet** untuk aksi/interaktif, kaca buram (glassmorphism) tipis untuk kartu.

### 3.1 Token warna (taruh di `src/index.css`, Tailwind v4 `@theme`)

```css
@import "tailwindcss";

@theme {
  /* Background */
  --color-ink-950: #07080D;   /* latar utama */
  --color-ink-900: #0C0E16;   /* section */
  --color-ink-800: #141724;   /* kartu */
  --color-ink-700: #1E2233;   /* border / input */
  --color-ink-600: #2A2F45;

  /* Teks */
  --color-fg: #F4F1EA;        /* teks utama (putih hangat) */
  --color-fg-muted: #A3A7B8;
  --color-fg-subtle: #6B7087;

  /* Aksen premium */
  --color-gold-300: #F3DFA2;
  --color-gold-400: #E7C66B;
  --color-gold-500: #D4A94A;  /* aksen utama */
  --color-gold-600: #B08530;

  /* Aksi */
  --color-violet-400: #A78BFA;
  --color-violet-500: #8B5CF6; /* tombol primer */
  --color-violet-600: #7C3AED;

  /* Status */
  --color-success: #34D399;
  --color-warning: #FBBF24;
  --color-danger:  #F87171;
  --color-info:    #60A5FA;

  /* Font */
  --font-sans: "Plus Jakarta Sans", system-ui, sans-serif;
  --font-display: "Sora", "Plus Jakarta Sans", sans-serif;

  /* Radius */
  --radius-card: 1.25rem;
  --radius-sheet: 1.75rem;

  /* Shadow & glow */
  --shadow-card: 0 1px 0 0 rgb(255 255 255 / 0.04) inset, 0 12px 32px -12px rgb(0 0 0 / 0.6);
  --shadow-gold: 0 0 0 1px rgb(212 169 74 / 0.35), 0 8px 30px -8px rgb(212 169 74 / 0.35);
  --shadow-violet: 0 10px 30px -10px rgb(139 92 246 / 0.55);
}

/* Utilitas premium */
@utility glass {
  background: linear-gradient(180deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / 0.02));
  backdrop-filter: blur(16px) saturate(140%);
  border: 1px solid rgb(255 255 255 / 0.08);
}
@utility text-gold-gradient {
  background: linear-gradient(100deg, #F3DFA2 0%, #D4A94A 45%, #F3DFA2 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
@utility border-gold-gradient {
  border: 1px solid transparent;
  background: linear-gradient(var(--color-ink-800), var(--color-ink-800)) padding-box,
              linear-gradient(135deg, #F3DFA2, #D4A94A 40%, transparent 70%) border-box;
}
```

- **Mode terang (opsional fase 3):** sediakan `[data-theme="light"]` dengan `--color-ink-950: #FAF8F3`, teks `#14161F`. `ThemeContext.tsx` sudah ada, cukup hubungkan.
- Hapus aturan `input { color: #000 !important }` di `index.css`; ganti dengan kelas input standar (lihat 4.4).

### 3.2 Tipografi

- Muat **2 font saja**: `Plus Jakarta Sans` (400–800) untuk teks, `Sora` (600–700) untuk judul & angka harga. Hapus Inter, Outfit, Space Grotesk, Syne dari `index.html`.
- Skala (mobile → desktop): Display 28→44px, H1 22→32px, H2 18→24px, Body 14→15px, Caption 12px.
- Harga: `font-display tabular-nums` agar angka sejajar.

### 3.3 Spasi, grid, radius

- Grid 4px. Padding halaman: 16px (HP), 24px (tablet), max-width 1200px (desktop).
- Radius: tombol 14px, kartu 20px, bottom sheet 28px, chip 999px.
- Area sentuh minimal **44×44px**.

### 3.4 Ikon & ilustrasi

- Ikon: `lucide-react` stroke 1.75.
- Logo operator/game: tetap pakai `ProductLogo.tsx`, tampil di dalam "tile" bulat `bg-ink-700` dengan ring tipis.
- Ilustrasi hero: gradient mesh + bentuk abstrak (SVG milik sendiri), bukan karakter game berhak cipta.

## 4. Komponen Inti (buat di `src/components/ui/`)

| Komponen | Spesifikasi singkat |
|---|---|
| `Button` | Varian `primary` (violet gradient + shadow-violet), `gold` (untuk CTA bayar), `ghost`, `outline`. Tinggi 48px (HP). State loading = spinner + teks "Memproses…". Efek tekan: `scale 0.97`. |
| `Card` | `bg-ink-800 rounded-card shadow-card`, hover desktop: naik 2px + border gold tipis. |
| `ProductTile` | Logo + nama + harga coret (jika diskon) + badge (`Promo`, `Terlaris`, `Instan`). State terpilih: `border-gold-gradient` + ikon centang + glow emas. Produk nonaktif: grayscale + label "Gangguan"/"Stok habis". |
| `Input` | `bg-ink-900 border-ink-700 text-fg`, fokus: ring violet 2px. Label mengambang. Untuk nomor HP: prefix ikon operator otomatis. |
| `Chip` | Filter kategori/operator. Aktif = gold. Scroll horizontal dengan snap. |
| `BottomSheet` | Modal HP dari bawah, handle drag, bisa di-swipe tutup, `rounded-t-sheet`. Desktop → dialog tengah. |
| `Skeleton` | Shimmer gradient (lihat 6.2). Wajib di grid produk, saldo, riwayat. |
| `Toast` | Sudah ada `Toast.tsx` → restyle: glass, ikon status, slide dari atas (HP) / kanan bawah (desktop). |
| `StatusBadge` | Restyle: `Menunggu bayar` (amber), `Diproses` (biru + pulse), `Sukses` (hijau), `Gagal` (merah). |
| `PriceBar` | Bar lengket di bawah (HP) berisi total + tombol "Bayar". Muncul saat produk dipilih. |

## 5. Halaman

### 5.1 Beranda (`HomePage.tsx` → pecah jadi section)
Struktur baru (buat file per section di `src/components/home/`):
1. **Header** (`Navbar.tsx`): logo kiri, pencarian (ikon → expand), saldo/akun kanan. Transparan di atas, jadi glass saat scroll > 12px.
2. **Hero promo** (`HeroAdBanner.tsx`): carousel 16:7 (HP) / 21:7 (desktop), auto-play 5 dtk, swipe, indikator titik → bar progres emas. Parallax ringan pada gambar.
3. **Quick Top Up**: satu kartu glass: input nomor HP → operator terdeteksi otomatis (pakai `src/utils/operator.ts`) → tampil 6 nominal pulsa terpopuler. Ini fitur andalan.
4. **Kategori**: grid ikon 4 kolom (HP) / 8 (desktop): Pulsa, Paket Data, Game, PLN, E-Wallet, Voucher, Premium, WiFi.
5. **Flash Sale**: hitung mundur (jam:menit:detik), kartu produk scroll horizontal, progress bar "terjual".
6. **Game Populer**: grid kartu game bergambar dengan overlay gradient & nama.
7. **Kenapa Wayahe** (trust): Proses instan, Harga bersaing, CS 24 jam, Pembayaran aman QRIS — ikon + angka statistik animasi count-up.
8. **Transaksi terbaru (live ticker)**: "08xx-xxxx-12 membeli Telkomsel 10K · 2 menit lalu" (nomor disamarkan, dari data order sukses).
9. **Footer**: kontak, metode pembayaran (logo QRIS/bank), sosial media.

### 5.2 Halaman produk (Pulsa, Kuota, Game, WiFi, Premium)
Alur 3 langkah dengan **stepper** di atas: `1 Isi Data → 2 Pilih Nominal → 3 Bayar`.
- Langkah 1: input tujuan (nomor HP / User ID + Zone ID untuk game). Validasi live + ikon operator. Tombol "Tempel" (clipboard) dan "Nomor tersimpan".
- Langkah 2: grid `ProductTile` 2 kolom (HP) / 4 (desktop), filter chip (Reguler / Promo / Masa aktif).
- Langkah 3: ringkasan + kode promo + metode bayar (QRIS, VA) → `PriceBar` lengket.
- Produk dengan status cut-off/gangguan tampil tapi non-aktif dengan alasan (data `statusNote` sudah ada dari backend).

### 5.3 Checkout & Pembayaran (`CheckoutPage.tsx`, `PaymentDialog.tsx`)
- Kartu QRIS besar di tengah dengan bingkai emas, nominal **besar & tebal**, tombol "Salin nominal" & "Unduh QR".
- Timer kedaluwarsa berbentuk **ring melingkar** yang mengecil.
- Langkah cara bayar (accordion).
- Polling status → saat lunas: animasi sukses (centang menggambar diri + confetti emas ringan) lalu pindah ke Invoice.

### 5.4 Invoice / Status (`InvoiceModal.tsx`, `TransaksiPage.tsx`)
- Timeline vertikal: Pesanan dibuat → Pembayaran diterima → Diproses → Sukses. Titik aktif berdenyut.
- SN / kode voucher dalam kotak monospace + tombol salin + tombol "Bagikan ke WhatsApp".
- Riwayat: kartu per transaksi, filter status (chip), pull-to-refresh (HP).

### 5.5 Akun (`AkunPage.tsx`)
- Kartu member bergaya "kartu kredit premium" (gradient ink + garis emas, nama, level member).
- Menu list dengan ikon, saldo, nomor tersimpan, keamanan, keluar.

### 5.6 Bantuan & CS (`BantuanPage.tsx`, `FloatingCsBot.tsx`)
- FAQ accordion dengan pencarian. Tombol CS mengambang (HP: di atas bottom nav), bisa disembunyikan saat scroll ke bawah.

## 6. Animasi & Interaksi

Library: `motion` (sudah terpasang, import dari `motion/react`).

### 6.1 Aturan
- Durasi: mikro 120–180ms, transisi halaman 250–350ms, besar ≤ 500ms. Easing standar: `[0.22, 1, 0.36, 1]` (ease-out-quint).
- Hanya animasikan `transform` & `opacity` (bukan width/height/top) agar 60 fps.
- Hormati gerak dikurangi: gunakan `useReducedMotion()`; jika true → matikan parallax, confetti, auto-play carousel.

### 6.2 Daftar animasi yang wajib

| Animasi | Di mana | Implementasi |
|---|---|---|
| Fade-up bertahap (stagger) | Section beranda, grid produk | `variants` dengan `staggerChildren: 0.05`, item `y: 12 → 0`, `opacity 0 → 1`, pakai `whileInView` + `viewport={{ once: true }}` |
| Tekan tombol/kartu | Semua `Button`, `ProductTile` | `whileTap={{ scale: 0.97 }}` + `navigator.vibrate?.(8)` di HP |
| Pilih produk | `ProductTile` | `layoutId="selected-ring"` sehingga ring emas "meluncur" dari kartu lama ke kartu baru |
| Tab aktif bottom nav | `MobileBottomNav.tsx` | indikator `layoutId="nav-pill"` + ikon naik 2px |
| Shimmer emas | Judul promo, badge "Premium" | `background-position` animasi 2.5s pada `text-gold-gradient` |
| Skeleton | Grid produk, saldo | gradient `ink-800 → ink-700 → ink-800` bergerak 1.2s |
| Count-up angka | Statistik trust, saldo | `useMotionValue` + `animate()` 1s |
| Bottom sheet | Checkout HP, filter | `drag="y"` dengan `dragConstraints`, tutup jika `offset.y > 120` |
| Sukses bayar | PaymentDialog | SVG path centang `pathLength 0 → 1`, lalu confetti emas 40 partikel (canvas ringan, tanpa library berat) |
| Pull-to-refresh | Riwayat transaksi | drag-y di atas daftar, ikon berputar sesuai jarak |
| Ticker transaksi | Beranda | scroll vertikal otomatis tiap 3 dtk dengan `AnimatePresence` |
| Header glass | Navbar | `useScroll` → blur & opacity berubah halus |

Contoh varian dasar (taruh di `src/lib/motion.ts`):

```ts
export const ease = [0.22, 1, 0.36, 1] as const;

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease } },
};

export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.05 } },
};

export const tap = { scale: 0.97 };
```

## 7. Fitur Khusus HP

1. **Bottom navigation** 5 menu: Beranda, Transaksi, **Top Up** (tombol tengah bulat emas, menonjol), Promo, Akun. Sembunyi saat scroll ke bawah, muncul saat scroll ke atas. Aman untuk notch: `padding-bottom: env(safe-area-inset-bottom)`.
2. **Deteksi operator otomatis** dari prefix nomor + logo operator muncul dengan animasi pop.
3. **Nomor tersimpan & terakhir dipakai** (localStorage, dibungkus try/catch) — tampil sebagai chip di bawah input.
4. **Tempel dari clipboard** satu ketukan.
5. **Getaran halus (haptic)** saat pilih produk, bayar sukses, atau error (`navigator.vibrate`, abaikan jika tidak didukung).
6. **Bottom sheet checkout** pengganti modal penuh.
7. **Pull-to-refresh** di riwayat transaksi.
8. **PWA**: `manifest.json` sudah ada → warna tema `#07080D`, splash ikon emas, prompt "Pasang aplikasi" setelah transaksi sukses pertama.
9. **Mode hemat data**: jika `navigator.connection.saveData` → matikan auto-play hero & gambar resolusi tinggi.
10. **Bagikan struk** ke WhatsApp via `navigator.share` (fallback link `wa.me`).

## 8. Aksesibilitas & Kualitas

- Kontras teks minimal 4.5:1 (cek `fg-muted` di atas `ink-800`).
- Semua tombol ikon punya `aria-label`. Fokus keyboard terlihat (ring violet).
- Gambar pakai `loading="lazy"`, `width/height` tetap agar tidak ada lompatan layout (CLS < 0.1).
- Target Lighthouse HP: Performance ≥ 85, Accessibility ≥ 95.
- Bundle: jangan tambah library animasi/carousel baru — cukup `motion`.

## 9. Tahapan Pengerjaan

| Fase | Isi | Hasil |
|---|---|---|
| 1 | Token `@theme`, font (2 saja), komponen `ui/` (Button, Card, Input, Chip, Skeleton, BottomSheet, ProductTile), `lib/motion.ts` | Design system siap |
| 2 | Navbar, MobileBottomNav, Beranda (pecah section), Quick Top Up | Beranda premium |
| 3 | Halaman produk (Pulsa, Kuota, Game, WiFi, Premium) dengan stepper + PriceBar | Alur beli baru |
| 4 | Checkout/QRIS, animasi sukses, Invoice timeline, Riwayat + pull-to-refresh | Alur bayar baru |
| 5 | Akun, Bantuan, PWA, mode terang (opsional), audit Lighthouse & reduced-motion | Rilis |

Setiap fase: `npm run build` harus sukses dan test yang ada (`npx tsx --test tests/*.test.ts`) tidak boleh bertambah gagal (baseline saat ini: 10 test gagal, tidak terkait UI).

## 10. Kriteria Selesai

- [ ] Hanya 2 font dimuat; tidak ada lagi warna hex hard-coded di halaman publik (semua lewat token).
- [ ] `HomePage.tsx` < 400 baris (section dipindah ke `components/home/`).
- [ ] Alur beli pulsa di HP (iPhone SE 375px & Android 360px) selesai ≤ 4 ketukan setelah isi nomor.
- [ ] Semua animasi mati saat `prefers-reduced-motion: reduce`.
- [ ] Skeleton tampil saat data produk/riwayat dimuat; tidak ada layar kosong.
- [ ] Produk cut-off/gangguan terlihat jelas dan tidak bisa dibeli.
- [ ] Lighthouse HP: Performance ≥ 85, Accessibility ≥ 95.
- [ ] Logika pembayaran & Digiflazz tidak berubah (diff hanya di file UI, CSS, `index.html`, `manifest.json`).
