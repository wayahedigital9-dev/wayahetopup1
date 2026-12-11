# PRD — Fix Digiflazz Order (WayaheTopup)

**Branch:** `fix/digiflazz-order`
**Prioritas:** Tinggi (order pulsa/kuota yang sudah dibayar gagal terkirim ke Digiflazz)
**Untuk:** Agent Antigravity — terapkan perubahan di bawah ini ke repo `wayahetopup1`, lalu jalankan test.

---

## 1. Latar Belakang & Masalah

Order pulsa/kuota yang sudah lunas (QRIS) tidak tercatat sebagai transaksi di dashboard Digiflazz, padahal konfigurasi API (username, API key, webhook) sudah benar.

Bukti dari `backend/data/db.json`:

| Invoice | Status | errorReason |
|---|---|---|
| INV/20261109/WD/8384, 1906, 3917, INV/20261009/WD/5103 | PAID / FAILED | "Harga seller lebih besar dari ketentuan harga Buyer" (SKU `2k`) |
| INV/20261009/WD/1931 | PAID / MANUAL_REVIEW | "Produk ... tidak memiliki supplierSku atau sku yang valid" (`items: []`) |

## 2. Akar Masalah

1. **Pengaturan akun Digiflazz (bukan kode):** Harga Maksimal di menu *Atur Produk* lebih rendah dari harga seller (SKU `2k` = Rp 2.925), sehingga Digiflazz menolak transaksi (RC 69).
2. **Tombol "Ulangi Pemenuhan" tidak berfungsi:** `fulfillOrder()` langsung `return` untuk status FAILED / MANUAL_REVIEW, dan ref_id lama dipakai ulang (Digiflazz mengembalikan hasil gagal yang sama).
3. **Data produk order terhapus:** rekonsiliasi Qiospay menyimpan objek order dari mirror Prisma/fallback (tanpa productId/sku, `items: []`) secara utuh ke MongoDB.
4. **Mode Digiflazz default `DEVELOPMENT` dan terkunci permanen:** di mode ini `testing: true` dikirim, dan key development tidak punya field di UI, sehingga transaksi tidak pernah live.
5. **Error tidak informatif:** errorReason tidak menyebut kode RC, dan produk ikut dinonaktifkan pada RC konfigurasi buyer (40/42).

## 3. Perubahan yang Harus Diterapkan

### 3.1 `backend/src/services/digiflazz.ts`
- Tambah `DIGIFLAZZ_RC_HINTS` + fungsi export `describeDigiflazzRc(rc, message)` → format `[RC xx] pesan — saran perbaikan` (41 signature, 43 SKU nonaktif, 44 saldo, 45 IP whitelist, 69 harga maksimal, dll).
- Di `createDigiflazzTransaction`, log peringatan bila `testing === true`.

### 3.2 `backend/src/services/fulfillment.ts`
- Signature: `fulfillOrder(orderId, customCallbackUrl?, options: { force?: boolean } = {})`.
- Status CANCELED selalu dilewati; FAILED / MANUAL_REVIEW / NEEDS_REVIEW hanya diproses bila `options.force === true`.
- `fulfillDigiflazz(..., forceNewRef)` → bila retry order gagal, buat ref_id baru (`generateDigiflazzRefId`), selain itu pakai `order.supplierRefId` yang ada.
- errorReason saat Gagal memakai `describeDigiflazzRc(rc, message)`.
- Auto-nonaktif produk hanya untuk RC `43`, `53`, `68` (stok 0 hanya untuk `68`). Hapus RC 40/42.

### 3.3 `backend/src/services/qiospay.ts` (reconcileOrderForEventOnce)
- Simpan ke MongoDB **hanya** field pembayaran (`paymentPatch`: id, invoiceNumber, paymentStatus, paidAt, paymentMethod, qiospayRefid, qiospayNmid, qiospayIssuer, qiospayPaidAt, updatedAt).
- Baca ulang order kanonis dari MongoDB lalu gabungkan sebelum fulfillment.
- Auto-fulfill berjalan bila `fulfillmentStatus` ∈ NOT_STARTED / QUEUED / kosong.

