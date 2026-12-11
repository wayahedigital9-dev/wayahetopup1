import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
import { ToastMessage } from '../types';
import { ease } from '../lib/motion';

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const ToastItem: React.FC<{ toast: ToastMessage; onDismiss: (id: string) => void }> = ({ toast, onDismiss }) => {
  const reduced = useReducedMotion();
  const duration = toast.type === 'success' ? 1800 : toast.type === 'error' ? 3500 : 2500;

  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), duration);
    return () => clearTimeout(timer);
  }, [toast.id, duration, onDismiss]);

  let accentClass = 'border-info/35 text-fg';
  let icon = <Info size={18} className="text-info shrink-0" />;
  let progressColor = 'bg-info';

  if (toast.type === 'success') {
    accentClass = 'border-success/40 text-fg';
    icon = <CheckCircle2 size={18} className="text-success shrink-0" />;
    progressColor = 'bg-success';
  } else if (toast.type === 'error') {
    accentClass = 'border-danger/40 text-fg';
    icon = <AlertCircle size={18} className="text-danger shrink-0" />;
    progressColor = 'bg-danger';
  } else if (toast.type === 'warning') {
    accentClass = 'border-warning/40 text-fg';
    icon = <AlertTriangle size={18} className="text-warning shrink-0" />;
    progressColor = 'bg-warning';
  }

  return (
    <motion.div
      layout
      id={`toast-${toast.id}`}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }}
      transition={{ duration: reduced ? 0.01 : 0.22, ease }}
      className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 p-3.5 rounded-[16px] glass shadow-2xl border ${accentClass}`}
      role="alert"
    >
      <div className="pt-0.5">{icon}</div>
      <div className="flex-1 min-w-0 pr-1">
        <p className="font-display text-xs sm:text-sm font-bold leading-tight text-fg">{toast.title}</p>
        <p className="text-[11px] text-fg-muted mt-0.5 leading-snug">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="text-fg-subtle hover:text-fg p-1.5 rounded-lg hover:bg-ink-800/60 shrink-0 cursor-pointer transition-colors"
        aria-label="Tutup notifikasi"
      >
        <X size={15} />
      </button>

      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-ink-700/50">
        <div
          className={`h-full ${progressColor}`}
          style={{ animation: `shrinkWidth ${duration}ms linear forwards` }}
        />
      </div>
    </motion.div>
  );
};

export function ToastContainer({ toasts, onDismiss }: ToastProps) {
  return (
    <div
      id="toast-container"
      className="fixed top-4 left-3 right-3 md:top-auto md:bottom-6 md:right-6 md:left-auto z-50 flex flex-col gap-2.5 md:max-w-sm w-auto md:w-full pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
