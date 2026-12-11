import React from 'react';
import { triggerHaptic } from '../../lib/motion';

export interface ChipProps {
  active?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const Chip: React.FC<ChipProps> = ({ active = false, icon, children, className = '', onClick }) => {
  return (
    <button
      type="button"
      onClick={(e) => {
        triggerHaptic(6);
        onClick?.(e);
      }}
      className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 snap-start transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
        active
          ? 'bg-gradient-to-r from-gold-400 to-gold-500 text-ink-950 font-bold shadow-[var(--shadow-gold)]'
          : 'bg-ink-800 text-fg-muted border border-ink-700 hover:text-fg hover:border-ink-600'
      } ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
