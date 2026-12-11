import React, { useState, useEffect, useMemo } from 'react';
import { Send, Star, Trash2, Plus, Volume2, VolumeX, Sun, Moon, TrendingUp, Award } from 'lucide-react';
import { Order, User } from '../types';
import { formatRupiah } from '../utils/operator';
import { Card, Button, Input } from './ui';
import { isSoundEnabled, setSoundEnabled, playSound } from '../lib/sound';
import { useTheme } from '../context/ThemeContext';

interface MemberInsightsPanelProps {
  currentUser: User;
  orders: Order[];
  onShowToast: (title: string, message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface FavoriteItem {
  id: string;
  label: string;
  targetDestination: string;
  category: string;
}

export function MemberInsightsPanel({ currentUser, orders, onShowToast }: MemberInsightsPanelProps) {
  const { isDark, toggleTheme } = useTheme();
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [favLabel, setFavLabel] = useState('');
  const [favTarget, setFavTarget] = useState('');
  const [linkingTg, setLinkingTg] = useState(false);

  useEffect(() => {
    fetch('/api/favorites', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && Array.isArray(d.data)) setFavorites(d.data);
      })
      .catch(() => {});
  }, [currentUser.id]);

  const stats = useMemo(() => {
    const now = new Date();
    const thisMonth = orders.filter((o) => {
      const d = new Date(o.createdAt);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() && o.paymentStatus === 'PAID';
    });
    const monthSpend = thisMonth.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const successCount = orders.filter((o) => o.fulfillmentStatus === 'SUCCESS').length;
    const successRate = orders.length > 0 ? Math.round((successCount / orders.length) * 100) : 100;

    // 7-day chart buckets
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      const count = orders.filter((o) => String(o.createdAt || '').startsWith(key)).length;
      return { key, count };
    });
    const maxCount = Math.max(1, ...days.map((d) => d.count));

    // Level calculation
    const totalTx = orders.length;
    const tiers = [
      { name: 'Bronze', min: 0, next: 5 },
      { name: 'Silver', min: 5, next: 20 },
      { name: 'Gold', min: 20, next: 50 },
      { name: 'Platinum', min: 50, next: 100 },
    ];
    const currentTier = [...tiers].reverse().find((t) => totalTx >= t.min) || tiers[0];
    const progress = Math.min(100, Math.round(((totalTx - currentTier.min) / Math.max(1, currentTier.next - currentTier.min)) * 100));

