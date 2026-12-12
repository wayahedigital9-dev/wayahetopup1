import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Smartphone, ClipboardPaste, Zap, ArrowRight, History } from 'lucide-react';
import { Product } from '../../types';
import { detectOperator, formatRupiah } from '../../utils/operator';
import { Input, ProductTile, Button } from '../ui';
import { triggerHaptic } from '../../lib/motion';

interface QuickTopUpSectionProps {
  products: Product[];
  onSelectProductToCheckout: (product: Product, targetNumber?: string) => void;
  onNavigatePulsa: () => void;
}

const SAVED_NUMBERS_KEY = 'wd_saved_phone_numbers';

export function QuickTopUpSection({
  products,
  onSelectProductToCheckout,
  onNavigatePulsa,
}: QuickTopUpSectionProps) {
  const [phone, setPhone] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [savedNumbers, setSavedNumbers] = useState<string[]>([]);
  const reduced = useReducedMotion();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_NUMBERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedNumbers(parsed.slice(0, 4));
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  const detectedOperator = useMemo(() => {
    const clean = phone.replace(/[^0-9]/g, '');
    if (clean.length < 4) return null;
    return detectOperator(clean);
  }, [phone]);

  const quickProducts = useMemo(() => {
    const pulsaList = products.filter(
      (p) =>
        p.isActive !== false &&
        (String(p.categoryId).toLowerCase() === 'pulsa' ||
          String(p.digiflazzCategory || '').toLowerCase().includes('pulsa'))
    );

    const filtered = detectedOperator
      ? pulsaList.filter(
          (p) =>
            p.provider?.toLowerCase().includes(detectedOperator.toLowerCase()) ||
            p.name.toLowerCase().includes(detectedOperator.toLowerCase())
        )
      : pulsaList;

    const list = filtered.length > 0 ? filtered : pulsaList;
    return [...list].sort((a, b) => a.sellingPrice - b.sellingPrice).slice(0, 6);
  }, [products, detectedOperator]);

  const selectedProduct = useMemo(
    () => quickProducts.find((p) => p.id === selectedId) || quickProducts[0] || null,
    [quickProducts, selectedId]
  );

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const digits = text.replace(/[^0-9]/g, '');
      if (digits) {
        triggerHaptic(8);
        setPhone(digits);
      }
    } catch {
      // Clipboard not permitted
    }
  };

  const handleCheckout = () => {
    if (!selectedProduct) {
      onNavigatePulsa();
      return;
    }
    const clean = phone.replace(/[^0-9]/g, '');
    if (clean.length >= 9) {
      try {
        const next = [clean, ...savedNumbers.filter((n) => n !== clean)].slice(0, 4);
        setSavedNumbers(next);
        localStorage.setItem(SAVED_NUMBERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    onSelectProductToCheckout(selectedProduct, clean || undefined);
  };

  return (
    <section aria-label="Quick Top Up Pulsa" className="w-full">
      <div className="glass rounded-[var(--radius-sheet)] p-4 sm:p-6 border border-gold-500/25 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[12px] bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 flex items-center justify-center shrink-0 shadow-[var(--shadow-gold)]">
              <Zap size={18} className="fill-current" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-fg">
                Quick Top Up Kilat
              </h2>
              <p className="text-xs text-fg-muted">
                Ketik nomor HP, operator terdeteksi otomatis & langsung bayar
              </p>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {detectedOperator && (
              <motion.span
                key={detectedOperator}
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.2 }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-gold-500/15 text-gold-300 border border-gold-500/35 self-start sm:self-auto"
              >
                <Smartphone size={13} />
                <span>{detectedOperator}</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
          <div className="md:col-span-5 space-y-2 min-w-0">
            <Input
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^0-9+]/g, ''))}
              placeholder="Contoh: 081234567890"
              prefixNode={<Smartphone size={16} className="text-gold-400" />}
              suffixNode={
                <button
                  type="button"
                  onClick={handlePaste}
                  aria-label="Tempel nomor dari clipboard"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-ink-800 hover:bg-ink-700 text-xs font-semibold text-gold-300 cursor-pointer transition-colors"
                >
                  <ClipboardPaste size={13} />
                  <span>Tempel</span>
                </button>
              }
            />

            {savedNumbers.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                <History size={12} className="text-fg-subtle shrink-0" />
                {savedNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setPhone(num);
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-ink-900 border border-ink-700 hover:border-gold-500/40 text-fg-muted hover:text-fg shrink-0 cursor-pointer"
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-7 space-y-3 min-w-0">
            {quickProducts.length > 0 ? (
              <div className="grid-autofit-xs gap-2.5">
                {quickProducts.map((item) => (
                  <ProductTile
                    key={item.id}
                    id={item.id}
                    name={item.name}
                    price={item.sellingPrice}
                    originalPrice={item.discountPrice}
                    badge={item.badge || undefined}
                    selected={selectedProduct?.id === item.id}
                    layoutGroupId="quick-topup-ring"
                    onSelect={() => setSelectedId(item.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-[14px] bg-ink-900/70 border border-ink-700 text-xs text-fg-muted text-center">
                Produk pulsa belum tersedia. Buka halaman Pulsa & Data untuk melihat semua katalog.
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
              <div className="text-xs text-fg-muted">
                {selectedProduct ? (
                  <span>
                    Terpilih: <strong className="text-fg">{selectedProduct.name}</strong> —{' '}
                    <strong className="text-gold-300 font-display tabular-nums">
                      {formatRupiah(selectedProduct.sellingPrice)}
                    </strong>
                  </span>
                ) : (
                  <span>Pilih nominal pulsa di atas</span>
                )}
              </div>
              <Button variant="gold" size="md" onClick={handleCheckout}>
                <span>Beli Sekarang</span>
                <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
