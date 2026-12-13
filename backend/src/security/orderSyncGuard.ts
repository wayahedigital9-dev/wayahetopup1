const ALLOWED_RESULT_FIELDS = [
  'fulfillmentResult',
  'voucherCode',
  'voucherPassword',
  'serialNumber',
  'credentials',
  'providerRawStatus',
  'adminNotes',
  'notes',
  'errorReason',
  'fulfilledAt',
] as const;

const TERMINAL_FULFILLMENT_STATUSES = new Set([
  'SUCCESS',
  'FAILED',
  'CANCELED',
  'REFUNDED',
  'MANUAL_REVIEW',
  'NEEDS_REVIEW',
]);

const ALLOWED_NON_PAID_PAYMENT_STATUSES = new Set([
  'FAILED',
  'EXPIRED',
  'REFUNDED',
  'CANCELED',
]);

export function mergeAdminOrderSync(
  serverOrders: any[],
  incomingOrders: any[]
): Array<Record<string, any>> {
  if (!Array.isArray(serverOrders) || !Array.isArray(incomingOrders)) {
    return [];
  }

  const byId = new Map<string, any>();
  const byInvoice = new Map<string, any>();
  for (const s of serverOrders) {
    if (!s || typeof s !== 'object') continue;
    if (s.id) byId.set(String(s.id), s);
    if (s.invoiceNumber) byInvoice.set(String(s.invoiceNumber), s);
  }

  const patches: Array<Record<string, any>> = [];

  for (const incoming of incomingOrders) {
    if (!incoming || typeof incoming !== 'object') continue;
    const server =
      (incoming.id ? byId.get(String(incoming.id)) : undefined) ||
      (incoming.invoiceNumber ? byInvoice.get(String(incoming.invoiceNumber)) : undefined);

    // Tidak boleh insert order baru dari sinkronisasi browser admin
    if (!server) continue;

    const incomingTs = new Date(incoming.updatedAt || 0).getTime();
    const serverTs = new Date(server.updatedAt || 0).getTime();
    if (!Number.isFinite(incomingTs) || incomingTs <= serverTs) {
      continue;
    }

    const patch: Record<string, any> = {};
    let hasChanges = false;

    for (const field of ALLOWED_RESULT_FIELDS) {
      if (incoming[field] !== undefined && incoming[field] !== server[field]) {
        patch[field] = incoming[field];
        hasChanges = true;
      }
    }

    const nextFulfill = String(incoming.fulfillmentStatus || '').trim().toUpperCase();
    const prevFulfill = String(server.fulfillmentStatus || '').trim().toUpperCase();
    if (
      nextFulfill &&
      nextFulfill !== prevFulfill &&
      TERMINAL_FULFILLMENT_STATUSES.has(nextFulfill)
    ) {
      patch.fulfillmentStatus = nextFulfill;
      hasChanges = true;
    }

    const effectiveFulfill = String(patch.fulfillmentStatus || server.fulfillmentStatus || '')
      .trim()
      .toUpperCase();
    const nextPay = String(incoming.paymentStatus || '').trim().toUpperCase();
    const prevPay = String(server.paymentStatus || '').trim().toUpperCase();

    if (nextPay && nextPay !== prevPay) {
      if (ALLOWED_NON_PAID_PAYMENT_STATUSES.has(nextPay)) {
        patch.paymentStatus = nextPay;
        hasChanges = true;
      } else if (nextPay === 'PAID' && effectiveFulfill === 'SUCCESS') {
        // Tandai sukses manual saja; tidak akan memicu pengiriman ulang ke supplier
        patch.paymentStatus = 'PAID';
        hasChanges = true;
      }
    }

    if (hasChanges) {
      patch.id = server.id;
      if (server.invoiceNumber) patch.invoiceNumber = server.invoiceNumber;
      patch.updatedAt = incoming.updatedAt;
      patches.push(patch);
    }
  }

  return patches;
}
