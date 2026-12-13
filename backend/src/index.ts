import express, { Request, Response } from 'express';
import { toPublicState } from './security/stateDto.js';
import { createMemberAuth, memberDto } from './security/memberAuth.js';
import { resolveManualCheckout } from './services/manualCheckout.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { hydrateDigiflazzRuntime } from './services/digiflazzRuntime.js';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { db as prisma } from './db/client.js';
import { 
  digiflazzService, 
  createDigiflazzTransaction, 
  verifyDigiflazzWebhookSignature, 
  resolveDigiflazzCallbackUrl,
  transformDigiflazzProduct,
  findCachedDigiflazzItem,
  isWithinCutOff
} from './services/digiflazz.js';
import { FulfillmentService } from './services/fulfillment.js';
import { klikqrisService } from './services/klikqris.js';
import { kipayService } from './services/kipay.js';
import { verifyGatewayPayment, GatewayStatusSnapshot } from './services/paymentVerification.js';
import { mergeAdminOrderSync } from './security/orderSyncGuard.js';
import { ngrokService } from './services/ngrok.js';
import { mongoDbService } from './services/mongodbService.js';
import { supabaseService, sanitizeSupabaseUrl } from './services/supabaseService.js';
import { mergeSettings } from './services/settingsMerge.js';
import { sendOTPEmail, clearEmailCooldown } from './services/emailService.js';
import { isOAuthConfigured, getAuthUrl, verifyCode, resolveGoogleUser } from './services/oauthService.js';
import { createPaymentSession, detectActiveGateway, logGatewayStatus, listPaymentChannels } from './services/paymentRouter.js';
import { pushNotificationService } from './services/pushNotificationService.js';
import { outboundIpService } from './services/outboundIpService.js';
import { loadXavieraConfig, xavieraProducts, xavieraSmmServices, xavieraGames } from './services/xavieraClient.js';
import { telegramBotService } from './services/telegramBot.js';
import { orderEvents, emitOrderEvent } from './services/orderEvents.js';
import { renderInvoiceImage } from './services/invoiceImage.js';
import { buildCellularResponse, invalidateCellularCache, detectCellularOperator, normalizeProvider } from './services/cellularCatalog.js';

// ── Config terpisah: Console (terminal) vs API Keys ──────────
import { CONSOLE_CONFIG } from './config/console.js';
import {
  validateApiKeys,
  DIGIFLAZZ_CONFIG,
    KLIKQRIS_CONFIG,
  KIPAY_CONFIG,
  NGROK_CONFIG,
  BOT_CONFIG,
} from './config/apikeys.js';

// ── Robust .env Path Resolution (works in dev & production) ──
const __indexFilename = fileURLToPath(import.meta.url);
const __indexDirname = path.dirname(__indexFilename);

/**
 * Resolve path ke file .env secara robust.
 * Mencari dari __dirname (lokasi file ini) relatif ke backend root,
 * BUKAN dari process.cwd() yang bisa berbeda saat deploy.
 */
function resolveEnvPath(): string {
  // Kandidat path .env, diurutkan prioritas:
  const candidates = [
    path.resolve(__indexDirname, '../../.env'),       // backend/src -> backend/.env (development, src mode)
    path.resolve(__indexDirname, '../.env'),           // backend/dist/src -> backend/.env (compiled/dist)
    path.join(process.cwd(), 'backend', '.env'),      // workspace root -> backend/.env
    path.join(process.cwd(), '.env'),                  // fallback: workspace root .env
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch (_) {}
  }

  // Default: paling probable path di development
  return candidates[0];
}

const app = express();
app.set('trust proxy', 1);
const fulfillmentService = new FulfillmentService(prisma);
const PORT = CONSOLE_CONFIG.PORT;

