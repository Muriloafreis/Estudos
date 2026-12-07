import { createSeedState } from '../data/seedData';
import type { CustomOfficialDocEntry, StudyState } from '../types/study';

export const CURRENT_STUDY_SCHEMA_VERSION = 4;
export const PRE_MIGRATION_SNAPSHOT_KEY = 'caderno_study_snapshot_pre_v1';
export const PRE_V2_MIGRATION_SNAPSHOT_KEY = 'caderno_study_snapshot_pre_v2';
export const PRE_V3_MIGRATION_SNAPSHOT_KEY = 'caderno_study_snapshot_pre_v3';
export const PRE_V4_MIGRATION_SNAPSHOT_KEY = 'caderno_study_snapshot_pre_v4';
export const LOCAL_BACKUP_SNAPSHOTS_KEY = 'caderno_local_backup_snapshots_v1';
export const STORAGE_QUOTA_ERROR_EVENT = 'caderno-storage-quota-error';
export const STORAGE_QUOTA_COMPACTED_EVENT = 'caderno-storage-quota-compacted';

export const CORE_PROTECTED_STORAGE_KEYS = [
  'caderno_study_workspace_v1',
  'caderno_tutor_target_v1',
  'caderno_inactivity_alert_config_v1',
  'caderno_official_docs_custom_v1',
] as const;

export const TUTOR_EXPLANATIONS_CACHE_KEY = 'caderno_tutor_explanations_v3';
export const TUTOR_REVIEWS_CACHE_KEY = 'caderno_tutor_reviews_v3';
export const DRIVE_CATALOG_CACHE_KEY = 'caderno_drive_catalog_v1';

const LEGACY_EPOCH_ISO = '1970-01-01T00:00:00.000Z';
const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_TOMBSTONE_ENTRIES = 300;

export type StorageWriteResult =
  | { ok: true; compacted?: boolean; freedBytes?: number; message?: string }
  | { ok: false; isQuotaExceeded: boolean; message: string };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface CompactionReport {
  compacted: boolean;
  freedBytes: number;
  affectedKeys: string[];
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted environment
  }
  return null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

function removeOrEmptyKey(storage: StorageLike, key: string): void {
  if (typeof storage.removeItem === 'function') {
    storage.removeItem(key);
    return;
  }
  // Fallback for minimal mock storages without removeItem
  storage.setItem(key, '');
}

/**
 * Compacta caches secundários do Professor Particular e catálogo do Drive quando o
 * armazenamento local (localStorage) aproxima ou atinge a cota, preservando sempre
 * as chaves principais (workspace, alvo do tutor e configurações de plantão).
 */
