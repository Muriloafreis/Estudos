import type {
  ChalkboardEntry,
  CustomOfficialDocEntry,
  Deck,
  DetailedExplanationResult,
  DetailedRevisionResult,
  Flashcard,
  FocusSession,
  InactivityAlertConfig,
  MockExamAttempt,
  StudyNote,
  StudyState,
  StudyTask,
  Subject,
  TopicMasteryRecord,
  TutorMessage,
  TutorTargetConfig,
  WeakPointRecord,
} from '../types/study';
import type { DriveQuestionReference } from './driveQuestionRef';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
  pruneDeletedRecordsMap,
} from './storageMigration';

export const BACKUP_FILE_NAME = 'caderno-estudos-backup.json';
export const BACKUP_SNAPSHOT_PREFIX = 'caderno-estudos-backup-v-';
export const MAX_DRIVE_BACKUP_SNAPSHOTS = 5;

export interface CloudBackupPayload extends StudyState {
  backupVersion: 1;
  syncFormatVersion?: 2;
  updatedAt: string;
  checksumAlgorithm?: 'sha256';
  checksum?: string;
  tutorTarget?: TutorTargetConfig;
  tutorExplanations?: Record<string, DetailedExplanationResult[]>;
  tutorReviews?: Record<string, DetailedRevisionResult>;
  customOfficialDocs?: CustomOfficialDocEntry[];
  inactivityConfig?: InactivityAlertConfig;
  driveQuestionRefs?: DriveQuestionReference[];
}

export type ChecksumVerificationResult =
  | { status: 'valid'; valid: true; expected: string; actual: string }
  | { status: 'missing_legacy'; valid: true }
  | { status: 'mismatch'; valid: false; expected: string; actual: string };

export interface LwwMergeStats {
  addedFromRemote: number;
  updatedFromRemote: number;
  keptLocal: number;
  removedByTombstone: number;
}

export interface LwwMergeResult {
  merged: CloudBackupPayload;
  stats: LwwMergeStats;
}

export type BackupDivergenceDecision =
  | 'in_sync'
  | 'auto_restore_remote'
  | 'auto_upload_local'
  | 'conflict';

// ---------------------------------------------------------------------------
// Deterministic Pure-TS SHA-256 + Canonical JSON
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function computeSha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hiBits, false);
  view.setUint32(paddedLen - 4, loBits, false);

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return Array.from(hash)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJsonStringify(item))).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`).join(',')}}`;
}

function stripVolatileChecksumFields(payload: CloudBackupPayload): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...(payload as unknown as Record<string, unknown>) };
  delete clone.checksum;
  delete clone.checksumAlgorithm;
  return clone;
}

export function computeBackupChecksum(payload: CloudBackupPayload): string {
  return computeSha256Hex(canonicalJsonStringify(stripVolatileChecksumFields(payload)));
}

/**
 * Fingerprint dependente apenas do conteúdo de estudo (ignora timestamps de cabeçalho,
 * schemaVersion e checksum) para detectar divergência real entre dispositivos.
 */
export function computeContentFingerprint(payload: Partial<CloudBackupPayload>): string {
  const contentSubset = {
    subjects: (payload.subjects ?? []).map((s) => ({ id: s.id, name: s.name, color: s.color })),
    decks: (payload.decks ?? []).map((d) => ({
      id: d.id,
      subjectId: d.subjectId,
      title: d.title,
      description: d.description,
    })),
    cards: (payload.cards ?? []).map((c) => ({
      id: c.id,
      deckId: c.deckId,
      front: c.front,
      back: c.back,
      hint: c.hint,
      repetitions: c.repetitions,
      intervalDays: c.intervalDays,
      lastReviewedAt: c.lastReviewedAt,
    })),
    notes: (payload.notes ?? []).map((n) => ({
      id: n.id,
      subjectId: n.subjectId,
      title: n.title,
      cues: n.cues,
      content: n.content,
      summary: n.summary,
    })),
    tasks: (payload.tasks ?? []).map((t) => ({
      id: t.id,
      subjectId: t.subjectId,
      title: t.title,
      dueDate: t.dueDate,
      completed: t.completed,
      priority: t.priority,
    })),
    sessions: (payload.sessions ?? []).map((s) => ({
      id: s.id,
      subjectId: s.subjectId,
      minutes: s.minutes,
      completedAt: s.completedAt,
    })),
    weakPoints: (payload.weakPoints ?? []).map((w) => ({
      id: w.id,
      subjectId: w.subjectId,
      topic: w.topic,
      severity: w.severity,
    })),
    topicMastery: (payload.topicMastery ?? []).map((tm) => ({
      id: tm.id,
      certCode: tm.certCode,
      subtopic: tm.subtopic,
      attempts: tm.attempts,
      mastered: tm.mastered,
    })),
    chalkboardEntries: (payload.chalkboardEntries ?? []).map((e) => ({
      id: e.id,
      subjectId: e.subjectId,
      title: e.title,
      copiedToPhysicalNotebook: e.copiedToPhysicalNotebook,
    })),
    mockExamAttempts: (payload.mockExamAttempts ?? []).map((a) => ({
      id: a.id,
      examCode: a.examCode,
      scorePct: a.scorePct,
      completedAt: a.completedAt,
    })),
    settings: payload.settings,
    tutorTarget: payload.tutorTarget,
  };
  return computeSha256Hex(canonicalJsonStringify(contentSubset));
}

