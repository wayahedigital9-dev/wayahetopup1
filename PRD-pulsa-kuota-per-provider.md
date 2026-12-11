# PRD — Pulsa & Kuota Dikelompokkan per Provider (Website, Mini App, Bot Telegram)

**Branch:** `feat/pulsa-kuota-per-provider`
**Untuk:** Agent Antigravity — kerjakan di repo `wayahetopup1`.
**Hubungan dengan PRD lain:** kerjakan setelah `PRD-fix-digiflazz-order.md`. Tampilan mengikuti token & komponen `PRD-ui-ux-premium-topup.md`. Menu bot mengikuti `PRD-transaksi-notifikasi-telegram-member.md` bagian 7.

---

## 1. Tujuan

1. Pembeli **tidak bingung**: pulsa dan kuota selalu dipisah **per provider** (Telkomsel, Indosat, XL, AXIS, Tri, Smartfren, by.U).
2. Kuota diurutkan **berdasarkan besar GB** (kecil → besar), dengan masa aktif dan jenis paket terlihat jelas.
3. Pulsa diurutkan **berdasarkan nominal** (5.000, 10.000, 20.000, …).
4. Pengelompokan & urutan **sama persis** di Website, Mini App Telegram, dan Bot Telegram (satu sumber data dari backend).
5. Di Mini App, tulisan/tombol **"Ke Web Utama →" dihapus**.

## 2. Kondisi Sekarang (hasil analisa)

| Lokasi | Masalah |
|---|---|
| `src/pages/KuotaPage.tsx` | Filter provider pakai `p.provider.includes(selectedOperator)`; **tidak ada pengurutan GB**, urutan acak sesuai data |
| `src/pages/PulsaPage.tsx` | Sudah diurutkan `nominal || sellingPrice`, tapi `nominal` sering kosong sehingga urutan pakai harga |
| `backend/src/services/telegramBot.ts` → `sendProductListByProvider` | Hanya menampilkan **10 produk pertama** tanpa urutan (Telkomsel punya 44 paket data, Indosat 43 → sebagian besar tidak pernah tampil); provider dicocokkan juga dari nama produk sehingga bisa tercampur |
| `src/pages/TelegramStorePage.tsx` (±baris 256–264) | Ada tombol `Ke Web Utama →` |
| Data Digiflazz | Brand: `TELKOMSEL`, `INDOSAT`, `XL`, `AXIS`, `TRI`, `SMARTFREN`, `by.U`. Kuota punya `type` (seri: Freedom Internet, Happy, Bronet, Combo Sakti, Xtra Combo Flex, Paket Akrab, Umum, Unlimited, dll). Nama berpola `... 10 GB 28 Hari`. 18 produk data tidak punya angka GB di nama (Akrab S/M/L, Cek Paket, Flex S) |

## 3. Solusi: Katalog Seluler Terpusat di Backend

### 3.1 Modul parser — `backend/src/services/cellularCatalog.ts`

Fungsi murni (mudah dites):

```ts
export type ProviderKey = 'telkomsel' | 'indosat' | 'xl' | 'axis' | 'tri' | 'smartfren' | 'byu';

export interface CellularItem {
  id: string;            // id produk (df-...)
  sku: string;
  provider: ProviderKey;
  kind: 'pulsa' | 'kuota' | 'masa_aktif' | 'telpon_sms';
  series: string;        // dari Digiflazz `type`, mis. "Freedom Internet"; pulsa = "Reguler"
  nominal?: number;      // pulsa: 10000
  quotaMb?: number;      // kuota: 10 GB = 10240
  quotaLabel: string;    // "10 GB", "500 MB", "Unlimited", "Akrab M"
  days?: number;         // 28
  isUnlimited: boolean;
  isCheckOnly: boolean;  // produk "Cek Sisa Paket Kuota"
  name: string;
  description: string;
  price: number;         // harga jual
  isActive: boolean;
  statusNote?: string;
}

export function normalizeProvider(brand: string): ProviderKey | null;
export function parseCellularProduct(product: any): CellularItem | null;
export function groupCellular(products: any[], kind: 'pulsa' | 'kuota'): CellularGroup[];
```

