import {
  isReadableQuestionFile,
  isSecurityBrainFolderName,
  scoreDriveQuestionFileCandidate,
} from './driveQuestionRef';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
  shortcutDetails?: {
    targetId: string;
    targetMimeType: string;
  };
}

export interface DriveQuestionFileCandidate extends DriveFile {
  folderPath: string;
  matchScore: number;
  fromSecurityBrain: boolean;
}

export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';
export const DOC_MIME = 'application/vnd.google-apps.document';
export const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const SLIDE_MIME = 'application/vnd.google-apps.presentation';

export class DriveAuthError extends Error {
  constructor(message = 'Sessão do Google Drive expirada. Conecte novamente.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

const DRIVE_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

export function isValidDriveId(id: unknown): id is string {
  return typeof id === 'string' && (id === 'root' || DRIVE_ID_PATTERN.test(id));
}

export function assertValidDriveId(id: unknown, label = 'ID do Google Drive'): string {
  if (!isValidDriveId(id)) {
    throw new Error(`${label} inválido.`);
  }
  return id;
}

export function isDriveRateLimitResponse(status: number, bodyText: string): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('ratelimitexceeded') ||
    lower.includes('userratelimitexceeded') ||
    lower.includes('sharingratelimitexceeded') ||
    lower.includes('dailylimitexceeded') ||
    lower.includes('quotaexceeded')
  );
}

export function isDriveScopeOrTokenAuthError(status: number, bodyText: string): boolean {
  if (status === 401) return true;
  if (status !== 403) return false;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('access_token_scope_insufficient') ||
    lower.includes('"insufficientpermissions"') ||
    lower.includes("'insufficientpermissions'") ||
    lower.includes('reason":"insufficientpermissions') ||
    lower.includes('invalid_token') ||
    lower.includes('autherror') ||
    lower.includes('invalidcredentials')
  );
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function driveFetch(url: string, accessToken: string): Promise<Response> {
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (res.ok) {
      return res;
    }

    const errText = await res.text().catch(() => '');

    if (isDriveRateLimitResponse(res.status, errText) && attempt < maxAttempts - 1) {
      await sleepMs(700 * (attempt + 1));
      continue;
    }

    if (isDriveScopeOrTokenAuthError(res.status, errText)) {
      throw new DriveAuthError();
    }

    if (isDriveRateLimitResponse(res.status, errText)) {
      throw new Error('Limite temporário de requisições do Google Drive. Tente novamente em instantes.');
    }

    if (res.status === 403) {
      throw new Error(`Permissão restrita para acessar este arquivo ou pasta no Google Drive (403).`);
    }

    throw new Error(`Erro ao acessar Google Drive (${res.status}): ${errText || res.statusText}`);
  }

  throw new Error('Erro ao acessar Google Drive após múltiplas tentativas.');
}

/**
 * Finds folders matching "estudos" (case-insensitive) in the user's Google Drive.
 */
export async function findEstudosFolders(accessToken: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(
    `mimeType = '${FOLDER_MIME}' and trashed = false`
  );
  const fields = encodeURIComponent('files(id, name, mimeType, modifiedTime, webViewLink, parents)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=200&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;

  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveFile[] };
  const allFolders = data.files ?? [];

  const exactMatches = allFolders.filter((f) => f.name.trim().toLowerCase() === 'estudos');
  if (exactMatches.length > 0) {
    return exactMatches;
  }

  return allFolders.filter((f) => f.name.toLowerCase().includes('estudo'));
}

/**
 * Finds folders matching "Security Brain" (case-insensitive) in the user's Google Drive.
 */
export async function findSecurityBrainFolders(accessToken: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(
    `mimeType = '${FOLDER_MIME}' and trashed = false`
  );
  const fields = encodeURIComponent('files(id, name, mimeType, modifiedTime, webViewLink, parents)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=300&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;

  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveFile[] };
  const allFolders = data.files ?? [];

  return allFolders.filter((f) => isSecurityBrainFolderName(f.name));
}

/**
 * Discovers readable question reference files for an exam (e.g., SC-200) inside
 * the "Security Brain" folder tree, plus a targeted Drive-wide fallback search.
 */
