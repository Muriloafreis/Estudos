export interface ParsedApiQuotaInfo {
  isRateLimited: boolean;
  retryAfterSeconds: number;
  usedFallback: boolean;
  fallbackLabel?: string;
  message: string;
}

export function parseApiRateLimitOrFallback(params: {
  status: number;
  data: Record<string, unknown> | null | undefined;
  defaultError?: string;
  defaultFallbackLabel?: string;
}): ParsedApiQuotaInfo {
  const { status, data, defaultError, defaultFallbackLabel } = params;
  const retryAfterSeconds =
    typeof data?.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds) && data.retryAfterSeconds > 0
      ? Math.ceil(data.retryAfterSeconds)
      : status === 429
        ? 30
        : 0;

  const isRateLimited = status === 429 || retryAfterSeconds > 0;
  const usedFallback = Boolean(data?.usedFallback || data?.usedFallbackParser);
  const rawNotice = typeof data?.notice === 'string' && data.notice.trim() ? data.notice.trim() : '';
  const rawError = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : '';

  const fallbackLabel = usedFallback
    ? rawNotice || defaultFallbackLabel || 'Modo fallback local ativado automaticamente.'
    : undefined;

  if (status >= 200 && status < 300) {
    if (usedFallback) {
      return {
        isRateLimited: retryAfterSeconds > 0,
        retryAfterSeconds,
        usedFallback: true,
        fallbackLabel,
        message:
          retryAfterSeconds > 0
            ? `${fallbackLabel} Limite 429 ativo — aguarde ${retryAfterSeconds}s para nova geração com IA.`
            : fallbackLabel || 'Resposta gerada via fallback local.',
      };
    }
    return {
      isRateLimited: false,
      retryAfterSeconds: 0,
      usedFallback: false,
      message: rawNotice,
    };
  }

  const baseError = rawError || defaultError || `Falha na requisição (HTTP ${status}).`;
  const waitSuffix =
    retryAfterSeconds > 0 && !baseError.includes(`${retryAfterSeconds}s`)
      ? ` Tempo de espera: ${retryAfterSeconds}s.`
      : '';
  const fallbackSuffix = usedFallback && fallbackLabel ? ` Fallback usado: ${fallbackLabel}` : '';

  return {
    isRateLimited,
    retryAfterSeconds,
    usedFallback,
    fallbackLabel,
    message: `${baseError}${waitSuffix}${fallbackSuffix}`.trim(),
  };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
