import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { formatRupiah } from '../../utils/operator';
import { Button } from './Button';
import { ease } from '../../lib/motion';

export interface PriceBarProps {
  visible: boolean;
  label?: string;
  total: number;
  buttonText?: string;
  loading?: boolean;
  disabled?: boolean;
  onAction: () => void;
}

export function PriceBar({
  visible,
  label = 'Total Pembayaran',
  total,
  buttonText = 'Bayar Sekarang',
  loading = false,
  disabled = false,
  onAction,
}: PriceBarProps) {
  const reduced = useReducedMotion();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 32 }}
          transition={{ duration: reduced ? 0.01 : 0.25, ease }}
          className="fixed bottom-16 lg:bottom-4 left-0 right-0 z-30 px-3 sm:px-6 pointer-events-none"
        >
          <div className="max-w-[780px] mx-auto pointer-events-auto glass rounded-[20px] p-3 sm:px-5 sm:py-3.5 shadow-2xl border border-gold-500/30 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-fg-muted font-medium truncate">{label}</p>
              <p className="font-display font-bold text-lg sm:text-xl text-gold-300 tabular-nums leading-tight">
                {formatRupiah(total)}
              </p>
            </div>
            <Button
              variant="gold"
              size="md"
              loading={loading}
              disabled={disabled}
              onClick={onAction}
              className="shrink-0 px-5"
            >
              <span>{buttonText}</span>
              <ArrowRight size={16} />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
