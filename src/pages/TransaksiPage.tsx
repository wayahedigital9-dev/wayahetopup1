import React, { useState } from 'react';
import { motion, useReducedMotion, PanInfo } from 'motion/react';
import {
  ReceiptText,
  Search,
  Copy,
  CheckCircle2,
  AlertCircle,
  FileText,
  Lock,
  RefreshCw,
  Download,
  XCircle,
} from 'lucide-react';
import { Order } from '../types';
import { formatRupiah, formatDateWIB } from '../utils/operator';
import { ProductLogo } from '../components/ProductLogo';
import { Card, Input, Button, Chip, StatusBadge } from '../components/ui';
import { triggerHaptic } from '../lib/motion';

interface TransaksiPageProps {
  orders: Order[];
  onOpenInvoice: (order: Order) => void;
  onOpenPaymentSession?: (order: Order) => void;
  onCopyText: (text: string, label: string) => void;
  onRefresh?: () => Promise<void> | void;
}

export function TransaksiPage({
  orders,
  onOpenInvoice,
  onOpenPaymentSession,
  onCopyText,
  onRefresh,
}: TransaksiPageProps) {
  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'UNPAID' | 'PROCESSING' | 'SUCCESS' | 'FAILED'>('ALL');
  const [searchedOrder, setSearchedOrder] = useState<Order | null>(null);
  const [searchError, setSearchError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const reduced = useReducedMotion();

  const handleTrackOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');
    setSearchedOrder(null);

    const cleanInvoice = searchInvoice.trim().toUpperCase();
    const cleanPhone = searchPhone.trim();

    if (!cleanInvoice) {
      setSearchError('Masukkan nomor invoice pesanan Anda (contoh: INV/20260916/WD/1001)');
      return;
    }

    if (!cleanPhone) {
      setSearchError('Demi keamanan data transaksi, masukkan nomor handphone/WhatsApp tujuan yang Anda daftarkan.');
      return;
    }

    const matched = orders.find(
      (o) =>
        (o.invoiceNumber.toUpperCase() === cleanInvoice || o.id === cleanInvoice) &&
        (o.targetDestination.includes(cleanPhone) ||
          (o.customerPhone && o.customerPhone.includes(cleanPhone)) ||
          o.guestAccessToken.toLowerCase() === cleanPhone.toLowerCase())
    );

    if (matched) {
      triggerHaptic(8);
      setSearchedOrder(matched);
    } else {
      setSearchError('Transaksi tidak ditemukan atau nomor HP tujuan tidak cocok. Mohon periksa kembali.');
    }
  };

  const handlePullRefresh = async (_: any, info: PanInfo) => {
    if (info.offset.y > 70 && !isRefreshing) {
      triggerHaptic(8);
      setIsRefreshing(true);
      try {
        await onRefresh?.();
      } finally {
        setTimeout(() => setIsRefreshing(false), 500);
      }
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (activeFilter === 'ALL') return true;
    if (activeFilter === 'UNPAID') return o.paymentStatus === 'UNPAID' || o.paymentStatus === 'PENDING';
    if (activeFilter === 'PROCESSING') return o.paymentStatus === 'PAID' && o.fulfillmentStatus !== 'SUCCESS' && o.fulfillmentStatus !== 'FAILED';
    if (activeFilter === 'SUCCESS') return o.paymentStatus === 'PAID' && o.fulfillmentStatus === 'SUCCESS';
    if (activeFilter === 'FAILED') return o.paymentStatus === 'FAILED' || o.paymentStatus === 'EXPIRED' || o.fulfillmentStatus === 'FAILED';
    return true;
  });

  const renderOrderCard = (order: Order) => {
    const firstItem = order.items?.[0];
    const badgeStatus =
      order.paymentStatus !== 'PAID'
        ? order.paymentStatus
        : order.fulfillmentStatus === 'SUCCESS'
          ? 'SUCCESS'
          : order.fulfillmentStatus === 'FAILED'
            ? 'FAILED'
            : 'PROCESSING';

    return (
      <Card key={order.id} hoverable className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProductLogo
              provider={firstItem?.provider}
              name={firstItem?.productName || (order as any).productName || 'Produk'}
              category={order.category}
              iconUrl={firstItem?.iconUrl}
              size="md"
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-fg truncate">
                {firstItem?.productName || (order as any).productName || 'Produk Digital'}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-fg-muted font-mono">
                <span className="truncate">{order.invoiceNumber}</span>
                <button
                  type="button"
                  onClick={() => onCopyText(order.invoiceNumber, 'Nomor Invoice')}
                  aria-label="Salin invoice"
                  className="text-fg-subtle hover:text-gold-300 cursor-pointer"
                >
                  <Copy size={11} />
                </button>
              </div>
            </div>
          </div>
          <StatusBadge status={badgeStatus} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ink-700/70 text-xs">
          <div className="space-y-0.5">
            <p className="text-fg-muted">
              Tujuan: <span className="text-fg font-medium">{order.targetDestination}</span>
            </p>
            <p className="text-[11px] text-fg-subtle">{formatDateWIB(order.createdAt)}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold text-base text-gold-300 tabular-nums">
              {formatRupiah(order.totalAmount)}
            </span>
            {(order.paymentStatus === 'UNPAID' || order.paymentStatus === 'PENDING') && onOpenPaymentSession ? (
              <>
                <Button size="sm" variant="gold" onClick={() => onOpenPaymentSession(order)}>
                  Bayar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
                      method: 'POST',
                      credentials: 'same-origin',
                      headers: order.guestAccessToken ? { 'x-guest-token': order.guestAccessToken } : {},
                    }).catch(() => {});
                    await onRefresh?.();
                  }}
                >
                  <XCircle size={13} />
                  <span>Batalkan</span>
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => onOpenInvoice(order)}>
                  <FileText size={13} />
                  <span>Invoice</span>
                </Button>
                <a
                  href={`/api/orders/${encodeURIComponent(order.id)}/invoice-image`}
                  download={`Invoice-${order.invoiceNumber}.png`}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-[12px] bg-ink-800 border border-ink-700 hover:border-gold-500/40 text-xs font-semibold text-fg"
                >
                  <Download size={13} className="text-gold-400" />
                  <span>PNG</span>
                </a>
              </>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div>
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-9 h-9 rounded-[12px] bg-gold-500/15 border border-gold-500/30 text-gold-300 flex items-center justify-center">
            <ReceiptText size={18} />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-fg tracking-tight">
            Lacak & Riwayat <span className="text-gold-gradient">Transaksi</span>
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-fg-muted">
          Cek status pembayaran dan pengiriman produk secara real-time.
        </p>
      </div>

      {/* Lacak Pesanan */}
      <Card glass className="p-4 sm:p-6 space-y-4 border-gold-500/20">
        <h2 className="text-xs font-display font-bold uppercase tracking-wider text-gold-300 flex items-center gap-2">
          <Search size={14} />
          Lacak Pesanan Cepat
        </h2>

        <form onSubmit={handleTrackOrder} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="track-invoice-input"
              label="Nomor Invoice *"
              placeholder="Contoh: INV/20260916/WD/1001"
              value={searchInvoice}
              onChange={(e) => setSearchInvoice(e.target.value)}
              className="font-mono uppercase text-xs"
            />
            <Input
              id="track-phone-input"
              type="tel"
              label="Nomor HP / WA Tujuan *"
              placeholder="Contoh: 08123456789"
              value={searchPhone}
              onChange={(e) => setSearchPhone(e.target.value)}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-fg-subtle flex items-center gap-1.5">
              <Lock size={12} className="text-success shrink-0" />
              Verifikasi nomor HP diperlukan untuk membuka data invoice.
            </span>
            <Button type="submit" id="track-submit-button" variant="primary" size="sm">
              <Search size={14} />
              <span>Lacak Pesanan</span>
            </Button>
          </div>
        </form>

        {searchError && (
          <div className="p-3 bg-danger/10 border border-danger/30 text-danger text-xs rounded-[14px] flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {searchedOrder && (
          <div className="pt-2 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-success">
              <CheckCircle2 size={14} />
              <span>Transaksi ditemukan:</span>
            </div>
            {renderOrderCard(searchedOrder)}
          </div>
        )}
      </Card>

      {/* Pull-to-refresh & Order History */}
      <motion.div
        drag={reduced ? false : 'y'}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.25, bottom: 0 }}
        onDragEnd={handlePullRefresh}
        className="space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-fg">Riwayat Pesanan</h2>
          <button
            type="button"
            onClick={async () => {
              setIsRefreshing(true);
              try {
                await onRefresh?.();
              } finally {
                setTimeout(() => setIsRefreshing(false), 400);
              }
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-300 hover:text-gold-400 cursor-pointer"
          >
            <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
            <span>{isRefreshing ? 'Memperbarui…' : 'Muat ulang'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
          {[
            { id: 'ALL', label: 'Semua' },
            { id: 'UNPAID', label: 'Menunggu Bayar' },
            { id: 'PROCESSING', label: 'Diproses' },
            { id: 'SUCCESS', label: 'Sukses' },
            { id: 'FAILED', label: 'Gagal' },
          ].map((tab) => (
            <Chip
              key={tab.id}
              active={activeFilter === tab.id}
              onClick={() => setActiveFilter(tab.id as any)}
            >
              {tab.label}
            </Chip>
          ))}
        </div>

        {filteredOrders.length === 0 ? (
          <Card className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-fg">Belum ada transaksi</p>
            <p className="text-xs text-fg-muted">
              Pesanan yang Anda buat akan muncul di sini secara otomatis.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">{filteredOrders.map(renderOrderCard)}</div>
        )}
      </motion.div>
    </div>
  );
}