### 3.4 `backend/src/index.ts`
- `POST /api/orders/:id/fulfill` → panggil `fulfillOrder(targetId, cbUrl, { force: true })` dan kembalikan order dari MongoDB (fallback Prisma).
- `POST /api/settings/digiflazz` → hapus penguncian mode; mode boleh diganti (cukup log perubahan).

### 3.5 Frontend
- `src/services/storage.ts`: `digiflazzMode: 'PRODUCTION'`.
- `src/pages/AdminDashboard.tsx`: semua `settings.digiflazzMode || 'DEVELOPMENT'` → `'PRODUCTION'` (2 tempat).

### 3.6 Test — `tests/digiflazz-order-fulfillment.test.ts`
- Tambah `describeDigiflazzRc` ke context VM test yang ada.
- Tambah 2 test: (a) order FAILED tidak dikirim ulang tanpa `force`; (b) retry dengan `force` mengirim ref_id baru dan status jadi SUCCESS.

> Patch lengkap ada di **Lampiran A**. Cara tercepat: simpan lampiran sebagai `fix-digiflazz-order.patch` lalu jalankan `git am fix-digiflazz-order.patch` (atau `git apply`).

## 4. Kriteria Selesai (Acceptance Criteria)

- [ ] `npx tsx --test tests/digiflazz-order-fulfillment.test.ts` → semua lulus (7 test).
- [ ] `npx tsx --test tests/*.test.ts` → tidak ada test gagal **baru** (baseline: 10 test sudah gagal sebelum perubahan ini, tidak terkait).
- [ ] `cd backend && npx tsc --noEmit` → jumlah error tidak bertambah dari baseline.
- [ ] Order PAID yang gagal bisa diulang dari admin dan muncul di riwayat Digiflazz dengan ref_id baru.
- [ ] errorReason order gagal menampilkan `[RC xx] ... — saran`.

## 5. Langkah Manual (di luar kode)

1. **member.digiflazz.com → Atur Produk:** untuk SKU `2k` dan semua produk yang dijual, naikkan/kosongkan *Harga Maksimal* atau pilih seller lain.
2. **Atur Koneksi → API → Whitelist IP:** pastikan IP publik VPS terdaftar (saat ini tercatat `43.159.33.27`, cek dengan `curl ifconfig.me` di VPS).
3. **Admin Wayahe → Settings → Digiflazz:** pastikan mode = PRODUCTION, lalu simpan.
4. Setelah deploy, buka order yang FAILED dan klik **Ulangi Pemenuhan**.

## 6. Keamanan (WAJIB)

Repo publik ini memuat kredensial asli di `backend/data/server_config.json` dan `backend/data/db.json` (API key Digiflazz, kunci Qiospay).
- Ganti (rotate) API key Digiflazz dan kunci Qiospay sekarang.
- Jadikan repo private.
- **Jangan** langsung `git rm` file `db.json`: VPS memakainya sebagai database cadangan, dan `git pull` saat deploy akan menghapusnya di server. Pindahkan ke `.gitignore` setelah membuat backup di VPS.

## 7. Deploy

Push ke `main` memicu GitHub Actions → `deploy.sh` di VPS (build frontend + backend, restart PM2/systemd). Pantau dengan `pm2 logs wayahe-backend` dan cari baris `[DIGIFLAZZ REQUEST]` / `[DIGIFLAZZ RESPONSE]` / `[DIGIFLAZZ REJECTED]`.

---

## Lampiran A — Patch Lengkap

