import { EventEmitter } from 'node:events';
import { mongoDbService } from './mongodbService.js';

export type OrderEventType =
  | 'ORDER_CREATED'
  | 'PAYMENT_PAID'
  | 'PAYMENT_EXPIRED'
  | 'FULFILLMENT_SUCCESS'
  | 'FULFILLMENT_FAILED'
  | 'MANUAL_REVIEW';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

/**
 * Selalu baca order kanonis LENGKAP dari MongoDB sebelum memicu notifikasi.
 * Menyimpan `notifiedEvents` agar satu event untuk satu order tidak pernah terkirim dobel.
 */
export async function emitOrderEvent(type: OrderEventType, orderId: string): Promise<any | null> {
  try {
    const state = await mongoDbService.getAllState();
    const orders = Array.isArray(state?.orders) ? state.orders : [];
    const order = orders.find((o: any) => o.id === orderId || o.invoiceNumber === orderId);
    if (!order) return null;

    const existingNotified: string[] = Array.isArray(order.notifiedEvents) ? order.notifiedEvents : [];
    if (existingNotified.includes(type)) {
      return order;
    }

    const nextNotified = [...existingNotified, type];
    order.notifiedEvents = nextNotified;
    await mongoDbService.saveOrder({
      id: order.id,
      notifiedEvents: nextNotified,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});

    orderEvents.emit(type, order);
    orderEvents.emit('order', { type, order });
    orderEvents.emit(`order:${order.id}`, { type, order });
    if (order.invoiceNumber) {
      orderEvents.emit(`order:${order.invoiceNumber}`, { type, order });
    }
    return order;
  } catch (err: any) {
    console.warn(`[orderEvents] Failed emitting ${type} for ${orderId}:`, err?.message);
    return null;
  }
}
