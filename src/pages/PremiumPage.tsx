import React, { useState, useMemo } from 'react';
import { Crown, Search, Mail } from 'lucide-react';
import { Product, PromoBanner } from '../types';
import { PREMIUM_CATEGORY_PILLS, matchesPremiumCategory } from './HomePage';
import { getPremiumProductStock } from '../utils/premiumStock';
import { Stepper, Input, Chip, ProductTile, PriceBar, Card, ProductGridSkeleton } from '../components/ui';

interface PremiumPageProps {
  products: Product[];
  banners?: PromoBanner[];
  onSelectProductToCheckout: (product: Product, targetNumber?: string) => void;
  onNavigate?: (tab: string) => void;
  isAdmin?: boolean;
}

const premiumAvailableStock = (product: Product) => getPremiumProductStock(product);

export function PremiumPage({ products, onSelectProductToCheckout }: PremiumPageProps) {
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [search, setSearch] = useState('');
  const [targetContact, setTargetContact] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const premiumProducts = useMemo(() => {
    return products
      .filter((p) => String(p.categoryId || '').toLowerCase() === 'premium')
      .filter((p) => matchesPremiumCategory(p, selectedCategory))
      .filter((p) => {
        if (!search.trim()) return true;
        return `${p.name} ${p.description || ''} ${p.provider || ''}`
          .toLowerCase()
          .includes(search.trim().toLowerCase());
      })
      .sort((a, b) => a.sellingPrice - b.sellingPrice);
  }, [products, selectedCategory, search]);

  const selectedProduct = useMemo(
    () => premiumProducts.find((p) => p.id === selectedId) || null,
    [premiumProducts, selectedId]
  );

  const currentStep = selectedProduct ? 3 : targetContact.trim().length >= 5 ? 2 : 1;

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 pb-28 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-gold-500/15 text-gold-300 border border-gold-500/35">
          <Crown size={13} />
          <span>100% LEGAL & BERGARANSI</span>
        </div>
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-fg">
          Aplikasi <span className="text-gold-gradient">Premium & AI</span>
        </h1>
        <p className="text-xs sm:text-sm text-fg-muted">
          Streaming, musik, editing, hingga AI tools dengan stok tersinkronisasi real-time.
        </p>
        <Stepper steps={['Isi Kontak', 'Pilih Layanan', 'Bayar']} currentStep={currentStep} />
      </div>

      <Card glass className="p-4 sm:p-5 space-y-3 border-gold-500/20">
        <span className="text-xs font-display font-bold text-gold-300 uppercase tracking-wider">
          1. Email / WhatsApp Pengiriman Akun
        </span>
        <Input
          type="text"
          value={targetContact}
          onChange={(e) => setTargetContact(e.target.value)}
          placeholder="Contoh: nama@email.com atau 081234567890"
          prefixNode={<Mail size={16} className="text-gold-400" />}
        />
      </Card>

      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
            {PREMIUM_CATEGORY_PILLS.map((cat) => (
              <Chip key={cat} active={selectedCategory === cat} onClick={() => setSelectedCategory(cat)}>
                {cat}
              </Chip>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Netflix, Canva, GPT…"
              className="w-full min-h-[38px] pl-8 pr-3 rounded-full bg-ink-800 border border-ink-700 focus:border-violet-500 text-xs text-fg placeholder:text-fg-subtle outline-none"
            />
          </div>
        </div>

        {products.length === 0 ? (
          <ProductGridSkeleton count={8} />
        ) : premiumProducts.length === 0 ? (
          <Card className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-fg">Produk premium tidak ditemukan</p>
            <p className="text-xs text-fg-muted">Pilih kategori Semua atau ubah kata kunci pencarian.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {premiumProducts.map((product) => {
              const stockInfo = premiumAvailableStock(product);
              const isUnavailable = product.isActive === false || !stockInfo.isAvailable;
              return (
                <ProductTile
                  key={product.id}
                  id={product.id}
                  name={product.name}
                  price={product.sellingPrice}
                  originalPrice={product.discountPrice}
                  subtitle={stockInfo.pillText}
                  badge={product.badge || 'Garansi'}
                  logoCategory="premium"
                  logoImage={product.iconUrl}
                  selected={selectedProduct?.id === product.id}
                  disabled={isUnavailable}
                  disabledReason={product.statusNote || 'Stok Habis'}
                  layoutGroupId="premium-tile-ring"
                  onSelect={() => setSelectedId(product.id)}
                />
              );
            })}
          </div>
        )}
      </div>

      <PriceBar
        visible={Boolean(selectedProduct)}
        label={selectedProduct ? selectedProduct.name : ''}
        total={selectedProduct?.sellingPrice || 0}
        disabled={!selectedProduct || targetContact.trim().length < 5}
        buttonText={targetContact.trim().length >= 5 ? 'Lanjut Bayar' : 'Isi Kontak'}
        onAction={() => selectedProduct && onSelectProductToCheckout(selectedProduct, targetContact.trim())}
      />
    </div>
  );
}
