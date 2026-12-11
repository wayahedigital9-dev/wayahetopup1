import React from 'react';

export type OrderBadgeStatus = 'UNPAID' | 'PAID' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'EXPIRED' | string;

export function StatusBadge({ status, label }: { status: OrderBadgeStatus; label?: string }) {
  const norm = String(status || '').toUpperCase();

  if (norm === 'SUCCESS' || norm === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-success/15 text-success border border-success/30">
        <span className="w-1.5 h-1.5 rounded-full bg-success" />
        {label || 'Sukses'}
      </span>
    );
  }

  if (norm === 'PROCESSING' || norm === 'PAID' || norm === 'QUEUED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-info/15 text-info border border-info/30">
        <span className="w-1.5 h-1.5 rounded-full bg-info animate-pulse" />
        {label || 'Diproses'}
      </span>
    );
  }

  if (norm === 'FAILED' || norm === 'EXPIRED' || norm === 'CANCELED' || norm === 'MANUAL_REVIEW') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-danger/15 text-danger border border-danger/30">
        <span className="w-1.5 h-1.5 rounded-full bg-danger" />
        {label || (norm === 'EXPIRED' ? 'Kedaluwarsa' : 'Gagal')}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-warning/15 text-warning border border-warning/30">
      <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
      {label || 'Menunggu bayar'}
    </span>
  );
}
