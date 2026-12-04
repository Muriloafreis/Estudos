import { randomUUID } from 'node:crypto';

export type AiJobKind =
  | 'research'
  | 'tutor_diagnose'
  | 'tutor_chat'
  | 'tutor_explain'
  | 'tutor_review'
  | 'tutor_mock_exam'
  | 'caderno_board';

export type AiJobStatus = 'waiting_retry' | 'retrying' | 'completed' | 'failed';

export interface AiRetryJob {
  id: string;
  ownerUid: string;
  kind: AiJobKind;
  status: AiJobStatus;
  retryAfterSeconds: number;
  retryAt: string;
  retryAtMs: number;
  createdAt: number;
  expiresAtMs: number;
  result?: Record<string, unknown>;
  error?: string;
  timer?: ReturnType<typeof setTimeout>;
}

const DEFAULT_JOB_TTL_MINUTES = 15;

export function getAiJobTtlMs(): number {
  const mins = Number(process.env.AI_JOB_TTL_MINUTES);
  const validMins = Number.isFinite(mins) && mins > 0 ? mins : DEFAULT_JOB_TTL_MINUTES;
  return validMins * 60 * 1000;
}

export class AiJobStore {
  private readonly jobs = new Map<string, AiRetryJob>();
  private readonly ttlMs: number;

  constructor(ttlMs?: number) {
    this.ttlMs = ttlMs ?? getAiJobTtlMs();
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [id, job] of this.jobs.entries()) {
      if (now >= job.expiresAtMs) {
        if (job.timer) clearTimeout(job.timer);
        this.jobs.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  createRetryJob(params: {
    ownerUid: string;
    kind: AiJobKind;
    requestedWaitSeconds: number;
    onTrigger: (job: AiRetryJob) => Promise<void>;
    now?: number;
  }): AiRetryJob {
    const now = params.now ?? Date.now();
    this.pruneExpired(now);

    const waitSeconds = Math.min(75, Math.max(60, params.requestedWaitSeconds || 60));
    const retryAtMs = now + waitSeconds * 1000;
    const expiresAtMs = Math.max(now + this.ttlMs, retryAtMs + 5 * 60 * 1000);
    const id = randomUUID();

    const job: AiRetryJob = {
      id,
      ownerUid: params.ownerUid,
      kind: params.kind,
      status: 'waiting_retry',
      retryAfterSeconds: waitSeconds,
      retryAt: new Date(retryAtMs).toISOString(),
      retryAtMs,
      createdAt: now,
      expiresAtMs,
    };

    job.timer = setTimeout(() => {
      void params.onTrigger(job);
    }, waitSeconds * 1000);
    // Avoid blocking test or server shutdown on background retry timers
    job.timer.unref?.();

    this.jobs.set(id, job);
    return job;
  }

  getForUser(jobId: string, uid: string, now = Date.now()): AiRetryJob | null {
    this.pruneExpired(now);
    const job = this.jobs.get(jobId);
    if (!job || job.ownerUid !== uid || now >= job.expiresAtMs) {
      return null;
    }
    return job;
  }

  deleteForUser(jobId: string, uid: string, now = Date.now()): boolean {
    this.pruneExpired(now);
    const job = this.jobs.get(jobId);
    if (!job || job.ownerUid !== uid || now >= job.expiresAtMs) {
      return false;
    }
    if (job.timer) clearTimeout(job.timer);
    this.jobs.delete(jobId);
    return true;
  }

  clearAll(): void {
    for (const job of this.jobs.values()) {
      if (job.timer) clearTimeout(job.timer);
    }
    this.jobs.clear();
  }
}