export function attachBackupChecksum(payload: CloudBackupPayload): CloudBackupPayload {
  const checksum = computeBackupChecksum(payload);
  return {
    ...payload,
    syncFormatVersion: 2,
    checksumAlgorithm: 'sha256',
    checksum,
  };
}

export function verifyBackupChecksum(payload: Partial<CloudBackupPayload>): ChecksumVerificationResult {
  if (!payload || typeof payload.checksum !== 'string' || !payload.checksum.trim()) {
    return { status: 'missing_legacy', valid: true };
  }
  const actual = computeBackupChecksum(payload as CloudBackupPayload);
  const expected = payload.checksum.trim().toLowerCase();
  if (actual === expected) {
    return { status: 'valid', valid: true, expected, actual };
  }
  return { status: 'mismatch', valid: false, expected, actual };
}

// ---------------------------------------------------------------------------
// Per-Entity Last-Write-Wins (LWW) Merge
// ---------------------------------------------------------------------------

function parseIsoMs(iso: unknown): number {
  if (typeof iso !== 'string' || !iso.trim()) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getEntityUpdatedMs(item: Record<string, unknown>): number {
  return Math.max(
    parseIsoMs(item.updatedAt),
    parseIsoMs(item.lastAttemptAt),
    parseIsoMs(item.lastReviewedAt),
    parseIsoMs(item.completedAt),
    parseIsoMs(item.addedAt),
    parseIsoMs(item.timestamp),
    parseIsoMs(item.createdAt)
  );
}

function mergeArrayByIdLww<T extends { id: string }>(
  localArr: T[] | undefined,
  remoteArr: T[] | undefined,
  kind: string,
  tombstones: Record<string, string>,
  stats: LwwMergeStats
): T[] {
  const map = new Map<string, { item: T; ms: number; origin: 'local' | 'remote' }>();

  for (const localItem of localArr ?? []) {
    if (!localItem || !localItem.id) continue;
    const ms = getEntityUpdatedMs(localItem as unknown as Record<string, unknown>);
    const tombMs = parseIsoMs(tombstones[`${kind}:${localItem.id}`]);
    if (tombMs > 0 && tombMs >= ms) {
      stats.removedByTombstone += 1;
      continue;
    }
    map.set(localItem.id, { item: localItem, ms, origin: 'local' });
  }

  for (const remoteItem of remoteArr ?? []) {
    if (!remoteItem || !remoteItem.id) continue;
    const remoteMs = getEntityUpdatedMs(remoteItem as unknown as Record<string, unknown>);
    const tombMs = parseIsoMs(tombstones[`${kind}:${remoteItem.id}`]);
    if (tombMs > 0 && tombMs >= remoteMs) {
      if (map.has(remoteItem.id)) {
        map.delete(remoteItem.id);
      }
      stats.removedByTombstone += 1;
      continue;
    }

    const existing = map.get(remoteItem.id);
    if (!existing) {
      map.set(remoteItem.id, { item: remoteItem, ms: remoteMs, origin: 'remote' });
      stats.addedFromRemote += 1;
    } else if (remoteMs > existing.ms) {
      map.set(remoteItem.id, { item: remoteItem, ms: remoteMs, origin: 'remote' });
      stats.updatedFromRemote += 1;
    }
  }

  for (const entry of map.values()) {
    if (entry.origin === 'local') {
      stats.keptLocal += 1;
    }
  }

  return Array.from(map.values()).map((e) => e.item);
}

function mergeDeletedRecords(
  localDeleted: Record<string, string> | undefined,
  remoteDeleted: Record<string, string> | undefined
): Record<string, string> {
  const combined: Record<string, string> = {};
  for (const source of [localDeleted, remoteDeleted]) {
    if (!source) continue;
    for (const [k, iso] of Object.entries(source)) {
      const nextMs = parseIsoMs(iso);
      const prevMs = parseIsoMs(combined[k]);
      if (nextMs > prevMs) {
        combined[k] = iso;
      }
    }
  }
  return pruneDeletedRecordsMap(combined) ?? {};
}

function mergeTutorExplanationsLww(
  localMap: Record<string, DetailedExplanationResult[]> | undefined,
  remoteMap: Record<string, DetailedExplanationResult[]> | undefined
): Record<string, DetailedExplanationResult[]> | undefined {
  if (!localMap && !remoteMap) return undefined;
  const result: Record<string, DetailedExplanationResult[]> = {};
  const allKeys = new Set([...Object.keys(localMap ?? {}), ...Object.keys(remoteMap ?? {})]);

  for (const bucket of allKeys) {
    const byId = new Map<string, DetailedExplanationResult>();
    for (const item of [...(localMap?.[bucket] ?? []), ...(remoteMap?.[bucket] ?? [])]) {
      if (!item?.id) continue;
      const existing = byId.get(item.id);
      if (!existing || parseIsoMs(item.generatedAt) > parseIsoMs(existing.generatedAt)) {
        byId.set(item.id, item);
      }
    }
    const mergedList = Array.from(byId.values()).sort(
      (a, b) => a.lessonNumber - b.lessonNumber
    );
    if (mergedList.length > 0) {
      result[bucket] = mergedList;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function mergeTutorReviewsLww(
  localMap: Record<string, DetailedRevisionResult> | undefined,
  remoteMap: Record<string, DetailedRevisionResult> | undefined
): Record<string, DetailedRevisionResult> | undefined {
  if (!localMap && !remoteMap) return undefined;
  const result: Record<string, DetailedRevisionResult> = { ...(localMap ?? {}) };
  for (const [k, remoteItem] of Object.entries(remoteMap ?? {})) {
    const existing = result[k];
    if (!existing || parseIsoMs(remoteItem?.generatedAt) > parseIsoMs(existing.generatedAt)) {
      result[k] = remoteItem;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function mergeDriveQuestionRefsLww(
  localRefs: DriveQuestionReference[] | undefined,
  remoteRefs: DriveQuestionReference[] | undefined
): DriveQuestionReference[] | undefined {
  if (!localRefs?.length && !remoteRefs?.length) return undefined;
  const byExam = new Map<string, DriveQuestionReference>();
  for (const item of [...(localRefs ?? []), ...(remoteRefs ?? [])]) {
    if (!item?.examCode || !item?.fileId) continue;
    const key = item.examCode.trim().toUpperCase();
    const prev = byExam.get(key);
    if (!prev || parseIsoMs(item.syncedAt) > parseIsoMs(prev.syncedAt)) {
      byExam.set(key, item);
    }
  }
  const merged = Array.from(byExam.values());
  return merged.length > 0 ? merged : undefined;
}

export function mergeCloudBackupsLww(
  localRaw: CloudBackupPayload,
  remoteRaw: CloudBackupPayload,
  nowIso = new Date().toISOString()
): LwwMergeResult {
  const localState = migrateStudyState(localRaw).state;
  const remoteState = migrateStudyState(remoteRaw).state;

  const tombstones = mergeDeletedRecords(localState.deletedRecords, remoteState.deletedRecords);
  const stats: LwwMergeStats = {
    addedFromRemote: 0,
    updatedFromRemote: 0,
    keptLocal: 0,
    removedByTombstone: 0,
  };

  const subjects = mergeArrayByIdLww<Subject>(
    localState.subjects,
    remoteState.subjects,
    'subject',
    tombstones,
    stats
  );
  const decks = mergeArrayByIdLww<Deck>(
    localState.decks,
    remoteState.decks,
    'deck',
    tombstones,
    stats
  );
  const cards = mergeArrayByIdLww<Flashcard>(
    localState.cards,
    remoteState.cards,
    'card',
    tombstones,
    stats
  );
  const notes = mergeArrayByIdLww<StudyNote>(
    localState.notes,
    remoteState.notes,
    'note',
    tombstones,
    stats
  );
  const tasks = mergeArrayByIdLww<StudyTask>(
    localState.tasks,
    remoteState.tasks,
    'task',
    tombstones,
    stats
  );
  const sessions = mergeArrayByIdLww<FocusSession>(
    localState.sessions,
    remoteState.sessions,
    'session',
    tombstones,
    stats
  );
  const weakPoints = mergeArrayByIdLww<WeakPointRecord>(
    localState.weakPoints,
    remoteState.weakPoints,
    'weakPoint',
    tombstones,
    stats
  );
  const topicMastery = mergeArrayByIdLww<TopicMasteryRecord>(
    localState.topicMastery,
    remoteState.topicMastery,
    'topicMastery',
    tombstones,
    stats
  );
  const chalkboardEntries = mergeArrayByIdLww<ChalkboardEntry>(
    localState.chalkboardEntries,
    remoteState.chalkboardEntries,
    'chalkboard',
    tombstones,
    stats
  );
  const customOfficialDocs = mergeArrayByIdLww<CustomOfficialDocEntry>(
    localState.customOfficialDocs,
    remoteState.customOfficialDocs,
    'customDoc',
    tombstones,
    stats
  );
  const mockExamAttempts = mergeArrayByIdLww<MockExamAttempt>(
    localState.mockExamAttempts,
    remoteState.mockExamAttempts,
    'mockExam',
    tombstones,
    stats
  );

  const tutorMessageMap = new Map<string, TutorMessage>();
  for (const m of [...(localState.tutorMessages ?? []), ...(remoteState.tutorMessages ?? [])]) {
    if (!m?.id) continue;
    const prev = tutorMessageMap.get(m.id);
    if (
      !prev ||
      getEntityUpdatedMs(m as unknown as Record<string, unknown>) >
        getEntityUpdatedMs(prev as unknown as Record<string, unknown>)
    ) {
      tutorMessageMap.set(m.id, m);
    }
  }
  const tutorMessages = Array.from(tutorMessageMap.values())
    .sort((a, b) => parseIsoMs(a.timestamp) - parseIsoMs(b.timestamp))
    .slice(-40);

  const localSettingsMs = Math.max(
    parseIsoMs(localState.settingsUpdatedAt),
    parseIsoMs(localRaw.updatedAt)
  );
  const remoteSettingsMs = Math.max(
    parseIsoMs(remoteState.settingsUpdatedAt),
    parseIsoMs(remoteRaw.updatedAt)
  );
  const remoteNewerSettings = remoteSettingsMs > localSettingsMs;

  const localResearchMs = parseIsoMs(localState.researchCache?.searchedAt);
  const remoteResearchMs = parseIsoMs(remoteState.researchCache?.searchedAt);
  const researchCache =
    remoteResearchMs > localResearchMs
      ? remoteState.researchCache ?? localState.researchCache
      : localState.researchCache ?? remoteState.researchCache;

  const mergedPayload: CloudBackupPayload = attachBackupChecksum({
    schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: nowIso,
    subjects: subjects.length > 0 ? subjects : localState.subjects,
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
    researchCache: researchCache ?? null,
    customOfficialDocs,
    inactivityConfig: remoteNewerSettings
      ? remoteRaw.inactivityConfig ?? localRaw.inactivityConfig
      : localRaw.inactivityConfig ?? remoteRaw.inactivityConfig,
    settings: remoteNewerSettings ? remoteState.settings : localState.settings,
    settingsUpdatedAt: new Date(Math.max(localSettingsMs, remoteSettingsMs)).toISOString(),
    deletedRecords: Object.keys(tombstones).length > 0 ? tombstones : undefined,
    tutorTarget: remoteNewerSettings
      ? remoteRaw.tutorTarget ?? localRaw.tutorTarget
      : localRaw.tutorTarget ?? remoteRaw.tutorTarget,
    tutorExplanations: mergeTutorExplanationsLww(
      localRaw.tutorExplanations,
      remoteRaw.tutorExplanations
    ),
    tutorReviews: mergeTutorReviewsLww(localRaw.tutorReviews, remoteRaw.tutorReviews),
    driveQuestionRefs: mergeDriveQuestionRefsLww(
      localRaw.driveQuestionRefs,
      remoteRaw.driveQuestionRefs
    ),
  });

  return { merged: mergedPayload, stats };
}

// ---------------------------------------------------------------------------
// Divergence Detection & Versioned Snapshot Helpers
// ---------------------------------------------------------------------------

export function isPayloadEmptyForRestore(state: Partial<StudyState>): boolean {
  const hasLessonsOrNotes =
    (state.chalkboardEntries?.length ?? 0) > 0 || (state.notes?.length ?? 0) > 0;
  return (
    !hasLessonsOrNotes &&
    (state.cards?.length ?? 0) === 0 &&
    (state.tasks?.length ?? 0) === 0 &&
    (state.sessions?.length ?? 0) === 0
  );
}

export function detectBackupDivergence(params: {
  localPayload: CloudBackupPayload;
  remotePayload: CloudBackupPayload;
  lastSyncedChecksum: string | null;
  localUpdatedMs: number;
  remoteUpdatedMs: number;
}): BackupDivergenceDecision {
  const { localPayload, remotePayload, lastSyncedChecksum, localUpdatedMs, remoteUpdatedMs } =
    params;

  const localEmpty = isPayloadEmptyForRestore(localPayload);
  const localZeroLessonsAndNotes =
    (localPayload.chalkboardEntries?.length ?? 0) === 0 && (localPayload.notes?.length ?? 0) === 0;
  const remoteHasRecords =
    (remotePayload.chalkboardEntries?.length ?? 0) > 0 ||
    (remotePayload.notes?.length ?? 0) > 0 ||
    (remotePayload.cards?.length ?? 0) > 0 ||
    (remotePayload.tasks?.length ?? 0) > 0 ||
    (remotePayload.sessions?.length ?? 0) > 0;

  // Critical invariant: never overwrite Drive with an empty local state
  if ((localEmpty || localZeroLessonsAndNotes) && remoteHasRecords) {
    return 'auto_restore_remote';
  }

  if (!remoteHasRecords && !localEmpty) {
    return 'auto_upload_local';
  }

  const localChecksum = localPayload.checksum ?? computeBackupChecksum(localPayload);
  const remoteChecksum = remotePayload.checksum ?? computeBackupChecksum(remotePayload);

  if (localChecksum === remoteChecksum) {
    return 'in_sync';
  }

  const sameContent =
    computeContentFingerprint(localPayload) === computeContentFingerprint(remotePayload);
  if (sameContent) {
    return 'in_sync';
  }

  if (lastSyncedChecksum) {
    const localChanged = localChecksum !== lastSyncedChecksum;
    const remoteChanged = remoteChecksum !== lastSyncedChecksum;

    if (!localChanged && remoteChanged) {
      return 'auto_restore_remote';
    }
    if (localChanged && !remoteChanged) {
      return 'auto_upload_local';
    }
    if (localChanged && remoteChanged) {
      return 'conflict';
    }
  }

  // First sync on a device that already holds local records and differs from remote
  if (localUpdatedMs === 0 && remoteHasRecords) {
    return 'auto_restore_remote';
  }

  return 'conflict';
}

export function buildVersionedSnapshotFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return `${BACKUP_SNAPSHOT_PREFIX}${y}${m}${d}-${hh}${mm}${ss}.json`;
}

export function isVersionedSnapshotFileName(name: string | undefined | null): boolean {
  return (
    typeof name === 'string' &&
    name.startsWith(BACKUP_SNAPSHOT_PREFIX) &&
    name.endsWith('.json')
  );
}

export function selectSnapshotsToPrune<T extends { id: string; name: string; modifiedTime?: string }>(
  files: T[],
  keepCount = MAX_DRIVE_BACKUP_SNAPSHOTS
): { kept: T[]; toDelete: T[] } {
  const valid = files
    .filter((f) => isVersionedSnapshotFileName(f.name))
    .sort((a, b) => {
      const tb = parseIsoMs(b.modifiedTime);
      const ta = parseIsoMs(a.modifiedTime);
      if (tb !== ta) return tb - ta;
      return b.name.localeCompare(a.name);
    });

  const safeKeep = Math.max(1, keepCount);
  return {
    kept: valid.slice(0, safeKeep),
    toDelete: valid.slice(safeKeep),
  };
}
