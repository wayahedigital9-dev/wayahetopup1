import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';

export type ExternalPaymentGateway = 'KLIKQRIS' | 'KIPAY';

export interface GatewayStatusSnapshot {
  ok: boolean;
  status: string;
  paid: boolean;
  data?: any;
}

export interface PaymentVerificationResult {
  ok: boolean;
  reason?: string;
  gatewayRefId?: string;
  paidAmount?: number;
}

export type GatewayStatusFetcher = (
  gw: ExternalPaymentGateway,
  lookupId: string
) => Promise<GatewayStatusSnapshot | null>;

async function defaultFetchGatewayStatus(
  gw: ExternalPaymentGateway,
  lookupId: string
): Promise<GatewayStatusSnapshot | null> {
  if (gw === 'KIPAY') {
    if (!kipayService.isConfigured()) return null;
    return kipayService.getOrderStatus(lookupId);
  }
  if (!klikqrisService.isConfigured()) return null;
  return klikqrisService.getOrderStatus(lookupId);
}

function extractGatewayAmount(gw: ExternalPaymentGateway, data: any): number | null {
  if (!data || typeof data !== 'object') return null;
  const raw =
    gw === 'KLIKQRIS'
      ? (data.total_amount ?? data.paid_amount ?? data.amount)
      : (data.amount ?? data.total_amount ?? data.paid_amount);
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export async function verifyGatewayPayment(
  order: any,
  gw: ExternalPaymentGateway,
  prefetched?: GatewayStatusSnapshot | null,
  fetchStatusFn: GatewayStatusFetcher = defaultFetchGatewayStatus
): Promise<PaymentVerificationResult> {
  if (!order || typeof order !== 'object') {
    return { ok: false, reason: 'ORDER_MISSING' };
  }

  const orderGw = String(order.paymentGatewayProvider || '').trim().toUpperCase();
  if (orderGw !== gw) {
    return {
      ok: false,
      reason: `PAYMENT_GATEWAY_MISMATCH (order=${orderGw || 'NONE'}, expected=${gw})`,
    };
  }

  const lookupId =
    gw === 'KIPAY'
      ? String(order.paymentToken || '').trim()
      : String(order.paymentToken || order.invoiceNumber || '').trim();

  if (!lookupId) {
    return { ok: false, reason: `MISSING_PAYMENT_TOKEN (${gw})` };
  }

  const statusRes = prefetched ?? (await fetchStatusFn(gw, lookupId).catch(() => null));
  if (!statusRes || !statusRes.ok || !statusRes.paid) {
    return {
      ok: false,
      reason: `GATEWAY_NOT_PAID (status=${statusRes?.status || 'UNAVAILABLE'})`,
    };
  }

  const data = statusRes.data || {};

  if (gw === 'KIPAY') {
    const remoteTrxId = String(data.trx_id || data.trxId || '').trim();
    if (remoteTrxId && remoteTrxId !== lookupId) {
      return {
        ok: false,
        reason: `TRX_ID_MISMATCH (gateway=${remoteTrxId}, order=${lookupId})`,
      };
    }

    const remoteNote = String(data.note || '').trim();
    const orderInv = String(order.invoiceNumber || '').trim();
    if (remoteNote && orderInv && remoteNote !== orderInv) {
      return {
        ok: false,
        reason: `NOTE_INVOICE_MISMATCH (note=${remoteNote}, invoice=${orderInv})`,
      };
    }
  } else {
    const remoteOrderId = String(data.order_id || data.orderId || '').trim();
    const orderInv = String(order.invoiceNumber || '').trim();
    if (remoteOrderId && remoteOrderId !== lookupId && (!orderInv || remoteOrderId !== orderInv)) {
      return {
        ok: false,
        reason: `ORDER_ID_MISMATCH (gateway=${remoteOrderId}, order=${lookupId})`,
      };
    }
  }

  const remoteAmount = extractGatewayAmount(gw, data);
  const expectedAmount = Math.round(Number(order.totalAmount || 0));
  if (remoteAmount !== null && Math.round(remoteAmount) !== expectedAmount) {
    return {
      ok: false,
      reason: `AMOUNT_MISMATCH (gateway=${Math.round(remoteAmount)}, order=${expectedAmount})`,
    };
  }

  const verifiedRef =
    String(
      gw === 'KIPAY'
        ? data.trx_id || data.trxId || lookupId
        : data.order_id || data.orderId || lookupId
    ).trim() || lookupId;

  return {
    ok: true,
    gatewayRefId: verifiedRef,
    paidAmount: remoteAmount ?? expectedAmount,
  };
}