export function compactTutorCachesForQuota(
  storage: StorageLike | null = getDefaultStorage(),
  options?: { aggressive?: boolean }
): CompactionReport {
  if (!storage) {
    return { compacted: false, freedBytes: 0, affectedKeys: [] };
  }

  const aggressive = Boolean(options?.aggressive);
  const affectedKeys: string[] = [];
  let freedBytes = 0;

  const tryUpdateOrDrop = (
    key: string,
    transform: (raw: string) => string | null
  ): void => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return;
      const before = raw.length;
      const next = transform(raw);
      if (next === null) {
        removeOrEmptyKey(storage, key);
        freedBytes += before;
        affectedKeys.push(key);
      } else if (next.length < before) {
        storage.setItem(key, next);
        freedBytes += before - next.length;
        affectedKeys.push(key);
      }
    } catch {
      try {
        const raw = storage.getItem(key);
        if (raw) {
          removeOrEmptyKey(storage, key);
          freedBytes += raw.length;
          affectedKeys.push(key);
        }
      } catch {
        // Ignore storage failures during compaction
      }
    }
  };

  // 1. Reviews cache: keep up to 2 most recent reviews, or drop on aggressive pass
  tryUpdateOrDrop(TUTOR_REVIEWS_CACHE_KEY, (raw) => {
    if (aggressive) return null;
    try {
      const parsed = JSON.parse(raw) as Record<string, { generatedAt?: string }>;
      if (!parsed || typeof parsed !== 'object') return null;
      const entries = Object.entries(parsed).sort((a, b) => {
        const ta = Date.parse(a[1]?.generatedAt || '') || 0;
        const tb = Date.parse(b[1]?.generatedAt || '') || 0;
        return tb - ta;
      });
      if (entries.length <= 2) return null;
      return JSON.stringify(Object.fromEntries(entries.slice(0, 2)));
    } catch {
      return null;
    }
  });

  // 2. Explanations cache: keep newest 1 lesson per up to 4 buckets, or drop on aggressive pass
  tryUpdateOrDrop(TUTOR_EXPLANATIONS_CACHE_KEY, (raw) => {
    if (aggressive) return null;
    try {
      const parsed = JSON.parse(raw) as Record<string, Array<{ generatedAt?: string }>>;
      if (!parsed || typeof parsed !== 'object') return null;
      const compactedBuckets: Array<[string, Array<{ generatedAt?: string }>, number]> = [];
      for (const [bucketKey, list] of Object.entries(parsed)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const sorted = [...list].sort((a, b) => {
          const ta = Date.parse(a?.generatedAt || '') || 0;
          const tb = Date.parse(b?.generatedAt || '') || 0;
          return tb - ta;
        });
        const newestMs = Date.parse(sorted[0]?.generatedAt || '') || 0;
        compactedBuckets.push([bucketKey, [sorted[0]], newestMs]);
      }
      compactedBuckets.sort((a, b) => b[2] - a[2]);
      const kept = compactedBuckets.slice(0, 4);
      if (kept.length === 0) return null;
      const nextObj: Record<string, Array<{ generatedAt?: string }>> = {};
      for (const [k, v] of kept) {
        nextObj[k] = v;
      }
      const serialized = JSON.stringify(nextObj);
      return serialized.length < raw.length ? serialized : null;
    } catch {
      return null;
    }
  });

  // 3. Drive folder catalog cache: keep active folder only, or drop on aggressive pass
  tryUpdateOrDrop(DRIVE_CATALOG_CACHE_KEY, (raw) => {
    if (aggressive) return null;
    try {
      const parsed = JSON.parse(raw) as {
        uid?: string;
        email?: string | null;
        activeFolderId?: string;
        folders?: Record<string, unknown>;
        lastSyncedAt?: number;
      };
      if (!parsed || !parsed.activeFolderId || !parsed.folders) return null;
      const activeEntry = parsed.folders[parsed.activeFolderId];
      if (!activeEntry) return null;
      const slim = JSON.stringify({
        uid: parsed.uid,
        email: parsed.email ?? null,
        activeFolderId: parsed.activeFolderId,
        folders: { [parsed.activeFolderId]: activeEntry },
        lastSyncedAt: parsed.lastSyncedAt ?? Date.now(),
      });
      return slim.length < raw.length ? slim : null;
    } catch {
      return null;
    }
  });

  // 4. Local safety snapshot ring buffer: trim to newest 1 (or clear on aggressive pass)
  tryUpdateOrDrop(LOCAL_BACKUP_SNAPSHOTS_KEY, (raw) => {
    if (aggressive) return null;
    try {
      const parsed = JSON.parse(raw) as unknown[];
      if (!Array.isArray(parsed) || parsed.length <= 1) return null;
      return JSON.stringify(parsed.slice(0, 1));
    } catch {
      return null;
    }
  });

  return {
    compacted: affectedKeys.length > 0 && freedBytes > 0,
    freedBytes,
    affectedKeys,
  };
}

export function getStorageFootprintSummary(
  storage: StorageLike | null = getDefaultStorage()
): {
  coreBytes: number;
  tutorCacheBytes: number;
  snapshotsBytes: number;
  totalBytes: number;
} {
  if (!storage) {
    return { coreBytes: 0, tutorCacheBytes: 0, snapshotsBytes: 0, totalBytes: 0 };
  }
  const measure = (key: string): number => {
    try {
      return storage.getItem(key)?.length ?? 0;
    } catch {
      return 0;
    }
  };

  const coreBytes = CORE_PROTECTED_STORAGE_KEYS.reduce((sum, k) => sum + measure(k), 0);
  const tutorCacheBytes =
    measure(TUTOR_EXPLANATIONS_CACHE_KEY) +
    measure(TUTOR_REVIEWS_CACHE_KEY) +
    measure(DRIVE_CATALOG_CACHE_KEY);
  const snapshotsBytes =
    measure(LOCAL_BACKUP_SNAPSHOTS_KEY) +
    measure(PRE_MIGRATION_SNAPSHOT_KEY) +
    measure(PRE_V2_MIGRATION_SNAPSHOT_KEY) +
    measure(PRE_V3_MIGRATION_SNAPSHOT_KEY) +
    measure(PRE_V4_MIGRATION_SNAPSHOT_KEY);

  return {
    coreBytes,
    tutorCacheBytes,
    snapshotsBytes,
    totalBytes: coreBytes + tutorCacheBytes + snapshotsBytes,
  };
}

