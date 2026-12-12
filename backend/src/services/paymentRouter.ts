import { KLIKQRIS_CONFIG, MYPG_CONFIG } from '../config/apikeys.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { myPgService } from './mypg.js';
import { mongoDbService } from './mongodbService.js';

/**
 * ======================================================================
 *  PAYMENT GATEWAY ROUTER (KLIKQRIS / KIPAY / MY PG)
 *  Menyesuaikan harga produk secara dinamis & real-time
 *  Kredensial disimpan aman di backend/.env & database
 * ======================================================================
 */

export type ActiveGateway = 'KLIKQRIS' | 'KIPAY' | 'MYPG' | 'NONE';

export interface PaymentSessionResult {
  gateway: ActiveGateway;
  token: string;
  redirectUrl?: string;
  qrString?: string;
  qrImage?: string;
  partnerReff?: string;
  vaNumber?: string;
  vaBankCode?: string;
  vaBankName?: string;
  fee?: number;
  totalPayment: number;
  expiredAt?: string;
  isDynamic: boolean;
  isSandbox?: boolean;
  isVirtualAccount?: boolean;
}

export interface PaymentChannel {
  id: string;
  gateway: string;
  kind: 'QRIS' | 'VA' | 'CARD';
  label: string;
  method: string;
  minAmount: number;
  bankName?: string;
  bankCode?: string;
  unavailable?: boolean;
  unavailableReason?: string;
}

export function listPaymentChannels(): PaymentChannel[] {
  const channels: PaymentChannel[] = [];
  const active = detectActiveGateway();

  // MY PG - QRIS (Personal Gateway, QRIS milik sendiri, MDR 0%)
  if (active === 'MYPG') {
    channels.push({
      id: 'mypg_qris',
      gateway: 'MYPG',
      kind: 'QRIS',
      label: 'QRIS MY PG (QRIS sendiri - MDR 0%)',
      method: 'mypg_qris',
      minAmount: 1,
    });
  }

  // KlikQRIS - QRIS
  if (active === 'KLIKQRIS') {
    channels.push({
      id: 'klikqris_qris',
      gateway: 'KLIKQRIS',
      kind: 'QRIS',
      label: 'QRIS (semua e-wallet & m-banking)',
      method: 'qris',
      minAmount: 1,
    });
  }

  // KiPay - QRIS
  if (active === 'KIPAY') {
    channels.push({
      id: 'kipay_qris',
      gateway: 'KIPAY',
      kind: 'QRIS',
      label: 'QRIS KiPay',
      method: 'kipay_qris',
      minAmount: 1000,
    });
  }

  return channels;
}

function isKlikqrisActive(): boolean {
  const code = process.env.KLIKQRIS_MERCHANT_ID || KLIKQRIS_CONFIG.MERCHANT_ID;
  const key = process.env.KLIKQRIS_API_KEY || KLIKQRIS_CONFIG.API_KEY;
  return Boolean(code && key);
}

function isMyPgEnabled(): boolean {
  return MYPG_CONFIG.ENABLED && myPgService.isConfigured();
}

/** Gateway terpilih di admin (eksklusif: hanya satu yang aktif). */
export function getSelectedGateway(): 'KLIKQRIS' | 'KIPAY' | 'MYPG' {
  const preferred = String(process.env.PAYMENT_GATEWAY_PROVIDER || '').trim().toUpperCase();
  console.log('[DEBUG getSelectedGateway] PAYMENT_GATEWAY_PROVIDER =', process.env.PAYMENT_GATEWAY_PROVIDER, '→ preferred =', preferred);
  if (preferred === 'MYPG') return 'MYPG';
  if (preferred === 'KIPAY') return 'KIPAY';
  return 'KLIKQRIS';
}

/**
 * Deteksi gateway aktif:
 * 1. Jika KIPAY dipilih & tersedia → KIPAY
 * 2. Jika MYPG dipilih & tersedia → MYPG
 * 3. Jika KLIKQRIS dipilih & tersedia → KLIKQRIS
 * 4. Fallback: cek MYPG jika KLIKQRIS tidak tersedia
 * 5. NONE jika semua tidak tersedia
 */
export function detectActiveGateway(): ActiveGateway {
  const selected = getSelectedGateway();

  // KIPAY dipilih
  if (selected === 'KIPAY') {
    return kipayService.isConfigured() ? 'KIPAY' : 'NONE';
  }

  // MYPG dipilih
  if (selected === 'MYPG') {
    return isMyPgEnabled() ? 'MYPG' : 'NONE';
  }

  // KLIKQRIS dipilih (default)
  if (klikqrisService.isConfigured()) {
    return 'KLIKQRIS';
  }

  // Fallback ke MYPG jika KLIKQRIS tidak tersedia
  if (isMyPgEnabled()) {
    return 'MYPG';
  }

  return 'NONE';
}

export function listActiveGateways(): ActiveGateway[] {
  const active = detectActiveGateway();
  return active === 'NONE' ? [] : [active];
}

