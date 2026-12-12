import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion, PanInfo } from 'motion/react';
import { X } from 'lucide-react';
import { ease } from '../../lib/motion';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'md:max-w-lg',
}: BottomSheetProps) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleDragEnd = (_: any, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 500) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }}
            transition={{ duration: reduced ? 0.01 : 0.28, ease }}
            drag={reduced ? false : 'y'}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className={`relative z-10 w-full ${maxWidthClass} bg-ink-900 border border-ink-700 rounded-t-[var(--radius-sheet)] md:rounded-[var(--radius-sheet)] shadow-2xl max-h-modal-dvh flex flex-col overflow-hidden pb-safe`}
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing">
              <div className="w-10 h-1.5 rounded-full bg-ink-600" />
            </div>

            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-ink-700/80">
                <div className="min-w-0">
                  {title && <h3 className="font-display font-bold text-base text-fg truncate">{title}</h3>}
                  {subtitle && <p className="text-xs text-fg-muted mt-0.5 truncate">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  className="min-w-[44px] min-h-[44px] -mr-2 -my-2 flex items-center justify-center rounded-full text-fg-muted hover:text-fg hover:bg-ink-800 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            )}

            <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
