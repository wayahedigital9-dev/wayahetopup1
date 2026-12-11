import { QIOSPAY_CONFIG } from '../config/apikeys.js';
import { qiospayService } from './qiospay.js';
import { mongoDbService } from './mongodbService.js';

/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  PAYMENT GATEWAY ROUTER (QIOSPAY QRIS & VIRTUAL ACCOUNT)     ║
 * ║  Menyesuaikan harga produk secara dinamis & real-time        ║
 * ║  Kredensial disimpan aman di backend/.env & database         ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

export type ActiveGateway = 'QIOSPAY' | 'QRIS' | 'NONE';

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

  return channels;
}

function isQiospayActive(): boolean {
  const code = QIOSPAY_CONFIG.MERCHANT_CODE;
  const key = QIOSPAY_CONFIG.API_KEY;
  return Boolean(code && key);
}

export function detectActiveGateway(): ActiveGateway {
  if (isQiospayActive()) return 'QIOSPAY';
  return 'QRIS';
}

export function listActiveGateways(): ActiveGateway[] {
  const list: ActiveGateway[] = [];
  if (isQiospayActive()) list.push('QIOSPAY');
  list.push('QRIS');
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
  console.log(`  🎯 Gateway Utama Aktif: ${detectActiveGateway()}`);
}
