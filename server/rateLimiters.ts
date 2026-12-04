import type { Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { AuthenticatedRequest } from './authMiddleware.ts';

export interface RateLimiterOptions {
  aiWindowMs?: number;
  aiMaxRequests?: number;
  generalWindowMs?: number;
  generalMaxRequests?: number;
}

function parsePositiveIntEnv(value: string | undefined, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

function getRateLimitKey(req: Request): string {
  const authReq = req as AuthenticatedRequest;
  if (authReq.authUser?.uid) {
    return `uid:${authReq.authUser.uid}`;
  }
  const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  return `ip:${ipKeyGenerator(ip)}`;
}

function buildRateLimitHandler(windowMs: number, scopeLabel: string) {
  return (req: Request, res: Response) => {
    const rateInfo = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit;
    const resetMs = rateInfo?.resetTime ? rateInfo.resetTime.getTime() - Date.now() : windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil(resetMs / 1000));

    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      retryAfterSeconds,
      error: `Limite de requisições (${scopeLabel}) excedido para sua conta. Aguarde ${retryAfterSeconds}s e tente novamente.`,
    });
  };
}

export function createUserRateLimiters(options?: RateLimiterOptions) {
  const aiWindowMs =
    options?.aiWindowMs ??
    parsePositiveIntEnv(process.env.RATE_LIMIT_AI_WINDOW_MS, 60 * 1000);
  const aiMaxRequests =
    options?.aiMaxRequests ?? parsePositiveIntEnv(process.env.RATE_LIMIT_AI_MAX, 20);

  const generalWindowMs =
    options?.generalWindowMs ??
    parsePositiveIntEnv(process.env.RATE_LIMIT_API_WINDOW_MS, 60 * 1000);
  const generalMaxRequests =
    options?.generalMaxRequests ?? parsePositiveIntEnv(process.env.RATE_LIMIT_API_MAX, 120);

  const aiRateLimiter = rateLimit({
    windowMs: aiWindowMs,
    limit: aiMaxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: getRateLimitKey,
    validate: { keyGeneratorIpFallback: false },
    handler: buildRateLimitHandler(aiWindowMs, 'rotas de IA'),
  });

  const generalApiRateLimiter = rateLimit({
    windowMs: generalWindowMs,
    limit: generalMaxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: getRateLimitKey,
    validate: { keyGeneratorIpFallback: false },
    handler: buildRateLimitHandler(generalWindowMs, 'API'),
  });

  return { aiRateLimiter, generalApiRateLimiter };
}
