import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  X,
  ShieldCheck,
  QrCode,
  RefreshCw,
  Copy,
  Check,
  Smartphone,
  ExternalLink,
  Zap,
  Download,
  CreditCard,
  ChevronDown,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GoldConfetti } from './ui/GoldConfetti';
import { triggerHaptic } from '../lib/motion';
import { playSound, isSoundEnabled, setSoundEnabled, unlockAudio } from '../lib/sound';
import QRCode from 'qrcode';
import { Order } from '../types';
import { formatRupiah } from '../utils/operator';
import {
  generateDynamicQRIS,
  convertStaticToDynamicQRIS
} from '../utils/qris';
import { storage } from '../services/storage';
import { apiAdapter } from '../services/apiAdapter';

interface PaymentDialogProps {
  order: Order;
  /** Referensi transaksi gateway (QRIS/VA). Nilai dari server saat order dibuat. */
  gatewayRefId: string;
  isOpen: boolean;
  onClose: () => void;
  onSimulateResult: (status: 'PAID' | 'FAILED' | 'EXPIRED', method: string, withFulfillmentError?: boolean) => void;
  onCopyText: (text: string, label: string) => void;
}

export function PaymentDialog({
  order,
  gatewayRefId,
  isOpen,
  onClose,
  onSimulateResult,
  onCopyText,
}: PaymentDialogProps) {
  const [loadingDeposit, setLoadingDeposit] = useState<boolean>(false);
  const [pollStatus, setPollStatus] = useState<string>('Menunggu scan pembayaran QRIS...');
  const [isCheckingManual, setIsCheckingManual] = useState<boolean>(false);
  const [isPaymentSuccess, setIsPaymentSuccess] = useState<boolean>(false);
  const [copiedNominal, setCopiedNominal] = useState<boolean>(false);
  const [copiedInvoice, setCopiedInvoice] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(900); // 15 menit
  const [qrImgError, setQrImgError] = useState<boolean>(false);
  const [localQrDataUrl, setLocalQrDataUrl] = useState<string>('');
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const reduced = useReducedMotion();

  useEffect(() => {
    if (isOpen) {
      unlockAudio();
      playSound('qrReady');
    }
  }, [isOpen]);

  const countdownTimerRef = useRef<any>(null);
  const pollingTimerRef = useRef<any>(null);

  const settings = storage.getSettings();
  // Virtual Account: nomor VA dikirim server saat order dibuat (channel VA dipilih pembeli).
  const vaNumber = String(order?.vaNumber || '').trim();
  const isVA = vaNumber.length > 0;
  const gatewayProvider = String(order?.paymentGatewayProvider || settings.paymentGatewayProvider || 'KLIKQRIS').toUpperCase();
  const gatewayTitle = gatewayProvider === 'KLIKQRIS'
    ? 'KlikQRIS'
    : gatewayProvider === 'KIPAY'
    ? 'KiPay QRIS'
    : 'Qiospay QRIS';
  const merchantStoreName = gatewayProvider === 'KLIKQRIS'
    ? (settings.klikqrisMerchantName || 'WAYAHE DIGITAL')
    : gatewayProvider === 'KIPAY'
    ? (settings.kipayMerchantName || 'WAYAHE DIGITAL')
    : (settings.qiospayMerchantName || 'Waroeng Digital QP48797');
  const rawQrString = (order?.qrString || settings.qiospayQrString || settings.staticQrisString || '').trim();

  // Render only the QR payload issued for this canonical server order.
  const targetAmount = Number(order?.totalPayment ?? order?.totalAmount ?? 0);
  const activeQRString = typeof order?.qrString === 'string' && order.qrString.startsWith('000201') ? order.qrString : '';

  // Generate QR Code secara lokal langsung di browser (0 ms, aman dari blokir adblock/CORS)
  useEffect(() => {
    if (!activeQRString) { setLocalQrDataUrl(''); return; }
    let isMounted = true;
    QRCode.toDataURL(activeQRString, {
      width: 420,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (isMounted) {
          setLocalQrDataUrl(url);
          setQrImgError(false);
        }
      })
      .catch((err) => {
        console.warn('[QRIS Local Render Warning]:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [activeQRString]);

  const primaryQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=350x350&margin=10&data=${encodeURIComponent(activeQRString)}`;
  const fallbackQrUrl = `https://quickchart.io/qr?size=350&text=${encodeURIComponent(activeQRString)}`;
  // Prioritaskan Data URL lokal langsung dari memori browser, lalu fallback ke qrImage dari gateway (mis. KlikQRIS / KiPay)
  const gatewayQrImage = String((order as any)?.qrImage || (order as any)?.qrisImage || '').trim();
  const activeQrImage = activeQRString ? localQrDataUrl : gatewayQrImage;

  const orderId = order?.id;
  const invoiceNumber = order?.invoiceNumber;

  useEffect(() => {
    if (!isOpen || !orderId) return;

    setLoadingDeposit(false);
    setIsPaymentSuccess(false);
    setPollStatus(`Menunggu pembayaran via ${gatewayTitle}...`);
    setTimeLeft(900);
    setQrImgError(false);

    // Countdown Timer 15 Menit
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Cek segera saat modal terbuka, lalu polling setiap 2 detik tanpa request tumpang tindih.
    let consecutiveErrors = 0;
    let isPollingRequest = false;
    let stopped = false;
    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);

    const pollPaymentStatus = async () => {
      if (isPollingRequest || stopped) return;
      isPollingRequest = true;
      try {
        const checkResult = await apiAdapter.checkOrderStatus(invoiceNumber || orderId);
        consecutiveErrors = 0;
        let confirmedOrder = checkResult?.order;
        if (checkResult?.paymentStatus === 'PAID' && !confirmedOrder) {
          const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { credentials: 'same-origin', cache: 'no-store', headers: order.guestAccessToken ? { 'x-guest-token': order.guestAccessToken } : {} });
          if (response.ok) confirmedOrder = (await response.json()).data;
        }
        if (confirmedOrder?.id === orderId && confirmedOrder.paymentStatus === 'PAID') {
          stopped = true;
          if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
          if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
          setIsPaymentSuccess(true);

          if (checkResult.fulfillmentStatus === 'SUCCESS') {
            setPollStatus('Pembayaran Berhasil! Membuka rincian invoice...');
          } else if (checkResult.fulfillmentStatus === 'FAILED' || checkResult.fulfillmentStatus === 'MANUAL_REVIEW') {
            setPollStatus('Pembayaran berhasil, pengiriman produk dalam tinjauan admin.');
          } else {
            setPollStatus('Pembayaran terverifikasi! Menyiapkan produk...');
          }

          setTimeout(() => {
            onSimulateResult('PAID', order?.vaNumber ? ('VA ' + (order.vaBankName || order.vaBankCode || '')).trim() : 'QRIS');
          }, 400);
        }
      } catch (e) {
        consecutiveErrors++;
        if (consecutiveErrors >= 3) {
          setPollStatus(`Menghubungkan ke server pembayaran ${gatewayTitle}...`);
        }
      } finally {
        isPollingRequest = false;
      }
    };

    void pollPaymentStatus();
    pollingTimerRef.current = setInterval(() => {
      void pollPaymentStatus();
    }, 2000);

    return () => {
      stopped = true;
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    };
  }, [isOpen, orderId, gatewayTitle]);

  if (!isOpen || !order) return null;

  const formatMinutes = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleCopyNominal = () => {
    onCopyText(String(order.totalAmount), 'Nominal Pembayaran');
    setCopiedNominal(true);
    setTimeout(() => setCopiedNominal(false), 2000);
  };

  const handleCopyInvoice = () => {
    onCopyText(order.invoiceNumber, 'Nomor Invoice');
    setCopiedInvoice(true);
    setTimeout(() => setCopiedInvoice(false), 2000);
  };

  const handleManualCheckStatus = async () => {
    if (isCheckingManual) return;
    setIsCheckingManual(true);
    setPollStatus(`Memverifikasi pembayaran ${gatewayTitle}...`);
    try {
      const checkResult = await apiAdapter.checkOrderStatus(order.invoiceNumber || order.id);
      if (checkResult && checkResult.paymentStatus === 'PAID') {
        setIsPaymentSuccess(true);
        playSound('paid');
        if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
        if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
        if (checkResult.fulfillmentStatus === 'SUCCESS') {
          setPollStatus('✅ Pembayaran berhasil terverifikasi!');
        } else if (checkResult.fulfillmentStatus === 'FAILED' || checkResult.fulfillmentStatus === 'MANUAL_REVIEW') {
          setPollStatus('⚠️ Pembayaran terverifikasi, dalam antrean pemrosesan.');
        } else {
          setPollStatus('⏳ Pembayaran terverifikasi! Menyiapkan produk...');
        }
        setTimeout(() => {
          setIsCheckingManual(false);
          onSimulateResult('PAID', order?.vaNumber ? ('VA ' + (order.vaBankName || order.vaBankCode || '')).trim() : 'QRIS');
        }, 1000);
        return;
      }

      // Status response
      let msg = '⏳ Belum ada pembayaran terdeteksi. Silakan selesaikan scan di e-wallet/m-banking.';
      if (checkResult?.diagnosticCode === 'PROVIDER_NOT_CONFIGURED') {
        msg = `⚠️ Menunggu konfirmasi mutasi dari server ${gatewayTitle}...`;
      } else if (checkResult?.message) {
        msg = checkResult.message;
      }

      setTimeout(() => {
        setPollStatus(msg);
        setIsCheckingManual(false);
      }, 600);
    } catch (err: any) {
      setTimeout(() => {
        setPollStatus('⚠️ Terjadi kendala jaringan saat cek mutasi. Silakan coba lagi.');
        setIsCheckingManual(false);
      }, 600);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        id="snap-payment-dialog"
        className="bg-[#0E131F] rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-white/[0.08] text-slate-100 my-auto"
        role="dialog"
        aria-labelledby="snap-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header QRIS / VA Payment */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-ink-700/80 text-fg flex items-center justify-between bg-ink-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[14px] border border-gold-500/35 bg-gold-500/15 text-gold-300 flex items-center justify-center">
              <QrCode size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="snap-modal-title" className="font-display font-bold text-sm sm:text-base tracking-tight text-fg">
                  {isVA ? 'Pembayaran Virtual Account' : 'Pembayaran QRIS Instan'}
                </h2>
                {isVA ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/15 text-violet-400 border border-violet-500/30 uppercase tracking-wider flex items-center gap-1">
                    <CreditCard size={11} /> {order?.vaBankName || 'Virtual Account'}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-500/15 text-gold-300 border border-gold-500/30 uppercase tracking-wider flex items-center gap-1">
                    <Smartphone size={11} /> {gatewayTitle}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs text-fg-muted font-mono">
                  {order.invoiceNumber}
                </span>
                <button
                  onClick={handleCopyInvoice}
                  className="text-fg-muted hover:text-gold-300 text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                  title="Salin Invoice"
                >
                  {copiedInvoice ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                  <span>{copiedInvoice ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
                if (next) playSound('tap');
              }}
              aria-label={soundOn ? 'Matikan suara' : 'Aktifkan suara'}
              className="text-fg-muted hover:text-gold-300 p-2 rounded-xl hover:bg-ink-800 transition-colors cursor-pointer"
            >
              {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button
              onClick={onClose}
              className="text-fg-muted hover:text-fg p-2 rounded-xl hover:bg-ink-800 transition-colors cursor-pointer"
              aria-label="Tutup popup pembayaran"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Amount Summary & Circular Ring Countdown */}
        <div className="shrink-0 bg-ink-950/90 px-4 sm:px-5 py-3 border-b border-ink-700/80 flex items-center justify-between gap-3">
          <div>
            <span className="text-[10px] text-fg-muted font-bold block uppercase tracking-wider">Total Tagihan</span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xl sm:text-2xl font-display font-bold text-gold-300 tabular-nums tracking-tight">
                {formatRupiah(order.totalAmount)}
              </span>
              <button
                onClick={handleCopyNominal}
                className="px-2.5 py-1 rounded-lg bg-ink-800 hover:bg-ink-700 text-[11px] font-semibold text-fg border border-ink-700 flex items-center gap-1 transition-all cursor-pointer"
              >
                {copiedNominal ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                <span>{copiedNominal ? 'Tersalin' : 'Salin nominal'}</span>
              </button>
            </div>
          </div>

          {/* Circular Ring Timer */}
          <div className="flex items-center gap-2.5">
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeWidth="3" className="text-ink-700" />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeDasharray={2 * Math.PI * 18}
                  strokeDashoffset={(2 * Math.PI * 18) * (1 - Math.max(0, Math.min(1, timeLeft / 900)))}
                  strokeLinecap="round"
                  className={`transition-all duration-1000 ${
                    timeLeft <= 30 ? 'text-danger animate-pulse' : timeLeft <= 60 ? 'text-warning' : 'text-gold-400'
                  }`}
                />
              </svg>
              <span className="absolute text-[10px] font-display font-bold tabular-nums text-fg">
                {formatMinutes(timeLeft)}
              </span>
            </div>
          </div>
        </div>

        {/* QRIS / VA Scrollable Body */}
        <div className="relative flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5 space-y-3.5 bg-ink-900">
          <GoldConfetti active={isPaymentSuccess} />

          {isPaymentSuccess && (
            <motion.div
              initial={reduced ? { opacity: 0 } : { opacity: 0, rotateX: -25 }}
              animate={{ opacity: 1, rotateX: 0 }}
              transition={{ duration: 0.4 }}
              className="relative p-4 rounded-[var(--radius-card)] bg-success/15 border border-success/45 flex flex-col items-center text-center gap-2 overflow-hidden"
            >
              {!reduced && (
                <motion.div
                  initial={{ opacity: 0.5 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="absolute inset-0 bg-success/30 pointer-events-none"
                />
              )}
              <motion.div
                initial={reduced ? undefined : { scale: 1.6, rotate: -12, opacity: 0 }}
                animate={{ scale: 1, rotate: -12, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                className="px-3 py-0.5 rounded-lg border-2 border-success text-success font-display font-extrabold text-xs tracking-widest uppercase mb-1"
              >
                LUNAS
              </motion.div>
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="text-success">
                <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.3" />
                <motion.path
                  d="M15 24.5L21 30.5L33.5 18"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: reduced ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.45 }}
                />
              </svg>
              <p className="font-display font-bold text-base text-success">Pembayaran Diterima!</p>
              <p className="text-xs text-fg-muted">Mengalihkan ke invoice transaksi…</p>
            </motion.div>
          )}

          {/* QR Container with Gold Border */}
          <div className="bg-ink-950 border-gold-gradient rounded-[var(--radius-card)] p-4 flex flex-col items-center text-center space-y-3 shadow-[var(--shadow-gold)]">
            {isVA ? (
              <div className="w-full space-y-3">
                <div className="text-center space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Nomor Virtual Account {order?.vaBankName || ''}</span>
                  <div className="text-2xl font-black text-white font-mono tracking-wider select-all">{vaNumber}</div>
                  <button
                    type="button"
                    onClick={() => onCopyText(vaNumber, 'Nomor Virtual Account')}
                    className="mt-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-slate-200 border border-white/[0.1] inline-flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Copy size={13} className="text-amber-400" /> Salin Nomor VA
                  </button>
                </div>
                <p className="text-[10.5px] text-slate-400 text-center leading-relaxed">
                  Transfer <strong className="text-amber-300">{formatRupiah(order.totalAmount)}</strong> tepat sampai digit terakhir melalui m-Banking / ATM ke nomor di atas. Nominal yang berbeda tidak akan terverifikasi otomatis.
                </p>
              </div>
            ) : (
            <div className="p-3 bg-white rounded-2xl shadow-xl relative flex items-center justify-center min-w-[200px] min-h-[200px]">
              {loadingDeposit ? (
                <div className="flex flex-col items-center gap-2 p-6 text-slate-500">
                  <RefreshCw size={28} className="animate-spin text-amber-500" />
                  <span className="text-xs font-semibold">Memuat QRIS...</span>
                </div>
              ) : activeQrImage ? (
                <img
                  src={activeQrImage}
                  alt={`QRIS Pembayaran ${gatewayTitle}`}
                  className={`w-44 h-44 sm:w-52 sm:h-52 object-contain rounded-lg transition-all ${timeLeft <= 0 ? 'blur-sm grayscale opacity-40' : ''}`}
                  onError={() => {
                    if (!localQrDataUrl) setQrImgError(true);
                  }}
                />
              ) : (
                <div className="w-44 h-44 sm:w-52 sm:h-52 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <RefreshCw size={24} className="animate-spin text-amber-500" />
                  <span className="text-[11px] font-medium">Menyiapkan barcode...</span>
                </div>
              )}
            </div>
            )}

            {/* Merchant Name */}
            <div className="w-full text-center px-2">
              <div className="text-xs font-bold text-white font-mono tracking-wide">
                {merchantStoreName}
              </div>
            </div>

            {/* Quick Actions for QRIS (Download & Salin String) */}
            {!isVA && (
            <div className="flex items-center gap-2 w-full justify-center pt-1">
              {activeQrImage && (
                <a
                  href={activeQrImage}
                  download={`QRIS-${order.invoiceNumber}.png`}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-300 hover:text-white border border-white/[0.08] flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                >
                  <Download size={13} className="text-emerald-400" />
                  <span>Unduh QRIS</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onCopyText(activeQRString, 'Kode String QRIS')}
                className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-300 hover:text-white border border-white/[0.08] flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              >
                <Copy size={13} className="text-amber-400" />
                <span>Salin String QRIS</span>
              </button>
            </div>
            )}

            {/* Status Poll Indicator */}
            <div className={`w-full flex items-center justify-center gap-2 text-[11px] px-3.5 py-2 rounded-2xl transition-all ${isPaymentSuccess
                ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                : 'bg-white/[0.04] text-slate-300 border border-white/[0.08]'
              }`}>
              <span className={`w-2 h-2 rounded-full shrink-0 ${isPaymentSuccess ? 'bg-emerald-400 animate-ping' : 'bg-amber-400 animate-pulse'}`} />
              <span className="font-medium font-mono text-center text-xs">{pollStatus}</span>
            </div>
          </div>

          {/* Instruksi Singkat Accordion */}
          <div className="bg-ink-950/70 rounded-[16px] border border-ink-700/80 text-xs text-fg-muted overflow-hidden">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setGuideOpen((v) => !v);
              }}
              className="w-full flex items-center justify-between p-3.5 font-display font-bold text-fg cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Smartphone size={14} className="text-gold-400" />
                <span>Cara Pembayaran</span>
              </span>
              <ChevronDown size={15} className={`transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
            </button>
            {guideOpen && (
              <ol className="list-decimal list-inside space-y-1 px-3.5 pb-3.5 text-fg-muted text-[11px] leading-relaxed">
                {isVA ? (
                  <>
                    <li>Buka m-Banking / ATM, pilih menu <strong>Transfer ke Virtual Account</strong> ({order?.vaBankName || 'bank penerbit'}).</li>
                    <li>Masukkan nomor VA <strong className="font-mono text-fg">{vaNumber}</strong>.</li>
                    <li>Masukkan nominal <strong className="text-gold-300">{formatRupiah(order.totalAmount)}</strong> persis, lalu selesaikan transfer.</li>
                  </>
                ) : (
                  <>
                    <li>Buka aplikasi m-Banking (BCA, Mandiri, BRI, BNI) atau E-Wallet (GoPay, OVO, DANA, ShopeePay).</li>
                    <li>Pilih menu <strong>Scan QRIS</strong> lalu arahkan kamera ke barcode di atas.</li>
                    <li>Periksa nama toko <strong className="text-fg">{merchantStoreName}</strong> dan nominal <strong className="text-gold-300">{formatRupiah(order.totalAmount)}</strong>, lalu konfirmasi bayar.</li>
                  </>
                )}
              </ol>
            )}
          </div>

        </div>

        {/* Sticky Action Footer */}
        <div className="shrink-0 p-3.5 sm:p-4 border-t border-white/[0.08] bg-[#0A0D14]/95 backdrop-blur-md space-y-2">
          <div>
            <button
              type="button"
              onClick={handleManualCheckStatus}
              disabled={isCheckingManual}
              className="w-full py-2.5 sm:py-3 px-4 bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md shadow-amber-950/40 disabled:opacity-50"
            >
              <RefreshCw size={14} className={isCheckingManual ? 'animate-spin text-slate-950' : ''} />
              <span>{isCheckingManual ? 'Mengecek Pembayaran...' : 'Cek Status Pembayaran'}</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 pt-0.5 text-[11px] text-slate-500">
            <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
            <span className="truncate">{isVA ? `Virtual Account ${order?.vaBankName || ''} • Diproses Otomatis oleh Qiospay`.trim() : `QRIS Standar Bank Indonesia • Diproses Otomatis oleh ${gatewayTitle}`}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PaymentDialog;
