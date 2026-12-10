import type { ReactNode } from 'react';

interface UnimoveCardProps {
  children: ReactNode;
  className?: string;
  variant?: 'default' | 'primary';
  onClick?: () => void;
}

export function UnimoveCard({
  children,
  className = '',
  variant = 'default',
  onClick,
}: UnimoveCardProps) {
  const baseClasses =
    variant === 'primary'
      ? 'rounded-2xl border border-[#2563EB] bg-[#2563EB] p-4 text-white shadow-sm'
      : 'rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 dark:border-slate-800 dark:bg-[#1E293B] dark:text-white';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left transition-transform active:scale-[0.99] ${baseClasses} ${className}`}
      >
        {children}
      </button>
    );
  }

  return <div className={`${baseClasses} ${className}`}>{children}</div>;
}