Aturan parsing:
- **Provider** dari `provider`/`brand` (bukan dari nama produk): `TELKOMSEL`→telkomsel, `INDOSAT`/`Indosat Ooredoo`/`IM3`→indosat, `XL`→xl, `AXIS`→axis, `TRI`/`Tri`/`3`→tri, `SMARTFREN`→smartfren, `by.U`/`BYU`→byu (by.U **terpisah** dari Telkomsel).
- **Jenis**: kategori Digiflazz `Pulsa`→pulsa, `Data`→kuota, `Masa Aktif`→masa_aktif, `Paket SMS & Telpon`→telpon_sms.
- **GB**: regex pada nama lalu deskripsi: `/(\d+(?:[.,]\d+)?)\s*(GB|MB)/i` (koma = desimal, MB ÷ 1024 untuk tampilan). Jika ada beberapa angka (mis. "Combo 10 GB + 2 GB Lokal"), ambil **total kuota utama** = angka pertama; tampilkan sisanya di deskripsi.
- **Unlimited**: `type` = `Unlimited` atau nama berisi "Unlimited" → `isUnlimited = true`.
- **Masa aktif**: `/(\d+)\s*(Hari|hr|Days?)/i` → `days`.
- **Pulsa nominal**: angka dari nama (`Telkomsel 10.000` → 10000), fallback ke `nominal` produk, terakhir ke harga.
- **Tanpa angka GB** (Akrab S/M/L, Flex S): `quotaLabel` = sisa nama setelah seri (mis. "Akrab M"), urutan ukuran huruf `XS < S < SM < M < L < XL < XXL`, ditaruh setelah paket ber-GB di seri yang sama.
- **Cek Paket** (`type = Cek Paket`): `isCheckOnly = true`, **tidak** ditampilkan di daftar beli (opsional jadi tombol kecil "Cek sisa kuota").
- **Duplikat nama** (mis. dua "XL Data Akrab XL"): tampilkan satu saja — yang aktif dan termurah; sisanya disimpan sebagai cadangan SKU.

Urutan:
- **Provider**: Telkomsel, Indosat, XL, AXIS, Tri, Smartfren, by.U (provider tanpa produk aktif disembunyikan).
- **Pulsa**: `nominal` naik.
- **Kuota**: default urut `quotaMb` naik → `days` naik → harga naik; paket Unlimited di akhir; paket tanpa GB setelahnya.
- Produk nonaktif/cut-off tetap ditampilkan **di bawah** dengan label alasan (`statusNote`) dan tidak bisa dibeli.

### 3.2 Endpoint baru

`GET /api/catalog/cellular?kind=pulsa|kuota&provider=<key>&series=<nama>&range=<kode>`

Respons:

```json
{
  "success": true,
  "data": {
    "providers": [
      { "key": "telkomsel", "label": "Telkomsel", "count": 44, "logo": "telkomsel" }
    ],
    "series": ["Semua", "Combo Sakti", "Flash", "Non Puma"],
    "ranges": [
      { "code": "lt5", "label": "< 5 GB" },
      { "code": "5-20", "label": "5–20 GB" },
      { "code": "21-50", "label": "21–50 GB" },
      { "code": "gt50", "label": "> 50 GB" },
      { "code": "unl", "label": "Unlimited" }
    ],
    "items": [ /* CellularItem[] sudah terurut */ ]
  }
}
```

- Dipakai oleh **website, Mini App, dan bot** (bot memanggil fungsi `groupCellular` langsung, bukan HTTP).
- Cache di memori 60 detik; dibuang saat sinkron katalog Digiflazz selesai.

### 3.3 Deteksi operator dari nomor (dipakai di tiga tempat)

Perbarui `src/utils/operator.ts` dan buat padanannya di backend:

| Provider | Prefix |
|---|---|
| Telkomsel / by.U | 0811, 0812, 0813, 0821, 0822, 0823, 0851, 0852, 0853 |
| Indosat | 0814, 0815, 0816, 0855, 0856, 0857, 0858 |
| XL | 0817, 0818, 0819, 0859, 0877, 0878 |
| AXIS | 0831, 0832, 0833, 0838 |
| Tri | 0895, 0896, 0897, 0898, 0899 |
| Smartfren | 0881–0889 |

