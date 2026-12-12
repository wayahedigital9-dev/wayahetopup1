import React, { useState, useEffect, useRef } from 'react';
import { Home, ReceiptText, Zap, Tag, User } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { triggerHaptic, ease } from '../lib/motion';

interface MobileBottomNavProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
}

export function MobileBottomNav({ currentTab, onNavigate }: MobileBottomNavProps) {
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 80 && y > lastScrollY.current + 12) {
        setHidden(true);
      } else if (y < lastScrollY.current - 8 || y <= 40) {
        setHidden(false);
      }
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNav = (tab: string) => {
    triggerHaptic(8);
    onNavigate(tab);
  };

  const navItems = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'transaksi', label: 'Transaksi', icon: ReceiptText },
    { id: 'pulsa', label: 'Top Up', icon: Zap, isCenter: true },
    { id: 'kuota', label: 'Promo', icon: Tag },
    { id: 'akun', label: 'Akun', icon: User },
  ];

  return (
    <motion.nav
      aria-label="Navigasi bawah seluler"
      initial={false}
      animate={hidden && !reduced ? { y: 96, opacity: 0 } : { y: 0, opacity: 1 }}
      transition={{ duration: reduced ? 0.01 : 0.25, ease }}
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden glass border-t border-ink-700/80 pb-safe px-2"
    >
      <div className="max-w-md sm:max-w-xl mx-auto grid grid-cols-5 items-end h-[64px]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.id === 'pulsa'
              ? ['pulsa', 'wifi', 'premium'].includes(currentTab)
              : currentTab === item.id;

          if (item.isCenter) {
            return (
              <div key={item.id} className="flex flex-col items-center justify-end pb-1.5 relative">
                <motion.button
                  type="button"
                  whileTap={reduced ? undefined : { scale: 0.94 }}
                  onClick={() => handleNav(item.id)}
                  aria-label="Top Up Cepat"
                  className=" -mt-6 w-13 h-13 rounded-full bg-gradient-to-br from-gold-300 via-gold-500 to-gold-600 text-ink-950 shadow-[var(--shadow-gold)] border-2 border-ink-950 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                >
                  <Icon size={22} className="fill-current" />
                </motion.button>
                <span
                  className={`text-[10px] font-bold mt-1 ${
                    isActive ? 'text-gold-300' : 'text-fg-muted'
                  }`}
                >
                  {item.label}
                </span>
              </div>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-label={item.label}
              className="relative flex flex-col items-center justify-center min-h-[48px] py-1.5 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-xl"
            >
              {isActive && (
                <motion.div
                  layoutId={reduced ? undefined : 'nav-pill'}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute top-1 w-9 h-1 rounded-full bg-gold-400"
                />
              )}
              <motion.div
                animate={isActive && !reduced ? { y: -2 } : { y: 0 }}
                transition={{ duration: 0.18 }}
              >
                <Icon
                  size={20}
                  strokeWidth={isActive ? 2.25 : 1.75}
                  className={isActive ? 'text-gold-300' : 'text-fg-muted'}
                />
              </motion.div>
              <span
                className={`text-[10px] mt-1 font-semibold ${
                  isActive ? 'text-gold-300' : 'text-fg-muted'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
}