export function safeWriteLocalStorage(
  key: string,
  value: string,
  storage: StorageLike | null = getDefaultStorage()
): StorageWriteResult {
  if (!storage) {
    return {
      ok: false,
      isQuotaExceeded: false,
      message: 'Armazenamento local indisponível neste navegador.',
    };
  }

  try {
    storage.setItem(key, value);
    return { ok: true };
  } catch (err) {
    const quota = isQuotaExceededError(err);

    if (quota) {
      const isWritingTutorCache =
        key === TUTOR_EXPLANATIONS_CACHE_KEY ||
        key === TUTOR_REVIEWS_CACHE_KEY ||
        key === DRIVE_CATALOG_CACHE_KEY;

      // Pass 1: compact old tutor/catalog caches and retry
      const firstPass = compactTutorCachesForQuota(storage, { aggressive: false });
      if (firstPass.compacted) {
        try {
          storage.setItem(key, value);
          const msg =
            'Espaço local liberado automaticamente compactando caches antigos do Professor Particular para salvar seus dados com segurança.';
          dispatchStorageEvent(STORAGE_QUOTA_COMPACTED_EVENT, {
            key,
            freedBytes: firstPass.freedBytes,
            message: msg,
          });
          return {
            ok: true,
            compacted: true,
            freedBytes: firstPass.freedBytes,
            message: msg,
          };
        } catch {
          // Fall through to aggressive pass if writing a protected/core key
        }
      }

      // Pass 2: aggressive cache cleanup when saving non-cache data (workspace, target, snapshots)
      if (!isWritingTutorCache) {
        const secondPass = compactTutorCachesForQuota(storage, { aggressive: true });
        if (secondPass.compacted || firstPass.compacted) {
          try {
            storage.setItem(key, value);
            const totalFreed = firstPass.freedBytes + secondPass.freedBytes;
            const msg =
              'Caches secundários do Professor foram limpos para preservar suas matérias, anotações e flashcards sem perda de dados.';
            dispatchStorageEvent(STORAGE_QUOTA_COMPACTED_EVENT, {
              key,
              freedBytes: totalFreed,
              message: msg,
            });
            return {
              ok: true,
              compacted: true,
              freedBytes: totalFreed,
              message: msg,
            };
          } catch {
            // Still full after aggressive compaction
          }
        }
      }
    }

    const message = quota
      ? 'Limite de armazenamento local (localStorage) atingido mesmo após compactar caches do Professor. Exporte ou envie backup para o Google Drive.'
      : 'Não foi possível salvar os dados localmente neste navegador.';

    dispatchStorageEvent(STORAGE_QUOTA_ERROR_EVENT, {
      key,
      isQuotaExceeded: quota,
      message,
    });

    return { ok: false, isQuotaExceeded: quota, message };
  }
}

function dispatchStorageEvent(eventName: string, detail: Record<string, unknown>): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(eventName, { detail }));
    } catch {
      // Ignore dispatch errors
    }
  }
}

function resolveFallbackUpdatedAt(
  existingUpdatedAt: unknown,
  ...candidates: Array<unknown>
): string {
  if (typeof existingUpdatedAt === 'string' && existingUpdatedAt.trim()) {
    return existingUpdatedAt;
  }
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim()) {
      return cand;
    }
  }
  return LEGACY_EPOCH_ISO;
}

export function pruneDeletedRecordsMap(
  deletedRecords: Record<string, string> | undefined,
  nowMs = Date.now()
): Record<string, string> | undefined {
  if (!deletedRecords || typeof deletedRecords !== 'object') return undefined;
  const cutoff = nowMs - TOMBSTONE_RETENTION_MS;
  const validEntries = Object.entries(deletedRecords)
    .filter(([key, iso]) => {
      if (!key || typeof iso !== 'string') return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= cutoff;
    })
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .slice(0, MAX_TOMBSTONE_ENTRIES);

  if (validEntries.length === 0) return undefined;
  return Object.fromEntries(validEntries);
}

