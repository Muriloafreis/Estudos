import {
  CustomOfficialDocEntry,
  DetailedExplanationResult,
  DetailedRevisionResult,
  InactivityAlertConfig,
  StudyState,
  TutorTargetConfig,
} from '../types/study';
import {
  attachBackupChecksum,
  BACKUP_FILE_NAME,
  BACKUP_SNAPSHOT_PREFIX,
  buildVersionedSnapshotFileName,
  CloudBackupPayload,
  MAX_DRIVE_BACKUP_SNAPSHOTS,
  selectSnapshotsToPrune,
  verifyBackupChecksum,
} from './backupSyncEngine';
import {
  assertValidDriveId,
  DriveAuthError,
  DriveFile,
  findEstudosFolders,
  isDriveRateLimitResponse,
  isDriveScopeOrTokenAuthError,
  isValidDriveId,
  listAllFolders,
} from './googleDrive';
import { CUSTOM_OFFICIAL_DOCS_KEY, readCustomOfficialDocs } from './officialDocsStorage';
import { DRIVE_QUESTION_REFS_KEY, readDriveQuestionRefs, saveDriveQuestionRefs } from './driveQuestionRefStorage';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  LOCAL_BACKUP_SNAPSHOTS_KEY,
  migrateStudyState,
  PRE_MIGRATION_SNAPSHOT_KEY,
  PRE_V2_MIGRATION_SNAPSHOT_KEY,
  safeWriteLocalStorage,
} from './storageMigration';
import { normalizeInactivityConfig } from './gamification';
import { toSafeExternalUrl } from './urlSafety';

export { BACKUP_FILE_NAME, BACKUP_SNAPSHOT_PREFIX, MAX_DRIVE_BACKUP_SNAPSHOTS };
export type { CloudBackupPayload };

export const BACKUP_FOLDER_STORAGE_KEY = 'caderno_drive_backup_folder_v1';
export const LOCAL_UPDATED_AT_STORAGE_KEY = 'caderno_study_updated_at_v1';
export const LAST_SYNCED_CHECKSUM_KEY = 'caderno_last_synced_checksum_v1';
export const LAST_SNAPSHOT_AT_KEY = 'caderno_last_drive_snapshot_at_v1';
export const INACTIVITY_CONFIG_BACKUP_KEY = 'caderno_inactivity_alert_config_v1';

const DRIVE_CATALOG_KEY = 'caderno_drive_catalog_v1';
const EXPLANATIONS_CACHE_KEY = 'caderno_tutor_explanations_v3';
const REVIEWS_CACHE_KEY = 'caderno_tutor_reviews_v3';

const MAX_LOCAL_SAFETY_SNAPSHOTS = 3;

export interface SavedBackupFolder {
  id: string;
  name: string;
}

export interface LocalBackupSnapshotEntry {
  id: string;
  createdAt: string;
  reason: 'pre_restore' | 'pre_merge' | 'pre_import' | 'manual' | 'pre_migration_v1' | 'pre_migration_v2';
  label: string;
  recordCount: number;
  checksum?: string;
  payload: CloudBackupPayload;
}

