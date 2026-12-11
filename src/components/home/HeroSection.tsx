import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { HeroPromoSlide, PromoBanner } from '../../types';
import { ease, isSaveDataMode, triggerHaptic } from '../../lib/motion';

interface HeroSectionProps {
  slides: HeroPromoSlide[];
  banners?: PromoBanner[];
  onNavigate: (tab: string) => void;
}

export function HeroSection({ slides, banners = [], onNavigate }: HeroSectionProps) {
  const reduced = useReducedMotion();
  const saveData = isSaveDataMode();

  const items = React.useMemo(() => {
    const activeBanners = banners.filter((b) => b.isActive);
    if (activeBanners.length > 0) {
      return activeBanners.map((b) => ({
        id: b.id,
        badge: b.badge || 'PROMO EKSKLUSIF',
        title: b.title,
        subtitle: b.subtitle,
        imageUrl: b.imageUrl,
        ctaText: b.ctaText || 'Top Up Sekarang',
        ctaTarget: b.ctaCategory || 'pulsa',
      }));
    }
    return slides
      .filter((s) => s.isActive !== false)
      .map((s) => ({
        id: s.id,
        badge: s.badge || 'INSTAN 24 JAM',
        title: s.title,
        subtitle: s.subtitle || 'Transaksi otomatis, harga transparan, dan bergaransi.',
        imageUrl: (s as any).imageUrl || '',
        ctaText: s.ctaText || 'Mulai Top Up',
        ctaTarget: s.ctaCategory || 'pulsa',
      }));
  }, [slides, banners]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (index >= items.length) setIndex(0);
  }, [items.length, index]);

  useEffect(() => {
    if (items.length <= 1 || paused || reduced || saveData) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [items.length, paused, reduced, saveData]);

  const current = items[index] || {
    id: 'default',
    badge: 'MIDNIGHT GOLD EDITION',
    title: 'Top Up Game & Pulsa Kilat 24 Jam',
    subtitle: 'Proses otomatis hitungan detik, pembayaran QRIS instan, dan harga reseller.',
    imageUrl: '',
    ctaText: 'Top Up Sekarang',
    ctaTarget: 'pulsa',
  };

  const goPrev = () => {
    triggerHaptic(6);
    setIndex((prev) => (prev - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
  };

  const goNext = () => {
    triggerHaptic(6);
    setIndex((prev) => (prev + 1) % Math.max(1, items.length));
  };

  return (
    <section
      aria-label="Promo Unggulan"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative w-full"
    >
      <div className="relative w-full aspect-[16/7] sm:aspect-[21/7] min-h-[190px] max-h-[380px] rounded-[var(--radius-sheet)] overflow-hidden bg-ink-900 border border-ink-700/80 shadow-[var(--shadow-card)]">
        {/* Abstract Midnight Gold Mesh Background */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(212,169,74,0.22),transparent_48%),radial-gradient(circle_at_15%_85%,rgba(139,92,246,0.22),transparent_52%)]"
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.4, ease }}
            drag={items.length > 1 && !reduced ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.x < -50) goNext();
              if (info.offset.x > 50) goPrev();
            }}
            className="absolute inset-0 flex items-center"
          >
            {current.imageUrl && !saveData && (
              <img
                src={current.imageUrl}
                alt={current.title}
                className="absolute inset-0 w-full h-full object-cover opacity-35"
                loading="lazy"
                width={1200}
                height={400}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-ink-950/95 via-ink-950/75 to-ink-950/20" />

            <div className="relative z-10 px-5 sm:px-10 py-6 max-w-2xl space-y-2.5 sm:space-y-3.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-xs font-bold tracking-wider uppercase bg-gold-500/15 text-gold-300 border border-gold-500/35">
                <Sparkles size={12} className="text-gold-400" />
                {current.badge}
              </span>

              <h1 className="font-display font-bold text-xl sm:text-3xl lg:text-4xl leading-tight text-fg">
                {current.title}
              </h1>

              <p className="text-xs sm:text-sm text-fg-muted line-clamp-2 max-w-lg">
                {current.subtitle}
              </p>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onNavigate(current.ctaTarget || 'pulsa');
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-[14px] bg-gradient-to-r from-gold-400 via-gold-500 to-gold-600 text-ink-950 font-display font-bold text-xs sm:text-sm shadow-[var(--shadow-gold)] hover:brightness-105 active:scale-[0.97] transition-all cursor-pointer"
                >
                  <span>{current.ctaText}</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Controls */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Slide sebelumnya"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full glass items-center justify-center text-fg hover:border-gold-500/50 cursor-pointer"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Slide berikutnya"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full glass items-center justify-center text-fg hover:border-gold-500/50 cursor-pointer"
            >
              <ChevronRight size={18} />
            </button>

            {/* Gold Progress Bars */}
            <div className="absolute bottom-3 left-5 sm:left-10 z-20 flex items-center gap-1.5">
              {items.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`Pilih slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === index
                      ? 'w-8 bg-gradient-to-r from-gold-300 to-gold-500'
                      : 'w-2 bg-ink-600 hover:bg-fg-subtle'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
