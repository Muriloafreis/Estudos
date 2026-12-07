import { AlertTriangle, Clock, RefreshCw, ShieldCheck } from 'lucide-react';

interface ApiQuotaNoticeProps {
  message?: string | null;
  isRateLimited?: boolean;
  retryAfterSeconds?: number;
  usedFallback?: boolean;
  fallbackLabel?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  className?: string;
}

export function ApiQuotaNotice({
  message,
  isRateLimited = false,
  retryAfterSeconds = 0,
  usedFallback = false,
  fallbackLabel,
  onRetry,
  retryLabel = 'Tentar novamente',
  retryDisabled = false,
  className = '',
}: ApiQuotaNoticeProps) {
  const hasContent = Boolean(message?.trim() || isRateLimited || usedFallback);
  if (!hasContent) return null;

  const isBlockingError = !usedFallback;
  const effectiveWait = Math.max(0, Math.ceil(retryAfterSeconds));

  return (
    <div
      role={isBlockingError ? 'alert' : 'status'}
      aria-live="polite"
      className={`rounded-xl border p-4 text-xs sm:text-sm ${
        usedFallback
          ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100'
          : isRateLimited
            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
            : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-100'
      } ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {usedFallback ? (
            <ShieldCheck
              className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : isRateLimited ? (
            <Clock
              className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="h-4 w-4 text-red-700 dark:text-red-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          )}

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
              <span>
                {usedFallback
                  ? 'Fallback ativado (sem interrupção)'
                  : isRateLimited
                    ? 'Limite temporário de IA atingido (429)'
                    : 'Não foi possível concluir a solicitação'}
              </span>
              {effectiveWait > 0 && (
                <span className="font-mono text-xs tabular-nums text-amber-800 dark:text-amber-200">
                  · Aguarde {effectiveWait}s
                </span>
              )}
            </div>

            {message && <p className="leading-relaxed">{message}</p>}

            {usedFallback && fallbackLabel && fallbackLabel !== message && (
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Fallback utilizado: {fallbackLabel}
              </p>
            )}
          </div>
        </div>

        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retryDisabled || effectiveWait > 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-current/25 bg-white/80 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {effectiveWait > 0 ? `Disponível em ${effectiveWait}s` : retryLabel}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
