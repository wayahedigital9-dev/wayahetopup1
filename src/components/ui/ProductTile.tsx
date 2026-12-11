import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Zap } from 'lucide-react';
import { ProductLogo } from '../ProductLogo';
import { formatRupiah } from '../../utils/operator';
import { tap, triggerHaptic } from '../../lib/motion';

export interface ProductTileProps {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  badge?: string;
  subtitle?: string;
  logoCategory?: string;
  logoImage?: string;
  selected?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  layoutGroupId?: string;
  onSelect?: () => void;
}

export const ProductTile: React.FC<ProductTileProps> = ({
  name,
  price,
  originalPrice,
  badge,
  subtitle,
  logoCategory,
  logoImage,
  selected = false,
  disabled = false,
  disabledReason,
  layoutGroupId = 'selected-ring',
  onSelect,
}) => {
  const reduced = useReducedMotion();

  const handleClick = () => {
    if (disabled) return;
    triggerHaptic(8);
    onSelect?.();
  };

  return (
    <motion.button
      type="button"
      disabled={disabled}
      whileTap={reduced || disabled ? undefined : tap}
      onClick={handleClick}
      className={`relative w-full text-left p-3.5 rounded-[var(--radius-card)] transition-all cursor-pointer select-none min-h-[96px] flex flex-col justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
        disabled
          ? 'bg-ink-900/70 border border-ink-700/60 opacity-55 grayscale cursor-not-allowed'
          : selected
            ? 'bg-ink-800 shadow-[var(--shadow-gold)]'
            : 'bg-ink-800 border border-ink-700/80 hover:border-gold-500/40 hover:-translate-y-0.5 shadow-[var(--shadow-card)]'
      }`}
    >
      {selected && !disabled && (
        <motion.div
          layoutId={reduced ? undefined : layoutGroupId}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="absolute inset-0 rounded-[var(--radius-card)] border-2 border-gold-400 pointer-events-none"
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {(logoImage || logoCategory) && (
            <div className="w-9 h-9 rounded-full bg-ink-700/90 ring-1 ring-white/10 flex items-center justify-center overflow-hidden shrink-0">
              {logoImage ? (
                <img src={logoImage} alt={name} className="w-full h-full object-cover" loading="lazy" width={36} height={36} />
              ) : (
                <ProductLogo name={name} category={logoCategory} size={20} />
              )}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-xs sm:text-sm text-fg leading-snug line-clamp-2">{name}</p>
            {subtitle && !disabled && (
              <p className="text-[11px] text-fg-muted mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        {selected && !disabled ? (
          <span className="w-5 h-5 rounded-full bg-gold-500 text-ink-950 flex items-center justify-center shrink-0">
            <Check size={12} strokeWidth={3} />
          </span>
        ) : badge && !disabled ? (
          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-500/15 text-gold-300 border border-gold-500/30 shrink-0">
            <Zap size={9} />
            {badge}
          </span>
        ) : null}
      </div>

      <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-ink-700/60">
        {disabled ? (
          <span className="text-[11px] font-semibold text-danger">
            {disabledReason || 'Gangguan / Stok habis'}
          </span>
        ) : (
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-display font-bold text-sm sm:text-base text-gold-300 tabular-nums">
              {formatRupiah(price)}
            </span>
            {originalPrice && originalPrice > price && (
              <span className="text-[11px] text-fg-subtle line-through tabular-nums">
                {formatRupiah(originalPrice)}
              </span>
            )}
          </div>
        )}
      </div>
    </motion.button>
  );
};