    return { totalTx, monthSpend, successRate, days, maxCount, currentTier, progress };
  }, [orders]);

  const handleAddFavorite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!favTarget.trim()) return;
    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: favLabel.trim() || favTarget.trim(), targetDestination: favTarget.trim() }),
      });
      const json = await res.json();
      if (json?.success && json.data) {
        setFavorites((prev) => [json.data, ...prev]);
        setFavLabel('');
        setFavTarget('');
        onShowToast('Favorit Disimpan', 'Nomor/ID berhasil ditambahkan ke daftar favorit.', 'success');
      }
    } catch {
      onShowToast('Gagal', 'Tidak dapat menyimpan favorit.', 'error');
    }
  };

  const handleDeleteFavorite = async (id: string) => {
    await fetch(`/api/favorites/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    setFavorites((prev) => prev.filter((f) => f.id !== id));
  };

  const handleLinkTelegram = async () => {
    setLinkingTg(true);
    try {
      const res = await fetch('/api/telegram/link-token', { method: 'POST', credentials: 'same-origin' });
      const json = await res.json();
      if (json?.success && json.linkUrl) {
        window.open(json.linkUrl, '_blank', 'noopener,noreferrer');
        onShowToast('Tautkan Telegram', 'Klik Start di bot Telegram yang terbuka untuk menautkan akun.', 'info');
      } else {
        onShowToast('Bot Belum Siap', json?.message || 'Username bot Telegram belum dikonfigurasi admin.', 'warning');
      }
    } catch {
      onShowToast('Gagal', 'Tidak dapat membuat token penautan Telegram.', 'error');
    } finally {
      setLinkingTg(false);
    }
  };

  return (
    <div className="space-y-5 mt-6">
      {/* Level & Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card glass className="p-5 space-y-3 border-gold-500/25">
          <div className="flex items-center justify-between">
            <span className="text-xs font-display font-bold text-gold-300 flex items-center gap-1.5">
              <Award size={15} /> Level Member
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gold-500/15 text-gold-300 border border-gold-500/35">
              {stats.currentTier.name}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-ink-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-gold-400 to-violet-500 transition-all duration-500"
              style={{ width: `${stats.progress}%` }}
            />
          </div>
          <p className="text-[11px] text-fg-muted">
            {stats.totalTx} / {stats.currentTier.next} transaksi menuju level berikutnya
          </p>
        </Card>

        <Card className="p-5 grid grid-cols-3 gap-3 items-center">
          <div>
            <p className="text-[11px] text-fg-muted">Total Order</p>
            <p className="font-display font-bold text-lg text-fg tabular-nums">{stats.totalTx}</p>
          </div>
          <div>
            <p className="text-[11px] text-fg-muted">Bulan Ini</p>
            <p className="font-display font-bold text-sm text-gold-300 tabular-nums">{formatRupiah(stats.monthSpend)}</p>
          </div>
          <div>
            <p className="text-[11px] text-fg-muted">Sukses</p>
            <p className="font-display font-bold text-lg text-success tabular-nums">{stats.successRate}%</p>
          </div>
        </Card>

        {/* Mini 7-Day SVG Chart */}
        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-fg-muted">
            <span className="flex items-center gap-1.5"><TrendingUp size={14} className="text-violet-400" /> Aktivitas 7 Hari</span>
          </div>
          <svg viewBox="0 0 140 42" className="w-full h-11 overflow-visible">
            {stats.days.map((d, idx) => {
              const barH = Math.max(4, Math.round((d.count / stats.maxCount) * 34));
              return (
                <rect
                  key={d.key}
                  x={idx * 20 + 2}
                  y={38 - barH}
                  width="12"
                  height={barH}
                  rx="4"
                  className={d.count > 0 ? 'fill-gold-400' : 'fill-ink-700'}
                />
              );
            })}
          </svg>
        </Card>
      </div>

      {/* Favorites + Telegram Link + Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-fg flex items-center gap-2">
            <Star size={15} className="text-gold-400" /> Nomor & ID Favorit
          </h3>
          <form onSubmit={handleAddFavorite} className="flex flex-col sm:flex-row gap-2">
            <Input placeholder="Label (mis. HP Ibu)" value={favLabel} onChange={(e) => setFavLabel(e.target.value)} />
            <Input placeholder="Nomor / ID Game" value={favTarget} onChange={(e) => setFavTarget(e.target.value)} />
            <Button type="submit" size="sm" variant="gold" className="shrink-0">
              <Plus size={14} /> Simpan
            </Button>
          </form>
          {favorites.length === 0 ? (
            <p className="text-xs text-fg-subtle">Belum ada nomor/ID favorit tersimpan.</p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {favorites.map((f) => (
                <div key={f.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-ink-900 border border-ink-700 text-xs">
                  <div>
                    <strong className="text-fg">{f.label}</strong>{' '}
                    <span className="text-fg-muted font-mono">({f.targetDestination})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteFavorite(f.id)}
                    aria-label="Hapus favorit"
                    className="text-fg-subtle hover:text-danger p-1 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <h3 className="font-display font-bold text-sm text-fg">Preferensi & Notifikasi Telegram</h3>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="primary" size="sm" loading={linkingTg} onClick={handleLinkTelegram}>
              <Send size={14} />
              <span>Hubungkan Telegram</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
                if (next) playSound('tap');
              }}
            >
              {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>Suara: {soundOn ? 'Aktif' : 'Mati'}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={toggleTheme}>
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
              <span>Tema: {isDark ? 'Malam' : 'Siang'}</span>
            </Button>
          </div>
          <p className="text-[11px] text-fg-muted">
            Tautkan akun Telegram untuk menerima gambar invoice LUNAS & SUKSES secara instan di chat pribadi Anda.
          </p>
        </Card>
      </div>
    </div>
  );
}
