import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { tap, triggerHaptic } from '../../lib/motion';

export interface ButtonProps {
  variant?: 'primary' | 'gold' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  loadingText?: string;
  fullWidth?: boolean;
  className?: string;
  children?: React.ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  id?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText = 'Memproses…',
  fullWidth = false,
  className = '',
  children,
  disabled,
  type = 'button',
  id,
  onClick,
}: ButtonProps) {
  const reduced = useReducedMotion();
  const isDisabled = disabled || loading;

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-gradient-to-r from-violet-500 to-violet-600 text-white shadow-[var(--shadow-violet)] hover:brightness-110 border border-violet-400/25',
    gold:
      'bg-gradient-to-r from-gold-400 via-gold-500 to-gold-600 text-ink-950 font-bold shadow-[var(--shadow-gold)] hover:brightness-105 border border-gold-300/40',
    ghost:
      'bg-transparent text-fg hover:bg-ink-800/80 border border-transparent',
    outline:
      'bg-ink-800/60 text-fg border border-ink-700 hover:border-gold-500/50 hover:bg-ink-800',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[40px] px-3.5 text-xs rounded-[12px]',
    md: 'min-h-[48px] px-5 text-sm rounded-[14px]',
    lg: 'min-h-[52px] px-6 text-base rounded-[14px]',
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!isDisabled) {
      triggerHaptic(8);
      onClick?.(e);
    }
  };

  return (
    <motion.button
      id={id}
      type={type}
      whileTap={reduced || isDisabled ? undefined : tap}
      disabled={isDisabled}
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-2 font-display font-semibold tracking-tight transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
    >
      {loading ? (
        <>
          <Loader2 size={16} className="animate-spin shrink-0" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}
