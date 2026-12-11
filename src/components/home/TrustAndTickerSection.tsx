import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, animate, useReducedMotion } from 'motion/react';
import { Zap, ShieldCheck, Headphones, BadgeDollarSign, Activity } from 'lucide-react';

function CountUp({ target, suffix = '' }: { target: number; suffix?: string }) {
  const reduced = useReducedMotion();
  const motionVal = useMotionValue(reduced ? target : 0);
  const [display, setDisplay] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      setDisplay(target);
      return;
    }
    const controls = animate(motionVal, target, {
      duration: 1,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [target, reduced, motionVal]);

  return (
    <span className="font-display font-bold tabular-nums">
      {display.toLocaleString('id-ID')}
      {suffix}
    </span>
  );
}

const SAMPLE_TICKERS = [
  { phone: '0812-xxxx-48', item: 'Telkomsel 10K', ago: '1 menit lalu' },
  { phone: '0857-xxxx-91', item: 'Mobile Legends 86 Diamond', ago: '2 menit lalu' },
  { phone: '0878-xxxx-23', item: 'XL Xtra Combo 15GB', ago: '3 menit lalu' },
  { phone: '0896-xxxx-77', item: 'Token PLN 50.000', ago: '5 menit lalu' },
];

export function TrustAndTickerSection() {
  const [tickerIdx, setTickerIdx] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % SAMPLE_TICKERS.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [reduced]);

  const currentTicker = SAMPLE_TICKERS[tickerIdx];

  const pillars = [
    { icon: Zap, title: 'Proses Instan', value: 3, suffix: ' Detik', desc: 'Pengiriman otomatis 24/7' },
    { icon: BadgeDollarSign, title: 'Harga Bersaing', value: 1200, suffix: '+', desc: 'Produk resmi & reseller' },
    { icon: Headphones, title: 'CS Siaga', value: 24, suffix: ' Jam', desc: 'Respon cepat setiap hari' },
    { icon: ShieldCheck, title: 'QRIS Aman', value: 100, suffix: '%', desc: 'Verifikasi otomatis instan' },
  ];

  return (
    <section aria-label="Keunggulan WayaheDigital" className="space-y-4">
      {/* Live Transaction Ticker */}
      <div className="glass rounded-full px-4 py-2.5 border border-ink-700/80 flex items-center gap-3 overflow-hidden">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-success shrink-0">
          <Activity size={13} className="animate-pulse" />
          <span>LIVE</span>
        </span>
        <div className="flex-1 min-w-0 h-5 relative overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.p
              key={tickerIdx}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className="text-xs text-fg-muted truncate"
            >
              <strong className="text-fg">{currentTicker.phone}</strong> membeli{' '}
              <strong className="text-gold-300">{currentTicker.item}</strong> · {currentTicker.ago}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>

      {/* Trust Pillars */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="p-4 rounded-[var(--radius-card)] bg-ink-800 border border-ink-700/80 shadow-[var(--shadow-card)] space-y-2"
            >
              <div className="w-9 h-9 rounded-full bg-gold-500/15 border border-gold-500/30 text-gold-300 flex items-center justify-center">
                <Icon size={17} />
              </div>
              <div className="text-lg sm:text-xl text-fg">
                <CountUp target={item.value} suffix={item.suffix} />
              </div>
              <div>
                <p className="font-display font-bold text-xs sm:text-sm text-fg">{item.title}</p>
                <p className="text-[11px] text-fg-muted">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
