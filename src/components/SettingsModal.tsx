import {
  Cloud,
  CloudOff,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  findMatchingSubjectForCertification,
  MICROSOFT_SECURITY_TRAIL,
} from '../data/trf3Preset';
import { StudySettings, StudyState, Subject } from '../types/study';
import { BACKUP_FILE_NAME, CloudBackupPayload } from '../utils/googleDriveBackup';

export type CloudSyncStatus =
  | 'idle'
  | 'needs_auth'
  | 'restoring'
  | 'syncing'
  | 'synced'
  | 'error';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  state: StudyState;
  onUpdateSettings: (patch: Partial<StudySettings>) => void;
  onAddSubject: (name: string, color: string) => void;
  onDeleteSubject: (subjectId: string) => void;
  onClearAll: () => void;
  onImportState: (state: StudyState) => void;
  cloudStatus: CloudSyncStatus;
  cloudLastSyncedAt: string | null;
  cloudFolderName: string | null;
  cloudBackupExists: boolean;
  cloudError: string | null;
  onConnectCloudDrive: () => Promise<void>;
  onManualBackupToDrive: () => Promise<void>;
  onPreviewRestoreFromDrive: () => Promise<CloudBackupPayload | null>;
  onConfirmRestoreFromDrive: (payload: CloudBackupPayload) => void;
}

const SUBJECT_COLORS = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#475569'];

