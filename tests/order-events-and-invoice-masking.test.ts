import assert from 'node:assert/strict';
import test from 'node:test';
import {
  maskTargetForPublic,
  maskInvoiceForPublic,
  maskNameForPublic,
  renderInvoiceImage,
} from '../backend/src/services/invoiceImage.ts';

test('public channel masking obscures phone, game ID, invoice, and buyer name', () => {
  assert.equal(maskTargetForPublic('081234567890'), '0812****7890');
  assert.equal(maskTargetForPublic('12345678'), '12****78');
  assert.equal(maskInvoiceForPublic('INV/20261210/WD/8384'), 'INV/…/8384');
  assert.equal(maskNameForPublic('Budi Santoso'), 'B*** S***');
});

test('renderInvoiceImage produces valid PNG buffer for paid, success, and qris variants', async () => {
  const sampleOrder = {
    id: 'test-img-1',
    invoiceNumber: 'INV/20261210/WD/9001',
    productName: 'Telkomsel 25.000',
    category: 'PULSA',
    targetDestination: '081234567890',
    customerName: 'Budi Santoso',
    paymentMethod: 'QRIS',
    totalAmount: 25500,
    serialNumber: 'SN-1234567890',
    createdAt: new Date().toISOString(),
  };

  for (const variant of ['paid', 'success', 'qris'] as const) {
    const buf = await renderInvoiceImage(sampleOrder, {
      variant,
      audience: variant === 'qris' ? 'buyer' : 'public',
      qrString: variant === 'qris' ? '00020101021126670016COM.NOBUBANK.WWW' : undefined,
    });
    assert.ok(Buffer.isBuffer(buf));
    assert.ok(buf.length > 5000, `${variant} PNG should be non-trivial`);
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
  }
});
