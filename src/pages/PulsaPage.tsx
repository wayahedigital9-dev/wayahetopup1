import React, { useState, useMemo, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Smartphone, ClipboardPaste, History, ShieldCheck } from 'lucide-react';
import { Product } from '../types';
import { detectProviderKey, detectOperator, normalizePhoneTo08, formatRupiah, ProviderKey } from '../utils/operator';
import { Stepper, Input, Chip, ProductTile, PriceBar, Card, ProductGridSkeleton } from '../components/ui';
import { triggerHaptic } from '../lib/motion';

interface PulsaPageProps {
  products: Product[];
  initialPhone?: string;
  onSelectProductToCheckout: (product: Product, targetNumber?: string) => void;
}

interface CellularProviderTab {
  key: ProviderKey;
  label: string;
  count: number;
  logo: string;
}

interface CellularItemDto {
  id: string;
  sku: string;
  provider: ProviderKey;
  kind: string;
  series: string;
  nominal?: number;
  quotaLabel: string;
  days?: number;
  name: string;
  description: string;
  price: number;
  isActive: boolean;
  statusNote?: string;
}

const SAVED_NUMBERS_KEY = 'wd_saved_phone_numbers';
const isValidPhone = (p: string) => /^08\d{8,11}$/.test(normalizePhoneTo08(p));

