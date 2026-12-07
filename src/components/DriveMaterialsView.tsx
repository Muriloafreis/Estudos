import { User } from 'firebase/auth';
import {
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  FolderSearch,
  LogOut,
  NotebookPen,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Subject } from '../types/study';
import {
  clearCachedToken,
  ensureAccessTokenInteractive,
  getAccessToken,
  getCachedAuthSnapshot,
  googleSignIn,
  initAuth,
  logoutGoogle,
  subscribeTokenChange,
} from '../utils/googleAuth';
import {
  DOC_MIME,
  DriveAuthError,
  DriveFile,
  FOLDER_MIME,
  SHEET_MIME,
  SLIDE_MIME,
  fetchDrivePdfBlobUrl,
  fetchDriveTextContent,
  findEstudosFolders,
  formatDriveFileType,
  formatFileSize,
  listAllFolders,
  listFolderContents,
} from '../utils/googleDrive';
import { saveBackupFolder } from '../utils/googleDriveBackup';
import {
  type DriveMaterialsAutoSyncResult,
  getLastDriveMaterialsSyncResult,
} from '../utils/driveMaterialsAutoSync';
import { type ParsedApiQuotaInfo } from '../utils/apiErrorHandling';
import { safeWriteLocalStorage } from '../utils/storageMigration';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { ApiQuotaNotice } from './ApiQuotaNotice';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DriveMaterialsViewProps {
  subjects: Subject[];
  onImportToNote: (subjectId: string, title: string, content: string) => void;
  onCreateTaskFromFile: (subjectId: string, fileName: string) => void;
  onStartFocusOnFile: (subjectId: string, fileName: string) => void;
  onSyncDriveMaterials: (
    token: string,
    folder: { id: string; name: string },
    options?: { notifyWhenNoChanges?: boolean }
  ) => Promise<void>;
  cloudReconnectSeconds?: number | null;
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

interface CachedDriveFolderEntry {
  trail: BreadcrumbItem[];
  items: DriveFile[];
  updatedAt: number;
}

interface DriveCatalogCache {
  uid: string;
  email: string | null;
  activeFolderId: string;
  folders: Record<string, CachedDriveFolderEntry>;
  lastSyncedAt: number;
}

const DRIVE_CATALOG_KEY = 'caderno_drive_catalog_v1';

function readDriveCatalog(uid: string): DriveCatalogCache | null {
  try {
    const raw = localStorage.getItem(DRIVE_CATALOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DriveCatalogCache;
    if (!parsed || parsed.uid !== uid || !parsed.folders) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDriveFolderToCatalog(
  uid: string,
  email: string | null,
  trail: BreadcrumbItem[],
  items: DriveFile[]
) {
  const folder = trail[trail.length - 1];
  if (!folder) return;
  try {
    const existing = readDriveCatalog(uid);
    const now = Date.now();
    const next: DriveCatalogCache = {
      uid,
      email,
      activeFolderId: folder.id,
      folders: {
        ...(existing?.folders ?? {}),
        [folder.id]: {
          trail,
          items,
          updatedAt: now,
        },
      },
      lastSyncedAt: now,
    };
    safeWriteLocalStorage(DRIVE_CATALOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function clearDriveCatalog() {
  try {
    localStorage.removeItem(DRIVE_CATALOG_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function DriveMaterialsView({
  subjects,
  onImportToNote,
  onCreateTaskFromFile,
  onStartFocusOnFile,
  onSyncDriveMaterials,
  cloudReconnectSeconds,
}: DriveMaterialsViewProps) {
  const initialAuth = getCachedAuthSnapshot();
  const [needsAuth, setNeedsAuth] = useState(!initialAuth);
  const [hasLiveToken, setHasLiveToken] = useState(Boolean(initialAuth));
  const [user, setUser] = useState<User | null>(initialAuth?.user ?? null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [loadingFolders, setLoadingFolders] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [items, setItems] = useState<DriveFile[]>([]);
  const [fallbackFolders, setFallbackFolders] = useState<DriveFile[]>([]);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Selected material preview state
  const [selectedFile, setSelectedFile] = useState<DriveFile | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [targetSubjectId, setTargetSubjectId] = useState(subjects[0]?.id ?? '');

  // Automatic Drive-to-Subjects sync state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeQuotaInfo, setAnalyzeQuotaInfo] = useState<ParsedApiQuotaInfo | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [autoSyncSummary, setAutoSyncSummary] = useState<DriveMaterialsAutoSyncResult | null>(() =>
    getLastDriveMaterialsSyncResult()
  );

  const activePdfUrlRef = useRef<string | null>(null);

  const revokeActivePdf = () => {
    if (activePdfUrlRef.current) {
      URL.revokeObjectURL(activePdfUrlRef.current);
      activePdfUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeActivePdf();
    };
  }, []);

  useEffect(() => {
    if (!subjects.some((s) => s.id === targetSubjectId)) {
      setTargetSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, targetSubjectId]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSeconds]);

  // Listen to global automatic Drive materials sync lifecycle events
  useEffect(() => {
    const handleSyncing = () => {
      setAnalyzing(true);
      setAnalyzeError(null);
    };
    const handleSynced = (event: Event) => {
      const detail = (event as CustomEvent<DriveMaterialsAutoSyncResult>).detail;
      setAnalyzing(false);
      if (detail) {
        setAutoSyncSummary(detail);
        if (detail.quotaInfo) {
          setAnalyzeQuotaInfo(detail.quotaInfo);
          if (detail.quotaInfo.retryAfterSeconds > 0) {
            setCooldownSeconds(detail.quotaInfo.retryAfterSeconds);
          }
        } else {
          setAnalyzeQuotaInfo(null);
          setCooldownSeconds(0);
        }
        setAnalyzeError(null);
      }
    };
    const handleSyncError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setAnalyzing(false);
      if (detail?.message) {
        setAnalyzeError(detail.message);
      }
    };

    window.addEventListener('caderno-drive-materials-syncing', handleSyncing);
    window.addEventListener('caderno-drive-materials-synced', handleSynced);
    window.addEventListener('caderno-drive-materials-sync-error', handleSyncError);
    return () => {
      window.removeEventListener('caderno-drive-materials-syncing', handleSyncing);
      window.removeEventListener('caderno-drive-materials-synced', handleSynced);
      window.removeEventListener('caderno-drive-materials-sync-error', handleSyncError);
    };
  }, []);

  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const breadcrumbsRef = useRef<BreadcrumbItem[]>([]);
  useEffect(() => {
    breadcrumbsRef.current = breadcrumbs;
  }, [breadcrumbs]);
  const hasLiveTokenRef = useRef(false);
  useEffect(() => {
    hasLiveTokenRef.current = hasLiveToken;
  }, [hasLiveToken]);
  const isManualAuthActionRef = useRef(false);

  const loadFolder = useCallback(
    async (
      folder: BreadcrumbItem,
      trail: BreadcrumbItem[],
      explicitToken?: string,
      explicitUser?: User | null,
      options?: { autoSyncMaterials?: boolean; notifyWhenNoChanges?: boolean }
    ) => {
      const token = explicitToken ?? (await getAccessToken());
      if (!token) {
        setHasLiveToken(false);
        return false;
      }

      setLoadingFiles(true);
      setDriveError(null);
      try {
        const files = await listFolderContents(token, folder.id);
        setItems(files);
        setBreadcrumbs(trail);
        if (trail[0]) {
          saveBackupFolder({ id: trail[0].id, name: trail[0].name });
          window.dispatchEvent(
            new CustomEvent('caderno-drive-folder-selected', {
              detail: { id: trail[0].id, name: trail[0].name },
            })
          );
        }
        setHasLiveToken(true);
        setNeedsAuth(false);
        const activeUser = explicitUser ?? userRef.current;
        if (activeUser) {
          saveDriveFolderToCatalog(activeUser.uid, activeUser.email, trail, files);
          setLastSyncedAt(Date.now());
        }

        // Automatically read materials and create/update subjects whenever Drive syncs
        if (options?.autoSyncMaterials !== false && trail[0]) {
          void onSyncDriveMaterials(token, trail[0], {
            notifyWhenNoChanges: options?.notifyWhenNoChanges,
          });
        }
        return true;
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedToken();
          setHasLiveToken(false);
          setAuthError(err.message);
        } else {
          setDriveError(err instanceof Error ? err.message : 'Erro ao listar arquivos da pasta.');
        }
        return false;
      } finally {
        setLoadingFiles(false);
      }
    },
    [onSyncDriveMaterials]
  );

  const initializeEstudosFolder = useCallback(
    async (explicitToken?: string, explicitUser?: User | null) => {
      const token = explicitToken ?? (await getAccessToken());
      if (!token) {
        setHasLiveToken(false);
        return;
      }

      setLoadingFolders(true);
      setDriveError(null);
      setShowFolderPicker(false);

      try {
        const matches = await findEstudosFolders(token);
        if (matches.length > 0) {
          const rootFolder = matches[0];
          const trail = [{ id: rootFolder.id, name: rootFolder.name }];
          await loadFolder(trail[0], trail, token, explicitUser);
        } else {
          const allFolders = await listAllFolders(token);
          setFallbackFolders(allFolders);
          setShowFolderPicker(true);
          setItems([]);
          setBreadcrumbs([]);
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedToken();
          setHasLiveToken(false);
          setAuthError(err.message);
        } else {
          setDriveError(err instanceof Error ? err.message : 'Erro ao buscar a pasta estudos.');
        }
      } finally {
        setLoadingFolders(false);
      }
    },
    [loadFolder]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setHasLiveToken(true);
        setNeedsAuth(false);
        const cached = readDriveCatalog(signedInUser.uid);
        const cachedEntry = cached?.folders[cached.activeFolderId];
        if (cachedEntry && cachedEntry.trail.length > 0) {
          setBreadcrumbs(cachedEntry.trail);
          setItems(cachedEntry.items);
          setLastSyncedAt(cached.lastSyncedAt);
          const currentFolder = cachedEntry.trail[cachedEntry.trail.length - 1];
          void loadFolder(currentFolder, cachedEntry.trail, token, signedInUser);
        } else {
          void initializeEstudosFolder(token, signedInUser);
        }
      },
      (signedInUser) => {
        setUser(signedInUser);
        setHasLiveToken(false);
        if (signedInUser) {
          const cached = readDriveCatalog(signedInUser.uid);
          const cachedEntry = cached?.folders[cached.activeFolderId];
          if (cachedEntry && cachedEntry.trail.length > 0) {
            setBreadcrumbs(cachedEntry.trail);
            setItems(cachedEntry.items);
            setLastSyncedAt(cached.lastSyncedAt);
            setNeedsAuth(false);
            return;
          }
        }
        setNeedsAuth(true);
      }
    );
    const unsubscribeToken = subscribeTokenChange((token, nextUser) => {
      if (token) {
        const wasDisconnected = !hasLiveTokenRef.current;
        hasLiveTokenRef.current = true;
        setHasLiveToken(true);
        setNeedsAuth(false);
        setAuthError(null);
        if (nextUser) {
          setUser(nextUser);
        }
        if (wasDisconnected && !isManualAuthActionRef.current) {
          const activeTrail = breadcrumbsRef.current;
          const activeUser = nextUser ?? userRef.current;
          if (activeTrail.length > 0) {
            const current = activeTrail[activeTrail.length - 1];
            void loadFolder(current, activeTrail, token, activeUser);
          } else {
            void initializeEstudosFolder(token, activeUser);
          }
        }
      } else {
        hasLiveTokenRef.current = false;
        setHasLiveToken(false);
        if (!nextUser) {
          setUser(null);
        }
      }
    });

    return () => {
      unsubscribe();
      unsubscribeToken();
    };
  }, [initializeEstudosFolder, loadFolder]);

  const obtainLiveToken = useCallback(async (): Promise<string | null> => {
    const existing = await getAccessToken();
    if (existing) {
      setHasLiveToken(true);
      return existing;
    }

    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await ensureAccessTokenInteractive();
      if (res) {
        setUser(res.user);
        setHasLiveToken(true);
        setNeedsAuth(false);
        return res.accessToken;
      }
      return null;
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível renovar a sessão do Google Drive. Tente novamente.'
      );
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const handleLogin = async (forceAccountSwitch = false) => {
    isManualAuthActionRef.current = true;
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn({ forceAccountSwitch });
      if (res) {
        setUser(res.user);
        setHasLiveToken(true);
        setNeedsAuth(false);
        const cached = readDriveCatalog(res.user.uid);
        const cachedEntry = cached?.folders[cached.activeFolderId];
        if (!forceAccountSwitch && cachedEntry && cachedEntry.trail.length > 0) {
          const current = cachedEntry.trail[cachedEntry.trail.length - 1];
          await loadFolder(current, cachedEntry.trail, res.accessToken, res.user);
        } else {
          await initializeEstudosFolder(res.accessToken, res.user);
        }
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao Google Drive. Tente novamente.'
      );
    } finally {
      isManualAuthActionRef.current = false;
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    revokeActivePdf();
    clearDriveCatalog();
    setSelectedFile(null);
    setPreviewText(null);
    setPreviewPdfUrl(null);
    setItems([]);
    setBreadcrumbs([]);
    setLastSyncedAt(null);
    await logoutGoogle();
    setUser(null);
    setHasLiveToken(false);
    setNeedsAuth(true);
  };

  const handleOpenFolderPicker = async () => {
    const token = await obtainLiveToken();
    if (!token) return;
    setLoadingFolders(true);
    try {
      const folders = await listAllFolders(token);
      setFallbackFolders(folders);
      setShowFolderPicker((prev) => !prev);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedToken();
        setHasLiveToken(false);
      } else {
        setDriveError('Erro ao carregar pastas do Google Drive.');
      }
    } finally {
      setLoadingFolders(false);
    }
  };

  const handleSelectFile = async (file: DriveFile) => {
    if (file.mimeType === FOLDER_MIME) {
      const nextTrail = [...breadcrumbs, { id: file.id, name: file.name }];
      const liveToken = await getAccessToken();
      if (!liveToken && user) {
        const cached = readDriveCatalog(user.uid);
        const cachedFolder = cached?.folders[file.id];
        if (cachedFolder) {
          setBreadcrumbs(nextTrail);
          setItems(cachedFolder.items);
          return;
        }
      }
      const token = liveToken ?? (await obtainLiveToken());
      if (!token) return;
      await loadFolder({ id: file.id, name: file.name }, nextTrail, token, undefined, {
        autoSyncMaterials: false,
      });
      return;
    }

    const token = await obtainLiveToken();
    if (!token) return;

    revokeActivePdf();
    setSelectedFile(file);
    setPreviewText(null);
    setPreviewPdfUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);

    try {
      const isTextLike =
        file.mimeType === DOC_MIME ||
        file.mimeType === SHEET_MIME ||
        file.mimeType.startsWith('text/') ||
        file.mimeType === 'application/json';

      const isPdfLike =
        file.mimeType === 'application/pdf' || file.mimeType === SLIDE_MIME;

      if (isTextLike) {
        const text = await fetchDriveTextContent(token, file);
        setPreviewText(text);
      } else if (isPdfLike) {
        const url = await fetchDrivePdfBlobUrl(token, file);
        activePdfUrlRef.current = url;
        setPreviewPdfUrl(url);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedToken();
        setHasLiveToken(false);
      } else {
        setPreviewError(
          err instanceof Error
            ? err.message
            : 'Não foi possível visualizar este arquivo aqui. Use o link para abrir no Google Drive.'
        );
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleBreadcrumbClick = async (index: number) => {
    const targetTrail = breadcrumbs.slice(0, index + 1);
    const targetFolder = targetTrail[targetTrail.length - 1];
    if (!targetFolder) return;

    const liveToken = await getAccessToken();
    if (!liveToken && user) {
      const cached = readDriveCatalog(user.uid);
      const cachedFolder = cached?.folders[targetFolder.id];
      if (cachedFolder) {
        setBreadcrumbs(targetTrail);
        setItems(cachedFolder.items);
        return;
      }
    }

    const token = liveToken ?? (await obtainLiveToken());
    if (!token) return;
    await loadFolder(targetFolder, targetTrail, token, undefined, {
      autoSyncMaterials: false,
    });
  };

  const handleRefreshAndSync = async () => {
    const token = await obtainLiveToken();
    if (!token) return;
    const current = breadcrumbs[breadcrumbs.length - 1];
    if (current) {
      await loadFolder(current, breadcrumbs, token, undefined, {
        autoSyncMaterials: true,
        notifyWhenNoChanges: true,
      });
    } else {
      await initializeEstudosFolder(token);
    }
  };

  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  // Unauthenticated / First-time State
  if (needsAuth) {
    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 space-y-6">
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
            {user
              ? `Continuar com sua conta Google (${user.email})`
              : 'Conecte seu Google Drive para acessar a pasta estudos'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {user ? (
              <>
                Sua conta Google já está salva neste navegador. Clique abaixo para autorizar a
                leitura da pasta{' '}
                <strong className="font-semibold text-slate-900 dark:text-slate-100">estudos</strong>{' '}
                e manter seus arquivos sincronizados.
              </>
            ) : (
              <>
                Após conectar sua conta Google, o Caderno localizará automaticamente a pasta{' '}
                <strong className="font-semibold text-slate-900 dark:text-slate-100">estudos</strong>{' '}
                para você ler PDFs, textos e documentos, além de importar conteúdos diretamente para suas anotações.
              </>
            )}
          </p>
        </div>

        <div className="pt-2 flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <GoogleSignInButton onClick={() => handleLogin(false)} loading={isLoggingIn} />
            {user && (
              <button
                type="button"
                onClick={() => handleLogin(true)}
                disabled={isLoggingIn}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                Usar outra conta Google
              </button>
            )}
          </div>
          {user && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              A sua conta fica salva no navegador via cookies de sessão do Google; o token temporário de leitura do Drive é renovado em memória ao clicar.
            </p>
          )}
          {authError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{authError}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Connection Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {hasLiveToken
                ? 'Conectado ao Google Drive · Sessão salva'
                : 'Conta Google salva · Lista de pastas em cache'}
              {lastSyncedAt && (
                <>
                  {' · Atualizado em '}
                  <span className="font-mono tabular-nums">
                    {new Date(lastSyncedAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </>
              )}
            </div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {user?.displayName ? `${user.displayName} (${user.email})` : user?.email}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenFolderPicker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>Trocar pasta</span>
            </button>
            <button
              type="button"
              onClick={handleRefreshAndSync}
              disabled={analyzing || loadingFiles || loadingFolders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingFiles || loadingFolders || analyzing ? 'animate-spin' : ''}`}
              />
              <span>{analyzing ? 'Sincronizando...' : 'Atualizar'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleLogin(true)}
              disabled={isLoggingIn}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Trocar conta
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Desconectar</span>
            </button>
          </div>
        </div>

        {!hasLiveToken && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sua conta Google e seus arquivos foram preservados. Para abrir PDFs novos ou atualizar o Drive após recarregar a página, confirme a sessão temporária com 1 clique:
              </p>
              {cloudReconnectSeconds != null && cloudReconnectSeconds > 0 && (
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                  Google Drive desconectado — tentando sincronizar automaticamente em {cloudReconnectSeconds}s...
                </p>
              )}
            </div>
            <div className="shrink-0">
              <GoogleSignInButton onClick={() => handleLogin(false)} loading={isLoggingIn} />
            </div>
          </div>
        )}

        {authError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{authError}</p>
        )}
      </section>

      {(analyzeError || (analyzeQuotaInfo && analyzeQuotaInfo.isRateLimited)) && (
        <ApiQuotaNotice
          message={analyzeQuotaInfo?.message ?? analyzeError ?? ''}
          isRateLimited={analyzeQuotaInfo?.isRateLimited}
          retryAfterSeconds={cooldownSeconds}
          usedFallback={analyzeQuotaInfo?.usedFallback}
          fallbackLabel={analyzeQuotaInfo?.fallbackLabel}
          onRetry={handleRefreshAndSync}
          retryLabel="Tentar sincronizar novamente"
          retryDisabled={analyzing}
        />
      )}

      {analyzing && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
            <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
            <span>
              Sincronizando materiais da pasta "{breadcrumbs[0]?.name || 'estudos'}" e atualizando matérias automaticamente...
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Os novos documentos, PDFs e subpastas são lidos e mesclados automaticamente sem apagar seu progresso existente.
          </p>
        </section>
      )}

      {!analyzing && autoSyncSummary && autoSyncSummary.plans.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Sincronização automática ·{' '}
              {autoSyncSummary.stats.totalFoldersScanned !== undefined
                ? `${autoSyncSummary.stats.totalFoldersScanned} pastas · `
                : ''}
              {autoSyncSummary.stats.totalFilesScanned} arquivos
              {autoSyncSummary.usedFallback
                ? ' · fallback por estrutura de pastas'
                : ` · ${autoSyncSummary.stats.textFilesRead} textos · ${autoSyncSummary.stats.pdfFilesRead} PDFs`}
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
              {autoSyncSummary.summary}
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
            {autoSyncSummary.plans.length}{' '}
            {autoSyncSummary.plans.length === 1 ? 'matéria' : 'matérias'}
          </span>
        </section>
      )}

      {driveError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-4 text-sm text-red-700 dark:text-red-300">
          {driveError}
        </div>
      )}

      {/* Optional Folder Picker when "estudos" is not found or user wants another folder */}
      {showFolderPicker && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {breadcrumbs.length === 0
                  ? 'A pasta "estudos" não foi encontrada automaticamente. Selecione uma pasta:'
                  : 'Selecionar outra pasta do Google Drive'}
              </h3>
            </div>
            {breadcrumbs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFolderPicker(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                Fechar
              </button>
            )}
          </div>

          {fallbackFolders.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma pasta encontrada no seu Google Drive.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
              {fallbackFolders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={async () => {
                    setShowFolderPicker(false);
                    const token = await obtainLiveToken();
                    if (token) {
                      await loadFolder(
                        { id: folder.id, name: folder.name },
                        [{ id: folder.id, name: folder.name }],
                        token
                      );
                    }
                  }}
                  className="flex items-center gap-2.5 px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <Folder className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Main Split: File Explorer + In-App Material Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Folder Contents List */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {/* Breadcrumbs */}
          {breadcrumbs.length > 0 && (
            <nav aria-label="Caminho da pasta" className="flex flex-wrap items-center gap-1 text-xs font-medium">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.id} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick(idx)}
                    className={`hover:underline ${
                      idx === breadcrumbs.length - 1
                        ? 'text-slate-900 dark:text-slate-100 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </nav>
          )}

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar arquivos nesta pasta..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {loadingFolders || loadingFiles ? (
            <div className="space-y-3 py-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              {items.length === 0
                ? 'Esta pasta está vazia.'
                : 'Nenhum arquivo corresponde à busca.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {filteredItems.map((file) => {
                const isFolder = file.mimeType === FOLDER_MIME;
                const isSelected = selectedFile?.id === file.id;
                const sizeText = formatFileSize(file.size);
                const dateText = file.modifiedTime
                  ? new Date(file.modifiedTime).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                    })
                  : null;

                return (
                  <li key={file.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectFile(file)}
                      className={`w-full text-left py-3 px-2.5 rounded-lg flex items-start gap-3 transition-colors ${
                        isSelected
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isFolder ? (
                        <Folder className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                      ) : (
                        <FileText className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {file.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatDriveFileType(file.mimeType)}</span>
                          {sizeText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{sizeText}</span>
                            </>
                          )}
                          {dateText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{dateText}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Material Preview & Study Integration Panel */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          {!selectedFile ? (
            <div className="py-16 text-center space-y-2">
              <FileText className="h-8 w-8 text-slate-400 mx-auto" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Selecione um material para estudar
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Você pode visualizar PDFs, Google Docs, apresentações e textos diretamente aqui, ou importá-los para suas anotações e tarefas.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDriveFileType(selectedFile.mimeType)}
                    {formatFileSize(selectedFile.size) ? ` · ${formatFileSize(selectedFile.size)}` : ''}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {selectedFile.name}
                  </h3>
                </div>

                {(() => {
                  const safeViewLink = toSafeExternalUrl(selectedFile.webViewLink);
                  if (!safeViewLink) return null;
                  return (
                    <a
                      href={safeViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir no Drive</span>
                    </a>
                  );
                })()}
              </div>

              {/* Quick Study Actions for this Material */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetSubjectId}
                  onChange={(e) => setTargetSubjectId(e.target.value)}
                  aria-label="Matéria de destino"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                {previewText !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      onImportToNote(
                        targetSubjectId || subjects[0]?.id || '',
                        selectedFile.name.replace(/\.[^/.]+$/, ''),
                        previewText
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    <span>Importar para Anotações</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onCreateTaskFromFile(targetSubjectId || subjects[0]?.id || '', selectedFile.name)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Criar tarefa de leitura</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onStartFocusOnFile(targetSubjectId || subjects[0]?.id || '', selectedFile.name)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Estudar com Pomodoro</span>
                </button>
              </div>

              {/* Preview Body */}
              {previewLoading ? (
                <div className="h-80 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ) : previewError ? (
                <div className="p-6 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400">
                  {previewError}
                </div>
              ) : previewPdfUrl ? (
                <iframe
                  src={previewPdfUrl}
                  title={selectedFile.name}
                  className="w-full h-[540px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                />
              ) : previewText !== null ? (
                <div className="max-h-[540px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {previewText || '(Documento vazio)'}
                </div>
              ) : (
                <div className="p-8 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    A pré-visualização direta não está disponível para este tipo de arquivo ({selectedFile.mimeType}).
                  </p>
                  {(() => {
                    const safeViewLink = toSafeExternalUrl(selectedFile.webViewLink);
                    if (!safeViewLink) return null;
                    return (
                      <a
                        href={safeViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Abrir material no Google Drive</span>
                      </a>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