```diff
From 8b7138ed4d52c86f5b21694ddf8bfc34d1c3e1dd Mon Sep 17 00:00:00 2001
From: Claude <noreply@anthropic.com>
Date: Thu, 10 Dec 2026 22:05:42 -0600
Subject: [PATCH] fix: order Digiflazz gagal terkirim/tidak bisa diulang

- Jelaskan RC Digiflazz (69 harga maksimal, 45 IP whitelist, 44 saldo, dll) di errorReason
- Tombol Ulangi Pemenuhan kini benar-benar mengirim ulang order FAILED dengan ref_id baru
- Rekonsiliasi Qiospay tidak lagi menimpa data produk order (items/SKU) dengan data mirror
- Default mode Digiflazz PRODUCTION dan mode tidak lagi terkunci permanen
- Jangan nonaktifkan produk karena RC konfigurasi buyer (40/42)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xGGD27cWaLRaZovVtCmrQ
---
 backend/src/index.ts                      | 22 ++++++------
 backend/src/services/digiflazz.ts         | 34 ++++++++++++++++++
 backend/src/services/fulfillment.ts       | 42 ++++++++++++++---------
 backend/src/services/qiospay.ts           | 26 ++++++++++++--
 src/pages/AdminDashboard.tsx              |  4 +--
 src/services/storage.ts                   |  2 +-
 tests/digiflazz-order-fulfillment.test.ts | 35 +++++++++++++++++++
 7 files changed, 134 insertions(+), 31 deletions(-)

diff --git a/backend/src/index.ts b/backend/src/index.ts
index 8d533b1..0f4ee8d 100644
--- a/backend/src/index.ts
+++ b/backend/src/index.ts
@@ -924,11 +924,10 @@ app.post('/api/settings/digiflazz', requireAdmin, async (req: Request, res: Resp
     // Mode tidak bisa diubah setelah diset pertama kali (immutable setelah diset)
     if (mode !== undefined) {
       const newMode = String(mode || 'PRODUCTION').toUpperCase() === 'DEVELOPMENT' ? 'DEVELOPMENT' : 'PRODUCTION';
+      // Mode boleh diganti (sebelumnya terkunci permanen sehingga akun yang terlanjur
+      // DEVELOPMENT tidak pernah bisa transaksi live).
       if (existingMode && existingMode !== newMode) {
-        return res.status(400).json({ 
-          success: false, 
-          message: `Mode Digiflazz sudah diset ke "${existingMode}" dan tidak boleh diubah. Hubungi administrator untuk reset.` 
-        });
+        console.log(`[DIGIFLAZZ CONFIG] Mode diubah dari ${existingMode} ke ${newMode}`);
       }
       settingsToSave.digiflazzMode = newMode;
     }
@@ -954,7 +953,7 @@ app.post('/api/settings/digiflazz', requireAdmin, async (req: Request, res: Resp
     
     return res.json({ 
       success: true, 
-      message: 'Konfigurasi Digiflazz tersimpan ke database dan dimuat ulang. Mode tidak bisa diubah setelah diset.' 
+      message: 'Konfigurasi Digiflazz tersimpan ke database dan dimuat ulang.' 
     });
   } catch (err: any) {
     return res.status(500).json({ success: false, message: err.message });
@@ -1160,11 +1159,14 @@ app.post(['/api/orders/:id/fulfill', '/api/fulfillment/fulfill'], requireAdmin,
     const targetId = orderId || req.body.order?.id;
     console.log(`⚡ [FULFILL API] Memproses pemenuhan pesanan ${targetId}...`);
     
-    // Jalankan fulfillment
-    await fulfillmentService.fulfillOrder(targetId, req.body.callbackUrl || req.body.cb_url);
-
-    // Ambil order terbaru dari database
-    const updated = await prisma.order.findUnique({ where: { id: targetId } }).catch(() => null);
+    // Jalankan fulfillment. force=true: admin secara eksplisit mengulang order
+    // yang sebelumnya FAILED/MANUAL_REVIEW (dikirim ulang dengan ref_id baru).
+    await fulfillmentService.fulfillOrder(targetId, req.body.callbackUrl || req.body.cb_url, { force: true });
+
+    // Ambil order terbaru dari database kanonis (MongoDB/local), fallback ke Prisma mirror
+    const latestState = await mongoDbService.getAllState().catch(() => null as any);
+    const updated = (latestState?.orders || []).find((o: any) => o.id === targetId)
+      || await prisma.order.findUnique({ where: { id: targetId } }).catch(() => null);
     return res.json({
       success: true,
       message: 'Pemenuhan pesanan berhasil diproses.',
diff --git a/backend/src/services/digiflazz.ts b/backend/src/services/digiflazz.ts
index 55a4b4b..ff272ff 100644
--- a/backend/src/services/digiflazz.ts
+++ b/backend/src/services/digiflazz.ts
@@ -73,6 +73,36 @@ export function resolveDigiflazzCallbackUrl(callbackUrl?: string): string | unde
   return defaultWebhook || undefined;
 }
 
+/**
+ * Penjelasan Response Code (rc) Digiflazz yang paling sering membuat order
+ * "tidak masuk" ke riwayat transaksi Digiflazz. Dipakai untuk errorReason
+ * agar admin langsung tahu apa yang harus dibetulkan di dashboard Digiflazz.
+ */
+const DIGIFLAZZ_RC_HINTS: Record<string, string> = {
+  '40': 'Payload error (parameter request tidak lengkap/salah).',
+  '41': 'Signature tidak valid. Pastikan Username & API Key sesuai mode (Production/Development).',
+  '42': 'Gagal memproses API Buyer. Cek apakah koneksi API Buyer sudah aktif di dashboard Digiflazz.',
+  '43': 'SKU tidak ditemukan atau non-aktif di akun Digiflazz Anda. Cek kode produk di menu Atur Produk.',
+  '44': 'Saldo deposit Digiflazz tidak cukup. Silakan isi deposit.',
+  '45': 'IP server tidak dikenali Digiflazz. Daftarkan IP publik VPS di menu Atur Koneksi > API > Whitelist IP.',
+  '47': 'Transaksi sudah terjadi di buyer lain.',
+  '49': 'Ref ID tidak unik (sudah pernah dipakai).',
+  '53': 'Produk seller sedang tidak tersedia.',
+  '55': 'Produk sedang gangguan.',
+  '58': 'Produk sedang cut-off.',
+  '62': 'Seller sedang gangguan.',
+  '68': 'Stok produk seller habis.',
+  '69': 'Harga seller lebih tinggi dari Harga Maksimal yang Anda atur. Buka member.digiflazz.com > Atur Produk, lalu naikkan/kosongkan Harga Maksimal untuk SKU ini atau pilih seller lain.',
+};
+
+export function describeDigiflazzRc(rc?: string | null, message?: string | null): string {
+  const code = String(rc ?? '').trim();
+  const base = String(message || '').trim() || 'Transaksi ditolak oleh Digiflazz.';
+  const hint = DIGIFLAZZ_RC_HINTS[code];
+  if (!code) return base;
+  return hint ? `[RC ${code}] ${base} — ${hint}` : `[RC ${code}] ${base}`;
+}
+
 /**
  * Hitung Signature Transaksi Digiflazz: MD5(username + apiKey + ref_id)
  */
@@ -182,6 +212,10 @@ export async function createDigiflazzTransaction(
     payload.allow_dot = params.allowDot;
   }
 
+  if (isTesting) {
+    console.warn('⚠️ [DIGIFLAZZ] Transaksi dikirim dengan testing=true (mode DEVELOPMENT). Transaksi testing TIDAK muncul sebagai transaksi nyata di riwayat Digiflazz. Ubah mode ke PRODUCTION untuk transaksi live.');
+  }
+
   // Logging aman (JANGAN log API key atau secret)
   console.log('[DIGIFLAZZ REQUEST]', {
     ref_id: params.refId,
diff --git a/backend/src/services/fulfillment.ts b/backend/src/services/fulfillment.ts
index d0e79ea..dc5793b 100644
--- a/backend/src/services/fulfillment.ts
+++ b/backend/src/services/fulfillment.ts
@@ -2,7 +2,8 @@ import { PrismaClient } from '@prisma/client';
 import {
   createDigiflazzTransaction,
   digiflazzService,
-  resolveDigiflazzCallbackUrl
+  resolveDigiflazzCallbackUrl,
+  describeDigiflazzRc
 } from './digiflazz.js';
 import { CONSOLE_CONFIG } from '../config/console.js';
 import { DIGIFLAZZ_CONFIG } from '../config/apikeys.js';
@@ -52,7 +53,7 @@ export class FulfillmentService {
   /**
    * Eksekusi pemenuhan pesanan yang telah lunas
    */
-  async fulfillOrder(orderId: string, customCallbackUrl?: string): Promise<void> {
+  async fulfillOrder(orderId: string, customCallbackUrl?: string, options: { force?: boolean } = {}): Promise<void> {
     const state = await mongoDbService.getAllState();
     const mongoOrder = (state.orders || []).find((item: any) => item.id === orderId);
     let mirror: any = null;
@@ -75,8 +76,11 @@ export class FulfillmentService {
       return;
     }
 
-    // Historical failed/manual-review orders need an explicit admin decision.
-    if (['FAILED', 'CANCELED', 'MANUAL_REVIEW', 'NEEDS_REVIEW'].includes(order.fulfillmentStatus)) return;
+    // Historical failed/manual-review orders need an explicit admin decision
+    // (tombol "Ulangi Pemenuhan" di admin mengirim force=true).
+    if (order.fulfillmentStatus === 'CANCELED') return;
+    const isRetryOfFailed = ['FAILED', 'MANUAL_REVIEW', 'NEEDS_REVIEW'].includes(order.fulfillmentStatus);
+    if (isRetryOfFailed && !options.force) return;
 
     // Set status ke PROCESSING
     await this.persistOrderState(order.id, { fulfillmentStatus: 'PROCESSING' });
@@ -122,14 +126,14 @@ export class FulfillmentService {
 
     try {
       if (isDigiflazz) {
-        await this.fulfillDigiflazz(order, product, customCallbackUrl);
+        await this.fulfillDigiflazz(order, product, customCallbackUrl, isRetryOfFailed);
       } else if (rawCat === 'WIFI') {
         await this.fulfillWifiVoucher(order, product);
       } else if (rawCat === 'PREMIUM') {
         await this.fulfillPremium(order, product);
       } else {
         // Fallback: If not explicitly wifi or premium, route to Digiflazz
-        await this.fulfillDigiflazz(order, product, customCallbackUrl);
+        await this.fulfillDigiflazz(order, product, customCallbackUrl, isRetryOfFailed);
       }
     } catch (error: any) {
       // Never downgrade a committed allocation or publish success on failed canonical persistence.
@@ -155,7 +159,7 @@ export class FulfillmentService {
    * Pemenuhan Produk Pulsa, Kuota, Game, PLN via Digiflazz Buyer API
    * Mendukung parameter cb_url untuk Multi-Webhook
    */
-  private async fulfillDigiflazz(order: any, product: any, customCallbackUrl?: string): Promise<void> {
+  private async fulfillDigiflazz(order: any, product: any, customCallbackUrl?: string, forceNewRef = false): Promise<void> {
     const primaryItem = (Array.isArray(order.items) && order.items.length > 0) ? order.items[0] : null;
     const buyerSku =
       product?.supplierSku ||
@@ -180,8 +184,11 @@ export class FulfillmentService {
       throw new Error(`Nomor tujuan / ID Akun pelanggan kosong pada pesanan ${order.invoiceNumber}.`);
     }
 
-    // Pastikan ref_id UNIQUE
-    const refId = order.supplierRefId || generateDigiflazzRefId(order.invoiceNumber);
+    // Pastikan ref_id UNIQUE.
+    // Ref lama dipakai ulang hanya untuk cek status transaksi yang masih berjalan.
+    // Saat admin mengulang order yang GAGAL, Digiflazz akan mengembalikan hasil gagal
+    // yang sama bila ref_id lama dikirim lagi — jadi wajib ref_id baru.
+    const refId = (!forceNewRef && order.supplierRefId) || generateDigiflazzRefId(order.invoiceNumber);
     const cbUrl = resolveDigiflazzCallbackUrl(customCallbackUrl);
 
     // 1. Simpan order ke database sebelum dikirim ke Digiflazz
@@ -283,19 +290,22 @@ export class FulfillmentService {
       });
     } else {
       // A supplier rejection is not proof that customer funds were refunded.
+      const reason = describeDigiflazzRc(rc, message || 'Transaksi ditolak oleh supplier. Hubungi admin untuk tindak lanjut.');
+      console.warn(`[DIGIFLAZZ REJECTED] ${order.invoiceNumber} (${buyerSku} -> ${customerNo}): ${reason}`);
       await this.persistOrderState(order.id, {
         fulfillmentStatus: 'FAILED', supplierRefId: refId,
-        errorReason: message || 'Transaksi ditolak oleh supplier. Hubungi admin untuk tindak lanjut.',
+        errorReason: reason,
       });
       console.log(`[DIGIFLAZZ DB UPDATE]`, {
         ref_id: refId, old_status: oldStatus, new_status: 'FAILED',
       });
 
-      // Jika supplier melaporkan stok habis (RC 43), seller cut-off (RC 42), atau gangguan (RC 40),
-      // update langsung status produk di database agar tidak bisa dipesan lagi.
-      if (['40', '42', '43'].includes(String(rc || '').trim())) {
+      // Nonaktifkan produk hanya untuk RC yang memang masalah produk/seller:
+      // 43 = SKU non-aktif, 53 = produk seller tidak tersedia, 68 = stok habis.
+      // (RC 40/42 adalah error konfigurasi buyer, BUKAN alasan untuk mematikan produk.)
+      if (['43', '53', '68'].includes(String(rc || '').trim())) {
         try {
-          const reasonNote = rc === '43' ? 'Stok Supplier Kosong (API)' : rc === '42' ? 'Seller Sedang Cut-off' : 'Server Sedang Gangguan';
+          const reasonNote = rc === '68' ? 'Stok Supplier Kosong (API)' : rc === '53' ? 'Produk Seller Tidak Tersedia' : 'SKU Non-aktif di Digiflazz';
           const skuToDisable = buyerSku;
           const state = await mongoDbService.getAllState();
           const pList = Array.isArray(state?.products) ? state.products : [];
@@ -303,7 +313,7 @@ export class FulfillmentService {
           if (targetP) {
             targetP.isActive = false;
             targetP.sellerProductStatus = false;
-            if (rc === '43') {
+            if (rc === '68') {
               targetP.stock = 0;
               targetP.unlimitedStock = false;
             }
@@ -312,7 +322,7 @@ export class FulfillmentService {
             try {
               await this.prisma.product.update({
                 where: { id: targetP.id },
-                data: { isActive: false, stock: rc === '43' ? 0 : targetP.stock },
+                data: { isActive: false, stock: rc === '68' ? 0 : targetP.stock },
               });
             } catch (_) {}
             console.log(`⚠️ [AUTO STOCK INVALIDATION] SKU ${skuToDisable} dinonaktifkan otomatis: ${reasonNote}`);
diff --git a/backend/src/services/qiospay.ts b/backend/src/services/qiospay.ts
index 73465da..3467332 100644
--- a/backend/src/services/qiospay.ts
+++ b/backend/src/services/qiospay.ts
@@ -471,9 +471,31 @@ export class QiospayPaymentService {
       }
 
       // SINKRONISASI KE SUPABASE CLOUD & MONGODB (PARTIAL UPDATE AMAN)
+      // PENTING: targetOrder bisa berasal dari mirror Prisma/fallback yang TIDAK punya
+      // productId/sku/items (atau items: []). Menyimpan objek itu utuh ke MongoDB
+      // menimpa data produk di order kanonis sehingga Digiflazz tidak tahu SKU-nya.
+      // Karena itu hanya field pembayaran yang ditulis ke MongoDB, lalu order kanonis
+      // dibaca ulang untuk proses fulfillment.
+      const paymentPatch = {
+        id: updatedOrder.id,
+        invoiceNumber: updatedOrder.invoiceNumber,
+        paymentStatus: 'PAID',
+        paidAt: updatedOrder.paidAt,
+        paymentMethod: updatedOrder.paymentMethod,
+        qiospayRefid: event.refid,
+        qiospayNmid: event.nmid,
+        qiospayIssuer: event.issuer || 'QRIS',
+        qiospayPaidAt: updatedOrder.qiospayPaidAt,
+        updatedAt: updatedOrder.updatedAt,
+      };
       try {
+        await mongoDbService.saveOrder(paymentPatch);
+        try {
+          const canonicalState = await mongoDbService.getAllState();
+          const canonical = (canonicalState.orders || []).find((o: any) => o.id === updatedOrder.id || o.invoiceNumber === updatedOrder.invoiceNumber);
+          if (canonical) updatedOrder = { ...updatedOrder, ...canonical, ...paymentPatch };
+        } catch (_) {}
         await supabaseService.saveOrder(updatedOrder);
-        await mongoDbService.saveOrder(updatedOrder);
         console.log(`✅ [QIOSPAY_PAYMENT_PAID] Order ${updatedOrder.invoiceNumber} synced to Supabase & MongoDB as PAID`);
       } catch (syncErr: any) {
         console.warn('⚠️ [Qiospay Sync] Cloud sync notice:', syncErr.message);
@@ -493,7 +515,7 @@ export class QiospayPaymentService {
       } catch (_) {}
 
       // Auto fulfillment jika fulfillmentService tersedia
-      if (updatedOrder && updatedOrder.paymentStatus === 'PAID' && updatedOrder.fulfillmentStatus === 'NOT_STARTED') {
+      if (updatedOrder && updatedOrder.paymentStatus === 'PAID' && ['NOT_STARTED', 'QUEUED', undefined, null, ''].includes(updatedOrder.fulfillmentStatus)) {
         if (fulfillmentService && typeof fulfillmentService.fulfillOrder === 'function') {
           try {
             await fulfillmentService.fulfillOrder(updatedOrder.id);
diff --git a/src/pages/AdminDashboard.tsx b/src/pages/AdminDashboard.tsx
index 30129f5..1a90cb5 100644
--- a/src/pages/AdminDashboard.tsx
+++ b/src/pages/AdminDashboard.tsx
@@ -1982,7 +1982,7 @@ const playDoneSound = () => {
       digiflazzSecretCode: (settings.digiflazzSecretCode || settings.digiflazzWebhookSecret || '').trim(),
       digiflazzWebhookSecret: (settings.digiflazzWebhookSecret || '').trim(),
       digiflazzWhitelistIp: (settings.digiflazzWhitelistIp || '').trim(),
-      digiflazzMode: settings.digiflazzMode || 'DEVELOPMENT',
+      digiflazzMode: settings.digiflazzMode || 'PRODUCTION',
       digiflazzAutoFulfill: Boolean(settings.digiflazzAutoFulfill),
 
       // Ayosel Configuration
@@ -8429,7 +8429,7 @@ ping - Cek Kecepatan Respon Bot`}</pre>
                           <div className="space-y-1.5">
                             <label className="text-xs font-bold text-slate-300">Mode Lingkungan (Environment)</label>
                             <select