export function PulsaPage({ products, initialPhone = '', onSelectProductToCheckout }: PulsaPageProps) {
  const [phone, setPhone] = useState(initialPhone);
  const [subKind, setSubKind] = useState<'pulsa' | 'masa_aktif' | 'telpon_sms'>('pulsa');
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [savedNumbers, setSavedNumbers] = useState<string[]>([]);
  const [apiData, setApiData] = useState<{ providers: CellularProviderTab[]; items: CellularItemDto[] } | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_NUMBERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedNumbers(parsed.slice(0, 5));
      }
    } catch {
      // Ignore
    }
  }, []);

  const cleanPhone = normalizePhoneTo08(phone);
  const detectedKey = useMemo(() => detectProviderKey(cleanPhone), [cleanPhone]);
  const detectedLabel = useMemo(() => detectOperator(cleanPhone), [cleanPhone]);
  const phoneValid = isValidPhone(cleanPhone);

  // Auto-select provider tab when phone number changes
  useEffect(() => {
    if (detectedKey) {
      setSelectedProvider(detectedKey);
    }
  }, [detectedKey]);

  // Fetch grouped & sorted catalog from backend
  useEffect(() => {
    let cancelled = false;
    setLoadingCatalog(true);
    const params = new URLSearchParams({ kind: subKind });
    if (selectedProvider) params.set('provider', selectedProvider);

    fetch(`/api/catalog/cellular?${params.toString()}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.success && json.data) {
          setApiData({
            providers: json.data.providers || [],
            items: json.data.items || [],
          });
          if (!selectedProvider && json.data.selectedProvider) {
            setSelectedProvider(json.data.selectedProvider);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subKind, selectedProvider]);

  // Fallback local items if backend endpoint hasn't responded yet
  const displayItems = useMemo(() => {
    if (apiData && apiData.items.length > 0) return apiData.items;
    return products
      .filter((p) => {
        const cat = String(p.digiflazzCategory || p.categoryId || '').toLowerCase();
        if (subKind === 'masa_aktif') return cat.includes('masa aktif');
        if (subKind === 'telpon_sms') return cat.includes('sms') || cat.includes('telpon');
        return cat === 'pulsa';
      })
      .filter((p) => !selectedProvider || String(p.provider || '').toLowerCase().includes(selectedProvider))
      .sort((a, b) => (a.nominal || a.sellingPrice) - (b.nominal || b.sellingPrice))
      .map((p) => ({
        id: p.id,
        sku: p.supplierSku || p.sku,
        provider: (selectedProvider || 'telkomsel') as ProviderKey,
        kind: subKind,
        series: p.digiflazzType || 'Reguler',
        nominal: p.nominal,
        quotaLabel: (p.nominal || p.sellingPrice).toLocaleString('id-ID'),
        name: p.name,
        description: p.description || '',
        price: p.sellingPrice,
        isActive: p.isActive !== false && p.sellerProductStatus !== false,
        statusNote: p.statusNote,
      }));
  }, [apiData, products, subKind, selectedProvider]);

  const providers = apiData?.providers || [];
  const selectedItem = useMemo(
    () => displayItems.find((i) => i.id === selectedId) || null,
    [displayItems, selectedId]
  );

  const selectedProductObj = useMemo(() => {
    if (!selectedItem) return null;
    return (
      products.find((p) => p.id === selectedItem.id || p.supplierSku === selectedItem.sku || p.sku === selectedItem.sku) || {
        id: selectedItem.id,
        categoryId: 'pulsa' as const,
        provider: selectedItem.provider.toUpperCase(),
        name: selectedItem.name,
        sku: selectedItem.sku,
        supplierSku: selectedItem.sku,
        description: selectedItem.description,
        supplierPrice: selectedItem.price,
        sellingPrice: selectedItem.price,
        deliveryMethod: 'AUTOMATIC' as const,
        isActive: selectedItem.isActive,
      }
    );
  }, [selectedItem, products]);

  const currentStep = selectedProductObj ? 3 : phoneValid ? 2 : 1;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const digits = normalizePhoneTo08(text);
      if (digits) {
        triggerHaptic(8);
        setPhone(digits);
      }
    } catch {
      // Ignore
    }
  };

  const handleProceed = () => {
    if (!selectedProductObj) return;
    if (cleanPhone.length >= 9) {
      try {
        const next = [cleanPhone, ...savedNumbers.filter((n) => n !== cleanPhone)].slice(0, 5);
        setSavedNumbers(next);
        localStorage.setItem(SAVED_NUMBERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    onSelectProductToCheckout(selectedProductObj, cleanPhone || undefined);
  };

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 pb-28 space-y-5">
      <div className="space-y-2">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-fg">
          Top Up <span className="text-gold-gradient">Pulsa & Masa Aktif</span>
        </h1>
        <p className="text-xs sm:text-sm text-fg-muted">
          Produk dikelompokkan per provider dan diurutkan berdasarkan nominal resmi.
        </p>
        <Stepper steps={['Isi Nomor', 'Pilih Nominal', 'Bayar']} currentStep={currentStep} />
      </div>

      {/* Input Nomor HP */}
      <Card glass className="p-4 sm:p-5 space-y-3 border-gold-500/20">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-display font-bold text-gold-300 uppercase tracking-wider">
            1. Nomor HP Tujuan
          </span>
          {detectedLabel && (
            <motion.span
              key={detectedLabel}
              initial={reduced ? undefined : { scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gold-500/15 text-gold-300 border border-gold-500/35"
            >
              {detectedLabel}
            </motion.span>
          )}
        </div>

        <Input
          type="tel"
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/[^0-9+]/g, ''))}
          placeholder="Contoh: 081234567890"
          prefixNode={<Smartphone size={16} className="text-gold-400" />}
          hint="Mendukung format 08…, 628…, dan +628…. Operator terdeteksi otomatis."
          suffixNode={
            <button
              type="button"
              onClick={handlePaste}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-ink-800 hover:bg-ink-700 text-xs font-semibold text-gold-300 cursor-pointer"
            >
              <ClipboardPaste size={13} />
              <span>Tempel</span>
            </button>
          }
        />

        {savedNumbers.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <History size={12} className="text-fg-subtle shrink-0" />
            {savedNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setPhone(num);
                }}
                className="px-3 py-1 rounded-full text-[11px] font-medium bg-ink-900 border border-ink-700 hover:border-gold-500/40 text-fg-muted hover:text-fg shrink-0 cursor-pointer"
              >
                {num}
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Sub-tabs: Pulsa | Masa Aktif | Telepon & SMS */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
        {[
          { id: 'pulsa', label: 'Pulsa Reguler' },
          { id: 'masa_aktif', label: 'Masa Aktif' },
          { id: 'telpon_sms', label: 'Telepon & SMS' },
        ].map((t) => (
          <Chip
            key={t.id}
            active={subKind === t.id}
            onClick={() => {
              setSubKind(t.id as any);
              setSelectedId('');
            }}
          >
            {t.label}
          </Chip>
        ))}
      </div>

      {/* Sticky Provider Tabs */}
      {providers.length > 0 && (
        <div className="sticky top-14 z-20 bg-bg/90 backdrop-blur-md py-2 -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-border/60">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none snap-x">
            {providers.map((prov) => {
              const active = selectedProvider === prov.key;
              return (
                <button
                  key={prov.key}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setSelectedProvider(prov.key);
                    setSelectedId('');
                  }}
                  className={`relative px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 snap-start transition-colors cursor-pointer ${
                    active ? 'text-fg font-bold' : 'text-fg-muted hover:text-fg bg-ink-800/70 border border-ink-700'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={reduced ? undefined : 'pulsa-provider-pill'}
                      className="absolute inset-0 rounded-full bg-gold-500/15 border border-gold-500/50"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span>{prov.label}</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-ink-900/70 text-gold-300 tabular-nums">
                      {prov.count}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Product Grid */}
      {loadingCatalog && displayItems.length === 0 ? (
        <ProductGridSkeleton count={8} />
      ) : displayItems.length === 0 ? (
        <Card className="p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-fg">Belum ada produk tersedia</p>
          <p className="text-xs text-fg-muted">Pilih tab provider lain atau sinkronkan katalog di admin.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {displayItems.map((item) => (
            <ProductTile
              key={item.id}
              id={item.id}
              name={item.quotaLabel}
              price={item.price}
              subtitle={`Bayar ${formatRupiah(item.price)}`}
              badge={item.series !== 'Reguler' ? item.series : 'Instan'}
              logoCategory="pulsa"
              selected={selectedId === item.id}
              disabled={!item.isActive}
              disabledReason={item.statusNote || 'Gangguan / Cut-off'}
              layoutGroupId="pulsa-tile-ring"
              onSelect={() => setSelectedId(item.id)}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <ShieldCheck size={14} className="text-success shrink-0" />
        <span>Transaksi diproses otomatis 24 jam via Digiflazz H2H.</span>
      </div>

      <PriceBar
        visible={Boolean(selectedProductObj)}
        label={selectedProductObj ? `${selectedProductObj.name} • ${cleanPhone || 'Isi nomor'}` : ''}
        total={selectedProductObj?.sellingPrice || 0}
        disabled={!selectedProductObj || !phoneValid}
        buttonText={phoneValid ? 'Lanjut Bayar' : 'Isi Nomor HP'}
        onAction={handleProceed}
      />
    </div>
  );
}
