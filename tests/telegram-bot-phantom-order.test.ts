import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TELEGRAM_SESSION_TTL_MS,
  TelegramBotService,
  isAllowedTelegramOrderMessage,
  isTelegramSessionActive,
} from '../backend/src/services/telegramBot.js';

test('1. isAllowedTelegramOrderMessage menolak chat grup, supergroup, dan channel', () => {
  assert.equal(
    isAllowedTelegramOrderMessage({ chat: { id: 100, type: 'private' }, from: { id: 100, is_bot: false } }),
    true
  );
  assert.equal(
    isAllowedTelegramOrderMessage({ chat: { id: -1001, type: 'group' }, from: { id: 100, is_bot: false } }),
    false
  );
  assert.equal(
    isAllowedTelegramOrderMessage({ chat: { id: -1002, type: 'supergroup' }, from: { id: 100, is_bot: false } }),
    false
  );
  assert.equal(
    isAllowedTelegramOrderMessage({ chat: { id: -1003, type: 'channel' }, from: { id: 100, is_bot: false } }),
    false
  );
});

test('2. isAllowedTelegramOrderMessage menolak pesan dari bot dan pesan forward', () => {
  assert.equal(
    isAllowedTelegramOrderMessage({ chat: { id: 100, type: 'private' }, from: { id: 100, is_bot: true } }),
    false
  );
  assert.equal(
    isAllowedTelegramOrderMessage({
      chat: { id: 100, type: 'private' },
      from: { id: 100, is_bot: false },
      forward_date: 1700000000,
    }),
    false
  );
  assert.equal(
    isAllowedTelegramOrderMessage({
      chat: { id: 100, type: 'private' },
      from: { id: 100, is_bot: false },
      forward_origin: { type: 'user' },
    }),
    false
  );
});

test('3. isTelegramSessionActive menolak sesi kedaluwarsa (> 10 menit) dan menerima sesi aktif', () => {
  const now = 1_700_000_000_000;
  assert.equal(isTelegramSessionActive(undefined, now), false);
  assert.equal(isTelegramSessionActive({ updatedAt: now - TELEGRAM_SESSION_TTL_MS - 1 }, now), false);
  assert.equal(isTelegramSessionActive({ updatedAt: now - TELEGRAM_SESSION_TTL_MS + 1000 }, now), true);
  assert.equal(isTelegramSessionActive({ updatedAt: now }, now), true);
});

test('4. handleTargetInput masuk ke AWAITING_CONFIRMATION dengan tombol konfirmasi tanpa langsung membuat order', async () => {
  const bot: any = new TelegramBotService();
  const sentMessages: any[] = [];
  let executedCount = 0;

  bot.saveSession = async (cid: any, sess: any) => {
    bot.sessions.set(String(cid), { ...sess, updatedAt: Date.now() });
  };
  bot.getWebsiteProducts = async () => [
    { id: 'df-tsel2', name: 'Telkomsel 2.000', sellingPrice: 3500, categoryId: 'PULSA', deliveryMethod: 'AUTOMATIC' },
  ];
  bot.sendMessage = async (cid: any, text: string, opts: any) => {
    sentMessages.push({ cid, text, opts });
    return { ok: true };
  };
  bot.executeConfirmedOrder = async () => {
    executedCount += 1;
  };

  await bot.handleTargetInput(
    '7234040728',
    '081234567890',
    { step: 'AWAITING_TARGET', productId: 'df-tsel2', updatedAt: Date.now() },
    { id: 7234040728, first_name: 'Admin' }
  );

  assert.equal(executedCount, 0, 'tidak boleh langsung membuat order sebelum tombol konfirmasi ditekan');
  const sess = bot.sessions.get('7234040728');
  assert.equal(sess?.step, 'AWAITING_CONFIRMATION');
  assert.equal(sess?.pendingTarget, '081234567890');
  assert.ok(sess?.pendingConfirmToken);

  assert.equal(sentMessages.length, 1);
  const keyboard = sentMessages[0].opts?.reply_markup?.inline_keyboard || [];
  assert.equal(keyboard[0]?.[0]?.callback_data, `confirm_buy_${sess.pendingConfirmToken}`);
});

test('5. Konfirmasi tombol confirm_buy_<token> membuat order tepat 1 kali, token salah & klik ulang ditolak', async () => {
  const bot: any = new TelegramBotService();
  const sentMessages: any[] = [];
  const executedOrders: any[] = [];

  bot.saveSession = async (cid: any, sess: any) => {
    bot.sessions.set(String(cid), { ...sess, updatedAt: Date.now() });
  };
  bot.answerCallbackQuery = async () => ({ ok: true });
  bot.sendMessage = async (cid: any, text: string, opts: any) => {
    sentMessages.push({ cid, text, opts });
    return { ok: true };
  };
  bot.executeConfirmedOrder = async (cid: any, target: string, sess: any) => {
    executedOrders.push({ cid, target, productId: sess.productId });
  };

  bot.sessions.set('7234040728', {
    step: 'AWAITING_CONFIRMATION',
    productId: 'df-tsel2',
    pendingTarget: '081234567890',
    pendingConfirmToken: 'tok12345',
    updatedAt: Date.now(),
  });

  // Token salah harus ditolak dan reset ke IDLE? Wait: check wrong token resets session so replay fails safely
  await bot.processCallbackQuery({
    id: 'cb-bad',
    data: 'confirm_buy_wrongtok',
    from: { id: 7234040728, is_bot: false },
    message: { chat: { id: '7234040728', type: 'private' }, message_id: 11 },
  });
  assert.equal(executedOrders.length, 0);

  // Set ulang sesi valid, lalu tekan token yang cocok
  bot.sessions.set('7234040728', {
    step: 'AWAITING_CONFIRMATION',
    productId: 'df-tsel2',
    pendingTarget: '081234567890',
    pendingConfirmToken: 'tok12345',
    updatedAt: Date.now(),
  });
  await bot.processCallbackQuery({
    id: 'cb-ok',
    data: 'confirm_buy_tok12345',
    from: { id: 7234040728, is_bot: false },
    message: { chat: { id: '7234040728', type: 'private' }, message_id: 12 },
  });
  assert.equal(executedOrders.length, 1);
  assert.equal(executedOrders[0].target, '081234567890');
  assert.equal(bot.sessions.get('7234040728')?.step, 'IDLE');

  // Replay tombol kedua tidak boleh membuat order ganda
  await bot.processCallbackQuery({
    id: 'cb-replay',
    data: 'confirm_buy_tok12345',
    from: { id: 7234040728, is_bot: false },
    message: { chat: { id: '7234040728', type: 'private' }, message_id: 12 },
  });
  assert.equal(executedOrders.length, 1);
});
