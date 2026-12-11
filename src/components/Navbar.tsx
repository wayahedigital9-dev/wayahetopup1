import React, { useState, useEffect } from 'react';
import {
  Search,
  User,
  Menu,
  X,
  LayoutDashboard,
  Smartphone,
  Radio,
  Sparkles,
  ReceiptText,
  ChevronRight,
  Sun,
  Moon,
  Send,
  Zap,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion, AnimatePresence, useScroll, useReducedMotion } from 'motion/react';
import { User as UserType } from '../types';
import { storage } from '../services/storage';
import { useTheme } from '../context/ThemeContext';
import { formatRupiah } from '../utils/operator';
import { ease, triggerHaptic } from '../lib/motion';
import { isSoundEnabled, setSoundEnabled, playSound } from '../lib/sound';

interface NavbarProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
  currentUser: UserType | null;
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
  logoUrl?: string;
  siteName?: string;
}

export function Navbar({
  currentTab,
  onNavigate,
  currentUser,
  onOpenAuth,
  onOpenAdmin,
  logoUrl: propLogoUrl,
  siteName: propSiteName,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [navSearchQuery, setNavSearchQuery] = useState('');
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());

  const { isDark, toggleTheme } = useTheme();
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();

  useEffect(() => {
    return scrollY.on('change', (latest) => {
      setScrolled(latest > 12);
    });
  }, [scrollY]);

  const currentSettings = storage.getSettings();
  const effectiveLogo = propLogoUrl || currentSettings.logoUrl;
  const effectiveName = propSiteName || currentSettings.siteName || 'WayaheDigital';

  const handleNav = (tab: string) => {
    triggerHaptic(6);
    onNavigate(tab);
    setMobileMenuOpen(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (navSearchQuery.trim()) {
      handleNav('home');
      window.dispatchEvent(new CustomEvent('app:search', { detail: navSearchQuery.trim() }));
      setSearchExpanded(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full select-none pt-safe">
      <div
        className={`px-4 sm:px-6 lg:px-8 py-2.5 transition-all duration-300 ${
          scrolled
            ? 'glass border-b border-ink-700/80 shadow-lg'
            : 'bg-ink-950/75 backdrop-blur-md border-b border-transparent'
        }`}
      >
        <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-3">
          {/* Brand & Logo */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            id="navbar-brand-logo"
            className="flex items-center gap-2.5 text-left group cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-xl"
          >
            {effectiveLogo && !logoLoadError ? (
              <div className="w-9 h-9 rounded-[12px] overflow-hidden border border-gold-500/30 bg-ink-800 flex items-center justify-center shrink-0 group-hover:border-gold-400 transition-colors">
                <img
                  src={effectiveLogo}
                  alt={effectiveName}
                  className="w-full h-full object-contain p-1"
                  width={36}
                  height={36}
                  onError={() => setLogoLoadError(true)}
                />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-[12px] bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 shadow-[var(--shadow-gold)] flex items-center justify-center shrink-0">
                <Sparkles size={18} className="fill-current" />
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-base sm:text-lg tracking-tight text-fg">
                {effectiveName === 'WayaheDigital' ? (
                  <>
                    Wayahe<span className="text-gold-gradient">Digital</span>
                  </>
                ) : (
                  effectiveName
                )}
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-gold-500/15 text-gold-300 border border-gold-500/30 uppercase tracking-wider hidden sm:inline">
                PRO
              </span>
            </div>
          </button>

          {/* Desktop Navigation Links */}
          <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-1">
            {[
              { id: 'home', label: 'Beranda' },
              { id: 'pulsa', label: 'Pulsa & Data' },
              { id: 'kuota', label: 'Paket Data' },
              { id: 'wifi', label: 'WiFi' },
              { id: 'premium', label: 'Premium' },
              { id: 'tg-store', label: 'Bot Telegram', badge: 'Auto' },
            ].map((tab) => {
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleNav(tab.id)}
                  className={`relative px-3.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                    isActive
                      ? 'bg-ink-800 text-gold-300 border border-gold-500/40 shadow-[var(--shadow-gold)]'
                      : 'text-fg-muted hover:text-fg hover:bg-ink-800/60'
                  }`}
                >
                  {tab.id === 'tg-store' && <Send size={12} className="text-info" />}
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-info/15 text-info border border-info/30">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2">
            {/* Expandable Search */}
            <div className="hidden sm:flex items-center">
              <AnimatePresence initial={false}>
                {searchExpanded && (
                  <motion.form
                    initial={reduced ? { opacity: 0 } : { width: 0, opacity: 0 }}
                    animate={{ width: 210, opacity: 1 }}
                    exit={reduced ? { opacity: 0 } : { width: 0, opacity: 0 }}
                    transition={{ duration: reduced ? 0.01 : 0.22, ease }}
                    onSubmit={handleSearchSubmit}
                    className="overflow-hidden mr-1.5"
                  >
                    <input
                      type="text"
                      value={navSearchQuery}
                      onChange={(e) => setNavSearchQuery(e.target.value)}
                      placeholder="Cari game, pulsa, PLN…"
                      autoFocus
                      className="w-full h-9 rounded-full bg-ink-900 border border-ink-700 focus:border-violet-500 px-3.5 text-xs text-fg placeholder:text-fg-subtle outline-none"
                    />
                  </motion.form>
                )}
              </AnimatePresence>
              <button
                type="button"
                onClick={() => setSearchExpanded((v) => !v)}
                aria-label="Cari produk"
                className="w-10 h-10 rounded-full border border-ink-700 bg-ink-800/80 hover:border-gold-500/40 text-fg-muted hover:text-fg flex items-center justify-center transition-colors cursor-pointer"
              >
                {searchExpanded ? <X size={15} /> : <Search size={15} />}
              </button>
            </div>

            {/* Sound Toggle Button */}
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
                if (next) playSound('tap');
              }}
              aria-label={soundOn ? 'Matikan efek suara' : 'Aktifkan efek suara'}
              title={soundOn ? 'Suara Aktif' : 'Suara Mati'}
              className="w-10 h-10 rounded-full border border-ink-700 bg-ink-800/80 hover:border-gold-500/40 text-fg-muted hover:text-gold-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>

            {/* Theme Toggle Button */}
            <button
              type="button"
              onClick={toggleTheme}
              id="navbar-theme-toggle"
              aria-label={isDark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
              className="w-10 h-10 rounded-full border border-ink-700 bg-ink-800/80 hover:border-gold-500/40 text-gold-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            {/* Lacak Transaksi Desktop */}
            <button
              type="button"
              onClick={() => handleNav('transaksi')}
              id="navbar-track-order-button"
              className={`hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-xs font-semibold transition-all border cursor-pointer ${
                currentTab === 'transaksi'
                  ? 'bg-ink-800 text-gold-300 border-gold-500/40'
                  : 'bg-ink-800/70 text-fg-muted hover:text-fg border-ink-700 hover:border-ink-600'
              }`}
            >
              <ReceiptText size={14} className={currentTab === 'transaksi' ? 'text-gold-400' : ''} />
              <span>Lacak</span>
            </button>

            {/* Member Account / Login Pill */}
            {currentUser ? (
              <button
                type="button"
                onClick={onOpenAuth}
                id="navbar-user-btn"
                className="inline-flex items-center gap-2 min-h-[40px] pl-1.5 pr-3.5 py-1 rounded-full bg-ink-800 hover:bg-ink-700/80 border border-gold-500/30 text-fg transition-all cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-gold-500 to-gold-300 text-ink-950 font-display font-bold flex items-center justify-center text-xs shrink-0">
                  {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[11px] font-bold leading-tight truncate max-w-[80px]">
                    {currentUser.name.split(' ')[0]}
                  </span>
                  <span className="text-[10px] text-success font-display font-semibold tabular-nums leading-tight">
                    {formatRupiah(currentUser.balance || 0)}
                  </span>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                id="navbar-user-btn"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-xs font-display font-bold transition-all cursor-pointer bg-gradient-to-r from-violet-500 to-violet-600 hover:brightness-110 text-white shadow-[var(--shadow-violet)]"
              >
                <User size={14} />
                <span>Masuk</span>
              </button>
            )}

            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Buka menu navigasi"
              className="lg:hidden w-10 h-10 rounded-full border border-ink-700 bg-ink-800/80 text-fg flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE DRAWER MENU */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: reduced ? 0.01 : 0.2, ease }}
            className="lg:hidden glass border-b border-ink-700 px-4 pt-3 pb-5 space-y-3 shadow-2xl"
          >
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle" />
              <input
                type="text"
                value={navSearchQuery}
                onChange={(e) => setNavSearchQuery(e.target.value)}
                placeholder="Cari voucher, game, paket data..."
                className="w-full min-h-[44px] bg-ink-900 text-fg placeholder:text-fg-subtle text-xs rounded-full pl-9 pr-4 border border-ink-700 focus:border-violet-500 outline-none"
              />
            </form>

            <div className="space-y-1">
              {[
                { id: 'home', label: 'Beranda Storefront', icon: Zap },
                { id: 'pulsa', label: 'Pulsa & Kuota Data', icon: Smartphone },
                { id: 'wifi', label: 'Voucher WiFi RT/RW Net', icon: Radio },
                { id: 'premium', label: 'Akun Premium & AI', icon: Sparkles },
                { id: 'tg-store', label: 'Toko Bot Telegram (Auto Order)', icon: Send },
                { id: 'transaksi', label: 'Lacak Status Transaksi', icon: ReceiptText },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-[14px] text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-gold-500/15 text-gold-300 border border-gold-500/30'
                        : 'text-fg-muted hover:text-fg hover:bg-ink-800/70'
                    }`}
                  >
                    <Icon size={16} className={isActive ? 'text-gold-400' : 'text-fg-subtle'} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-ink-700/70">
              <button
                type="button"
                onClick={() => {
                  onOpenAdmin();
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-[14px] text-xs font-medium text-fg-muted hover:text-fg hover:bg-ink-800/70 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <LayoutDashboard size={14} />
                  <span>Panel Administrator</span>
                </div>
                <ChevronRight size={14} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