export function recordStudyEntityDeletions(
  existing: Record<string, string> | undefined,
  entries: Array<{ kind: string; id: string }>,
  deletedAtIso = new Date().toISOString()
): Record<string, string> | undefined {
  const next: Record<string, string> = { ...(existing ?? {}) };
  for (const item of entries) {
    if (!item.kind || !item.id) continue;
    next[`${item.kind}:${item.id}`] = deletedAtIso;
  }
  return pruneDeletedRecordsMap(next, Date.parse(deletedAtIso) || Date.now());
}

export function migrateStudyState(
  raw: unknown,
  options?: {
    storage?: StorageLike | null;
    rawSerializedForSnapshot?: string;
    legacyCustomDocs?: CustomOfficialDocEntry[];
  }
): {
  state: StudyState;
  migrated: boolean;
  snapshotSaved: boolean;
} {
  const seed = createSeedState();
  if (!raw || typeof raw !== 'object') {
    return { state: seed, migrated: false, snapshotSaved: false };
  }

  const parsed = raw as Partial<StudyState>;
  if (!Array.isArray(parsed.subjects) || !parsed.settings) {
    return { state: seed, migrated: false, snapshotSaved: false };
  }

  const existingVersion =
    typeof parsed.schemaVersion === 'number' && Number.isFinite(parsed.schemaVersion)
      ? parsed.schemaVersion
      : 0;
  const needsMigration = existingVersion < CURRENT_STUDY_SCHEMA_VERSION;
  let snapshotSaved = false;

  const storage = options?.storage !== undefined ? options.storage : getDefaultStorage();
  if (needsMigration && storage) {
    try {
      const snapshotBody = options?.rawSerializedForSnapshot ?? JSON.stringify(raw);
      if (existingVersion < 1) {
        if (!storage.getItem(PRE_MIGRATION_SNAPSHOT_KEY)) {
          storage.setItem(PRE_MIGRATION_SNAPSHOT_KEY, snapshotBody);
          snapshotSaved = true;
        }
      } else if (existingVersion === 1) {
        if (!storage.getItem(PRE_V2_MIGRATION_SNAPSHOT_KEY)) {
          storage.setItem(PRE_V2_MIGRATION_SNAPSHOT_KEY, snapshotBody);
          snapshotSaved = true;
        }
      } else if (existingVersion === 2) {
        if (!storage.getItem(PRE_V3_MIGRATION_SNAPSHOT_KEY)) {
          storage.setItem(PRE_V3_MIGRATION_SNAPSHOT_KEY, snapshotBody);
          snapshotSaved = true;
        }
      } else if (existingVersion === 3) {
        if (!storage.getItem(PRE_V4_MIGRATION_SNAPSHOT_KEY)) {
          storage.setItem(PRE_V4_MIGRATION_SNAPSHOT_KEY, snapshotBody);
          snapshotSaved = true;
        }
      }
    } catch {
      // Snapshot best-effort; never block load if storage is tight
    }
  }

  const customDocs = Array.isArray(parsed.customOfficialDocs)
    ? parsed.customOfficialDocs
    : Array.isArray(options?.legacyCustomDocs)
      ? options.legacyCustomDocs
      : [];

  const subjects = (Array.isArray(parsed.subjects) ? parsed.subjects : []).map((s) => ({
    ...s,
    updatedAt: resolveFallbackUpdatedAt(s.updatedAt),
  }));

  const decks = (Array.isArray(parsed.decks) ? parsed.decks : []).map((d) => ({
    ...d,
    updatedAt: resolveFallbackUpdatedAt(d.updatedAt, d.createdAt),
  }));

  const cards = (Array.isArray(parsed.cards) ? parsed.cards : []).map((c) => ({
    ...c,
    updatedAt: resolveFallbackUpdatedAt(c.updatedAt, c.lastReviewedAt, c.createdAt),
  }));

  const notes = (Array.isArray(parsed.notes) ? parsed.notes : []).map((n) => ({
    ...n,
    updatedAt: resolveFallbackUpdatedAt(n.updatedAt, n.createdAt),
  }));

  const tasks = (Array.isArray(parsed.tasks) ? parsed.tasks : []).map((t) => ({
    ...t,
    updatedAt: resolveFallbackUpdatedAt(t.updatedAt, t.createdAt),
  }));

  const sessions = (Array.isArray(parsed.sessions) ? parsed.sessions : []).map((s) => ({
    ...s,
    updatedAt: resolveFallbackUpdatedAt(s.updatedAt, s.completedAt),
  }));

  const weakPoints = (Array.isArray(parsed.weakPoints) ? parsed.weakPoints : []).map((w) => ({
    ...w,
    updatedAt: resolveFallbackUpdatedAt(w.updatedAt),
  }));

  const topicMastery = (Array.isArray(parsed.topicMastery) ? parsed.topicMastery : []).map((tm) => ({
    ...tm,
    updatedAt: resolveFallbackUpdatedAt(tm.updatedAt, tm.lastAttemptAt),
  }));

  const tutorMessages = (Array.isArray(parsed.tutorMessages) ? parsed.tutorMessages : []).map(
    (m) => ({
      ...m,
      updatedAt: resolveFallbackUpdatedAt(m.updatedAt, m.timestamp),
    })
  );

  const chalkboardEntries = (
    Array.isArray(parsed.chalkboardEntries) ? parsed.chalkboardEntries : []
  ).map((e) => ({
    ...e,
    updatedAt: resolveFallbackUpdatedAt(e.updatedAt, e.createdAt),
  }));

  const mockExamAttempts = (
    Array.isArray(parsed.mockExamAttempts) ? parsed.mockExamAttempts : []
  ).map((attempt) => ({
    ...attempt,
    updatedAt: resolveFallbackUpdatedAt(attempt.updatedAt, attempt.completedAt, attempt.startedAt),
  }));

  const normalizedCustomDocs = customDocs.map((doc) => ({
    ...doc,
    updatedAt: resolveFallbackUpdatedAt(doc.updatedAt, doc.addedAt),
  }));

  const normalized: StudyState = {
    ...seed,
    ...parsed,
    schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
    subjects,
    decks,
    cards,
    notes,
    tasks,
    sessions,
    weakPoints,
    topicMastery,
    tutorMessages,
    chalkboardEntries,
    mockExamAttempts,
    researchCache: parsed.researchCache ?? null,
    customOfficialDocs: normalizedCustomDocs,
    inactivityConfig: parsed.inactivityConfig
      ? (() => {
          const clampHour = (v: unknown, fallback: number) =>
            typeof v === 'number' && Number.isFinite(v)
              ? Math.max(0, Math.min(23, Math.trunc(v)))
              : fallback;
          const shiftStartHour = clampHour(parsed.inactivityConfig.shiftStartHour, 19);
          const shiftEndHour = clampHour(parsed.inactivityConfig.shiftEndHour, 7);
          return {
            ...parsed.inactivityConfig,
            shiftStartHour,
            shiftEndHour,
            inactivityAlertsEnabled: parsed.inactivityConfig.inactivityAlertsEnabled !== false,
            emailOptIn: parsed.inactivityConfig.emailOptIn === true,
            restStartHour: clampHour(parsed.inactivityConfig.restStartHour, shiftEndHour),
            restEndHour: clampHour(parsed.inactivityConfig.restEndHour, 14),
            energyStudyStartHour: clampHour(parsed.inactivityConfig.energyStudyStartHour, 8),
            energyStudyEndHour: clampHour(parsed.inactivityConfig.energyStudyEndHour, 22),
            restDaysOfWeek: Array.isArray(parsed.inactivityConfig.restDaysOfWeek)
              ? parsed.inactivityConfig.restDaysOfWeek
              : [],
            manualRestDates: Array.isArray(parsed.inactivityConfig.manualRestDates)
              ? parsed.inactivityConfig.manualRestDates
              : [],
            streakFreezeDates: Array.isArray(parsed.inactivityConfig.streakFreezeDates)
              ? parsed.inactivityConfig.streakFreezeDates
              : [],
            streakFreezesAvailable:
              typeof parsed.inactivityConfig.streakFreezesAvailable === 'number' &&
              Number.isFinite(parsed.inactivityConfig.streakFreezesAvailable)
                ? Math.max(0, Math.min(5, Math.trunc(parsed.inactivityConfig.streakFreezesAvailable)))
                : 2,
          };
        })()
      : undefined,
    settings: {
      ...seed.settings,
      ...parsed.settings,
    },
    settingsUpdatedAt: resolveFallbackUpdatedAt(parsed.settingsUpdatedAt),
    deletedRecords: pruneDeletedRecordsMap(parsed.deletedRecords),
  };

  return {
    state: normalized,
    migrated: needsMigration,
    snapshotSaved,
  };
}