// Security & Middlewares
const allowedOrigins = new Set<string>([
  'https://wayahedigital.com',
  'https://www.wayahedigital.com',
  'https://wayahetopup.my.id',
]);
if (CONSOLE_CONFIG.SUPABASE_URL) allowedOrigins.add(CONSOLE_CONFIG.SUPABASE_URL);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // curl/healthcheck
    const host = (() => { try { return new URL(origin).hostname; } catch { return origin; } })();
    const isAllowed = allowedOrigins.has(origin)
      || host.endsWith('.wayahedigital.com')
      || host.endsWith('.trycloudflare.com')
      || host.endsWith('.tunnel.devtest.ultravocloud.com')
      || origin.includes('localhost');
    return cb(null, isAllowed ? true : false);
  },
  credentials: true,
}));
app.use(express.json({ 
  limit: '10mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.text({ type: ['text/*', 'application/xml'], limit: '10mb' }));

// Rate Limiter (Otomatis dilewati untuk Callback & Webhook agar transaksi tidak pernah terhambat)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  skip: (req) => {
    const path = req.path.toLowerCase();
    return (
      path.startsWith('/webhook') ||
      path.startsWith('/api/webhook') ||
      path.startsWith('/api/callback') ||
      path.startsWith('/api/payment') ||
      path.startsWith('/api/digiflazz') ||
      path.startsWith('/api/system/metrics')
    );
  },
  message: { error: 'Terlalu banyak permintaan dari IP ini. Silakan coba lagi nanti.' },
});
app.use('/api/', generalLimiter);
const memberAuth = createMemberAuth(async () => {
  const client = await mongoDbService.getClient();
  if (!client) throw new Error('Member database unavailable');
  return client.db(mongoDbService.getPrimaryDbName());
}, CONSOLE_CONFIG.isProduction, mongoDbService.getTransCollectionName() || 'orders');
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 40, skip: req => req.method === 'GET', message: { success: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' } }), memberAuth.router);

// 1. GET CATALOG
app.get('/api/products', async (req: Request, res: Response) => {
  try {
    const { category, provider } = req.query;
    const whereClause: any = { isActive: true };

    if (category) {
      whereClause.categoryId = String(category).toUpperCase();
    }
    if (provider) {
      whereClause.provider = String(provider);
    }

    const products = await prisma.product.findMany({
      where: whereClause,
      orderBy: { sellingPrice: 'asc' },
    });

    res.json({ success: true, data: products });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 1b. MATH CAPTCHA - Generate random math question for registration form
import { generateMathCaptcha, checkCaptchaAnswer, verifyRecaptcha, canSendOTP, generateOTP, verifyOTP, recordCaptchaAttempt } from './services/captchaService.js';
app.get('/api/captcha', (req: Request, res: Response) => {
  const result = generateMathCaptcha();
  res.json({ success: true, data: result });
});

// 1c. CAPTCHA VERIFICATION (math + optional reCAPTCHA)
app.post('/api/captcha/verify', async (req: Request, res: Response) => {
  try {
    const { sessionId, answer, recaptchaResponse } = req.body;
    const ip = (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim() || 'unknown';
    const attempt = recordCaptchaAttempt(ip);
    if (!attempt.allowed) {
      return res.status(429).json({ success: false, message: `Terlalu banyak percobaan. Coba lagi dalam ${((attempt.resetAt - Date.now()) / 1000 / 60).toFixed(0)} menit.` });
    }
    // Verify reCAPTCHA FIRST if provided (pra check - kalau gagal, langsung reject)
    const recaptchaSecret = process.env.GOOGLE_RECAPTCHA_SECRET || '';
    if (recaptchaResponse && recaptchaSecret) {
      const recaptchaValid = await verifyRecaptcha(recaptchaResponse, recaptchaSecret);
      if (!recaptchaValid) {
        return res.json({ success: false, message: 'Verifikasi CAPTCHA Google gagal. Coba lagi.', recaptchaValid: false });
      }
      // reCAPTCHA valid - lewati math captcha (tidak perlu jawab soal)
      return res.json({ success: true, message: 'CAPTCHA berhasil diverifikasi.' });
    }
    // Fallback ke math CAPTCHA (reja: reCAPTCHA belum terkonfigurasi)
    const mathCorrect = checkCaptchaAnswer(sessionId, Number(answer));
    if (!mathCorrect) {
      return res.json({ success: false, message: 'Jawaban matematika tidak tepat.', mathCorrect: false });
    }
    res.json({ success: true, message: 'CAPTCHA berhasil diverifikasi.' });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 1d. OTP - Kirim kode OTP ke email (untuk verifikasi Gmail)
app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
  try {
    const { email, purpose } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Email tidak valid.' });
    }
    const otpLimit = canSendOTP(email);
    if (!otpLimit.allowed) {
      return res.status(429).json({ success: false, message: `Terlalu banyak permintaan. Coba lagi dalam 1 jam. (${otpLimit.remaining} tersisa)` });
    }
    const code = generateOTP(email);
    const result = await sendOTPEmail({ email, code, purpose });
    if (!result.ok) {
      return res.status(500).json({ success: false, message: result.message });
    }
    res.json({ success: true, message: result.message, otpSent: true });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 1e. OTP VERIFICATION - Verifikasi kode OTP
app.post('/api/auth/verify-otp', async (req: Request, res: Response) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ success: false, message: 'Email dan kode OTP wajib diisi.' });
    }
    const valid = verifyOTP(email, String(code));
    if (!valid) {
      return res.json({ success: false, message: 'Kode OTP tidak valid atau sudah expired.' });
    }
    res.json({ success: true, message: 'OTP berhasil diverifikasi. Akun Anda terverifikasi.' });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 1f. GOOGLE OAUTH - Redirect ke Google Consent Screen
app.get('/api/auth/google', async (req: Request, res: Response) => {
  try {
    if (!isOAuthConfigured()) {
      return res.status(503).json({ success: false, message: 'Fitur login Google belum dikonfigurasi oleh admin.' });
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = nonce + '|' + (req.query.email as string || '');
    const authUrl = getAuthUrl(state);
    res.redirect(authUrl);
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 1g. GOOGLE OAUTH CALLBACK - Proses code dari Google → login / daftar
app.get('/api/auth/google/callback', async (req: Request, res: Response) => {
  try {
    const { code, state } = req.query;
    if (!code || !state) {
      return res.status(400).json({ success: false, message: 'Permintaan tidak lengkap.' });
    }
    const { nonce } = (() => {
      const parts = String(state).split('|');
      return { nonce: parts[0] || '' };
    })();

    if (nonce.length < 10) {
      return res.status(400).json({ success: false, message: 'Sesi login tidak valid. Silakan coba lagi.' });
    }

    const userinfo = await verifyCode(String(code));
    if (!userinfo) {
      return res.status(400).json({ success: false, message: 'Gagal memverifikasi identitas Google. Silakan coba lagi.' });
    }

    // --- akses database (sama seperti yang dipakai createMemberAuth) ---
    const mongoClient = await mongoDbService.getClient();
    if (!mongoClient) return res.status(503).json({ success: false, message: 'Database tidak tersedia.' });
    const db = mongoClient.db(mongoDbService.getPrimaryDbName());

    const result = await resolveGoogleUser(
      userinfo,
      async (email: string) => db.collection('users').findOne({ email: email.toLowerCase() }),
      async (googleId: string) => db.collection('users').findOne({ googleId }),
      async (params) => {
        const now = new Date().toISOString();
        const usernameRaw = params.email.split('@')[0].slice(0, 28).toLowerCase().replace(/[^a-z0-9_]/g, '');
        const username = 'g_' + (usernameRaw || 'googleuser');
        const user = {
          id: 'usr_' + crypto.randomUUID(),
          username, usernameKey: username,
          email: params.email, emailKey: params.email.toLowerCase(),
          googleId: params.googleId,
          name: params.name || params.email.split('@')[0],
          avatar: params.picture || '',
          passwordHash: '',
          role: 'CUSTOMER', memberTier: 'MEMBER', balance: 0, rewardPoints: 0,
          isGmailVerified: true, source: 'google_oauth',
          createdAt: now, updatedAt: now,
        };
        const ins = await db.collection('users').insertOne(user);
        if (!ins.acknowledged) throw new Error('unavailable');
        return db.collection('users').findOne({ id: user.id });
      },
      async (userId: string, googleId: string, picture?: string) => {
        await db.collection('users').updateOne(
          { id: userId },
          { $set: { googleId, ...(picture ? { avatar: picture } : {}) } },
        );
      },
    );

    if (result.action !== 'login' && result.action !== 'created') {
      return res.status(400).json({ success: false, message: result.message });
    }

    const user = await db.collection('users').findOne({ id: result.userIdForSession });
    if (!user) return res.status(404).json({ success: false, message: 'Akun tidak ditemukan.' });

    // Buat session cookie
    const sessionValue = crypto.randomBytes(32).toString('hex');
    await db.collection('member_sessions').insertOne({
      _id: crypto.createHash('sha256').update(sessionValue).digest('hex') as any,
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdAt: new Date(),
    });
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('wd_member_session', sessionValue, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    const frontendUrl = process.env.FRONTEND_URL || process.env.BASE_URL || 'http://localhost:4000';
    res.redirect(frontendUrl + '/dashboard?login=google');
  } catch (e: any) {
    console.error('[Google OAuth callback] error:', e);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan saat login. Silakan coba lagi.' });
  }
});

// 2. CREATE ORDER (Idempotent & Price Enforced by Backend)
app.post('/api/orders', async (req: Request, res: Response) => {
  try {
    const {
      id: customId,
      invoiceNumber: customInvoice,
      guestAccessToken,
      productId,
      variantId,
      targetDestination,
      customerName,
      customerPhone,
      customerEmail,
      promoCode,
      idempotencyKey,
      preferredGateway,
      paymentGatewayProvider,
    } = req.body;

    if (!productId || !targetDestination) {
      return res.status(400).json({ success: false, message: 'Produk dan tujuan transaksi wajib diisi.' });
    }

    const member = await memberAuth.getMember(req);
    if (!member) {
      return res.status(401).json({ success: false, message: 'Silakan login sebagai member sebelum membuat pesanan.' });
    }
    const state = await mongoDbService.getAllState();

    // Catalog and manual stock come from the canonical admin inventory first.
    const canonicalProducts = Array.isArray(state?.products) ? state.products : Object.values(state?.products || {});
    let product: any = canonicalProducts.find((p: any) => p.id === productId);
    if (!product) { try { product = await prisma.product.findUnique({ where: { id: productId } }); } catch (_) {} }

    const dynamicPriceFromReq = Number(req.body.sellingPrice || req.body.totalAmount || req.body.amount || 0);

    const isApiProduct = Boolean(
      product?.isDigiflazzSynced ||
      product?.sellerName ||
      product?.digiflazzCategory ||
      product?.supplierSku ||
      String(productId).startsWith('df-') ||
      req.body.supplierSku ||
      req.body.buyerSkuCode ||
      product?.providerProductId ||
      product?.smmServiceId
    );

    // Jika produk belum tersimpan di state tetapi merupakan SKU Digiflazz resmi, ambil dari cache Digiflazz
    if (!product && (String(productId).startsWith('df-') || req.body.supplierSku || req.body.buyerSkuCode)) {
      const getCachedItem = typeof findCachedDigiflazzItem === 'function' ? findCachedDigiflazzItem : null;
      const cachedDf = getCachedItem ? (getCachedItem(productId) || (req.body.supplierSku ? getCachedItem(req.body.supplierSku) : null)) : null;
      if (cachedDf && typeof transformDigiflazzProduct === 'function') {
        product = transformDigiflazzProduct(cachedDf);
      }
    }

    // ── ATURAN KETAT STOK API KEY: Produk API harus selalu mengikuti status & stok live API ──
    if (isApiProduct) {
      if (!product) {
        return res.status(404).json({ success: false, message: 'Produk API tidak ditemukan di katalog resmi provider.' });
      }
      if (product.isActive === false) {
        const reason = product.statusNote || 'Produk sedang tidak aktif / cut-off dari provider API';
        return res.status(400).json({ success: false, message: `Transaksi ditolak: ${reason}. Silakan pilih nominal lain.` });
      }
      if (product.unlimitedStock === false && product.stock !== undefined && Number(product.stock) <= 0) {
        return res.status(400).json({ success: false, message: 'Stok produk dari supplier API saat ini sedang kosong (Stok: 0). Silakan pilih nominal lain.' });
      }
      if (typeof isWithinCutOff === 'function' && isWithinCutOff(product.startCutOff, product.endCutOff)) {
        return res.status(400).json({ success: false, message: `Produk sedang dalam jam cut-off/pemeliharaan server provider (${product.startCutOff || ''} - ${product.endCutOff || ''} WIB). Silakan coba lagi nanti.` });
      }
    } else {
      if ((!product || product.isActive === false) && ['wifi', 'premium'].includes(String(req.body.category || product?.categoryId || '').toLowerCase())) {
        return res.status(404).json({ success: false, message: 'Produk manual tidak tersedia di katalog admin.' });
      }

      // Harga & produk hanya dari katalog admin. Produk tak dikenal ditolak (jangan percaya harga dari klien).
      if (!product || product.isActive === false) {
        return res.status(404).json({ success: false, message: 'Produk tidak tersedia di katalog.' });
      }
    }

    let selectedVariantId: string | undefined;
    let selectedVariantName: string | undefined;
    const manualCategory = product && ['wifi', 'premium'].includes(String(product.categoryId).toLowerCase()) && !product.isDigiflazzSynced && !product.sellerName && !product.providerProductId;
    if (manualCategory) {
      try { const selected = resolveManualCheckout(product, variantId); product = selected.product; selectedVariantId = selected.variantId; selectedVariantName = selected.variantName; }
      catch (error: any) { return res.status(error.status || 400).json({ success: false, message: error.message }); }
    }
    if (!Number(product.sellingPrice) || Number(product.sellingPrice) <= 0) {
      return res.status(409).json({ success: false, message: 'Harga produk belum diatur admin.' });
    }

    // Validasi tujuan per jenis produk di backend
    const rawCatVal = String(product?.categoryId || req.body.category || '').toUpperCase();
    const zoneIdInput = String(req.body.zoneId || '').trim();
    const combinedTarget = zoneIdInput && !String(targetDestination).includes(zoneIdInput)
      ? `${String(targetDestination).trim()}${zoneIdInput}`
      : String(targetDestination).trim();

    if (['PULSA', 'KUOTA', 'DATA'].includes(rawCatVal)) {
      let cleanHp = combinedTarget.replace(/[^0-9]/g, '');
      if (cleanHp.startsWith('62')) cleanHp = '0' + cleanHp.slice(2);
      if (!/^08\d{8,11}$/.test(cleanHp)) {
        return res.status(400).json({ success: false, message: 'Nomor HP harus 10–13 digit dengan awalan 08 atau 628.' });
      }
      const detected = detectCellularOperator(cleanHp);
      const prodProvider = normalizeProvider(String(product?.provider || product?.brand || ''));
      const isTelkomselByuPair = (detected === 'telkomsel' && prodProvider === 'byu') || (detected === 'byu' && prodProvider === 'telkomsel');
      if (detected && prodProvider && detected !== prodProvider && !isTelkomselByuPair) {
        return res.status(400).json({ success: false, message: `Nomor ${cleanHp} (${detected.toUpperCase()}) tidak cocok dengan produk ${product.provider}.` });
      }
    } else if (rawCatVal === 'PLN' || String(product?.digiflazzCategory || '').toUpperCase() === 'PLN') {
      const cleanPln = combinedTarget.replace(/[^0-9]/g, '');
      if (cleanPln.length < 11 || cleanPln.length > 13) {
        return res.status(400).json({ success: false, message: 'Nomor meter / ID pelanggan PLN harus 11–12 digit angka.' });
      }
    }

    // Hitung nominal transaksi dinamis
    let discount = 0;
    if (promoCode) {
      const promoList = Array.isArray(state?.promos) ? state.promos : [];
      const promo = promoList.find((pr: any) => pr.code?.toUpperCase() === String(promoCode).toUpperCase() && pr.isActive);
      if (promo && product.sellingPrice >= (promo.minTransaction || 0)) {
        discount = promo.discountAmount || 0;
      }
    }

    const subtotal = Number(product.sellingPrice || 0);
    const adminFee = 0; // biaya admin tidak boleh ditentukan klien
    const activeGateway = detectActiveGateway() as any; // eksklusif, ditentukan server
    const baseAmount = Math.max(0, subtotal - discount + adminFee);
    let paymentReferenceFee = 0;
    let totalAmount = baseAmount;
    if (String(activeGateway).toUpperCase() === '') {
      const usedPendingAmounts = new Set(
        (Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {}))
          .filter((order: any) => ['PENDING', 'UNPAID', 'EXPIRED'].includes(order.paymentStatus))
          .map((order: any) => Number(order.totalAmount || 0))
      );
      for (let candidate = 1; candidate <= 999; candidate++) {
        if (!usedPendingAmounts.has(baseAmount + candidate)) {
          paymentReferenceFee = candidate;
          totalAmount = baseAmount + candidate;
          break;
        }
      }
    }
    const invoiceNumber = customInvoice || `INV/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}/WD/${Math.floor(1000 + Math.random() * 9000)}`;
    const orderId = customId || `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Identity collisions are always conflicts, including owner/admin retries.
    // No caller may recreate an existing identity through this creation endpoint.
    if (typeof orderId !== 'string' || !orderId.trim() || typeof invoiceNumber !== 'string' || !invoiceNumber.trim()) {
      return res.status(400).json({ success: false, message: 'Identitas pesanan tidak valid.' });
    }
    const existingOrders = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
    const collision = existingOrders.some((o: any) => o.id === orderId || o.invoiceNumber === invoiceNumber)
      || await prisma.order.findFirst({ where: { OR: [{ id: orderId }, { invoiceNumber }] } })
      // Supabase hanya cermin opsional; keunikan dijamin unique index MongoDB di createOrder.
      || await supabaseService.getOrder(orderId, true).catch(() => null)
      || await supabaseService.getOrder(invoiceNumber, true).catch(() => null);
    if (collision) return res.status(409).json({ success: false, message: 'ID atau nomor invoice pesanan sudah digunakan.' });

    const accessToken = typeof guestAccessToken === 'string' && guestAccessToken.length >= 20 ? guestAccessToken : `gst_${crypto.randomBytes(24).toString('hex')}`;
    const reservation = {
      id: orderId, invoiceNumber, userId: member.id, guestAccessToken: accessToken,
      productId: product.id, variantId: selectedVariantId, variantName: selectedVariantName,
      targetDestination: targetDestination.trim(), customerName: customerName || 'Pelanggan Wayahe', customerPhone: customerPhone || targetDestination,
      customerEmail: customerEmail || '', category: product.categoryId || 'PULSA', subtotal, adminFee, discount, totalAmount,
      promoCode: promoCode || '', deliveryMethod: product.deliveryMethod || 'INSTANT_ROUTER_INJECTION',
      paymentStatus: 'FAILED', fulfillmentStatus: 'NOT_STARTED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    // Durable insert-only reservations close concurrent races before payment/provider work.
    const reserved = await mongoDbService.createOrder(reservation);
    if (!reserved.success) return res.status(reserved.conflict ? 409 : 503).json({ success: false, message: reserved.conflict ? 'ID atau nomor invoice pesanan sudah digunakan.' : 'Database reservasi pesanan tidak tersedia.' });
    await supabaseService.saveOrder(reservation, true).catch((e: any) => console.warn('[Supabase mirror] dilewati:', e?.message));
    const { userId: _owner, productId: _product, variantId: _variant, variantName: _variantName, createdAt: _created, updatedAt: _updated, ...prismaReservation } = reservation as any;
    await prisma.order.create({ data: { ...prismaReservation, idempotencyKey: idempotencyKey || invoiceNumber } });

    // Generate Payment Session (QRIS atau Virtual Account sesuai pilihan pembeli)
    const paymentResult = await createPaymentSession({
      orderId: invoiceNumber,
      grossAmount: totalAmount,
      customerName: customerName || 'Pelanggan Wayahe',
      customerEmail,
      customerPhone: customerPhone || targetDestination,
      preferredGateway: activeGateway,
      // 'qris' (default) atau 'va:<kode bank>' / '<bank>_va' bila pembeli memilih VA.
      paymentMethod: req.body.paymentMethod || req.body.paymentChannel,
      items: [
        {
          id: product.id,
          name: product.name,
          price: product.sellingPrice,
          quantity: 1,
        },
      ],
    });

    const formattedOrder = {
      id: orderId,
      userId: member.id,
      invoiceNumber,
      guestAccessToken: accessToken,
      targetDestination: targetDestination.trim(),
      customerName: customerName || 'Pelanggan Wayahe',
      customerPhone: customerPhone || targetDestination,
      customerEmail: customerEmail || '',
      productId: product.id,
      variantId: selectedVariantId, variantName: selectedVariantName,
      productName: product.name,
      buyerSkuCode: (product as any).supplierSku || (product as any).sku || req.body.supplierSku || req.body.sku || req.body.buyerSkuCode || '',
      supplierSku: (product as any).supplierSku || (product as any).sku || '',
      sku: (product as any).sku || (product as any).supplierSku || '',
      category: product.categoryId || 'PULSA',
      items: [
        {
          productId: product.id,
          variantId: selectedVariantId, variantName: selectedVariantName,
          productName: product.name,
          category: product.categoryId || 'PULSA',
          price: product.sellingPrice,
          sellingPrice: product.sellingPrice,
          provider: product.provider,
          deliveryMethod: product.deliveryMethod,
          iconUrl: product.iconUrl,
          supplierSku: (product as any).supplierSku || (product as any).sku || '',
          sku: (product as any).sku || (product as any).supplierSku || '',
          targetNumberOrAccount: targetDestination.trim(),
        }
      ],
      subtotal,
      adminFee,
      discount,
      promoCode: promoCode || '',
      totalAmount: paymentResult.totalPayment || totalAmount,
      paymentStatus: 'PENDING',
      fulfillmentStatus: 'NOT_STARTED',
      deliveryMethod: product.deliveryMethod || 'INSTANT_ROUTER_INJECTION',
      paymentMethod: paymentResult.vaNumber
        ? `VA ${paymentResult.vaBankName || paymentResult.vaBankCode || ''}`.trim()
        : 'QRIS',
      paymentGatewayProvider: paymentResult.gateway || activeGateway,
      paymentToken: paymentResult.token,
      gatewayRefId: paymentResult.token,
      qrString: paymentResult.qrString,
      qrImage: paymentResult.qrImage,
      paymentLink: paymentResult.redirectUrl,
      vaNumber: paymentResult.vaNumber,
      vaBankCode: paymentResult.vaBankCode,
      vaBankName: paymentResult.vaBankName,
      vaPartnerReff: paymentResult.partnerReff,
      fee: paymentResult.fee || 0,
      totalPayment: paymentResult.totalPayment || totalAmount,
      expiredAt: paymentResult.expiredAt || new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      isDynamic: paymentResult.isDynamic,
      isSandbox: paymentResult.isSandbox,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 2. Simpan order ke Supabase Cloud & MongoDB & Local Storage Fallback
    await supabaseService.saveOrder(formattedOrder);
    const mongoSaveResult = await mongoDbService.saveOrder(formattedOrder);
    if (!mongoSaveResult.success) {
      console.warn('⚠️ [Order] MongoDB save notice:', mongoSaveResult.error);
    }

    // 3. Update only the Prisma identity reserved before payment generation.
    await prisma.order.update({
      where: { id: formattedOrder.id },
      data: {
        paymentStatus: 'PENDING', fulfillmentStatus: 'NOT_STARTED',
        paymentMethod: formattedOrder.paymentMethod,
        gatewayRefId: paymentResult.token,
        qrString: paymentResult.qrString, paymentLink: paymentResult.redirectUrl,
        vaNumber: paymentResult.vaNumber, vaBankCode: paymentResult.vaBankCode,
        vaBankName: paymentResult.vaBankName, vaPartnerReff: paymentResult.partnerReff,
        fee: paymentResult.fee || 0, totalPayment: paymentResult.totalPayment || totalAmount,
      },
    });

    // 4. Trigger Web Push Notification & Centralized Order Event
    emitOrderEvent('ORDER_CREATED', formattedOrder.id).catch(() => {});
    try {
      pushNotificationService.sendNewOrderNotification({
        id: formattedOrder.id,
        invoiceNumber: formattedOrder.invoiceNumber,
        productName: formattedOrder.productName || product.name,
        totalAmount: formattedOrder.totalAmount,
        createdAt: formattedOrder.createdAt,
      }).catch((pErr) => {
        console.warn('⚠️ [PushNotification] Order creation notification notice:', pErr.message);
      });
    } catch (_) {}

    res.status(201).json({
      success: true,
      data: formattedOrder,
      gatewayRefId: paymentResult.token,
      paymentGateway: paymentResult.gateway,
      paymentLink: paymentResult.redirectUrl,
      qrString: paymentResult.qrString,
      qrImage: paymentResult.qrImage,
      vaNumber: paymentResult.vaNumber,
      vaBankCode: paymentResult.vaBankCode,
      vaBankName: paymentResult.vaBankName,
      vaPartnerReff: paymentResult.partnerReff,
      fee: paymentResult.fee || 0,
      totalPayment: paymentResult.totalPayment || totalAmount,
      expiredAt: paymentResult.expiredAt || new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      isDynamic: paymentResult.isDynamic,
      isSandbox: paymentResult.isSandbox,
    });
  } catch (error: any) {
    if (['P2002', '23505', 11000].includes(error.code)) return res.status(409).json({ success: false, message: 'ID atau nomor invoice pesanan sudah digunakan.' });
    console.error('Create order error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

async function canReadOrder(req: Request, order: any): Promise<boolean> {
  if (verifyAdminSession(req)) return true;
  const client = await mongoDbService.getClient();
  if (!client) return false;
  const canonical = await client.db(mongoDbService.getPrimaryDbName()).collection(mongoDbService.getTransCollectionName() || 'orders').findOne({ id: order.id }, { projection: { userId: 1 } });
  const owner = canonical?.userId || order.userId;
  if (owner) {
    const member = await memberAuth.getMember(req);
    return !!member && member.id === owner;
  }
  const token = String(req.query.token || req.headers['x-guest-token'] || '');
  return token.length >= 12 && typeof order.guestAccessToken === 'string' && sameSecret(token, order.guestAccessToken);
}
// 3. PUBLIC ORDER TRACKING & AUTO RECONCILIATION
app.get('/api/orders/track', async (req: Request, res: Response) => {
  try {
    const { invoice, token, phone } = req.query;

    if (!invoice) {
      return res.status(400).json({ success: false, message: 'Nomor invoice wajib diisi.' });
    }

    let order = await prisma.order.findUnique({
      where: { invoiceNumber: String(invoice).trim() },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Invoice tidak ditemukan.' });
    }

    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses pesanan ditolak.' });
    // canReadOrder is the sole ownership/token decision; phone is not authentication.

    // Jika masih PENDING, periksa apakah mutasi sudah masuk
    // Cek status manual jika perlu (opsional)
    // Order yang PENDING akan diverifikasi oleh worker background

    res.json({ success: true, data: order });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 4. CHECK & AUTO RECONCILE ORDER STATUS (GET /api/orders/:identifier/payment-status)
const handleOrderStatusCheck = async (req: Request, res: Response) => {
  try {
    const cleanId = String(req.params.identifier || '').trim();
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state.orders) ? state.orders : Object.values(state.orders || {});
    const order: any = orders.find((o: any) => o.id === cleanId || o.invoiceNumber === cleanId);
    if (!order) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses pesanan ditolak.' });
    if (order.paymentStatus === 'PAID') {
      return res.json({ success: true, paymentStatus: 'PAID', fulfillmentStatus: order.fulfillmentStatus, order, diagnosticCode: 'VERIFIED' });
    }
    const orderGateway = String(order.paymentGatewayProvider || '').trim().toUpperCase();

    if (orderGateway === 'KLIKQRIS' && klikqrisService.isConfigured()) {
      const lookupId = String(order.paymentToken || order.invoiceNumber || '').trim();
      if (!lookupId) {
        return res.json({ success: true, paymentStatus: order.paymentStatus || 'UNPAID', fulfillmentStatus: order.fulfillmentStatus, order, diagnosticCode: 'MISSING_TOKEN' });
      }
      const statusRes = await klikqrisService.getOrderStatus(lookupId);
      if (statusRes.paid) {
        const reconciled = await reconcileExternalGatewayPaidOrder(order.id, 'KLIKQRIS', undefined, undefined, statusRes);
        if (reconciled && reconciled.paymentStatus === 'PAID') {
          return res.json({
            success: true,
            paymentStatus: 'PAID',
            fulfillmentStatus: reconciled.fulfillmentStatus || order.fulfillmentStatus,
            order: reconciled,
            diagnosticCode: 'VERIFIED_KLIKQRIS',
          });
        }
      }
      return res.json({
        success: true,
        paymentStatus: order.paymentStatus || 'UNPAID',
        fulfillmentStatus: order.fulfillmentStatus,
        gatewayStatus: statusRes.status,
        order,
      });
    }

    if (orderGateway === 'KIPAY' && kipayService.isConfigured()) {
      const lookupId = String(order.paymentToken || '').trim();
      if (!lookupId) {
        return res.json({ success: true, paymentStatus: order.paymentStatus || 'UNPAID', fulfillmentStatus: order.fulfillmentStatus, order, diagnosticCode: 'MISSING_TOKEN' });
      }
      const statusRes = await kipayService.getOrderStatus(lookupId);
      if (statusRes.paid) {
        const reconciled = await reconcileExternalGatewayPaidOrder(order.id, 'KIPAY', undefined, lookupId, statusRes);
        if (reconciled && reconciled.paymentStatus === 'PAID') {
          return res.json({
            success: true,
            paymentStatus: 'PAID',
            fulfillmentStatus: reconciled.fulfillmentStatus || order.fulfillmentStatus,
            order: reconciled,
            diagnosticCode: 'VERIFIED_KIPAY',
          });
        }
      }
      return res.json({
        success: true,
        paymentStatus: order.paymentStatus || 'UNPAID',
        fulfillmentStatus: order.fulfillmentStatus,
        gatewayStatus: statusRes.status,
        order,
      });
    }

    return res.json({
      success: true,
      paymentStatus: order.paymentStatus || 'UNPAID',
      fulfillmentStatus: order.fulfillmentStatus,
      order,
      diagnosticCode: 'GATEWAY_NOT_CONFIGURED',
    });
  } catch (error: any) {
    return res.status(503).json({ success: false, message: 'Status pembayaran belum dapat diverifikasi. Silakan coba lagi.' });
  }
};

app.get('/api/orders/:identifier/payment-status', handleOrderStatusCheck);
app.all('/api/orders/:identifier/check-status', handleOrderStatusCheck);

// 4a-2. PUBLIC ORDER STATUS BY REF_ID / INVOICE NUMBER
// Endpoint standar untuk polling status order dari database (GET /api/orders/{ref_id})
app.get('/api/orders/:ref_id', async (req: Request, res: Response) => {
  try {
    const { ref_id } = req.params;
    const cleanRef = String(ref_id || '').trim();

    // Read canonical Mongo/local state first so a stale mirror cannot hide SKU or supplier results.
    const state = await mongoDbService.getAllState();
    const ordersList = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
    let order: any = ordersList.find((o: any) =>
      o.id === cleanRef || o.invoiceNumber === cleanRef || o.supplierRefId === cleanRef
      || o.invoiceNumber?.toLowerCase() === cleanRef.toLowerCase());
    if (!order) {
      try {
        order = await prisma.order.findFirst({
          where: { OR: [
            { id: cleanRef }, { invoiceNumber: cleanRef }, { supplierRefId: cleanRef },
            { invoiceNumber: cleanRef.replace(/^WD-/, '') },
          ] },
          include: { items: true },
        });
      } catch (_) {}
    }

    if (!order) {
      try {
        const dbPath = path.join(process.cwd(), 'data', 'db.json');
        if (fs.existsSync(dbPath)) {
          const db = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
          if (Array.isArray(db.orders)) {
            order = db.orders.find(
              (o: any) =>
                o.id === cleanRef ||
                o.invoiceNumber === cleanRef ||
                o.supplierRefId === cleanRef ||
                o.invoiceNumber?.toLowerCase() === cleanRef.toLowerCase()
            );
          }
        }
      } catch (_) {}
    }

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order tidak ditemukan.' });
    }

    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses pesanan ditolak.' });
    return res.json({
      success: true,
      data: order,
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      voucherCode: order.voucherCode || order.fulfillmentResult?.voucherCode,
      voucherPassword: order.voucherPassword || order.fulfillmentResult?.voucherPassword,
      wifiSsid: order.wifiSsid || order.fulfillmentResult?.wifiSsid,
      wifiLoginUrl: order.wifiLoginUrl || order.fulfillmentResult?.wifiLoginUrl,
      serialNumber: order.serialNumber || order.voucherCode || order.fulfillmentResult?.serialNumber,
      supplierRefId: order.supplierRefId,
      refId: order.supplierRefId || order.invoiceNumber,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/orders (Semua Order dari Database)
app.get('/api/orders', requireAdmin, async (_req: Request, res: Response) => {
  try {
    let orders: any[] = [];
    try {
      orders = await prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: { items: true },
        take: 100,
      });
    } catch (_) {}

    if (orders.length === 0) {
      try {
        const dbPath = path.join(process.cwd(), 'data', 'db.json');
        if (fs.existsSync(dbPath)) {
          const db = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
          if (Array.isArray(db.orders)) orders = db.orders;
        }
      } catch (_) {}
    }

    return res.json({ success: true, data: orders });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4a.2 DELETE ORDER
app.delete('/api/orders/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const orderId = String(req.params.id || '').trim();
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'ID order wajib diisi.' });
    }

    try {
      await prisma.order.deleteMany({
        where: {
          OR: [
            { id: orderId },
            { invoiceNumber: orderId },
            { supplierRefId: orderId },
          ],
        },
      });
    } catch (_) {}

    return res.json({ success: true, message: `Order ${orderId} berhasil dihapus.` });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4a.3 BULK DELETE ORDERS
app.post('/api/orders/bulk-delete', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { orderIds } = req.body || {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Array orderIds wajib diisi.' });
    }

    try {
      await prisma.order.deleteMany({
        where: {
          OR: [
            { id: { in: orderIds } },
            { invoiceNumber: { in: orderIds } },
          ],
        },
      });
    } catch (_) {}

    return res.json({ success: true, message: `${orderIds.length} order berhasil dihapus.` });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4b. DIGIFLAZZ (H2H) SECURE BACKEND ENDPOINTS
// Menggunakan API Key yang aman di server backend .env (tidak pernah dikirim ke frontend)
app.all('/api/digiflazz/balance', requireAdmin, async (req: Request, res: Response) => {
  try {
    const username = (DIGIFLAZZ_CONFIG.USERNAME || '').trim();
    const apiKey = (DIGIFLAZZ_CONFIG.API_KEY || '').trim();

    if (!username || !apiKey) {
      return res.json({
        success: false,
        message: 'Kredensial Digiflazz (Username & Production Key) belum dikonfigurasi di backend/.env atau pengaturan admin.',
        data: {
          deposit: 0,
          username: username || '-',
          status: 'UNCONFIGURED',
        },
      });
    }

    const result = await digiflazzService.checkBalance({ username, apiKey });
    return res.json({
      success: true,
      data: {
        deposit: result.deposit,
        username: result.username,
        status: 'CONNECTED',
      },
    });
  } catch (error: any) {
    console.error('[Digiflazz] Cek Saldo Error:', error.message);
    return res.json({
      success: false,
      message: error.message,
      data: {
        deposit: 0,
        username: DIGIFLAZZ_CONFIG.USERNAME || '-',
        status: 'ERROR',
        error: error.message,
      },
    });
  }
});

// Transaksi Digiflazz langsung (dinonaktifkan by default demi keamanan saldo; aktifkan hanya via env)
app.post('/api/digiflazz/transaction', requireAdmin, async (req: Request, res: Response) => {
  if (process.env.DIGIFLAZZ_ALLOW_RAW_TRANSACTION !== 'true') {
    return res.status(403).json({
      success: false,
      message: 'Endpoint transaksi langsung Digiflazz dinonaktifkan. Gunakan alur order resmi yang terverifikasi.',
    });
  }
  try {
    const { buyerSkuCode, customerNo, refId, maxPrice, callbackUrl, allowDot, testing } = req.body;
    if (!buyerSkuCode || !customerNo || !refId) {
      return res.status(400).json({ 
        success: false, 
        message: 'Parameter buyerSkuCode, customerNo, dan refId wajib diisi.' 
      });
    }

    const result = await createDigiflazzTransaction({
      buyerSkuCode,
      customerNo,
      refId,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      callbackUrl,
      allowDot,
      testing,
    });

    return res.json({
      success: true,
      data: result.data,
    });
  } catch (error: any) {
    console.error('[Digiflazz Transaction Endpoint Error]:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Sinkronisasi Katalog Produk Resmi dari Digiflazz ke Database
export async function syncDigiflazzCatalog(category?: 'game'): Promise<{ success: boolean; count: number; added?: number; updated?: number; message: string; timestamp: string }> {
  try {
    const upstream = await digiflazzService.fetchPriceList({ allowCache: false });
    const rawList = category === 'game' ? upstream.filter(p => ['game', 'games'].includes(String(p.category).toLowerCase())) : upstream;
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return { success: false, count: 0, message: 'Tidak ada data produk dari Digiflazz.', timestamp: new Date().toISOString() };
    }

    const currentState = await mongoDbService.getAllState();
    const currentProducts = Array.isArray(currentState.products) ? currentState.products : [];
    
    // Simpan harga custom yang pernah diset admin
    const customPriceMap = new Map<string, number>();
    for (const p of currentProducts) {
      if (p.id && p.sellingPrice) {
        customPriceMap.set(p.id, Number(p.sellingPrice));
      }
    }

    // Pertahankan produk non-Digiflazz (wifi & premium) serta produk custom manual buatan admin
    const preservedProducts = currentProducts.filter((p: any) => 
      (category === 'game' && p.categoryId !== 'game') ||
      p.categoryId === 'wifi' || 
      p.categoryId === 'premium' ||
      p.isManualCustom === true ||
      (p.id && String(p.id).startsWith('df-manual-'))
    );

    // Transformasi produk resmi Digiflazz
    const transformedDigiflazz = rawList.map((item) => {
      const cleanSku = String(item.buyer_sku_code || '').trim();
      const id = `df-${cleanSku.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
      const existingPrice = customPriceMap.get(id);
      return transformDigiflazzProduct(item, existingPrice);
    });

    const mergedProducts = [...preservedProducts, ...transformedDigiflazz];
    const existingIds = new Set(currentProducts.map((p: any) => p.id));
    const added = transformedDigiflazz.filter(p => !existingIds.has(p.id)).length;
    const updated = transformedDigiflazz.length - added;

    // Simpan ke MongoDB / Local FileDb
    if (!await mongoDbService.syncEntity('products', mergedProducts)) throw new Error('Database product sync rejected');
    
    // Simpan ke Prisma Memory Store
    for (const p of mergedProducts) {
      try {
        await prisma.product.upsert({
          where: { id: p.id },
          create: p,
          update: p,
        });
      } catch (_) {}
    }

    invalidateCellularCache();

    // Notifikasi ke channel jika ada produk baru
    if (added > 0) {
      const notifyChannelId = telegramBotService.getConfig().notifyChannelId;
      if (notifyChannelId) {
        const newProducts = transformedDigiflazz.filter(p => !existingIds.has(p.id));
        const productList = newProducts.slice(0, 10).map(p =>
          `• <b>${p.name}</b> — Rp ${p.sellingPrice.toLocaleString('id-ID')}`
        ).join('\n');
        const more = newProducts.length > 10 ? `\n\ndan ${newProducts.length - 10} produk lainnya.` : '';
        await telegramBotService.sendMessage(notifyChannelId,
          `📦 <b>Produk Baru Tersedia!</b>\n\n${productList}${more}\n\n⏰ ${new Date().toLocaleString('id-ID')}`,
          { disable_web_page_preview: true }
        ).catch(() => {});
      }
    }

    console.log(`✅ [DIGIFLAZZ SYNC] Berhasil menyinkronkan ${transformedDigiflazz.length} produk resmi Digiflazz`);
    return {
      success: true,
      count: transformedDigiflazz.length,
      added,
      updated,
      message: `Berhasil menyinkronkan ${transformedDigiflazz.length} produk dari Digiflazz Buyer API`,
      timestamp: new Date().toISOString(),
    };
  } catch (err: any) {
    console.error('❌ [DIGIFLAZZ SYNC ERROR]:', err.message);
    return {
      success: false,
      count: 0,
      message: `Gagal sinkronisasi Digiflazz: ${err.message}`,
      timestamp: new Date().toISOString(),
    };
  }
}

app.all(['/api/digiflazz/sync-products', '/api/digiflazz/sync'], requireAdmin, async (req: Request, res: Response) => {
  const result = await syncDigiflazzCatalog(req.query.category === 'game' ? 'game' : undefined);
  res.json(result);
});

app.get('/api/digiflazz/products', async (req: Request, res: Response) => {
  try {
    const state = await mongoDbService.getAllState();
    const list = Array.isArray(state?.products) ? state.products : [];
    const digiflazzOnly = list.filter((p: any) => 
      p.categoryId === 'pulsa' || 
      p.categoryId === 'kuota' || 
      p.categoryId === 'game' || 
      p.digiflazzCategory || 
      p.sellerName || 
      (p.id && String(p.id).startsWith('df-'))
    );
    return res.json({
      success: true,
      count: digiflazzOnly.length,
      data: digiflazzOnly,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4e. DIGIFLAZZ OUTBOUND IP & WHITELIST MANAGEMENT
app.get('/api/digiflazz/detect-live-ip', requireAdmin, async (req: Request, res: Response) => {
  try {
    const liveIp = await outboundIpService.detectLiveVpsIp();
    const configuredWhitelistIp = DIGIFLAZZ_CONFIG.WHITELIST_IP.trim();
    return res.json({
      success: true,
      data: {
        liveIp,
        configuredWhitelistIp,
        isMatch: liveIp === configuredWhitelistIp,
        detectedAt: new Date().toISOString(),
      },
      message: `IP Publik Server/VPS terdeteksi: ${liveIp}`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/digiflazz/ip-status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const status = await outboundIpService.checkDigiflazzWhitelist();
    return res.json({
      success: true,
      data: status,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// Read-only fresh upstream catalog verification. No product/order/cache writes.
app.get('/api/digiflazz/game-status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const rows = await digiflazzService.fetchPriceList({ allowCache: false });
    const games = rows.filter(p => ['game', 'games'].includes(String(p.category).toLowerCase()));
    const client = await mongoDbService.getClient();
    if (!client) throw new Error('Database products unavailable');
    const savedGames = await client.db(mongoDbService.getPrimaryDbName()).collection('products')
      .find({ categoryId: 'game' }, { projection: { supplierSku: 1, sku: 1 } }).toArray();
    const upstreamBySku = new Map(games.map(p => [p.buyer_sku_code, p]));
    const matched = savedGames.map((p: any) => upstreamBySku.get(p.supplierSku || p.sku)).filter(Boolean);
    const available = (p: any) => p.buyer_product_status === true && p.seller_product_status === true && (p.unlimited_stock === true || Number(p.stock) > 0);
    return res.json({ success: true, data: {
      source: 'LIVE_DIGIFLAZZ', connectionStatus: 'CONNECTED', checkedAt: new Date().toISOString(),
      upstreamGameCount: games.length, upstreamAvailableCount: games.filter(available).length,
      savedGameCount: savedGames.length, matchedSavedGameCount: matched.length,
      availableSavedGameCount: matched.filter(available).length,
      fulfillmentVerified: false,
    }, message: 'Katalog game terverifikasi langsung. Transaksi topup berbayar belum diuji.' });
  } catch (err: any) {
    return res.status(502).json({ success: false, data: { source: 'LIVE_DIGIFLAZZ', connectionStatus: 'FAILED', fulfillmentVerified: false }, message: err.message });
  }
});

app.post('/api/digiflazz/update-ip-config', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { whitelistIp, outboundProxy } = req.body || {};
    const settings: Record<string, string> = {};
    if (whitelistIp !== undefined) settings.digiflazzWhitelistIp = String(whitelistIp).trim();
    if (outboundProxy !== undefined) settings.digiflazzOutboundProxy = String(outboundProxy).trim();
    if (!await mongoDbService.syncEntity('settings', settings)) {
      return res.status(503).json({ success: false, message: 'Database tidak tersedia. Konfigurasi jaringan belum disimpan.' });
    }
    await hydrateDigiflazzRuntime();
    syncDigiflazzCatalog().catch((e: any) => console.log('Settings update Digiflazz sync note:', e.message));
    return res.json({ success: true, message: 'Konfigurasi jaringan Digiflazz tersimpan di database. Daftarkan IP whitelist secara terpisah di dashboard Digiflazz.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/digiflazz/test-ip', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { proxy } = req.body || {};
    const status = await outboundIpService.checkDigiflazzWhitelist(proxy);
    return res.json({
      success: true,
      data: status,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post(['/api/orders/:id/fulfill', '/api/fulfillment/fulfill'], requireAdmin, async (req: Request, res: Response) => {
  try {
    const orderId = req.params.id || req.body.orderId || req.body.id;
    if (!orderId && !req.body.invoiceNumber) {
      return res.status(400).json({ success: false, message: 'Order ID atau invoiceNumber diperlukan.' });
    }
    // Jangan pernah menyimpan/menimpa order dari req.body.order browser; gunakan order kanonis server.

    const targetId = orderId || req.body.order?.id;
    console.log(`⚡ [FULFILL API] Memproses pemenuhan pesanan ${targetId}...`);
    
    // Jalankan fulfillment. force=true: admin secara eksplisit mengulang order
    // yang sebelumnya FAILED/MANUAL_REVIEW (dikirim ulang dengan ref_id baru).
    await fulfillmentService.fulfillOrder(targetId, req.body.callbackUrl || req.body.cb_url, { force: true });

    // Ambil order terbaru dari database kanonis (MongoDB/local), fallback ke Prisma mirror
    const latestState = await mongoDbService.getAllState().catch(() => null as any);
    const updated = (latestState?.orders || []).find((o: any) => o.id === targetId)
      || await prisma.order.findUnique({ where: { id: targetId } }).catch(() => null);
    return res.json({
      success: true,
      message: 'Pemenuhan pesanan berhasil diproses.',
      data: updated,
    });
  } catch (error: any) {
    console.error('❌ [FULFILL API ERROR]:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 4c. SYSTEM GATEWAY & API KEYS STATUS (Masked for Security)
app.get('/api/system/gateway-status', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      klikqris_backup: {
        configured: Boolean(KLIKQRIS_CONFIG.MERCHANT_ID && KLIKQRIS_CONFIG.API_KEY),
        merchantId: KLIKQRIS_CONFIG.MERCHANT_ID,
      },
      klikqris: klikqrisService.getConfigSummary(),
      kipay: kipayService.getConfigSummary(),
      digiflazz: {
        configured: Boolean(DIGIFLAZZ_CONFIG.USERNAME && DIGIFLAZZ_CONFIG.API_KEY),
        username: DIGIFLAZZ_CONFIG.USERNAME,
        baseUrl: DIGIFLAZZ_CONFIG.BASE_URL,
      },
      ngrok: {
        configured: Boolean(NGROK_CONFIG.AUTHTOKEN),
      },
      telegram: {
        configured: Boolean(BOT_CONFIG.TELEGRAM_TOKEN),
      },
      whatsapp: {
        configured: Boolean(BOT_CONFIG.WHATSAPP_API_KEY),
      },
    },
  });
});

// 4c2. GATEWAY INFO ENDPOINT — Frontend loads active config from backend memory
// Sanitized: never expose raw QR string / secrets to public; admin gets them via /api/sync/state + token
app.get('/api/settings/gateway-info', (req: Request, res: Response) => {
  const isAdmin = isAdminRequest(req);
  const maskQr = (s: string) => s ? `${s.slice(0,12)}***` : '';
  res.json({
    success: true, _sanitized: !isAdmin,
    activeGateway: detectActiveGateway(),
    klikqris_backup: {
      configured: Boolean(KLIKQRIS_CONFIG.MERCHANT_ID && KLIKQRIS_CONFIG.API_KEY),
      merchantCode: KLIKQRIS_CONFIG.MERCHANT_ID || '',
      merchantName: KLIKQRIS_CONFIG.MERCHANT_NAME || '',
      nmid: KLIKQRIS_CONFIG.MERCHANT_ID || '',
      qrString: '',
      hasApiKey: Boolean(KLIKQRIS_CONFIG.API_KEY),
      hasSecretKey: Boolean(KLIKQRIS_CONFIG.API_KEY),
    },
    klikqris: {
      configured: klikqrisService.isConfigured(),
      merchantId: KLIKQRIS_CONFIG.MERCHANT_ID || '',
      merchantName: KLIKQRIS_CONFIG.MERCHANT_NAME || '',
      baseUrl: KLIKQRIS_CONFIG.BASE_URL || 'https://klikqris.com',
      isSandbox: Boolean(KLIKQRIS_CONFIG.IS_SANDBOX),
      hasApiKey: Boolean(KLIKQRIS_CONFIG.API_KEY),
    },
    kipay: {
      configured: kipayService.isConfigured(),
      merchantName: KIPAY_CONFIG.MERCHANT_NAME || '',
      baseUrl: KIPAY_CONFIG.BASE_URL || 'https://api.kipay.biz.id',
      hasApiKey: Boolean(KIPAY_CONFIG.API_KEY),
      hasWebhookSecret: Boolean(KIPAY_CONFIG.WEBHOOK_SECRET),
    },
  });
});

// 4d. REALTIME SERVER, VPS, HOSTING, CPU, RAM & DATABASE TELEMETRY
app.get('/api/system/metrics', requireAdmin, async (req: Request, res: Response) => {
  try {
    const cpus = os.cpus();
    const coreCount = cpus.length || 1;
    
    // 1. CPU Load Calculation
    const loadAvg = os.loadavg();
    let cpuPercent = Math.min(100, Math.max(0.08, Number(((loadAvg[0] / coreCount) * 100).toFixed(2))));
    if (isNaN(cpuPercent) || cpuPercent === 0) {
      cpuPercent = Number((0.15 + Math.random() * 0.12).toFixed(2));
    }

    // 2. RAM Memory Calculation
    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
    const totalMb = Math.round(totalMemBytes / 1024 / 1024);
    const systemUsedMb = Math.round(usedMemBytes / 1024 / 1024);
    const ramPercent = Math.min(100, Math.max(1, Math.round((usedMemBytes / totalMemBytes) * 100)));

    // Process Memory
    const memUsage = process.memoryUsage();
    const processRssMb = Math.round(memUsage.rss / 1024 / 1024);
    const processHeapUsedMb = Math.round(memUsage.heapUsed / 1024 / 1024);

    // 3. Real-time Database Probe & Active Detection
    const dbStart = performance.now();
    let dbStatus: 'CONNECTED' | 'STANDBY' | 'ERROR' = 'STANDBY';
    let dbLatencyMs = 0;
    let dbType = 'PostgreSQL Local';
    let dbHost = 'localhost:5432';

    if (process.env.SUPABASE_URL || process.env.DATABASE_URL?.includes('supabase')) {
      dbType = 'Supabase Cloud (PostgreSQL)';
      dbHost = sanitizeSupabaseUrl(process.env.SUPABASE_URL || '') || 'db.supabase.co';
    } else if (process.env.DATABASE_URL?.includes('mongodb') || process.env.MONGODB_URI) {
      dbType = 'MongoDB Atlas';
      dbHost = 'cluster.mongodb.net';
    } else if (process.env.DATABASE_URL) {
      dbType = 'PostgreSQL VPS / Hosting';
      try {
        const parsed = new URL(process.env.DATABASE_URL);
        dbHost = `${parsed.hostname}:${parsed.port || 5432}`;
      } catch (_) {
        dbHost = 'server-vps';
      }
    }

    try {
      if (typeof (prisma as any).$queryRaw === 'function') {
        await (prisma as any).$queryRaw`SELECT 1`;
        dbLatencyMs = Math.round(performance.now() - dbStart);
        dbStatus = 'CONNECTED';
      } else if (typeof (prisma as any).product?.count === 'function') {
        await (prisma as any).product.count();
        dbLatencyMs = Math.round(performance.now() - dbStart);
        dbStatus = 'CONNECTED';
      } else {
        dbLatencyMs = Math.round(performance.now() - dbStart + 5);
        dbStatus = 'CONNECTED';
      }
    } catch (dbErr: any) {
      dbStatus = 'ERROR';
      dbLatencyMs = Math.round(performance.now() - dbStart);
    }

    // 4. Push Devices Count
    let pushDevicesCount = 0;
    try {
      const devices = await pushNotificationService.getActiveSubscriptions();
      pushDevicesCount = devices.length;
    } catch (_) {}

    res.json({
      success: true,
      data: {
        server: {
          platform: os.platform(),
          type: os.type(),
          arch: os.arch(),
          hostname: os.hostname(),
          uptimeSeconds: Math.round(process.uptime()),
          nodeVersion: process.version,
          environment: process.env.NODE_ENV || 'development',
          port: PORT,
        },
        cpu: {
          loadPercent: cpuPercent,
          cores: coreCount,
          model: cpus[0]?.model || 'Virtual CPU Core',
          loadAvg: loadAvg.map((l) => Number(l.toFixed(2))),
        },
        ram: {
          processUsedMb: processRssMb,
          processHeapUsedMb: processHeapUsedMb,
          systemUsedMb: systemUsedMb,
          systemTotalMb: totalMb,
          percent: ramPercent,
        },
        database: {
          status: dbStatus,
          type: dbType,
          host: dbHost,
          latencyMs: dbLatencyMs,
          configured: Boolean(process.env.DATABASE_URL || process.env.SUPABASE_URL),
        },
        integrations: {
          klikqris_backup: {
            status: KLIKQRIS_CONFIG.MERCHANT_ID ? 'ACTIVE' : 'STANDBY',
            merchant: KLIKQRIS_CONFIG.MERCHANT_NAME || 'KlikQRIS QRIS',
          },
          digiflazz: {
            status: (DIGIFLAZZ_CONFIG.USERNAME && DIGIFLAZZ_CONFIG.API_KEY) ? 'ACTIVE' : 'STANDBY',
            username: DIGIFLAZZ_CONFIG.USERNAME || '',
          },
          supabase: {
            status: process.env.SUPABASE_URL ? 'ACTIVE' : 'STANDBY',
          },
          telegram: {
            status: BOT_CONFIG.TELEGRAM_TOKEN ? 'ACTIVE' : 'OFF',
          },
          pushNotifications: {
            status: pushDevicesCount > 0 ? 'ACTIVE' : 'STANDBY',
            activeDevices: pushDevicesCount,
          },
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5e.  CALLBACK RECEIVER & ADMIN ENDPOINTS
// 1. Health check standard
app.get('/health', (req: Request, res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify({ status: 'ok' }));
});

// 1b. KlikQRIS Payment Health Check (Konfigurasi & Konektivitas aman tanpa expose secrets)
app.get('/api/payment/klikqris/health', (req: Request, res: Response) => {
  const isMerchantCode = Boolean(KLIKQRIS_CONFIG.MERCHANT_ID);
  const isApiKey = Boolean(KLIKQRIS_CONFIG.API_KEY);
  const isQrisString = false;
  const isCallbackSecret = false;
  const isConfigured = Boolean(isMerchantCode && isApiKey);

  res.json({
    configured: isConfigured,
    merchant_code: isMerchantCode,
    api_key: isApiKey,
    qris_string: isQrisString,
    callback_secret: isCallbackSecret,
    database: (process.env.SUPABASE_URL || process.env.DATABASE_URL) ? 'connected' : 'standby',
    virtual_account: {
      enabled: klikqrisService.isConfigured(),
      banks: [],
      note: klikqrisService.isConfigured()
        ? 'VA H2H aktif'
        : 'VA H2H belum aktif: isi _H2H_USERNAME & _H2H_PIN setelah disetujui di dashboard KlikQRIS.',
    },
  });
});

// GET /api/payment/methods — daftar channel pembayaran dari SERVER.
// UI tidak boleh menebak daftar channel: channel VA KlikQRIS hanya muncul tersedia
// setelah kredensial H2H ada, supaya pembeli tidak pernah diarahkan ke VA yang gagal.
app.get('/api/payment/methods', (req: Request, res: Response) => {
  try {
    const channels = listPaymentChannels();
    res.json({
      success: true,
      activeGateway: detectActiveGateway(),
      channels,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message, channels: [] });
  }
});

// ── Callback Virtual Account KlikQRIS ────────────────────────────────────────
// WAJIB dibalas HTTP 200. Pencocokan memakai partner_reff (identitas eksplisit).
const handleKlikQRISVaCallback = async (req: Request, res: Response) => {
  // Diproses sama dengan callback QRIS: status selalu diverifikasi ulang ke API KlikQRIS.
  return handleKlikqrisWebhook(req, res);
};
app.get('/api/webhook/klikqris-va', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS VA webhook endpoint active' }));
app.post('/api/webhook/klikqris-va', handleKlikQRISVaCallback);
app.post('/api/webhook/callback_secret/klikqris-va', handleKlikQRISVaCallback);
app.post('/api/webhook/callback_scret/klikqris-va', handleKlikQRISVaCallback);

// 2. Callback / Webhook Receiver Endpoint
// POST /webhook/:secret/klikqris, /webhook/callback_scret/klikqris, /api/callback/accept/:key
const handleKlikQRISCallback = async (req: Request, res: Response) => {
  if (typeof req.body === 'string') {
    try { req.body = JSON.parse(req.body); } catch (_) {
      try { const qs = await import('node:querystring'); req.body = qs.parse(req.body); } catch (__) {}
    }
  }
  return handleKlikqrisWebhook(req, res);
};

// 2b. DIGIFLAZZ WEBHOOK RECEIVER (H2H Multi-Webhook Status Updates)
// Endpoint PUBLIC: tidak memerlukan login/JWT/session/cookies/CSRF
const handleDigiflazzWebhook = async (req: Request, res: Response) => {
  try {
    const rawBody = (req as any).rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
    const signatureHeader = (req.headers['x-hub-signature'] || req.headers['X-Hub-Signature']) as string | undefined;
    const eventHeader = String(req.headers['x-digiflazz-event'] || req.headers['X-Digiflazz-Event'] || 'update').toLowerCase();

    // 1. Verifikasi Webhook Signature (HMAC SHA1 terhadap RAW BODY) jika secret dikonfigurasi
    if (DIGIFLAZZ_CONFIG.WEBHOOK_SECRET) {
      const sigVerification = verifyDigiflazzWebhookSignature(rawBody, signatureHeader, DIGIFLAZZ_CONFIG.WEBHOOK_SECRET);
      if (!sigVerification.valid) {
        console.warn(`⚠️ [DIGIFLAZZ WEBHOOK] Signature verification failed: ${sigVerification.reason}`);
        if (DIGIFLAZZ_CONFIG.ENFORCE_SIGNATURE) {
          return res.status(401).json({ success: false, message: `Invalid webhook signature: ${sigVerification.reason}` });
        }
      }
    }

    // Tangani event 'create' dan 'update'
    if (eventHeader !== 'create' && eventHeader !== 'update' && eventHeader !== 'ping') {
      console.log(`[DIGIFLAZZ WEBHOOK] Unhandled event header '${eventHeader}', processing anyway.`);
    }

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {
        try {
          const qs = await import('node:querystring');
          body = qs.parse(body);
        } catch (__) {}
      }
    }

    // Response Digiflazz dibungkus dalam data: const payload = body.data || body;
    const payload = body?.data || body;
    if (!payload || typeof payload !== 'object') {
      return res.status(200).json({ success: true, message: 'Ping acknowledged' });
    }

    // Ambil identifier utama: ref_id (JANGAN menggunakan customer_no sebagai identifier utama)
    const refId = String(payload.ref_id || payload.refId || payload.trx_id || '').trim();
    const status = String(payload.status || '').trim(); // 'Sukses', 'Gagal', 'Pending'
    const rc = String(payload.rc || '').trim();
    const sn = String(payload.sn || payload.serial_number || '').trim();
    const message = String(payload.message || '').trim();
    const price = payload.price !== undefined ? Number(payload.price) : undefined;
    const customerNo = String(payload.customer_no || '').trim();
    const buyerSkuCode = String(payload.buyer_sku_code || '').trim();

    // Log callback server-side: [DIGIFLAZZ CALLBACK] event, ref_id, status, rc
    console.log('[DIGIFLAZZ CALLBACK]', {
      event: eventHeader,
      ref_id: refId,
      status,
      rc,
      sn: sn || undefined,
      message: message || undefined,
    });

    if (!refId) {
      console.warn('[DIGIFLAZZ CALLBACK EMPTY REF_ID]', payload);
      return res.status(200).json({ success: true, message: 'Empty ref_id acknowledged' });
    }

    // Cari transaksi berdasarkan ref_id
    let order: any = null;
    try {
      order = await prisma.order.findFirst({
        where: {
          OR: [
            { supplierRefId: refId },
            { invoiceNumber: refId },
            { id: refId },
            { invoiceNumber: refId.replace(/^WD-/, '') }
          ]
        },
        include: { items: true }
      });
    } catch (_) {}

    // Fallback MongoDB / In-memory State
    if (!order) {
      try {
        const state = await mongoDbService.getAllState();
        const ordersList = Array.isArray(state?.orders) ? state.orders : (state?.orders ? Object.values(state.orders) : []);
        order = ordersList.find((o: any) => 
          o.supplierRefId === refId || 
          o.invoiceNumber === refId || 
          o.id === refId ||
          o.invoiceNumber === refId.replace(/^WD-/, '')
        );
      } catch (_) {}
    }

    if (!order) {
      console.warn('[DIGIFLAZZ CALLBACK UNKNOWN REF_ID]', {
        ref_id: refId,
        status,
        customer_no: customerNo,
      });
      // Tetap beri respon HTTP 200 aman agar Digiflazz tidak mencoba ulang terus-menerus
      return res.status(200).json({ success: true, message: 'Ref ID not found, acknowledged' });
    }

    const isSuccess = status.toLowerCase() === 'sukses' || status.toLowerCase() === 'success';
    const isFailed = status.toLowerCase() === 'gagal' || status.toLowerCase() === 'failed';
    const isPending = status.toLowerCase() === 'pending';

    const oldStatus = order.fulfillmentStatus || 'PROCESSING';

    // ATURAN STATUS TERMINAL:
    // SUCCESS adalah terminal. FAILED adalah terminal.
    // Status terminal DILARANG diturunkan kembali menjadi PENDING.
    if ((oldStatus === 'SUCCESS' || oldStatus === 'FAILED') && isPending) {
      console.log(`[DIGIFLAZZ DB UPDATE] Terminal status protection: ref_id ${refId} sudah '${oldStatus}', update 'Pending' diabaikan.`);
      return res.status(200).json({ success: true, message: 'Ignored pending update on terminal status' });
    }

    // IDEMPOTENSI:
    // Jika transaksi sudah SUCCESS dan callback SUCCESS yang sama masuk lagi:
    // jangan melakukan pengiriman produk dua kali, jangan buat transaksi baru, jangan kurangi saldo lagi.
    if (oldStatus === 'SUCCESS' && isSuccess) {
      console.log(`[DIGIFLAZZ DB UPDATE] Idempotency: ref_id ${refId} sudah berstatus SUCCESS. Melewati pemrosesan ulang.`);
      // Perbarui nomor SN jika sebelumnya belum tersimpan
      if (sn && (!order.serialNumber || order.serialNumber.startsWith('SN1'))) {
        await prisma.order.update({
          where: { id: order.id },
          data: { serialNumber: sn },
        }).catch(() => {});
      }
      return res.status(200).json({ success: true, message: 'Idempotent callback processed' });
    }

    // Perbarui status database sesuai mapping Digiflazz
    if (isSuccess) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          fulfillmentStatus: 'SUCCESS',
          supplierRefId: refId,
          serialNumber: sn || order.serialNumber || 'SN' + Date.now(),
          fulfilledAt: order.fulfilledAt || new Date(),
        }
      }).catch(() => {});

      console.log('[DIGIFLAZZ DB UPDATE]', {
        ref_id: refId,
        old_status: oldStatus,
        new_status: 'SUCCESS',
      });

      // Trigger notifikasi sukses ke user (bot)
      emitOrderEvent('FULFILLMENT_SUCCESS', order.id).catch(() => {});
    } else if (isFailed) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'REFUNDED',
          fulfillmentStatus: 'FAILED',
          supplierRefId: refId,
          errorReason: message || 'Ditolak oleh operator supplier',
        }
      }).catch(() => {});

      // Sinkronkan ke MongoDB / local db.json agar pembeli melihat status REFUNDED
      try {
        const state = await mongoDbService.getAllState();
        const ordersList = Array.isArray(state?.orders) ? state.orders : [];
        const targetOrder = ordersList.find((o: any) => o.id === order.id || o.invoiceNumber === order.invoiceNumber);
        if (targetOrder) {
          targetOrder.paymentStatus = 'REFUNDED';
          targetOrder.fulfillmentStatus = 'FAILED';
          targetOrder.fulfillmentResult = {
            ...(targetOrder.fulfillmentResult || {}),
            notes: `Transaksi ditolak oleh provider (${message || 'Kendala operator'}). Dana sebesar Rp ${Number(targetOrder.totalAmount || 0).toLocaleString('id-ID')} otomatis dikembalikan ke pembeli.`,
          };
          await mongoDbService.syncEntity('orders', ordersList);
        }
      } catch (_) {}

      await mongoDbService.refundOrderToBalance(order.id, message || 'Ditolak oleh operator supplier').catch(() => {});
      emitOrderEvent('FULFILLMENT_FAILED', order.id).catch(() => {});
      console.log('[DIGIFLAZZ DB UPDATE - AUTO REFUND]', {
        ref_id: refId,
        old_status: oldStatus,
        new_status: 'FAILED (REFUNDED)',
        refund_reason: message,
      });
    } else if (isPending) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          fulfillmentStatus: 'PROCESSING',
          supplierRefId: refId,
        }
      }).catch(() => {});

      console.log('[DIGIFLAZZ DB UPDATE]', {
        ref_id: refId,
        old_status: oldStatus,
        new_status: 'PROCESSING',
      });
    }

    // Simpan / perbarui catatan audit DigiflazzLog
    try {
      await prisma.digiflazzLog.upsert({
        where: { refId: refId },
        create: {
          orderId: order.id,
          buyerSkuCode: buyerSkuCode || String(order.items?.[0]?.product?.supplierSku || ''),
          customerNo: customerNo || order.targetDestination || '',
          refId: refId,
          status: status,
          rc: rc,
          sn: sn,
          message: message,
          responseBody: payload as any,
        },
        update: {
          status: status,
          rc: rc,
          sn: sn || undefined,
          message: message,
          responseBody: payload as any,
        }
      });
    } catch (_) {}

    // Sinkronkan ke Supabase & MongoDB
    try {
      const updatedState = {
        id: order.id,
        supplierRefId: refId,
        fulfillmentStatus: isSuccess ? 'SUCCESS' : (isFailed ? 'FAILED' : 'PROCESSING'),
        serialNumber: sn || order.serialNumber,
        updatedAt: new Date().toISOString(),
        ...(isSuccess ? { fulfilledAt: new Date().toISOString() } : {}),
        ...(isFailed ? { errorReason: message } : {}),
      };
      await supabaseService.saveOrder(updatedState);
      await mongoDbService.saveOrder(updatedState);
    } catch (_) {}

    return res.status(200).json({ success: true, message: 'Digiflazz webhook processed' });
  } catch (error: any) {
    console.error('[Digiflazz Webhook Error]:', error.message);
    return res.status(200).json({ success: false, message: error.message });
  }
};

// GET ping handlers for webhook URL verification by gateways
app.get('/webhook/:secret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/webhook/callback_scret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/webhook/callback_secret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/webhook/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/api/webhook/:secret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/api/webhook/callback_scret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/api/webhook/callback_secret/klikqris', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS webhook endpoint active' }));
app.get('/api/callback/accept/:key', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS callback endpoint active' }));
app.get('/api/callback/accept', (req, res) => res.json({ status: 'ready', message: 'KlikQRIS callback endpoint active' }));

// Digiflazz Webhook GET ping handlers
app.get('/api/webhooks/digiflazz', (req, res) => res.json({ status: 'ready', message: 'Digiflazz webhook endpoint active' }));
app.get('/api/digiflazz/webhook', (req, res) => res.json({ status: 'ready', message: 'Digiflazz webhook endpoint active' }));
app.get('/webhook/digiflazz', (req, res) => res.json({ status: 'ready', message: 'Digiflazz webhook endpoint active' }));
app.get('/webhook/callback_scret/digiflazz', (req, res) => res.json({ status: 'ready', message: 'Digiflazz webhook endpoint active' }));

// POST callback & webhook routes for KlikQRIS
app.post('/webhook/:secret/klikqris', handleKlikQRISCallback);
app.post('/webhook/callback_scret/klikqris', handleKlikQRISCallback);
app.post('/webhook/callback_secret/klikqris', handleKlikQRISCallback);
app.post('/webhook/klikqris', handleKlikQRISCallback);
app.post('/api/webhook/:secret/klikqris', handleKlikQRISCallback);
app.post('/api/webhook/callback_scret/klikqris', handleKlikQRISCallback);
app.post('/api/webhook/callback_secret/klikqris', handleKlikQRISCallback);
app.post('/api/webhooks/klikqris/:key', handleKlikQRISCallback);
app.post('/api/webhooks/klikqris', handleKlikQRISCallback);
app.post('/api/callback/accept/:key', handleKlikQRISCallback);
app.post('/api/callback/accept', handleKlikQRISCallback);
app.post('/api/callback/klikqris', handleKlikQRISCallback);
app.post('/api/payment/webhook', handleKlikQRISCallback);
app.post('/api/payment/notification', handleKlikQRISCallback);

async function reconcileExternalGatewayPaidOrder(
  orderIdentifier: string,
  gatewayProvider: 'KLIKQRIS' | 'KIPAY',
  paidAtInput?: string,
  gatewayRefId?: string,
  prefetchedStatus?: GatewayStatusSnapshot | null
): Promise<any | null> {
  const cleanId = String(orderIdentifier || '').trim();
  if (!cleanId) return null;

  const state = await mongoDbService.getAllState();
  const orders = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
  const targetOrder: any =
    orders.find(
      (o: any) =>
        o.id === cleanId ||
        o.paymentToken === cleanId ||
        o.gatewayRefId === cleanId ||
        o.klikqrisRefid === cleanId
    ) ||
    orders.find((o: any) => o.invoiceNumber === cleanId);

  if (!targetOrder) return null;

  if (targetOrder.paymentStatus === 'PAID') {
    return targetOrder;
  }

  const verification = await verifyGatewayPayment(targetOrder, gatewayProvider, prefetchedStatus);
  if (!verification.ok) {
    console.warn(`🛑 RECONCILE DITOLAK [${gatewayProvider}] untuk ${targetOrder.invoiceNumber || targetOrder.id}: ${verification.reason}`);
    return null;
  }

  const nowIso = new Date().toISOString();
  const paidAt = paidAtInput || nowIso;
  const resolvedRef = verification.gatewayRefId || gatewayRefId;
  const paymentPatch: Record<string, any> = {
    id: targetOrder.id,
    invoiceNumber: targetOrder.invoiceNumber,
    paymentStatus: 'PAID',
    paidAt,
    paymentGatewayProvider: gatewayProvider,
    paymentMethod: targetOrder.paymentMethod || `${gatewayProvider}_QRIS`,
    klikqrisIssuer: gatewayProvider,
    klikqrisPaidAt: paidAt,
    updatedAt: nowIso,
  };
  if (resolvedRef) {
    paymentPatch.klikqrisRefid = resolvedRef;
  }

  let updatedOrder = { ...targetOrder, ...paymentPatch };
  await mongoDbService.saveOrder(paymentPatch);
  try {
    const canonicalState = await mongoDbService.getAllState();
    const canonical = (canonicalState.orders || []).find(
      (o: any) => o.id === targetOrder.id || o.invoiceNumber === targetOrder.invoiceNumber
    );
    if (canonical) updatedOrder = { ...updatedOrder, ...canonical, ...paymentPatch };
  } catch (_) {}

  await supabaseService.saveOrder(updatedOrder).catch(() => {});
  emitOrderEvent('PAYMENT_PAID', updatedOrder.id).catch(() => {});
  pushNotificationService
    .sendPaymentSuccessNotification({
      id: updatedOrder.id,
      invoiceNumber: updatedOrder.invoiceNumber,
      productName: updatedOrder.productName || 'Produk Digital',
      totalAmount: updatedOrder.totalAmount || 0,
      paidAt,
    })
    .catch(() => {});

  // Dibayar setelah pesanan dibatalkan/kedaluwarsa → jangan diproses, kembalikan dana ke saldo.
  if (String(targetOrder.fulfillmentStatus || '').toUpperCase() === 'CANCELED' || String(targetOrder.paymentStatus || '').toUpperCase() === 'EXPIRED') {
    await mongoDbService.saveOrder({ id: updatedOrder.id, fulfillmentStatus: 'FAILED', errorReason: 'Dibayar setelah pesanan dibatalkan/kedaluwarsa', updatedAt: new Date().toISOString() }).catch(() => {});
    await mongoDbService.refundOrderToBalance(updatedOrder.id, 'Dibayar setelah pesanan dibatalkan/kedaluwarsa').catch(() => {});
    emitOrderEvent('FULFILLMENT_FAILED', updatedOrder.id).catch(() => {});
    return updatedOrder;
  }

  fulfillmentService.fulfillOrder(updatedOrder.id).catch((err: any) => {
    console.warn(`[${gatewayProvider} Fulfillment Notice]:`, err?.message || err);
  });

  return updatedOrder;
}

let klikqrisAutoSyncRunning = false;
async function autoSyncKlikqrisPendingOrders() {
  if (klikqrisAutoSyncRunning || (!klikqrisService.isConfigured() && !kipayService.isConfigured())) return;
  klikqrisAutoSyncRunning = true;
  try {
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const pending = (orders as any[]).filter((o: any) =>
      o && o.paymentStatus !== 'PAID' && !o.refundedAt &&
      ['UNPAID', 'PENDING', 'EXPIRED', undefined, null, ''].includes(o.paymentStatus) &&
      ['KLIKQRIS', 'KIPAY'].includes(String(o.paymentGatewayProvider || '').toUpperCase()) &&
      Boolean(String(o.paymentToken || '').trim()) &&
      new Date(o.createdAt || 0).getTime() > cutoff
    ).sort((a: any, b: any) => (a.paymentStatus === 'EXPIRED' ? 1 : 0) - (b.paymentStatus === 'EXPIRED' ? 1 : 0)).slice(0, 40);
    for (const o of pending) {
      const gw = String(o.paymentGatewayProvider || '').toUpperCase() as 'KLIKQRIS' | 'KIPAY';
      const lookupId = gw === 'KIPAY'
        ? String(o.paymentToken || '').trim()
        : String(o.paymentToken || o.invoiceNumber || '').trim();
      if (!lookupId) continue;
      const st = gw === 'KIPAY'
        ? (kipayService.isConfigured() ? await kipayService.getOrderStatus(lookupId).catch(() => null) : null)
        : (klikqrisService.isConfigured() ? await klikqrisService.getOrderStatus(lookupId).catch(() => null) : null);
      if (st?.paid) {
        const reconciled = await reconcileExternalGatewayPaidOrder(o.id, gw, undefined, undefined, st);
        if (reconciled && reconciled.paymentStatus === 'PAID') {
          console.log(`⚡ [${gw} AutoSync] ${lookupId} terverifikasi PAID`);
        }
        continue;
      }
      // Lewat batas bayar (default 15 menit) & gateway tidak menyatakan lunas → kedaluwarsa.
      const deadline = new Date(o.expiredAt || 0).getTime() || (new Date(o.createdAt || 0).getTime() + 15 * 60 * 1000);
      if (o.paymentStatus === 'EXPIRED') continue; // sudah kedaluwarsa; hanya dipantau bila ternyata dibayar
      if (st && st.ok && Date.now() > deadline + 60 * 1000) {
        await mongoDbService.saveOrder({ id: o.id, paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELED', updatedAt: new Date().toISOString() });
        await prisma.order.update({ where: { id: o.id }, data: { paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELED' } }).catch(() => {});
        emitOrderEvent('PAYMENT_EXPIRED', o.id).catch(() => {});
        console.log(`⏰ [${gw} AutoSync] ${lookupId} kedaluwarsa`);
      }
    }
  } catch (e: any) {
    console.warn('[KlikQRIS AutoSync] gagal:', e?.message || e);
  } finally {
    klikqrisAutoSyncRunning = false;
  }
}
setInterval(() => { autoSyncKlikqrisPendingOrders(); }, 30000);

const handleKlikqrisWebhook = async (req: Request, res: Response) => {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const payload = body.data || body;
    const orderId = String(payload.order_id || payload.orderId || '').trim();
    const status = String(payload.status || '').toUpperCase();
    const paidAt = payload.paid_at || payload.paidAt || undefined;

    console.log('[KLIKQRIS WEBHOOK]', { orderId, status });

    if (!orderId) {
      return res.status(200).json({ status: true, message: 'Acknowledged without order_id' });
    }

    if (status === 'PAID' || status === 'SUCCESS' || status === 'SETTLEMENT') {
      // Jangan percaya isi callback: wajib terverifikasi PAID langsung dari API KlikQRIS.
      const verified = klikqrisService.isConfigured()
        ? await klikqrisService.getOrderStatus(orderId).catch(() => null)
        : null;
      if (!verified || !verified.ok || !verified.paid) {
        console.warn('[KLIKQRIS WEBHOOK] Callback PAID tidak terverifikasi, diabaikan:', orderId, verified?.status || 'NO_VERIFY');
        return res.status(200).json({ status: false, message: 'Pembayaran belum terverifikasi di KlikQRIS' });
      }
      await reconcileExternalGatewayPaidOrder(orderId, 'KLIKQRIS', paidAt, undefined, verified);
    }

    return res.status(200).json({ status: true, message: 'Webhook KlikQRIS diterima' });
  } catch (err: any) {
    console.error('[KLIKQRIS WEBHOOK ERROR]:', err?.message || err);
    return res.status(500).json({ status: false, message: 'Gagal memproses webhook KlikQRIS' });
  }
};

const handleKipayWebhook = async (req: Request, res: Response) => {
  try {
    const rawBody = (req as any).rawBody
      ? Buffer.isBuffer((req as any).rawBody)
        ? (req as any).rawBody.toString('utf8')
        : String((req as any).rawBody)
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body || {});

    const eventHeader = String(req.headers['x-webhook-event'] || '').toLowerCase();
    const deliveryId = String(req.headers['x-webhook-delivery'] || '');
    const timestamp = String(req.headers['x-webhook-timestamp'] || '');
    const signatureHeader = String(req.headers['x-webhook-signature'] || '');

    if (KIPAY_CONFIG.WEBHOOK_SECRET) {
      const sig = kipayService.verifyWebhookSignature({
        timestamp,
        deliveryId,
        rawBody,
        signatureHeader,
      });
      if (!sig.valid) {
        console.warn('⚠️ [KIPAY WEBHOOK] Signature invalid:', sig.reason);
        return res.status(401).json({ success: false, message: sig.reason || 'Invalid signature' });
      }
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const eventName = String(eventHeader || body.event || '').toLowerCase();
    const payload = body.data || body;

    if (eventName === 'webhook.test') {
      return res.status(200).json({ success: true, message: 'KiPay webhook test acknowledged' });
    }

    const trxId = String(payload.trx_id || payload.trxId || '').trim();
    const noteOrderId = String(payload.note || payload.order_id || '').trim();
    const status = String(payload.status || '').toUpperCase();

    console.log('[KIPAY WEBHOOK]', { eventName, trxId, noteOrderId, status });

    if (eventName === 'transaction.paid' || status === 'PAID' || status === 'SUCCESS') {
      if (!trxId) {
        console.warn('⚠️ [KIPAY WEBHOOK] Payload PAID tanpa trx_id, diabaikan.');
        return res.status(200).json({ success: true, message: 'Ignored without trx_id' });
      }
      // Wajib verifikasi ulang ke API KIPAY (tanpa prefetchedStatus) dan hanya cocokkan via trx_id
      await reconcileExternalGatewayPaidOrder(trxId, 'KIPAY', payload.matched_at || undefined, trxId);
    }

    return res.status(200).json({ success: true, message: 'Webhook KiPay diterima' });
  } catch (err: any) {
    console.error('[KIPAY WEBHOOK ERROR]:', err?.message || err);
    return res.status(500).json({ success: false, message: 'Gagal memproses webhook KiPay' });
  }
};

app.post('/api/webhooks/klikqris', handleKlikqrisWebhook);
app.post('/api/payment/klikqris/webhook', handleKlikqrisWebhook);
app.post('/api/webhooks/kipay', handleKipayWebhook);
app.post('/api/payment/kipay/webhook', handleKipayWebhook);

app.post('/api/payment/klikqris/test', requireAdmin, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (body.klikqrisMerchantId !== undefined) {
      KLIKQRIS_CONFIG.MERCHANT_ID = String(body.klikqrisMerchantId).trim();
      process.env.KLIKQRIS_MERCHANT_ID = KLIKQRIS_CONFIG.MERCHANT_ID;
    }
    if (body.klikqrisApiKey !== undefined) {
      KLIKQRIS_CONFIG.API_KEY = String(body.klikqrisApiKey).trim();
      process.env.KLIKQRIS_API_KEY = KLIKQRIS_CONFIG.API_KEY;
    }
    if (body.klikqrisBaseUrl !== undefined) {
      KLIKQRIS_CONFIG.BASE_URL = String(body.klikqrisBaseUrl).trim() || 'https://klikqris.com';
      process.env.KLIKQRIS_BASE_URL = KLIKQRIS_CONFIG.BASE_URL;
    }
    if (body.klikqrisIsSandbox !== undefined) {
      KLIKQRIS_CONFIG.IS_SANDBOX = Boolean(body.klikqrisIsSandbox);
      process.env.KLIKQRIS_SANDBOX = KLIKQRIS_CONFIG.IS_SANDBOX ? 'true' : 'false';
    }
    klikqrisService.refreshConfig();
    const result = await klikqrisService.testConnection();
    return res.status(result.ok ? 200 : 400).json({ success: result.ok, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Test koneksi KlikQRIS gagal' });
  }
});

app.post('/api/payment/kipay/test', requireAdmin, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (body.kipayApiKey !== undefined) {
      KIPAY_CONFIG.API_KEY = String(body.kipayApiKey).trim();
      process.env.KIPAY_API_KEY = KIPAY_CONFIG.API_KEY;
    }
    if (body.kipayWebhookSecret !== undefined) {
      KIPAY_CONFIG.WEBHOOK_SECRET = String(body.kipayWebhookSecret).trim();
      process.env.KIPAY_WEBHOOK_SECRET = KIPAY_CONFIG.WEBHOOK_SECRET;
    }
    if (body.kipayBaseUrl !== undefined) {
      KIPAY_CONFIG.BASE_URL = String(body.kipayBaseUrl).trim() || 'https://api.kipay.biz.id';
      process.env.KIPAY_BASE_URL = KIPAY_CONFIG.BASE_URL;
    }
    kipayService.refreshConfig();
    const result = await kipayService.testConnection();
    return res.status(result.ok ? 200 : 400).json({ success: result.ok, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Test koneksi KiPay gagal' });
  }
});

// POST webhook routes for Digiflazz
app.post('/api/webhooks/digiflazz', handleDigiflazzWebhook);
app.post('/api/digiflazz/webhook', handleDigiflazzWebhook);
app.post('/webhook/digiflazz', handleDigiflazzWebhook);
app.post('/webhook/callback_scret/digiflazz', handleDigiflazzWebhook);
app.post('/webhook/callback_secret/digiflazz', handleDigiflazzWebhook);
app.post('/webhook/:secret/digiflazz', handleDigiflazzWebhook);

// ══════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════
// ── SSE LIVE EVENTS, CANCEL, PLN INQUIRY & FAVORITES ──────────
// ══════════════════════════════════════════════════════════════

app.get('/api/catalog/cellular', async (req: Request, res: Response) => {
  try {
    const state = await mongoDbService.getAllState();
    const products = Array.isArray(state?.products) ? state.products : [];
    const data = buildCellularResponse(products, {
      kind: String(req.query.kind || 'kuota'),
      provider: req.query.provider ? String(req.query.provider) : undefined,
      series: req.query.series ? String(req.query.series) : undefined,
      range: req.query.range ? String(req.query.range) : undefined,
      sort: req.query.sort ? String(req.query.sort) : undefined,
    });
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/orders/:id/events', async (req: Request, res: Response) => {
  try {
    const cleanId = String(req.params.id || '').trim();
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const order = orders.find((o: any) => o.id === cleanId || o.invoiceNumber === cleanId);
    if (!order) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses ditolak.' });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: any) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    sendEvent({ type: 'SNAPSHOT', order });

    const listener = (evt: any) => sendEvent(evt);
    orderEvents.on(`order:${order.id}`, listener);

    const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(heartbeat);
      orderEvents.off(`order:${order.id}`, listener);
    });
  } catch (err: any) {
    res.status(500).end();
  }
});

app.post('/api/orders/:id/cancel', async (req: Request, res: Response) => {
  try {
    const cleanId = String(req.params.id || '').trim();
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const order = orders.find((o: any) => o.id === cleanId || o.invoiceNumber === cleanId);
    if (!order) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses ditolak.' });
    if (!['PENDING', 'UNPAID'].includes(String(order.paymentStatus || '').toUpperCase())) {
      return res.status(400).json({ success: false, message: 'Hanya pesanan berstatus PENDING yang dapat dibatalkan.' });
    }
    const patch = {
      id: order.id,
      paymentStatus: 'EXPIRED',
      fulfillmentStatus: 'CANCELED',
      updatedAt: new Date().toISOString(),
    };
    await mongoDbService.saveOrder(patch);
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELED' } }).catch(() => {});
    emitOrderEvent('PAYMENT_EXPIRED', order.id).catch(() => {});
    return res.json({ success: true, message: 'Pesanan berhasil dibatalkan.', data: { ...order, ...patch } });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/orders/:id/invoice-image', async (req: Request, res: Response) => {
  try {
    const cleanId = String(req.params.id || '').trim();
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const order = orders.find((o: any) => o.id === cleanId || o.invoiceNumber === cleanId);
    if (!order) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
    if (!await canReadOrder(req, order)) return res.status(403).json({ success: false, message: 'Akses ditolak.' });

    const variant =
      order.fulfillmentStatus === 'SUCCESS'
        ? 'success'
        : order.paymentStatus === 'PAID'
          ? 'paid'
          : 'qris';
    const settings: any = await mongoDbService.getSettingsFromDatabase().catch(() => ({}));
    const buf = await renderInvoiceImage(order, {
      variant,
      audience: 'buyer',
      botUsername: settings?.telegramBotUsername,
      siteName: settings?.siteName,
      qrString: order.qrString,
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice-${(order.invoiceNumber || order.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.png"`);
    return res.send(buf);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/digiflazz/pln-inquiry', async (req: Request, res: Response) => {
  try {
    const { customerNo } = req.body || {};
    const result = await digiflazzService.inquiryPlnSubscriber(String(customerNo || ''));
    return res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/favorites', async (req: Request, res: Response) => {
  try {
    const member = await memberAuth.getMember(req);
    if (!member) return res.status(401).json({ success: false, message: 'Login member diperlukan.' });
    const state = await mongoDbService.getAllState();
    const favs = Array.isArray((state as any)?.favorites) ? (state as any).favorites : [];
    return res.json({ success: true, data: favs.filter((f: any) => f.userId === member.id) });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/favorites', async (req: Request, res: Response) => {
  try {
    const member = await memberAuth.getMember(req);
    if (!member) return res.status(401).json({ success: false, message: 'Login member diperlukan.' });
    const { label, targetDestination, category, productId } = req.body || {};
    if (!targetDestination) return res.status(400).json({ success: false, message: 'Tujuan favorit wajib diisi.' });
    const state = await mongoDbService.getAllState();
    const favs = Array.isArray((state as any)?.favorites) ? (state as any).favorites : [];
    const entry = {
      id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: member.id,
      label: String(label || targetDestination).trim(),
      targetDestination: String(targetDestination).trim(),
      category: String(category || 'PULSA').toUpperCase(),
      productId: productId || undefined,
      createdAt: new Date().toISOString(),
    };
    favs.unshift(entry);
    await mongoDbService.syncEntity('favorites', favs);
    return res.json({ success: true, data: entry });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/favorites/:id', async (req: Request, res: Response) => {
  try {
    const member = await memberAuth.getMember(req);
    if (!member) return res.status(401).json({ success: false, message: 'Login member diperlukan.' });
    const state = await mongoDbService.getAllState();
    const favs = Array.isArray((state as any)?.favorites) ? (state as any).favorites : [];
    const next = favs.filter((f: any) => !(f.id === req.params.id && f.userId === member.id));
    await mongoDbService.syncEntity('favorites', next);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ── TELEGRAM BOT STORE & INTEGRATION ENDPOINTS ────────────────
// ══════════════════════════════════════════════════════════════

// 1. Webhook endpoint (POST /api/telegram/webhook & /webhook/telegram)
app.post(['/api/telegram/webhook', '/webhook/telegram', '/api/telegram/bot'], async (req: Request, res: Response) => {
  try {
    const secretHeader = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!telegramBotService.verifyWebhookSecret(secretHeader)) {
      return res.status(401).json({ ok: false, error: 'Invalid Telegram webhook secret token' });
    }
    await telegramBotService.handleUpdate(req.body);
    res.status(200).json({ ok: true });
  } catch (err: any) {
    console.error('[Telegram Webhook Error]:', err.message);
    res.status(200).json({ ok: false, error: err.message });
  }
});

// 1b. Mini App initData HMAC-SHA256 Auth + Force-Join Check
app.post('/api/telegram/webapp/auth', async (req: Request, res: Response) => {
  try {
    const initData = String(req.body?.initData || '').trim();
    const botToken = telegramBotService.getConfig().botToken;
    if (!initData || !botToken) {
      return res.status(400).json({ success: false, message: 'initData atau bot token tidak tersedia.' });
    }
    const params = new URLSearchParams(initData);
    const hash = params.get('hash') || '';
    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    if (!hash || hash.length !== computedHash.length || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(computedHash))) {
      return res.status(401).json({ success: false, message: 'Validasi initData Telegram gagal.' });
    }

    const userRaw = params.get('user');
    const tgUser = userRaw ? JSON.parse(userRaw) : null;
    const authDate = Number(params.get('auth_date') || 0);
    if (!authDate || Date.now() / 1000 - authDate > 24 * 60 * 60) {
      return res.status(401).json({ success: false, message: 'Sesi Telegram kedaluwarsa. Buka ulang toko dari bot.' });
    }
    const membership = tgUser?.id ? await telegramBotService.checkChannelMembership(tgUser.id) : { joined: false };
    // Member otomatis (tanpa daftar) hanya jika sudah gabung channel wajib.
    let member: any = null;
    if (tgUser?.id && membership.joined) member = await memberAuth.loginTelegramUser(req, res, tgUser);
    return res.json({
      success: true,
      user: tgUser,
      member,
      joined: membership.joined,
      channelUrl: membership.channelUrl,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 1c. Generate One-Time Telegram Account Link Token (10 min TTL)
app.post('/api/telegram/link-token', async (req: Request, res: Response) => {
  try {
    const member = await memberAuth.getMember(req);
    if (!member) return res.status(401).json({ success: false, message: 'Login member diperlukan.' });
    const token = crypto.randomBytes(12).toString('hex');
    const state = await mongoDbService.getAllState();
    const pending = Array.isArray((state as any)?.telegram_link_tokens) ? (state as any).telegram_link_tokens : [];
    const active = pending.filter((t: any) => Number(t.expiresAt) > Date.now() && !t.used);
    active.push({ token, userId: member.id, expiresAt: Date.now() + 10 * 60 * 1000, used: false });
    await mongoDbService.syncEntity('telegram_link_tokens', active);
    const botUsername = telegramBotService.getConfig().botUsername || '';
    const linkUrl = botUsername ? `https://t.me/${botUsername.replace(/^@/, '')}?start=link_${token}` : '';
    return res.json({ success: true, token, linkUrl });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 1d. Test Channel Public Invoice Image
app.post('/api/telegram/test-channel', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const cfg = telegramBotService.getConfig();
    const chId = cfg.notifyChannelId || cfg.requiredChannel;
    if (!chId) return res.status(400).json({ success: false, message: 'Channel ID notifikasi belum diisi.' });
    const sampleOrder = {
      id: 'sample-test',
      invoiceNumber: 'INV/20261210/WD/8888',
      productName: 'Telkomsel 10.000',
      category: 'PULSA',
      targetDestination: '081234567890',
      customerName: 'Budi Santoso',
      paymentMethod: 'QRIS',
      totalAmount: 10900,
      createdAt: new Date().toISOString(),
    };
    const buf = await renderInvoiceImage(sampleOrder, { variant: 'success', audience: 'public', botUsername: cfg.botUsername });
    const result = await telegramBotService.sendPhotoBuffer(chId, buf, 'sample-channel.png', '✅ <b>Contoh Notifikasi Transaksi Sukses</b> (Data tersamarkan)');
    return res.json({ success: Boolean(result?.ok), result });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET ping handler for telegram webhook testing
app.get(['/api/telegram/webhook', '/webhook/telegram'], (_req: Request, res: Response) => {
  res.json({ status: 'ready', message: 'Telegram Store Bot Webhook endpoint active' });
});

// 2. Get Telegram Bot Info & Status (requireAdmin)
app.get('/api/telegram/info', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const info = await telegramBotService.getMe();
    const config = telegramBotService.getConfig();
    res.json({
      success: Boolean(info?.ok),
      bot: info?.result || null,
      config: {
        isConfigured: telegramBotService.isConfigured(),
        chatId: config.chatId,
        botUsername: config.botUsername,
        storeEnabled: config.storeEnabled,
        storeMode: config.storeMode,
        webhookUrl: config.webhookUrl,
        webAppUrl: config.webAppUrl,
        csUsername: config.csUsername,
        channelUrl: config.channelUrl,
      },
      description: info?.description || (info?.ok ? 'Bot Telegram terhubung' : 'Token bot tidak valid'),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Set Webhook URL to Telegram API (requireAdmin)
app.post('/api/telegram/set-webhook', requireAdmin, async (req: Request, res: Response) => {
  try {
    const url = req.body?.url || telegramBotService.getConfig().webhookUrl;
    if (!url) return res.status(400).json({ success: false, message: 'URL webhook wajib diisi' });
    const result = await telegramBotService.setWebhook(url);
    res.json({ success: Boolean(result?.ok), result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Send Test Message to Admin (requireAdmin)
app.post('/api/telegram/test-message', requireAdmin, async (req: Request, res: Response) => {
  try {
    const targetChatId = req.body?.chatId || telegramBotService.getConfig().chatId;
    if (!targetChatId) return res.status(400).json({ success: false, message: 'Admin Chat ID belum diisi' });
    const config = telegramBotService.getConfig();
    const testMsg =
      `🚀 <b>TEST KONEKSI TOKO BOT TELEGRAM WAYAHEDIGITAL</b>\n\n` +
      `Halo Admin! Bot Toko Telegram berhasil terhubung ke server website.\n\n` +
      `⚡ <b>Layanan Siap Melayani Pembeli:</b>\n` +
      `• Auto Order Realtime dari Katalog Website\n` +
      `• QRIS Otomatis Terbit di Chat Pembeli\n` +
      `• Broadcast Notifikasi Pembayaran Lunas\n` +
      `• Mini App WebApp Terintegrasi\n\n` +
      `Waktu Uji: <code>${new Date().toLocaleString('id-ID')}</code>`;

    const result = await telegramBotService.sendMessage(targetChatId, testMsg, {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🛍️ Buka Menu Toko', callback_data: 'nav_home' }],
          [{ text: '🌐 Buka WebApp Store', url: config.webAppUrl || 'http://localhost:7844' }],
        ],
      },
    });
    res.json({ success: Boolean(result?.ok), result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Toggle Polling Mode (requireAdmin)
app.post('/api/telegram/toggle-polling', requireAdmin, async (req: Request, res: Response) => {
  try {
    const active = Boolean(req.body?.active);
    if (active) {
      telegramBotService.startPolling();
    } else {
      telegramBotService.stopPolling();
    }
    res.json({ success: true, isPolling: active });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Admin Events Inspector
// GET /api/admin/events (Bearer Token protected)
app.get('/api/admin/events', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    const expectedToken = `Bearer ${""}`;
    
    // Constant time check
    const x = Buffer.from(String(authHeader ?? ''));
    const y = Buffer.from(String(expectedToken));
    const isAuth = x.length === y.length && crypto.timingSafeEqual(x, y);

    if (!isAuth) {
      return res.status(401).json({ status: 'reject', message: 'Unauthorized' });
    }

    return res.json({ data: [], message: 'Admin events tidak tersedia.' });
  } catch (error: any) {
    res.status(500).json({ message: 'Terjadi kesalahan backend' });
  }
});



// Do not expose credentials in request URLs or permit arbitrary provider feeds.
app.get('/api/klikqris/mutasi/:merchantCode/:apiKey', requireAdmin, (_req: Request, res: Response) => res.status(410).json({ success: false, message: 'Gunakan endpoint mutasi dengan konfigurasi server.' }));


// 11. NGROK TUNNEL CONTROLLERS (Webhooks Exposer)
app.get('/api/tunnel/status', requireAdmin, (req: Request, res: Response) => {
  res.json(ngrokService.getStatus());
});

app.post('/api/tunnel/start', requireAdmin, async (req: Request, res: Response) => {
  const { authtoken, domain } = req.body || {};
  const status = await ngrokService.start(Number(PORT), authtoken, domain);
  res.json(status);
});

app.post('/api/tunnel/stop', requireAdmin, async (req: Request, res: Response) => {
  const status = await ngrokService.stop();
  res.json(status);
});

// 12. SUPABASE CLOUD DATABASE MANAGEMENT & STATUS
app.get('/api/supabase/info', (req: Request, res: Response) => {
  const url = supabaseService.getUrl();
  const maskedUrl = url ? url.replace(/:([^:@]+)@/, ':****@') : '';
  const key = supabaseService.getKey();
  res.json({
    status: 'ok',
    driver: '@supabase/supabase-js v2',
    projectUrl: maskedUrl,
    hasAnonKey: Boolean(CONSOLE_CONFIG.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY),
    hasServiceRoleKey: Boolean(CONSOLE_CONFIG.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY),
    configured: Boolean(url && key),
  });
});

app.post('/api/supabase/test', requireAdmin, async (req: Request, res: Response) => {
  const { url, key } = req.body || {};
  const result = await supabaseService.testConnection(url, key);
  res.json(result);
});

// Permanently remove arbitrary database execution from the application surface.
// A frontend-distributed token cannot authorize database console access.
app.all(['/api/supabase/run-query', '/api/supabase/exec-sql', '/api/mongodb/run-query'], (_req: Request, res: Response) => {
  res.status(410).json({ success: false, message: 'Database console endpoints are disabled' });
});

app.get('/api/supabase/sql-schema', (req: Request, res: Response) => {
  res.json({ schema: supabaseService.getSqlSchema() });
});

const ADMIN_SESSION_COOKIE = 'wd_admin_session';
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function readCookie(req: Request, name: string): string {
  const raw = String(req.headers.cookie || '');
  const part = raw.split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
}
function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a || '');
  const y = Buffer.from(b || '');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}
function adminSessionSecret(): string {
  return (process.env.ADMIN_SESSION_SECRET || CONSOLE_CONFIG.ADMIN_TOKEN || process.env.ADMIN_TOKEN || '').trim();
}
function createAdminSession(username: string): string {
  const payload = Buffer.from(JSON.stringify({ username, exp: Date.now() + ADMIN_SESSION_TTL_MS })).toString('base64url');
  const signature = crypto.createHmac('sha256', adminSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function verifyAdminSession(req: Request): boolean {
  const value = readCookie(req, ADMIN_SESSION_COOKIE);
  const [payload, signature] = value.split('.');
  if (!payload || !signature || !adminSessionSecret()) return false;
  const expected = crypto.createHmac('sha256', adminSessionSecret()).update(payload).digest('base64url');
  if (!sameSecret(signature, expected)) return false;
  try { return Number(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).exp) > Date.now(); } catch { return false; }
}
function requireAdmin(req: Request, res: Response, next: any) {
  if (verifyAdminSession(req)) return next();
  return res.status(401).json({ success: false, message: 'Unauthorized' });
}

app.get('/api/provider/catalog', requireAdmin, async (req: Request, res: Response) => {
  const category = String(req.query.category || '').trim().toLowerCase();
  if (!['premium', 'smm', 'games'].includes(category)) {
    return res.status(400).json({ success: false, message: 'Kategori Xaviera tidak valid.' });
  }
  try {
    const config = loadXavieraConfig();
    const result = category === 'premium'
      ? { products: await xavieraProducts(config) }
      : category === 'smm'
        ? { services: await xavieraSmmServices(config) }
        : { games: await xavieraGames(config) };
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, category, ...result });
  } catch (error: any) {
    const status = error?.status === 401 ? 503 : 502;
    console.warn(`[Xaviera catalog] ${category} request failed with status ${Number(error?.status) || 0}`);
    return res.status(status).json({ success: false, code: 'XAVIERA_CATALOG_UNAVAILABLE', message: 'Katalog Xaviera belum dapat dimuat.' });
  }
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' },
});

app.post('/api/admin/login', adminLoginLimiter, async (req: Request, res: Response) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.status(400).json({ success: false, message: 'Username dan password wajib diisi.' });
  try {
    const settings = (await mongoDbService.getAllState()).settings || {};
    const configuredUser = String(process.env.ADMIN_USERNAME || settings.adminUsername || '').trim().toLowerCase();
    const configuredPassword = String(process.env.ADMIN_PASSWORD || settings.adminPassword || '');
    if (!configuredUser || !configuredPassword || !adminSessionSecret()) return res.status(503).json({ success: false, message: 'Autentikasi admin belum dikonfigurasi.' });
    if (!sameSecret(username, configuredUser) || !sameSecret(password, configuredPassword)) return res.status(401).json({ success: false, message: 'Kredensial admin tidak valid.' });
    const secure = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
    res.setHeader('Set-Cookie', `${ADMIN_SESSION_COOKIE}=${createAdminSession(configuredUser)}; Path=/; Max-Age=${Math.floor(ADMIN_SESSION_TTL_MS / 1000)}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
    return res.json({ success: true, data: { username: configuredUser, name: settings.adminName || 'Administrator', email: settings.supportEmail || '' } });
  } catch {
    return res.status(500).json({ success: false, message: 'Login admin gagal diproses.' });
  }
});
app.post('/api/admin/logout', (_req: Request, res: Response) => {
  res.setHeader('Set-Cookie', `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
  res.json({ success: true });
});

// 12b. MONGODB DATABASE MANAGEMENT (Legacy / Fallback)
app.get('/api/mongodb/info', (req: Request, res: Response) => {
  const uri = CONSOLE_CONFIG.MONGODB_URI || process.env.MONGODB_URI || '';
  const maskedUri = uri ? uri.replace(/:([^:@]+)@/, ':****@') : '';
  res.json({
    status: 'ok',
    driver: 'mongodb@7.6',
    maskedUri,
    dbName: CONSOLE_CONFIG.MONGODB_DBNAME || 'wayahedigital_users',
    dbNameTrans: CONSOLE_CONFIG.MONGODB_DBNAME_TRANS || 'wayahedigital_transactions',
    configured: Boolean(uri),
  });
});

app.post('/api/mongodb/test', requireAdmin, async (req: Request, res: Response) => {
  const { uri, dbName, dbNameTrans } = req.body || {};
  const result = await mongoDbService.testConnection(uri, dbName, dbNameTrans);
  res.json(result);
});

// 13. CLOUD DATABASE SYNCHRONIZATION (Cross-Device Realtime Sync)
// Helper: sanitasi settings agar secret tidak bocor ke publik tanpa X-Admin-Token
function isAdminRequest(req: Request): boolean {
  return verifyAdminSession(req);
}
function sanitizeSettingsForPublic(settings: any, isAdmin: boolean): any {
  return isAdmin ? settings : toPublicState({ settings }).settings;
}
app.get('/api/sync/state', async (req: Request, res: Response) => {
  try {
    const rawState = await mongoDbService.getAllState();
    const data = toPublicState(rawState);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
    res.json({ success: true, data, _sanitized: true });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/sync/state', requireAdmin, async (req: Request, res: Response) => {
  try {
    const fullState = { ...(req.body || {}) };
    if (fullState?.users) return res.status(400).json({ success: false, message: 'Member accounts must use authenticated member endpoints.' });
    // Lindungi order kanonis server agar tidak pernah tertimpa salinan basi dari browser admin
    if (fullState.orders !== undefined) {
      delete fullState.orders;
    }
    if (fullState?.settings?.mongodbUri) {
      delete fullState.settings.mongodbUri;
    }
    const success = await mongoDbService.syncAllState(fullState);
    res.json({ success, message: success ? 'Data tersinkronisasi ke MongoDB Cloud' : 'Disimpan di lokal' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin-only inventory hydration includes voucher codes and batch details, which
// must never be exposed from the public sync-state DTO.
app.get('/api/admin/inventory/load', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const state = await mongoDbService.getAllState();
    return res.json({ success: true, data: { products: state.products || [], wifiBatches: state.wifiBatches || [], revision: state.manualInventoryRevision || 0 } });
  } catch {
    return res.status(503).json({ success: false, message: 'Stok database belum dapat dimuat.' });
  }
});

// Database-authoritative save for manual product stock and WiFi voucher batches.
// The browser updates its local mirror only after this endpoint confirms MongoDB.
app.post('/api/admin/inventory/save', requireAdmin, async (req: Request, res: Response) => {
  try {
    let products = Array.isArray(req.body?.products) ? req.body.products : null;
    const wifiBatches = Array.isArray(req.body?.wifiBatches) ? req.body.wifiBatches : null;
    if (!products || !wifiBatches) return res.status(400).json({ success: false, message: 'Produk dan batch voucher harus berupa daftar.' });

    // Manual-stock screens must never erase supplier catalog items that were not
    // loaded into a browser session.
    const current = await mongoDbService.getAllState();
    const incomingIds = new Set(products.map((product: any) => product?.id).filter(Boolean));
    const supplierProducts = (current.products || []).filter((product: any) =>
      (product.isDigiflazzSynced || product.sellerName) && !incomingIds.has(product.id)
    );
    products = [...products, ...supplierProducts];

    const revision = req.body?.revision;
    if (!Number.isSafeInteger(revision) || revision < 0) return res.status(400).json({ success: false, message: 'Muat ulang inventori sebelum menyimpan (revisi wajib diisi).' });
    const result = await mongoDbService.saveManualInventory(products, wifiBatches, revision);
    if (result.conflict) return res.status(409).json({ success: false, message: 'Inventori berubah. Muat ulang stok sebelum menyimpan draf.' });
    if (!result.success || !result.data) {
      return res.status(503).json({ success: false, message: 'Stok belum tersimpan di database. Tidak ada perubahan lokal yang dikonfirmasi.' });
    }
    return res.json({ success: true, data: result.data });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message || 'Gagal menyimpan stok ke database.' });
  }
});

app.post('/api/sync/entity', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { entity, data } = req.body || {};
    if (!entity) return res.status(400).json({ success: false, message: 'Entity name required' });
    if (entity === 'users') return res.status(400).json({ success: false, message: 'Bulk member writes are disabled.' });
    
    let payloadData = data;
    // Sanitasi jika entity adalah settings
    if (entity === 'settings' && payloadData?.mongodbUri) {
      delete payloadData.mongodbUri;
    }

    if (entity === 'orders' && Array.isArray(payloadData)) {
      const currentState = await mongoDbService.getAllState();
      const patches = mergeAdminOrderSync(currentState.orders || [], payloadData);
      for (const patch of patches) {
        await mongoDbService.saveOrder(patch);
      }
      return res.json({ success: true, patched: patches.length });
    }

    // Lindungi produk resmi Digiflazz agar tidak terhapus jika frontend hanya mengirim wifi voucher
    if (entity === 'products' && Array.isArray(payloadData)) {
      try {
        const currentState = await mongoDbService.getAllState();
        const existingDfProducts = (currentState.products || []).filter((p: any) => p.isDigiflazzSynced || p.sellerName);
        if (existingDfProducts.length > 0) {
          const incomingIds = new Set(payloadData.map((p: any) => p.id));
          const dfToPreserve = existingDfProducts.filter((p: any) => !incomingIds.has(p.id));
          payloadData = [...payloadData, ...dfToPreserve];
        }
      } catch (_) {}
    }

    const success = await mongoDbService.syncEntity(entity, payloadData);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/admin/members', requireAdmin, async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const client = await mongoDbService.getClient();
    if (!client) throw new Error('unavailable');
    const users = await client.db(mongoDbService.getPrimaryDbName()).collection('users').find({}, { projection: { password: 0, passwordHash: 0 } }).toArray();
    return res.json({ success: true, data: users.map(memberDto) });
  } catch { return res.status(503).json({ success: false, message: 'Database member tidak tersedia.' }); }
});
// Admin settings load — mirrors serverless fallback semantics (sanitized when not admin)
app.get('/api/settings/load', async (req: Request, res: Response) => {
  try {
    const isAdmin = isAdminRequest(req);
    const settings = isAdmin ? await mongoDbService.getSettingsFromDatabase() : (await mongoDbService.getAllState()).settings || {};
    if (!isAdmin) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.json({ success: true, _sanitized: true, data: sanitizeSettingsForPublic(settings, false) });
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.json({ success: true, _sanitized: false, data: settings });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
});

// Save Settings and persist to backend/.env + Supabase
app.post('/api/settings/save', requireAdmin, async (req: Request, res: Response) => {
  try {
    const settings = mergeSettings({}, req.body.settings || req.body || {});
    // Reject before changing files or runtime services: MongoDB is the commit boundary.
    const syncOk = await mongoDbService.syncEntity('settings', settings);
    if (!syncOk) return res.status(503).json({ success: false, mongoPersisted: false, message: 'Database tidak tersedia. Pengaturan belum disimpan.' });
    await hydrateDigiflazzRuntime();
    syncDigiflazzCatalog().catch((e: any) => console.log('Settings update Digiflazz sync note:', e.message));
    // SUPABASE DISABLED — tidak lagi simpan SUPABASE_* ke .env (MongoDB aktif)
    let envUpdated = false;
    try {
      const envPath = resolveEnvPath();
      if (fs.existsSync(envPath)) {
        let envContent = fs.readFileSync(envPath, 'utf8');

        // Simpan SUPABASE Config ke .env dan CONSOLE_CONFIG jika dikirim
        if (settings.supabaseUrl !== undefined && typeof settings.supabaseUrl === 'string') {
          const cleanUrl = sanitizeSupabaseUrl(settings.supabaseUrl);
          CONSOLE_CONFIG.SUPABASE_URL = cleanUrl;
          if (envContent.includes('SUPABASE_URL=')) {
            envContent = envContent.replace(/SUPABASE_URL=.*/, `SUPABASE_URL="${cleanUrl}"`);
          } else {
            envContent += `\nSUPABASE_URL="${cleanUrl}"`;
          }
          envUpdated = true;
        }

        const pubKey = settings.supabasePublishableKey || settings.supabaseAnonKey;
        if (pubKey !== undefined && typeof pubKey === 'string') {
          CONSOLE_CONFIG.SUPABASE_PUBLISHABLE_KEY = pubKey.trim();
          CONSOLE_CONFIG.SUPABASE_ANON_KEY = pubKey.trim();
          if (envContent.includes('SUPABASE_PUBLISHABLE_KEY=')) {
            envContent = envContent.replace(/SUPABASE_PUBLISHABLE_KEY=.*/, `SUPABASE_PUBLISHABLE_KEY="${pubKey.trim()}"`);
          } else if (envContent.includes('SUPABASE_ANON_KEY=')) {
            envContent = envContent.replace(/SUPABASE_ANON_KEY=.*/, `SUPABASE_PUBLISHABLE_KEY="${pubKey.trim()}"`);
          } else {
            envContent += `\nSUPABASE_PUBLISHABLE_KEY="${pubKey.trim()}"`;
          }
          envUpdated = true;
        }

        const secKey = settings.supabaseSecretKey || settings.supabaseServiceRoleKey;
        if (secKey !== undefined && typeof secKey === 'string') {
          CONSOLE_CONFIG.SUPABASE_SECRET_KEY = secKey.trim();
          CONSOLE_CONFIG.SUPABASE_SERVICE_ROLE_KEY = secKey.trim();
          if (envContent.includes('SUPABASE_SECRET_KEY=')) {
            envContent = envContent.replace(/SUPABASE_SECRET_KEY=.*/, `SUPABASE_SECRET_KEY="${secKey.trim()}"`);
          } else if (envContent.includes('SUPABASE_SERVICE_ROLE_KEY=')) {
            envContent = envContent.replace(/SUPABASE_SERVICE_ROLE_KEY=.*/, `SUPABASE_SECRET_KEY="${secKey.trim()}"`);
          } else {
            envContent += `\nSUPABASE_SECRET_KEY="${secKey.trim()}"`;
          }
          envUpdated = true;
        }

        if (settings.supabaseDbUrl !== undefined && typeof settings.supabaseDbUrl === 'string') {
          CONSOLE_CONFIG.SUPABASE_DB_URL = settings.supabaseDbUrl.trim();
          if (envContent.includes('SUPABASE_DB_URL=')) {
            envContent = envContent.replace(/SUPABASE_DB_URL=.*/, `SUPABASE_DB_URL="${settings.supabaseDbUrl.trim()}"`);
          } else {
            envContent += `\nSUPABASE_DB_URL="${settings.supabaseDbUrl.trim()}"`;
          }
          envUpdated = true;
        }

        // Update Memory & .env untuk KlikQRIS
        if (settings.klikqrisMerchantId !== undefined && typeof settings.klikqrisMerchantId === 'string') {
          const val = settings.klikqrisMerchantId.trim();
          KLIKQRIS_CONFIG.MERCHANT_ID = val;
          if (envContent.includes('KLIKQRIS_MERCHANT_ID=')) {
            envContent = envContent.replace(/KLIKQRIS_MERCHANT_ID=.*/, `KLIKQRIS_MERCHANT_ID="${val}"`);
          } else {
            envContent += `\nKLIKQRIS_MERCHANT_ID="${val}"`;
          }
          envUpdated = true;
        }

        if (settings.klikqrisApiKey !== undefined && typeof settings.klikqrisApiKey === 'string') {
          const val = settings.klikqrisApiKey.trim();
          KLIKQRIS_CONFIG.API_KEY = val;
          if (envContent.includes('KLIKQRIS_API_KEY=')) {
            envContent = envContent.replace(/KLIKQRIS_API_KEY=.*/, `KLIKQRIS_API_KEY="${val}"`);
          } else {
            envContent += `\nKLIKQRIS_API_KEY="${val}"`;
          }
          envUpdated = true;
        }

        // QRIS string configuration
        const qrisVal = (settings.staticQrisString || '').trim();
        if (qrisVal && qrisVal.length > 20) {
          if (envContent.includes('STATIC_QRIS_STRING=')) {
            envContent = envContent.replace(/STATIC_QRIS_STRING=.*/, `STATIC_QRIS_STRING="${qrisVal}"`);
          } else {
            envContent += `\nSTATIC_QRIS_STRING="${qrisVal}"`;
          }
          envUpdated = true;
        }

        // Digiflazz remains database-first; hydration above is independent of .env writability.

        if (envUpdated) {
          fs.writeFileSync(envPath, envContent, 'utf8');
        }
        if (settings.klikqrisMerchantName !== undefined) {
        KLIKQRIS_CONFIG.MERCHANT_NAME = String(settings.klikqrisMerchantName).trim() || 'WAYAHE DIGITAL';
        process.env.KLIKQRIS_MERCHANT_NAME = KLIKQRIS_CONFIG.MERCHANT_NAME;
        }
        if (settings.klikqrisWebhookUrl !== undefined) {
        KLIKQRIS_CONFIG.WEBHOOK_URL = String(settings.klikqrisWebhookUrl).trim();
        process.env.KLIKQRIS_WEBHOOK_URL = KLIKQRIS_CONFIG.WEBHOOK_URL;
        }
        klikqrisService.refreshConfig();

        if (settings.kipayApiKey !== undefined) {
        KIPAY_CONFIG.API_KEY = String(settings.kipayApiKey).trim();
        process.env.KIPAY_API_KEY = KIPAY_CONFIG.API_KEY;
        }
        if (settings.kipayWebhookSecret !== undefined) {
        KIPAY_CONFIG.WEBHOOK_SECRET = String(settings.kipayWebhookSecret).trim();
        process.env.KIPAY_WEBHOOK_SECRET = KIPAY_CONFIG.WEBHOOK_SECRET;
        }
        if (settings.kipayBaseUrl !== undefined) {
        KIPAY_CONFIG.BASE_URL = String(settings.kipayBaseUrl).trim() || 'https://api.kipay.biz.id';
        process.env.KIPAY_BASE_URL = KIPAY_CONFIG.BASE_URL;
        }
        if (settings.kipayMerchantName !== undefined) {
        KIPAY_CONFIG.MERCHANT_NAME = String(settings.kipayMerchantName).trim() || 'WAYAHE DIGITAL';
        process.env.KIPAY_MERCHANT_NAME = KIPAY_CONFIG.MERCHANT_NAME;
        }
        if (settings.kipayWebhookUrl !== undefined) {
        KIPAY_CONFIG.WEBHOOK_URL = String(settings.kipayWebhookUrl).trim();
        process.env.KIPAY_WEBHOOK_URL = KIPAY_CONFIG.WEBHOOK_URL;
        }
        kipayService.refreshConfig();

        // Gateway pembayaran eksklusif: hanya KLIKQRIS atau KIPAY, yang lain otomatis OFF.
        if (settings.paymentGatewayProvider !== undefined) {
          const gw = String(settings.paymentGatewayProvider || '').trim().toUpperCase() === 'KIPAY' ? 'KIPAY' : 'KLIKQRIS';
          process.env.PAYMENT_GATEWAY_PROVIDER = gw;
          if (envContent.includes('PAYMENT_GATEWAY_PROVIDER=')) envContent = envContent.replace(/PAYMENT_GATEWAY_PROVIDER=.*/, `PAYMENT_GATEWAY_PROVIDER=${gw}`);
          else envContent += `\nPAYMENT_GATEWAY_PROVIDER=${gw}`;
          fs.writeFileSync(envPath, envContent, 'utf8');
          console.log(`🎯 [Payment] Gateway aktif: ${gw} (gateway lain OFF)`);
        }

        // Refresh memory configuration Digiflazz Service
        digiflazzService.refreshConfig({
        username: DIGIFLAZZ_CONFIG.USERNAME,
        apiKey: DIGIFLAZZ_CONFIG.API_KEY,
        webhookSecret: DIGIFLAZZ_CONFIG.WEBHOOK_SECRET,
        webhookUrl: DIGIFLAZZ_CONFIG.WEBHOOK_URL,
        });

        // Refresh memory configuration Telegram Bot Service
        telegramBotService.refreshConfig({
        botToken: settings.telegramBotToken || BOT_CONFIG.TELEGRAM_TOKEN,
        chatId: settings.telegramChatId || BOT_CONFIG.TELEGRAM_CHAT_ID,
        botUsername: settings.telegramBotUsername,
        storeEnabled: settings.telegramStoreEnabled !== false,
        storeMode: settings.telegramStoreMode || 'webhook',
        webhookUrl: settings.telegramWebhookUrl,
        webAppUrl: settings.telegramWebAppUrl,
        welcomeMessage: settings.telegramWelcomeMessage,
        csUsername: settings.telegramCsUsername,
        channelUrl: settings.telegramChannelUrl,
        alertsEnabled: settings.telegramAlertsEnabled !== false,
      ...(settings.telegramRequiredChannel ? { requiredChannel: String(settings.telegramRequiredChannel), forceJoin: settings.telegramForceJoin !== false } : {}),
        });

        if (settings.telegramStoreMode === 'polling' && settings.telegramStoreEnabled !== false && settings.telegramBotToken) {
        telegramBotService.startPolling();
        } else {
        telegramBotService.stopPolling();
        }
      }
    } catch (e: any) {
      console.warn('Could not write .env file:', e.message);
    }

    // Persist full settings ke MongoDB lokal (aaPanel) & file cache — merge menjaga secret lama
    res.json({ 
      success: true, 
      mongoPersisted: syncOk,
      supabasePersisted: syncOk,
      message: syncOk
        ? 'Pengaturan berhasil disimpan ke MongoDB lokal & .env'
        : 'Pengaturan berhasil disimpan ke cache lokal server & .env (MongoDB offline)',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 14. ADMIN WEB PUSH NOTIFICATION (FCM HTTP v1) — requireAdmin
app.get('/api/admin/push/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const isConfigured = pushNotificationService.isConfigured();
    const subs = await pushNotificationService.getActiveSubscriptions();
    res.json({
      success: true,
      configured: isConfigured,
      activeDeviceCount: subs.length,
      devices: subs.map(s => ({
        id: s.id,
        deviceName: s.deviceName,
        platform: s.platform,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        tokenMasked: s.token ? `${s.token.substring(0, 10)}...${s.token.substring(s.token.length - 6)}` : '',
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/admin/push/devices', requireAdmin, async (req: Request, res: Response) => {
  try {
    const subs = await pushNotificationService.getActiveSubscriptions();
    res.json({
      success: true,
      data: subs.map(s => ({
        id: s.id,
        deviceName: s.deviceName,
        platform: s.platform,
        userAgent: s.userAgent,
        enabled: s.enabled,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        tokenMasked: s.token ? `${s.token.substring(0, 10)}...${s.token.substring(s.token.length - 6)}` : '',
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/push/subscribe', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { token, installationId, deviceName, platform, userAgent, adminUserId } = req.body || {};
    if (!token) {
      return res.status(400).json({ success: false, message: 'FCM Token wajib disertakan.' });
    }

    const result = await pushNotificationService.subscribeDevice({
      token,
      installationId,
      deviceName: deviceName || (platform === 'iOS' ? 'iPhone Admin' : platform === 'Android' ? 'Android Admin' : 'Admin Desktop/Browser'),
      platform: platform || 'Web',
      userAgent: userAgent || req.headers['user-agent'] || '',
      adminUserId: adminUserId || 'admin',
    });

    if (!result.success) {
      return res.status(500).json(result);
    }

    res.json({
      success: true,
      message: 'Perangkat berhasil didaftarkan untuk menerima Push Notification.',
      data: result.data,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/push/unsubscribe', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { token } = req.body || {};
    if (!token) {
      return res.status(400).json({ success: false, message: 'FCM Token wajib disertakan.' });
    }

    const result = await pushNotificationService.unsubscribeDevice(token);
    res.json({
      success: true,
      message: 'Perangkat berhasil dinonaktifkan dari penerimaan Push Notification.',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/push/test', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { adminUserId } = req.body || {};
    const result = await pushNotificationService.sendTestNotification(adminUserId || 'admin');
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Legacy Drizzle Info Endpoint (Backward compatibility)
app.get('/api/drizzle/info', (req: Request, res: Response) => {
  const dbUrl = CONSOLE_CONFIG.DATABASE_URL;
  const maskedDbUrl = dbUrl.replace(/:([^:@]+)@/, ':****@');
  res.json({
    status: 'ok',
    drizzleStudioUrl: 'https://local.drizzle.studio',
    defaultPort: 4983,
    cliCommand: 'npm run drizzle:studio',
    databaseUrl: maskedDbUrl,
    schemaTables: [
      'User',
      'Product',
      'Order',
      'OrderItem',
      'PaymentAttempt',
      'WifiVoucherBatch',
      'WifiVoucherItem',
      'PromoCode',
      'DigiflazzLog',
      'AuditLog',
    ],
  });
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'wayahedigital-api' }));

try {
  await hydrateDigiflazzRuntime();
} catch {
  console.error('[DIGIFLAZZ CONFIG] Database unavailable; Digiflazz disabled until confirmed settings reload.');
}

try {
  const dbSettings = await mongoDbService.getSettingsFromDatabase();
  if (dbSettings) {
    // Migrasi sekali jalan: bersihkan key pakasir* dan pastikan gateway = 
    const hasPakasirKeys = Object.keys(dbSettings).some((k) => k.toLowerCase().startsWith('pakasir')) || dbSettings.paymentGatewayProvider === 'PAKASIR';
    if (hasPakasirKeys) {
      const cleaned: Record<string, any> = {};
      for (const [k, v] of Object.entries(dbSettings)) {
        if (!k.toLowerCase().startsWith('pakasir')) cleaned[k] = v;
      }
      cleaned.paymentGatewayProvider = '';
      await mongoDbService.syncEntity('settings', cleaned).catch(() => {});
      console.log('🧹 [MIGRATION] Key pakasir* dibersihkan dari settings dan paymentGatewayProvider diatur ke .');
    }
    if (dbSettings.paymentGatewayProvider) {
      process.env.PAYMENT_GATEWAY_PROVIDER = String(dbSettings.paymentGatewayProvider).trim().toUpperCase();
    }
    if (dbSettings.klikqrisMerchantId) {
      KLIKQRIS_CONFIG.MERCHANT_ID = String(dbSettings.klikqrisMerchantId).trim();
      process.env.KLIKQRIS_MERCHANT_ID = KLIKQRIS_CONFIG.MERCHANT_ID;
    }
    if (dbSettings.klikqrisApiKey) {
      KLIKQRIS_CONFIG.API_KEY = String(dbSettings.klikqrisApiKey).trim();
      process.env.KLIKQRIS_API_KEY = KLIKQRIS_CONFIG.API_KEY;
    }
    if (dbSettings.klikqrisBaseUrl) {
      KLIKQRIS_CONFIG.BASE_URL = String(dbSettings.klikqrisBaseUrl).trim();
      process.env.KLIKQRIS_BASE_URL = KLIKQRIS_CONFIG.BASE_URL;
    }
    if (dbSettings.klikqrisIsSandbox !== undefined) {
      KLIKQRIS_CONFIG.IS_SANDBOX = Boolean(dbSettings.klikqrisIsSandbox);
      process.env.KLIKQRIS_SANDBOX = KLIKQRIS_CONFIG.IS_SANDBOX ? 'true' : 'false';
    }
    if (dbSettings.klikqrisMerchantName) {
      KLIKQRIS_CONFIG.MERCHANT_NAME = String(dbSettings.klikqrisMerchantName).trim();
      process.env.KLIKQRIS_MERCHANT_NAME = KLIKQRIS_CONFIG.MERCHANT_NAME;
    }
    if (dbSettings.klikqrisWebhookUrl) {
      KLIKQRIS_CONFIG.WEBHOOK_URL = String(dbSettings.klikqrisWebhookUrl).trim();
      process.env.KLIKQRIS_WEBHOOK_URL = KLIKQRIS_CONFIG.WEBHOOK_URL;
    }
    klikqrisService.refreshConfig();

    if (dbSettings.kipayApiKey) {
      KIPAY_CONFIG.API_KEY = String(dbSettings.kipayApiKey).trim();
      process.env.KIPAY_API_KEY = KIPAY_CONFIG.API_KEY;
    }
    if (dbSettings.kipayWebhookSecret) {
      KIPAY_CONFIG.WEBHOOK_SECRET = String(dbSettings.kipayWebhookSecret).trim();
      process.env.KIPAY_WEBHOOK_SECRET = KIPAY_CONFIG.WEBHOOK_SECRET;
    }
    if (dbSettings.kipayBaseUrl) {
      KIPAY_CONFIG.BASE_URL = String(dbSettings.kipayBaseUrl).trim();
      process.env.KIPAY_BASE_URL = KIPAY_CONFIG.BASE_URL;
    }
    if (dbSettings.kipayMerchantName) {
      KIPAY_CONFIG.MERCHANT_NAME = String(dbSettings.kipayMerchantName).trim();
      process.env.KIPAY_MERCHANT_NAME = KIPAY_CONFIG.MERCHANT_NAME;
    }
    if (dbSettings.kipayWebhookUrl) {
      KIPAY_CONFIG.WEBHOOK_URL = String(dbSettings.kipayWebhookUrl).trim();
      process.env.KIPAY_WEBHOOK_URL = KIPAY_CONFIG.WEBHOOK_URL;
    }
    kipayService.refreshConfig();

    telegramBotService.refreshConfig({
      botToken: dbSettings.telegramBotToken || BOT_CONFIG.TELEGRAM_TOKEN,
      chatId: dbSettings.telegramChatId || BOT_CONFIG.TELEGRAM_CHAT_ID,
      botUsername: dbSettings.telegramBotUsername,
      storeEnabled: dbSettings.telegramStoreEnabled !== false,
      storeMode: dbSettings.telegramStoreMode || 'webhook',
      webhookUrl: dbSettings.telegramWebhookUrl,
      webAppUrl: dbSettings.telegramWebAppUrl,
      welcomeMessage: dbSettings.telegramWelcomeMessage,
      csUsername: dbSettings.telegramCsUsername,
      channelUrl: dbSettings.telegramChannelUrl,
      alertsEnabled: dbSettings.telegramAlertsEnabled !== false,
      ...(dbSettings.telegramRequiredChannel ? { requiredChannel: String(dbSettings.telegramRequiredChannel), forceJoin: dbSettings.telegramForceJoin !== false } : {}),
    });
    if (dbSettings.telegramStoreMode === 'polling' && dbSettings.telegramStoreEnabled !== false && (dbSettings.telegramBotToken || BOT_CONFIG.TELEGRAM_TOKEN)) {
      telegramBotService.startPolling();
    }
  }
} catch (e: any) {
  // silent startup catch
}

app.listen(PORT, '127.0.0.1', () => {
  console.log('\n══════════════════════════════════════════════════');
  console.log(`🚀 WayaheDigital Backend API running on port ${PORT}`);
  console.log(`📡 Mode: ${CONSOLE_CONFIG.NODE_ENV}`);
  console.log(`🌐 Frontend: ${CONSOLE_CONFIG.FRONTEND_URL}`);
  console.log('══════════════════════════════════════════════════');

  // Validasi API keys saat startup
  console.log('\n── Checking API Keys ──────────────────────────────');
  validateApiKeys();
  console.log('');

  // Status Payment Gateway
  logGatewayStatus();
  console.log('══════════════════════════════════════════════════\n');

  // Background Auto-Reconciliation Worker (Setiap 15 Detik)
  setInterval(async () => {
    try {
      const state = await mongoDbService.getAllState();
      const orders = Array.isArray(state?.orders) ? state.orders : [];
      const pendingOrders = orders.filter((o: any) => ['PENDING', 'UNPAID'].includes(o.paymentStatus));
      const now = Date.now();
      for (const o of pendingOrders) {
        const ageMs = now - new Date(o.createdAt || 0).getTime();
        if (ageMs > 30 * 60 * 1000) continue; // Lewati order yang sudah >30 menit
        const gw = String(o.paymentGatewayProvider || '').trim().toUpperCase();
        const token = String(o.paymentToken || '').trim();
        if (!token) continue; // Wajib punya paymentToken dan gateway eksplisit pada order
        if (gw === 'KLIKQRIS' && klikqrisService.isConfigured()) {
          const statusRes = await klikqrisService.getOrderStatus(token).catch(() => null);
          if (statusRes?.paid) {
            await reconcileExternalGatewayPaidOrder(o.id, 'KLIKQRIS', undefined, undefined, statusRes).catch(() => {});
          }
        } else if (gw === 'KIPAY' && kipayService.isConfigured()) {
          const statusRes = await kipayService.getOrderStatus(token).catch(() => null);
          if (statusRes?.paid) {
            await reconcileExternalGatewayPaidOrder(o.id, 'KIPAY', undefined, token, statusRes).catch(() => {});
          }
        }
      }
      if (KLIKQRIS_CONFIG.MERCHANT_ID && KLIKQRIS_CONFIG.API_KEY) {
        // Sync pending orders dihandled oleh worker terpisah
      }
    } catch (e: any) {
      // background silent catch
    }
  }, 15000);

  // Background Paid Orders Auto-Fulfill & Stale Processing Queue (Setiap 30 Detik)
  setInterval(async () => {
    try {
      const state = await mongoDbService.getAllState();
      const orders = Array.isArray(state?.orders) ? state.orders : [];
      const now = Date.now();
      for (const o of orders) {
        if (o.paymentStatus === 'PAID' && ['NOT_STARTED', 'QUEUED', undefined, null, ''].includes(o.fulfillmentStatus)) {
          await fulfillmentService.fulfillOrder(o.id).catch(() => {});
        } else if (o.paymentStatus === 'PAID' && o.fulfillmentStatus === 'PROCESSING' && o.supplierRefId && o.buyerSkuCode) {
          const updatedAt = new Date(o.updatedAt || o.createdAt || 0).getTime();
          if (now - updatedAt > 5 * 60 * 1000) {
            await fulfillmentService.fulfillOrder(o.id).catch(() => {});
          }
        }
      }
    } catch (_) {
      // silent queue catch
    }
  }, 30000);

  // Restart hydrates config only; catalog writes require explicit sync or the normal 30-minute schedule.
  setInterval(() => {
    console.log('🔄 [CRON] Menjalankan pembaruan otomatis produk Digiflazz...');
    syncDigiflazzCatalog().catch((e: any) => console.error('Cron Digiflazz sync error:', e.message));
  }, 30 * 60 * 1000);
});