export function SettingsModal({
  open,
  onClose,
  state,
  onUpdateSettings,
  onAddSubject,
  onDeleteSubject,
  onClearAll,
  onImportState,
  cloudStatus,
  cloudLastSyncedAt,
  cloudFolderName,
  cloudBackupExists,
  cloudError,
  onConnectCloudDrive,
  onManualBackupToDrive,
  onPreviewRestoreFromDrive,
  onConfirmRestoreFromDrive,
}: SettingsModalProps) {
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectColor, setNewSubjectColor] = useState(SUBJECT_COLORS[0]);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [cloudBusy, setCloudBusy] = useState<'connect' | 'backup' | 'preview' | null>(null);
  const [confirmOverwriteDrive, setConfirmOverwriteDrive] = useState(false);
  const [restorePreview, setRestorePreview] = useState<CloudBackupPayload | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [localCloudError, setLocalCloudError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const formatDateTimePt = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleConnectDriveClick = async () => {
    setCloudBusy('connect');
    setLocalCloudError(null);
    setCloudNotice(null);
    try {
      await onConnectCloudDrive();
      setCloudNotice('Conta Google conectada e sincronização verificada.');
    } catch (err) {
      setLocalCloudError(err instanceof Error ? err.message : 'Falha ao conectar Google Drive.');
    } finally {
      setCloudBusy(null);
    }
  };

  const handleManualBackupClick = async (forceConfirmed = false) => {
    if (cloudBackupExists && !forceConfirmed) {
      setConfirmOverwriteDrive(true);
      setRestorePreview(null);
      setCloudNotice(null);
      setLocalCloudError(null);
      return;
    }
    setConfirmOverwriteDrive(false);
    setCloudBusy('backup');
    setLocalCloudError(null);
    setCloudNotice(null);
    try {
      await onManualBackupToDrive();
      setCloudNotice(`Arquivo ${BACKUP_FILE_NAME} atualizado no Google Drive.`);
    } catch (err) {
      setLocalCloudError(
        err instanceof Error ? err.message : 'Falha ao enviar backup para o Google Drive.'
      );
    } finally {
      setCloudBusy(null);
    }
  };

  const handlePreviewRestoreClick = async () => {
    setConfirmOverwriteDrive(false);
    setCloudBusy('preview');
    setLocalCloudError(null);
    setCloudNotice(null);
    try {
      const payload = await onPreviewRestoreFromDrive();
      if (!payload) {
        setRestorePreview(null);
        setCloudNotice(
          `Nenhum arquivo ${BACKUP_FILE_NAME} foi encontrado na sua pasta do Drive ainda.`
        );
      } else {
        setRestorePreview(payload);
      }
    } catch (err) {
      setLocalCloudError(
        err instanceof Error ? err.message : 'Falha ao buscar backup no Google Drive.'
      );
    } finally {
      setCloudBusy(null);
    }
  };

  const handleConfirmRestore = () => {
    if (!restorePreview) return;
    onConfirmRestoreFromDrive(restorePreview);
    setRestorePreview(null);
    setCloudNotice('Workspace restaurado com os dados salvos no Google Drive.');
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    onAddSubject(newSubjectName, newSubjectColor);
    setNewSubjectName('');
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caderno-estudos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StudyState;
      if (!parsed || !Array.isArray(parsed.subjects) || !Array.isArray(parsed.cards) || !parsed.settings) {
        setImportError('Arquivo inválido. Selecione um backup exportado pelo Caderno.');
        return;
      }
      onImportState(parsed);
      onClose();
    } catch {
      setImportError('Não foi possível ler o arquivo JSON selecionado.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="relative z-10 w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="settings-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Configurações de estudo
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Goals & Pomodoro durations */}
        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Metas e intervalos do timer
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Meta diária (min)
              </label>
              <input
                type="number"
                min={10}
                max={600}
                value={state.settings.dailyGoalMinutes}
                onChange={(e) =>
                  onUpdateSettings({ dailyGoalMinutes: Math.max(10, parseInt(e.target.value, 10) || 60) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Foco (min)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={state.settings.focusMinutes}
                onChange={(e) =>
                  onUpdateSettings({ focusMinutes: Math.max(5, parseInt(e.target.value, 10) || 25) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Pausa curta (min)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={state.settings.shortBreakMinutes}
                onChange={(e) =>
                  onUpdateSettings({ shortBreakMinutes: Math.max(1, parseInt(e.target.value, 10) || 5) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Pausa longa (min)
              </label>
              <input
                type="number"
                min={5}
                max={60}
                value={state.settings.longBreakMinutes}
                onChange={(e) =>
                  onUpdateSettings({ longBreakMinutes: Math.max(5, parseInt(e.target.value, 10) || 15) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Subjects management */}
        <section className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Gerenciar matérias
            </h3>
            {(() => {
              const missingStages = MICROSOFT_SECURITY_TRAIL.filter(
                (stage) => !findMatchingSubjectForCertification(stage.targetValue, state.subjects)
              );
              const registeredCount = MICROSOFT_SECURITY_TRAIL.length - missingStages.length;
              return missingStages.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    for (const stage of missingStages) {
                      onAddSubject(stage.subjectName, stage.color);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Cadastrar Trilha Microsoft ({registeredCount}/{MICROSOFT_SECURITY_TRAIL.length})
                  </span>
                </button>
              ) : (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Trilha Microsoft {MICROSOFT_SECURITY_TRAIL.length}/{MICROSOFT_SECURITY_TRAIL.length} completa
                </span>
              );
            })()}
          </div>
          <form onSubmit={handleAddSubject} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="Nome da nova matéria..."
              className="flex-1 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center gap-1.5">
              {SUBJECT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewSubjectColor(color)}
                  aria-label={`Cor ${color}`}
                  className={`h-6 w-6 rounded-md transition-transform ${
                    newSubjectColor === color ? 'ring-2 ring-offset-2 ring-blue-600 dark:ring-offset-slate-900 scale-105' : ''
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Adicionar</span>
            </button>
          </form>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.subjects.map((subj: Subject) => (
              <li key={subj.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: subj.color }} />
                  <span className="text-slate-900 dark:text-slate-100">{subj.name}</span>
                </div>
                {state.subjects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSubject(subj.id)}
                    aria-label={`Excluir matéria ${subj.name}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Cloud Sync & Local Backup */}
        <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {cloudStatus === 'needs_auth' || cloudStatus === 'error' ? (
                    <CloudOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <Cloud className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Backup e restauração em nuvem (Google Drive)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sincronização automática em <code className="font-mono">{BACKUP_FILE_NAME}</code> na pasta{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {cloudFolderName || 'estudos'}
                  </span>
                  .
                </p>
              </div>

              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                {cloudStatus === 'synced' && 'Sincronizado'}
                {cloudStatus === 'syncing' && 'Sincronizando...'}
                {cloudStatus === 'restoring' && 'Restaurando...'}
                {cloudStatus === 'needs_auth' && 'Drive desconectado'}
                {cloudStatus === 'error' && 'Falha de sincronização'}
                {cloudStatus === 'idle' && 'Aguardando Drive'}
              </span>
            </div>

            {cloudLastSyncedAt && (
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Última sincronização com a nuvem: {formatDateTimePt(cloudLastSyncedAt)}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {(cloudStatus === 'needs_auth' || cloudStatus === 'idle' || cloudStatus === 'error') && (
                <button
                  type="button"
                  disabled={cloudBusy !== null}
                  onClick={handleConnectDriveClick}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {cloudBusy === 'connect' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5" />
                  )}
                  <span>Conectar Google Drive</span>
                </button>
              )}

              <button
                type="button"
                disabled={cloudBusy !== null}
                onClick={() => handleManualBackupClick(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {cloudBusy === 'backup' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Backup / Enviar para o Drive</span>
              </button>

              <button
                type="button"
                disabled={cloudBusy !== null}
                onClick={handlePreviewRestoreClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {cloudBusy === 'preview' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Restaurar do Drive</span>
              </button>
            </div>

            {confirmOverwriteDrive && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Já existe um arquivo <code className="font-mono">{BACKUP_FILE_NAME}</code> no seu Drive. Deseja substituir o arquivo na nuvem pelo estado atual do workspace?
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleManualBackupClick(true)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    Confirmar backup no Drive
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmOverwriteDrive(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {restorePreview && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-2.5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-blue-950 dark:text-blue-100">
                    Backup encontrado no Google Drive ({formatDateTimePt(restorePreview.updatedAt) || 'data recente'})
                  </p>
                  <p className="text-xs text-blue-900 dark:text-blue-200 tabular-nums">
                    {(restorePreview.chalkboardEntries?.length ?? 0)} lousas no Quadro Negro ·{' '}
                    {restorePreview.notes.length} anotações · {restorePreview.cards.length} flashcards ·{' '}
                    {restorePreview.tasks.length} tarefas · {restorePreview.subjects.length} matérias ·{' '}
                    {restorePreview.sessions.length} sessões de foco.
                  </p>
                  <p className="text-xs text-blue-800 dark:text-blue-300">
                    Restaurar substituirá os dados locais atuais por este snapshot do Drive.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmRestore}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    Confirmar restauração
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {cloudNotice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{cloudNotice}</p>
            )}
            {(localCloudError || cloudError) && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {localCloudError || cloudError}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Backup e dados locais
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seus baralhos, lousas, anotações, tarefas e sessões também são salvos localmente neste navegador.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar backup JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Importar backup</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Limpar tudo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmReset(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Confirmar exclusão total
                </button>
              )}
            </div>

            {importError && <p className="text-xs text-red-600 dark:text-red-400">{importError}</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
