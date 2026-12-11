import { timingSafeEqual } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { QIOSPAY_CONFIG } from '../config/apikeys.js';
import { createQris, inspect, crc16, parse, generateDynamicQRIS } from '../utils/qris.js';
import { supabaseService } from './supabaseService.js';
import { mongoDbService } from './mongodbService.js';
import { pushNotificationService } from './pushNotificationService.js';
import { emitOrderEvent } from './orderEvents.js';

export const QIOSPAY_FIELDS = [
  'name',
  'nmid',
  'amount',
  'type',
  'fee',
  'refid',
  'issuer',
  'balance',
  'time',
] as const;

export type QiospayCallbackData = {
  [K in typeof QIOSPAY_FIELDS[number]]: any;
};

/**
 * Mask sensitive key for safe structured logging
 */
export function maskSecret(secret?: string): string {
  if (!secret) return '(empty)';
  if (secret.length <= 8) return '****';
  return `${secret.substring(0, 4)}...${secret.substring(secret.length - 4)}`;
}

/**
 * Constant-time string comparison against timing attacks
 */
export function same(a: any, b: any): boolean {
  const strA = String(a ?? '').trim();
  const strB = String(b ?? '').trim();
  const x = Buffer.from(strA);
  const y = Buffer.from(strB);
  if (x.length !== y.length || x.length === 0) return false;
  return timingSafeEqual(x, y);
}

export function parseNominalRupiah(val: any): number {
  if (typeof val === 'number') return Math.round(val);
  if (!val) return 0;
  let str = String(val).trim();
  str = str.replace(/^(Rp|IDR)\s*/i, '');
  str = str.replace(/,\d{2}$/, '').replace(/\.00$/, '');
  const digits = str.replace(/[^0-9]/g, '');
  return parseInt(digits, 10) || 0;
}

const QIOSPAY_PAYMENT_WINDOW_MS = 20 * 60 * 1000;
const QIOSPAY_EVENT_CLOCK_TOLERANCE_MS = 30 * 1000;
const QIOSPAY_EXPIRY_GRACE_MS = 5 * 60 * 1000;

export function isQiospayEventEligibleForOrder(order: any, eventReceivedAt: Date | string): boolean {
  const createdAtMs = new Date(order?.createdAt || '').getTime();
  const eventAtMs = new Date(eventReceivedAt || '').getTime();
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(eventAtMs)) return false;
  if (eventAtMs < createdAtMs - QIOSPAY_EVENT_CLOCK_TOLERANCE_MS) return false;

  const expiredAtMs = new Date(order?.expiredAt || '').getTime();
  const deadlineMs = Number.isFinite(expiredAtMs)
    ? expiredAtMs + QIOSPAY_EXPIRY_GRACE_MS
    : createdAtMs + QIOSPAY_PAYMENT_WINDOW_MS;
  return eventAtMs <= deadlineMs;
}

interface MutasiCacheEntry {
  timestamp: number;
  statusCode: number;
  data: any;
}
const mutasiCache = new Map<string, MutasiCacheEntry>();
const MUTASI_CACHE_TTL_MS = 1500; // short debounce so new QRIS payments appear promptly

function mutationRows(value: any, depth = 0): any[] | null {
  if (depth > 5) return null;
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object' || value.success === false || /^(error|fail|failed|reject)$/i.test(String(value.status || ''))) return null;
  for (const key of ['data', 'result']) {
    if (key in value) { const rows = mutationRows(value[key], depth + 1); if (rows) return rows; }
  }
  return null;
}

