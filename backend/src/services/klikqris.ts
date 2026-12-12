import axios from 'axios';
import { KLIKQRIS_CONFIG } from '../config/apikeys.js';

export interface KlikqrisCreateParams {
  orderId: string;
  amount: number;
  customerName?: string;
  callbackUrl?: string;
}

export interface KlikqrisCreateResult {
  orderId: string;
  merchantName: string;
  amount: number;
  uniqueAmount: number;
  totalAmount: number;
  status: string;
  qrImage?: string;
  qrUrl?: string;
  redirectUrl?: string;
  expiredAt?: string;
  signature?: string;
  isSandbox: boolean;
}

class KlikqrisService {
  private merchantId: string;
  private apiKey: string;
  private baseUrl: string;
  private isSandbox: boolean;
  private merchantName: string;
  private webhookUrl: string;

  constructor() {
    this.merchantId = KLIKQRIS_CONFIG.MERCHANT_ID;
    this.apiKey = KLIKQRIS_CONFIG.API_KEY;
    this.baseUrl = (KLIKQRIS_CONFIG.BASE_URL || 'https://klikqris.com').replace(/\/+$/, '');
    this.isSandbox = KLIKQRIS_CONFIG.IS_SANDBOX;
    this.merchantName = KLIKQRIS_CONFIG.MERCHANT_NAME || 'WAYAHE DIGITAL';
    this.webhookUrl = KLIKQRIS_CONFIG.WEBHOOK_URL || '';
  }

  refreshConfig() {
    this.merchantId = process.env.KLIKQRIS_MERCHANT_ID || KLIKQRIS_CONFIG.MERCHANT_ID || '';
    this.apiKey = process.env.KLIKQRIS_API_KEY || KLIKQRIS_CONFIG.API_KEY || '';
    this.baseUrl = (process.env.KLIKQRIS_BASE_URL || KLIKQRIS_CONFIG.BASE_URL || 'https://klikqris.com').replace(/\/+$/, '');
    this.isSandbox = process.env.KLIKQRIS_SANDBOX === 'true';
    this.merchantName = process.env.KLIKQRIS_MERCHANT_NAME || KLIKQRIS_CONFIG.MERCHANT_NAME || 'WAYAHE DIGITAL';
    this.webhookUrl = process.env.KLIKQRIS_WEBHOOK_URL || KLIKQRIS_CONFIG.WEBHOOK_URL || '';
  }

  isConfigured(): boolean {
    this.refreshConfig();
    return Boolean(this.merchantId && this.apiKey);
  }

  getConfigSummary() {
    this.refreshConfig();
    return {
      configured: this.isConfigured(),
      merchantId: this.merchantId,
      merchantName: this.merchantName,
      baseUrl: this.baseUrl,
      isSandbox: this.isSandbox,
      webhookUrl: this.webhookUrl,
    };
  }

  private getApiUrl(path: string): string {
    const cleanPath = path.replace(/^\/+/, '');
    const prefix = this.isSandbox ? '/api/sandbox' : '/api';
    return `${this.baseUrl}${prefix}/${cleanPath}`;
  }

  private getHeaders() {
    return {
      'Content-Type': 'application/json',
      'x-api-key': this.apiKey,
      'id_merchant': this.merchantId,
    };
  }

