import React, { useState } from 'react';
import { ShieldCheck, Headphones, Clock, Mail, MessageCircle, ChevronRight, Sparkles, Send } from 'lucide-react';
import { storage } from '../services/storage';

interface FooterProps {
  onNavigate: (tab: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const [logoErr, setLogoErr] = useState(false);
  const settings = storage.getSettings();
  const effectiveLogo = settings.logoUrl;
  const effectiveName = settings.siteName || 'WayaheDigital';

  return (
    <footer className="bg-ink-900 text-fg-muted border-t border-ink-700/80 pt-12 pb-24 lg:pb-12 transition-colors">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-10">
          {/* Brand Col */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              {effectiveLogo && !logoErr ? (
                <div className="w-9 h-9 rounded-[12px] overflow-hidden border border-gold-500/30 bg-ink-800 flex items-center justify-center shrink-0">
                  <img
                    src={effectiveLogo}
                    alt={effectiveName}
                    className="w-full h-full object-contain p-1"
                    width={36}
                    height={36}
                    onError={() => setLogoErr(true)}
                  />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-[12px] bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 flex items-center justify-center shrink-0">
                  <Sparkles size={18} className="fill-current" />
                </div>
              )}
              <span className="font-display font-bold text-lg tracking-tight text-fg">
                {effectiveName === 'WayaheDigital' ? (
                  <>
                    Wayahe<span className="text-gold-gradient">Digital</span>
                  </>
                ) : (
                  effectiveName
                )}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-fg-muted">
              Platform top up game, pulsa & paket data, token PLN, dan voucher digital otomatis 24 jam nonstop.
            </p>

            <div className="flex items-center gap-3 text-xs pt-1">
              <span className="flex items-center gap-1 font-medium text-fg">
                <Clock size={14} className="text-gold-400" />
                <span>Otomatis 24 Jam</span>
              </span>
              <span className="text-ink-600">•</span>
              <span className="flex items-center gap-1 font-medium text-success">
                <ShieldCheck size={14} />
                <span>100% Legal</span>
              </span>
            </div>
          </div>

          {/* Katalog Layanan */}
          <div>
            <h3 className="font-display font-bold text-xs uppercase tracking-wider mb-4 border-l-2 border-gold-500 pl-2.5 text-fg">
              Katalog Layanan
            </h3>
            <ul className="space-y-2.5 text-xs">
              {[
                { tab: 'home', label: 'Top Up Game & Voucher' },
                { tab: 'pulsa', label: 'Pulsa & Token PLN' },
                { tab: 'kuota', label: 'Paket Data All Operator' },
                { tab: 'wifi', label: 'Voucher WiFi RT/RW Net' },
                { tab: 'premium', label: 'Aplikasi Premium & AI' },
              ].map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="hover:text-gold-300 hover:translate-x-0.5 transition-all flex items-center gap-1.5 cursor-pointer text-left"
                  >
                    <ChevronRight size={13} className="text-gold-400" />
                    <span>{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Navigasi & Bantuan */}
          <div>
            <h3 className="font-display font-bold text-xs uppercase tracking-wider mb-4 border-l-2 border-gold-500 pl-2.5 text-fg">
              Navigasi & Bantuan
            </h3>
            <ul className="space-y-2.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('transaksi')}
                  className="hover:text-gold-300 hover:translate-x-0.5 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <ChevronRight size={13} className="text-gold-400" />
                  <span>Lacak Pesanan & Invoice</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('bantuan')}
                  className="hover:text-gold-300 hover:translate-x-0.5 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <ChevronRight size={13} className="text-gold-400" />
                  <span>Pusat Bantuan & FAQ</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('akun')}
                  className="hover:text-gold-300 hover:translate-x-0.5 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <ChevronRight size={13} className="text-gold-400" />
                  <span>Akun & Member VIP</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('tg-store')}
                  className="text-info hover:brightness-110 hover:translate-x-0.5 transition-all flex items-center gap-1.5 cursor-pointer font-medium"
                >
                  <Send size={13} />
                  <span>Toko Bot Telegram (Auto Order)</span>
                </button>
              </li>
              <li className="pt-2 border-t border-ink-700/70">
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-gold-400 hover:text-gold-300 font-semibold transition-colors flex items-center gap-1.5 text-xs cursor-pointer"
                >
                  <ChevronRight size={13} />
                  <span>Portal Administrator</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Kontak Dukungan */}
          <div>
            <h3 className="font-display font-bold text-xs uppercase tracking-wider mb-4 border-l-2 border-gold-500 pl-2.5 text-fg">
              Layanan Pelanggan
            </h3>
            <p className="text-xs text-fg-muted mb-3">
              Ada kendala transaksi atau butuh bantuan layanan? CS kami siap membantu 24/7.
            </p>
            <div className="space-y-2.5 text-xs">
              <a
                href={`https://wa.me/${(settings.supportWhatsApp || '0812-3456-7890').replace(/[^0-9]/g, '').replace(/^0/, '62')}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-fg hover:text-success font-semibold transition-colors"
              >
                <MessageCircle size={15} className="text-success" />
                <span>WhatsApp: {settings.supportWhatsApp || '0812-3456-7890'}</span>
              </a>
              <div className="flex items-center gap-2 text-fg-muted">
                <Mail size={15} className="text-gold-400" />
                <span>{settings.supportEmail || 'bantuan@wayahedigital.id'}</span>
              </div>
              <div className="flex items-center gap-2 text-fg-subtle text-[11px] pt-1">
                <Headphones size={13} />
                <span>{settings.supportHours || 'Respon ramah, cepat, dan solutif (24 Jam)'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-ink-700/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-fg-subtle">
          <p>© {new Date().getFullYear()} {effectiveName}. Hak cipta dilindungi.</p>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-ink-800 border border-ink-700 text-fg-muted font-semibold">QRIS</span>
            <span className="px-2.5 py-1 rounded-full bg-ink-800 border border-ink-700 text-fg-muted font-semibold">Transfer Bank</span>
            <span className="px-2.5 py-1 rounded-full bg-ink-800 border border-ink-700 text-fg-muted font-semibold">Saldo Member</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
