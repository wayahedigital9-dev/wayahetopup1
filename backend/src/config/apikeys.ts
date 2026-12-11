import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/**
 * ┌──────────────────────────────────────────────────────────────┐
 * │  BAGIAN 2: API KEY SETTINGS                                  │
 * │  Semua API key pihak ketiga dikumpulkan di sini              │
 * │  ⚠️  WAJIB diisi dengan key asli dari dashboard provider     │
 * └──────────────────────────────────────────────────────────────┘
 */

// ── 2a. QIOSPAY (QRIS Payment Gateway & Callback Webhook) ────
export const QIOSPAY_CONFIG = {
  MERCHANT_CODE: process.env.QIOSPAY_MERCHANT_CODE || process.env.QIOSPAY_MERCHANT_KEY || '',
  API_KEY: process.env.QIOSPAY_API_KEY || process.env.QIOSPAY_MERCHANT_KEY || '',
  EXPECTED_NMID: process.env.QIOSPAY_EXPECTED_NMID || process.env.QIOSPAY_NMID || '',
  CALLBACK_SECRET: process.env.CALLBACK_SECRET || process.env.QIOSPAY_SECRET_KEY || '',
  ADMIN_TOKEN: process.env.ADMIN_TOKEN || process.env.ADMIN_API_KEY || '',
  SECRET_KEY: process.env.CALLBACK_SECRET || process.env.QIOSPAY_SECRET_KEY || '',
  NMID: process.env.QIOSPAY_EXPECTED_NMID || process.env.QIOSPAY_NMID || '',
  MERCHANT_NAME: process.env.QIOSPAY_MERCHANT_NAME || 'WAYAHE DIGITAL',
  QR_STRING: process.env.QIOSPAY_QRIS_STRING || process.env.QIOSPAY_QR_STRING || process.env.STATIC_QRIS_STRING || '',
  QRIS_STRING: process.env.QIOSPAY_QRIS_STRING || process.env.QIOSPAY_QR_STRING || process.env.STATIC_QRIS_STRING || '',
  LOCAL_DYNAMIC_CONFIRMED: process.env.QIOSPAY_LOCAL_DYNAMIC_CONFIRMED !== 'false',
  // ── Virtual Account H2H (endpoint /api/create/va) ──────────────────────
  // Autentikasi VA memakai username (User ID mitra) + pin (us_apikey) yang
  // bersifat CASE-SENSITIVE. Fitur ini hanya aktif bila keduanya terisi.
  H2H_USERNAME: process.env.QIOSPAY_H2H_USERNAME || process.env.QIOSPAY_USERNAME || '',
  H2H_PIN: process.env.QIOSPAY_H2H_PIN || process.env.QIOSPAY_US_APIKEY || '',
  VA_ENABLED: process.env.QIOSPAY_VA_ENABLED !== 'false',
  VA_CALLBACK_URL: process.env.QIOSPAY_VA_CALLBACK_URL || '',
  // Hanya bank besar yang ditampilkan (keputusan pemilik). Fee TIDAK di-hardcode:
  // selalu dibaca dari parameter `additionalfee` pada respons create VA.
  VA_BANKS: (process.env.QIOSPAY_VA_BANKS || 'BRI:002,BNI:009,Mandiri:008,BSI:451')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, code] = entry.split(':');
      return { name: (name || '').trim(), code: (code || '').trim() };
    })
    .filter((bank) => bank.name && bank.code),
};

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
    console.log('✅ [API CONFIG] Semua API key sudah terkonfigurasi (Qiospay QRIS & Digiflazz)');
  }

  return { valid: missing.length === 0, missing };
}

export default {
  QIOSPAY: QIOSPAY_CONFIG,
  KLIKQRIS: KLIKQRIS_CONFIG,
  KIPAY: KIPAY_CONFIG,
  DIGIFLAZZ: DIGIFLAZZ_CONFIG,
  NGROK: NGROK_CONFIG,
  BOT: BOT_CONFIG,
  INTERNAL: INTERNAL_SECRETS,
  validate: validateApiKeys,
};
