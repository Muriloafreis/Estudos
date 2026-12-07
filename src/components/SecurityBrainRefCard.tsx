import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FolderSearch,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import type { DriveQuestionReference } from '../utils/driveQuestionRef';
import { removeDriveQuestionRef, upsertDriveQuestionRef } from '../utils/driveQuestionRefStorage';
import {
  clearCachedToken,
  ensureAccessTokenInteractive,
  getAccessToken,
} from '../utils/googleAuth';
import {
  DriveAuthError,
  type DriveQuestionFileCandidate,
  findSecurityBrainQuestionFiles,
  formatDriveFileType,
  formatFileSize,
} from '../utils/googleDrive';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { toSafeExternalUrl } from '../utils/urlSafety';

interface SecurityBrainRefCardProps {
  examCode?: string;
  variant?: 'tutor' | 'simulado';
  activeRef: DriveQuestionReference | null;
  onToast?: (msg: string) => void;
}

export function SecurityBrainRefCard({
  examCode = 'SC-200',
  variant = 'tutor',
  activeRef,
  onToast,
}: SecurityBrainRefCardProps) {
  const [isSearching, setIsSearching] = useState(false);
  const [extractingFileId, setExtractingFileId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<DriveQuestionFileCandidate[] | null>(null);
  const [foldersFoundCount, setFoldersFoundCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const obtainDriveToken = async (): Promise<string | null> => {
    const existing = await getAccessToken();
    if (existing) return existing;
    const authResult = await ensureAccessTokenInteractive();
    return authResult?.accessToken ?? null;
  };

  const indexCandidate = async (
    candidate: {
      id: string;
      name: string;
      mimeType: string;
      folderPath: string;
      size?: string;
      webViewLink?: string;
      modifiedTime?: string;
    },
    accessToken: string
  ) => {
    setExtractingFileId(candidate.id);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/tutor/extract-drive-reference', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Google-Access-Token': accessToken,
        },
        body: JSON.stringify({
          examCode,
          file: {
            id: candidate.id,
            name: candidate.name,
            mimeType: candidate.mimeType,
            folderPath: candidate.folderPath,
            size: candidate.size,
            webViewLink: candidate.webViewLink,
            modifiedTime: candidate.modifiedTime,
          },
        }),
      });

      const data = await safeReadJsonResponse<DriveQuestionReference & { error?: string }>(
        res,
        'Não foi possível ler as perguntas extraídas do arquivo do Drive.'
      );

      if (res.status === 401) {
        if (String(data?.error || '').toLowerCase().includes('drive')) {
          clearCachedToken();
        }
        throw new Error(
          data?.error || 'Sessão do Google Drive expirada. Clique novamente para reconectar.'
        );
      }

      if (!res.ok) {
        throw new Error(data?.error || 'Falha ao indexar o arquivo de perguntas do Security Brain.');
      }

      upsertDriveQuestionRef(data);
      setCandidates(null);
      setShowPreview(false);
      onToast?.(
        `Referência ${examCode} carregada: ${data.items.length} questões de "${data.fileName}".`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar o arquivo selecionado do Google Drive.'
      );
    } finally {
      setExtractingFileId(null);
    }
  };

  const handleDiscoverFiles = async (forcePicker = false) => {
    setIsSearching(true);
    setErrorMsg(null);
    try {
      const token = await obtainDriveToken();
      if (!token) {
        setErrorMsg('Conecte sua conta Google para acessar a pasta Security Brain no Drive.');
        return;
      }

      const result = await findSecurityBrainQuestionFiles(token, examCode);
      setFoldersFoundCount(result.securityBrainFolders.length);

      if (result.candidates.length === 0) {
        setCandidates([]);
        setErrorMsg(
          result.securityBrainFolders.length === 0
            ? `Pasta "Security Brain" não encontrada no Drive e nenhum arquivo "${examCode}" legível foi localizado.`
            : `Nenhum arquivo legível da ${examCode} (PDF, Google Docs, Planilha, Slides, .docx, .md ou .txt) foi encontrado dentro de Security Brain.`
        );
        return;
      }

      if (!forcePicker && result.candidates.length === 1) {
        await indexCandidate(result.candidates[0], token);
        return;
      }

      setCandidates(result.candidates);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedToken();
        setErrorMsg('Sessão do Google Drive expirada. Clique novamente para reconectar.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Não foi possível buscar arquivos na pasta Security Brain do Drive.'
        );
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectCandidate = async (candidate: DriveQuestionFileCandidate) => {
    setErrorMsg(null);
    try {
      const token = await obtainDriveToken();
      if (!token) {
        setErrorMsg('Conecte sua conta Google para ler este arquivo do Drive.');
        return;
      }
      await indexCandidate(candidate, token);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedToken();
        setErrorMsg('Sessão do Google Drive expirada. Clique novamente para reconectar.');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Erro ao conectar com o Google Drive.'
        );
      }
    }
  };

  const handleResyncActive = async () => {
    if (!activeRef) return;
    setErrorMsg(null);
    try {
      const token = await obtainDriveToken();
      if (!token) {
        setErrorMsg('Conecte sua conta Google para re-sincronizar o arquivo no Drive.');
        return;
      }
      await indexCandidate(
        {
          id: activeRef.fileId,
          name: activeRef.fileName,
          mimeType: activeRef.mimeType,
          folderPath: activeRef.folderPath,
          webViewLink: activeRef.webViewLink,
          modifiedTime: activeRef.modifiedTime,
        },
        token
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedToken();
        setErrorMsg('Sessão do Google Drive expirada. Clique novamente para reconectar.');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Não foi possível re-sincronizar o arquivo.'
        );
      }
    }
  };

  const handleUnlink = () => {
    removeDriveQuestionRef(examCode);
    setCandidates(null);
    setShowPreview(false);
    setErrorMsg(null);
    onToast?.(`Referência do arquivo ${examCode} (Security Brain) desvinculada.`);
  };

  const safeExternalLink = activeRef?.webViewLink ? toSafeExternalUrl(activeRef.webViewLink) : null;
  const isBusy = isSearching || extractingFileId !== null;

  return (
    <section
      aria-label={`Referência de perguntas ${examCode} no Security Brain`}
      className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/70 rounded-xl overflow-hidden"
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <FolderSearch className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
              <span>Referência Security Brain ({examCode})</span>
              {activeRef ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{activeRef.items.length} questões indexadas</span>
                </span>
              ) : (
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  não vinculado
                </span>
              )}
            </div>

            {activeRef ? (
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                {activeRef.folderPath} / <strong className="text-slate-800 dark:text-slate-200">{activeRef.fileName}</strong>
                {activeRef.usedFallbackParser ? ' · extração local automática' : ''}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {variant === 'simulado'
                  ? `Conecte seu arquivo da ${examCode} na pasta Security Brain do Drive para calibrar as questões do simulado.`
                  : `Conecte seu arquivo da ${examCode} na pasta Security Brain do Drive para o professor usar o estilo e os tópicos dele ao formular perguntas.`}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!activeRef ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleDiscoverFiles(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{extractingFileId ? 'Indexando...' : 'Buscando...'}</span>
                </>
              ) : (
                <>
                  <FolderSearch className="h-3.5 w-3.5" />
                  <span>Buscar {examCode} no Security Brain</span>
                </>
              )}
            </button>
          ) : (
            <>
              {safeExternalLink && (
                <a
                  href={safeExternalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Abrir</span>
                </a>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleResyncActive()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${extractingFileId === activeRef.fileId ? 'animate-spin' : ''}`}
                />
                <span>Re-sincronizar</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDiscoverFiles(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Trocar arquivo</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                aria-expanded={showPreview}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                {showPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <span>{showPreview ? 'Ocultar' : 'Detalhes'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleUnlink}
                aria-label={`Desvincular referência ${examCode}`}
                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mb-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {candidates && candidates.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Escolha o arquivo da {examCode} ({candidates.length} encontrado{candidates.length === 1 ? '' : 's'}
              {foldersFoundCount > 0 ? ' em Security Brain' : ' no Drive'}):
            </span>
            <button
              type="button"
              onClick={() => setCandidates(null)}
              className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Fechar
            </button>
          </div>
          <ul className="space-y-1.5 max-h-56 overflow-y-auto">
            {candidates.map((cand) => {
              const isExtractingThis = extractingFileId === cand.id;
              const sizeLabel = formatFileSize(cand.size);
              return (
                <li
                  key={cand.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                      <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">{cand.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {cand.folderPath} · {formatDriveFileType(cand.mimeType)}
                      {sizeLabel ? ` · ${sizeLabel}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSelectCandidate(cand)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors"
                  >
                    {isExtractingThis ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Lendo...</span>
                      </>
                    ) : (
                      <span>Usar este</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {activeRef && showPreview && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Sincronizado em{' '}
              {new Date(activeRef.syncedAt).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <span>
              As questões selecionadas entram em rotação automática sem repetir enunciados recentes.
            </span>
          </div>
          {activeRef.styleNotes && (
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              <strong>Padrão identificado:</strong> {activeRef.styleNotes}
            </p>
          )}
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Amostra do banco carregado ({Math.min(3, activeRef.items.length)} de {activeRef.items.length}):
            </div>
            <ul className="space-y-1">
              {activeRef.items.slice(0, 3).map((item) => (
                <li
                  key={item.id}
                  className="text-[11px] text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1.5"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {item.subtopic || item.domain}:
                  </span>{' '}
                  {item.stem.length > 150 ? `${item.stem.slice(0, 150)}...` : item.stem}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
