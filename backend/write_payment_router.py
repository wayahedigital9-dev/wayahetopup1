#!/usr/bin/env python3
"""
paymentRouter.ts - Versi tanpa Qiospay, hanya KlikQRIS & KiPay
"""
content = '''import { KLIKQRIS_CONFIG } from '../config/apikeys.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';

/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  PAYMENT GATEWAY ROUTER (KLIKQRIS / KIPAY)                   ║
 * ║  Menyesuaikan harga produk secara dinamis & real-time        ║
 * ║  Kredensial disimpan aman di backend/.env & database         ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

export type ActiveGateway = 'KLIKQRIS' | 'KIPAY' | 'QRIS' | 'NONE';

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

  // KlikQRIS - QRIS
  if (klikqrisService.isConfigured()) {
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
  if (kipayService.isConfigured()) {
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

export function detectActiveGateway(): ActiveGateway {
  const preferred = String(process.env.PAYMENT_GATEWAY_PROVIDER || '').toUpperCase();
  
  if (preferred === 'KLIKQRIS' && klikqrisService.isConfigured()) return 'KLIKQRIS';
  if (preferred === 'KIPAY' && kipayService.isConfigured()) return 'KIPAY';
  if (preferred === 'QRIS') {
    if (klikqrisService.isConfigured()) return 'KLIKQRIS';
    if (kipayService.isConfigured()) return 'KIPAY';
  }
  
  // Auto-detect
  if (klikqrisService.isConfigured()) return 'KLIKQRIS';
  if (kipayService.isConfigured()) return 'KIPAY';
  
  return 'NONE';
}

export function listActiveGateways(): ActiveGateway[] {
  const gateways: ActiveGateway[] = [];
  if (klikqrisService.isConfigured()) gateways.push('KLIKQRIS');
  if (kipayService.isConfigured()) gateways.push('KIPAY');
  return gateways;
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

  // KLIKQRIS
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

  // KIPAY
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

  // Fallback ke KlikQRIS jika tersedia
  if (klikqrisService.isConfigured()) {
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

  // Fallback ke KiPay
  if (kipayService.isConfigured()) {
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
  console.log(`  🎯 Gateway Utama Aktif: ${detectActiveGateway()}`);
}
'''

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print("✅ paymentRouter.ts ditulis ulang")
print(f"   QIOSPAY: {content.count('QIOSPAY')}")
print(f"   qiospay: {content.lower().count('qiospay')}")