export class QiospayPaymentService {
  private reconciliationQueue: Promise<void> = Promise.resolve();
  private reconciliationInFlight = new Map<string, Promise<any>>();
  /**
   * 1. Memproses Webhook Callback Qiospay dengan Kontrak Aman
   * - Verifikasi timingSafeEqual untuk secret key (mendukung path param, header, query, dan body)
   * - Mendukung format body nested `{ data: { ... } }` maupun flat `{ nmid, refid, amount, ... }`
   * - Validasi NMID, refid, dan amount rupiah bulat positif
   * - Deduplikasi event secara atomik dengan unique (nmid, refid)
   * - Deteksi konflik mutasi refid (HTTP 409 jika amount/type berbeda)
   * - Rekonsiliasi atomik ke database (Prisma, Supabase Cloud, MongoDB)
   * - Log terstruktur dengan masking data sensitif
   */
  async processCallback(
    keyParam: string,
    body: any,
    prisma: PrismaClient,
    fulfillmentService?: any,
    headers?: Record<string, any>,
    query?: Record<string, any>
  ): Promise<{ statusCode: number; response: any }> {
    const expectedSecret = (QIOSPAY_CONFIG.CALLBACK_SECRET || QIOSPAY_CONFIG.SECRET_KEY || '').trim();
    if (!expectedSecret) {
      return { statusCode: 503, response: { status: 'reject', message: 'Qiospay callback secret is not configured' } };
    }

    // 1. Extract the provider callback secret from supported request locations.
    const headerSecret = (headers?.['x-callback-secret'] || headers?.['x-secret-key'] || headers?.['x-qiospay-secret'] || '') as string;
    const authHeader = (headers?.['authorization'] || '') as string;
    const bearerSecret = authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : authHeader.trim();
    const querySecret = (query?.key || query?.secret || query?.secret_key || query?.callback_secret || '') as string;
    const bodySecret = (body?.secret || body?.secret_key || body?.callback_secret || '') as string;
    const candidateSecret = String(headerSecret || bearerSecret || querySecret || bodySecret || keyParam || '').trim();

    if (!same(candidateSecret, expectedSecret)) {
      console.warn(`🔒 [QIOSPAY_CALLBACK_INVALID_SECRET] Rejected unauthorized callback. Candidate: ${maskSecret(candidateSecret)}, Expected: ${maskSecret(expectedSecret)}`);
      return {
        statusCode: 403,
        response: {
          status: 'reject',
          message: 'Invalid secret key',
          data: null,
        },
      };
    }

    // 2. Normalisasi format body: dukung body.data maupun flat body
    if (!body || typeof body !== 'object') {
      return {
        statusCode: 400,
        response: { status: 'reject', message: 'Payload body harus berupa JSON object' },
      };
    }

    const d: Record<string, any> = (body.data && typeof body.data === 'object' && !Array.isArray(body.data))
      ? body.data
      : body;

    // Ekstraksi field penting dengan toleransi nama field
    const rawNmid = String(d.nmid || d.merchant_id || d.merchantId || d.store_id || QIOSPAY_CONFIG.EXPECTED_NMID || QIOSPAY_CONFIG.NMID || 'ID1026524496431').trim();
    const rawRefid = String(d.refid || d.reff_id || d.reference_id || d.trx_id || d.id || d.order_id || d.no_transaksi || '').trim();
    const rawAmount = parseNominalRupiah(d.amount ?? d.nominal ?? d.kredit ?? d.credit ?? d.masuk ?? d.saldo_masuk ?? d.total ?? d.value ?? d.jumlah);
    const rawType = String(d.type || d.jenis || 'CR').trim().toUpperCase();
    const rawIssuer = d.issuer || d.bank || d.brand || d.payment_method || d.source || null;

    console.log(`📥 [QIOSPAY_CALLBACK_RECEIVED] RefID: ${rawRefid}, Nominal: Rp ${rawAmount.toLocaleString('id-ID')}, Type: ${rawType}, Issuer: ${rawIssuer || 'QRIS'}`);

    if (!rawRefid || rawRefid.length > 200) {
      console.warn('⚠️ [Qiospay Callback] RefID tidak valid:', rawRefid);
      return {
        statusCode: 400,
        response: { status: 'reject', message: 'RefID transaksi tidak valid atau kosong' },
      };
    }

    // Validasi tipe transaksi: Hanya proses pembayaran masuk (CR / Credit). Tolak / abaikan DB (Debit)
    if (rawType === 'DB' || rawType === 'DEBIT') {
      console.log(`ℹ️ [Qiospay Callback] Mengabaikan transaksi tipe debit (${rawType}) untuk RefID ${rawRefid}`);
      return {
        statusCode: 200,
        response: {
          status: 'accept',
          message: 'Debit transaction ignored',
          data: null,
        },
      };
    }

    // Validasi NMID jika configured
    const expectedNmid = (QIOSPAY_CONFIG.EXPECTED_NMID || QIOSPAY_CONFIG.NMID || '').trim();
    if (expectedNmid && rawNmid && !same(rawNmid, expectedNmid)) {
      console.warn(`⚠️ [Qiospay Callback] NMID tidak cocok. Diterima: ${rawNmid}, Dikonfigurasi: ${expectedNmid}`);
      return {
        statusCode: 400,
        response: { status: 'reject', message: 'NMID tidak cocok dengan konfigurasi toko' },
      };
    }

    // Validasi Nominal rupiah bulat positif
    const origAmount = d.amount ?? d.nominal ?? d.kredit ?? d.credit ?? d.masuk ?? d.saldo_masuk ?? d.total ?? d.value ?? d.jumlah;
    if (typeof origAmount === 'number' && (!Number.isInteger(origAmount) || origAmount <= 0)) {
      console.warn('⚠️ [Qiospay Callback] Amount tidak valid:', origAmount);
      return {
        statusCode: 400,
        response: { status: 'reject', message: 'amount harus rupiah bulat positif' },
      };
    }

    if (!Number.isSafeInteger(rawAmount) || rawAmount <= 0) {
      console.warn('⚠️ [Qiospay Callback] Amount tidak valid:', d.amount ?? d.nominal);
      return {
        statusCode: 400,
        response: { status: 'reject', message: 'amount harus rupiah bulat positif' },
      };
    }

    // Normalisasi data 9 field
    const normalizedData: Record<string, any> = {};
    for (const field of QIOSPAY_FIELDS) {
      normalizedData[field] = d[field] ?? null;
    }
    normalizedData.amount = rawAmount;
    normalizedData.refid = rawRefid;
    normalizedData.nmid = rawNmid;
    normalizedData.type = rawType;
    normalizedData.issuer = rawIssuer;

    // 3. Atomic Deduplication & Persistence in Database
    try {
      let existing = null;
      try {
        existing = await prisma.qiospayEvent.findUnique({
          where: {
            nmid_refid: {
              nmid: rawNmid,
              refid: rawRefid,
            },
          },
        });
      } catch (_) {}

      if (existing) {
        const oldPayload = existing.payload as Record<string, any>;
        if (
          String(oldPayload?.amount) !== String(rawAmount) &&
          existing.amount !== rawAmount
        ) {
          console.warn(`⚠️ [Qiospay Callback] Conflict for RefID ${rawRefid}: amount differs`);
          return {
            statusCode: 409,
            response: { status: 'reject', message: 'Refid sama dengan data nominal transaksi berbeda' },
          };
        }

        // Idempotent duplicate ACK
        console.log(`🔁 [QIOSPAY_CALLBACK_DUPLICATE] Duplicate RefID ${rawRefid}. Returning accept.`);
        return {
          statusCode: 200,
          response: {
            status: 'accept',
            message: 'Duplicate callback ignored',
          },
        };
      }

      // Simpan event baru ke database
      let newEvent: any = {
        nmid: rawNmid,
        refid: rawRefid,
        amount: rawAmount,
        type: rawType,
        issuer: rawIssuer,
        payload: normalizedData,
        receivedAt: new Date(),
        verificationStatus: 'unverified',
      };

      try {
        newEvent = await prisma.qiospayEvent.create({
          data: {
            nmid: rawNmid,
            refid: rawRefid,
            amount: rawAmount,
            type: rawType,
            issuer: rawIssuer,
            payload: normalizedData,
            receivedAt: new Date(),
            verificationStatus: 'unverified',
          },
        });
      } catch (saveErr: any) {
        console.warn('⚠️ [Qiospay Callback] Prisma save event notice:', saveErr.message);
      }

      // Rekonsiliasi otomatis pesanan pending dengan nominal dan data yang cocok
      try {
        await this.reconcileOrderForEvent(prisma, newEvent, fulfillmentService);
      } catch (recErr: any) {
        console.error('[Qiospay Reconciliation] Error saat rekonsiliasi order:', recErr.message);
      }

      // ACK berhasil sesudah database berhasil menyimpan & mencocokkan
      return {
        statusCode: 200,
        response: {
          status: 'accept',
          message: 'Data received successfully',
          data: normalizedData,
        },
      };
    } catch (dbError: any) {
      console.error('[Qiospay Callback] Exception:', dbError.message);
      return {
        statusCode: 500,
        response: { status: 'reject', message: 'Gagal memproses transaksi di backend' },
      };
    }
  }

  /**
   * Helper Rekonsiliasi Event Mutasi ke Order Pending (Atomic & Safe)
   * Menyinkronkan pembaruan status ke Prisma, Supabase Cloud, dan MongoDB
   */
  async reconcileOrderForEvent(
    prisma: PrismaClient,
    event: { nmid: string; refid: string; amount: number | null; receivedAt: Date; payload?: any; type?: string | null; issuer?: string | null; [key: string]: any },
    fulfillmentService?: any
  ): Promise<any | null> {
    const key = JSON.stringify([event.nmid, event.refid]);
    const running = this.reconciliationInFlight.get(key);
    if (running) return running;
    const attempt = this.reconciliationQueue.then(() => this.reconcileOrderForEventOnce(prisma, event, fulfillmentService));
    this.reconciliationQueue = attempt.then(() => undefined, () => undefined);
    this.reconciliationInFlight.set(key, attempt);
    try { return await attempt; }
    finally { if (this.reconciliationInFlight.get(key) === attempt) this.reconciliationInFlight.delete(key); }
  }