function readInactivityConfigFromStorage(): InactivityAlertConfig | undefined {
  try {
    const raw = localStorage.getItem(INACTIVITY_CONFIG_BACKUP_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<InactivityAlertConfig>;
    if (!parsed || typeof parsed !== 'object') return undefined;
    return normalizeInactivityConfig({
      ...parsed,
      lastCalendarEventLink: parsed.lastCalendarEventLink
        ? toSafeExternalUrl(parsed.lastCalendarEventLink) ?? undefined
        : undefined,
    });
  } catch {
    return undefined;
  }
}

export function getSavedBackupFolder(): SavedBackupFolder | null {
  try {
    const raw = localStorage.getItem(BACKUP_FOLDER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedBackupFolder>;
      if (parsed?.id && parsed?.name) {
        return { id: parsed.id, name: parsed.name };
      }
    }
    const catalogRaw = localStorage.getItem(DRIVE_CATALOG_KEY);
    if (catalogRaw) {
      const catalog = JSON.parse(catalogRaw) as {
        activeFolderId?: string;
        folders?: Record<string, { trail?: Array<{ id: string; name: string }> }>;
      };
      const entry = catalog?.activeFolderId ? catalog.folders?.[catalog.activeFolderId] : undefined;
      const root = entry?.trail?.[0];
      if (root?.id && root?.name) {
        return { id: root.id, name: root.name };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function saveBackupFolder(folder: SavedBackupFolder) {
  if (!folder.id || !folder.name) return;
  safeWriteLocalStorage(BACKUP_FOLDER_STORAGE_KEY, JSON.stringify(folder));
}

export function readLocalUpdatedAtMs(): number {
  try {
    const raw = localStorage.getItem(LOCAL_UPDATED_AT_STORAGE_KEY);
    if (!raw) return 0;
    const ms = Number(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
}

export function writeLocalUpdatedAtMs(ms: number) {
  if (ms > 0) {
    safeWriteLocalStorage(LOCAL_UPDATED_AT_STORAGE_KEY, String(ms));
  }
}

export function readLastSyncedChecksum(): string | null {
  try {
    const raw = localStorage.getItem(LAST_SYNCED_CHECKSUM_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function writeLastSyncedChecksum(checksum: string | undefined) {
  if (checksum && checksum.trim()) {
    safeWriteLocalStorage(LAST_SYNCED_CHECKSUM_KEY, checksum.trim());
  }
}

export function readLastSnapshotAtMs(): number {
  try {
    const raw = localStorage.getItem(LAST_SNAPSHOT_AT_KEY);
    if (!raw) return 0;
    const ms = Number(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
}

export function writeLastSnapshotAtMs(ms: number) {
  if (ms > 0) {
    safeWriteLocalStorage(LAST_SNAPSHOT_AT_KEY, String(ms));
  }
}

export function countStudyRecords(state: Partial<StudyState> | null | undefined): number {
  if (!state) return 0;
  return (
    (state.subjects?.length ?? 0) +
    (state.decks?.length ?? 0) +
    (state.cards?.length ?? 0) +
    (state.notes?.length ?? 0) +
    (state.tasks?.length ?? 0) +
    (state.sessions?.length ?? 0) +
    (state.chalkboardEntries?.length ?? 0) +
    (state.weakPoints?.length ?? 0) +
    (state.topicMastery?.length ?? 0) +
    (state.tutorMessages?.length ?? 0) +
    (state.customOfficialDocs?.length ?? 0)
  );
}

export function hasLessonsOrNotes(state: Partial<StudyState> | null | undefined): boolean {
  if (!state) return false;
  return (state.chalkboardEntries?.length ?? 0) > 0 || (state.notes?.length ?? 0) > 0;
}

export function isLocalStateEmptyForRestore(state: StudyState): boolean {
  return (
    !hasLessonsOrNotes(state) &&
    (state.cards?.length ?? 0) === 0 &&
    (state.tasks?.length ?? 0) === 0 &&
    (state.sessions?.length ?? 0) === 0
  );
}

export function buildCloudBackupPayload(
  state: StudyState,
  tutorTarget: TutorTargetConfig,
  updatedAtIso: string,
  inactivityConfigOverride?: InactivityAlertConfig
): CloudBackupPayload {
  let tutorExplanations: Record<string, DetailedExplanationResult[]> | undefined;
  let tutorReviews: Record<string, DetailedRevisionResult> | undefined;

  try {
    const expRaw = localStorage.getItem(EXPLANATIONS_CACHE_KEY);
    if (expRaw) {
      const parsed = JSON.parse(expRaw);
      if (parsed && typeof parsed === 'object') {
        tutorExplanations = parsed as Record<string, DetailedExplanationResult[]>;
      }
    }
  } catch {
    // Ignore parse errors
  }

  try {
    const revRaw = localStorage.getItem(REVIEWS_CACHE_KEY);
    if (revRaw) {
      const parsed = JSON.parse(revRaw);
      if (parsed && typeof parsed === 'object') {
        tutorReviews = parsed as Record<string, DetailedRevisionResult>;
      }
    }
  } catch {
    // Ignore parse errors
  }

  const customOfficialDocs =
    Array.isArray(state.customOfficialDocs) && state.customOfficialDocs.length > 0
      ? state.customOfficialDocs
      : readCustomOfficialDocs();

  const inactivityConfig =
    inactivityConfigOverride ?? state.inactivityConfig ?? readInactivityConfigFromStorage();

  const driveQuestionRefs = readDriveQuestionRefs();

  return attachBackupChecksum({
    ...state,
    schemaVersion: state.schemaVersion ?? CURRENT_STUDY_SCHEMA_VERSION,
    customOfficialDocs,
    inactivityConfig,
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: updatedAtIso,
    tutorTarget,
    tutorExplanations,
    tutorReviews,
    driveQuestionRefs: driveQuestionRefs.length > 0 ? driveQuestionRefs : undefined,
  });
}

export function saveLocalBackupSnapshot(
  payload: CloudBackupPayload,
  reason: LocalBackupSnapshotEntry['reason'],
  label: string
): void {
  try {
    if (isLocalStateEmptyForRestore(payload) && countStudyRecords(payload) === 0) {
      return;
    }
    const existingRaw = localStorage.getItem(LOCAL_BACKUP_SNAPSHOTS_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as LocalBackupSnapshotEntry[]) : [];
    const safeExisting = Array.isArray(existing) ? existing : [];

    // Avoid consecutive duplicate snapshots with identical checksum
    if (payload.checksum && safeExisting[0]?.checksum === payload.checksum) {
      return;
    }

    const entry: LocalBackupSnapshotEntry = {
      id: `local-snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      reason,
      label,
      recordCount: countStudyRecords(payload),
      checksum: payload.checksum,
      payload,
    };

    const next = [entry, ...safeExisting].slice(0, MAX_LOCAL_SAFETY_SNAPSHOTS);
    safeWriteLocalStorage(LOCAL_BACKUP_SNAPSHOTS_KEY, JSON.stringify(next));
  } catch {
    // Best-effort safety snapshot; never block user workflow
  }
}

export function listLocalBackupSnapshots(): LocalBackupSnapshotEntry[] {
  const results: LocalBackupSnapshotEntry[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_BACKUP_SNAPSHOTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && item.payload) {
            results.push(item as LocalBackupSnapshotEntry);
          }
        }
      }
    }
  } catch {
    // Ignore parse errors
  }

  // Include pre-migration safety snapshots if available
  const preMigrationSources: Array<{
    key: string;
    reason: LocalBackupSnapshotEntry['reason'];
    label: string;
  }> = [
    {
      key: PRE_V2_MIGRATION_SNAPSHOT_KEY,
      reason: 'pre_migration_v2',
      label: 'Snapshot pré-migração (v1 → v2)',
    },
    {
      key: PRE_MIGRATION_SNAPSHOT_KEY,
      reason: 'pre_migration_v1',
      label: 'Snapshot pré-migração original',
    },
  ];

  for (const src of preMigrationSources) {
    try {
      const snapRaw = localStorage.getItem(src.key);
      if (!snapRaw) continue;
      const parsed = JSON.parse(snapRaw) as Partial<CloudBackupPayload>;
      if (!parsed || !Array.isArray(parsed.subjects) || !parsed.settings) continue;
      const migrated = migrateStudyState(parsed).state;
      const payload: CloudBackupPayload = {
        ...parsed,
        ...migrated,
        backupVersion: 1,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
      results.push({
        id: src.key,
        createdAt: payload.updatedAt,
        reason: src.reason,
        label: src.label,
        recordCount: countStudyRecords(payload),
        checksum: payload.checksum,
        payload,
      });
    } catch {
      // Ignore corrupt pre-migration snapshot
    }
  }

  return results;
}

export function parseAndValidateManualBackupJson(rawText: string): {
  payload: CloudBackupPayload;
  checksumStatus: 'valid' | 'missing_legacy';
} {
  let parsed: Partial<CloudBackupPayload>;
  try {
    parsed = JSON.parse(rawText) as Partial<CloudBackupPayload>;
  } catch {
    throw new Error('Não foi possível ler o arquivo JSON selecionado.');
  }

  if (
    !parsed ||
    !Array.isArray(parsed.subjects) ||
    !Array.isArray(parsed.cards) ||
    !parsed.settings
  ) {
    throw new Error('Arquivo inválido. Selecione um backup exportado pelo Caderno.');
  }

  const verification = verifyBackupChecksum(parsed);
  if (!verification.valid) {
    throw new Error(
      'Arquivo corrompido ou alterado: a verificação de integridade (checksum SHA-256) falhou.'
    );
  }

  const migrated = migrateStudyState(parsed).state;
  return {
    payload: {
      ...parsed,
      ...migrated,
      backupVersion: 1,
      updatedAt:
        typeof parsed.updatedAt === 'string' && parsed.updatedAt
          ? parsed.updatedAt
          : new Date().toISOString(),
      checksum: parsed.checksum,
      checksumAlgorithm: parsed.checksumAlgorithm,
    },
    checksumStatus: verification.status,
  };
}

export function applyTutorCachesFromBackup(payload: CloudBackupPayload) {
  if (payload.tutorExplanations && typeof payload.tutorExplanations === 'object') {
    safeWriteLocalStorage(EXPLANATIONS_CACHE_KEY, JSON.stringify(payload.tutorExplanations));
  }
  if (payload.tutorReviews && typeof payload.tutorReviews === 'object') {
    safeWriteLocalStorage(REVIEWS_CACHE_KEY, JSON.stringify(payload.tutorReviews));
  }
  if (Array.isArray(payload.customOfficialDocs)) {
    const sanitizedDocs = payload.customOfficialDocs.map((item) => ({
      ...item,
      url: item.url ? toSafeExternalUrl(item.url) ?? undefined : undefined,
    }));
    safeWriteLocalStorage(CUSTOM_OFFICIAL_DOCS_KEY, JSON.stringify(sanitizedDocs));
    window.dispatchEvent(new CustomEvent('caderno-official-docs-restored'));
  }
  if (payload.inactivityConfig && typeof payload.inactivityConfig === 'object') {
    const safeCfg: InactivityAlertConfig = normalizeInactivityConfig({
      ...payload.inactivityConfig,
      lastCalendarEventLink: payload.inactivityConfig.lastCalendarEventLink
        ? toSafeExternalUrl(payload.inactivityConfig.lastCalendarEventLink) ?? undefined
        : undefined,
    });
    safeWriteLocalStorage(INACTIVITY_CONFIG_BACKUP_KEY, JSON.stringify(safeCfg));
    window.dispatchEvent(
      new CustomEvent('caderno-inactivity-config-restored', { detail: safeCfg })
    );
  }
  if (Array.isArray(payload.driveQuestionRefs)) {
    saveDriveQuestionRefs(payload.driveQuestionRefs);
  }
  window.dispatchEvent(new CustomEvent('caderno-tutor-cache-restored'));
}

export async function resolveBackupRootFolder(
  accessToken: string
): Promise<SavedBackupFolder> {
  const saved = getSavedBackupFolder();
  if (saved && saved.id !== 'root') {
    return saved;
  }

  try {
    const estudos = await findEstudosFolders(accessToken);
    if (estudos.length > 0) {
      const folder = { id: estudos[0].id, name: estudos[0].name };
      saveBackupFolder(folder);
      return folder;
    }

    const allFolders = await listAllFolders(accessToken);
    if (allFolders.length > 0) {
      const folder = { id: allFolders[0].id, name: allFolders[0].name };
      saveBackupFolder(folder);
      return folder;
    }
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
  }

  return { id: 'root', name: 'Meu Drive' };
}

export async function findDriveBackupFile(
  accessToken: string,
  preferredFolderId?: string | null
): Promise<DriveFile | null> {
  const fields = encodeURIComponent('files(id, name, mimeType, modifiedTime, size, parents)');

  if (preferredFolderId && preferredFolderId !== 'root' && isValidDriveId(preferredFolderId)) {
    const qFolder = encodeURIComponent(
      `name = '${BACKUP_FILE_NAME}' and '${preferredFolderId}' in parents and trashed = false`
    );
    const folderUrl = `https://www.googleapis.com/drive/v3/files?q=${qFolder}&fields=${fields}&pageSize=5&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;
    const folderRes = await fetch(folderUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (folderRes.status === 401 || folderRes.status === 403) {
      const errText = await folderRes.text().catch(() => '');
      if (isDriveScopeOrTokenAuthError(folderRes.status, errText)) {
        throw new DriveAuthError();
      }
    }
    if (folderRes.ok) {
      const folderData = (await folderRes.json()) as { files?: DriveFile[] };
      if (folderData.files && folderData.files.length > 0) {
        return folderData.files[0];
      }
    }
  }

  const qGlobal = encodeURIComponent(`name = '${BACKUP_FILE_NAME}' and trashed = false`);
  const globalUrl = `https://www.googleapis.com/drive/v3/files?q=${qGlobal}&fields=${fields}&pageSize=10&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;
  const globalRes = await fetch(globalUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!globalRes.ok) {
    const errText = await globalRes.text().catch(() => '');
    if (isDriveScopeOrTokenAuthError(globalRes.status, errText)) {
      throw new DriveAuthError();
    }
    if (isDriveRateLimitResponse(globalRes.status, errText)) {
      throw new Error('Limite temporário de requisições ao localizar backup no Drive.');
    }
    throw new Error(`Erro ao localizar backup no Drive (${globalRes.status}): ${errText}`);
  }
  const globalData = (await globalRes.json()) as { files?: DriveFile[] };
  return globalData.files?.[0] ?? null;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<CloudBackupPayload> {
  const safeFileId = encodeURIComponent(assertValidDriveId(fileId, 'ID do backup no Drive'));
  const url = `https://www.googleapis.com/drive/v3/files/${safeFileId}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isDriveScopeOrTokenAuthError(res.status, errText)) {
      throw new DriveAuthError();
    }
    throw new Error(`Erro ao baixar backup do Drive (${res.status}): ${errText}`);
  }
  const parsed = (await res.json()) as CloudBackupPayload;
  if (
    !parsed ||
    !Array.isArray(parsed.subjects) ||
    !Array.isArray(parsed.cards) ||
    !parsed.settings
  ) {
    throw new Error('O arquivo de backup encontrado no Drive possui formato inválido.');
  }

  const verification = verifyBackupChecksum(parsed);
  if (!verification.valid) {
    throw new Error(
      'Falha de integridade: o backup baixado do Google Drive falhou na verificação de checksum SHA-256.'
    );
  }

  const migrated = migrateStudyState(parsed).state;
  return {
    ...parsed,
    ...migrated,
    backupVersion: 1,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    checksum: parsed.checksum,
    checksumAlgorithm: parsed.checksumAlgorithm,
  };
}

export async function uploadDriveBackupMultipart(
  accessToken: string,
  payload: CloudBackupPayload,
  options: { fileId?: string | null; folderId?: string | null; fileNameOverride?: string }
): Promise<DriveFile> {
  const payloadWithChecksum = payload.checksum ? payload : attachBackupChecksum(payload);
  const targetName = options.fileNameOverride || BACKUP_FILE_NAME;

  const doUpload = async (
    targetFileId?: string | null,
    targetFolderId: string | null | undefined = options.folderId
  ): Promise<Response> => {
    const validTargetFileId =
      targetFileId && isValidDriveId(targetFileId) && targetFileId !== 'root'
        ? targetFileId
        : null;
    const validTargetFolderId =
      targetFolderId && targetFolderId !== 'root' && isValidDriveId(targetFolderId)
        ? targetFolderId
        : null;

    const boundary = `caderno_sync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const metadata: Record<string, unknown> = {
      name: targetName,
      mimeType: 'application/json',
    };
    if (!validTargetFileId && validTargetFolderId) {
      metadata.parents = [validTargetFolderId];
    }

    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(payloadWithChecksum, null, 2)}\r\n` +
      `--${boundary}--`;

    const endpoint = validTargetFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(validTargetFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,parents&supportsAllDrives=true`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,parents&supportsAllDrives=true`;

    return fetch(endpoint, {
      method: validTargetFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });
  };

  let res = await doUpload(options.fileId, options.folderId);

  if (options.fileId && res.status === 404) {
    res = await doUpload(null, options.folderId);
  } else if (options.fileId && res.status === 403) {
    const errText = await res.clone().text().catch(() => '');
    if (!isDriveScopeOrTokenAuthError(res.status, errText) && !isDriveRateLimitResponse(res.status, errText)) {
      res = await doUpload(null, options.folderId);
    }
  }

  // If the selected folder (e.g. a shared read-only "estudos" folder) rejects write with 403/404,
  // fall back cleanly to Drive root so backup sync stays connected instead of failing in a loop.
  if (
    options.folderId &&
    options.folderId !== 'root' &&
    (res.status === 403 || res.status === 404)
  ) {
    const errText = await res.clone().text().catch(() => '');
    if (!isDriveScopeOrTokenAuthError(res.status, errText) && !isDriveRateLimitResponse(res.status, errText)) {
      res = await doUpload(null, 'root');
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isDriveScopeOrTokenAuthError(res.status, errText)) {
      throw new DriveAuthError(
        'Permissão de gravação no Google Drive expirada ou pendente. Reconecte sua conta.'
      );
    }
    if (isDriveRateLimitResponse(res.status, errText)) {
      throw new Error('Limite temporário de gravação do Google Drive atingido. Nova tentativa automática em instantes.');
    }
    throw new Error(`Falha ao enviar backup para o Drive (${res.status}): ${errText}`);
  }

  return (await res.json()) as DriveFile;
}

export async function listDriveBackupSnapshots(
  accessToken: string,
  preferredFolderId?: string | null
): Promise<DriveFile[]> {
  const fields = encodeURIComponent('files(id, name, mimeType, modifiedTime, size, parents)');
  const parentFilter =
    preferredFolderId && preferredFolderId !== 'root' && isValidDriveId(preferredFolderId)
      ? ` and '${preferredFolderId}' in parents`
      : '';
  const q = encodeURIComponent(
    `name contains '${BACKUP_SNAPSHOT_PREFIX}'${parentFilter} and trashed = false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=25&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isDriveScopeOrTokenAuthError(res.status, errText)) {
      throw new DriveAuthError();
    }
    throw new Error(`Erro ao listar versões anteriores no Drive (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { files?: DriveFile[] };
  return selectSnapshotsToPrune(data.files ?? [], 25).kept;
}

async function deleteDriveFileQuietly(accessToken: string, fileId: string): Promise<void> {
  if (!isValidDriveId(fileId) || fileId === 'root') return;
  try {
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
  } catch {
    // Ignore cleanup errors for old snapshots
  }
}

export async function createDriveVersionedSnapshot(
  accessToken: string,
  payload: CloudBackupPayload,
  folderId?: string | null,
  keepCount = MAX_DRIVE_BACKUP_SNAPSHOTS
): Promise<DriveFile | null> {
  const snapshotName = buildVersionedSnapshotFileName(new Date());
  const created = await uploadDriveBackupMultipart(accessToken, payload, {
    folderId,
    fileNameOverride: snapshotName,
  });
  writeLastSnapshotAtMs(Date.now());

  try {
    const allSnapshots = await listDriveBackupSnapshots(accessToken, folderId);
    const { toDelete } = selectSnapshotsToPrune(allSnapshots, keepCount);
    for (const oldFile of toDelete) {
      await deleteDriveFileQuietly(accessToken, oldFile.id);
    }
  } catch {
    // Never fail backup if listing/pruning old snapshots encounters transient error
  }

  return created;
}