export async function createPaymentSession(params: {
  orderId: string;
  grossAmount: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  preferredGateway?: ActiveGateway;
  paymentMethod?: string;
  items: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
  }>;
}): Promise<PaymentSessionResult> {
  const dynamicAmount = Math.max(0, Math.round(Number(params.grossAmount || 0)));
  const gateway = detectActiveGateway();

  if (gateway === 'NONE') {
    const sel = getSelectedGateway();
    const names: Record<ActiveGateway, string> = {
      KLIKQRIS: 'KlikQRIS',
      KIPAY: 'KiPay',
      MYPG: 'MY PG',
      NONE: 'payment',
    };
    throw new Error(`Pembayaran ${names[sel]} belum dikonfigurasi. Silakan hubungi admin.`);
  }

  const requestedMethod = String(params.paymentMethod || '').trim().toLowerCase();

  // ─── MYPG (utama) ────────────────────────────────────────────────────
  // Jika MYPG gagal, otomatis fallback ke KLIKQRIS (endpoint berbeda:
  // /api/qris/create vs /api/qrisv2/create) agar transaksi tetap bisa diproses.
  if (gateway === 'MYPG') {
    let myPgError: Error | null = null;
    try {
      const myPgRes = await myPgService.createTransaction({
        orderId: params.orderId,
        amount: dynamicAmount,
        customerName: params.customerName,
      });
      return {
        gateway: 'MYPG',
        token: myPgRes.orderId,
        redirectUrl: myPgRes.directUrl,
        qrImage: myPgRes.qrImage,
        fee: 0,
        totalPayment: myPgRes.totalAmount,
        expiredAt: myPgRes.expiredAt,
        isDynamic: true,
        isSandbox: myPgRes.isSandbox,
      };
    } catch (err: any) {
      myPgError = err;
      console.warn(`[PaymentRouter] MYPG gagal (gateway utama), mencoba fallback ke KLIKQRIS: ${err.message}`);
    }

    // Fallback ke KLIKQRIS jika MYPG gagal
    if (klikqrisService.isConfigured()) {
      try {
        const klikRes = await klikqrisService.createTransaction({
          orderId: params.orderId,
          amount: dynamicAmount,
          customerName: params.customerName,
        });
        console.log(`[PaymentRouter] KLIKQRIS fallback berhasil: ${klikRes.orderId}`);
        return {
          gateway: 'KLIKQRIS',
          token: klikRes.orderId,
          redirectUrl: klikRes.redirectUrl,
          qrImage: klikRes.qrImage,
          fee: klikRes.uniqueAmount,
          totalPayment: klikRes.totalAmount,
          expiredAt: klikRes.expiredAt,
          isDynamic: true,
          isSandbox: klikRes.isSandbox,
        };
      } catch (klikErr: any) {
        console.warn(`[PaymentRouter] KLIKQRIS fallback juga gagal: ${klikErr.message}`);
      }
    }

    // Kedua gateway gagal — lempar error MYPG asli
    throw myPgError || new Error('Gagal membuat pesanan: tidak dapat terhubung ke payment gateway.');
  }

  // ─── KLIKQRIS ─────────────────────────────────────────────────────────
  if (gateway === 'KLIKQRIS') {
    const klikRes = await klikqrisService.createTransaction({
      orderId: params.orderId,
      amount: dynamicAmount,
      customerName: params.customerName,
    });
    return {
      gateway: 'KLIKQRIS',
      token: klikRes.orderId,
      redirectUrl: klikRes.redirectUrl,
      qrImage: klikRes.qrImage,
      fee: klikRes.uniqueAmount,
      totalPayment: klikRes.totalAmount,
      expiredAt: klikRes.expiredAt,
      isDynamic: true,
      isSandbox: klikRes.isSandbox,
    };
  }

  // ─── KIPAY ────────────────────────────────────────────────────────────
  if (gateway === 'KIPAY') {
    const kipayRes = await kipayService.createTransaction({
      orderId: params.orderId,
      amount: dynamicAmount,
    });
    return {
      gateway: 'KIPAY',
      token: kipayRes.trxId,
      partnerReff: kipayRes.trxId,
      qrString: kipayRes.qrString,
      qrImage: kipayRes.qrUrl,
      fee: kipayRes.fee,
      totalPayment: kipayRes.totalAmount,
      isDynamic: true,
      isSandbox: kipayRes.isSandbox,
    };
  }

  throw new Error('Tidak ada gateway pembayaran yang tersedia. Silakan hubungi admin.');
}

export function logGatewayStatus(): void {
  console.log('── Payment Gateway Status ────────────────────────');
  if (isKlikqrisActive()) {
    console.log('  ✅ KlikQRIS — Gateway Live Terhubung');
  }
  if (klikqrisService.isConfigured()) {
    console.log('  ✅ KlikQRIS — Gateway Terhubung');
  }
  if (kipayService.isConfigured()) {
    console.log('  ✅ KiPay — Gateway Terhubung');
  }
  if (myPgService.isConfigured()) {
    console.log('  ✅ MY PG (Personal Gateway) — Terhubung');
  }
  console.log(`  🎯 Gateway Utama Aktif: ${detectActiveGateway()}`);
}
