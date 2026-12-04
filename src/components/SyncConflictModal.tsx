import { AlertTriangle, Cloud, GitMerge, HardDrive, Loader2, ShieldCheck, X } from 'lucide-react';
import type { LwwMergeResult } from '../utils/backupSyncEngine';
import type { CloudBackupPayload } from '../utils/googleDriveBackup';
import { countStudyRecords } from '../utils/googleDriveBackup';

export interface SyncConflictState {
  localPayload: CloudBackupPayload;
  remotePayload: CloudBackupPayload;
  remoteFileId: string;
  remoteModifiedTime?: string;
  mergePreview: LwwMergeResult;
  detectedAt: string;
}

interface SyncConflictModalProps {
  conflict: SyncConflictState | null;
  isResolving: boolean;
  errorMessage: string | null;
  onResolveMerge: () => Promise<void>;
  onResolveUseRemote: () => Promise<void>;
  onResolveKeepLocal: () => Promise<void>;
  onDismissLater: () => void;
}

function formatDateTimePt(iso?: string): string {
  if (!iso) return 'Data não informada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Data não informada';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizePayload(payload: CloudBackupPayload) {
  return {
    subjects: payload.subjects?.length ?? 0,
    notes: payload.notes?.length ?? 0,
    cards: payload.cards?.length ?? 0,
    tasks: payload.tasks?.length ?? 0,
    sessions: payload.sessions?.length ?? 0,
    boards: payload.chalkboardEntries?.length ?? 0,
    total: countStudyRecords(payload),
  };
}

export function SyncConflictModal({
  conflict,
  isResolving,
  errorMessage,
  onResolveMerge,
  onResolveUseRemote,
  onResolveKeepLocal,
  onDismissLater,
}: SyncConflictModalProps) {
  if (!conflict) return null;

  const localStats = summarizePayload(conflict.localPayload);
  const remoteStats = summarizePayload(conflict.remotePayload);
  const { stats } = conflict.mergePreview;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
        onClick={() => {
          if (!isResolving) onDismissLater();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-conflict-modal-title"
        className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2
                id="sync-conflict-modal-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Conflito de sincronização detectado
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Os dados deste dispositivo e o arquivo no Google Drive foram alterados separadamente. O envio automático foi pausado para evitar qualquer perda de estudo.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isResolving}
            onClick={onDismissLater}
            aria-label="Decidir depois"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <HardDrive className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Este dispositivo (Local)</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Atualizado em: {formatDateTimePt(conflict.localPayload.updatedAt)}
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
              {localStats.subjects} matérias · {localStats.notes} anotações · {localStats.cards} flashcards · {localStats.tasks} tarefas · {localStats.boards} lousas · {localStats.sessions} sessões
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Google Drive (Nuvem)</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Atualizado em:{' '}
              {formatDateTimePt(conflict.remoteModifiedTime || conflict.remotePayload.updatedAt)}
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
              {remoteStats.subjects} matérias · {remoteStats.notes} anotações · {remoteStats.cards} flashcards · {remoteStats.tasks} tarefas · {remoteStats.boards} lousas · {remoteStats.sessions} sessões
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-950 dark:text-blue-100">
            <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Prévia da mesclagem inteligente por item (última edição vence)</span>
          </div>
          <p className="text-xs text-blue-900 dark:text-blue-200 tabular-nums">
            +{stats.addedFromRemote} itens novos trazidos da nuvem · {stats.updatedFromRemote} itens atualizados pela nuvem · {stats.keptLocal} itens mantidos deste dispositivo.
          </p>
          <p className="text-xs text-blue-800 dark:text-blue-300">
            Antes de aplicar qualquer opção, um snapshot de segurança será salvo automaticamente.
          </p>
        </div>

        {errorMessage && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {errorMessage}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={isResolving}
            onClick={() => void onResolveMerge()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {isResolving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GitMerge className="h-4 w-4" />
            )}
            <span>Mesclar automaticamente por item (Recomendado)</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isResolving}
              onClick={() => void onResolveUseRemote()}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Usar versão do Google Drive</span>
            </button>

            <button
              type="button"
              disabled={isResolving}
              onClick={() => void onResolveKeepLocal()}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Manter versão deste dispositivo</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
