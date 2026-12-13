import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGatewayPayment } from '../backend/src/services/paymentVerification.js';
import { mergeAdminOrderSync } from '../backend/src/security/orderSyncGuard.js';

test('1. Menolak pembayaran KIPAY jika nominal gateway berbeda dengan totalAmount order', async () => {
  const order = {
    id: 'ord-1',
    invoiceNumber: 'INV/20261213/WD/0001',
    paymentGatewayProvider: 'KIPAY',
    paymentToken: 'QRIS-20261213-AAAAAA',
    totalAmount: 10500,
  };
  const res = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: {
      trx_id: 'QRIS-20261213-AAAAAA',
      note: 'INV/20261213/WD/0001',
      amount: 3500,
      status: 'paid',
    },
  });
  assert.equal(res.ok, false);
  assert.match(res.reason || '', /AMOUNT_MISMATCH/);
});

test('2. Menolak pembayaran KIPAY jika trx_id dari gateway milik transaksi lain', async () => {
  const order = {
    id: 'ord-2',
    invoiceNumber: 'INV/20261213/WD/0002',
    paymentGatewayProvider: 'KIPAY',
    paymentToken: 'QRIS-20261213-BBBBBB',
    totalAmount: 3500,
  };
  const res = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: {
      trx_id: 'QRIS-20261213-OTHER',
      note: 'INV/20261213/WD/0002',
      amount: 3500,
      status: 'paid',
    },
  });
  assert.equal(res.ok, false);
  assert.match(res.reason || '', /TRX_ID_MISMATCH/);
});

test('3. Menolak pembayaran KIPAY jika note gateway berbeda dengan invoiceNumber order', async () => {
  const order = {
    id: 'ord-3',
    invoiceNumber: 'INV/20261213/WD/0003',
    paymentGatewayProvider: 'KIPAY',
    paymentToken: 'QRIS-20261213-CCCCCC',
    totalAmount: 3500,
  };
  const res = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: {
      trx_id: 'QRIS-20261213-CCCCCC',
      note: 'INV/20261213/WD/9999',
      amount: 3500,
      status: 'paid',
    },
  });
  assert.equal(res.ok, false);
  assert.match(res.reason || '', /NOTE_INVOICE_MISMATCH/);
});

test('4. Menolak pembayaran KIPAY jika order tidak memiliki paymentToken', async () => {
  const order = {
    id: 'ord-4',
    invoiceNumber: 'INV/20261213/WD/0004',
    paymentGatewayProvider: 'KIPAY',
    totalAmount: 3500,
  };
  const res = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: { amount: 3500 },
  });
  assert.equal(res.ok, false);
  assert.match(res.reason || '', /MISSING_PAYMENT_TOKEN/);
});

test('5. Menolak verifikasi jika gateway order berbeda (mis. MYPG dicek sebagai KIPAY/KLIKQRIS)', async () => {
  const order = {
    id: 'ord-5',
    invoiceNumber: 'INV/20261213/WD/0005',
    paymentGatewayProvider: 'MYPG',
    paymentToken: 'MYPG-12345',
    totalAmount: 5000,
  };
  const resKipay = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: { trx_id: 'MYPG-12345', amount: 5000 },
  });
  const resKlik = await verifyGatewayPayment(order, 'KLIKQRIS', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: { order_id: 'INV/20261213/WD/0005', total_amount: 5000 },
  });
  assert.equal(resKipay.ok, false);
  assert.match(resKipay.reason || '', /PAYMENT_GATEWAY_MISMATCH/);
  assert.equal(resKlik.ok, false);
  assert.match(resKlik.reason || '', /PAYMENT_GATEWAY_MISMATCH/);
});

