'use client';
import type { ReactNode } from 'react';

/** Big-button primary. Patient-sized. */
export function BigButton({
  onClick,
  children,
  variant = 'primary',
  disabled,
  type,
  className = '',
}: {
  onClick?: () => void;
  children: ReactNode;
  variant?: 'primary' | 'danger' | 'ghost' | 'yes' | 'no';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  const palette =
    variant === 'danger'
      ? 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-400'
      : variant === 'ghost'
        ? 'bg-neutral-100 text-neutral-900 hover:bg-neutral-200 focus:ring-neutral-400'
        : variant === 'yes'
          ? 'bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-400'
          : variant === 'no'
            ? 'bg-amber-500 text-white hover:bg-amber-600 focus:ring-amber-400'
            : 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-400';
  return (
    <button
      type={type ?? 'button'}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-2xl px-8 py-6 text-3xl font-bold shadow-md focus:outline-none focus:ring-4 disabled:opacity-50 disabled:cursor-not-allowed ${palette} ${className}`}
    >
      {children}
    </button>
  );
}

/** Patient-language line with a smaller English line beneath (operator reads this). */
export function BilingualPrompt({
  primary,
  english,
  className = '',
}: {
  primary: string;
  english?: string;
  className?: string;
}) {
  return (
    <div className={`space-y-2 text-center ${className}`}>
      <p className="text-4xl font-semibold leading-tight">{primary}</p>
      {english && english !== primary ? (
        <p className="text-base text-neutral-500">{english}</p>
      ) : null}
    </div>
  );
}
