import React, { useState, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Gamepad2, Search, Crown, ArrowRight } from 'lucide-react';
import { Product } from '../../types';
import { formatRupiah } from '../../utils/operator';
import { SelectedGameInfo } from '../GameTopUpModal';
import { Chip, ProductGridSkeleton } from '../ui';
import { fadeUp, stagger, tap, triggerHaptic } from '../../lib/motion';

interface PopularGamesSectionProps {
  products: Product[];
  loading?: boolean;
  onSelectGame: (game: SelectedGameInfo) => void;
  onNavigatePremium: () => void;
}

const FEATURED_GAMES: Array<{
  id: string;
  name: string;
  publisher: string;
  keywords: string[];
  gradient: string;
  badge?: string;
}> = [
  { id: 'mlbb', name: 'Mobile Legends', publisher: 'Moonton', keywords: ['mobile legends', 'mlbb', 'diamond ml'], gradient: 'from-violet-600/35 to-ink-900', badge: 'Terlaris' },
  { id: 'ff', name: 'Free Fire', publisher: 'Garena', keywords: ['free fire', 'ff'], gradient: 'from-gold-500/30 to-ink-900', badge: 'Kilat' },
  { id: 'pubg', name: 'PUBG Mobile', publisher: 'Tencent', keywords: ['pubg'], gradient: 'from-amber-500/25 to-ink-900' },
  { id: 'valorant', name: 'Valorant', publisher: 'Riot Games', keywords: ['valorant'], gradient: 'from-danger/25 to-ink-900' },
  { id: 'genshin', name: 'Genshin Impact', publisher: 'HoYoverse', keywords: ['genshin'], gradient: 'from-info/25 to-ink-900' },
  { id: 'hok', name: 'Honor of Kings', publisher: 'Level Infinite', keywords: ['honor of kings', 'hok'], gradient: 'from-gold-400/25 to-ink-900', badge: 'Baru' },
  { id: 'roblox', name: 'Roblox Robux', publisher: 'Roblox Corp', keywords: ['roblox', 'robux'], gradient: 'from-success/25 to-ink-900' },
  { id: 'codm', name: 'Call of Duty Mobile', publisher: 'Activision', keywords: ['call of duty', 'cod'], gradient: 'from-violet-500/25 to-ink-900' },
];

export function PopularGamesSection({
  products,
  loading = false,
  onSelectGame,
  onNavigatePremium,
}: PopularGamesSectionProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'Semua' | 'MOBA' | 'FPS' | 'RPG'>('Semua');
  const reduced = useReducedMotion();

  const gameCards = useMemo(() => {
    return FEATURED_GAMES.map((g) => {
      const matchedProducts = products.filter((p) => {
        const hay = `${p.name} ${p.provider || ''} ${p.digiflazzCategory || ''}`.toLowerCase();
        return g.keywords.some((kw) => hay.includes(kw));
      });
      const minPrice = matchedProducts.length > 0 ? Math.min(...matchedProducts.map((p) => p.sellingPrice)) : 1500;
      const sampleImage = matchedProducts.find((p) => p.iconUrl)?.iconUrl || '';
      return { ...g, matchedProducts, minPrice, sampleImage };
    }).filter((g) => {
      const q = search.trim().toLowerCase();
      if (q && !g.name.toLowerCase().includes(q) && !g.publisher.toLowerCase().includes(q)) return false;
      if (filter === 'MOBA') return ['mlbb', 'hok'].includes(g.id);
      if (filter === 'FPS') return ['ff', 'pubg', 'valorant', 'codm'].includes(g.id);
      if (filter === 'RPG') return ['genshin', 'roblox'].includes(g.id);
      return true;
    });
  }, [products, search, filter]);

  const handleOpenGame = (g: typeof gameCards[number]) => {
    triggerHaptic(8);
    onSelectGame({
      id: g.id,
      title: g.name,
      publisher: g.publisher,
      image: g.sampleImage,
      tag: g.badge,
      provider: g.name,
    });
  };

  return (
    <section id="katalog-layanan" aria-label="Game Populer">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[12px] bg-violet-500/15 border border-violet-500/30 text-violet-400 flex items-center justify-center">
            <Gamepad2 size={18} />
          </div>
          <div>
            <h2 className="font-display font-bold text-base sm:text-xl text-fg">
              Game Populer
            </h2>
            <p className="text-xs text-fg-muted">Pilih game favoritmu, proses instan 24 jam</p>
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari game…"
            className="w-full min-h-[40px] pl-9 pr-3.5 rounded-full bg-ink-800 border border-ink-700 focus:border-violet-500 text-xs text-fg placeholder:text-fg-subtle outline-none"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-3">
        {(['Semua', 'MOBA', 'FPS', 'RPG'] as const).map((tab) => (
          <Chip key={tab} active={filter === tab} onClick={() => setFilter(tab)}>
            {tab}
          </Chip>
        ))}
        <button
          type="button"
          onClick={onNavigatePremium}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full text-xs font-semibold bg-ink-800 text-gold-300 border border-gold-500/30 hover:border-gold-400 shrink-0 cursor-pointer ml-auto"
        >
          <Crown size={13} />
          <span>Aplikasi Premium</span>
          <ArrowRight size={12} />
        </button>
      </div>

      {loading ? (
        <ProductGridSkeleton count={8} />
      ) : gameCards.length === 0 ? (
        <div className="p-8 rounded-[var(--radius-card)] bg-ink-800 border border-ink-700 text-center space-y-2">
          <p className="text-sm font-semibold text-fg">Game tidak ditemukan</p>
          <p className="text-xs text-fg-muted">Coba kata kunci lain atau pilih kategori Semua.</p>
        </div>
      ) : (
        <motion.div
          variants={reduced ? undefined : stagger}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.1 }}
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
        >
          {gameCards.map((g) => (
            <motion.button
              key={g.id}
              type="button"
              variants={reduced ? undefined : fadeUp}
              whileTap={reduced ? undefined : tap}
              onClick={() => handleOpenGame(g)}
              className="group relative overflow-hidden rounded-[var(--radius-card)] bg-ink-800 border border-ink-700/80 hover:border-gold-500/50 shadow-[var(--shadow-card)] text-left p-4 min-h-[148px] flex flex-col justify-between transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${g.gradient} opacity-80 group-hover:opacity-100 transition-opacity`} />
              {g.sampleImage && (
                <img
                  src={g.sampleImage}
                  alt={g.name}
                  loading="lazy"
                  width={240}
                  height={160}
                  className="absolute inset-0 w-full h-full object-cover opacity-20 group-hover:scale-105 transition-transform duration-300"
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-fg-muted uppercase tracking-wider">
                  {g.publisher}
                </span>
                {g.badge && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-500/20 text-gold-300 border border-gold-500/35">
                    {g.badge}
                  </span>
                )}
              </div>

              <div className="relative z-10 space-y-1 pt-4">
                <h3 className="font-display font-bold text-sm sm:text-base text-fg leading-snug">
                  {g.name}
                </h3>
                <p className="text-xs text-gold-300 font-display font-semibold tabular-nums">
                  Mulai {formatRupiah(g.minPrice)}
                </p>
              </div>
            </motion.button>
          ))}
        </motion.div>
      )}
    </section>
  );
}
