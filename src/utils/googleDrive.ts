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

async function driveFetch(url: string, accessToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro ao acessar Google Drive (${res.status}): ${errText || res.statusText}`);
  }

  return res;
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
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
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

    const children = await listFolderContents(accessToken, current.id);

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
  if (file.mimeType === DOC_MIME) {
    const url = `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=text/plain`;
    const res = await driveFetch(url, accessToken);
    return await res.text();
  }

  if (file.mimeType === SHEET_MIME) {
    const url = `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=text/csv`;
    const res = await driveFetch(url, accessToken);
    return await res.text();
  }

  const url = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  const res = await driveFetch(url, accessToken);
  return await res.text();
}

export async function fetchDrivePdfBlobUrl(
  accessToken: string,
  file: DriveFile
): Promise<string> {
  let url = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  if (file.mimeType === SLIDE_MIME || file.mimeType === DOC_MIME) {
    url = `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=application/pdf`;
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
