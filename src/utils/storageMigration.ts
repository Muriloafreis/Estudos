import { createSeedState } from '../data/seedData';
import type { CustomOfficialDocEntry, StudyState } from '../types/study';

export const CURRENT_STUDY_SCHEMA_VERSION = 1;
export const PRE_MIGRATION_SNAPSHOT_KEY = 'caderno_study_snapshot_pre_v1';
export const STORAGE_QUOTA_ERROR_EVENT = 'caderno-storage-quota-error';

export type StorageWriteResult =
  | { ok: true }
  | { ok: false; isQuotaExceeded: boolean; message: string };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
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
    const message = quota
      ? 'Limite de armazenamento local (localStorage) atingido. Faça backup no Google Drive e limpe caches antigos para não perder dados recentes.'
      : 'Não foi possível salvar os dados localmente neste navegador.';

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent(STORAGE_QUOTA_ERROR_EVENT, {
            detail: { key, isQuotaExceeded: quota, message },
          })
        );
      } catch {
        // Ignore dispatch errors
      }
    }

    return { ok: false, isQuotaExceeded: quota, message };
  }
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
      const existingSnap = storage.getItem(PRE_MIGRATION_SNAPSHOT_KEY);
      if (!existingSnap) {
        const snapshotBody = options?.rawSerializedForSnapshot ?? JSON.stringify(raw);
        storage.setItem(PRE_MIGRATION_SNAPSHOT_KEY, snapshotBody);
        snapshotSaved = true;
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

  const normalized: StudyState = {
    ...seed,
    ...parsed,
    schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
    subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
    decks: Array.isArray(parsed.decks) ? parsed.decks : [],
    cards: Array.isArray(parsed.cards) ? parsed.cards : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    weakPoints: Array.isArray(parsed.weakPoints) ? parsed.weakPoints : [],
    topicMastery: Array.isArray(parsed.topicMastery) ? parsed.topicMastery : [],
    tutorMessages: Array.isArray(parsed.tutorMessages) ? parsed.tutorMessages : [],
    chalkboardEntries: Array.isArray(parsed.chalkboardEntries) ? parsed.chalkboardEntries : [],
    researchCache: parsed.researchCache ?? null,
    customOfficialDocs: customDocs,
    inactivityConfig: parsed.inactivityConfig ?? undefined,
    settings: {
      ...seed.settings,
      ...parsed.settings,
    },
  };

  return {
    state: normalized,
    migrated: needsMigration,
    snapshotSaved,
  };
}