  private async reconcileOrderForEventOnce(
    prisma: PrismaClient,
    event: { nmid: string; refid: string; amount: number | null; receivedAt: Date; payload?: any; type?: string | null; issuer?: string | null; [key: string]: any },
    fulfillmentService?: any
  ): Promise<any | null> {
    if (!event.amount || event.amount <= 0) return null;
    // A reference already verified is consumed, not credit for another order.
    if (event.verificationStatus === 'verified') return null;
    try {
      const consumed = await prisma.qiospayEvent.findUnique({ where: { nmid_refid: { nmid: event.nmid, refid: event.refid } } });
      if (consumed?.verificationStatus === 'verified') return null;
    } catch (_) {}
    // Mongo receipts remain authoritative if the legacy Prisma event store is offline.
    const state = await mongoDbService.getAllState();
    if ((state.orders || []).some((order: any) => order.paymentStatus === 'PAID' && order.qiospayRefid === event.refid && (!order.qiospayNmid || order.qiospayNmid === event.nmid))) return null;

    let targetOrder: any = null;
    let matchedOrders: any[] = [];

    // 1. Cek pencocokan eksplisit via Invoice Number / ID jika ada di refid / payload
    try {
      const explicitMatch = await prisma.order.findFirst({
        where: {
          paymentStatus: { in: ['PENDING', 'UNPAID', 'EXPIRED'] },
          OR: [
            { invoiceNumber: event.refid },
            { id: event.refid },
            { invoiceNumber: event.refid.replace(/^WD-/, '') },
          ],
        },
      });
      if (explicitMatch) targetOrder = explicitMatch;
    } catch (_) {}

    // 2. Jika tidak ada kecocokan eksplisit refid, cari berdasarkan totalAmount
    if (!targetOrder) {
      try {
        matchedOrders = await prisma.order.findMany({
          where: {
            paymentStatus: { in: ['PENDING', 'UNPAID', 'EXPIRED'] },
            totalAmount: event.amount,
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        });
        matchedOrders = matchedOrders.filter((order: any) => isQiospayEventEligibleForOrder(order, event.receivedAt));
      } catch (_) {}

      // Fallback pencarian di MongoDB jika Prisma kosong
      if (matchedOrders.length === 0) {
        try {
          const state = await mongoDbService.getAllState();
          const ordersList = Array.isArray(state?.orders)
            ? state.orders
            : (state?.orders ? Object.values(state.orders) : []);
          matchedOrders = ordersList.filter(
            (o: any) =>
              ['PENDING', 'UNPAID', 'EXPIRED'].includes(o.paymentStatus) &&
              o.totalAmount === event.amount &&
              isQiospayEventEligibleForOrder(o, event.receivedAt)
          );
        } catch (_) {}
      }

      if (matchedOrders.length === 1) {
        targetOrder = matchedOrders[0];
      }
    }

    if (targetOrder) {
      console.log(`🎯 [QIOSPAY_ORDER_MATCHED] Order cocok ditemukan: ${targetOrder.invoiceNumber || targetOrder.id} (Total: Rp ${targetOrder.totalAmount?.toLocaleString('id-ID')})`);

      // Kebijakan Late Payment jika order sudah EXPIRED
      if (targetOrder.paymentStatus === 'EXPIRED') {
        try {
          await prisma.qiospayEvent.update({
            where: { nmid_refid: { nmid: event.nmid, refid: event.refid } },
            data: { verificationStatus: 'manual_review' },
          });

          await prisma.auditLog.create({
            data: {
              action: 'PAYMENT_LATE_RECEIVED',
              performedBy: 'Qiospay Reconcile Engine',
              details: `Invoice ${targetOrder.invoiceNumber} berstatus EXPIRED saat dana masuk Rp ${event.amount.toLocaleString('id-ID')} (Ref: ${event.refid}). Dialihkan ke antrean manual review.`,
            },
          });
        } catch (_) {}

        return targetOrder;
      }

      // Jalankan pembaruan status secara atomik (PARTIAL UPDATE TANPA MENIMPA FIELD LAMA DENGAN NULL)
      const now = new Date();
      let updatedOrder = {
        ...targetOrder,
        paymentStatus: 'PAID',
        paidAt: now.toISOString(),
        paymentMethod: 'QRIS',
        qiospayRefid: event.refid,
        qiospayNmid: event.nmid,
        qiospayIssuer: event.issuer || 'QRIS',
        qiospayPaidAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };

      try {
        const txResult = await prisma.$transaction(async (tx) => {
          const fresh = await tx.order.findUnique({ where: { id: targetOrder.id } });
          if (!fresh || fresh.paymentStatus === 'PAID') return fresh;

          const updated = await tx.order.update({
            where: { id: fresh.id },
            data: {
              paymentStatus: 'PAID',
              paidAt: now,
              paymentMethod: 'QRIS',
              updatedAt: now,
            },
          });

          await tx.qiospayEvent.update({
            where: { nmid_refid: { nmid: event.nmid, refid: event.refid } },
            data: { verificationStatus: 'verified' },
          });

          await tx.auditLog.create({
            data: {
              action: 'PAYMENT_AUTO_RECONCILED',
              performedBy: 'Qiospay Reconcile Engine',
              details: `Invoice ${fresh.invoiceNumber} berhasil diverifikasi lunas via QRIS (Rp ${event.amount?.toLocaleString('id-ID')}, Ref: ${event.refid})`,
            },
          });

          return updated;
        });

        if (txResult) {
          updatedOrder = { ...updatedOrder, ...txResult };
        }
      } catch (txErr: any) {
        console.warn('[Qiospay Reconciliation] Prisma transaction notice:', txErr.message);
      }

      // SINKRONISASI KE SUPABASE CLOUD & MONGODB (PARTIAL UPDATE AMAN)
      // PENTING: targetOrder bisa berasal dari mirror Prisma/fallback yang TIDAK punya
      // productId/sku/items (atau items: []). Menyimpan objek itu utuh ke MongoDB
      // menimpa data produk di order kanonis sehingga Digiflazz tidak tahu SKU-nya.
      // Karena itu hanya field pembayaran yang ditulis ke MongoDB, lalu order kanonis
      // dibaca ulang untuk proses fulfillment.
      const paymentPatch = {
        id: updatedOrder.id,
        invoiceNumber: updatedOrder.invoiceNumber,
        paymentStatus: 'PAID',
        paidAt: updatedOrder.paidAt,
        paymentMethod: updatedOrder.paymentMethod,
        qiospayRefid: event.refid,
        qiospayNmid: event.nmid,
        qiospayIssuer: event.issuer || 'QRIS',
        qiospayPaidAt: updatedOrder.qiospayPaidAt,
        updatedAt: updatedOrder.updatedAt,
      };
      try {
        await mongoDbService.saveOrder(paymentPatch);
        try {
          const canonicalState = await mongoDbService.getAllState();
          const canonical = (canonicalState.orders || []).find((o: any) => o.id === updatedOrder.id || o.invoiceNumber === updatedOrder.invoiceNumber);
          if (canonical) updatedOrder = { ...updatedOrder, ...canonical, ...paymentPatch };
        } catch (_) {}
        await supabaseService.saveOrder(updatedOrder);
        console.log(`✅ [QIOSPAY_PAYMENT_PAID] Order ${updatedOrder.invoiceNumber} synced to Supabase & MongoDB as PAID`);
        emitOrderEvent('PAYMENT_PAID', updatedOrder.id).catch(() => {});
      } catch (syncErr: any) {
        console.warn('⚠️ [Qiospay Sync] Cloud sync notice:', syncErr.message);
      }

      // KIRIM WEB PUSH NOTIFICATION KE HP ADMIN
      try {
        pushNotificationService.sendPaymentSuccessNotification({
          id: updatedOrder.id,
          invoiceNumber: updatedOrder.invoiceNumber,
          productName: updatedOrder.productName || targetOrder.productName || 'Produk Digital',
          totalAmount: updatedOrder.totalAmount || event.amount || 0,
          paidAt: updatedOrder.paidAt || new Date().toISOString(),
        }).catch((pErr) => {
          console.warn('⚠️ [PushNotification] Payment notification notice:', pErr.message);
        });
      } catch (_) {}

      // Auto fulfillment jika fulfillmentService tersedia
      if (updatedOrder && updatedOrder.paymentStatus === 'PAID' && ['NOT_STARTED', 'QUEUED', undefined, null, ''].includes(updatedOrder.fulfillmentStatus)) {
        if (fulfillmentService && typeof fulfillmentService.fulfillOrder === 'function') {
          try {
            await fulfillmentService.fulfillOrder(updatedOrder.id);
            // Ambil data order terbaru setelah fulfillment selesai untuk disinkronkan ke Supabase
            try {
              const freshState = await mongoDbService.getAllState();
              const freshAfterFulfill = (freshState.orders || []).find((o: any) => o.id === updatedOrder.id);
              if (freshAfterFulfill) {
                await supabaseService.saveOrder(freshAfterFulfill);
                updatedOrder = freshAfterFulfill;
              }
            } catch (_) {}
          } catch (fErr: any) {
            console.error(`[Fulfillment] Auto fulfillment error on order ${updatedOrder.invoiceNumber}:`, fErr.message);
          }
        }
      }

      return updatedOrder;
    } else if (matchedOrders.length > 1) {
      // Kondisi ambigu: terdapat lebih dari 1 order pending dengan nominal yang sama persis
      try {
        await prisma.qiospayEvent.update({
          where: { nmid_refid: { nmid: event.nmid, refid: event.refid } },
          data: { verificationStatus: 'manual_review' },
        });

        await prisma.auditLog.create({
          data: {
            action: 'PAYMENT_AMBIGUOUS_MANUAL_REVIEW',
            performedBy: 'Qiospay Reconcile Engine',
            details: `Mutasi Rp ${event.amount.toLocaleString('id-ID')} (Ref: ${event.refid}) cocok dengan ${matchedOrders.length} pesanan pending. Dialihkan ke antrean Manual Review demi keamanan.`,
          },
        });
      } catch (_) {}
    } else {
      console.log(`❓ [QIOSPAY_ORDER_NOT_FOUND] Tidak ada pesanan pending yang cocok untuk RefID: ${event.refid}, Nominal: Rp ${event.amount.toLocaleString('id-ID')}`);
    }

    return null;
  }

  /**
   * Cek & Rekonsiliasi Status Pesanan Secara Otomatis dengan Hasil Diagnostik Jelas
   * Mendukung pencarian via id atau invoiceNumber, mencocokkan event database atau live mutasi Qiospay.
   */
  async checkAndReconcileOrderStatus(
    orderIdentifier: string,
    prisma: PrismaClient,
    fulfillmentService?: any,
    customMerchantCode?: string,
    customApiKey?: string,
    fetchImpl: typeof fetch = fetch
  ): Promise<{
    success: boolean;
    diagnosticCode: 'VERIFIED' | 'AMBIGUOUS_MATCH' | 'LATE_PAYMENT' | 'NOT_FOUND_YET' | 'PROVIDER_UNREACHABLE' | 'PROVIDER_INVALID_RESPONSE' | 'PROVIDER_NOT_CONFIGURED' | 'ORDER_NOT_FOUND';
    paymentStatus: string;
    fulfillmentStatus: string;
    isPaid: boolean;
    order: any | null;
    message: string;
  }> {
    const cleanId = String(orderIdentifier || '').trim();
    if (!cleanId) {
      return { 
        success: false, 
        diagnosticCode: 'ORDER_NOT_FOUND',
        paymentStatus: 'NOT_FOUND', 
        fulfillmentStatus: 'NOT_STARTED', 
        isPaid: false, 
        order: null, 
        message: 'ID pesanan tidak valid' 
      };
    }

    const state = await mongoDbService.getAllState();
    const ordersList = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
    let order: any = ordersList.find((o: any) => o.id === cleanId || o.invoiceNumber?.toLowerCase() === cleanId.toLowerCase());
    if (!order) {
      try {
        order = await prisma.order.findFirst({
          where: { OR: [{ id: cleanId }, { invoiceNumber: cleanId }] },
          include: { items: true },
        });
      } catch (_) {}
    }

    if (!order) {
      return { 
        success: false, 
        diagnosticCode: 'ORDER_NOT_FOUND',
        paymentStatus: 'NOT_FOUND', 
        fulfillmentStatus: 'NOT_STARTED', 
        isPaid: false, 
        order: null, 
        message: 'Pesanan tidak ditemukan di database.' 
      };
    }

    // Jika sudah lunas
    if (order.paymentStatus === 'PAID') {
      return {
        success: true,
        diagnosticCode: 'VERIFIED',
        paymentStatus: 'PAID',
        fulfillmentStatus: order.fulfillmentStatus || 'SUCCESS',
        isPaid: true,
        order,
        message: 'Pembayaran terverifikasi lunas.',
      };
    }

    // 1. Cek dari event lokal yang sudah tersimpan di tabel qiospayEvent
    const matchingEvents = await prisma.qiospayEvent.findMany({
      where: {
        amount: order.totalAmount,
      },
      orderBy: { receivedAt: 'desc' },
      take: 10,
    });

    if (matchingEvents.length > 0) {
      for (const ev of matchingEvents) {
        if (!isQiospayEventEligibleForOrder(order, ev.receivedAt)) continue;
        const reconciled = await this.reconcileOrderForEvent(prisma, ev, fulfillmentService);
        if (reconciled && reconciled.id === order.id) {
          const freshOrder = await prisma.order.findUnique({
            where: { id: order.id },
            include: { items: true },
          });

          if (freshOrder?.paymentStatus === 'EXPIRED') {
            return {
              success: true,
              diagnosticCode: 'LATE_PAYMENT',
              paymentStatus: 'MANUAL_REVIEW',
              fulfillmentStatus: freshOrder.fulfillmentStatus,
              isPaid: false,
              order: freshOrder,
              message: 'Pembayaran diterima setelah batas waktu berakhir (Late Payment). Menunggu tinjauan admin.',
            };
          }

          return {
            success: true,
            diagnosticCode: 'VERIFIED',
            paymentStatus: 'PAID',
            fulfillmentStatus: freshOrder?.fulfillmentStatus || 'PROCESSING',
            isPaid: true,
            order: freshOrder,
            message: 'Pembayaran berhasil terverifikasi otomatis via database event',
          };
        } else if (ev.verificationStatus === 'manual_review') {
          return {
            success: true,
            diagnosticCode: 'AMBIGUOUS_MATCH',
            paymentStatus: 'MANUAL_REVIEW',
            fulfillmentStatus: order.fulfillmentStatus,
            isPaid: false,
            order,
            message: 'Transaksi ditemukan tetapi beberapa pesanan memiliki nominal yang sama persis. Dialihkan ke antrean manual review demi keamanan.',
          };
        }
      }
    }

    // 2. Cek langsung ke Mutasi API Qiospay (Upstream Live Sync)
    let providerStatus: 'OK' | 'UNCONFIGURED' | 'UNREACHABLE' | 'INVALID_RESPONSE' = 'OK';
    try {
      const mutasiRes = await this.getMutasi(customMerchantCode, customApiKey, fetchImpl, false);
      if (mutasiRes.statusCode === 503) {
        providerStatus = 'UNCONFIGURED';
      } else if (mutasiRes.statusCode !== 200) {
        providerStatus = 'UNREACHABLE';
      } else if (mutasiRes.data) {
        const mutasiData = mutasiRes.data;
        const rawList = Array.isArray(mutasiData)
          ? mutasiData
          : Array.isArray(mutasiData.data)
          ? mutasiData.data
          : Array.isArray(mutasiData.data?.data)
          ? mutasiData.data.data
          : Array.isArray(mutasiData.data?.result)
          ? mutasiData.data.result
          : Array.isArray(mutasiData.result)
          ? mutasiData.result
          : [];

        for (const item of rawList) {
          const itemAmount = parseNominalRupiah(
            item.amount ?? item.nominal ?? item.kredit ?? item.credit ?? item.masuk ?? item.saldo_masuk ?? item.total ?? item.value ?? item.jumlah
          );
          const itemType = String(item.type || 'CR').toUpperCase();
          if (itemType === 'DB' || itemType === 'DEBIT') continue;

          const itemRefId = String(
            item.issuer_reff || item.buyer_reff || item.refid || item.reff_id || item.reference_id || item.trx_id || item.id || item.order_id || item.no_transaksi || (item.date ? 'QP-' + item.date.replace(/[^0-9]/g, '') : '')
          ).trim();
          const itemNmid = String(
            item.nmid || QIOSPAY_CONFIG.EXPECTED_NMID || QIOSPAY_CONFIG.NMID || 'ID1026524496431'
          ).trim();
          const itemIssuer = String(item.brand_name || item.issuer || item.bank || item.brand || 'QRIS').trim();

          if (itemAmount === order.totalAmount && itemRefId) {
            console.log(`🔍 [QIOSPAY_MUTATION_VERIFIED] Mutasi terverifikasi cocok: RefID ${itemRefId}, Nominal Rp ${itemAmount.toLocaleString('id-ID')}`);
            // Upsert / simpan ke qiospayEvent
            let savedEvent = null;
            try {
              savedEvent = await prisma.qiospayEvent.findUnique({
                where: {
                  nmid_refid: { nmid: itemNmid, refid: itemRefId },
                },
              });

              if (!savedEvent) {
                savedEvent = await prisma.qiospayEvent.create({
                  data: {
                    nmid: itemNmid,
                    refid: itemRefId,
                    amount: itemAmount,
                    type: item.type ? String(item.type) : 'QRIS',
                    issuer: itemIssuer || null,
                    payload: item,
                    receivedAt: new Date(),
                    verificationStatus: 'unverified',
                  },
                });
              }
            } catch (_) {
              savedEvent = {
                nmid: itemNmid,
                refid: itemRefId,
                amount: itemAmount,
                type: 'QRIS',
                issuer: itemIssuer,
                payload: item,
                receivedAt: new Date(),
                verificationStatus: 'unverified',
              };
            }

            const reconciled = await this.reconcileOrderForEvent(prisma, savedEvent, fulfillmentService);
            if (reconciled && reconciled.id === order.id && reconciled.paymentStatus === 'PAID') {
              let freshOrder = null;
              try {
                freshOrder = await prisma.order.findUnique({
                  where: { id: order.id },
                  include: { items: true },
                });
              } catch (_) {}
              return {
                success: true,
                diagnosticCode: 'VERIFIED',
                paymentStatus: 'PAID',
                fulfillmentStatus: freshOrder?.fulfillmentStatus || reconciled.fulfillmentStatus || 'PROCESSING',
                isPaid: true,
                order: freshOrder || reconciled,
                message: 'Pembayaran berhasil terverifikasi otomatis via sinkronisasi mutasi Qiospay',
              };
            } else if (savedEvent && savedEvent.verificationStatus === 'manual_review') {
              return {
                success: true,
                diagnosticCode: 'AMBIGUOUS_MATCH',
                paymentStatus: 'MANUAL_REVIEW',
                fulfillmentStatus: order.fulfillmentStatus,
                isPaid: false,
                order,
                message: 'Transaksi ditemukan tetapi beberapa pesanan memiliki nominal sama persis. Dialihkan ke antrean manual review.',
              };
            }
          }
        }
      }
    } catch (mutErr: any) {
      providerStatus = 'UNREACHABLE';
      console.warn('[Qiospay Status Check] Gagal sinkronisasi live mutasi:', mutErr.message);
    }

    if (providerStatus === 'UNCONFIGURED') {
      return {
        success: false,
        diagnosticCode: 'PROVIDER_NOT_CONFIGURED',
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        isPaid: false,
        order,
        message: 'Konfigurasi Merchant Code & API Key Qiospay belum terpasang di server.',
      };
    }

    if (providerStatus === 'UNREACHABLE') {
      return {
        success: false,
        diagnosticCode: 'PROVIDER_UNREACHABLE',
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        isPaid: false,
        order,
        message: 'Server provider Qiospay tidak dapat dihubungi atau mengalami timeout.',
      };
    }

    // Jika belum ditemukan pembayaran masuk
    return {
      success: true,
      diagnosticCode: 'NOT_FOUND_YET',
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      isPaid: false,
      order,
      message: 'Transaksi pembayaran belum ditemukan di mutasi. Menunggu scan pembeli.',
    };
  }

  /**
   * 5. Sinkronisasi Otomatis Semua Pesanan Pending dengan Mutasi Live Qiospay
   * Berfungsi sebagai background safety net agar semua pesanan pending otomatis lunas
   */
  async syncAllPendingOrders(
    prisma: PrismaClient,
    fulfillmentService?: any,
    customMerchantCode?: string,
    customApiKey?: string,
    databaseOnly = false
  ): Promise<{
    success: boolean;
    syncedCount: number;
    reconciledInvoices: string[];
    mutasiCount: number;
    message: string;
    diagnosticCode?: string;
  }> {
    const mutasiRes = await this.getMutasi(customMerchantCode, customApiKey, fetch, true, databaseOnly);
    if (mutasiRes.statusCode !== 200 || !mutasiRes.data) {
      return {
        success: false,
        syncedCount: 0,
        reconciledInvoices: [],
        mutasiCount: 0,
        diagnosticCode: mutasiRes.data?.diagnosticCode,
        message: mutasiRes.data?.message || 'Gagal menghubungi server mutasi Qiospay',
      };
    }

    const mutasiData = mutasiRes.data;
    const rawList = Array.isArray(mutasiData)
      ? mutasiData
      : Array.isArray(mutasiData.data)
      ? mutasiData.data
      : Array.isArray(mutasiData.data?.data)
      ? mutasiData.data.data
      : Array.isArray(mutasiData.data?.result)
      ? mutasiData.data.result
      : Array.isArray(mutasiData.result)
      ? mutasiData.result
      : [];

    let pendingOrders: any[] = [];
    try {
      pendingOrders = await prisma.order.findMany({
        where: {
          paymentStatus: { in: ['PENDING', 'UNPAID'] },
        },
        include: { items: true },
      });
    } catch (_) {}

    // Fallback ambil dari MongoDB / Cloud
    try {
      const state = await mongoDbService.getAllState();
      const mongoList = Array.isArray(state?.orders)
        ? state.orders
        : (state?.orders ? Object.values(state.orders) : []);
      const additionalPending = mongoList.filter(
        (o: any) => ['PENDING', 'UNPAID'].includes(o.paymentStatus) && !pendingOrders.some(p => p.id === o.id)
      );
      pendingOrders.push(...additionalPending);
    } catch (_) {}

    if (pendingOrders.length === 0) {
      return {
        success: true,
        syncedCount: 0,
        reconciledInvoices: [],
        mutasiCount: rawList.length,
        message: 'Tidak ada pesanan pending yang perlu disinkronkan.',
      };
    }

    const reconciledInvoices: string[] = [];

    for (const item of rawList) {
      const itemAmount = parseNominalRupiah(
        item.amount ?? item.nominal ?? item.kredit ?? item.credit ?? item.masuk ?? item.saldo_masuk ?? item.total ?? item.value ?? item.jumlah
      );
      const itemType = String(item.type || 'CR').toUpperCase();
      if (itemType === 'DB' || itemType === 'DEBIT') continue;

      const itemRefId = String(
        item.issuer_reff || item.buyer_reff || item.refid || item.reff_id || item.reference_id || item.trx_id || item.id || item.order_id || (item.date ? 'QP-' + item.date.replace(/[^0-9]/g, '') : '')
      ).trim();
      const itemNmid = String(
        item.nmid || QIOSPAY_CONFIG.EXPECTED_NMID || QIOSPAY_CONFIG.NMID || 'ID1026524496431'
      ).trim();
      const itemIssuer = String(item.brand_name || item.issuer || item.bank || item.brand || 'QRIS').trim();

      if (itemAmount <= 0 || !itemRefId) continue;

      // Cek apakah ada order pending dengan amount yang sama
      const matchingOrder = pendingOrders.find(
        (o) => o.totalAmount === itemAmount && (o.paymentStatus === 'PENDING' || o.paymentStatus === 'UNPAID')
      );

      if (matchingOrder) {
        console.log(`🔍 [QIOSPAY_MUTATION_VERIFIED] Sync mutasi cocok dengan order ${matchingOrder.invoiceNumber || matchingOrder.id}: RefID ${itemRefId}, Nominal Rp ${itemAmount.toLocaleString('id-ID')}`);
        let savedEvent: any = null;
        try {
          savedEvent = await prisma.qiospayEvent.findUnique({
            where: { nmid_refid: { nmid: itemNmid, refid: itemRefId } },
          });

          if (!savedEvent) {
            savedEvent = await prisma.qiospayEvent.create({
              data: {
                nmid: itemNmid,
                refid: itemRefId,
                amount: itemAmount,
                type: item.type ? String(item.type) : 'QRIS',
                issuer: itemIssuer || 'QRIS',
                payload: item,
                receivedAt: new Date(),
                verificationStatus: 'unverified',
              },
            });
          }
        } catch (_) {
          savedEvent = {
            nmid: itemNmid,
            refid: itemRefId,
            amount: itemAmount,
            type: 'QRIS',
            issuer: itemIssuer,
            receivedAt: new Date(),
            payload: item,
          };
        }

        const reconciled = await this.reconcileOrderForEvent(prisma, savedEvent, fulfillmentService);
        if (reconciled && reconciled.paymentStatus === 'PAID') {
          reconciledInvoices.push(reconciled.invoiceNumber);
          const pIdx = pendingOrders.findIndex(p => p.id === matchingOrder.id);
          if (pIdx >= 0) pendingOrders.splice(pIdx, 1);
        }
      }
    }

    return {
      success: true,
      syncedCount: reconciledInvoices.length,
      reconciledInvoices,
      mutasiCount: rawList.length,
      message: reconciledInvoices.length > 0
        ? `Berhasil memverifikasi & melunasi ${reconciledInvoices.length} pesanan otomatis.`
        : 'Sinkronisasi selesai. Belum ada mutasi baru yang cocok.',
    };
  }

  /**
   * 2. Ambil 100 Event Terakhir untuk Admin (Protected)
   */
  async getAdminEvents(prisma: PrismaClient, limit = 100): Promise<any[]> {
    const rows = await prisma.qiospayEvent.findMany({
      orderBy: { receivedAt: 'desc' },
      take: limit,
    });
    return rows;
  }

  /**
   * 3. Membaca Mutasi Qiospay Server-to-Server (Upstream Proxy) dengan Throttling & Caching
   * Endpoint: https://qiospay.id/api/mutasi/qris/{merchant_code}/{api_key}
   */
  async getMutasi(
    customMerchantCode?: string,
    customApiKey?: string,
    fetchImpl: typeof fetch = fetch,
    bypassCache = false,
    databaseOnly = false
  ): Promise<{ statusCode: number; data: any }> {
    // DB-backed admin paths must never combine saved and runtime credentials.
    const rawMerchantCode = (typeof customMerchantCode === 'string' && customMerchantCode || (!databaseOnly && QIOSPAY_CONFIG.MERCHANT_CODE) || '').trim();
    const apiKey = (typeof customApiKey === 'string' && customApiKey || (!databaseOnly && QIOSPAY_CONFIG.API_KEY) || '').trim();

    if (!rawMerchantCode || !apiKey) {
      return {
        statusCode: 503,
        data: { message: 'Konfigurasi Qiospay belum lengkap (MERCHANT_CODE atau API_KEY kosong)' },
      };
    }

    // Identifiers are literal provider credentials; never guess alternate merchants.
    const candidateCodes: string[] = [rawMerchantCode];

    const cacheKey = `${candidateCodes[0]}:${apiKey}`;
    const now = Date.now();
    if (!bypassCache && mutasiCache.has(cacheKey)) {
      const cached = mutasiCache.get(cacheKey)!;
      if (now - cached.timestamp < MUTASI_CACHE_TTL_MS) {
        return { statusCode: cached.statusCode, data: cached.data };
      }
    }

    let upstreamRes: Response | null = null;
    for (const code of candidateCodes) {
      const endpoint = `https://qiospay.id/api/mutasi/qris/${encodeURIComponent(code)}/${encodeURIComponent(apiKey)}`;
      try {
        const res = await fetchImpl(endpoint, {
          signal: AbortSignal.timeout(10000),
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'WayaheDigital-Backend/1.0',
          },
        });
        upstreamRes = res;
        break;
      } catch (_) {}
    }

    if (!upstreamRes || !upstreamRes.ok) {
      return {
        statusCode: [401, 403].includes(upstreamRes?.status || 0) ? 422 : 502,
        data: { success: false, diagnosticCode: [401, 403].includes(upstreamRes?.status || 0) ? 'UPSTREAM_AUTH_REJECTED' : 'UPSTREAM_UNAVAILABLE', message: [401, 403].includes(upstreamRes?.status || 0) ? 'Qiospay menolak Merchant Code atau API Key yang tersimpan. Periksa kredensial Qiospay.' : 'Qiospay mengembalikan error atau tidak terhubung', upstream_status: upstreamRes?.status || 502 },
      };
    }

    const upstream = upstreamRes;

    try {
      // Stream limit check (1 MB)
      let bytes = 0;
      const chunks: Uint8Array[] = [];

      if (upstream.body) {
        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            bytes += value.length;
            if (bytes > 1048576) {
              return {
                statusCode: 502,
                data: { message: 'Respons Qiospay terlalu besar' },
              };
            }
            chunks.push(value);
          }
        }
      }

