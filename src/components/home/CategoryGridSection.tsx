import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Smartphone,
  Wifi,
  Gamepad2,
  Zap,
  Wallet,
  Ticket,
  Crown,
  Radio,
} from 'lucide-react';
import { fadeUp, stagger, tap, triggerHaptic } from '../../lib/motion';

interface CategoryGridSectionProps {
  onNavigate: (tab: string) => void;
  onScrollToSection?: (id: string) => void;
}

const CATEGORIES = [
  { id: 'pulsa', label: 'Pulsa', icon: Smartphone, target: 'pulsa', accent: 'text-gold-300' },
  { id: 'kuota', label: 'Paket Data', icon: Wifi, target: 'kuota', accent: 'text-violet-400' },
  { id: 'game', label: 'Game', icon: Gamepad2, target: 'section:katalog-layanan', accent: 'text-gold-400' },
  { id: 'pln', label: 'PLN Token', icon: Zap, target: 'pulsa', accent: 'text-warning' },
  { id: 'ewallet', label: 'E-Wallet', icon: Wallet, target: 'pulsa', accent: 'text-success' },
  { id: 'voucher', label: 'Voucher', icon: Ticket, target: 'section:katalog-layanan', accent: 'text-info' },
  { id: 'premium', label: 'Premium', icon: Crown, target: 'premium', accent: 'text-gold-300' },
  { id: 'wifi', label: 'WiFi', icon: Radio, target: 'wifi', accent: 'text-violet-400' },
];

export function CategoryGridSection({ onNavigate, onScrollToSection }: CategoryGridSectionProps) {
  const reduced = useReducedMotion();

  const handleClick = (target: string) => {
    triggerHaptic(8);
    if (target.startsWith('section:')) {
      const id = target.replace('section:', '');
      onScrollToSection?.(id);
    } else {
      onNavigate(target);
    }
  };

  return (
    <section aria-label="Kategori Layanan Digital">
      <div className="flex items-center justify-between mb-3.5 gap-2">
        <h2 className="font-display font-bold text-fluid-title text-fg">
          Kategori Layanan
        </h2>
        <span className="text-[11px] sm:text-xs text-fg-muted shrink-0">Proses Otomatis 24/7</span>
      </div>

      <motion.div
        variants={reduced ? undefined : stagger}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: 0.2 }}
        className="grid grid-cols-2 min-[360px]:grid-cols-4 md:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3"
      >
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <motion.button
              key={cat.id}
              type="button"
              variants={reduced ? undefined : fadeUp}
              whileTap={reduced ? undefined : tap}
              onClick={() => handleClick(cat.target)}
              className="group flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] rounded-[var(--radius-card)] bg-ink-800 border border-ink-700/80 hover:border-gold-500/45 shadow-[var(--shadow-card)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              <div className="w-10 h-10 rounded-full bg-ink-700/80 group-hover:bg-gold-500/15 border border-white/5 group-hover:border-gold-500/35 flex items-center justify-center transition-colors">
                <Icon size={20} strokeWidth={1.75} className={cat.accent} />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-fg text-center leading-tight">
                {cat.label}
              </span>
            </motion.button>
          );
        })}
      </motion.div>
    </section>
  );
}