-                              value={settings.digiflazzMode || 'DEVELOPMENT'}
+                              value={settings.digiflazzMode || 'PRODUCTION'}
                               onChange={(e) => setSettings({ ...settings, digiflazzMode: e.target.value as any })}
                               className="w-full px-4 py-3 bg-[#060A14] border border-slate-800 focus:border-teal-500 focus:ring-1 focus:ring-teal-500/40 rounded-xl text-xs text-slate-100 font-semibold transition-all outline-none cursor-pointer"
                             >
diff --git a/src/services/storage.ts b/src/services/storage.ts
index 41fcdd8..eef2bf3 100644
--- a/src/services/storage.ts
+++ b/src/services/storage.ts
@@ -305,7 +305,7 @@ const DEFAULT_SETTINGS: AppSettings = {
   digiflazzSecretCode: '',
   digiflazzWebhookSecret: '',
   digiflazzWhitelistIp: '',
-  digiflazzMode: 'DEVELOPMENT',
+  digiflazzMode: 'PRODUCTION',
   digiflazzAutoFulfill: true,
 
   // Ayosel Reseller API
diff --git a/tests/digiflazz-order-fulfillment.test.ts b/tests/digiflazz-order-fulfillment.test.ts
index fdd5ceb..31d77c3 100644
--- a/tests/digiflazz-order-fulfillment.test.ts
+++ b/tests/digiflazz-order-fulfillment.test.ts
@@ -19,6 +19,7 @@ async function run(mirror: boolean, options: { status?: string; rejectSave?: boo
   const ctx: any = { console, DIGIFLAZZ_CONFIG: { TESTING: false }, CONSOLE_CONFIG: {},
     mongoDbService: { getAllState: async () => ({ orders: [stored], products: [] }), saveOrder: async (o: any) => { if (options.rejectSave) return { success: false, error: 'fixture DB rejected' }; Object.assign(stored, o); return { success: true }; } },
     supabaseService: { saveOrder: async () => {} }, resolveDigiflazzCallbackUrl: () => undefined,
+    describeDigiflazzRc: (rc: any, message: any) => `[RC ${rc}] ${message}`,
     createDigiflazzTransaction: async (request: any) => { assert.equal(stored.supplierRefId, request.refId); assert.equal(stored.fulfillmentStatus, 'PROCESSING'); requests.push(request); return { data: { status: options.status || 'Pending', sn: 'fixture-sn', rc: '03', message: 'fixture response' } }; },
   };
   const Service = vm.runInNewContext(ts.transpile(code + ';FulfillmentService', { target: ts.ScriptTarget.ES2022 }), ctx);
@@ -41,3 +42,37 @@ test('paid Digiflazz order stored only in Mongo reaches supplier without a Prism
 test('supplier success is persisted canonically even when Prisma mirror is absent', () => run(false, { status: 'Sukses' }));
 test('rejected canonical persistence prevents sending any supplier transaction', () => run(false, { rejectSave: true }));
 test('supplier rejection is persisted without claiming an unexecuted refund', () => run(false, { status: 'Gagal' }));
+
+async function runRetry(force: boolean) {
+  const stored: any = { id: 'fixture-failed', invoiceNumber: 'INV/FIX/1', paymentStatus: 'PAID', fulfillmentStatus: 'FAILED', category: 'pulsa', productId: 'df-2k', supplierSku: '2k', targetDestination: 'fixture-target', supplierRefId: 'old-failed-ref', items: [] };
+  const requests: any[] = [];
+  const source = ts.createSourceFile('fulfillment.ts', fs.readFileSync('backend/src/services/fulfillment.ts', 'utf8'), ts.ScriptTarget.Latest, true);
+  const code = source.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(source).replace(/^export /, '')).join('\n');
+  const prisma: any = {
+    order: { findUnique: async () => null, update: async () => { throw new Error('no mirror'); } },
+    product: { findUnique: async () => null, findFirst: async () => null },
+    digiflazzLog: { upsert: async () => {}, update: async () => {} }, auditLog: { create: async () => {} },
+  };
+  const ctx: any = { console, DIGIFLAZZ_CONFIG: { TESTING: false }, CONSOLE_CONFIG: {},
+    mongoDbService: { getAllState: async () => ({ orders: [stored], products: [] }), saveOrder: async (o: any) => { Object.assign(stored, o); return { success: true }; } },
+    supabaseService: { saveOrder: async () => {} }, resolveDigiflazzCallbackUrl: () => undefined,
+    describeDigiflazzRc: (rc: any, message: any) => `[RC ${rc}] ${message}`,
+    createDigiflazzTransaction: async (request: any) => { requests.push(request); return { data: { status: 'Sukses', sn: 'sn-1', rc: '00', message: 'ok' } }; },
+  };
+  const Service = vm.runInNewContext(ts.transpile(code + ';FulfillmentService', { target: ts.ScriptTarget.ES2022 }), ctx);
+  await new Service(prisma).fulfillOrder(stored.id, undefined, { force });
+  return { stored, requests };
+}
+
+test('failed order is not resent automatically without an explicit admin retry', async () => {
+  const { requests, stored } = await runRetry(false);
+  assert.equal(requests.length, 0);
+  assert.equal(stored.fulfillmentStatus, 'FAILED');
+});
+
+test('admin retry of a failed order resends to Digiflazz with a fresh ref_id', async () => {
+  const { requests, stored } = await runRetry(true);
+  assert.equal(requests.length, 1);
+  assert.notEqual(requests[0].refId, 'old-failed-ref', 'a failed ref_id would just return the old failure');
+  assert.equal(stored.fulfillmentStatus, 'SUCCESS');
+});
-- 
2.43.0

```
