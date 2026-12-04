export interface DailyBudgetLimits {
  maxCallsPerUser: number;
  maxTokensPerUser: number;
}

interface UserDailyUsage {
  dayKey: string;
  calls: number;
  estimatedTokens: number;
}

export interface BudgetCheckResult {
  allowed: boolean;
  dayKey: string;
  usedCalls: number;
  usedTokens: number;
  limits: DailyBudgetLimits;
  retryAfterSeconds: number;
  error?: string;
}

export interface AiAuditLogEntry {
  type: 'ai_audit';
  timestamp: string;
  uid: string;
  route: string;
  model: string;
  latencyMs: number;
  status: 'ok' | 'cached' | 'rate_limited' | 'budget_exceeded' | 'fallback' | 'error';
  estimatedTokens: number;
}

function parsePositiveIntEnv(value: string | undefined, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

export function getConfiguredBudgetLimits(): DailyBudgetLimits {
  return {
    maxCallsPerUser: parsePositiveIntEnv(process.env.AI_DAILY_MAX_CALLS_PER_USER, 120),
    maxTokensPerUser: parsePositiveIntEnv(process.env.AI_DAILY_MAX_TOKENS_PER_USER, 500_000),
  };
}

export function getSaoPauloDayKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function secondsUntilNextSaoPauloMidnight(now = new Date()): number {
  const spParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);

  const hour = Number(spParts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = Number(spParts.find((p) => p.type === 'minute')?.value ?? '0');
  const second = Number(spParts.find((p) => p.type === 'second')?.value ?? '0');
  const elapsed = hour * 3600 + minute * 60 + second;
  return Math.max(60, 86400 - elapsed);
}

export function estimateTokensFromInput(value: unknown): number {
  if (typeof value === 'string') {
    return Math.max(1, Math.ceil(value.length / 4));
  }
  try {
    const serialized = JSON.stringify(value ?? '');
    return Math.max(1, Math.ceil(serialized.length / 4));
  } catch {
    return 100;
  }
}

export class UserAiBudgetTracker {
  private readonly usageByUid = new Map<string, UserDailyUsage>();
  private readonly customLimits?: Partial<DailyBudgetLimits>;

  constructor(customLimits?: Partial<DailyBudgetLimits>) {
    this.customLimits = customLimits;
  }

  private getLimits(): DailyBudgetLimits {
    const envLimits = getConfiguredBudgetLimits();
    return {
      maxCallsPerUser: this.customLimits?.maxCallsPerUser ?? envLimits.maxCallsPerUser,
      maxTokensPerUser: this.customLimits?.maxTokensPerUser ?? envLimits.maxTokensPerUser,
    };
  }

  private pruneOldDays(todayKey: string): void {
    for (const [uid, usage] of this.usageByUid.entries()) {
      if (usage.dayKey !== todayKey) {
        this.usageByUid.delete(uid);
      }
    }
  }

  private getOrInitUsage(uid: string, todayKey: string): UserDailyUsage {
    this.pruneOldDays(todayKey);
    const existing = this.usageByUid.get(uid);
    if (existing && existing.dayKey === todayKey) {
      return existing;
    }
    const fresh: UserDailyUsage = {
      dayKey: todayKey,
      calls: 0,
      estimatedTokens: 0,
    };
    this.usageByUid.set(uid, fresh);
    return fresh;
  }

  checkBudget(uid: string, estimatedRequestTokens = 0, now = new Date()): BudgetCheckResult {
    const dayKey = getSaoPauloDayKey(now);
    const usage = this.getOrInitUsage(uid, dayKey);
    const limits = this.getLimits();
    const retryAfterSeconds = secondsUntilNextSaoPauloMidnight(now);

    const callsExceeded = usage.calls >= limits.maxCallsPerUser;
    const tokensExceeded =
      usage.estimatedTokens + Math.max(0, estimatedRequestTokens) > limits.maxTokensPerUser &&
      usage.calls > 0;

    if (callsExceeded || tokensExceeded || usage.estimatedTokens >= limits.maxTokensPerUser) {
      return {
        allowed: false,
        dayKey,
        usedCalls: usage.calls,
        usedTokens: usage.estimatedTokens,
        limits,
        retryAfterSeconds,
        error:
          `Orçamento diário de IA atingido (${usage.calls}/${limits.maxCallsPerUser} chamadas e ` +
          `${usage.estimatedTokens}/${limits.maxTokensPerUser} tokens estimados hoje). ` +
          `O limite reinicia à meia-noite (horário de Brasília) ou pode ser ajustado nas variáveis AI_DAILY_MAX_CALLS_PER_USER / AI_DAILY_MAX_TOKENS_PER_USER.`,
      };
    }

    return {
      allowed: true,
      dayKey,
      usedCalls: usage.calls,
      usedTokens: usage.estimatedTokens,
      limits,
      retryAfterSeconds,
    };
  }

  recordUsage(uid: string, callsDelta: number, tokensDelta: number, now = new Date()): UserDailyUsage {
    const dayKey = getSaoPauloDayKey(now);
    const usage = this.getOrInitUsage(uid, dayKey);
    usage.calls += Math.max(0, Math.floor(callsDelta));
    usage.estimatedTokens += Math.max(0, Math.ceil(tokensDelta));
    return { ...usage };
  }

  getUsageSnapshot(uid: string, now = new Date()): UserDailyUsage {
    const dayKey = getSaoPauloDayKey(now);
    return { ...this.getOrInitUsage(uid, dayKey) };
  }
}

export function buildAiAuditLogEntry(params: {
  uid: string;
  route: string;
  model: string;
  latencyMs: number;
  status: AiAuditLogEntry['status'];
  estimatedTokens: number;
}): AiAuditLogEntry {
  return {
    type: 'ai_audit',
    timestamp: new Date().toISOString(),
    uid: params.uid,
    route: params.route,
    model: params.model || 'unknown',
    latencyMs: Math.max(0, Math.round(params.latencyMs)),
    status: params.status,
    estimatedTokens: Math.max(0, Math.round(params.estimatedTokens)),
  };
}

export function logAiAuditEvent(
  params: {
    uid: string;
    route: string;
    model: string;
    latencyMs: number;
    status: AiAuditLogEntry['status'];
    estimatedTokens: number;
  },
  logger: (line: string) => void = (line) => console.info(line)
): AiAuditLogEntry {
  const entry = buildAiAuditLogEntry(params);
  logger(JSON.stringify(entry));
  return entry;
}
