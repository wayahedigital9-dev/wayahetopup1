import crypto from 'crypto';
import axios from 'axios';
import { KIPAY_CONFIG } from '../config/apikeys.js';

export interface KipayCreateParams {
  orderId: string;
  amount: number;
}

export interface KipayCreateResult {
  trxId: string;
  mode: string;
  isSandbox: boolean;
  requestedAmount: number;
  uniqueCode: number;
  totalAmount: number;
  fee: number;
  feeBearer: string;
  status: string;
  note: string;
  qrString?: string;
  qrUrl?: string;
  createdAt?: string;
}

class KipayService {
  private apiKey: string;
  private webhookSecret: string;
  private baseUrl: string;
  private merchantName: string;
  private webhookUrl: string;

  constructor() {
    this.apiKey = KIPAY_CONFIG.API_KEY;
    this.webhookSecret = KIPAY_CONFIG.WEBHOOK_SECRET;
    this.baseUrl = (KIPAY_CONFIG.BASE_URL || 'https://api.kipay.biz.id').replace(/\/+$/, '');
    this.merchantName = KIPAY_CONFIG.MERCHANT_NAME || 'WAYAHE DIGITAL';
    this.webhookUrl = KIPAY_CONFIG.WEBHOOK_URL || '';
  }

  refreshConfig() {
    this.apiKey = process.env.KIPAY_API_KEY || KIPAY_CONFIG.API_KEY || '';
    this.webhookSecret = process.env.KIPAY_WEBHOOK_SECRET || KIPAY_CONFIG.WEBHOOK_SECRET || '';
    this.baseUrl = (process.env.KIPAY_BASE_URL || KIPAY_CONFIG.BASE_URL || 'https://api.kipay.biz.id').replace(/\/+$/, '');
    this.merchantName = process.env.KIPAY_MERCHANT_NAME || KIPAY_CONFIG.MERCHANT_NAME || 'WAYAHE DIGITAL';
    this.webhookUrl = process.env.KIPAY_WEBHOOK_URL || KIPAY_CONFIG.WEBHOOK_URL || '';
  }

  isConfigured(): boolean {
    this.refreshConfig();
    return Boolean(this.apiKey);
  }

  getConfigSummary() {
    this.refreshConfig();
    return {
      configured: this.isConfigured(),
      hasWebhookSecret: Boolean(this.webhookSecret),
      merchantName: this.merchantName,
      baseUrl: this.baseUrl,
      webhookUrl: this.webhookUrl,
    };
  }

  async createTransaction(params: KipayCreateParams): Promise<KipayCreateResult> {
    this.refreshConfig();
    if (!this.apiKey) {
      throw new Error('KiPay belum dikonfigurasi. Lengkapi Project API Key (apg_...) di Pengaturan API.');
    }

    const url = `${this.baseUrl}/api/pay/${encodeURIComponent(this.apiKey)}/transactions`;
    const resp = await axios.post(
      url,
      {
        amount: Math.round(params.amount),
        note: params.orderId,
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 15000,
        validateStatus: () => true,
      }
    );

    const d = resp.data;
    if (resp.status >= 400) {
      const raw = String(d?.error || d?.message || '');
      if (/amount/i.test(raw) && /1000/.test(raw)) throw new Error('Minimal pembayaran QRIS Rp 1.000');
      throw new Error(raw || `KiPay menolak transaksi (HTTP ${resp.status})`);
    }
    if (!d || !d.trx_id) {
      throw new Error(d?.message || d?.error || 'Gagal membuat transaksi KiPay');
    }

    return {
      trxId: String(d.trx_id),
      mode: String(d.mode || 'production'),
      isSandbox: String(d.mode || '').toLowerCase() === 'sandbox',
      requestedAmount: Number(d.requested_amount ?? params.amount),
      uniqueCode: Number(d.unique_code ?? 0),
      totalAmount: Number(d.amount ?? params.amount),
      fee: Number(d.fee_amount ?? 0),
      feeBearer: String(d.fee_bearer || 'merchant'),
      status: String(d.status || 'pending'),
      note: String(d.note || params.orderId),
      qrString: d.qr_payload || undefined,
      qrUrl: d.qr_url || `${this.baseUrl}/api/pay/${encodeURIComponent(this.apiKey)}/transactions/${encodeURIComponent(d.trx_id)}/qr.png`,
      createdAt: d.created_at || undefined,
    };
  }

  async getOrderStatus(trxId: string): Promise<{ ok: boolean; status: string; paid: boolean; data?: any }> {
    this.refreshConfig();
    if (!this.apiKey || !trxId) {
      return { ok: false, status: 'UNCONFIGURED', paid: false };
    }

    const url = `${this.baseUrl}/api/pay/${encodeURIComponent(this.apiKey)}/transactions/${encodeURIComponent(trxId)}`;
    const resp = await axios.get(url, {
      timeout: 12000,
      validateStatus: (s) => s < 500,
    });

    const d = resp.data;
    if (resp.status >= 400 || !d) {
      return { ok: false, status: 'UNKNOWN', paid: false, data: d };
    }

    const rawStatus = String(d.status || 'pending').toUpperCase();
    const paid = rawStatus === 'PAID' || rawStatus === 'SUCCESS' || rawStatus === 'SETTLEMENT';
    return { ok: true, status: rawStatus, paid, data: d };
  }

  verifyWebhookSignature(params: {
    timestamp?: string;
    deliveryId?: string;
    rawBody: string;
    signatureHeader?: string;
  }): { valid: boolean; reason?: string } {
    this.refreshConfig();
    if (!this.webhookSecret) {
      return { valid: false, reason: 'KIPAY_WEBHOOK_SECRET belum dikonfigurasi' };
    }
    const { timestamp, deliveryId, rawBody, signatureHeader } = params;
    if (!timestamp || !deliveryId || !signatureHeader) {
      return { valid: false, reason: 'Header webhook KiPay tidak lengkap' };
    }

    const expectedHex = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(`${timestamp}.${deliveryId}.${rawBody}`)
      .digest('hex');
    const expected = `sha256=${expectedHex}`;

    const a = Buffer.from(signatureHeader, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'Panjang signature tidak cocok' };
    }

    const ok = crypto.timingSafeEqual(a, b);
    return ok ? { valid: true } : { valid: false, reason: 'Signature HMAC KiPay tidak valid' };
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    this.refreshConfig();
    if (!this.apiKey) {
      return { ok: false, message: 'API Key KiPay (apg_...) belum diisi.' };
    }

    try {
      const probeTrxId = `PING-${Date.now()}`;
      const url = `${this.baseUrl}/api/pay/${encodeURIComponent(this.apiKey)}/transactions/${probeTrxId}`;
      const resp = await axios.get(url, {
        timeout: 10000,
        validateStatus: () => true,
      });

      if (resp.status === 401 || resp.status === 403) {
        return {
          ok: false,
          message: `API Key KiPay ditolak (HTTP ${resp.status}): ${resp.data?.message || resp.data?.error || 'Unauthorized'}`,
        };
      }

      if (resp.status >= 500) {
        return {
          ok: false,
          message: `Server KiPay merespons error HTTP ${resp.status}`,
        };
      }

      return {
        ok: true,
        message: 'Koneksi KiPay API berhasil diverifikasi.',
      };
    } catch (error: any) {
      return {
        ok: false,
        message: `Gagal menghubungi KiPay API: ${error?.message || 'Network error'}`,
      };
    }
  }
}

export const kipayService = new KipayService();
export default kipayService;
