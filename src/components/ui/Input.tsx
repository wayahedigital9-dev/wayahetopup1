import React from 'react';

export interface InputProps {
  id?: string;
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  label?: string;
  prefixNode?: React.ReactNode;
  suffixNode?: React.ReactNode;
  error?: string;
  hint?: string;
  className?: string;
}

export function Input({
  label,
  prefixNode,
  suffixNode,
  error,
  hint,
  className = '',
  id,
  type = 'text',
  inputMode,
  value,
  onChange,
  placeholder,
}: InputProps) {
  const inputId = id || React.useId();

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-fg-muted">
          {label}
        </label>
      )}
      <div
        className={`relative flex items-center min-h-[48px] rounded-[14px] bg-ink-900 border transition-all focus-within:ring-2 focus-within:ring-violet-500 focus-within:border-violet-500 ${
          error ? 'border-danger' : 'border-ink-700 hover:border-ink-600'
        }`}
      >
        {prefixNode && (
          <div className="pl-3.5 pr-1 flex items-center shrink-0 text-fg-muted">{prefixNode}</div>
        )}
        <input
          id={inputId}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={`w-full bg-transparent text-fg placeholder:text-fg-subtle text-sm font-medium px-3.5 py-2.5 outline-none ${
            prefixNode ? 'pl-2' : ''
          } ${suffixNode ? 'pr-2' : ''} ${className}`}
        />
        {suffixNode && (
          <div className="pr-2.5 pl-1 flex items-center shrink-0 gap-1">{suffixNode}</div>
        )}
      </div>
      {error && <p className="text-xs text-danger font-medium">{error}</p>}
      {!error && hint && <p className="text-[11px] text-fg-subtle">{hint}</p>}
    </div>
  );
}