export async function findSecurityBrainQuestionFiles(
  accessToken: string,
  examCode = 'SC-200'
): Promise<{
  securityBrainFolders: DriveFile[];
  candidates: DriveQuestionFileCandidate[];
}> {
  const securityBrainFolders = await findSecurityBrainFolders(accessToken);
  const candidateMap = new Map<string, DriveQuestionFileCandidate>();

  const registerCandidate = (file: DriveFile, folderPath: string) => {
    const isShortcut = file.mimeType === SHORTCUT_MIME && file.shortcutDetails;
    const effectiveId = isShortcut ? file.shortcutDetails!.targetId : file.id;
    const effectiveMime = isShortcut ? file.shortcutDetails!.targetMimeType : file.mimeType;
    const normalizedFile: DriveFile = {
      ...file,
      id: effectiveId,
      mimeType: effectiveMime,
    };
    if (!isReadableQuestionFile(normalizedFile)) return;
    const { score, fromSecurityBrain } = scoreDriveQuestionFileCandidate(
      normalizedFile,
      examCode,
      folderPath
    );
    if (score < 0) return;

    const prev = candidateMap.get(effectiveId);
    if (!prev || score > prev.matchScore) {
      candidateMap.set(effectiveId, {
        ...normalizedFile,
        folderPath,
        matchScore: score,
        fromSecurityBrain,
      });
    }
  };

  for (const folder of securityBrainFolders.slice(0, 3)) {
    try {
      const tree = await collectDriveTreeRecursively(
        accessToken,
        folder.id,
        folder.name,
        4,
        400,
        120
      );
      for (const file of tree.files) {
        registerCandidate(file, file.folderPath);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }

  // Targeted fallback search if Security Brain folder wasn't found or didn't return clear matches
  const hasHighConfidenceMatch = Array.from(candidateMap.values()).some((c) => c.matchScore >= 70);
  if (!hasHighConfidenceMatch) {
    const compactCode = examCode.replace(/[^A-Za-z0-9]/g, '');
    const q = encodeURIComponent(
      `(name contains '${examCode}' or name contains '${compactCode}' or name contains '${examCode.toLowerCase()}' or name contains '${compactCode.toLowerCase()}') and mimeType != '${FOLDER_MIME}' and trashed = false`
    );
    const fields = encodeURIComponent(
      'files(id, name, mimeType, modifiedTime, size, webViewLink, parents, shortcutDetails(targetId, targetMimeType))'
    );
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=40&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;
    const res = await driveFetch(url, accessToken);
    const data = (await res.json()) as { files?: DriveFile[] };
    for (const file of data.files ?? []) {
      registerCandidate(file, securityBrainFolders[0]?.name || 'Google Drive');
    }
  }

  const candidates = Array.from(candidateMap.values()).sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '');
  });

  return { securityBrainFolders, candidates };
}

