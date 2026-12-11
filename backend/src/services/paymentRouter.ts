import { QIOSPAY_CONFIG } from '../config/apikeys.js';
import { qiospayService } from './qiospay.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';

/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  PAYMENT GATEWAY ROUTER (QIOSPAY / KLIKQRIS / KIPAY)         ║
 * ║  Menyesuaikan harga produk secara dinamis & real-time        ║
 * ║  Kredensial disimpan aman di backend/.env & database         ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

export type ActiveGateway = 'QIOSPAY' | 'KLIKQRIS' | 'KIPAY' | 'QRIS' | 'NONE';

export interface PaymentSessionResult {
  gateway: ActiveGateway;
  token: string;
  redirectUrl?: string;
  qrString?: string;
  qrImage?: string;
  fee?: number;
  totalPayment?: number;
  expiredAt?: string;
  isDynamic?: boolean;
  isSandbox?: boolean;
  vaNumber?: string;
  vaBankCode?: string;
  vaBankName?: string;
  partnerReff?: string;
}

export interface PaymentChannel {
  id: string;
  gateway: ActiveGateway;
  kind: 'QRIS' | 'VA';
  label: string;
  bankName?: string;
  bankCode?: string;
  method: string;
  minAmount: number;
  unavailable?: boolean;
  unavailableReason?: string;
}

export function listPaymentChannels(): PaymentChannel[] {
  const channels: PaymentChannel[] = [];

  if (isQiospayActive()) {
    channels.push({
      id: 'qiospay_qris',
      gateway: 'QIOSPAY',
      kind: 'QRIS',
      label: 'QRIS (semua e-wallet & m-banking)',
      method: 'qris',
      minAmount: 1,
    });
    const vaReady = qiospayService.isVaConfigured();
    for (const bank of qiospayService.listVaBanks()) {
      channels.push({
        id: `qiospay_va_${bank.code}`,
        gateway: 'QIOSPAY',
        kind: 'VA',
        label: `Virtual Account ${bank.name}`,
        bankName: bank.name,
        bankCode: bank.code,
        method: `va:${bank.code}`,
        minAmount: 10000,
        unavailable: !vaReady,
        unavailableReason: vaReady ? undefined : 'VA H2H Qiospay belum diaktifkan/kredensial belum diisi',
      });
    }
  }

  if (klikqrisService.isConfigured()) {
    channels.push({
      id: 'klikqris_qris',
      gateway: 'KLIKQRIS',
      kind: 'QRIS',
      label: 'QRIS KlikQRIS (semua e-wallet & m-banking)',
      method: 'qris',
      minAmount: 1000,
    });
  }

  if (kipayService.isConfigured()) {
    channels.push({
      id: 'kipay_qris',
      gateway: 'KIPAY',
      kind: 'QRIS',
      label: 'QRIS KiPay (semua e-wallet & m-banking)',
      method: 'qris',
      minAmount: 1000,
    });
  }

  return channels;
}

function isQiospayActive(): boolean {
  const code = process.env.QIOSPAY_MERCHANT_CODE || QIOSPAY_CONFIG.MERCHANT_CODE;
  const key = process.env.QIOSPAY_API_KEY || QIOSPAY_CONFIG.API_KEY;
  return Boolean(code && key);
}

export function detectActiveGateway(): ActiveGateway {
  const preferred = String(process.env.PAYMENT_GATEWAY_PROVIDER || '').toUpperCase();
  if (preferred === 'KLIKQRIS' && klikqrisService.isConfigured()) return 'KLIKQRIS';
  if (preferred === 'KIPAY' && kipayService.isConfigured()) return 'KIPAY';
  if (preferred === 'QIOSPAY' && isQiospayActive()) return 'QIOSPAY';
  if (klikqrisService.isConfigured()) return 'KLIKQRIS';
  if (kipayService.isConfigured()) return 'KIPAY';
  if (isQiospayActive()) return 'QIOSPAY';
  return 'KLIKQRIS';
}

export function listActiveGateways(): ActiveGateway[] {
  const list: ActiveGateway[] = [];
  if (klikqrisService.isConfigured()) list.push('KLIKQRIS');
  if (kipayService.isConfigured()) list.push('KIPAY');
  if (isQiospayActive()) list.push('QIOSPAY');
  if (list.length === 0) list.push('KLIKQRIS');
  return list;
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
  const gateway = params.preferredGateway || detectActiveGateway();
  const requestedMethod = String(params.paymentMethod || '').trim().toLowerCase();
  const qiospayVaMatch = requestedMethod.match(/^va:(\d+)$/);

  if (gateway === 'KLIKQRIS' && !qiospayVaMatch) {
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

  if (gateway === 'KIPAY' && !qiospayVaMatch) {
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

  if (qiospayVaMatch) {
    const bankCode = qiospayVaMatch[1];
    const vaRes = await qiospayService.createVirtualAccount({
      orderId: params.orderId,
      amount: dynamicAmount,
      bankCode,
      customerId: params.orderId,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      customerEmail: params.customerEmail,
    });
    if (vaRes.status !== 'success' || !vaRes.virtualAccount) {
      throw new Error(vaRes.message || 'Virtual Account Qiospay gagal dibuat. Silakan pilih QRIS atau coba lagi.');
    }
    return {
      gateway: 'QIOSPAY',
      token: vaRes.partnerReff,
      partnerReff: vaRes.partnerReff,
      vaNumber: vaRes.virtualAccount,
      vaBankCode: vaRes.bankCode,
      vaBankName: vaRes.bankName,
      fee: vaRes.additionalfee || 0,
      totalPayment: vaRes.amount || dynamicAmount,
      isDynamic: true,
    };
  }

  const depositId = `QP-${params.orderId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const savedSettings = await mongoDbService.getSettingsFromDatabase();
  const staticQrString = String(savedSettings.qiospayQrString || savedSettings.staticQrisString || '').trim();
  if (!staticQrString) throw new Error('QRIS Qiospay asli belum tersimpan di dashboard admin.');
  const qrisRes = qiospayService.createPaymentQris({
    amount: dynamicAmount,
    orderId: params.orderId,
    staticQrString,
  });

  return {
    gateway: gateway === 'QIOSPAY' || isQiospayActive() ? 'QIOSPAY' : 'QRIS',
    token: depositId,
    qrString: qrisRes.qrString,
    qrImage: qrisRes.qrImage,
    totalPayment: dynamicAmount,
    isDynamic: qrisRes.isDynamic,
  };
}

export function logGatewayStatus(): void {
  console.log('── Payment Gateway Status ────────────────────────');
  if (isQiospayActive()) {
    console.log('  ✅ Qiospay QRIS — Gateway Live Terhubung');
  }
  if (klikqrisService.isConfigured()) {
    console.log('  ✅ KlikQRIS — Gateway Terhubung');
  }
  if (kipayService.isConfigured()) {
    console.log('  ✅ KiPay — Gateway Terhubung');
  }
  console.log(`  🎯 Gateway Utama Aktif: ${detectActiveGateway()}`);
}