- Terima format `08…`, `628…`, `+628…`; normalisasi ke `08…`.
- Nomor Telkomsel-prefix → pilih tab **Telkomsel** dan tampilkan tab **by.U** di sebelahnya (by.U memakai prefix Telkomsel).
- Backend menolak order bila provider nomor ≠ provider produk (kecuali pasangan Telkomsel/by.U), dengan pesan jelas.

## 4. Tampilan Website (`PulsaPage.tsx`, `KuotaPage.tsx`)

1. **Input nomor** di atas → provider terdeteksi otomatis (logo muncul dengan animasi pop) → tab provider aktif otomatis.
2. **Tab provider** horizontal dengan logo + nama + jumlah paket, bisa digeser, tab aktif ditandai garis emas (`layoutId` agar indikator meluncur). Tab menempel (sticky) saat scroll.
3. **Pulsa**: grid 2 kolom (HP) / 4 (desktop). Kartu: nominal **besar** (`10.000`), di bawahnya "Bayar Rp10.650", badge `Promo`/`Terlaris` bila ada.
4. **Kuota**:
   - Baris chip **rentang GB** (Semua, < 5 GB, 5–20 GB, 21–50 GB, > 50 GB, Unlimited).
   - Baris chip **jenis paket** (Semua + seri dari provider tersebut, mis. Freedom Internet, Happy).
   - Pilihan urutan: `GB terkecil` (default) / `Harga termurah` / `Masa aktif terlama`.
   - Kartu: **"10 GB"** besar, "28 Hari" + ikon kalender, nama seri kecil, deskripsi singkat (1 baris, bisa dibuka), harga di kanan bawah.
   - Opsional: header pemisah per seri saat chip "Semua" aktif (mis. *Freedom Internet* → daftar, *Freedom Combo* → daftar).
5. Masa Aktif & Paket Telepon/SMS: tab kecil terpisah di halaman pulsa ("Pulsa" | "Masa Aktif" | "Telepon & SMS").
6. Animasi: daftar masuk berurutan (stagger) saat ganti tab/filter, skeleton saat memuat, kartu terpilih dengan cincin emas yang berpindah.

## 5. Tampilan Mini App Telegram (`TelegramStorePage.tsx`)

1. **Hapus tombol `Ke Web Utama →`** (blok `onNavigateHome` di header). Hapus juga prop `onNavigateHome` dari pemanggil bila tidak dipakai lagi. Mini App tidak boleh punya tautan yang mengeluarkan pengguna ke website utama.
2. Struktur sama dengan website (bagian 4) tetapi versi ringkas:
   - Input nomor + deteksi provider.
   - Tab provider (logo kecil) yang bisa digeser.
   - Chip rentang GB & seri untuk kuota.
   - Daftar kartu 1 kolom (lebih mudah dibaca di Telegram), harga rata kanan.
3. Pilih paket → `Telegram.WebApp.MainButton` berubah jadi "Beli 10 GB • Rp37.500", `HapticFeedback.selectionChanged()` saat ganti tab/chip.
4. Data dari endpoint `GET /api/catalog/cellular` yang sama.

## 6. Bot Telegram (`telegramBot.ts`)

### 6.1 Alur
```
Menu → 📱 Pulsa / 📶 Kuota
     → (opsional) "Ketik nomor HP untuk deteksi otomatis" ATAU pilih provider
     → Pilih Provider  [🔴 Telkomsel (44)] [🟡 Indosat (43)] [🔵 XL (30)]
                       [🟣 AXIS (12)] [🟠 Tri (37)] [⚫ Smartfren (2)] [🔴 by.U (5)]
     → (kuota) Pilih rentang: [< 5 GB] [5–20 GB] [21–50 GB] [> 50 GB] [Unlimited] [Semua]
     → Daftar paket terurut, 8 per halaman, dengan [◀️] [1/4] [▶️]
     → Pilih paket → minta/konfirmasi nomor → ringkasan → QRIS
```