export async function listAllFolders(accessToken: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(`mimeType = '${FOLDER_MIME}' and trashed = false`);
  const fields = encodeURIComponent('files(id, name, mimeType, modifiedTime, webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&orderBy=name&includeItemsFromAllDrives=true&supportsAllDrives=true`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files ?? [];
}

export async function listFolderContents(
  accessToken: string,
  folderId: string
): Promise<DriveFile[]> {
  const safeFolderId = assertValidDriveId(folderId, 'ID da pasta do Google Drive');
  const q = encodeURIComponent(`'${safeFolderId}' in parents and trashed = false`);
  const fields = encodeURIComponent(
    'nextPageToken, files(id, name, mimeType, modifiedTime, size, webViewLink, parents, shortcutDetails(targetId, targetMimeType))'
  );

  const allItems: DriveFile[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&orderBy=folder,name&includeItemsFromAllDrives=true&supportsAllDrives=true${tokenParam}`;
    const res = await driveFetch(url, accessToken);
    const data = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
    if (Array.isArray(data.files)) {
      allItems.push(...data.files);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return allItems;
}

export interface DriveFileWithPath extends DriveFile {
  folderPath: string;
}

export interface DriveFolderNode {
  id: string;
  name: string;
  folderPath: string;
  depth: number;
}

export interface DriveTreeResult {
  folders: DriveFolderNode[];
  files: DriveFileWithPath[];
}

export async function collectDriveTreeRecursively(
  accessToken: string,
  rootFolderId: string,
  rootFolderName: string,
  maxDepth = 5,
  maxTotalFiles = 1200,
  maxFilesPerTopFolder = 80
): Promise<DriveTreeResult> {
  const folders: DriveFolderNode[] = [];
  const files: DriveFileWithPath[] = [];
  const visitedFolderIds = new Set<string>([rootFolderId]);
  const topFolderFileCounts = new Map<string, number>();

  interface QueueItem extends DriveFolderNode {
    topGroup: string;
  }

  const queue: QueueItem[] = [
    {
      id: rootFolderId,
      name: rootFolderName,
      folderPath: rootFolderName,
      depth: 0,
      topGroup: rootFolderName,
    },
  ];

  while (queue.length > 0 && folders.length < 350) {
    const current = queue.shift()!;
    if (current.depth > maxDepth) continue;

    let children: DriveFile[];
    try {
      children = await listFolderContents(accessToken, current.id);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        throw err;
      }
      // Skip an individual restricted/inaccessible subfolder without dropping the Drive connection
      continue;
    }

    for (const rawItem of children) {
      const isShortcut = rawItem.mimeType === SHORTCUT_MIME && rawItem.shortcutDetails;
      const effectiveId = isShortcut ? rawItem.shortcutDetails!.targetId : rawItem.id;
      const effectiveMime = isShortcut ? rawItem.shortcutDetails!.targetMimeType : rawItem.mimeType;

      if (effectiveMime === FOLDER_MIME) {
        if (visitedFolderIds.has(effectiveId)) continue;
        visitedFolderIds.add(effectiveId);

        const nextDepth = current.depth + 1;
        const nextTopGroup = current.depth === 0 ? rawItem.name : current.topGroup;
        const node: QueueItem = {
          id: effectiveId,
          name: rawItem.name,
          folderPath: `${current.folderPath}/${rawItem.name}`,
          depth: nextDepth,
          topGroup: nextTopGroup,
        };
        folders.push({
          id: node.id,
          name: node.name,
          folderPath: node.folderPath,
          depth: node.depth,
        });
        if (nextDepth <= maxDepth) {
          queue.push(node);
        }
      } else {
        const groupCount = topFolderFileCounts.get(current.topGroup) ?? 0;
        if (files.length < maxTotalFiles && groupCount < maxFilesPerTopFolder) {
          topFolderFileCounts.set(current.topGroup, groupCount + 1);
          files.push({
            ...rawItem,
            id: effectiveId,
            mimeType: effectiveMime,
            folderPath: current.folderPath,
          });
        }
      }
    }
  }

  return { folders, files };
}

export async function fetchDriveTextContent(
  accessToken: string,
  file: DriveFile
): Promise<string> {
  const safeId = encodeURIComponent(assertValidDriveId(file.id, 'ID do arquivo do Google Drive'));
  if (file.mimeType === DOC_MIME) {
    const url = `https://www.googleapis.com/drive/v3/files/${safeId}/export?mimeType=text/plain`;
    const res = await driveFetch(url, accessToken);
    return await res.text();
  }

  if (file.mimeType === SHEET_MIME) {
    const url = `https://www.googleapis.com/drive/v3/files/${safeId}/export?mimeType=text/csv`;
    const res = await driveFetch(url, accessToken);
    return await res.text();
  }

  const url = `https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`;
  const res = await driveFetch(url, accessToken);
  return await res.text();
}

export async function fetchDrivePdfBlobUrl(
  accessToken: string,
  file: DriveFile
): Promise<string> {
  const safeId = encodeURIComponent(assertValidDriveId(file.id, 'ID do arquivo do Google Drive'));
  let url = `https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`;
  if (file.mimeType === SLIDE_MIME || file.mimeType === DOC_MIME) {
    url = `https://www.googleapis.com/drive/v3/files/${safeId}/export?mimeType=application/pdf`;
  }
  const res = await driveFetch(url, accessToken);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function formatDriveFileType(mimeType: string): string {
  if (mimeType === FOLDER_MIME) return 'Pasta';
  if (mimeType === DOC_MIME) return 'Google Docs';
  if (mimeType === SLIDE_MIME) return 'Apresentação';
  if (mimeType === SHEET_MIME) return 'Planilha';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('text/')) return 'Texto';
  if (mimeType.startsWith('image/')) return 'Imagem';
  if (mimeType.startsWith('video/')) return 'Vídeo';
  if (mimeType.startsWith('audio/')) return 'Áudio';
  return 'Arquivo';
}

export function formatFileSize(sizeStr?: string): string | null {
  if (!sizeStr) return null;
  const bytes = Number(sizeStr);
  if (Number.isNaN(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
