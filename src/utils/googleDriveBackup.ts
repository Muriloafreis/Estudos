import {
  CustomOfficialDocEntry,
  DetailedExplanationResult,
  DetailedRevisionResult,
  InactivityAlertConfig,
  StudyState,
  TutorTargetConfig,
} from '../types/study';
import {
  DriveAuthError,
  DriveFile,
  findEstudosFolders,
  listAllFolders,
} from './googleDrive';
import { CUSTOM_OFFICIAL_DOCS_KEY, readCustomOfficialDocs } from './officialDocsStorage';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
  safeWriteLocalStorage,
} from './storageMigration';
import { toSafeExternalUrl } from './urlSafety';

export const BACKUP_FILE_NAME = 'caderno-estudos-backup.json';
export const BACKUP_FOLDER_STORAGE_KEY = 'caderno_drive_backup_folder_v1';
export const LOCAL_UPDATED_AT_STORAGE_KEY = 'caderno_study_updated_at_v1';
export const INACTIVITY_CONFIG_BACKUP_KEY = 'caderno_inactivity_alert_config_v1';

const DRIVE_CATALOG_KEY = 'caderno_drive_catalog_v1';
const EXPLANATIONS_CACHE_KEY = 'caderno_tutor_explanations_v3';
const REVIEWS_CACHE_KEY = 'caderno_tutor_reviews_v3';

export interface SavedBackupFolder {
  id: string;
  name: string;
}

export interface CloudBackupPayload extends StudyState {
  backupVersion: 1;
  updatedAt: string;
  tutorTarget?: TutorTargetConfig;
  tutorExplanations?: Record<string, DetailedExplanationResult[]>;
  tutorReviews?: Record<string, DetailedRevisionResult>;
  customOfficialDocs?: CustomOfficialDocEntry[];
  inactivityConfig?: InactivityAlertConfig;
}

function readInactivityConfigFromStorage(): InactivityAlertConfig | undefined {
  try {
    const raw = localStorage.getItem(INACTIVITY_CONFIG_BACKUP_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<InactivityAlertConfig>;
    if (!parsed || typeof parsed !== 'object') return undefined;
    return {
      enabled: Boolean(parsed.enabled),
      nightShift12x36Enabled: parsed.nightShift12x36Enabled !== false,
      shiftAnchorDate:
        typeof parsed.shiftAnchorDate === 'string' && parsed.shiftAnchorDate
          ? parsed.shiftAnchorDate
          : new Date().toISOString().slice(0, 10),
      shiftStartHour:
        typeof parsed.shiftStartHour === 'number' && Number.isFinite(parsed.shiftStartHour)
          ? parsed.shiftStartHour
          : 19,
      shiftEndHour:
        typeof parsed.shiftEndHour === 'number' && Number.isFinite(parsed.shiftEndHour)
          ? parsed.shiftEndHour
          : 7,
      thresholdHours:
        typeof parsed.thresholdHours === 'number' && Number.isFinite(parsed.thresholdHours)
          ? parsed.thresholdHours
          : 24,
      recipientEmail: typeof parsed.recipientEmail === 'string' ? parsed.recipientEmail : '',
      lastAlertSentAt: typeof parsed.lastAlertSentAt === 'string' ? parsed.lastAlertSentAt : undefined,
      lastAlertForActivityAt:
        typeof parsed.lastAlertForActivityAt === 'string'
          ? parsed.lastAlertForActivityAt
          : undefined,
      lastCalendarEventLink: parsed.lastCalendarEventLink
        ? toSafeExternalUrl(parsed.lastCalendarEventLink) ?? undefined
        : undefined,
    };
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
  // Specifically protect against empty state (0 lessons & 0 notes and no cards/tasks/sessions)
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

  return {
    ...state,
    schemaVersion: state.schemaVersion ?? CURRENT_STUDY_SCHEMA_VERSION,
    customOfficialDocs,
    inactivityConfig,
    backupVersion: 1,
    updatedAt: updatedAtIso,
    tutorTarget,
    tutorExplanations,
    tutorReviews,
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
    const safeCfg: InactivityAlertConfig = {
      ...payload.inactivityConfig,
      shiftStartHour: 19,
      shiftEndHour: 7,
      lastCalendarEventLink: payload.inactivityConfig.lastCalendarEventLink
        ? toSafeExternalUrl(payload.inactivityConfig.lastCalendarEventLink) ?? undefined
        : undefined,
    };
    safeWriteLocalStorage(INACTIVITY_CONFIG_BACKUP_KEY, JSON.stringify(safeCfg));
    window.dispatchEvent(
      new CustomEvent('caderno-inactivity-config-restored', { detail: safeCfg })
    );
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

  if (preferredFolderId && preferredFolderId !== 'root') {
    const qFolder = encodeURIComponent(
      `name = '${BACKUP_FILE_NAME}' and '${preferredFolderId}' in parents and trashed = false`
    );
    const folderUrl = `https://www.googleapis.com/drive/v3/files?q=${qFolder}&fields=${fields}&pageSize=5&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;
    const folderRes = await fetch(folderUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (folderRes.status === 401 || folderRes.status === 403) {
      throw new DriveAuthError();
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
  if (globalRes.status === 401 || globalRes.status === 403) {
    throw new DriveAuthError();
  }
  if (!globalRes.ok) {
    const errText = await globalRes.text().catch(() => '');
    throw new Error(`Erro ao localizar backup no Drive (${globalRes.status}): ${errText}`);
  }
  const globalData = (await globalRes.json()) as { files?: DriveFile[] };
  return globalData.files?.[0] ?? null;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<CloudBackupPayload> {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro ao baixar backup do Drive (${res.status}): ${errText}`);
  }
  const parsed = (await res.json()) as CloudBackupPayload;
  if (
    !parsed ||
    !Array.isArray(parsed.subjects) ||
    !Array.isArray(parsed.cards) ||
    !parsed.settings
  ) {
    throw new Error('O arquivo caderno-estudos-backup.json encontrado no Drive possui formato inválido.');
  }
  const migrated = migrateStudyState(parsed).state;
  return {
    ...parsed,
    ...migrated,
    backupVersion: 1,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
  };
}

export async function uploadDriveBackupMultipart(
  accessToken: string,
  payload: CloudBackupPayload,
  options: { fileId?: string | null; folderId?: string | null }
): Promise<DriveFile> {
  const doUpload = async (targetFileId?: string | null): Promise<Response> => {
    const boundary = `caderno_sync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const metadata: Record<string, unknown> = {
      name: BACKUP_FILE_NAME,
      mimeType: 'application/json',
    };
    if (!targetFileId && options.folderId && options.folderId !== 'root') {
      metadata.parents = [options.folderId];
    }

    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(payload, null, 2)}\r\n` +
      `--${boundary}--`;

    const endpoint = targetFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${targetFileId}?uploadType=multipart&fields=id,name,modifiedTime,parents&supportsAllDrives=true`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,parents&supportsAllDrives=true`;

    return fetch(endpoint, {
      method: targetFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });
  };

  let res = await doUpload(options.fileId);

  if (options.fileId && res.status === 404) {
    res = await doUpload(null);
  } else if (options.fileId && res.status === 403) {
    const errText = await res.clone().text().catch(() => '');
    if (errText.includes('appNotAuthorizedToFile')) {
      res = await doUpload(null);
    }
  }

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(
      'Permissão de gravação no Google Drive expirada ou pendente. Reconecte sua conta.'
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao enviar backup para o Drive (${res.status}): ${errText}`);
  }

  return (await res.json()) as DriveFile;
}