test('6. Menerima pembayaran KIPAY yang valid (gateway, trx_id, note, dan nominal cocok)', async () => {
  const order = {
    id: 'ord-6',
    invoiceNumber: 'INV/20261213/WD/0006',
    paymentGatewayProvider: 'KIPAY',
    paymentToken: 'QRIS-20261213-VALID1',
    totalAmount: 3557,
  };
  const res = await verifyGatewayPayment(order, 'KIPAY', {
    ok: true,
    status: 'PAID',
    paid: true,
    data: {
      trx_id: 'QRIS-20261213-VALID1',
      note: 'INV/20261213/WD/0006',
      amount: 3557,
      status: 'paid',
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.gatewayRefId, 'QRIS-20261213-VALID1');
  assert.equal(res.paidAmount, 3557);
});

test('7. mergeAdminOrderSync mengabaikan salinan basi (updatedAt <= server.updatedAt)', () => {
  const serverOrders = [
    {
      id: 'ord-10',
      invoiceNumber: 'INV/10',
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];
  const incoming = [
    {
      id: 'ord-10',
      invoiceNumber: 'INV/10',
      paymentStatus: 'FAILED',
      fulfillmentStatus: 'CANCELED',
      updatedAt: '2026-12-12T09:59:00.000Z',
    },
  ];
  const patches = mergeAdminOrderSync(serverOrders, incoming);
  assert.equal(patches.length, 0);
});

test('8. mergeAdminOrderSync menolak PAID + NOT_STARTED dari browser admin', () => {
  const serverOrders = [
    {
      id: 'ord-11',
      invoiceNumber: 'INV/11',
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];
  const incoming = [
    {
      id: 'ord-11',
      invoiceNumber: 'INV/11',
      paymentStatus: 'PAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
  ];
  const patches = mergeAdminOrderSync(serverOrders, incoming);
  assert.equal(patches.length, 0);
});

test('9. mergeAdminOrderSync menolak insert order baru dan perubahan tujuan/SKU/nominal/ref', () => {
  const serverOrders = [
    {
      id: 'ord-12',
      invoiceNumber: 'INV/12',
      targetDestination: '081200000001',
      buyerSkuCode: 'TSEL2',
      totalAmount: 3500,
      supplierRefId: 'WD-OLD',
      paymentToken: 'TOK-1',
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];
  const incoming = [
    {
      id: 'ord-new-phantom',
      invoiceNumber: 'INV/PHANTOM',
      paymentStatus: 'PAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
    {
      id: 'ord-12',
      invoiceNumber: 'INV/12',
      targetDestination: '089999999999',
      buyerSkuCode: 'HACK100',
      totalAmount: 1,
      supplierRefId: 'WD-HACK',
      paymentToken: 'TOK-HACK',
      adminNotes: 'Catatan admin valid',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
  ];
  const patches = mergeAdminOrderSync(serverOrders, incoming);
  assert.equal(patches.length, 1);
  assert.equal(patches[0].id, 'ord-12');
  assert.equal(patches[0].adminNotes, 'Catatan admin valid');
  assert.equal(patches[0].targetDestination, undefined);
  assert.equal(patches[0].buyerSkuCode, undefined);
  assert.equal(patches[0].totalAmount, undefined);
  assert.equal(patches[0].supplierRefId, undefined);
  assert.equal(patches[0].paymentToken, undefined);
});

test('10. mergeAdminOrderSync mengizinkan pembatalan dan tandai sukses manual (PAID + SUCCESS)', () => {
  const serverOrders = [
    {
      id: 'ord-13',
      invoiceNumber: 'INV/13',
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'NOT_STARTED',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
    {
      id: 'ord-14',
      invoiceNumber: 'INV/14',
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'MANUAL_REVIEW',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];
  const incoming = [
    {
      id: 'ord-13',
      paymentStatus: 'CANCELED',
      fulfillmentStatus: 'CANCELED',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
    {
      id: 'ord-14',
      paymentStatus: 'PAID',
      fulfillmentStatus: 'SUCCESS',
      serialNumber: 'SN-MANUAL-123',
      updatedAt: '2026-12-12T10:05:00.000Z',
    },
  ];
  const patches = mergeAdminOrderSync(serverOrders, incoming);
  assert.equal(patches.length, 2);
  assert.equal(patches[0].paymentStatus, 'CANCELED');
  assert.equal(patches[0].fulfillmentStatus, 'CANCELED');
  assert.equal(patches[1].paymentStatus, 'PAID');
  assert.equal(patches[1].fulfillmentStatus, 'SUCCESS');
  assert.equal(patches[1].serialNumber, 'SN-MANUAL-123');
});
