import axios from 'axios';
import { KLIKQRIS_CONFIG } from '../config/apikeys.js';

export interface MyPgCreateParams {
  orderId: string;
  amount: number;
  customerName?: string;
}

export interface MyPgCreateResult {
  orderId: string;
  amount: number;
  totalAmount: number;
  status: string;
  directUrl?: string;
  qrUrl?: string;
  qrImage?: string;
  expiredAt?: string;
  signature?: string;
  isSandbox: boolean;
}

class MyPgService {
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
      mode: 'MY PG (Personal Gateway)',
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

  async createTransaction(params: MyPgCreateParams, attempt = 1): Promise<MyPgCreateResult> {
    this.refreshConfig();
    if (!this.merchantId || !this.apiKey) {
      throw new Error('MY PG belum dikonfigurasi. Lengkapi ID Merchant dan API Key di Pengaturan API.');
    }

    const payload: Record<string, any> = {
      order_id: params.orderId,
      id_merchant: this.merchantId,
      amount: Math.round(params.amount),
    };
    if (params.customerName) {
      payload.keterangan = `Order ${params.orderId} - ${params.customerName}`;
    }

    const url = this.getApiUrl('qrisv2/create');
    const resp = await axios.post(url, payload, {
      headers: this.getHeaders(),
      timeout: 15000,
      validateStatus: () => true,
    });

    if (resp.status >= 400) {
      // OFFLINE_HOURS: jangan retry, ini kondisi wajib (00:00–05:59 WIB)
      if (resp.data?.error === 'OFFLINE_HOURS') {
        throw new Error('Pembayaran QRIS sedang tutup (00:00 - 05:59 WIB). Silakan coba lagi mulai pukul 06:00 WIB');
      }
      // Server error (500/502/503): retry hingga 2x dengan jeda eksponensial
      if (resp.status >= 500 && attempt < 3) {
        const delay = 1000 * Math.pow(2, attempt - 1); // 1s, 2s
        console.warn(`[MYPG] Server error HTTP ${resp.status}, retry ke-${attempt + 1} dalam ${delay}ms...`);
        await new Promise((r) => setTimeout(r, delay));
        return this.createTransaction(params, attempt + 1);
      }
      const msg = resp.data?.message || `MY PG menolak transaksi (HTTP ${resp.status})`;
      throw new Error(msg);
    }

    const body = resp.data;
    if (!body || body.status === false || !body.data) {
      // Body invalid tapi HTTP-nya OK: mungkin error sesaat, retry 1x
      if (attempt < 3) {
        const delay = 1000 * Math.pow(2, attempt - 1);
        console.warn(`[MYPG] Response invalid (status=${body?.status}), retry ke-${attempt + 1} dalam ${delay}ms...`);
        await new Promise((r) => setTimeout(r, delay));
        return this.createTransaction(params, attempt + 1);
      }
      throw new Error(body?.message || 'Gagal membuat transaksi MY PG');
    }

    const d = body.data;
    const amount = Number(d.amount ?? params.amount);
    const totalAmount = Number(d.total_amount ?? amount);

    return {
      orderId: String(d.order_id || params.orderId),
      amount,
      totalAmount,
      status: String(d.status || 'PENDING'),
      directUrl: d.direct_url || undefined,
      qrUrl: d.qris_url || undefined,
      qrImage: d.qris_image || d.qris_url || undefined,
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

    const url = this.getApiUrl(`qrisv2/status/${encodeURIComponent(this.merchantId)}/${encodeURIComponent(orderId)}`);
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
      return { ok: false, message: 'ID Merchant atau API Key MY PG belum diisi.', isSandbox: this.isSandbox };
    }

    try {
      const probeOrderId = `PING-${Date.now()}`;
      const url = this.getApiUrl(`qrisv2/status/${encodeURIComponent(this.merchantId)}/${encodeURIComponent(probeOrderId)}`);
      const resp = await axios.get(url, {
        headers: this.getHeaders(),
        timeout: 10000,
        validateStatus: () => true,
      });

      if (resp.status === 401 || resp.status === 403) {
        return {
          ok: false,
          message: `Autentikasi MY PG ditolak (HTTP ${resp.status}): ${resp.data?.message || 'Periksa API Key dan ID Merchant'}`,
          isSandbox: this.isSandbox,
        };
      }

      if (resp.status >= 500) {
        return {
          ok: false,
          message: `Server MY PG merespons error HTTP ${resp.status}`,
          isSandbox: this.isSandbox,
        };
      }

      return {
        ok: true,
        message: `Koneksi MY PG (${this.isSandbox ? 'Sandbox' : 'Production'}) berhasil diverifikasi.`,
        isSandbox: this.isSandbox,
      };
    } catch (error: any) {
      return {
        ok: false,
        message: `Gagal menghubungi MY PG: ${error?.message || 'Network error'}`,
        isSandbox: this.isSandbox,
      };
    }
  }
}

export const myPgService = new MyPgService();
export default myPgService;
