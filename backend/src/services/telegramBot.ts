import axios from 'axios';
import { mongoDbService } from './mongodbService.js';
import { supabaseService } from './supabaseService.js';
import { digiflazzService, DigiflazzPriceListItem } from './digiflazz.js';
import { createPaymentSession, detectActiveGateway } from './paymentRouter.js';
import { BOT_CONFIG } from '../config/apikeys.js';
import { resolveManualCheckout } from './manualCheckout.js';
import { orderEvents } from './orderEvents.js';
import { renderInvoiceImage } from './invoiceImage.js';
import {
  groupCellular,
  filterCellularItems,
  detectCellularOperator,
  PROVIDER_LABELS,
  RANGE_OPTIONS,
  CellularKind,
  ProviderKey,
} from './cellularCatalog.js';
import crypto from 'node:crypto';

export interface TelegramBotConfig {
  botToken: string;
  chatId: string;
  botUsername: string;
  storeEnabled: boolean;
  storeMode: 'webhook' | 'polling';
  webhookUrl: string;
  webhookSecret?: string;
  webAppUrl: string;
  welcomeMessage: string;
  csUsername: string;
  channelUrl: string;
  alertsEnabled: boolean;
  requiredChannel?: string;
  forceJoin?: boolean;
  notifyChannelId?: string;
  notifyChannelPaid?: boolean;
  notifyChannelSuccess?: boolean;
  notifyAdminOrderCreated?: boolean;
}

interface UserShoppingSession {
  step: 'IDLE' | 'AWAITING_TARGET' | 'AWAITING_CONFIRMATION' | 'AWAITING_STATUS_INVOICE';
  category?: string;
  provider?: string;
  productId?: string;
  variantId?: string;
  productName?: string;
  price?: number;
  pendingTarget?: string;
  pendingConfirmToken?: string;
  lastInvoice?: string;
  pendingStartParam?: string;
  updatedAt: number;
}

export const TELEGRAM_SESSION_TTL_MS = 10 * 60 * 1000;

export function isAllowedTelegramOrderMessage(message: any): boolean {
  if (!message || typeof message !== 'object') return false;
  if (message.chat?.type !== 'private') return false;
  if (message.from?.is_bot) return false;
  if (message.forward_date || message.forward_from || message.forward_origin) return false;
  return true;
}

export function isTelegramSessionActive(
  session: { updatedAt?: number } | undefined,
  nowMs = Date.now()
): boolean {
  if (!session || typeof session !== 'object') return false;
  const updatedAt = Number(session.updatedAt || 0);
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  return nowMs - updatedAt <= TELEGRAM_SESSION_TTL_MS;
}

const formatRupiah = (amount: number): string => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
};

export class TelegramBotService {
  private config: TelegramBotConfig;
  private sessions = new Map<string, UserShoppingSession>();
  private joinCache = new Map<string, { joined: boolean; expiresAt: number }>();
  private isPolling = false;
  private pollingTimeout: NodeJS.Timeout | null = null;
  private lastUpdateId = 0;
  private listenersRegistered = false;

  constructor() {
    this.config = {
      botToken: BOT_CONFIG.TELEGRAM_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '',
      chatId: BOT_CONFIG.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || '',
      botUsername: process.env.TELEGRAM_BOT_USERNAME || '',
      storeEnabled: true,
      storeMode: 'webhook',
      webhookUrl: process.env.TELEGRAM_WEBHOOK_URL || '',
      webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
      webAppUrl: process.env.TELEGRAM_WEBAPP_URL || process.env.APP_URL || 'http://localhost:7844',
      welcomeMessage: '',
      csUsername: process.env.TELEGRAM_CS_USERNAME || '',
      channelUrl: process.env.TELEGRAM_CHANNEL_URL || '',
      alertsEnabled: true,
      requiredChannel: process.env.TELEGRAM_REQUIRED_CHANNEL || '',
      forceJoin: process.env.TELEGRAM_FORCE_JOIN === 'true',
      notifyChannelId: process.env.TELEGRAM_NOTIFY_CHANNEL_ID || '',
      notifyChannelPaid: true,
      notifyChannelSuccess: true,
      notifyAdminOrderCreated: false,
    };
    this.registerOrderEventListeners();
  }

