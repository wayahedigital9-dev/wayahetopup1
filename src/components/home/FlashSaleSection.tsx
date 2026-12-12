import React, { useState, useEffect, useMemo } from 'react';
import { Flame, Clock, Zap } from 'lucide-react';
import { Product } from '../../types';
import { formatRupiah } from '../../utils/operator';
import { triggerHaptic } from '../../lib/motion';

interface FlashSaleSectionProps {
  products: Product[];
  onSelectProductToCheckout: (product: Product) => void;
}

export function FlashSaleSection({ products, onSelectProductToCheckout }: FlashSaleSectionProps) {
  const [secondsLeft, setSecondsLeft] = useState(3 * 3600 + 42 * 60 + 18);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 4 * 3600));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const flashProducts = useMemo(() => {
    const discounted = products.filter(
      (p) => p.isActive !== false && ((p.discountPrice && p.discountPrice > p.sellingPrice) || Boolean(p.badge))
    );
    return (discounted.length > 0 ? discounted : products.filter((p) => p.isActive !== false)).slice(0, 8);
  }, [products]);

  if (flashProducts.length === 0) return null;

  const hrs = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <section aria-label="Flash Sale">
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-danger/15 border border-danger/30 text-danger flex items-center justify-center">
            <Flame size={17} />
          </div>
          <div>
            <h2 className="font-display font-bold text-base sm:text-xl text-fg flex items-center gap-2">
              <span>Flash Sale</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-500/15 text-gold-300 border border-gold-500/30">
                HEMAT
              </span>
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-display font-bold tabular-nums">
          <Clock size={14} className="text-gold-400" />
          <span className="px-2 py-1 rounded-lg bg-ink-800 border border-ink-700 text-gold-300">{hrs}</span>
          <span className="text-fg-subtle">:</span>
          <span className="px-2 py-1 rounded-lg bg-ink-800 border border-ink-700 text-gold-300">{mins}</span>
          <span className="text-fg-subtle">:</span>
          <span className="px-2 py-1 rounded-lg bg-ink-800 border border-ink-700 text-gold-300">{secs}</span>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto scrollbar-none snap-x snap-mandatory pb-2">
        {flashProducts.map((p, idx) => {
          const soldPct = Math.min(92, 54 + ((idx * 11) % 35));
          const fakeOrig = p.discountPrice && p.discountPrice > p.sellingPrice ? p.discountPrice : Math.round(p.sellingPrice * 1.15);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onSelectProductToCheckout(p);
              }}
              className="snap-start shrink-0 w-[min(68vw,230px)] sm:w-[230px] md:w-[240px] text-left p-4 rounded-[var(--radius-card)] bg-ink-800 border border-ink-700/80 hover:border-gold-500/45 shadow-[var(--shadow-card)] transition-all cursor-pointer space-y-2.5 active:scale-[0.97]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gold-500/15 text-gold-300 border border-gold-500/30">
                  {p.provider || p.categoryId}
                </span>
                <Zap size={13} className="text-gold-400 shrink-0" />
              </div>

              <p className="font-semibold text-xs sm:text-sm text-fg line-clamp-2 min-h-[36px]">
                {p.name}
              </p>

              <div className="space-y-0.5">
                <p className="font-display font-bold text-base text-gold-300 tabular-nums">
                  {formatRupiah(p.sellingPrice)}
                </p>
                <p className="text-[11px] text-fg-subtle line-through tabular-nums">
                  {formatRupiah(fakeOrig)}
                </p>
              </div>

              <div className="space-y-1">
                <div className="w-full h-1.5 rounded-full bg-ink-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-gold-400 to-violet-500"
                    style={{ width: `${soldPct}%` }}
                  />
                </div>
                <p className="text-[10px] text-fg-muted">Terjual {soldPct}%</p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
