import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Copy, Eye, EyeOff, KeyRound, LockKeyhole, Printer, RefreshCw, Share2, ShieldAlert, ShieldCheck, Wifi, X } from 'lucide-react';
import { playSound } from '../lib/sound';
import { Order } from '../types';
import { formatDateWIB, formatRupiah } from '../utils/operator';
import { PaymentStatusBadge, FulfillmentStatusBadge } from './StatusBadge';
import { ProductLogo } from './ProductLogo';

interface InvoiceModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onCopyText: (text: string, label: string) => void;
}

export function InvoiceModal({ order, isOpen, onClose, onCopyText }: InvoiceModalProps) {
  const [snapshot, setSnapshot] = useState<{ key: string; order: Order } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [visibleSecrets, setVisibleSecrets] = useState<Record<string, boolean>>({});
  const [typedSn, setTypedSn] = useState('');
  const soundPlayedRef = useRef(false);
  const reduced = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const orderId = order?.id || order?.invoiceNumber;
  const accessToken = order?.guestAccessToken || '';
  const snapshotKey = `${orderId || ''}:${accessToken}:${refresh}`;
  const currentOrder = isOpen && snapshot?.key === snapshotKey ? snapshot.order : null;

  // The prop identifies a purchase; it is never proof of payment or delivery.
  // No browser inventory/order lookup and no merge with stale local credentials.
  useEffect(() => {
    setSnapshot(null);
    setVisibleSecrets({});
    setError('');
    if (!isOpen || !orderId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const readCanonicalOrder = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          credentials: 'same-origin',
          headers: accessToken ? { 'x-guest-token': accessToken } : {},
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('Status invoice belum dapat diverifikasi. Periksa koneksi atau akses pembelian Anda.');
        const json = await res.json();
        const serverOrder: Order = json?.data || json?.order || json;
        if (!serverOrder || (serverOrder.id !== orderId && serverOrder.invoiceNumber !== orderId) || !Array.isArray(serverOrder.items) || !serverOrder.paymentStatus || !serverOrder.fulfillmentStatus) {
          throw new Error('Data invoice belum lengkap. Silakan periksa kembali.');
        }
        if (stopped) return;
        setSnapshot({ key: snapshotKey, order: serverOrder });
        setError('');
        const finished = (serverOrder.paymentStatus === 'PAID' && serverOrder.fulfillmentStatus === 'SUCCESS') || ['FAILED', 'EXPIRED', 'REFUNDED'].includes(serverOrder.paymentStatus) || ['FAILED', 'CANCELED'].includes(serverOrder.fulfillmentStatus);
        if (!finished) timer = setTimeout(() => { void readCanonicalOrder(); }, 3000);
      } catch (err) {
        if (stopped) return;
        setSnapshot(null); // Fail closed: no retained credential on an unverifiable receipt.
        setError(err instanceof Error ? err.message : 'Gagal membaca status invoice.');
        timer = setTimeout(() => { void readCanonicalOrder(); }, 5000);
      } finally {
        if (!stopped) setLoading(false);
      }
    };
    void readCanonicalOrder();
    return () => { stopped = true; controller.abort(); if (timer) clearTimeout(timer); };
  }, [isOpen, orderId, accessToken, snapshotKey]);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => { document.body.style.overflow = bodyOverflow; previous?.focus(); };
  }, [isOpen]);

  if (!isOpen || !order) return null;
  const isPaid = currentOrder?.paymentStatus === 'PAID';
  const isFulfillmentSuccess = currentOrder?.fulfillmentStatus === 'SUCCESS';
  const mayReveal = Boolean(isPaid && isFulfillmentSuccess);
  const isWifi = currentOrder?.category === 'wifi';
  const isPremium = currentOrder?.category === 'premium';
  const result = currentOrder?.fulfillmentResult;
  const wifiVoucherCode = result?.voucherCode || currentOrder?.voucherCode || '';
  // Receipt is voucher-code only: kata sandi WiFi tidak ditampilkan.

  const credentials = result?.credentials?.length ? result.credentials : currentOrder?.credentials || [];
  const serialNumber = result?.serialNumber || currentOrder?.serialNumber;

  useEffect(() => {
    if (!isOpen) {
      soundPlayedRef.current = false;
      setTypedSn('');
      return;
    }
    if (isPaid && isFulfillmentSuccess && !soundPlayedRef.current) {
      soundPlayedRef.current = true;
      playSound('success');
    }
  }, [isOpen, isPaid, isFulfillmentSuccess]);

  useEffect(() => {
    const rawSn = String(serialNumber || '').trim();
    if (!rawSn || !mayReveal) {
      setTypedSn('');
      return;
    }
    // Format 20-digit PLN token nicely as xxxx-xxxx-xxxx-xxxx-xxxx
    const formatted = /^\d{20}$/.test(rawSn) ? rawSn.replace(/(.{4})(?=.)/g, '$1-') : rawSn;
    if (reduced) {
      setTypedSn(formatted);
      return;
    }
    let idx = 0;
    setTypedSn('');
    const timer = setInterval(() => {
      idx++;
      setTypedSn(formatted.slice(0, idx));
      if (idx >= formatted.length) clearInterval(timer);
    }, 25);
    return () => clearInterval(timer);
  }, [serialNumber, mayReveal, reduced]);
  const failed = currentOrder && (['FAILED', 'CANCELED', 'MANUAL_REVIEW', 'NEEDS_REVIEW', 'PARTIAL'].includes(currentOrder.fulfillmentStatus) || ['FAILED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED'].includes(currentOrder.paymentStatus));
  const fulfilledDataMissing = mayReveal && ((isWifi && !wifiVoucherCode) || (isPremium && !credentials.length && !wifiVoucherCode && !serialNumber && !result?.premiumInstructions));
  const total = currentOrder?.totalPayment ?? currentOrder?.totalAmount ?? 0;

  function secret(label: string, value: string, key: string, conceal = true) {
    const revealed = !conceal || Boolean(visibleSecrets[key]);
    return <div key={key} className="rounded-xl bg-slate-900 border border-slate-700/80 p-3 sm:p-4 space-y-2 text-white shadow-inner">
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">{label}</p>
      <div className="flex items-center gap-2"><span className="font-mono text-base sm:text-lg font-extrabold tracking-wider break-all min-w-0 flex-1 select-all text-white">{revealed ? value : '••••••••••••'}</span>
        {conceal && <button type="button" aria-label={`${revealed ? 'Sembunyikan' : 'Tampilkan'} ${label}`} aria-pressed={revealed} onClick={() => setVisibleSecrets(prev => ({ ...prev, [key]: !prev[key] }))} className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-emerald-500">{revealed ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
        <button type="button" aria-label={`Salin ${label}`} onClick={() => onCopyText(value, label)} className="p-2.5 rounded-lg border border-emerald-500/50 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/40 hover:text-white focus-visible:outline-emerald-500"><Copy size={16} /></button>
      </div>
    </div>;
  }
  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]');
    if (!controls?.length) return;
    const first = controls[0]; const last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  const handleShareWhatsApp = async () => {
    if (!currentOrder) return;
    const itemName = currentOrder.items?.[0]?.productName || 'Produk Digital';
    const snText = serialNumber ? `\nSN/Kode: ${serialNumber}` : wifiVoucherCode ? `\nKode Voucher: ${wifiVoucherCode}` : '';
    const text = `Struk Pembelian WayaheDigital\nInvoice: ${currentOrder.invoiceNumber}\nProduk: ${itemName}\nTotal: ${formatRupiah(total)}\nStatus: ${currentOrder.fulfillmentStatus}${snText}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Invoice ${currentOrder.invoiceNumber}`, text });
        return;
      } catch {
        // Fallback to wa.me
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const timelineSteps = [
    { label: 'Pesanan dibuat', done: Boolean(currentOrder), active: Boolean(currentOrder && !isPaid && !failed) },
    { label: 'Pembayaran diterima', done: isPaid, active: isPaid && currentOrder?.fulfillmentStatus === 'NOT_STARTED' },
    { label: 'Diproses', done: isFulfillmentSuccess, active: isPaid && ['PROCESSING', 'QUEUED'].includes(String(currentOrder?.fulfillmentStatus || '')) },
    { label: 'Sukses', done: isFulfillmentSuccess, active: false },
  ];

  return <div className="fixed inset-0 z-50 p-2.5 sm:p-6 bg-black/80 backdrop-blur-md flex items-center justify-center">
    <motion.div
      ref={dialogRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
      id={`invoice-modal-${orderId}`}
      initial={reduced ? { opacity: 0 } : { opacity: 0, scaleY: 0.85 }}
      animate={{ opacity: 1, scaleY: 1 }}
      transition={{ duration: reduced ? 0.01 : 0.28 }}
      style={{ transformOrigin: 'top center' }}
      className="w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden rounded-[var(--radius-sheet)] bg-ink-900 border border-ink-700 text-fg shadow-2xl outline-none my-auto invoice-zigzag pb-2"
    >
      <header className="shrink-0 px-4 sm:px-7 py-4 sm:py-5 bg-ink-950 border-b border-ink-700/80 text-fg flex items-center justify-between gap-3">
        <div><p className="text-[10px] sm:text-xs font-medium tracking-[0.25em] uppercase text-gold-400">Wayahe Digital</p><h2 id="invoice-modal-title" className="font-display text-base sm:text-xl font-bold tracking-tight mt-0.5 text-fg">Invoice Pembelian</h2></div>
        <div className="flex gap-2">
          <button type="button" aria-label="Bagikan ke WhatsApp" disabled={!currentOrder} onClick={handleShareWhatsApp} className="p-2 sm:p-2.5 border border-ink-700 rounded-xl text-fg-muted hover:text-gold-300 hover:bg-ink-800 disabled:opacity-40 cursor-pointer"><Share2 size={16} /></button>
          <button type="button" aria-label="Cetak invoice" disabled={!currentOrder || loading || Boolean(error)} onClick={() => window.print()} className="p-2 sm:p-2.5 border border-ink-700 rounded-xl text-fg-muted hover:text-fg hover:bg-ink-800 disabled:opacity-40 cursor-pointer"><Printer size={16} /></button>
          <button type="button" aria-label="Tutup invoice" onClick={onClose} className="p-2 sm:p-2.5 border border-ink-700 rounded-xl text-fg-muted hover:text-fg hover:bg-ink-800 cursor-pointer"><X size={16} /></button>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-7 space-y-5 sm:space-y-6">
        {!currentOrder && <div role="status" aria-live="polite" className="rounded-2xl bg-ink-800 border border-ink-700 p-6 flex items-start gap-3">{error ? <ShieldAlert className="text-warning shrink-0" size={22} /> : <RefreshCw className="animate-spin text-gold-400 shrink-0" size={22} />}<div><h3 className="font-semibold text-sm text-fg">{error ? 'Invoice belum terverifikasi' : 'Memverifikasi invoice'}</h3><p className="text-xs text-fg-muted leading-relaxed mt-1">{error || 'Mengambil status pembayaran dan hasil pengiriman langsung dari server.'}</p>{error && <button type="button" onClick={() => setRefresh(v => v + 1)} className="mt-3 text-sm text-gold-300 font-semibold cursor-pointer">Coba lagi</button>}</div></div>}
        {currentOrder && <>
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3"><div><p className="text-xs text-fg-muted">Nomor invoice</p><p className="font-mono font-semibold break-all mt-1 text-fg">{currentOrder.invoiceNumber}</p><p className="text-xs text-fg-subtle mt-1">{formatDateWIB(currentOrder.createdAt)}</p></div><button type="button" onClick={() => onCopyText(currentOrder.invoiceNumber, 'Nomor Invoice')} className="flex items-center justify-center gap-2 px-3 py-2 border border-ink-700 bg-ink-800 rounded-xl text-xs font-medium text-fg hover:border-gold-500/40 cursor-pointer"><Copy size={14} />Salin invoice</button></div>

          {/* Vertical Timeline */}
          <section className="rounded-[var(--radius-card)] bg-ink-800 border border-ink-700/80 p-4 sm:p-5">
            <h3 className="font-display font-bold text-xs uppercase tracking-wider text-gold-300 mb-3">Progres Transaksi</h3>
            <ol className="space-y-3">
              {timelineSteps.map((st, idx) => (
                <li key={st.label} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <span className={`w-3.5 h-3.5 rounded-full mt-0.5 ${st.done ? 'bg-success' : st.active ? 'bg-gold-400 animate-pulse ring-4 ring-gold-500/20' : 'bg-ink-700'}`} />
                    {idx < timelineSteps.length - 1 && <span className={`w-0.5 h-5 mt-1 ${st.done ? 'bg-success/50' : 'bg-ink-700'}`} />}
                  </div>
                  <span className={`text-xs font-semibold ${st.done ? 'text-fg' : st.active ? 'text-gold-300' : 'text-fg-subtle'}`}>{st.label}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="relative overflow-hidden rounded-2xl p-5 sm:p-6 text-white bg-gradient-to-br from-ink-950 via-ink-800 to-ink-950 border-gold-gradient shadow-[var(--shadow-gold)]"><div aria-hidden="true" className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-gold-500/10 blur-3xl" /><p className="text-xs uppercase tracking-[0.25em] text-gold-300/80">Total Pembayaran</p><p className="font-display text-3xl sm:text-5xl tracking-tight font-bold tabular-nums mt-2 text-gold-gradient">{formatRupiah(total)}</p><div className="mt-5 space-y-3 text-xs"><div className="flex flex-wrap gap-2 justify-between items-center"><span className="text-fg-muted">Pembayaran</span><PaymentStatusBadge status={currentOrder.paymentStatus} size="sm" /></div><div className="flex flex-wrap gap-2 justify-between items-center"><span className="text-fg-muted">Pengiriman produk</span><FulfillmentStatusBadge status={currentOrder.fulfillmentStatus} size="sm" /></div></div>{currentOrder.expiredAt && !isPaid && <p className="mt-4 text-xs text-fg-muted">Batas pembayaran: {formatDateWIB(currentOrder.expiredAt)}</p>}</section>
          <div role="status" aria-live="polite" className={`flex items-start gap-3 rounded-xl p-4 border ${failed || fulfilledDataMissing ? 'bg-warning/10 border-warning/30 text-warning' : mayReveal ? 'bg-success/10 border-success/30 text-success' : 'bg-info/10 border-info/30 text-info'}`}>
            {failed || fulfilledDataMissing ? <ShieldAlert size={20} className="shrink-0" /> : mayReveal ? <CheckCircle2 size={20} className="shrink-0" /> : <RefreshCw size={20} className="shrink-0" />}
            <div><p className="font-semibold text-sm">{fulfilledDataMissing ? 'Hasil pengiriman belum lengkap' : failed ? 'Pesanan memerlukan perhatian' : mayReveal ? 'Pembayaran dan pengiriman selesai' : isPaid ? 'Pembayaran terverifikasi, produk sedang disiapkan' : 'Menunggu pembayaran terverifikasi'}</p><p className="text-xs leading-relaxed mt-1 text-fg-muted">{failed ? currentOrder.errorReason || result?.errorReason || 'Periksa status di atas. Hubungi dukungan toko dengan nomor invoice; jangan membayar ulang tanpa arahan.' : fulfilledDataMissing ? 'Server belum mengembalikan data akses. Hubungi dukungan toko dengan nomor invoice.' : mayReveal ? 'Data pembelian di bawah berasal dari hasil pengiriman server.' : 'Status diperbarui otomatis. Kode dan data akses hanya tersedia setelah pembayaran PAID dan pengiriman SUCCESS.'}</p></div>
          </div>
          {mayReveal && isWifi && Boolean(wifiVoucherCode) && <section className="rounded-2xl border border-success/40 bg-ink-950 p-5 sm:p-6 space-y-4 shadow-xl text-white"><h3 className="flex items-center gap-2 text-sm font-bold tracking-tight text-success"><Wifi size={18} />Voucher WiFi Resmi (Stok Admin)</h3>{secret('Kode Voucher WiFi', wifiVoucherCode, 'wifi-code', false)}{(result?.wifiSsid || currentOrder.wifiSsid) && <p className="text-xs text-fg-muted">Jaringan: <span className="font-semibold text-fg">{result?.wifiSsid || currentOrder.wifiSsid}</span></p>}</section>}
          {mayReveal && isPremium && credentials.length > 0 && <section className="rounded-2xl border border-gold-500/30 bg-ink-800 p-5 sm:p-6 space-y-4"><h3 className="flex items-center gap-2 text-sm font-semibold text-gold-300"><KeyRound size={18} />Data akun premium</h3>{credentials.map((credential, index) => <div key={index} className="space-y-2"><p className="text-xs text-fg-muted">Akun {index + 1}</p>{secret(`Email / username akun ${index + 1}`, credential.email, `email-${index}`, false)}{credential.password && secret(`Kata sandi akun ${index + 1}`, credential.password, `password-${index}`)}</div>)}<p className="text-xs text-fg-muted flex items-start gap-2"><LockKeyhole size={14} className="shrink-0" />Jangan membagikan data akses ini kepada orang lain.</p></section>}
          {mayReveal && !isWifi && (serialNumber || (isPremium && wifiVoucherCode)) && <section className="rounded-2xl border border-gold-500/35 bg-ink-800 p-4 space-y-3"><h3 className="font-semibold text-sm flex items-center gap-2 text-gold-300"><ShieldCheck size={18} />Hasil pemenuhan produk</h3>{serialNumber && secret('Serial Number / Token', typedSn || serialNumber, 'serial', false)}{isPremium && wifiVoucherCode && secret('Kode lisensi', wifiVoucherCode, 'license', false)}</section>}
          {mayReveal && (result?.premiumInstructions || result?.notes) && <div className="rounded-xl border border-ink-700 bg-ink-800 p-4 text-xs whitespace-pre-line text-fg-muted leading-relaxed">{result.premiumInstructions || result.notes}</div>}
          <section><h3 className="font-semibold text-sm mb-3 tracking-tight text-fg">Rincian Pembelian</h3><div className="divide-y divide-ink-700 border border-ink-700 rounded-xl bg-ink-800/50">{currentOrder.items.map((item, index) => <div key={`${item.productId}-${index}`} className="p-4 flex items-start gap-3"><ProductLogo provider={item.provider} name={item.productName} category={item.category} iconUrl={item.iconUrl} size="md" /><div className="min-w-0 flex-1"><h4 className="text-sm font-semibold break-words text-fg">{item.productName}</h4>{item.variantName && <p className="text-xs text-fg-muted mt-1">{item.variantName}</p>}<p className="text-xs text-fg-muted mt-1 break-all">{item.targetNumberOrAccount || currentOrder.targetDestination}</p>{item.networkLocation && <p className="text-xs text-fg-muted mt-1">{item.networkLocation}</p>}</div><p className="text-sm font-display font-semibold tabular-nums text-gold-300">{formatRupiah(item.sellingPrice)}</p></div>)}</div></section>
          <dl className="space-y-2 text-xs text-fg-muted"><div className="flex justify-between gap-3"><dt>Metode pembayaran</dt><dd className="text-fg">{currentOrder.paymentMethod || 'Belum ditetapkan'}</dd></div><div className="flex justify-between gap-3"><dt>Subtotal</dt><dd className="tabular-nums">{formatRupiah(currentOrder.subtotal)}</dd></div><div className="flex justify-between gap-3"><dt>Biaya layanan</dt><dd className="tabular-nums">{formatRupiah(currentOrder.adminFee)}</dd></div>{currentOrder.discount > 0 && <div className="flex justify-between text-success"><dt>Diskon</dt><dd>-{formatRupiah(currentOrder.discount)}</dd></div>}{currentOrder.paidAt && <div className="flex justify-between gap-3"><dt>Dibayar pada</dt><dd className="text-right">{formatDateWIB(currentOrder.paidAt)}</dd></div>}{currentOrder.fulfilledAt && <div className="flex justify-between gap-3"><dt>Dikirim pada</dt><dd className="text-right">{formatDateWIB(currentOrder.fulfilledAt)}</dd></div>}</dl>
        </>}
      </div>
      <footer className="shrink-0 border-t border-ink-700 px-4 sm:px-7 py-3 sm:py-4 flex items-center justify-between gap-3 bg-ink-950"><p className="text-[11px] text-fg-muted flex items-center gap-1.5"><ShieldCheck size={14} className="text-success" />Status terverifikasi server</p><div className="flex items-center gap-2"><button type="button" disabled={!currentOrder} onClick={handleShareWhatsApp} className="text-xs font-semibold text-success hover:brightness-110 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-success/10 border border-success/25 cursor-pointer disabled:opacity-40"><Share2 size={13} />WhatsApp</button><button type="button" disabled={loading} onClick={() => setRefresh(v => v + 1)} className="text-xs font-semibold text-gold-300 hover:text-gold-400 flex items-center gap-2 px-3 py-2 cursor-pointer disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Perbarui</button></div></footer>
    </motion.div>
  </div>;
}
