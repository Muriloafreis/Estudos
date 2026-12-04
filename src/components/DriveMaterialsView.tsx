import { User } from 'firebase/auth';
import {
  Check,
  ChevronRight,
  ExternalLink,
  FileSearch,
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
import { GeneratedSubjectPlan } from '../hooks/useStudyStore';
import { Subject } from '../types/study';
import {
  clearCachedToken,
  ensureAccessTokenInteractive,
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from '../utils/googleAuth';
import {
  DOC_MIME,
  DriveAuthError,
  DriveFile,
  FOLDER_MIME,
  SHEET_MIME,
  SLIDE_MIME,
  collectDriveTreeRecursively,
  fetchDrivePdfBlobUrl,
  fetchDriveTextContent,
  findEstudosFolders,
  formatDriveFileType,
  formatFileSize,
  listAllFolders,
  listFolderContents,
} from '../utils/googleDrive';
import { saveBackupFolder } from '../utils/googleDriveBackup';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { safeWriteLocalStorage } from '../utils/storageMigration';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DriveMaterialsViewProps {
  subjects: Subject[];
  onImportToNote: (subjectId: string, title: string, content: string) => void;
  onCreateTaskFromFile: (subjectId: string, fileName: string) => void;
  onStartFocusOnFile: (subjectId: string, fileName: string) => void;
  onApplyGeneratedSubjects: (plans: GeneratedSubjectPlan[], mode: 'replace' | 'merge') => void;
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

interface AnalysisResult {
  summary: string;
  subjects: GeneratedSubjectPlan[];
  stats: {
    totalFilesScanned: number;
    totalFoldersScanned?: number;
    textFilesRead: number;
    pdfFilesRead: number;
  };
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
  onApplyGeneratedSubjects,
}: DriveMaterialsViewProps) {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [hasLiveToken, setHasLiveToken] = useState(false);
  const [user, setUser] = useState<User | null>(null);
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

  // Drive-to-Subjects analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [selectedPlanIndices, setSelectedPlanIndices] = useState<Set<number>>(new Set());
  const [autoAppliedNames, setAutoAppliedNames] = useState<string[] | null>(null);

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

  const autoTriggeredRef = useRef(false);

  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const loadFolder = useCallback(
    async (
      folder: BreadcrumbItem,
      trail: BreadcrumbItem[],
      explicitToken?: string,
      explicitUser?: User | null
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
    []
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
    return () => unsubscribe();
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
      await loadFolder({ id: file.id, name: file.name }, nextTrail, token);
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
    await loadFolder(targetFolder, targetTrail, token);
  };

  const runAnalysisForFolder = useCallback(
    async (rootFolder: BreadcrumbItem, autoApplyIfEmpty: boolean) => {
      const token = await obtainLiveToken();
      if (!token) return;

      setAnalyzing(true);
      setAnalyzeError(null);
      setAnalysisResult(null);

      try {
        const tree = await collectDriveTreeRecursively(
          token,
          rootFolder.id,
          rootFolder.name
        );

        if (tree.files.length === 0 && tree.folders.length === 0) {
          setAnalyzeError(`Nenhum arquivo ou pasta foi encontrado dentro de "${rootFolder.name}".`);
          return;
        }

        const res = await fetch('/api/analyze-drive-materials', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            folderName: rootFolder.name,
            folders: tree.folders.map((f) => ({
              name: f.name,
              folderPath: f.folderPath,
              depth: f.depth,
            })),
            files: tree.files.map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mimeType,
              folderPath: f.folderPath,
              size: f.size,
            })),
          }),
        });

        const data = await safeReadJsonResponse<any>(
          res,
          'Não foi possível ler a análise dos materiais do Drive.'
        );
        if (!res.ok) {
          if (res.status === 401) {
            clearCachedToken();
            setHasLiveToken(false);
          }
          throw new Error(data?.error || 'Falha ao ler e organizar os materiais.');
        }

        const generated = data as AnalysisResult;
        if (autoApplyIfEmpty && generated.subjects.length > 0) {
          onApplyGeneratedSubjects(generated.subjects, 'replace');
          setAutoAppliedNames(generated.subjects.map((s) => s.name));
        } else {
          setAnalysisResult(generated);
          setSelectedPlanIndices(new Set(generated.subjects.map((_, i) => i)));
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedToken();
          setHasLiveToken(false);
          setAuthError(err.message);
        } else {
          setAnalyzeError(
            err instanceof Error
              ? err.message
              : 'Erro ao analisar os materiais da pasta no Google Drive.'
          );
        }
      } finally {
        setAnalyzing(false);
      }
    },
    [obtainLiveToken, onApplyGeneratedSubjects]
  );

  const handleAnalyzeMaterials = async () => {
    const rootFolder = breadcrumbs[0];
    if (!rootFolder) return;
    await runAnalysisForFolder(rootFolder, false);
  };

  const handleCreateSubjectsFromFoldersOnly = async () => {
    const rootFolder = breadcrumbs[0];
    if (!rootFolder) return;
    const token = await obtainLiveToken();
    if (!token) return;

    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const tree = await collectDriveTreeRecursively(
        token,
        rootFolder.id,
        rootFolder.name
      );

      const palette = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0284C7'];
      const groups = new Map<string, string[]>();

      // Ensure every top-level subfolder becomes a subject even if it only contains nested folders
      for (const folder of tree.folders) {
        if (folder.depth === 1) {
          groups.set(folder.name, []);
        }
      }

      for (const file of tree.files) {
        const prefix = `${rootFolder.name}/`;
        const relative =
          file.folderPath === rootFolder.name
            ? ''
            : file.folderPath.startsWith(prefix)
            ? file.folderPath.slice(prefix.length)
            : file.folderPath;
        const topFolder = relative.split('/').filter(Boolean)[0];
        const subjectName = topFolder || file.name.replace(/\.[^/.]+$/, '');
        const existing = groups.get(subjectName) ?? [];
        existing.push(file.name);
        groups.set(subjectName, existing);
      }

      const plans: GeneratedSubjectPlan[] = Array.from(groups.entries()).map(
        ([name, fileNames], idx) => ({
          name,
          color: palette[idx % palette.length],
          sourceFiles: fileNames,
          note: {
            title: `Guia de estudo: ${name}`,
            cues: fileNames.map((f) => `- ${f}`).join('\n'),
            content: `Arquivos encontrados na pasta do Google Drive:\n${fileNames.map((f) => `• ${f}`).join('\n')}`,
            summary: `Matéria organizada a partir de ${fileNames.length} arquivo(s) em ${rootFolder.name}.`,
          },
          flashcards: [],
          tasks: fileNames.slice(0, 3).map((f) => ({
            title: `Estudar material: ${f}`,
            estimatedMinutes: 30,
            priority: 'medium',
          })),
        })
      );

      if (plans.length > 0) {
        onApplyGeneratedSubjects(plans, subjects.length === 0 ? 'replace' : 'merge');
        setAnalyzeError(null);
      }
    } catch {
      setAnalyzeError('Não foi possível listar as subpastas do Drive.');
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (
      hasLiveToken &&
      !needsAuth &&
      subjects.length === 0 &&
      breadcrumbs.length > 0 &&
      !autoTriggeredRef.current &&
      !analyzing
    ) {
      autoTriggeredRef.current = true;
      runAnalysisForFolder(breadcrumbs[0], true);
    }
  }, [hasLiveToken, needsAuth, subjects.length, breadcrumbs, analyzing, runAnalysisForFolder]);

  const togglePlanIndex = (idx: number) => {
    setSelectedPlanIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleApplyAnalysis = (mode: 'replace' | 'merge') => {
    if (!analysisResult) return;
    const chosen = analysisResult.subjects.filter((_, idx) => selectedPlanIndices.has(idx));
    if (chosen.length === 0) return;
    onApplyGeneratedSubjects(chosen, mode);
    setAnalysisResult(null);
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
            {breadcrumbs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleAnalyzeMaterials}
                  disabled={analyzing || loadingFolders}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span>{analyzing ? 'Lendo materiais...' : 'Ler materiais e criar matérias'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateSubjectsFromFoldersOnly}
                  disabled={analyzing || loadingFolders}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Folder className="h-3.5 w-3.5" />
                  <span>Separar por pastas</span>
                </button>
              </>
            )}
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
              onClick={async () => {
                const token = await obtainLiveToken();
                if (!token) return;
                const current = breadcrumbs[breadcrumbs.length - 1];
                if (current) await loadFolder(current, breadcrumbs, token);
                else await initializeEstudosFolder(token);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles || loadingFolders ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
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
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sua conta Google e seus arquivos foram preservados. Para abrir PDFs novos ou atualizar o Drive após recarregar a página, confirme a sessão temporária com 1 clique:
            </p>
            <div className="shrink-0">
              <GoogleSignInButton onClick={() => handleLogin(false)} loading={isLoggingIn} />
            </div>
          </div>
        )}

        {authError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{authError}</p>
        )}
      </section>

      {analyzeError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-red-700 dark:text-red-300">{analyzeError}</p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAnalyzeMaterials}
              disabled={analyzing}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={handleCreateSubjectsFromFoldersOnly}
              disabled={analyzing}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Criar matérias pelas pastas
            </button>
          </div>
        </div>
      )}

      {analyzing && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
            <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
            <span>Lendo os arquivos da pasta "{breadcrumbs[0]?.name}" e organizando as matérias...</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Extraindo conteúdo de documentos, PDFs e subpastas para gerar matérias, resumos Cornell, flashcards e tarefas.
          </p>
        </section>
      )}

      {autoAppliedNames && autoAppliedNames.length > 0 && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-emerald-800 dark:text-emerald-200">
            <strong>Matérias criadas a partir do Google Drive:</strong>{' '}
            {autoAppliedNames.join(', ')}.
          </div>
          <button
            type="button"
            onClick={() => setAutoAppliedNames(null)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline self-start sm:self-center shrink-0"
          >
            Fechar aviso
          </button>
        </div>
      )}

      {analysisResult && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {analysisResult.stats.totalFoldersScanned !== undefined
                  ? `${analysisResult.stats.totalFoldersScanned} pastas · `
                  : ''}
                {analysisResult.stats.totalFilesScanned} arquivos analisados · {analysisResult.stats.textFilesRead} textos lidos · {analysisResult.stats.pdfFilesRead} PDFs lidos
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Matérias identificadas no seu Drive ({analysisResult.subjects.length})
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {analysisResult.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={selectedPlanIndices.size === 0}
                onClick={() => handleApplyAnalysis('replace')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
              >
                Substituir matérias atuais
              </button>
              <button
                type="button"
                disabled={selectedPlanIndices.size === 0}
                onClick={() => handleApplyAnalysis('merge')}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
              >
                Adicionar às existentes
              </button>
              <button
                type="button"
                onClick={() => setAnalysisResult(null)}
                className="px-3 py-2 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                Descartar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analysisResult.subjects.map((plan, idx) => {
              const checked = selectedPlanIndices.has(idx);
              return (
                <button
                  key={`${plan.name}-${idx}`}
                  type="button"
                  onClick={() => togglePlanIndex(idx)}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    checked
                      ? 'border-blue-600 dark:border-blue-500 bg-slate-50/80 dark:bg-slate-800/40'
                      : 'border-slate-200 dark:border-slate-800 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3 w-3 rounded-sm shrink-0"
                        style={{ backgroundColor: plan.color }}
                        aria-hidden="true"
                      />
                      <h4 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {plan.name}
                      </h4>
                    </div>
                    <span
                      className={`h-5 w-5 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </div>

                  <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {plan.note?.title ? '1 anotação Cornell' : 'Sem anotação'} ·{' '}
                    <span className="tabular-nums">{plan.flashcards?.length ?? 0} flashcards</span> ·{' '}
                    <span className="tabular-nums">{plan.tasks?.length ?? 0} tarefas</span>
                  </div>

                  {plan.sourceFiles?.length > 0 && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 truncate">
                      Fontes: {plan.sourceFiles.join(', ')}
                    </p>
                  )}

                  {plan.note?.summary && (
                    <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {plan.note.summary}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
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