  public verifyWebhookSecret(headerToken?: string): boolean {
    const expected = String(this.config.webhookSecret || '').trim();
    if (!expected) return true;
    const received = String(headerToken || '').trim();
    if (!received || received.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  }

  public refreshConfig(newConfig: Partial<TelegramBotConfig>) {
    this.config = { ...this.config, ...newConfig };
    if (newConfig.botToken) {
      BOT_CONFIG.TELEGRAM_TOKEN = newConfig.botToken;
    }
    if (newConfig.chatId) {
      BOT_CONFIG.TELEGRAM_CHAT_ID = newConfig.chatId;
    }
    if (this.isConfigured()) {
      this.syncBotCommandsAndMenu().catch(() => {});
    }
  }

  public getConfig(): TelegramBotConfig {
    return { ...this.config };
  }

  public isConfigured(): boolean {
    return Boolean(this.config.botToken && this.config.botToken.includes(':'));
  }

  /**
   * Helper pemanggil Telegram Bot API
   */
  private async callApi(method: string, payload: any = {}, attempt = 1): Promise<any> {
    const token = this.config.botToken;
    if (!token) return { ok: false, description: 'Bot token belum diisi' };

    try {
      const url = `https://api.telegram.org/bot${token}/${method}`;
      const res = await axios.post(url, payload, { timeout: 15000 });
      return res.data;
    } catch (err: any) {
      const status = err.response?.status;
      const retryAfter = Number(err.response?.data?.parameters?.retry_after || 0);
      if (status === 429 && retryAfter > 0 && attempt <= 2) {
        await new Promise((r) => setTimeout(r, Math.min(retryAfter, 10) * 1000));
        return this.callApi(method, payload, attempt + 1);
      }
      const desc = err.response?.data?.description || err.message;
      console.warn(`[Telegram Bot API Error] ${method}:`, desc);
      return { ok: false, description: desc };
    }
  }

  public async sendPhotoBuffer(
    chatId: string | number,
    pngBuffer: Buffer,
    filename: string,
    caption: string,
    options: any = {}
  ): Promise<any> {
    const token = this.config.botToken;
    if (!token) return { ok: false, description: 'Bot token belum diisi' };
    try {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append('photo', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), filename);
      if (caption) form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      if (options.reply_markup) form.append('reply_markup', JSON.stringify(options.reply_markup));
      if (options.disable_notification !== undefined) {
        form.append('disable_notification', String(Boolean(options.disable_notification)));
      }

      const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        body: form,
      });
      return await res.json();
    } catch (err: any) {
      console.warn('[Telegram sendPhotoBuffer Error]:', err.message);
      return { ok: false, description: err.message };
    }
  }

  public async sendChatAction(chatId: string | number, action: 'typing' | 'upload_photo' = 'typing'): Promise<void> {
    await this.callApi('sendChatAction', { chat_id: chatId, action }).catch(() => {});
  }

  public async syncBotCommandsAndMenu(): Promise<void> {
    if (!this.isConfigured()) return;
    await this.callApi('setMyCommands', {
      commands: [
        { command: 'start', description: 'Menu utama & sambutan toko' },
        { command: 'menu', description: 'Tampilkan menu kategori' },
        { command: 'pulsa', description: 'Top Up Pulsa semua operator' },
        { command: 'kuota', description: 'Paket Data / Kuota Internet' },
        { command: 'cekkuota', description: 'Cek kuota per provider dari Digiflazz' },
        { command: 'game', description: 'Top Up Diamond & Voucher Game' },
        { command: 'pln', description: 'Token Listrik PLN Prabayar' },
        { command: 'ewallet', description: 'Saldo DANA, OVO, GoPay, ShopeePay' },
        { command: 'premium', description: 'Akun Aplikasi Premium & AI' },
        { command: 'wifi', description: 'Voucher WiFi RT/RW Net' },
        { command: 'cek', description: 'Cek status pesanan (/cek <invoice>)' },
        { command: 'riwayat', description: '10 transaksi terakhir Anda' },
        { command: 'favorit', description: 'Nomor & ID favorit tersimpan' },
        { command: 'akun', description: 'Profil & tautkan akun website' },
        { command: 'promo', description: 'Promo & kode diskon aktif' },
        { command: 'toko', description: 'Buka Toko Mini App' },
        { command: 'cs', description: 'Bantuan & Customer Service 24/7' },
      ],
    });
    const webAppUrl = this.config.webAppUrl ? `${this.config.webAppUrl.replace(/\/$/, '')}/?tg=1` : '';
    if (webAppUrl.startsWith('https://')) {
      await this.callApi('setChatMenuButton', {
        menu_button: { type: 'web_app', text: 'Toko', web_app: { url: webAppUrl } },
      });
    }
  }

  /** Simpan channel wajib-gabung (ID numerik) ke config + database. */
  public async registerRequiredChannel(channelId: string, title?: string) {
    this.config.requiredChannel = channelId;
    this.config.forceJoin = true;
    this.joinCache.clear();
    const current = (await mongoDbService.getSettingsFromDatabase().catch(() => null)) || {};
    await mongoDbService.syncEntity('settings', {
      ...current,
      telegramRequiredChannel: channelId,
      telegramRequiredChannelTitle: title || '',
      telegramForceJoin: true,
    }).catch(() => {});
    console.log(`✅ [TelegramBot] Wajib gabung channel aktif: ${title || ''} (${channelId})`);
  }

  public async checkChannelMembership(userId: string | number): Promise<{ joined: boolean; channelUrl?: string }> {
    const channel = String(this.config.requiredChannel || '').trim();
    if (!this.config.forceJoin || !channel || !this.isConfigured()) {
      return { joined: true };
    }
    const channelUrl = this.config.channelUrl || `https://t.me/${channel.replace(/^@/, '')}`;
    const cacheKey = `${channel}:${userId}`;
    const cached = this.joinCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { joined: cached.joined, channelUrl };
    }
    const res = await this.callApi('getChatMember', { chat_id: channel, user_id: userId });
    if (!res?.ok) {
      const desc = String(res?.description || '');
      if (/PARTICIPANT_ID_INVALID|USER_NOT_PARTICIPANT|member not found|user not found/i.test(desc)) {
        return { joined: false, channelUrl };
      }
      console.warn('[TelegramBot] Cek channel gagal (pastikan bot admin di channel):', desc);
      const fallbackUrl = this.config.channelUrl || `https://t.me/${channel.replace(/^@/, '')}`;
      return { joined: true, channelUrl: fallbackUrl };
    }
    const status = String(res?.result?.status || '');
    const isMember = ['creator', 'administrator', 'member'].includes(status) || (status === 'restricted' && res?.result?.is_member === true);
    if (isMember) {
      this.joinCache.set(cacheKey, { joined: true, expiresAt: Date.now() + 10 * 60 * 1000 });
    }
    return { joined: isMember, channelUrl };
  }

  private async getSession(chatId: string | number): Promise<UserShoppingSession | undefined> {
    const key = String(chatId);
    let sess = this.sessions.get(key);
    if (!sess) {
      try {
        const state = await mongoDbService.getAllState();
        const savedList = Array.isArray((state as any)?.telegram_sessions) ? (state as any).telegram_sessions : [];
        const found = savedList.find((s: any) => s.chatId === key);
        if (found && Date.now() - Number(found.updatedAt || 0) < 60 * 60 * 1000) {
          sess = found;
          this.sessions.set(key, found);
        }
      } catch {}
    }
    if (sess && Date.now() - sess.updatedAt > 60 * 60 * 1000) {
      this.sessions.delete(key);
      return undefined;
    }
    return sess;
  }

  private async saveSession(chatId: string | number, sess: UserShoppingSession): Promise<void> {
    const key = String(chatId);
    const updated = { ...sess, chatId: key, updatedAt: Date.now() };
    this.sessions.set(key, updated);
    try {
      const state = await mongoDbService.getAllState();
      const list = Array.isArray((state as any)?.telegram_sessions) ? (state as any).telegram_sessions : [];
      const filtered = list.filter((s: any) => s.chatId !== key && Date.now() - Number(s.updatedAt || 0) < 60 * 60 * 1000);
      filtered.unshift(updated);
      await mongoDbService.syncEntity('telegram_sessions', filtered.slice(0, 500));
    } catch {}
  }

  public async getMe(): Promise<any> {
    return await this.callApi('getMe');
  }

  public async setWebhook(url: string): Promise<any> {
    this.config.webhookUrl = url;
    if (!this.config.webhookSecret) {
      this.config.webhookSecret = crypto.randomBytes(24).toString('hex');
    }
    return await this.callApi('setWebhook', {
      url,
      secret_token: this.config.webhookSecret,
    });
  }

  public async deleteWebhook(): Promise<any> {
    return await this.callApi('deleteWebhook');
  }

  public async sendMessage(chatId: string | number, text: string, options: any = {}): Promise<any> {
    return await this.callApi('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...options,
    });
  }

  public async sendPhoto(chatId: string | number, photo: string, caption: string, options: any = {}): Promise<any> {
    return await this.callApi('sendPhoto', {
      chat_id: chatId,
      photo,
      caption,
      parse_mode: 'HTML',
      ...options,
    });
  }

  public async deleteMessage(chatId: string | number, messageId: number): Promise<any> {
    return await this.callApi('deleteMessage', { chat_id: chatId, message_id: messageId });
  }

  /** Hapus pesan QRIS pesanan (dipakai saat dibatalkan / kedaluwarsa). */
  private async removeQrisMessage(order: any, fallbackChatId?: string | number, fallbackMessageId?: number): Promise<boolean> {
    const chatId = order?.metadata?.telegramQrisChatId || fallbackChatId;
    const messageId = Number(order?.metadata?.telegramQrisMessageId || fallbackMessageId || 0);
    if (!chatId || !messageId) return false;
    const r = await this.deleteMessage(chatId, messageId).catch(() => null);
    return Boolean(r?.ok);
  }

  public async editMessageText(chatId: string | number, messageId: number, text: string, options: any = {}): Promise<any> {
    return await this.callApi('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      ...options,
    });
  }

  public async answerCallbackQuery(callbackQueryId: string, text?: string, showAlert = false): Promise<any> {
    return await this.callApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    });
  }

  // ─────────────────────────────────────────────────────────────
  // PRODUK DARI DATABASE WEBSITE
  // ─────────────────────────────────────────────────────────────
  private async getWebsiteProducts(): Promise<any[]> {
    try {
      const state = await mongoDbService.getAllState();
      const list = Array.isArray(state?.products) ? state.products : Object.values(state?.products || {});
      return list.filter((p: any) => p.isActive !== false);
    } catch (err) {
      console.error('[TelegramBot] Gagal mengambil katalog produk:', err);
      return [];
    }
  }

  // ─────────────────────────────────────────────────────────────
  // UPDATE DISPATCHER (WEBHOOK & POLLING)
  // ─────────────────────────────────────────────────────────────
  public async handleUpdate(update: any) {
    if (!update) return;

    // Bot dijadikan admin di channel → simpan ID channel untuk wajib-gabung.
    if (update.my_chat_member?.chat?.type === 'channel') {
      const ch = update.my_chat_member.chat;
      const st = String(update.my_chat_member.new_chat_member?.status || '');
      console.log(`[TelegramBot] Status bot di channel "${ch.title}" (${ch.id}): ${st}`);
      if (st === 'administrator') await this.registerRequiredChannel(String(ch.id), ch.title).catch(() => {});
      return;
    }

    // Handle Callback Query (tombol inline ditekan)
    if (update.callback_query) {
      await this.processCallbackQuery(update.callback_query);
      return;
    }

    // Handle Pesan Teks
    if (update.message) {
      await this.processMessage(update.message);
      return;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MESSAGE PROCESSOR (/start, /katalog, /status, /cs, text input)
  // ─────────────────────────────────────────────────────────────
  private async processMessage(message: any) {
    const chatId = message.chat?.id;
    if (!chatId) return;
    if (message.chat?.type && message.chat.type !== 'private') return;
    if (message.from?.is_bot) return;
    if (message.forward_date || message.forward_from || message.forward_origin) return;

    const text = (message.text || '').trim();
    const from = message.from || {};
    const userId = from.id || chatId;
    const firstName = from.first_name || 'Pelanggan';

    // Force-Join Channel Check
    if (this.config.forceJoin && this.config.requiredChannel) {
      const { joined, channelUrl } = await this.checkChannelMembership(userId);
      if (!joined) {
        const startParam = text.startsWith('/start ') ? text.slice(7).trim() : undefined;
        await this.saveSession(chatId, { step: 'IDLE', pendingStartParam: startParam, updatedAt: Date.now() });
        // Fetch fresh invite link dari Telegram API (link bisa berubah/rotate)
        let inviteUrl = this.config.channelUrl;
        try {
          const inviteRes = await this.callApi('exportChatInviteLink', { chat_id: this.config.requiredChannel });
          if (inviteRes?.ok && inviteRes?.result) inviteUrl = inviteRes.result;
        } catch {}
        await this.sendMessage(
          chatId,
          `📢 <b>Gabung Channel Terlebih Dahulu</b>\n\nHalo <b>${firstName}</b>! Untuk menggunakan layanan toko & promo otomatis, silakan gabung channel resmi kami terlebih dahulu.`,
          {
            reply_markup: {
              inline_keyboard: [
                [{ text: '📢 Gabung Channel', url: inviteUrl || 'https://t.me' }],
                [{ text: '✅ Saya Sudah Gabung', callback_data: 'check_join' }],
              ],
            },
          }
        );
        return;
      }
    }

    await this.sendChatAction(chatId, 'typing');
    let session = await this.getSession(chatId);
    if (
      session &&
      (session.step === 'AWAITING_TARGET' || session.step === 'AWAITING_CONFIRMATION') &&
      !isTelegramSessionActive(session)
    ) {
      session = { step: 'IDLE', updatedAt: Date.now() };
      this.sessions.set(String(chatId), session);
    }

    // 1. COMMAND /start (+ optional link_<token> or inv_<invoice>)
    if (text.startsWith('/start')) {
      const param = text.split(/\s+/)[1] || '';
      if (param.startsWith('link_')) {
        await this.handleAccountLink(chatId, param.slice(5), from);
        return;
      }
      if (param.startsWith('inv_')) {
        await this.handleCheckOrder(chatId, param.slice(4));
        return;
      }
      await this.saveSession(chatId, { step: 'IDLE', updatedAt: Date.now() });
      await this.sendMainMenu(chatId, firstName);
      return;
    }

    // 2. COMMAND /menu & /katalog & kategori langsung
    if (text === '/menu' || text === '/katalog') {
      await this.sendCategorySelection(chatId);
      return;
    }
    if (text === '/pulsa') return await this.sendCellularProviders(chatId, 'pulsa');
    if (text === '/kuota') return await this.sendCellularProviders(chatId, 'kuota');
    if (text === '/cekkuota') return await this.sendDigiflazzKuotaPerProvider(chatId);

    // Deteksi nomor HP otomatis di chat jika pengguna langsung mengetik 08xx / +628xx
    const detectedOp = detectCellularOperator(text);
    if (detectedOp && session?.step !== 'AWAITING_TARGET' && session?.step !== 'AWAITING_STATUS_INVOICE') {
      await this.saveSession(chatId, { step: 'IDLE', provider: detectedOp, updatedAt: Date.now() });
      await this.sendCellularRangeOrList(chatId, 'kuota', detectedOp, 'all', 1);
      return;
    }
    if (text === '/game') return await this.sendProductListByCategory(chatId, 'game');
    if (text === '/pln') return await this.sendProductListByCategory(chatId, 'pln');
    if (text === '/ewallet') return await this.sendProductListByCategory(chatId, 'ewallet');
    if (text === '/premium') return await this.sendProductListByCategory(chatId, 'premium');
    if (text === '/wifi') return await this.sendProductListByCategory(chatId, 'wifi');

    // 3. COMMAND /cek atau /status
    if (text.startsWith('/status') || text.startsWith('/cek')) {
      const parts = text.split(/\s+/);
      if (parts.length > 1) {
        await this.handleCheckOrder(chatId, parts[1]);
      } else {
        await this.saveSession(chatId, { step: 'AWAITING_STATUS_INVOICE', updatedAt: Date.now() });
        await this.sendMessage(chatId, '🔍 <b>Cek Status Pesanan</b>\n\nSilakan ketik <b>Nomor Invoice</b> pesanan Anda (contoh: <code>INV/20261108/WD/1234</code>):');
      }
      return;
    }

    // 4. COMMAND /riwayat, /favorit, /akun, /promo, /toko
    if (text === '/riwayat') {
      await this.sendUserHistory(chatId);
      return;
    }
    if (text === '/favorit') {
      await this.sendUserFavorites(chatId);
      return;
    }
    if (text === '/akun') {
      await this.sendUserProfile(chatId, from);
      return;
    }
    if (text === '/promo') {
      await this.sendActivePromos(chatId);
      return;
    }
    if (text === '/toko') {
      const webUrl = `${(this.config.webAppUrl || 'http://localhost:7844').replace(/\/$/, '')}/?tg=1`;
      await this.sendMessage(chatId, '🛍️ Klik tombol di bawah untuk membuka <b>Toko Mini App</b>:', {
        reply_markup: {
          inline_keyboard: [[{ text: '🛍️ Buka Toko (Mini App)', web_app: { url: webUrl } }]],
        },
      });
      return;
    }

    // 5. COMMAND /cs atau /bantuan
    if (text === '/cs' || text === '/bantuan') {
      await this.sendCsInfo(chatId);
      return;
    }

    // 6. COMMAND ADMIN (/saldo, /statistik, /stock, /broadcast, /order)
    if (this.config.chatId && String(chatId) === String(this.config.chatId)) {
      if (text === '/statistik') {
        await this.sendAdminStats(chatId);
        return;
      }
      if (text.startsWith('/broadcast ')) {
        const msgBody = text.slice(11).trim();
        const targetCh = this.config.notifyChannelId || this.config.requiredChannel;
        if (targetCh && msgBody) {
          await this.sendMessage(targetCh, msgBody);
          await this.sendMessage(chatId, '✅ Broadcast terkirim ke channel.');
        }
        return;
      }
      if (text.startsWith('/order ')) {
        await this.handleCheckOrder(chatId, text.slice(7).trim());
        return;
      }
    }

    // 5. COMMAND /ping
    if (text === '/ping') {
      await this.sendMessage(chatId, '🏓 <b>Pong!</b> Bot Toko WayaheDigital aktif & terhubung secara realtime ke website. ⚡');
      return;
    }

    // 6. SEDANG MENUNGGU TARGET TRANSAKSI (AWAITING_TARGET)
    if (session?.step === 'AWAITING_TARGET' && session.productId) {
      if (!text || text.includes('\n') || text.startsWith('/') || text.length > 40) {
        await this.sendMessage(
          chatId,
          '⚠️ Format tujuan tidak valid. Kirim satu baris nomor tujuan / ID akun (maks. 40 karakter) atau tekan Batalkan.',
          { reply_markup: { inline_keyboard: [[{ text: '❌ Batalkan', callback_data: 'cancel_buy' }]] } }
        );
        return;
      }
      await this.handleTargetInput(chatId, text, session, from);
      return;
    }

    // 7. SEDANG MENUNGGU NOMOR INVOICE CEK STATUS
    if (session?.step === 'AWAITING_STATUS_INVOICE') {
      this.sessions.delete(String(chatId));
      await this.handleCheckOrder(chatId, text);
      return;
    }

    // Fallback pesan umum
    await this.sendMessage(
      chatId,
      `Halo <b>${firstName}</b>! 👋\nPerintah tidak dikenali. Ketik /start untuk membuka Menu Toko, atau /katalog untuk melihat produk kami.`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🛍️ Buka Menu Toko', callback_data: 'nav_home' }],
          ],
        },
      }
    );
  }

  // ─────────────────────────────────────────────────────────────
  // CALLBACK QUERY PROCESSOR (Inline Buttons)
  // ─────────────────────────────────────────────────────────────
  private async processCallbackQuery(cq: any) {
    const callbackId = cq.id;
    const chatId = cq.message?.chat?.id;
    const messageId = cq.message?.message_id;
    const data = cq.data || '';

    if (!chatId) return;
    if (cq.message?.chat?.type && cq.message.chat.type !== 'private') return;
    if (cq.from?.is_bot) return;

    // Acknowledge callback immediately
    await this.answerCallbackQuery(callbackId);

    if (data === 'check_join') {
      const userId = cq.from?.id || chatId;
      this.joinCache.delete(`${this.config.requiredChannel}:${userId}`);
      const { joined } = await this.checkChannelMembership(userId);
      if (joined) {
        const sess = await this.getSession(chatId);
        await this.editMessageText(chatId, messageId, '🔓 <b>Akses dibuka!</b> Selamat berbelanja di WayaheDigital.');
        if (sess?.pendingStartParam?.startsWith('link_')) {
          await this.handleAccountLink(chatId, sess.pendingStartParam.slice(5), cq.from || {});
        } else {
          await this.sendMainMenu(chatId, cq.from?.first_name || 'Pelanggan');
        }
      } else {
        await this.sendMessage(chatId, '❌ Kamu belum terdeteksi bergabung di channel. Silakan gabung dulu lalu tekan <b>Saya Sudah Gabung</b>.');
      }
      return;
    }

    // Navigasi Menu Utama
    if (data === 'nav_home') {
      this.sessions.set(String(chatId), { step: 'IDLE', updatedAt: Date.now() });
      const text = this.getMainMenuText(cq.from?.first_name || 'Pelanggan');
      const keyboard = this.getMainMenuKeyboard();
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
      return;
    }

    // Navigasi Kategori
    if (data === 'nav_cat_game') {
      await this.sendGameSelection(chatId, messageId);
      return;
    }

    if (data === 'nav_cat_pulsa') {
      const text = `📱 <b>Pulsa & Paket Data</b>\n\nSilakan pilih jenis produk:`;
      const keyboard = [
        [{ text: '📱 Pulsa', callback_data: 'nav_cell_pulsa' }, { text: '📶 Paket Data / Kuota', callback_data: 'nav_cat_kuota' }],
        [{ text: '◀️ Menu Utama', callback_data: 'nav_home' }],
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
      else await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
      return;
    }
    if (data === 'nav_cell_pulsa') {
      await this.sendCellularProviders(chatId, 'pulsa', messageId);
      return;
    }

    if (data === 'nav_cat_kuota') {
      await this.sendCellularProviders(chatId, 'kuota', messageId);
      return;
    }

    if (data === 'nav_cat_premium') {
      await this.sendPremiumSelection(chatId, messageId);
      return;
    }

    if (data === 'nav_cat_pln') {
      await this.sendPlnSelection(chatId, messageId);
      return;
    }

    if (data === 'nav_cat_wifi') {
      await this.sendWifiSelection(chatId, messageId);
      return;
    }

    // Kategori Premium (baru)
    if (data.startsWith('premium_cat_')) {
      const category = data.replace('premium_cat_', '');
      await this.sendPremiumCategory(chatId, category, messageId);
      return;
    }

    // Semua produk premium
    if (data === 'premium_all') {
      await this.sendPremiumAll(chatId, messageId);
      return;
    }

    // Kategori WiFi (baru)
    if (data === 'wifi_cat_durasi') {
      await this.sendWifiByDurasi(chatId, messageId);
      return;
    }

    if (data === 'wifi_cat_kecepatan') {
      await this.sendWifiByKecepatan(chatId, messageId);
      return;
    }

    if (data === 'wifi_all') {
      await this.sendWifiAll(chatId, messageId);
      return;
    }

    // Kecepatan WiFi spesifik
    if (data.startsWith('wifi_speed_')) {
      await this.sendWifiBySpeed(chatId, data.replace('wifi_speed_', ''), messageId);
      return;
    }

    if (data === 'nav_check_order') {
      this.sessions.set(String(chatId), { step: 'AWAITING_STATUS_INVOICE', updatedAt: Date.now() });
      await this.sendMessage(chatId, '🔍 <b>Cek Status Pesanan</b>\n\nSilakan ketik nomor invoice Anda (contoh: <code>INV/20261108/WD/1234</code>):');
      return;
    }

    if (data === 'nav_cs') {
      await this.sendCsInfo(chatId);
      return;
    }

    // Pemilihan Provider Game (misal game_Mobile Legends)
    if (data.startsWith('game_')) {
      const provider = data.replace('game_', '');
      await this.sendProductListByProvider(chatId, messageId, 'game', provider);
      return;
    }

    // Pemilihan Provider Operator Pulsa (misal op_Telkomsel)
    if (data.startsWith('op_')) {
      const provider = data.replace('op_', '');
      await this.sendProductListByProvider(chatId, messageId, 'pulsa', provider);
      return;
    }

    // Navigasi Seluler Terpusat (cl|kind|prov|range|page)
    if (data.startsWith('cl|')) {
      const [, kCode, prov, range, pageStr] = data.split('|');
      const kind: CellularKind = kCode === 'p' ? 'pulsa' : 'kuota';
      if (!prov) {
        await this.sendCellularProviders(chatId, kind, messageId);
      } else {
        await this.sendCellularRangeOrList(chatId, kind, prov as ProviderKey, range || '', Number(pageStr || 1), messageId);
      }
      return;
    }

    // Pemilihan Produk Tertentu (p|<id> atau prod_<id>)
    if (data.startsWith('p|') || data.startsWith('prod_')) {
      const productId = data.startsWith('p|') ? data.slice(2) : data.replace('prod_', '');
      await this.handleProductSelection(chatId, productId);
      return;
    }

    // Konfirmasi Eksplisit Sebelum Pembuatan Order & QRIS (anti phantom order)
    if (data.startsWith('confirm_buy_')) {
      const reqToken = data.slice('confirm_buy_'.length);
      const sess = await this.getSession(chatId);
      if (
        !sess ||
        sess.step !== 'AWAITING_CONFIRMATION' ||
        !isTelegramSessionActive(sess) ||
        !sess.pendingConfirmToken ||
        sess.pendingConfirmToken !== reqToken ||
        !sess.pendingTarget ||
        !sess.productId
      ) {
        this.sessions.set(String(chatId), { step: 'IDLE', updatedAt: Date.now() });
        await this.sendMessage(chatId, '⚠️ Sesi konfirmasi sudah kedaluwarsa atau tidak valid. Silakan pilih produk kembali.', {
          reply_markup: { inline_keyboard: [[{ text: '🛍️ Menu Utama', callback_data: 'nav_home' }]] },
        });
        return;
      }
      // Reset ke IDLE sebelum membuat order agar klik ganda tidak menggandakan order
      this.sessions.set(String(chatId), { step: 'IDLE', updatedAt: Date.now() });
      await this.executeConfirmedOrder(chatId, sess.pendingTarget, sess, cq.from || {});
      return;
    }

    // Cek Status Pembayaran Tertentu (chk_INV/...)
    if (data.startsWith('chk_')) {
      const invoice = data.replace('chk_', '');
      await this.handleCheckOrder(chatId, invoice, callbackId);
      return;
    }

    // Batalkan Pembelian
    if (data.startsWith('cancel_') && data !== 'cancel_buy') {
      this.sessions.delete(String(chatId));
      const invoice = data.replace('cancel_', '');
      await this.cancelTelegramOrder(chatId, invoice, messageId);
      return;
    }
    if (data.startsWith('cancel_')) {
      this.sessions.delete(String(chatId));
      await this.sendMessage(chatId, '❌ <i>Pesanan dibatalkan. Anda dapat memilih produk lainnya kapan saja dari menu.</i>', {
        reply_markup: {
          inline_keyboard: [[{ text: '🛍️ Buka Menu Toko', callback_data: 'nav_home' }]],
        },
      });
      return;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MENU UTAMA & TEMPLATE TEXT
  // ─────────────────────────────────────────────────────────────
  private getMainMenuText(firstName: string): string {
    const customWelcome = this.config.welcomeMessage;
    if (customWelcome && customWelcome.trim().length > 10) {
      return customWelcome.replace('{name}', firstName);
    }

    return (
      `👋 <b>Halo, ${firstName}!</b>\n` +
      `Selamat Datang di <b>WayaheDigital Store</b> 🚀\n\n` +
      `⚡ <i>Platform Top Up Game, Pulsa, Kuota, Token PLN & Akun Premium Resmi 24 Jam Nonstop!</i>\n\n` +
      `🛡️ <b>Keunggulan Berbelanja di Sini:</b>\n` +
      `• Otomatis 1-3 Detik Kilat\n` +
      `• Stok Realtime Tersinkron ke Website\n` +
      `• 100% Legal & Bergaransi Anti-Hold\n` +
      `• Bayar Instan via QRIS (Semua E-Wallet & Bank)\n\n` +
      `Silakan pilih layanan di bawah atau gunakan WebApp Toko untuk pengalaman belanja visual terlengkap:`
    );
  }

  private getMainMenuKeyboard(): any[][] {
    const webAppUrl = this.config.webAppUrl || 'http://localhost:7844';
    const storeUrl = webAppUrl.includes('?') ? `${webAppUrl}&tg=1` : `${webAppUrl}?tg=1`;

    const keyboard: any[][] = [];

    // Row 1: Tombol WebApp Mini App (Buka Toko)
    keyboard.push([
      {
        text: '🛍️ Buka Toko Mini App (Visual)',
        web_app: { url: storeUrl },
      },
    ]);

    // Row 2: Game & Pulsa
    keyboard.push([
      { text: '🎮 Top Up Game', callback_data: 'nav_cat_game' },
      { text: '📱 Pulsa & Data', callback_data: 'nav_cat_pulsa' },
    ]);

    // Row 3: Akun Premium & PLN
    keyboard.push([
      { text: '👑 Akun Premium', callback_data: 'nav_cat_premium' },
      { text: '⚡ Token PLN', callback_data: 'nav_cat_pln' },
    ]);

    // Row 4: WiFi Voucher & Cek Pesanan
    keyboard.push([
      { text: '📶 WiFi Voucher', callback_data: 'nav_cat_wifi' },
      { text: '🔍 Cek Status Pesanan', callback_data: 'nav_check_order' },
    ]);

    // Row 5: CS & Channel Promo
    const row5: any[] = [{ text: '💬 Hubungi CS', callback_data: 'nav_cs' }];
    if (this.config.channelUrl) {
      row5.push({ text: '📢 Channel Promo', url: this.config.channelUrl });
    }
    keyboard.push(row5);

    return keyboard;
  }

  public async sendMainMenu(chatId: string | number, firstName = 'Pelanggan') {
    const text = this.getMainMenuText(firstName);
    const keyboard = this.getMainMenuKeyboard();
    await this.sendMessage(chatId, text, {
      reply_markup: { inline_keyboard: keyboard },
    });
  }

  private async sendCategorySelection(chatId: string | number) {
    await this.sendMainMenu(chatId);
  }

  // ─────────────────────────────────────────────────────────────
  // MENU KATALOG GAME
  // ─────────────────────────────────────────────────────────────
  private async sendGameSelection(chatId: string | number, messageId?: number) {
    const text =
      `🎮 <b>Katalog Top Up Game Populer</b>\n\n` +
      `Pilih game yang ingin Anda top up dengan proses instan 1-3 detik:`;

    const keyboard = [
      [
        { text: '⚔️ Mobile Legends', callback_data: 'game_Mobile Legends' },
        { text: '🔥 Free Fire', callback_data: 'game_Free Fire' },
      ],
      [
        { text: '🎯 VALORANT', callback_data: 'game_VALORANT' },
        { text: '✨ Genshin Impact', callback_data: 'game_Genshin Impact' },
      ],
      [
        { text: '🔫 PUBG Mobile', callback_data: 'game_PUBG Mobile' },
        { text: '🧱 Roblox Robux', callback_data: 'game_Roblox' },
      ],
      [
        { text: '👑 Honor of Kings', callback_data: 'game_Honor of Kings' },
        { text: '💣 Point Blank', callback_data: 'game_Point Blank' },
      ],
      [{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }],
    ];

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MENU OPERATOR PULSA & DATA
  // ─────────────────────────────────────────────────────────────
  private async sendPulsaOperatorSelection(chatId: string | number, messageId?: number) {
    const text =
      `📱 <b>Pulsa & Paket Data Internet</b>\n\n` +
      `Pilih operator seluler Anda untuk melihat daftar pulsa & kuota hemat:`;

    const keyboard = [
      [
        { text: '🔴 Telkomsel', callback_data: 'op_Telkomsel' },
        { text: '🟡 Indosat Ooredoo', callback_data: 'op_Indosat' },
      ],
      [
        { text: '🔵 XL Axiata', callback_data: 'op_XL' },
        { text: '🟣 AXIS', callback_data: 'op_Axis' },
      ],
      [
        { text: '🟠 Tri (3)', callback_data: 'op_Tri' },
        { text: '🔴 Smartfren', callback_data: 'op_Smartfren' },
      ],
      [{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }],
    ];

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MENU PLN & TOKEN LISTRIK
  // ─────────────────────────────────────────────────────────────
  private async sendPlnSelection(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const plnList = products.filter((p: any) => p.categoryId === 'pln' || (p.provider || '').toLowerCase().includes('pln'));

    const text =
      `⚡ <b>Token Listrik PLN Prabayar</b>\n\n` +
      `Beli token PLN langsung masuk 24 jam nonstop. Pilih nominal:`;

    const keyboard: any[][] = [];
    const list = plnList.length > 0 ? plnList.slice(0, 8) : [
      { id: 'pln-20k', name: 'Token PLN 20.000', sellingPrice: 20500 },
      { id: 'pln-50k', name: 'Token PLN 50.000', sellingPrice: 50500 },
      { id: 'pln-100k', name: 'Token PLN 100.000', sellingPrice: 100500 },
      { id: 'pln-200k', name: 'Token PLN 200.000', sellingPrice: 200500 },
    ];

    for (let i = 0; i < list.length; i += 2) {
      const row: any[] = [];
      const item1 = list[i];
      const item2 = list[i + 1];

      row.push({ text: `${item1.name} - ${formatRupiah(item1.sellingPrice)}`, callback_data: `prod_${item1.id}` });
      if (item2) {
        row.push({ text: `${item2.name} - ${formatRupiah(item2.sellingPrice)}`, callback_data: `prod_${item2.id}` });
      }
      keyboard.push(row);
    }

    keyboard.push([{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MENU KATALOG PREMIUM (dikelompokkan per kategori)
  // ─────────────────────────────────────────────────────────────
  private async sendPremiumSelection(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const premiumList = products.filter((p: any) => p.categoryId === 'premium');

    const text =
      `👑 <b>Katalog Akun & Langganan Premium</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Akun premium resmi & garansi 100% anti on-screen sharing.\n` +
      `Kategori tersedia:\n\n` +
      `🟣 <b>Streaming</b> - Netflix, Disney+, Viu, Vidio, YouTube Premium\n` +
      `🟢 <b>AI Tools</b> - ChatGPT, Claude, DeepSeek, Gemini, Midjourney, API Key\n` +
      `🔵 <b>Music</b> - Spotify, Apple Music\n` +
      `🟠 <b>Design & Creative</b> - Canva Pro, CapCut, Lightroom, Grammarly\n` +
      `🔒 <b>VPN & Security</b> - NordVPN, ExpressVPN\n` +
      `⚪ <b>Productivity</b> - Microsoft 365, Google One, Duolingo\n\n` +
      `Pilih kategori di bawah:`;

    // Kelompokkan produk per kategori berdasarkan provider
    const categories: { label: string; emoji: string; filter: (p: any) => boolean }[] = [
      { label: 'Streaming', emoji: '🟣', filter: (p) => ['Netflix', 'Disney+ Hotstar', 'Viu', 'Vidio', 'YouTube'].includes(p.provider) },
      { label: 'AI Tools', emoji: '🟢', filter: (p) => ['ChatGPT', 'Claude', 'OpenAI', 'DeepSeek', 'Google Gemini', 'Midjourney'].includes(p.provider) },
      { label: 'Music', emoji: '🔵', filter: (p) => ['Spotify', 'Apple Music'].includes(p.provider) },
      { label: 'Design & Creative', emoji: '🟠', filter: (p) => ['Canva', 'CapCut', 'Adobe Lightroom', 'Grammarly'].includes(p.provider) },
      { label: 'VPN & Security', emoji: '🔒', filter: (p) => ['NordVPN', 'ExpressVPN'].includes(p.provider) },
      { label: 'Productivity', emoji: '⚪', filter: (p) => ['Microsoft 365', 'Google One', 'Duolingo'].includes(p.provider) },
    ];

    const keyboard: any[][] = [];

    for (const cat of categories) {
      const items = premiumList.filter(cat.filter);
      if (items.length > 0) {
        keyboard.push([
          {
            text: `${cat.emoji} ${cat.label} (${items.length})`,
            callback_data: `premium_cat_${cat.label.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          },
        ]);
      }
    }

    // Semua produk premium (tanpa kategori)
    keyboard.push([
      { text: '📦 Semua Produk Premium', callback_data: 'premium_all' },
    ]);

    keyboard.push([{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // Tampilkan produk dalam kategori premium tertentu
  private async sendPremiumCategory(chatId: string | number, category: string, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const premiumList = products.filter((p: any) => p.categoryId === 'premium');

    const categoryMap: Record<string, { label: string; emoji: string; filter: (p: any) => boolean }> = {
      streaming: { label: 'Streaming', emoji: '🟣', filter: (p) => ['Netflix', 'Disney+ Hotstar', 'Viu', 'Vidio', 'YouTube'].includes(p.provider) },
      ai_tools: { label: 'AI Tools', emoji: '🟢', filter: (p) => ['ChatGPT', 'Claude', 'OpenAI', 'DeepSeek', 'Google Gemini', 'Midjourney'].includes(p.provider) },
      music: { label: 'Music', emoji: '🔵', filter: (p) => ['Spotify', 'Apple Music'].includes(p.provider) },
      'design_creative': { label: 'Design & Creative', emoji: '🟠', filter: (p) => ['Canva', 'CapCut', 'Adobe Lightroom', 'Grammarly'].includes(p.provider) },
      'vpn_security': { label: 'VPN & Security', emoji: '🔒', filter: (p) => ['NordVPN', 'ExpressVPN'].includes(p.provider) },
      productivity: { label: 'Productivity', emoji: '⚪', filter: (p) => ['Microsoft 365', 'Google One', 'Duolingo'].includes(p.provider) },
    };

    const catInfo = categoryMap[category];
    if (!catInfo) {
      // fallback ke semua produk
      return await this.sendPremiumAll(chatId, messageId);
    }

    const items = premiumList.filter(catInfo.filter);

    const text =
      `${catInfo.emoji} <b>${catInfo.label}</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${items.length} produk tersedia:\n\n` +
      items.map((p: any, i: number) =>
        `${i + 1}. <b>${p.name}</b>\n` +
        `   Provider: ${p.provider}\n` +
        `   Harga: ${formatRupiah(p.sellingPrice)}\n` +
        (p.duration ? `   Durasi: ${p.duration}\n` : '') +
        (p.description ? `   ${p.description.split('\n')[0]}\n` : '') +
        `   ${p.stock !== undefined && p.stock > 0 ? `✅ Stok: ${p.stock}` : '❌ Stok Habis'}\n`
      ).join('\n');

    const keyboard: any[][] = [];
    for (let i = 0; i < items.length; i += 2) {
      const row: any[] = [];
      const p1 = items[i];
      row.push({
        text: `${p1.name.slice(0, 20)} - ${formatRupiah(p1.sellingPrice)}`,
        callback_data: `prod_${p1.id}`,
      });
      if (items[i + 1]) {
        const p2 = items[i + 1];
        row.push({
          text: `${p2.name.slice(0, 20)} - ${formatRupiah(p2.sellingPrice)}`,
          callback_data: `prod_${p2.id}`,
        });
      }
      keyboard.push(row);
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kategori Premium', callback_data: 'nav_cat_premium' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // Tampilkan semua produk premium (tanpa kategori)
  private async sendPremiumAll(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const premiumList = products.filter((p: any) => p.categoryId === 'premium');

    const text =
      `📦 <b>Semua Produk Premium</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${premiumList.length} produk:\n\n` +
      premiumList.slice(0, 15).map((p: any, i: number) =>
        `${i + 1}. <b>${p.name}</b> - ${formatRupiah(p.sellingPrice)}` +
        (p.stock !== undefined && p.stock > 0 ? ` ✅` : ` ❌`) +
        (p.duration ? ` (${p.duration})` : '')
      ).join('\n');

    const keyboard: any[][] = [];
    for (let i = 0; i < Math.min(premiumList.length, 16); i += 2) {
      const row: any[] = [];
      const p1 = premiumList[i];
      row.push({
        text: `${p1.name.slice(0, 18)} ${formatRupiah(p1.sellingPrice)}`,
        callback_data: `prod_${p1.id}`,
      });
      if (premiumList[i + 1]) {
        const p2 = premiumList[i + 1];
        row.push({
          text: `${p2.name.slice(0, 18)} ${formatRupiah(p2.sellingPrice)}`,
          callback_data: `prod_${p2.id}`,
        });
      }
      keyboard.push(row);
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kategori Premium', callback_data: 'nav_cat_premium' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MENU WIFI VOUCHER (dikelompokkan per kategori)
  // ─────────────────────────────────────────────────────────────
  private async sendWifiSelection(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const wifiList = products.filter((p: any) => p.categoryId === 'wifi');

    // Kelompokkan WiFi berdasarkan durasi dan kecepatan
    const text =
      `📶 <b>Voucher WiFi RT/RW Net</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Pilih paket voucher internet:\n\n` +
      `⏱️ <b>By Durasi</b> - 1 Jam, 1 Hari, 3 Hari, 7 Hari, 30 Hari\n` +
      `🚀 <b>By Kecepatan</b> - 1 Mbps, 5 Mbps, 10 Mbps, Unlimited\n\n` +
      `Pilih kategori:`;

    const keyboard: any[][] = [];

    // Kategori by durasi
    keyboard.push([{
      text: '⏱️ By Durasi',
      callback_data: 'wifi_cat_durasi',
    }]);

    // Kategori by kecepatan
    keyboard.push([{
      text: '🚀 By Kecepatan',
      callback_data: 'wifi_cat_kecepatan',
    }]);

    // Semua produk WiFi
    keyboard.push([{
      text: '📦 Semua Voucher WiFi',
      callback_data: 'wifi_all',
    }]);

    keyboard.push([{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // Tampilkan WiFi oleh durasi
  private async sendWifiByDurasi(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const wifiList = products.filter((p: any) => p.categoryId === 'wifi');

    // Urutkan berdasarkan durasi
    const sorted = [...wifiList].sort((a: any, b: any) => {
      const durA = a.duration || '';
      const durB = b.duration || '';
      if (durA.includes('Jam') && !durB.includes('Jam')) return -1;
      if (!durA.includes('Jam') && durB.includes('Jam')) return 1;
      if (durA.includes('Hari') && !durB.includes('Hari')) return -1;
      if (!durA.includes('Hari') && durB.includes('Hari')) return 1;
      return 0;
    });

    const text =
      `⏱️ <b>Voucher WiFi By Durasi</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${sorted.length} paket tersedia:\n\n` +
      sorted.map((p: any, i: number) =>
        `${i + 1}. <b>${p.name}</b>\n` +
        `   ${p.duration || 'Aktif'} - ${formatRupiah(p.sellingPrice)}\n` +
        (p.description ? `   ${p.description.split('\n')[0]}\n` : '') +
        `   ${p.stock !== undefined && p.stock > 0 ? `✅ Stok: ${p.stock}` : '❌ Stok Habis'}\n`
      ).join('\n');

    const keyboard: any[][] = [];
    for (let i = 0; i < Math.min(sorted.length, 12); i += 2) {
      const row: any[] = [];
      const p1 = sorted[i];
      row.push({
        text: `${p1.name.slice(0, 18)} - ${formatRupiah(p1.sellingPrice)}`,
        callback_data: `prod_${p1.id}`,
      });
      if (sorted[i + 1]) {
        const p2 = sorted[i + 1];
        row.push({
          text: `${p2.name.slice(0, 18)} - ${formatRupiah(p2.sellingPrice)}`,
          callback_data: `prod_${p2.id}`,
        });
      }
      keyboard.push(row);
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kategori WiFi', callback_data: 'nav_cat_wifi' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // Tampilkan WiFi oleh kecepatan
  private async sendWifiByKecepatan(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const wifiList = products.filter((p: any) => p.categoryId === 'wifi');

    // Kelompokkan berdasarkan kecepatan
    const speedGroups: { label: string; filter: (p: any) => boolean }[] = [
      { label: '1 Mbps', filter: (p) => (p.name || '').toLowerCase().includes('1 mbps') || (p.name || '').toLowerCase().includes('1mbps') },
      { label: '5 Mbps', filter: (p) => (p.name || '').toLowerCase().includes('5 mbps') || (p.name || '').toLowerCase().includes('5mbps') },
      { label: '10 Mbps', filter: (p) => (p.name || '').toLowerCase().includes('10 mbps') || (p.name || '').toLowerCase().includes('10mbps') },
      { label: 'Unlimited', filter: (p) => (p.name || '').toLowerCase().includes('unlimited') || (p.name || '').toLowerCase().includes('tanpa batas') },
    ];

    const text =
      `🚀 <b>Voucher WiFi By Kecepatan</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Pilih kecepatan:\n\n` +
      speedGroups.map((g, i) => `  ${i + 1}. ${g.label}`).join('\n') + '\n';

    const keyboard: any[][] = [];
    for (const g of speedGroups) {
      const items = wifiList.filter(g.filter);
      if (items.length > 0) {
        keyboard.push([{
          text: `${g.label} (${items.length})`,
          callback_data: `wifi_speed_${g.label.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        }]);
      }
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kategori WiFi', callback_data: 'nav_cat_wifi' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // Semua voucher WiFi
  private async sendWifiAll(chatId: string | number, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const wifiList = products.filter((p: any) => p.categoryId === 'wifi');

    const text =
      `📦 <b>Semua Voucher WiFi</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${wifiList.length} paket tersedia:\n\n` +
      wifiList.slice(0, 15).map((p: any, i: number) =>
        `${i + 1}. <b>${p.name}</b> - ${formatRupiah(p.sellingPrice)}` +
        (p.duration ? ` (${p.duration})` : '') +
        (p.stock !== undefined && p.stock > 0 ? ` ✅` : ` ❌`)
      ).join('\n');

    const keyboard: any[][] = [];
    for (let i = 0; i < Math.min(wifiList.length, 16); i += 2) {
      const row: any[] = [];
      const p1 = wifiList[i];
      row.push({
        text: `${p1.name.slice(0, 18)} ${formatRupiah(p1.sellingPrice)}`,
        callback_data: `prod_${p1.id}`,
      });
      if (wifiList[i + 1]) {
        const p2 = wifiList[i + 1];
        row.push({
          text: `${p2.name.slice(0, 18)} ${formatRupiah(p2.sellingPrice)}`,
          callback_data: `prod_${p2.id}`,
        });
      }
      keyboard.push(row);
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kategori WiFi', callback_data: 'nav_cat_wifi' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // DAFTAR NOMINAL SESUAI PROVIDER (GAME / PULSA)
  // ─────────────────────────────────────────────────────────────
  private async sendProductListByProvider(chatId: string | number, messageId: number, category: string, provider: string) {
    const products = await this.getWebsiteProducts();
    const filtered = products.filter((p: any) => {
      const matchCat = category === 'game' ? p.categoryId === 'game' : p.categoryId === 'pulsa' || p.categoryId === 'kuota';
      const matchProv = (p.provider || '').toLowerCase().includes(provider.toLowerCase()) || (p.name || '').toLowerCase().includes(provider.toLowerCase());
      return matchCat && matchProv;
    });

    const text =
      `📦 <b>Pilihan Nominal & Paket ${provider}</b>\n\n` +
      `Pilih paket yang ingin dibeli:`;

    const keyboard: any[][] = [];

    // Tampilkan hingga 12 produk teratas
    const displayItems = filtered.slice(0, 12);

    if (displayItems.length === 0) {
      keyboard.push([{ text: '❌ Produk sedang kosong/maintenance', callback_data: 'nav_home' }]);
    } else {
      for (const item of displayItems) {
        keyboard.push([
          {
            text: `${item.name} • ${formatRupiah(item.sellingPrice)}`,
            callback_data: `prod_${item.id}`,
          },
        ]);
      }
    }

    keyboard.push([{ text: '◀️ Kembali', callback_data: category === 'game' ? 'nav_cat_game' : 'nav_cat_pulsa' }]);

    await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
  }

  // ─────────────────────────────────────────────────────────────
  // PEMILIHAN PRODUK & INSTRUKSI TARGET
  // ─────────────────────────────────────────────────────────────
  /** Produk manual (WiFi / Premium stok admin) harus melewati validasi yang sama dengan website. */
  private isManualStockProduct(p: any): boolean {
    const cat = String(p?.categoryId || '').toLowerCase();
    return ['wifi', 'premium'].includes(cat) && !p?.isDigiflazzSynced && !p?.sellerName && !p?.providerProductId && !p?.providerServiceId;
  }

  private async handleProductSelection(chatId: string | number, productIdRaw: string) {
    const [productId, variantId] = String(productIdRaw).split('~');
    const products = await this.getWebsiteProducts();
    const product = products.find((p: any) => p.id === productId);

    if (product && this.isManualStockProduct(product)) {
      const variants = (Array.isArray(product.variants) ? product.variants : []).filter((v: any) => v.isActive !== false);
      if (variants.length && !variantId) {
        const keyboard = variants.slice(0, 12).map((v: any) => {
          const stok = Array.isArray(v.voucherCodes) ? v.voucherCodes.filter((c: any) => typeof c === 'string' && c.trim()).length : 0;
          return [{ text: `${v.name} - ${formatRupiah(Number(v.sellingPrice || 0))} ${stok > 0 ? `(Stok ${stok})` : '(Habis)'}`, callback_data: `prod_${product.id}~${v.id}`.slice(0, 64) }];
        });
        keyboard.push([{ text: '◀️ Kembali', callback_data: String(product.categoryId).toLowerCase() === 'wifi' ? 'nav_cat_wifi' : 'nav_cat_premium' }]);
        await this.sendMessage(chatId, `🧾 <b>${product.name}</b>\n\nSilakan pilih paket:`, { reply_markup: { inline_keyboard: keyboard } });
        return;
      }
      try {
        const resolved = resolveManualCheckout(product, variantId || undefined);
        this.sessions.set(String(chatId), {
          step: 'AWAITING_TARGET', productId: product.id, variantId: resolved.variantId,
          productName: resolved.product.name, price: resolved.product.sellingPrice,
          category: product.categoryId, provider: product.provider, updatedAt: Date.now(),
        });
        const isWifi = String(product.categoryId).toLowerCase() === 'wifi';
        await this.sendMessage(chatId,
          `🛒 <b>KONFIRMASI PEMBELIAN</b>\n━━━━━━━━━━━━━━━━━━━━━\n` +
          `📦 Produk: <b>${resolved.product.name}</b>\n💰 Harga: <b>${formatRupiah(resolved.product.sellingPrice)}</b>\n` +
          `📦 Stok: ${resolved.product.stock}\n━━━━━━━━━━━━━━━━━━━━━\n\n` +
          (isWifi
            ? `Ketik <b>Nomor WhatsApp</b> Anda (kode voucher dikirim otomatis di chat ini setelah lunas):\nContoh: <code>081234567890</code>`
            : `Ketik <b>Email atau WhatsApp</b> untuk menerima detail akun:\nContoh: <code>user@gmail.com</code>`),
          { reply_markup: { inline_keyboard: [[{ text: '❌ Batalkan', callback_data: 'cancel_buy' }]] } });
      } catch (e: any) {
        await this.sendMessage(chatId, `⚠️ ${e?.message || 'Produk tidak tersedia.'}`, {
          reply_markup: { inline_keyboard: [[{ text: '🛍️ Pilih Produk Lain', callback_data: 'nav_home' }]] },
        });
      }
      return;
    }

    if (!product) {
      await this.sendMessage(chatId, '❌ Produk tidak ditemukan atau telah dinonaktifkan.');
      return;
    }

    // Cek Stok
    const isAvailable = product.isActive !== false && (product.stock === undefined || product.stock > 0 || product.unlimitedStock);
    if (!isAvailable) {
      await this.sendMessage(chatId, `⚠️ <b>Stok Habis</b>\n\nMaaf, produk <b>${product.name}</b> saat ini sedang kosong dari server supplier. Silakan pilih produk lainnya.`, {
        reply_markup: {
          inline_keyboard: [[{ text: '🛍️ Pilih Produk Lain', callback_data: 'nav_home' }]],
        },
      });
      return;
    }

    // Set user session to awaiting destination
    this.sessions.set(String(chatId), {
      step: 'AWAITING_TARGET',
      productId: product.id,
      productName: product.name,
      price: product.sellingPrice,
      category: product.categoryId,
      provider: product.provider,
      updatedAt: Date.now(),
    });

    // Sesuaikan instruksi sesuai kategori
    let instruction = 'Ketik <b>Nomor HP / Akun Tujuan</b> Anda:';
    let example = 'Contoh: <code>081234567890</code>';

    const cat = (product.categoryId || '').toLowerCase();
    const prov = (product.provider || '').toLowerCase();

    if (cat === 'game' || prov.includes('mobile legends')) {
      if (prov.includes('mobile legends') || product.name.toLowerCase().includes('mobile legends')) {
        instruction = 'Ketik <b>User ID & Zone ID</b> Mobile Legends Anda:';
        example = 'Contoh: <code>12345678 2020</code>';
      } else if (prov.includes('free fire')) {
        instruction = 'Ketik <b>Player ID</b> Free Fire Anda:';
        example = 'Contoh: <code>1234567890</code>';
      } else if (prov.includes('valorant')) {
        instruction = 'Ketik <b>Riot ID & Tagline</b> Anda:';
        example = 'Contoh: <code>PlayerName#1234</code>';
      } else {
        instruction = 'Ketik <b>ID Akun Game / Server</b> Anda:';
        example = 'Contoh: <code>123456789</code>';
      }
    } else if (cat === 'premium') {
      instruction = 'Ketik <b>Email atau WhatsApp</b> untuk menerima detail akun:';
      example = 'Contoh: <code>user@gmail.com</code> atau <code>08123456789</code>';
    } else if (cat === 'pln') {
      instruction = 'Ketik <b>Nomor Meter / ID Pelanggan PLN</b> Anda:';
      example = 'Contoh: <code>14123456789</code>';
    }

    const text =
      `🛒 <b>KONFIRMASI PEMBELIAN</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `• Produk: <b>${product.name}</b>\n` +
      `• Provider: <b>${product.provider || 'Resmi'}</b>\n` +
      `• Harga: <b>${formatRupiah(product.sellingPrice)}</b>\n` +
      `• Garansi: <b>100% Legal & Cepat</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `✏️ ${instruction}\n` +
      `${example}\n\n` +
      `<i>Balas chat ini langsung dengan data tujuan Anda.</i>`;

    await this.sendMessage(chatId, text, {
      reply_markup: {
        inline_keyboard: [[{ text: '❌ Batalkan', callback_data: 'cancel_buy' }]],
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // KONFIRMASI & PEMBUATAN ORDER DARI CHAT TELEGRAM
  // ─────────────────────────────────────────────────────────────
  private async handleTargetInput(chatId: string | number, targetText: string, session: UserShoppingSession, _from: any) {
    const cleanTarget = String(targetText || '').trim();
    if (!cleanTarget || cleanTarget.length < 3 || cleanTarget.includes('\n') || cleanTarget.startsWith('/') || cleanTarget.length > 40) {
      await this.sendMessage(chatId, '⚠️ Data tujuan tidak valid. Silakan masukkan nomor/ID tujuan yang benar.');
      return;
    }

    const products = await this.getWebsiteProducts();
    const product = products.find((p: any) => p.id === session.productId);

    if (!product) {
      this.sessions.delete(String(chatId));
      await this.sendMessage(chatId, '❌ Produk tidak ditemukan. Silakan pilih kembali dari menu.', {
        reply_markup: { inline_keyboard: [[{ text: '🛍️ Menu Utama', callback_data: 'nav_home' }]] },
      });
      return;
    }

    let productName = product.name;
    let totalAmount = Number(product.sellingPrice || 0);
    if (this.isManualStockProduct(product)) {
      try {
        const resolved = resolveManualCheckout(product, session.variantId);
        productName = resolved.product.name;
        totalAmount = Number(resolved.product.sellingPrice);
      } catch (e: any) {
        this.sessions.delete(String(chatId));
        await this.sendMessage(chatId, `⚠️ ${e?.message || 'Produk tidak tersedia.'}`);
        return;
      }
    }

    const token = crypto.randomBytes(4).toString('hex');
    await this.saveSession(chatId, {
      ...session,
      step: 'AWAITING_CONFIRMATION',
      pendingTarget: cleanTarget,
      pendingConfirmToken: token,
      updatedAt: Date.now(),
    });

    await this.sendMessage(
      chatId,
      `🧾 <b>KONFIRMASI DATA PESANAN</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `📦 Produk: <b>${productName}</b>\n` +
      `🎯 Tujuan: <code>${cleanTarget}</code>\n` +
      `💰 Total: <b>${formatRupiah(totalAmount)}</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `Tekan tombol <b>Ya, Buat Pesanan</b> untuk menerbitkan QRIS pembayaran.`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Ya, Buat Pesanan', callback_data: `confirm_buy_${token}` }],
            [{ text: '❌ Batalkan', callback_data: 'cancel_buy' }],
          ],
        },
      }
    );
  }

  private async executeConfirmedOrder(chatId: string | number, targetText: string, session: UserShoppingSession, from: any) {
    if (!targetText || targetText.length < 3) {
      await this.sendMessage(chatId, '⚠️ Data tujuan terlalu pendek. Silakan masukkan data tujuan yang benar.');
      return;
    }

    const products = await this.getWebsiteProducts();
    const product = products.find((p: any) => p.id === session.productId);

    if (!product) {
      this.sessions.delete(String(chatId));
      await this.sendMessage(chatId, '❌ Produk tidak ditemukan. Silakan pilih kembali dari menu.', {
        reply_markup: { inline_keyboard: [[{ text: '🛍️ Menu Utama', callback_data: 'nav_home' }]] },
      });
      return;
    }

    // Reset status sesi
    this.sessions.set(String(chatId), { step: 'IDLE', updatedAt: Date.now() });

    await this.sendMessage(chatId, '⏳ <i>Membuat pesanan & menerbitkan QRIS resmi... Mohon tunggu 1-2 detik...</i>');

    try {
      const invoiceNumber = `INV/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}/WD/${Math.floor(1000 + Math.random() * 9000)}`;
      const orderId = `ord_tg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      // Harga selalu dari katalog admin (server), bukan dari supplier/klien.
      let productName = product.name;
      let variantId: string | undefined;
      let totalAmount = Number(product.sellingPrice || 0);
      if (this.isManualStockProduct(product)) {
        const resolved = resolveManualCheckout(product, session.variantId); // validasi stok & varian ulang
        productName = resolved.product.name;
        variantId = resolved.variantId;
        totalAmount = Number(resolved.product.sellingPrice);
      }
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) throw new Error('Harga produk belum diatur admin');

      // Buat reservation di database
      const orderRecord = {
        id: orderId,
        invoiceNumber,
        userId: `tg_${from.id || chatId}`,
        guestAccessToken: `gst_tg_${crypto.randomBytes(16).toString('hex')}`,
        productId: product.id,
        ...(variantId ? { variantId } : {}),
        productName,
        items: [{ productId: product.id, ...(variantId ? { variantId } : {}), productName, quantity: 1, price: totalAmount, category: product.categoryId }],
        targetDestination: targetText.trim(),
        customerName: from.first_name || 'Member Telegram',
        customerPhone: targetText.replace(/[^0-9]/g, '') || '',
        customerEmail: targetText.includes('@') ? targetText.trim() : '',
        category: product.categoryId || 'GAME',
        subtotal: totalAmount,
        adminFee: 0,
        discount: 0,
        totalAmount,
        promoCode: '',
        deliveryMethod: product.deliveryMethod || 'AUTOMATIC',
        paymentStatus: 'UNPAID',
        fulfillmentStatus: 'NOT_STARTED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        metadata: {
          source: 'telegram_bot',
          telegramChatId: String(chatId),
          telegramUsername: from.username ? `@${from.username}` : '',
          buyerName: from.first_name || 'Pembeli Telegram',
        },
      };

      // Simpan ke MongoDB kanonis
      const reserved: any = await mongoDbService.createOrder(orderRecord);
      if (reserved && reserved.success === false) throw new Error('Database pesanan tidak tersedia');
      // Supabase hanya cermin opsional; MongoDB adalah database utama.
      await supabaseService.saveOrder(orderRecord, true).catch((e: any) => console.warn('[Supabase mirror] dilewati:', e?.message));

      // Buat Payment Session QRIS
      const activeGateway = detectActiveGateway();
      const paymentResult = await createPaymentSession({
        orderId: invoiceNumber,
        grossAmount: totalAmount,
        customerName: from.first_name || 'Member Telegram',
        customerPhone: targetText.replace(/[^0-9]/g, '') || '',
        preferredGateway: activeGateway,
        paymentMethod: 'qris',
        items: [{ id: product.id, name: productName, price: totalAmount, quantity: 1 }],
      });

      const qrString = paymentResult.qrString || (paymentResult as any).qr_string || '';
      const qrImage = paymentResult.qrImage || '';
      const finalAmount = paymentResult.totalPayment || totalAmount;
      const updatedOrder = {
        ...orderRecord,
        totalAmount: finalAmount,
        qrString,
        qrImage,
        paymentGatewayProvider: paymentResult.gateway || activeGateway,
        paymentToken: paymentResult.token,
        gatewayRefId: paymentResult.token,
      };
      await mongoDbService.saveOrder({
        id: orderRecord.id,
        totalAmount: finalAmount,
        qrString,
        qrImage,
        paymentGatewayProvider: paymentResult.gateway || activeGateway,
        paymentToken: paymentResult.token,
        gatewayRefId: paymentResult.token,
      }).catch(() => {});

      const invoiceCaption =
        `🧾 <b>INVOICE PEMBAYARAN WAYAHEDIGITAL</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `No. Invoice: <code>${invoiceNumber}</code>\n` +
        `Layanan: <b>${productName}</b>\n` +
        `Tujuan: <code>${targetText}</code>\n` +
        `Total Bayar: <b>${formatRupiah(finalAmount)}</b>\n` +
        `Metode: <b>QRIS Realtime (Semua E-Wallet/Bank)</b>\n` +
        `Batas Waktu: <b>15 Menit</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n\n` +
        `📲 Scan QRIS di atas dengan DANA, GoPay, OVO, ShopeePay, atau m-Banking.`;

      const actionButtons = [
        [{ text: '🔄 Cek Status Pembayaran', callback_data: `chk_${invoiceNumber}` }],
        [
          { text: '❌ Batalkan Pesanan', callback_data: `cancel_${invoiceNumber}` },
          { text: '🏠 Menu Utama', callback_data: 'nav_home' },
        ],
      ];

      let qrisSent: any = null;
      // Buat atau kirim gambar QRIS (support qrString lokal maupun qrImage data URL / URL dari KlikQRIS)
      if (qrString) {
        await this.sendChatAction(chatId, 'upload_photo');
        const qrisPng = await renderInvoiceImage(updatedOrder, {
          variant: 'qris',
          audience: 'buyer',
          botUsername: this.config.botUsername,
          qrString,
        }).catch(() => null);
        if (qrisPng) {
          qrisSent = await this.sendPhotoBuffer(chatId, qrisPng, `QRIS-${invoiceNumber}.png`, invoiceCaption, {
            reply_markup: { inline_keyboard: actionButtons },
            disable_notification: false,
          });
        } else {
          qrisSent = await this.sendMessage(chatId, invoiceCaption, { reply_markup: { inline_keyboard: actionButtons } });
        }
      } else if (qrImage) {
        await this.sendChatAction(chatId, 'upload_photo');
        let qrBuf: Buffer | null = null;
        if (qrImage.startsWith('data:image/')) {
          const base64Part = qrImage.split(',')[1] || '';
          if (base64Part) qrBuf = Buffer.from(base64Part, 'base64');
        } else if (qrImage.startsWith('http')) {
          const resp = await fetch(qrImage).catch(() => null);
          if (resp && resp.ok) {
            qrBuf = Buffer.from(await resp.arrayBuffer());
          }
        }
        if (qrBuf) {
          qrisSent = await this.sendPhotoBuffer(chatId, qrBuf, `QRIS-${invoiceNumber}.png`, invoiceCaption, {
            reply_markup: { inline_keyboard: actionButtons },
            disable_notification: false,
          });
        } else {
          qrisSent = await this.sendMessage(chatId, invoiceCaption, { reply_markup: { inline_keyboard: actionButtons } });
        }
      } else {
        qrisSent = await this.sendMessage(chatId, invoiceCaption, { reply_markup: { inline_keyboard: actionButtons } });
      }

      // Simpan ID pesan QRIS agar bisa dihapus saat pesanan dibatalkan / kedaluwarsa.
      const qrisMessageId = qrisSent?.result?.message_id;
      if (qrisMessageId) {
        await mongoDbService.saveOrder({
          id: orderRecord.id,
          metadata: { ...orderRecord.metadata, telegramQrisChatId: String(chatId), telegramQrisMessageId: qrisMessageId },
        }).catch(() => {});
      }

      // Notifikasi ke Admin jika alert diaktifkan
      if (this.config.alertsEnabled && this.config.chatId) {
        const adminAlert =
          `🔔 <b>ORDER BARU VIA TELEGRAM BOT!</b>\n` +
          `• Invoice: <code>${invoiceNumber}</code>\n` +
          `• Produk: <b>${productName}</b>\n` +
          `• Tujuan: <code>${targetText}</code>\n` +
          `• Total: <b>${formatRupiah(totalAmount)}</b>\n` +
          `• Pembeli: ${from.first_name || ''} (@${from.username || '-'})`;
        await this.sendMessage(this.config.chatId, adminAlert);
      }
    } catch (err: any) {
      console.error('[TelegramBot] Gagal membuat pesanan:', err?.message || err);
      // Pesanan yang QRIS-nya gagal dibuat tidak boleh menggantung.
      try {
        const st = await mongoDbService.getAllState();
        const mine = (Array.isArray(st?.orders) ? st.orders : []).find((o: any) =>
          o.userId === `tg_${from.id || chatId}` && o.paymentStatus === 'UNPAID' && !o.paymentToken &&
          Date.now() - new Date(o.createdAt || 0).getTime() < 2 * 60 * 1000);
        if (mine) await mongoDbService.saveOrder({ id: mine.id, paymentStatus: 'EXPIRED', fulfillmentStatus: 'CANCELED', errorReason: String(err?.message || 'QRIS gagal dibuat'), updatedAt: new Date().toISOString() });
      } catch (_) {}
      await this.sendMessage(chatId, `❌ Gagal membuat pesanan: ${err.message || 'Terjadi kesalahan sistem'}. Silakan coba lagi.`, {
        reply_markup: { inline_keyboard: [[{ text: '🛍️ Menu Utama', callback_data: 'nav_home' }]] },
      });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // CEK STATUS PESANAN REALTIME
  // ─────────────────────────────────────────────────────────────
  public async handleCheckOrder(chatId: string | number, invoiceNumber: string, callbackQueryId?: string) {
    if (!invoiceNumber || invoiceNumber.length < 5) {
      await this.sendMessage(chatId, '⚠️ Nomor invoice tidak valid.');
      return;
    }

    try {
      const state = await mongoDbService.getAllState();
      const orders = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
      const order = orders.find((o: any) =>
        String(o.invoiceNumber).toUpperCase() === invoiceNumber.toUpperCase().trim() ||
        String(o.id).toUpperCase() === invoiceNumber.toUpperCase().trim()
      );

      if (!order) {
        if (callbackQueryId) {
          await this.answerCallbackQuery(callbackQueryId, 'Pesanan belum ditemukan di sistem.', true);
        }
        await this.sendMessage(chatId, `❌ Pesanan dengan invoice <code>${invoiceNumber}</code> tidak ditemukan di sistem.`);
        return;
      }

      const isPaid = order.paymentStatus === 'PAID';
      const isSuccess = order.fulfillmentStatus === 'SUCCESS';
      const isFailed = order.paymentStatus === 'FAILED' || order.fulfillmentStatus === 'FAILED';

      if (isPaid || isSuccess) {
        if (callbackQueryId) {
          await this.answerCallbackQuery(callbackQueryId, 'Pembayaran berhasil dikonfirmasi! ✅', false);
        }

        const snText = order.serialNumber ? `\n• <b>Serial Number (SN):</b>\n<code>${order.serialNumber}</code>` : '';
        const voucherText = order.voucherCode ? `\n• <b>Kode Voucher / Akun:</b>\n<code>${order.voucherCode}</code>` : '';

        const text =
          `✅ <b>STATUS PESANAN: PEMBAYARAN LUNAS</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━\n` +
          `No. Invoice: <code>${order.invoiceNumber}</code>\n` +
          `Layanan: <b>${order.category || 'Produk Digital'}</b>\n` +
          `Tujuan: <code>${order.targetDestination}</code>\n` +
          `Total Bayar: <b>${formatRupiah(order.totalAmount)}</b>\n` +
          `Status Pengiriman: <b>${isSuccess ? '✅ SUKSES SELESAI' : '⚡ SEDANG DIPROSES OTOMATIS'}</b>` +
          snText +
          voucherText +
          `\n━━━━━━━━━━━━━━━━━━━━━\n\n` +
          `<i>Terima kasih telah berbelanja di WayaheDigital! Transaksi Anda telah tercatat resmi.</i>`;

        await this.sendMessage(chatId, text, {
          reply_markup: {
            inline_keyboard: [[{ text: '🛍️ Belanja Lagi', callback_data: 'nav_home' }]],
          },
        });
        return;
      }

      if (isFailed) {
        if (callbackQueryId) {
          await this.answerCallbackQuery(callbackQueryId, 'Status pesanan dibatalkan atau gagal.', true);
        }
        await this.sendMessage(chatId, `❌ <b>Pesanan Dibatalkan / Gagal</b>\n\nInvoice <code>${order.invoiceNumber}</code> berstatus gagal atau kedaluwarsa.`);
        return;
      }

      // Masih UNPAID / PENDING
      if (callbackQueryId) {
        await this.answerCallbackQuery(callbackQueryId, '⏳ Pembayaran belum terdeteksi. Silakan scan QRIS untuk menyelesaikan.', true);
      } else {
        await this.sendMessage(
          chatId,
          `⏳ <b>PESANAN BELUM DIBAYAR</b>\n\n` +
          `Invoice: <code>${order.invoiceNumber}</code>\n` +
          `Total: <b>${formatRupiah(order.totalAmount)}</b>\n` +
          `Status: <i>Menunggu Pembayaran QRIS</i>\n\n` +
          `Silakan selesaikan pembayaran sesuai nominal yang tertera.`,
          {
            reply_markup: {
              inline_keyboard: [
                [{ text: '🔄 Cek Lagi', callback_data: `chk_${order.invoiceNumber}` }],
                [{ text: '🏠 Menu Utama', callback_data: 'nav_home' }],
              ],
            },
          }
        );
      }
    } catch (err: any) {
      console.error('[TelegramBot] Gagal cek status pesanan:', err);
      await this.sendMessage(chatId, '❌ Terjadi kendala saat memeriksa pesanan.');
    }
  }

  // ─────────────────────────────────────────────────────────────
  // NOTIFIKASI KETIKA ORDER DIBAYAR (TRIGGERED DARI WEBHOOK PEMBAYARAN)
  // ─────────────────────────────────────────────────────────────
  private registerOrderEventListeners() {
    if (this.listenersRegistered) return;
    this.listenersRegistered = true;

    orderEvents.on('PAYMENT_PAID', (order: any) => {
      this.handleOrderPaidEvent(order).catch((e) => console.warn('[TelegramBot PAYMENT_PAID]', e?.message));
    });
    orderEvents.on('FULFILLMENT_SUCCESS', (order: any) => {
      this.handleOrderSuccessEvent(order).catch((e) => console.warn('[TelegramBot FULFILLMENT_SUCCESS]', e?.message));
    });
    orderEvents.on('FULFILLMENT_FAILED', (order: any) => {
      this.handleOrderFailedEvent(order).catch((e) => console.warn('[TelegramBot FULFILLMENT_FAILED]', e?.message));
    });
    orderEvents.on('MANUAL_REVIEW', (order: any) => {
      this.handleOrderFailedEvent(order).catch((e) => console.warn('[TelegramBot MANUAL_REVIEW]', e?.message));
    });
    orderEvents.on('PAYMENT_EXPIRED', (order: any) => {
      this.handleOrderExpiredEvent(order).catch((e) => console.warn('[TelegramBot PAYMENT_EXPIRED]', e?.message));
    });
  }

  private async resolveBuyerTelegramChatId(order: any): Promise<string | null> {
    if (order?.metadata?.telegramChatId) return String(order.metadata.telegramChatId);
    // QRIS payment menyimpan chatId sebagai telegramQrisChatId
    if (order?.metadata?.telegramQrisChatId) return String(order.metadata.telegramQrisChatId);
    if (order?.userId) {
      try {
        const state = await mongoDbService.getAllState();
        const links = Array.isArray((state as any)?.telegram_links) ? (state as any).telegram_links : [];
        const match = links.find((l: any) => l.userId === order.userId);
        if (match?.telegramChatId) return String(match.telegramChatId);
      } catch {}
    }
    return null;
  }

  private async handleOrderPaidEvent(order: any) {
    if (!order || !this.isConfigured()) return;
    const buyerChatId = await this.resolveBuyerTelegramChatId(order);
    const firstItem = Array.isArray(order.items) && order.items[0];
    const prodName = order.productName || firstItem?.productName || 'Produk Digital';

    if (buyerChatId) {
      const caption =
        `✅ <b>STATUS: PEMBAYARAN LUNAS</b>\n` +
        `✅ <b>PEMBAYARAN DITERIMA (LUNAS)!</b>\n` +
        `Invoice: <code>${order.invoiceNumber}</code>\n` +
        `Produk: <b>${prodName}</b>\n` +
        `Tujuan: <code>${order.targetDestination}</code>\n` +
        `Total: <b>${formatRupiah(order.totalAmount)}</b>\n\n` +
        `⏳ Pesanan sedang diproses otomatis ke server supplier…`;
      const png = await renderInvoiceImage(order, { variant: 'paid', audience: 'buyer', botUsername: this.config.botUsername }).catch(() => null);
      if (png) {
        await this.sendPhotoBuffer(buyerChatId, png, `LUNAS-${order.invoiceNumber}.png`, caption, { disable_notification: false });
      } else {
        await this.sendMessage(buyerChatId, caption, { disable_notification: false });
      }
    }

    // Hapus QRIS message otomatis setelah pembayaran berhasil
    if (order?.metadata?.telegramQrisChatId && order?.metadata?.telegramQrisMessageId) {
      const qrisChatId = String(order.metadata.telegramQrisChatId);
      const qrisMsgId = Number(order.metadata.telegramQrisMessageId);
      if (qrisMsgId > 0) {
        await this.deleteMessage(qrisChatId, qrisMsgId).catch(() => {});
      }
    }

    if (this.config.alertsEnabled && this.config.chatId) {
      const adminMsg =
        `💰 <b>PEMBAYARAN MASUK (QRIS LUNAS)</b>\n` +
        `• Invoice: <code>${order.invoiceNumber}</code>\n` +
        `• Produk: <b>${prodName}</b>\n` +
        `• Pelanggan: <b>${order.customerName || 'Tamu'}</b>\n` +
        `• Tujuan: <code>${order.targetDestination}</code>\n` +
        `• Total: <b>${formatRupiah(order.totalAmount)}</b>`;
      await this.sendMessage(this.config.chatId, adminMsg, { disable_notification: false });
    }

    const chId = this.config.notifyChannelId || this.config.requiredChannel;
    if (chId && this.config.notifyChannelPaid !== false) {
      const pubPng = await renderInvoiceImage(order, { variant: 'paid', audience: 'public', botUsername: this.config.botUsername }).catch(() => null);
      const chCaption =
        `💳 <b>Transaksi Baru Lunas!</b>\n` +
        `👤 Pelanggan: <b>${order.customerName || 'Tamu'}</b>\n` +
        `📞 Nomor: <code>${order.targetDestination}</code>\n` +
        `📦 Produk: <b>${prodName}</b>\n` +
        `💰 Total: <b>${formatRupiah(order.totalAmount)}</b>`;
      if (pubPng) {
        await this.sendPhotoBuffer(chId, pubPng, 'transaksi-lunas.png', chCaption);
      }
    }
  }

  private async handleOrderSuccessEvent(order: any) {
    if (!order || !this.isConfigured()) return;
    const buyerChatId = await this.resolveBuyerTelegramChatId(order);
    const firstItem = Array.isArray(order.items) && order.items[0];
    const prodName = order.productName || firstItem?.productName || 'Produk Digital';
    const sn = order.serialNumber || order.voucherCode || '';

    if (buyerChatId) {
      const snBlock = sn ? `\n🔑 <b>SN / Kode:</b> <code>${sn}</code>\n` : '';
      const caption =
        `✅ <b>STATUS: PESANAN SUDAH LUNAS & DIPROSES</b>\n` +
        `🎉 <b>TRANSAKSI SUKSES!</b>\n` +
        `Invoice: <code>${order.invoiceNumber}</code>\n` +
        `Produk: <b>${prodName}</b>\n` +
        `Tujuan: <code>${order.targetDestination}</code>` +
        snBlock +
        `\nTerima kasih telah berbelanja di WayaheDigital!`;
      const kb = {
        inline_keyboard: [
          [
            { text: '🔁 Beli Lagi', callback_data: `prod_${order.productId || ''}` },
            { text: '🛍️ Menu', callback_data: 'nav_home' },
          ],
        ],
      };
      const png = await renderInvoiceImage(order, { variant: 'success', audience: 'buyer', botUsername: this.config.botUsername }).catch(() => null);
      if (png) {
        await this.sendPhotoBuffer(buyerChatId, png, `SUKSES-${order.invoiceNumber}.png`, caption, { reply_markup: kb, disable_notification: false });
      } else {
        await this.sendMessage(buyerChatId, caption, { reply_markup: kb, disable_notification: false });
      }
    }

    if (this.config.alertsEnabled && this.config.chatId) {
      const adminMsg =
        `✅ <b>ORDER SUKSES TERKIRIM</b>\n` +
        `• Invoice: <code>${order.invoiceNumber}</code>\n` +
        `• Produk: <b>${prodName}</b>\n` +
        `• Tujuan: <code>${order.targetDestination}</code>\n` +
        (sn ? `• SN/Kode: <code>${sn}</code>\n` : '') +
        `• Total: <b>${formatRupiah(order.totalAmount)}</b>`;
      await this.sendMessage(this.config.chatId, adminMsg, { disable_notification: false });
    }

    const chId = this.config.notifyChannelId || this.config.requiredChannel;
    if (chId && this.config.notifyChannelSuccess !== false) {
      const pubPng = await renderInvoiceImage(order, { variant: 'success', audience: 'public', botUsername: this.config.botUsername }).catch(() => null);
      const chCaption =
        `✅ <b>Transaksi Sukses Terkirim!</b>\n` +
        `👤 Pelanggan: <b>${order.customerName || 'Tamu'}</b>\n` +
        `📞 Nomor: <code>${order.targetDestination}</code>\n` +
        `📦 Produk: <b>${prodName}</b>\n` +
        `💰 Total: <b>${formatRupiah(order.totalAmount)}</b>`;
      if (pubPng) {
        await this.sendPhotoBuffer(chId, pubPng, 'transaksi-sukses.png', chCaption);
      }
    }
  }

  private async handleOrderFailedEvent(order: any) {
    if (!order || !this.isConfigured()) return;
    const buyerChatId = await this.resolveBuyerTelegramChatId(order);
    if (buyerChatId) {
      await this.sendMessage(
        buyerChatId,
        order.refundedAt && order.refundMethod === 'BALANCE'
          ? `❌ <b>Transaksi Gagal — Dana Dikembalikan</b>\nInvoice: <code>${order.invoiceNumber}</code>\nAlasan: ${order.errorReason || 'Ditolak supplier.'}\n\n💸 Dana <b>${formatRupiah(Number(order.refundAmount || order.totalAmount || 0))}</b> otomatis dikembalikan ke <b>Saldo Member</b> Anda.`
          : `⚠️ <b>Pesanan Memerlukan Perhatian</b>\nInvoice: <code>${order.invoiceNumber}</code>\nAlasan: ${order.errorReason || 'Kendala pemrosesan supplier.'}\n\nSilakan hubungi CS kami untuk tindak lanjut.`,
        { disable_notification: false }
      );
    }
    if (this.config.alertsEnabled && this.config.chatId) {
      await this.sendMessage(
        this.config.chatId,
        `❌ <b>ORDER GAGAL / MANUAL REVIEW</b>\n• Invoice: <code>${order.invoiceNumber}</code>\n• Tujuan: <code>${order.targetDestination}</code>\n• Alasan: ${order.errorReason || '-'}`,
        { disable_notification: false }
      );
    }
  }

  private async cancelTelegramOrder(chatId: string | number, invoice: string, messageId?: number) {
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {});
    const order: any = (orders as any[]).find((o: any) =>
      String(o.invoiceNumber).toUpperCase() === invoice.toUpperCase().trim() || String(o.id) === invoice.trim());
    const status = String(order?.paymentStatus || '').toUpperCase();

    if (order && (status === 'PAID' || order.fulfillmentStatus === 'SUCCESS')) {
      await this.sendMessage(chatId, `ℹ️ Invoice <code>${order.invoiceNumber}</code> sudah dibayar sehingga tidak dapat dibatalkan.`);
      return;
    }
    if (order && ['PENDING', 'UNPAID', ''].includes(status)) {
      const nowIso = new Date().toISOString();
      const notified = Array.isArray(order.notifiedEvents) ? order.notifiedEvents : [];
      await mongoDbService.saveOrder({
        id: order.id,
        paymentStatus: 'EXPIRED',
        fulfillmentStatus: 'CANCELED',
        canceledAt: nowIso,
        cancelReason: 'Dibatalkan pembeli via Telegram',
        // Cegah pesan "kedaluwarsa" dobel; pembatalan sudah dikonfirmasi di bawah.
        notifiedEvents: notified.includes('PAYMENT_EXPIRED') ? notified : [...notified, 'PAYMENT_EXPIRED'],
        updatedAt: nowIso,
      }).catch(() => {});
    }
    await this.removeQrisMessage(order, chatId, messageId);
    await this.sendMessage(chatId, `❌ <i>Pesanan${order ? ` <code>${order.invoiceNumber}</code>` : ''} dibatalkan dan QRIS sudah dihapus. Silakan pilih produk lain kapan saja dari menu.</i>`, {
      reply_markup: { inline_keyboard: [[{ text: '🛍️ Buka Menu Toko', callback_data: 'nav_home' }]] },
    });
  }

  private async handleOrderExpiredEvent(order: any) {
    if (!order || !this.isConfigured()) return;
    await this.removeQrisMessage(order);
    const buyerChatId = await this.resolveBuyerTelegramChatId(order);
    if (buyerChatId) {
      await this.sendMessage(buyerChatId, `⏰ Pembayaran untuk invoice <code>${order.invoiceNumber}</code> telah kedaluwarsa/dibatalkan.`, {
        reply_markup: { inline_keyboard: [[{ text: '🛍️ Pesan Ulang', callback_data: 'nav_home' }]] },
      });
    }
  }

  private async sendCellularProviders(chatId: string | number, kind: CellularKind, messageId?: number) {
    const state = await mongoDbService.getAllState();
    const products = Array.isArray(state?.products) ? state.products : [];
    const groups = groupCellular(products, kind);
    const kCode = kind === 'pulsa' ? 'p' : 'k';
    const title = kind === 'pulsa' ? '📱 <b>Pilih Provider Pulsa</b>' : '📶 <b>Pilih Provider Kuota</b>';

    if (groups.length === 0) {
      await this.sendMessage(chatId, `Belum ada produk ${kind} yang tersedia.`);
      return;
    }

    const emojiMap: Record<ProviderKey, string> = {
      telkomsel: '🔴', indosat: '🟡', xl: '🔵', axis: '🟣', tri: '🟠', smartfren: '⚫', byu: '🔴',
    };
    const keyboard: any[][] = [];
    for (let i = 0; i < groups.length; i += 2) {
      const row = [groups[i], groups[i + 1]].filter(Boolean).map((g) => ({
        text: `${emojiMap[g.key] || '📶'} ${g.label} (${g.activeCount})`,
        callback_data: `cl|${kCode}|${g.key}|${kind === 'pulsa' ? 'all' : ''}|1`,
      }));
      keyboard.push(row);
    }
    keyboard.push([{ text: '◀️ Kembali', callback_data: 'nav_cat_pulsa' }, { text: '🏠 Menu', callback_data: 'nav_home' }]);

    const text = `${title}\n\n💡 <i>Atau ketik langsung nomor HP (contoh: 0812…) untuk deteksi otomatis.</i>`;
    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }

  private async sendCellularRangeOrList(
    chatId: string | number,
    kind: CellularKind,
    provider: ProviderKey,
    range: string,
    page: number,
    messageId?: number
  ) {
    const kCode = kind === 'pulsa' ? 'p' : 'k';
    const provLabel = PROVIDER_LABELS[provider] || provider.toUpperCase();

    if (kind === 'kuota' && !range) {
      const keyboard = [
        [
          { text: '< 5 GB', callback_data: `cl|k|${provider}|lt5|1` },
          { text: '5–20 GB', callback_data: `cl|k|${provider}|5-20|1` },
          { text: '21–50 GB', callback_data: `cl|k|${provider}|21-50|1` },
        ],
        [
          { text: '> 50 GB', callback_data: `cl|k|${provider}|gt50|1` },
          { text: 'Unlimited', callback_data: `cl|k|${provider}|unl|1` },
          { text: 'Semua', callback_data: `cl|k|${provider}|all|1` },
        ],
        [{ text: '◀️ Pilih Provider Lain', callback_data: `cl|k|||` }],
      ];
      const text = `📶 <b>Kuota ${provLabel}</b>\nPilih rentang kuota yang diinginkan:`;
      if (messageId) await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
      else await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
      return;
    }

    const state = await mongoDbService.getAllState();
    const products = Array.isArray(state?.products) ? state.products : [];
    const groups = groupCellular(products, kind);
    const group = groups.find((g) => g.key === provider);
    const allItems = group ? filterCellularItems(group.items, { range: range || 'all' }) : [];

    const activeItems = allItems.filter((i) => i.isActive);
    const inactiveItems = allItems.filter((i) => !i.isActive);

    const perPage = 8;
    const totalPages = Math.max(1, Math.ceil(activeItems.length / perPage));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const pageItems = activeItems.slice((safePage - 1) * perPage, safePage * perPage);

    const keyboard: any[][] = pageItems.map((it) => {
      let label = '';
      if (kind === 'pulsa') {
        label = `💰 ${it.quotaLabel} — ${formatRupiah(it.price)}`;
      } else if (it.isUnlimited) {
        label = `♾️ Unlimited${it.days ? ` • ${it.days} Hari` : ''} — ${formatRupiah(it.price)}`;
      } else {
        label = `📶 ${it.quotaLabel}${it.days ? ` • ${it.days} Hari` : ''} — ${formatRupiah(it.price)}`;
      }
      return [{ text: label, callback_data: `p|${it.id}` }];
    });

    if (totalPages > 1) {
      const navRow: any[] = [];
      if (safePage > 1) navRow.push({ text: '◀️', callback_data: `cl|${kCode}|${provider}|${range}|${safePage - 1}` });
      navRow.push({ text: `${safePage}/${totalPages}`, callback_data: 'noop' });
      if (safePage < totalPages) navRow.push({ text: '▶️', callback_data: `cl|${kCode}|${provider}|${range}|${safePage + 1}` });
      keyboard.push(navRow);
    }

    keyboard.push([
      { text: '◀️ Kembali', callback_data: kind === 'kuota' ? `cl|k|${provider}||1` : `cl|${kCode}|||` },
      { text: '🏠 Menu', callback_data: 'nav_home' },
    ]);

    const rangeLabel = RANGE_OPTIONS.find((r) => r.code === range)?.label || 'Semua';
    let text =
      kind === 'pulsa'
        ? `📱 <b>Pulsa ${provLabel}</b> • Hal ${safePage}/${totalPages}`
        : `📶 <b>Kuota ${provLabel}</b> • ${rangeLabel} • Hal ${safePage}/${totalPages}`;

    if (inactiveItems.length > 0) {
      const notes = inactiveItems.slice(0, 4).map((i) => `❌ ${i.quotaLabel} (${i.statusNote || 'Gangguan'})`);
      text += `\n\n<i>Produk gangguan:</i>\n${notes.join('\n')}`;
    }

    if (messageId) await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    else await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
  }

  /** Cek kuota per provider realtime dari Digiflazz — dipanggil via /cekkuota */
  private async sendDigiflazzKuotaPerProvider(chatId: string | number): Promise<void> {
    await this.sendChatAction(chatId, 'typing');
    try {
      const priceList = await digiflazzService.fetchPriceList({ allowCache: false });
      const kuotaItems = priceList.filter((p: DigiflazzPriceListItem) =>
        String(p.category).toLowerCase() === 'kuota'
      );
      if (kuotaItems.length === 0) {
        await this.sendMessage(chatId, `📶 <b>Cek Kuota dari Digiflazz</b>\n\n❌ Saat ini tidak ada produk kuota yang tersedia dari Digiflazz.`);
        return;
      }

      // Kelompokkan per brand (provider)
      const byBrand: Record<string, DigiflazzPriceListItem[]> = {};
      for (const item of kuotaItems) {
        const brand = String(item.brand || 'Lainnya').trim() || 'Lainnya';
        if (!byBrand[brand]) byBrand[brand] = [];
        byBrand[brand].push(item);
      }

      const brandKeys = Object.keys(byBrand).sort();
      const labelMap: Record<string, string> = {
        telkomsel: 'Telkomsel', indosat: 'Indosat', xl: 'XL Axiata',
        axis: 'AXIS', tri: 'TRI', smartfren: 'Smartfren', byu: 'BYU',
      };

      const lines: string[] = [];
      for (const brand of brandKeys) {
        const items = byBrand[brand];
        const provLabel = labelMap[brand.toLowerCase()] || brand;
        lines.push(`📶 <b>${provLabel}</b>`);
        for (const item of items) {
          const stockTxt = item.unlimited_stock ? '♾️ Stok tak terbatas' :
            (typeof item.stock === 'number' && item.stock > 0 ? `✅ Stok: ${item.stock}` : '❌ Stok habis');
          const name = String(item.product_name || '').trim();
          const price = Number(item.price || 0);
          lines.push(`  • ${name} — ${formatRupiah(price)}`);
          lines.push(`    ${stockTxt}`);
        }
        lines.push('');
      }

      const text = `📶 <b>Cek Kuota dari Digiflazz</b>\n\n` +
        `<i>Data realtime • Diambil langsung dari Digiflazz</i>\n\n` +
        lines.join('\n') +
        `\n✅ <b>Cara order:</b> Ketik /kuota lalu pilih provider, atau ketik nomor HP untuk deteksi otomatis.`;

      await this.sendMessage(chatId, text);
    } catch (err: any) {
      console.error('[TelegramBot] Gagal cek kuota Digiflazz:', err);
      await this.sendMessage(chatId, `📶 <b>Cek Kuota dari Digiflazz</b>\n\n❌ Gagal mengambil data dari Digiflazz: ${err.message || 'Koneksi bermasalah'}`);
    }
  }

  private async sendProductListByCategory(chatId: string | number, cat: string) {
    const state = await mongoDbService.getAllState();
    const products = Array.isArray(state?.products) ? state.products : [];
    const list = products.filter((p: any) => String(p.categoryId || '').toLowerCase().includes(cat) && p.isActive !== false).slice(0, 10);
    if (list.length === 0) {
      await this.sendMessage(chatId, `Belum ada produk aktif untuk kategori <b>${cat.toUpperCase()}</b>.`);
      return;
    }
    const keyboard = list.map((p: any) => [{ text: `${p.name} — ${formatRupiah(p.sellingPrice)}`, callback_data: `prod_${p.id}` }]);
    keyboard.push([{ text: '🏠 Menu Utama', callback_data: 'nav_home' }]);
    await this.sendMessage(chatId, `📦 <b>Daftar Produk ${cat.toUpperCase()}</b>\nPilih produk:`, { reply_markup: { inline_keyboard: keyboard } });
  }

  private async sendUserHistory(chatId: string | number) {
    const state = await mongoDbService.getAllState();
    const orders = (Array.isArray(state?.orders) ? state.orders : [])
      .filter((o: any) => String(o.metadata?.telegramChatId || '') === String(chatId))
      .slice(0, 10);
    if (orders.length === 0) {
      await this.sendMessage(chatId, '🧾 Anda belum memiliki riwayat transaksi di bot ini.');
      return;
    }
    const lines = orders.map((o: any, i: number) => `${i + 1}. <code>${o.invoiceNumber}</code> • ${formatRupiah(o.totalAmount)} • <b>${o.fulfillmentStatus}</b>`);
    await this.sendMessage(chatId, `🧾 <b>10 Transaksi Terakhir</b>\n\n${lines.join('\n')}`);
  }

  private async sendUserFavorites(chatId: string | number) {
    const state = await mongoDbService.getAllState();
    const favs = (Array.isArray((state as any)?.favorites) ? (state as any).favorites : []).filter(
      (f: any) => String(f.telegramChatId || '') === String(chatId)
    );
    if (favs.length === 0) {
      await this.sendMessage(chatId, '⭐ Belum ada nomor/ID favorit tersimpan.');
      return;
    }
    const lines = favs.slice(0, 10).map((f: any, i: number) => `${i + 1}. <b>${f.label}</b>: <code>${f.targetDestination}</code>`);
    await this.sendMessage(chatId, `⭐ <b>Favorit Anda</b>\n\n${lines.join('\n')}`);
  }

  private async sendUserProfile(chatId: string | number, from: any) {
    const state = await mongoDbService.getAllState();
    const orders = (Array.isArray(state?.orders) ? state.orders : []).filter(
      (o: any) => String(o.metadata?.telegramChatId || '') === String(chatId)
    );
    const successCount = orders.filter((o: any) => o.fulfillmentStatus === 'SUCCESS').length;
    await this.sendMessage(
      chatId,
      `👤 <b>Profil Pelanggan</b>\n• Nama: <b>${from.first_name || 'Pelanggan'}</b>\n• ID Telegram: <code>${chatId}</code>\n• Total Order: <b>${orders.length}</b> (${successCount} sukses)`
    );
  }

  private async sendActivePromos(chatId: string | number) {
    const state = await mongoDbService.getAllState();
    const promos = (Array.isArray(state?.promos) ? state.promos : []).filter((p: any) => p.isActive);
    if (promos.length === 0) {
      await this.sendMessage(chatId, '🔥 Belum ada kode promo aktif saat ini.');
      return;
    }
    const lines = promos.slice(0, 8).map((p: any) => `• <code>${p.code}</code> — Diskon ${formatRupiah(p.discountAmount || 0)}`);
    await this.sendMessage(chatId, `🔥 <b>Promo Aktif</b>\n\n${lines.join('\n')}`);
  }

  private async sendAdminStats(chatId: string | number) {
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const paid = orders.filter((o: any) => o.paymentStatus === 'PAID');
    const revenue = paid.reduce((acc: number, o: any) => acc + Number(o.totalAmount || 0), 0);
    await this.sendMessage(
      chatId,
      `📊 <b>Statistik Toko</b>\n• Total Order: <b>${orders.length}</b>\n• Order Lunas: <b>${paid.length}</b>\n• Omzet Lunas: <b>${formatRupiah(revenue)}</b>`
    );
  }

  private async handleAccountLink(chatId: string | number, token: string, from: any) {
    try {
      const state = await mongoDbService.getAllState();
      const pending = Array.isArray((state as any)?.telegram_link_tokens) ? (state as any).telegram_link_tokens : [];
      const match = pending.find((t: any) => t.token === token && Number(t.expiresAt) > Date.now() && !t.used);
      if (!match) {
        await this.sendMessage(chatId, '❌ Token penautan tidak valid atau sudah kedaluwarsa (maks 10 menit).');
        return;
      }
      match.used = true;
      await mongoDbService.syncEntity('telegram_link_tokens', pending);
      const links = Array.isArray((state as any)?.telegram_links) ? (state as any).telegram_links : [];
      const filtered = links.filter((l: any) => l.userId !== match.userId);
      filtered.push({
        userId: match.userId,
        telegramChatId: String(chatId),
        telegramUsername: from.username || '',
        linkedAt: new Date().toISOString(),
      });
      await mongoDbService.syncEntity('telegram_links', filtered);
      await this.sendMessage(chatId, '✅ <b>Akun website berhasil ditautkan!</b> Sekarang Anda akan menerima notifikasi transaksi website langsung di Telegram.');
    } catch {
      await this.sendMessage(chatId, '❌ Gagal menautkan akun.');
    }
  }

  public async notifyOrderPaid(order: any) {
    await this.handleOrderPaidEvent(order);
  }

  // ─────────────────────────────────────────────────────────────
  // BANTUAN CS & KONTAK
  // ─────────────────────────────────────────────────────────────
  private async sendCsInfo(chatId: string | number) {
    const csUser = this.config.csUsername ? `@${this.config.csUsername.replace('@', '')}` : '@AdminWayahe';
    const text =
      `💬 <b>Layanan Bantuan & Customer Service</b>\n\n` +
      `Butuh bantuan pesanan, konfirmasi saldo, atau kemitraan?\n\n` +
      `• Telegram CS: <b>${csUser}</b>\n` +
      `• Jam Operasional: <b>24 Jam Nonstop</b>\n` +
      `• Website Resmi: <code>${this.config.webAppUrl || 'http://localhost:7844'}</code>\n\n` +
      `Customer service kami siap membantu Anda dengan ramah dan cepat.`;

    const keyboard: any[][] = [];
    if (this.config.csUsername) {
      keyboard.push([{ text: '💬 Hubungi CS Telegram', url: `https://t.me/${this.config.csUsername.replace('@', '')}` }]);
    }
    keyboard.push([{ text: '◀️ Kembali ke Menu Utama', callback_data: 'nav_home' }]);

    await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
  }

  // ─────────────────────────────────────────────────────────────
  // LONG POLLING SUPPORT (UNTUK LOCALHOST TANPA WEBHOOK PUBLIK)
  // ─────────────────────────────────────────────────────────────
  public startPolling() {
    if (this.isPolling) return;
    if (!this.isConfigured()) {
      console.log('[TelegramBot] Polling tidak dimulai: bot token belum diisi.');
      return;
    }

    this.isPolling = true;
    console.log('[TelegramBot] Long Polling aktif melayani pesan...');

    const poll = async () => {
      if (!this.isPolling) return;

      try {
        const token = this.config.botToken;
        const res = await axios.get(`https://api.telegram.org/bot${token}/getUpdates`, {
          params: { offset: this.lastUpdateId + 1, timeout: 20, allowed_updates: JSON.stringify(['message', 'callback_query', 'my_chat_member']) },
          timeout: 25000,
        });

        if (res.data?.ok && Array.isArray(res.data.result)) {
          for (const update of res.data.result) {
            this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
            await this.handleUpdate(update);
          }
        }
      } catch (err: any) {
        // Abaikan timeout axios biasa
        if (err.code !== 'ECONNABORTED') {
          // console.warn('[TelegramBot Polling Error]:', err.message);
        }
      }

      if (this.isPolling) {
        this.pollingTimeout = setTimeout(poll, 1500);
      }
    };

    poll();
  }

  public stopPolling() {
    this.isPolling = false;
    if (this.pollingTimeout) {
      clearTimeout(this.pollingTimeout);
      this.pollingTimeout = null;
    }
  }

  // Tampilkan WiFi berdasarkan kecepatan spesifik
  private async sendWifiBySpeed(chatId: string | number, speed: string, messageId?: number) {
    const products = await this.getWebsiteProducts();
    const wifiList = products.filter((p: any) => p.categoryId === 'wifi');

    const speedLabel = speed.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const filtered = wifiList.filter((p: any) =>
      (p.name || '').toLowerCase().includes(speed.toLowerCase()) ||
      (p.name || '').toLowerCase().includes(speed.replace(/_/g, ' ').toLowerCase())
    );

    const text =
      `🚀 <b>Voucher WiFi ${speedLabel}</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${filtered.length} paket ${speedLabel} tersedia:\n\n` +
      filtered.map((p: any, i: number) =>
        `${i + 1}. <b>${p.name}</b>\n` +
        `   ${p.duration || 'Aktif'} - ${formatRupiah(p.sellingPrice)}\n` +
        (p.stock !== undefined && p.stock > 0 ? `✅ Stok: ${p.stock}\n` : '❌ Stok Habis\n')
      ).join('\n');

    const keyboard: any[][] = [];
    for (let i = 0; i < Math.min(filtered.length, 12); i += 2) {
      const row: any[] = [];
      const p1 = filtered[i];
      row.push({
        text: `${p1.name.slice(0, 18)} - ${formatRupiah(p1.sellingPrice)}`,
        callback_data: `prod_${p1.id}`,
      });
      if (filtered[i + 1]) {
        const p2 = filtered[i + 1];
        row.push({
          text: `${p2.name.slice(0, 18)} - ${formatRupiah(p2.sellingPrice)}`,
          callback_data: `prod_${p2.id}`,
        });
      }
      keyboard.push(row);
    }

    keyboard.push([
      { text: '◀️ Kembali ke Kecepatan', callback_data: 'wifi_cat_kecepatan' },
      { text: '◀️ Kembali ke Kategori WiFi', callback_data: 'nav_cat_wifi' },
    ]);

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: keyboard } });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
    }
  }
}

export const telegramBotService = new TelegramBotService();

