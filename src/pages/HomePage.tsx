import React, { useState, useMemo } from 'react';
import { Product, Order, PromoBanner, User } from '../types';
import { storage } from '../services/storage';
import { GameTopUpModal, SelectedGameInfo } from '../components/GameTopUpModal';
import { HeroSection } from '../components/home/HeroSection';
import { QuickTopUpSection } from '../components/home/QuickTopUpSection';
import { CategoryGridSection } from '../components/home/CategoryGridSection';
import { FlashSaleSection } from '../components/home/FlashSaleSection';
import { PopularGamesSection } from '../components/home/PopularGamesSection';
import { TrustAndTickerSection } from '../components/home/TrustAndTickerSection';

export { PREMIUM_CATEGORY_PILLS, matchesPremiumCategory } from '../components/home/premiumHelpers';

interface HomePageProps {
  products: Product[];
  banners?: PromoBanner[];
  currentUser?: User | null;
  onNavigate: (tab: string) => void;
  onSelectProductToCheckout: (product: Product, targetNumber?: string) => void;
  onOrderCreated?: (order: Order, gatewayRefId: string) => void;
  onShowToast?: (title: string, message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isAdmin?: boolean;
}

export function HomePage({
  products,
  banners = [],
  onNavigate,
  onSelectProductToCheckout,
  onOrderCreated,
  onShowToast,
}: HomePageProps) {
  const [selectedGame, setSelectedGame] = useState<SelectedGameInfo | null>(null);
  const heroSlides = useMemo(() => storage.getHeroSlides(), []);

  const handleScrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-7 sm:space-y-9">
      <HeroSection slides={heroSlides} banners={banners} onNavigate={onNavigate} />

      <QuickTopUpSection
        products={products}
        onSelectProductToCheckout={onSelectProductToCheckout}
        onNavigatePulsa={() => onNavigate('pulsa')}
      />

      <CategoryGridSection onNavigate={onNavigate} onScrollToSection={handleScrollToSection} />

      <FlashSaleSection products={products} onSelectProductToCheckout={onSelectProductToCheckout} />

      <PopularGamesSection
        products={products}
        loading={products.length === 0}
        onSelectGame={setSelectedGame}
        onNavigatePremium={() => onNavigate('premium')}
      />

      <TrustAndTickerSection />

      {selectedGame && (
        <GameTopUpModal
          isOpen={Boolean(selectedGame)}
          game={selectedGame}
          products={products}
          onClose={() => setSelectedGame(null)}
          onCheckout={(prod, target) => {
            setSelectedGame(null);
            onSelectProductToCheckout(prod, target);
          }}
          onShowToast={onShowToast || (() => {})}
        />
      )}
    </div>
  );
}
