import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

export function LoadingStateView({
  message = 'Loading...',
}: {
  message?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center p-6 text-center">
      <Loader2
        className="h-8 w-8 animate-spin text-[#2563EB]"
        aria-hidden="true"
      />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
        {message}
      </p>
    </div>
  );
}

export function EmptyStateView({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon?: ReactNode;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center p-6 text-center">
      <div className="text-slate-400 dark:text-slate-500">
        {icon ?? <Inbox className="h-10 w-10" aria-hidden="true" />}
      </div>
      <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
        {title}
      </h3>
      <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">
        {subtitle}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorStateView({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center p-6 text-center">
      <AlertCircle className="h-10 w-10 text-[#EF4444]" aria-hidden="true" />
      <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
        Something went wrong
      </h3>
      <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}
