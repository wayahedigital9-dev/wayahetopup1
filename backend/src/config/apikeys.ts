import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
console.log('[DEBUG dotenv#1] CWD .env → PAYMENT_GATEWAY_PROVIDER =', process.env.PAYMENT_GATEWAY_PROVIDER);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
console.log('[DEBUG dotenv#2] ../../.env → PAYMENT_GATEWAY_PROVIDER =', process.env.PAYMENT_GATEWAY_PROVIDER);
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
console.log('[DEBUG dotenv#3] ../../../.env → PAYMENT_GATEWAY_PROVIDER =', process.env.PAYMENT_GATEWAY_PROVIDER);
console.log('[DEBUG dotenv FINAL] PAYMENT_GATEWAY_PROVIDER =', process.env.PAYMENT_GATEWAY_PROVIDER);

/**
 * ┌──────────────────────────────────────────────────────────────┐
 * │  BAGIAN 2: API KEY SETTINGS                                  │
 * │  Semua API key pihak ketiga dikumpulkan di sini              │
 * │  ⚠️  WAJIB diisi dengan key asli dari dashboard provider     │
 * └──────────────────────────────────────────────────────────────┘
 */

// ── 2a-2. KLIKQRIS (https://klikqris.com/pg/dokumentasi) ────────
export const KLIKQRIS_CONFIG = {
  MERCHANT_ID: process.env.KLIKQRIS_MERCHANT_ID || '',
  API_KEY: process.env.KLIKQRIS_API_KEY || '',
  BASE_URL: process.env.KLIKQRIS_BASE_URL || 'https://klikqris.com',
  IS_SANDBOX: process.env.KLIKQRIS_SANDBOX === 'true',
  MERCHANT_NAME: process.env.KLIKQRIS_MERCHANT_NAME || 'WAYAHE DIGITAL',
  WEBHOOK_URL: process.env.KLIKQRIS_WEBHOOK_URL || '',
};

// ── 2a-3. KIPAY (https://kipay.biz.id/docs) ─────────────────────
export const KIPAY_CONFIG = {
  API_KEY: process.env.KIPAY_API_KEY || '',
  WEBHOOK_SECRET: process.env.KIPAY_WEBHOOK_SECRET || '',
  BASE_URL: process.env.KIPAY_BASE_URL || 'https://api.kipay.biz.id',
  MERCHANT_NAME: process.env.KIPAY_MERCHANT_NAME || 'WAYAHE DIGITAL',
  WEBHOOK_URL: process.env.KIPAY_WEBHOOK_URL || '',
};

// ── 2a-4. MY PG (Personal Gateway KlikQRIS - QRIS milik sendiri) ─
// Dokumentasi: https://klikqris.com/dokumentasi-api (bab MY PG)
// Endpoint: POST /api/qrisv2/create, GET /api/qrisv2/status/{id_merchant}/{order_id}
// Sama seperti KLIKQRIS regular, pakai API Key & Merchant ID yang sama.
// Dana masuk langsung ke rekening merchant tanpa melalui sistem KlikQRIS (MDR 0%).
export const MYPG_CONFIG = {
  MERCHANT_ID: process.env.KLIKQRIS_MERCHANT_ID || KLIKQRIS_CONFIG.MERCHANT_ID || '',
  API_KEY: process.env.KLIKQRIS_API_KEY || KLIKQRIS_CONFIG.API_KEY || '',
  BASE_URL: process.env.KLIKQRIS_BASE_URL || KLIKQRIS_CONFIG.BASE_URL || 'https://klikqris.com',
  IS_SANDBOX: process.env.KLIKQRIS_SANDBOX === 'true',
  MERCHANT_NAME: process.env.KLIKQRIS_MERCHANT_NAME || KLIKQRIS_CONFIG.MERCHANT_NAME || 'WAYAHE DIGITAL',
  WEBHOOK_URL: process.env.KLIKQRIS_WEBHOOK_URL || KLIKQRIS_CONFIG.WEBHOOK_URL || '',
  ENABLED: process.env.MYPG_ENABLED === 'true',
};

