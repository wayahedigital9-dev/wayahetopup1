import React, { useState, useMemo } from 'react';
import { Radio, Smartphone } from 'lucide-react';
import { Product } from '../types';
import { Stepper, Input, ProductTile, PriceBar, Card, ProductGridSkeleton } from '../components/ui';

interface WifiVoucherPageProps {
  products: Product[];
  onSelectProductToCheckout: (product: Product, targetNumber?: string) => void;
}

export function WifiVoucherPage({ products, onSelectProductToCheckout }: WifiVoucherPageProps) {
  const [targetWhatsapp, setTargetWhatsapp] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const wifiProducts = useMemo(() => {
    return products
      .filter((p) => String(p.categoryId || '').toLowerCase() === 'wifi')
      .sort((a, b) => a.sellingPrice - b.sellingPrice);
  }, [products]);

  const selectedProduct = useMemo(
    () => wifiProducts.find((p) => p.id === selectedId) || null,
    [wifiProducts, selectedId]
  );

  const cleanWa = targetWhatsapp.replace(/[^0-9]/g, '');
  const currentStep = selectedProduct ? 3 : cleanWa.length >= 9 ? 2 : 1;

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 pb-28 space-y-6">
      <div className="space-y-2">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-fg">
          Voucher <span className="text-gold-gradient">WiFi RT/RW Net</span>
        </h1>
        <p className="text-xs sm:text-sm text-fg-muted">
          Kode voucher hotspot langsung muncul di layar & dikirim otomatis setelah QRIS lunas.
        </p>
        <Stepper steps={['Isi WhatsApp', 'Pilih Voucher', 'Bayar']} currentStep={currentStep} />
      </div>

      <Card glass className="p-4 sm:p-5 space-y-3 border-gold-500/20">
        <span className="text-xs font-display font-bold text-gold-300 uppercase tracking-wider flex items-center gap-1.5">
          <Radio size={14} /> 1. Nomor WhatsApp Penerima Kode
        </span>
        <Input
          type="tel"
          inputMode="numeric"
          value={targetWhatsapp}
          onChange={(e) => setTargetWhatsapp(e.target.value.replace(/[^0-9+]/g, ''))}
          placeholder="Contoh: 081234567890"
          prefixNode={<Smartphone size={16} className="text-gold-400" />}
          hint="Kode voucher langsung tampil di invoice setelah pembayaran sukses."
        />
      </Card>

      {products.length === 0 ? (
        <ProductGridSkeleton count={6} />
      ) : wifiProducts.length === 0 ? (
        <Card className="p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-fg">Belum ada voucher WiFi aktif</p>
          <p className="text-xs text-fg-muted">Silakan cek kembali nanti atau hubungi admin.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {wifiProducts.map((p) => {
            const isUnavailable = p.isActive === false || (p.unlimitedStock === false && (p.stock ?? 0) <= 0);
            return (
              <ProductTile
                key={p.id}
                id={p.id}
                name={p.name}
                price={p.sellingPrice}
                originalPrice={p.discountPrice}
                subtitle={p.description || 'Hotspot Instan'}
                badge={p.badge || 'Instan'}
                logoCategory="wifi"
                logoImage={p.iconUrl}
                selected={selectedProduct?.id === p.id}
                disabled={isUnavailable}
                disabledReason={p.statusNote || 'Stok Voucher Habis'}
                layoutGroupId="wifi-tile-ring"
                onSelect={() => setSelectedId(p.id)}
              />
            );
          })}
        </div>
      )}

      <PriceBar
        visible={Boolean(selectedProduct)}
        label={selectedProduct ? selectedProduct.name : ''}
        total={selectedProduct?.sellingPrice || 0}
        disabled={!selectedProduct || cleanWa.length < 9}
        buttonText={cleanWa.length >= 9 ? 'Bayar Voucher' : 'Isi Nomor WA'}
        onAction={() => selectedProduct && onSelectProductToCheckout(selectedProduct, cleanWa)}
      />
    </div>
  );
}