  async createTransaction(params: KlikqrisCreateParams): Promise<KlikqrisCreateResult> {
    this.refreshConfig();
    if (!this.merchantId || !this.apiKey) {
      throw new Error('KlikQRIS belum dikonfigurasi. Lengkapi ID Merchant dan API Key di Pengaturan API.');
    }

    const payload: Record<string, any> = {
      order_id: params.orderId,
      id_merchant: this.merchantId,
      amount: Math.round(params.amount),
      keterangan: params.customerName ? `Order ${params.orderId} - ${params.customerName}` : `Order ${params.orderId}`,
    };
    const callbackUrl = params.callbackUrl || this.webhookUrl;
    if (callbackUrl) {
      payload.callback_url = callbackUrl;
    }

    const url = this.getApiUrl('qris/create');
    const resp = await axios.post(url, payload, {
      headers: this.getHeaders(),
      timeout: 15000,
      validateStatus: () => true,
    });
    if (resp.status >= 400) {
      const msg = resp.data?.error === 'OFFLINE_HOURS'
        ? 'Pembayaran QRIS sedang tutup (00:00 - 05:59 WIB). Silakan coba lagi mulai pukul 06:00 WIB'
        : (resp.data?.message || `KlikQRIS menolak transaksi (HTTP ${resp.status})`);
      throw new Error(msg);
    }

    const body = resp.data;
    if (!body || body.status === false || !body.data) {
      throw new Error(body?.message || 'Gagal membuat transaksi KlikQRIS');
    }

    const d = body.data;
    const baseAmount = Number(d.amount ?? params.amount);
    const uniqueAmount = Number(d.amount_uniq ?? 0);
    const totalAmount = Number(d.total_amount ?? (baseAmount + uniqueAmount));

    return {
      orderId: String(d.order_id || params.orderId),
      merchantName: String(d.nama_toko || this.merchantName),
      amount: baseAmount,
      uniqueAmount,
      totalAmount,
      status: String(d.status || 'PENDING'),
      qrImage: d.qris_image || d.qris_url || undefined,
      qrUrl: d.qris_url || undefined,
      redirectUrl: d.redirect_url || undefined,
      expiredAt: d.expired_at || undefined,
      signature: d.signature || undefined,
      isSandbox: this.isSandbox,
    };
  }

  async getOrderStatus(orderId: string): Promise<{ ok: boolean; status: string; paid: boolean; data?: any }> {
    this.refreshConfig();
    if (!this.merchantId || !this.apiKey) {
      return { ok: false, status: 'UNCONFIGURED', paid: false };
    }

    const url = this.getApiUrl(`qris/status/${encodeURIComponent(orderId)}`);
    const resp = await axios.get(url, {
      headers: this.getHeaders(),
      timeout: 12000,
      validateStatus: (s) => s < 500,
    });

    const body = resp.data;
    if (resp.status >= 400 || !body || body.status === false) {
      return { ok: false, status: String(body?.status || 'UNKNOWN'), paid: false, data: body };
    }

    const d = body.data || body;
    const rawStatus = String(d.status || 'PENDING').toUpperCase();
    const paid = rawStatus === 'PAID' || rawStatus === 'SUCCESS' || rawStatus === 'SETTLEMENT';
    return { ok: true, status: rawStatus, paid, data: d };
  }

  async testConnection(): Promise<{ ok: boolean; message: string; isSandbox: boolean }> {
    this.refreshConfig();
    if (!this.merchantId || !this.apiKey) {
      return { ok: false, message: 'ID Merchant atau API Key KlikQRIS belum diisi.', isSandbox: this.isSandbox };
    }

    try {
      const probeOrderId = `PING-${Date.now()}`;
      const url = this.getApiUrl(`qris/status/${probeOrderId}`);
      const resp = await axios.get(url, {
        headers: this.getHeaders(),
        timeout: 10000,
        validateStatus: () => true,
      });

      if (resp.status === 401 || resp.status === 403) {
        return {
          ok: false,
          message: `Autentikasi KlikQRIS ditolak (HTTP ${resp.status}): ${resp.data?.message || 'Periksa API Key dan ID Merchant'}`,
          isSandbox: this.isSandbox,
        };
      }

      if (resp.status >= 500) {
        return {
          ok: false,
          message: `Server KlikQRIS merespons error HTTP ${resp.status}`,
          isSandbox: this.isSandbox,
        };
      }

      return {
        ok: true,
        message: `Koneksi KlikQRIS (${this.isSandbox ? 'Sandbox' : 'Production'}) berhasil diverifikasi.`,
        isSandbox: this.isSandbox,
      };
    } catch (error: any) {
      return {
        ok: false,
        message: `Gagal menghubungi KlikQRIS: ${error?.message || 'Network error'}`,
        isSandbox: this.isSandbox,
      };
    }
  }
}

export const klikqrisService = new KlikqrisService();
export default klikqrisService;