// ── 2b. DIGIFLAZZ (Pulsa & Paket Data) ─────────────────────────
// Dapatkan dari: https://member.digiflazz.com → API → Buyer
export const DIGIFLAZZ_CONFIG = {
  USERNAME: process.env.DIGIFLAZZ_USERNAME || process.env.DIGIFLAZZ_USER || '',
  API_KEY: process.env.DIGIFLAZZ_API_KEY || process.env.DIGIFLAZZ_PRODUCTION_KEY || '',
  SECRET_CODE: process.env.DIGIFLAZZ_WEBHOOK_SECRET || process.env.DIGIFLAZZ_SECRET_CODE || '',
  WEBHOOK_SECRET: process.env.DIGIFLAZZ_WEBHOOK_SECRET || process.env.DIGIFLAZZ_SECRET_CODE || '',
  WEBHOOK_URL: process.env.DIGIFLAZZ_WEBHOOK_URL || '',
  WHITELIST_IP: process.env.DIGIFLAZZ_WHITELIST_IP || '',
  OUTBOUND_PROXY: process.env.DIGIFLAZZ_OUTBOUND_PROXY || process.env.HTTP_PROXY || process.env.HTTPS_PROXY || '',
  BASE_URL: process.env.DIGIFLAZZ_BASE_URL || 'https://api.digiflazz.com/v1',
  TESTING: process.env.DIGIFLAZZ_TESTING === 'true',
  ALLOWED_CALLBACK_URLS: Array.from(new Set([
    'https://wayahetopup.my.id/api/webhooks/digiflazz',
    process.env.DIGIFLAZZ_WEBHOOK_URL,
    ...(process.env.DIGIFLAZZ_ALLOWED_CALLBACK_URLS ? process.env.DIGIFLAZZ_ALLOWED_CALLBACK_URLS.split(',') : [])
  ].map(u => u?.trim()).filter(Boolean) as string[])),
  ENFORCE_SIGNATURE: process.env.DIGIFLAZZ_ENFORCE_SIGNATURE === 'true',
};

// ── 2c. NGROK (Webhook Tunnel) ─────────────────────────────────
// Dapatkan dari: https://dashboard.ngrok.com → Your Authtoken
export const NGROK_CONFIG = {
  AUTHTOKEN: process.env.NGROK_AUTHTOKEN || '',
  DOMAIN: process.env.NGROK_DOMAIN || '',
};

// ── 2d. TELEGRAM & WHATSAPP BOT NOTIFICATION ──────────────────
export const BOT_CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '',
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || '',
  WHATSAPP_API_KEY: process.env.WHATSAPP_BOT_API_KEY || '',
  WHATSAPP_NUMBER: process.env.WHATSAPP_BOT_NUMBER || '',
};

// ── 2e. INTERNAL SECRETS ───────────────────────────────────────
export const INTERNAL_SECRETS = {
  CRON_SECRET: process.env.CRON_SECRET || '',
  ADMIN_API_KEY: process.env.ADMIN_API_KEY || '',
};

/**
 * Helper: Validasi apakah semua API key penting sudah diisi
 * Panggil saat server startup untuk warning jika ada yang kosong
 */
export function validateApiKeys(): { valid: boolean; missing: string[] } {
  const missing: string[] = [];

  if (!DIGIFLAZZ_CONFIG.USERNAME) missing.push('DIGIFLAZZ_USERNAME');
  if (!DIGIFLAZZ_CONFIG.API_KEY) missing.push('DIGIFLAZZ_API_KEY');

  if (missing.length > 0) {
    console.warn('⚠️  [API CONFIG] API key berikut BELUM diisi di file .env:');
    missing.forEach(key => console.warn(`   ❌ ${key}`));
    console.warn('   Silakan isi di file backend/.env (lihat .env.example untuk panduan)');
  } else {
    console.log('✅ [API CONFIG] Semua API key sudah terkonfigurasi (KlikQRIS & Digiflazz)');
  }

  // Cek & log status MY PG (Personal Gateway)
  const myPgMerchantId = MYPG_CONFIG.MERCHANT_ID;
  const myPgApiKey = MYPG_CONFIG.API_KEY;
  if (myPgMerchantId && myPgApiKey) {
    console.log('✅ [MY PG] Personal Gateway KlikQRIS aktif — QRIS milik sendiri, MDR 0%, dana langsung ke rekening merchant');
    console.log(`   🏪 Merchant ID MY PG: ${myPgMerchantId} (sama dengan KlikQRIS)`);
    console.log(`   🔗 Endpoint: POST /api/qrisv2/create | GET /api/qrisv2/status/${myPgMerchantId}/{{order_id}}`);
  } else {
    console.warn('⚠️  [MY PG] MY PG bisa diaktifkan — isi KLIKQRIS_MERCHANT_ID & KLIKQRIS_API_KEY di .env');
  }

  return { valid: missing.length === 0, missing };
}

export default {
  KLIKQRIS: KLIKQRIS_CONFIG,
  KIPAY: KIPAY_CONFIG,
  DIGIFLAZZ: DIGIFLAZZ_CONFIG,
  NGROK: NGROK_CONFIG,
  BOT: BOT_CONFIG,
  INTERNAL: INTERNAL_SECRETS,
  validate: validateApiKeys,
};
