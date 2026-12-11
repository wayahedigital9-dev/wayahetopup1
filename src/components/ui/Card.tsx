import React from 'react';

export interface CardProps {
  hoverable?: boolean;
  glass?: boolean;
  goldBorder?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  hoverable = false,
  glass = false,
  goldBorder = false,
  className = '',
  children,
}) => {
  return (
    <div
      className={`rounded-[var(--radius-card)] shadow-[var(--shadow-card)] transition-all duration-200 ${
        glass ? 'glass' : 'bg-ink-800 border border-ink-700/80'
      } ${goldBorder ? 'border-gold-gradient' : ''} ${
        hoverable ? 'hover:-translate-y-0.5 hover:border-gold-500/40' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
};