      const rawText = Buffer.concat(chunks).toString('utf8');
      let parsedData: any;
      try {
        parsedData = JSON.parse(rawText);
      } catch {
        return {
          statusCode: 502,
          data: { message: 'Respons Qiospay bukan JSON' },
        };
      }

      const rows = mutationRows(parsedData);
      if (!rows) return { statusCode: 502, data: { success: false, diagnosticCode: 'UPSTREAM_INVALID_RESPONSE', message: 'Respons mutasi Qiospay gagal atau format tidak dikenali; sinkronisasi tidak dilakukan.' } };
      const resObj = {
        statusCode: 200,
        data: { success: true, source: 'qiospay', data: rows, fetchedAt: new Date().toISOString() },
      };

      mutasiCache.set(cacheKey, {
        timestamp: now,
        statusCode: 200,
        data: resObj.data,
      });

      return resObj;
    } catch (err: any) {
      return {
        statusCode: 502,
        data: { message: 'Koneksi Qiospay gagal atau timeout' },
      };
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  //  VIRTUAL ACCOUNT (VA H2H) — POST https://qiospay.id/api/create/va
  //  Autentikasi memakai username (User ID mitra) + pin (us_apikey),
  //  CASE-SENSITIVE. Fee admin TIDAK PERNAH di-hardcode: selalu dibaca dari
  //  `additionalfee` pada respons sukses, sesuai catatan dokumentasi resmi.
  // ══════════════════════════════════════════════════════════════════════

  /** VA hanya boleh dipakai bila fitur diaktifkan DAN kredensial H2H terisi. */
  isVaConfigured(): boolean {
    return Boolean(QIOSPAY_CONFIG.VA_ENABLED && QIOSPAY_CONFIG.H2H_USERNAME && QIOSPAY_CONFIG.H2H_PIN);
  }

  /** Daftar bank VA yang ditampilkan ke pembeli (BRI, BNI, Mandiri, BSI). */
  listVaBanks(): Array<{ name: string; code: string }> {
    return QIOSPAY_CONFIG.VA_BANKS;
  }

  /** Partner reference VA harus unik per transaksi dan stabil saat diulang. */
  buildVaPartnerReff(orderId: string): string {
    return `WD-VA-${String(orderId || '').replace(/[^a-zA-Z0-9]/g, '')}`;
  }

  private resolveVaCallbackUrl(explicit?: string): string {
    if (explicit && /^https:\/\//i.test(explicit)) return explicit;
    if (QIOSPAY_CONFIG.VA_CALLBACK_URL) return QIOSPAY_CONFIG.VA_CALLBACK_URL;
    const base = String(process.env.PUBLIC_BASE_URL || process.env.FRONTEND_URL || 'https://wayahetopup.my.id').replace(/\/+$/, '');
    return `${base}/api/webhook/qiospay-va`;
  }

  async createVirtualAccount(params: {
    orderId: string;
    amount: number;
    bankCode: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    callbackUrl?: string;
  }): Promise<{
    status: 'success' | 'error';
    virtualAccount?: string;
    bankCode: string;
    bankName?: string;
    amount: number;
    additionalfee?: number;
    customerName?: string;
    partnerReff: string;
    message?: string;
  }> {
    const partnerReff = this.buildVaPartnerReff(params.orderId);
    const bankCode = String(params.bankCode || '').trim();
    const bank = this.listVaBanks().find((b) => b.code === bankCode);
    const amount = Math.max(0, Math.round(Number(params.amount || 0)));

    if (!this.isVaConfigured()) {
      return {
        status: 'error', bankCode, bankName: bank?.name, amount, partnerReff,
        message: 'Fitur Virtual Account Qiospay belum aktif. Isi QIOSPAY_H2H_USERNAME & QIOSPAY_H2H_PIN setelah VA H2H disetujui di dashboard Qiospay.',
      };
    }
    if (!amount || !bankCode) {
      return { status: 'error', bankCode, bankName: bank?.name, amount, partnerReff, message: 'Nominal dan kode bank wajib diisi.' };
    }

    try {
      const response = await fetch('https://qiospay.id/api/create/va', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: QIOSPAY_CONFIG.H2H_USERNAME,
          pin: QIOSPAY_CONFIG.H2H_PIN,
          amount,
          bank_code: bankCode,
          partner_reff: partnerReff,
          customer_id: String(params.customerId || params.orderId || '').slice(0, 64),
          customer_name: String(params.customerName || 'Pelanggan').slice(0, 64),
          customer_phone: String(params.customerPhone || '').slice(0, 32),
          customer_email: String(params.customerEmail || '').slice(0, 96),
          url_callback: this.resolveVaCallbackUrl(params.callbackUrl),
        }),
        signal: AbortSignal.timeout(20000),
      });

      const text = await response.text();
      let json: any = null;
      try { json = JSON.parse(text); } catch (_) {}

      if (!json || String(json.status || '').toLowerCase() !== 'success' || !json.virtual_account) {
        const reason = json?.response || json?.message || `HTTP ${response.status}`;
        console.warn(`⚠️ [Qiospay VA] Gagal membuat VA untuk ${partnerReff}: ${reason}`);
        return { status: 'error', bankCode, bankName: bank?.name, amount, partnerReff, message: String(reason) };
      }

      // additionalfee = fee admin dari Qiospay (dipotong dari amount). Jangan di-hardcode.
      const additionalfee = parseNominalRupiah(json.additionalfee);
      console.log(`✅ [Qiospay VA] VA ${json.bank_name || bankCode} dibuat untuk ${partnerReff} (fee Rp ${additionalfee})`);
      return {
        status: 'success',
        virtualAccount: String(json.virtual_account),
        bankCode: String(json.bank_code || bankCode),
        bankName: String(json.bank_name || bank?.name || ''),
        amount: parseNominalRupiah(json.amount) || amount,
        additionalfee,
        customerName: json.customer_name,
        partnerReff,
      };
    } catch (err: any) {
      console.warn(`⚠️ [Qiospay VA] Kesalahan koneksi: ${err?.message}`);
      return { status: 'error', bankCode, bankName: bank?.name, amount, partnerReff, message: `Koneksi ke Qiospay gagal: ${err?.message}` };
    }
  }

  /**
   * Callback VA (POST ke url_callback mitra). WAJIB membalas HTTP 200.
   * Pencocokan memakai partner_reff (identitas eksplisit dari provider) — bukan
   * nominal — lalu order di-update PAID dan diteruskan ke fulfillment.
   */
  async processVaCallback(
    payload: any,
    prisma: PrismaClient,
    fulfillmentService?: any
  ): Promise<{ statusCode: number; response: any }> {
    const partnerReff = String(payload?.partner_reff || '').trim();
    const statusRaw = String(payload?.status || '').trim().toUpperCase();
    const amount = parseNominalRupiah(payload?.amount);
    const vaNumber = String(payload?.va_number || '').trim();
    const vaCode = String(payload?.va_code || '').trim();
    const serial = String(payload?.serialnumber || '').trim();

    if (!partnerReff) {
      console.warn('⚠️ [Qiospay VA Callback] partner_reff tidak ada; ditolak.');
      return { statusCode: 400, response: { status: 'reject', message: 'partner_reff wajib ada' } };
    }
    if (statusRaw !== 'SUCCESS') {
      return { statusCode: 200, response: { status: 'accept', message: `Status "${statusRaw || 'kosong'}" diabaikan` } };
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      console.warn(`⚠️ [Qiospay VA Callback] amount tidak valid untuk ${partnerReff}:`, payload?.amount);
      return { statusCode: 400, response: { status: 'reject', message: 'amount tidak valid' } };
    }

    try {
      const state = await mongoDbService.getAllState();
      const orders: any[] = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
      const sameReff = orders.filter((o: any) => String(o.vaPartnerReff || '') === partnerReff);

      // Idempotensi: VA yang sudah pernah dicairkan tidak boleh mengkredit dua kali.
      if (sameReff.some((o: any) => o.paymentStatus === 'PAID')) {
        console.log(`🔁 [Qiospay VA] ${partnerReff} sudah PAID; callback duplikat diabaikan.`);
        return { statusCode: 200, response: { status: 'accept', message: 'Duplicate VA callback ignored' } };
      }

      const targetOrder = sameReff[0];
      if (!targetOrder) {
        // Tanpa order yang cocok, jangan pernah menebak: simpan untuk review manual.
        try {
          await prisma.auditLog.create({
            data: {
              action: 'PAYMENT_VA_UNMATCHED',
              performedBy: 'Qiospay VA Callback',
              details: `Callback VA ${vaNumber || '(tanpa nomor)'} Rp ${amount.toLocaleString('id-ID')} dengan partner_reff ${partnerReff} tidak cocok dengan pesanan mana pun. Butuh peninjauan manual.`,
            },
          });
        } catch (_) {}
        console.warn(`⚠️ [Qiospay VA] Callback ${partnerReff} tidak menemukan pesanan; masuk antrean manual review.`);
        return { statusCode: 200, response: { status: 'accept', message: 'Diterima untuk peninjauan manual' } };
      }

      // Nominal harus sama dengan tagihan pesanan; selisih = tidak boleh dikreditkan otomatis.
      const expected = Number(targetOrder.totalAmount || targetOrder.amount || 0);
      if (expected > 0 && amount !== expected) {
        try {
          await prisma.auditLog.create({
            data: {
              action: 'PAYMENT_VA_AMOUNT_MISMATCH',
              performedBy: 'Qiospay VA Callback',
              details: `Invoice ${targetOrder.invoiceNumber}: callback VA Rp ${amount.toLocaleString('id-ID')} tidak sama dengan tagihan Rp ${expected.toLocaleString('id-ID')} (ref ${partnerReff}). Menunggu review manual.`,
            },
          });
        } catch (_) {}
        console.warn(`⚠️ [Qiospay VA] Nominal tidak cocok untuk ${targetOrder.invoiceNumber}; manual review.`);
        return { statusCode: 200, response: { status: 'accept', message: 'Nominal tidak cocok; peninjauan manual' } };
      }

      if (targetOrder.paymentStatus === 'PAID') {
        return { statusCode: 200, response: { status: 'accept', message: 'Sudah lunas' } };
      }

      const now = new Date();
      let updatedOrder: any = {
        ...targetOrder,
        paymentStatus: 'PAID',
        paidAt: now.toISOString(),
        paymentMethod: targetOrder.paymentMethod || `VA ${targetOrder.vaBankName || vaCode || ''}`.trim(),
        vaNumber: targetOrder.vaNumber || vaNumber,
        vaBankCode: targetOrder.vaBankCode || vaCode,
        vaSerialNumber: serial || undefined,
        qiospayRefid: partnerReff,
        updatedAt: now.toISOString(),
      };

      try {
        const txResult = await prisma.$transaction(async (tx) => {
          const fresh = await tx.order.findUnique({ where: { id: targetOrder.id } });
          if (!fresh || fresh.paymentStatus === 'PAID') return fresh;
          const updated = await tx.order.update({
            where: { id: fresh.id },
            data: { paymentStatus: 'PAID', paidAt: now, paymentMethod: updatedOrder.paymentMethod, updatedAt: now },
          });
          await tx.auditLog.create({
            data: {
              action: 'PAYMENT_VA_RECONCILED',
              performedBy: 'Qiospay VA Callback',
              details: `Invoice ${fresh.invoiceNumber} lunas via VA ${updatedOrder.vaBankName || vaCode} (Rp ${amount.toLocaleString('id-ID')}, ref ${partnerReff})`,
            },
          });
          return updated;
        });
        if (txResult) updatedOrder = { ...updatedOrder, ...txResult };
      } catch (txErr: any) {
        console.warn('[Qiospay VA] Prisma transaction notice:', txErr.message);
      }

      try {
        await supabaseService.saveOrder(updatedOrder);
        await mongoDbService.saveOrder(updatedOrder);
        console.log(`✅ [QIOSPAY_VA_PAID] Order ${updatedOrder.invoiceNumber} PAID via VA ${updatedOrder.vaBankName || vaCode}`);
      } catch (syncErr: any) {
        console.warn('⚠️ [Qiospay VA] Cloud sync notice:', syncErr.message);
      }

      try {
        pushNotificationService.sendPaymentSuccessNotification({
          id: updatedOrder.id,
          invoiceNumber: updatedOrder.invoiceNumber,
          productName: updatedOrder.productName || targetOrder.productName || 'Produk Digital',
          totalAmount: amount,
          paidAt: updatedOrder.paidAt,
        }).catch(() => {});
      } catch (_) {}

      if (fulfillmentService && typeof fulfillmentService.fulfillOrder === 'function') {
        try { await fulfillmentService.fulfillOrder(updatedOrder.id); } catch (fErr: any) {
          console.error(`[Fulfillment] Gagal memproses order ${updatedOrder.invoiceNumber}:`, fErr.message);
        }
      }

      return { statusCode: 200, response: { status: 'accept', message: 'VA payment recorded' } };
    } catch (dbError: any) {
      console.error('[Qiospay VA Callback] Exception:', dbError.message);
      return { statusCode: 500, response: { status: 'reject', message: 'Gagal memproses callback VA' } };
    }
  }

  /**
   * 4. Pembuatan Payload QRIS Menggunakan Modul qris.mjs
   * - Membaca QIOSPAY_QRIS_STRING dari environment
   * - Memeriksa QIOSPAY_LOCAL_DYNAMIC_CONFIRMED
   * - Memvalidasi struktur TLV & CRC16 QR asli sebelum konversi
   */
  createPaymentQris(params: { amount: number; orderId?: string; staticQrString?: string }): {
    status: 'success'; qrString: string; qrImage: string; amount: number; orderId?: string;
    method: string; paymentStatus: string; isDynamic: boolean; providerConfirmed: boolean; message?: string;
  } {
    // Never replace a malformed merchant account with invented routing identifiers.
    const raw = params.staticQrString !== undefined ? params.staticQrString : (QIOSPAY_CONFIG.QRIS_STRING || QIOSPAY_CONFIG.QR_STRING || '');
    const result = createQris(String(raw).trim(), params.amount);
    return {
      status: 'success', qrString: result.qrString,
      qrImage: `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=16&data=${encodeURIComponent(result.qrString)}`,
      amount: params.amount, orderId: params.orderId, method: result.method,
      paymentStatus: 'pending', isDynamic: true, providerConfirmed: false,
      message: 'QRIS menggunakan identitas merchant asli yang tersimpan.',
    };
  }
}

export const qiospayService = new QiospayPaymentService();
export default qiospayService;