### 6.2 Format tombol
- Pulsa: `💰 10.000 — Rp10.650`
- Kuota: `📶 10 GB • 28 Hari — Rp37.500`
- Kuota tanpa GB: `📶 Akrab M • 28 Hari — Rp…`
- Unlimited: `♾️ Unlimited • 30 Hari — Rp…`
- Nonaktif: tidak dijadikan tombol beli; tampilkan ringkas di teks pesan: `❌ 15 GB (Gangguan)`.
- Teks pesan di atas tombol: nama provider + rentang + halaman, mis. `📶 Kuota Indosat • 5–20 GB • Hal 1/3`.

### 6.3 Aturan teknis
- Hapus pembatasan `slice(0, 10)`; ganti dengan **paginasi** 8 item per halaman.
- `callback_data` maksimal 64 byte: pakai format pendek, mis. `cl|k|ind|5-20|2` (kind|provider|range|page) dan `p|<id>` untuk produk.
- Provider dicocokkan **hanya** dari field provider/brand (hapus pencocokan dari nama produk).
- Jika pembeli mengetik nomor HP di menu pulsa/kuota, bot mendeteksi provider dan langsung membuka daftar provider itu (nomor disimpan di sesi untuk langkah checkout).
- Navigasi memakai `editMessageText` (satu pesan berganti isi), tombol `◀️ Kembali` di setiap level.

## 7. Admin (opsional, disarankan)

- Di tabel produk admin tampilkan kolom hasil parser: Provider, Jenis, Seri, GB, Hari.
- Admin bisa **override** (provider, seri, GB, hari) untuk produk yang salah terbaca; disimpan di field produk `cellularOverride` dan dipakai parser lebih dulu.
- Daftar "Belum terbaca" (produk kuota tanpa GB) agar admin mudah merapikan.

## 8. Test (wajib)

Buat `tests/cellular-catalog.test.ts` dengan data nyata dari `backend/data/digiflazz-pricelist-cache.json`:
- `Indosat Freedom Internet 10 GB 28 Hari` → indosat, kuota, seri "Freedom Internet", 10 GB, 28 hari.
- `Axis Data BRONET 100 GB 28 Hari` → axis, 100 GB.
- `XL Data Akrab M` → xl, quotaLabel "Akrab M", tanpa GB, urut setelah Akrab S.
- `Telkomsel Cek Sisa Paket Kuota` → `isCheckOnly`, tidak muncul di daftar beli.
- `by.U 10.000` → provider byu (bukan telkomsel), pulsa nominal 10000.
- Urutan kuota Tri: 10 GB sebelum 11 GB sebelum 130 GB (bukan urutan teks "10, 130, 11").
- Pulsa Telkomsel: 2.000, 3.000, 5.000, … naik.
- Deteksi operator: `0812…`→telkomsel, `+62857…`→indosat, `0878…`→xl, `0838…`→axis, `0896…`→tri, `0881…`→smartfren.
- Semua produk Data aktif di cache masuk ke salah satu provider (tidak ada yang hilang).

## 9. Kriteria Selesai

- [ ] Website, Mini App, dan bot menampilkan provider, urutan, dan jumlah paket yang **sama** untuk data yang sama.
- [ ] Kuota tiap provider urut dari GB terkecil; filter rentang GB & seri berfungsi.
- [ ] Pulsa urut dari nominal terkecil; by.U tampil sebagai provider sendiri.
- [ ] Bot bisa menampilkan **semua** paket (paginasi), bukan hanya 10.
- [ ] Mengetik nomor HP otomatis memilih provider di ketiga tempat.
- [ ] Tombol/tulisan "Ke Web Utama" tidak ada lagi di Mini App.
- [ ] Produk nonaktif/cut-off terlihat tetapi tidak bisa dibeli.
- [ ] `npx tsx --test tests/cellular-catalog.test.ts` lulus; test lain tidak bertambah gagal (baseline 10); `npm run build` & `cd backend && npm run build` sukses.
