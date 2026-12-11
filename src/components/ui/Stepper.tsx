import React from 'react';
import { Check } from 'lucide-react';

export interface StepperProps {
  steps: string[];
  currentStep: number; // 1-indexed
}

export function Stepper({ steps, currentStep }: StepperProps) {
  return (
    <nav aria-label="Tahapan pemesanan" className="w-full py-2">
      <ol className="flex items-center justify-between gap-2">
        {steps.map((label, index) => {
          const stepNumber = index + 1;
          const isDone = stepNumber < currentStep;
          const isActive = stepNumber === currentStep;
          return (
            <li key={label} className="flex items-center gap-2 flex-1 min-w-0 last:flex-initial">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-display font-bold shrink-0 transition-all ${
                    isDone
                      ? 'bg-success text-ink-950'
                      : isActive
                        ? 'bg-gradient-to-br from-gold-400 to-gold-500 text-ink-950 shadow-[var(--shadow-gold)]'
                        : 'bg-ink-800 text-fg-subtle border border-ink-700'
                  }`}
                >
                  {isDone ? <Check size={13} strokeWidth={3} /> : stepNumber}
                </span>
                <span
                  className={`text-xs font-semibold truncate ${
                    isActive ? 'text-fg' : isDone ? 'text-success' : 'text-fg-subtle'
                  }`}
                >
                  {label}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div
                  className={`hidden sm:block flex-1 h-px mx-2 ${
                    isDone ? 'bg-success/50' : 'bg-ink-700'
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
