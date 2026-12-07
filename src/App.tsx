import { AlertTriangle, Cloud, CloudOff, Loader2, Menu, Play, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AchievementUnlockToast } from './components/AchievementUnlockToast';
import { CadernoView } from './components/CadernoView';
import { CalendarSchedulePrefill, CalendarView } from './components/CalendarView';
import { ClassroomView } from './components/ClassroomView';
import { DriveMaterialsView } from './components/DriveMaterialsView';
import { FlashcardsView } from './components/FlashcardsView';
import { GamificationView } from './components/GamificationView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { InactivityAlertModal, InactivityModalMode } from './components/InactivityAlertModal';
import { MockExamView } from './components/MockExamView';
import { NotesView } from './components/NotesView';
import { OverviewView } from './components/OverviewView';
import { PlannerView } from './components/PlannerView';
import { formatMmSs, PomodoroView, TimerMode } from './components/PomodoroView';
import { ReferencesView } from './components/ReferencesView';
import { CloudSyncStatus, SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { SyncConflictModal, SyncConflictState } from './components/SyncConflictModal';
import { TutorView } from './components/TutorView';
import { getTargetSummaryLabel, getTrf3SubjectPlans } from './data/trf3Preset';
import { useStudyStore } from './hooks/useStudyStore';
import { NavSection, StudyState, StudyTask, TutorTargetConfig } from './types/study';
import { detectBackupDivergence, mergeCloudBackupsLww } from './utils/backupSyncEngine';
import { studySessionToChalkboardDraft } from './utils/chalkboard';
import {
  AchievementItem,
  buildPreventiveCalendarReminderInput,
  computeGamification,
  computeInactivityStatus,
  getDefaultInactivityConfig,
  InactivityAlertConfig,
  normalizeInactivityConfig,
} from './utils/gamification';
import {
  clearCachedToken,
  ensureAccessTokenInteractive,
  getAccessToken,
  getCachedAuthSnapshot,
  getCurrentGoogleUser,
  googleSignIn,
  initAuth,
  subscribeTokenChange,
  wasGoogleExplicitlyLoggedOut,
} from './utils/googleAuth';
import {
  createDriveReconnectController,
  DRIVE_RECONNECT_DELAY_MS,
  type DriveReconnectController,
  isPopupBlockedOrCancelledError,
  shouldScheduleDriveReconnect,
} from './utils/driveReconnect';
import { CalendarAuthError, createCalendarEvent } from './utils/googleCalendar';
import { DriveAuthError, DriveFile } from './utils/googleDrive';
import {
  DriveMaterialsAutoSyncResult,
  mergeGeneratedSubjectsIntoState,
  syncDriveMaterialsAndGeneratePlans,
} from './utils/driveMaterialsAutoSync';
import {
  applyTutorCachesFromBackup,
  buildCloudBackupPayload,
  CloudBackupPayload,
  countStudyRecords,
  createDriveVersionedSnapshot,
  downloadDriveBackup,
  findDriveBackupFile,
  getSavedBackupFolder,
  hasLessonsOrNotes,
  isLocalStateEmptyForRestore,
  listDriveBackupSnapshots,
  readLastSnapshotAtMs,
  readLastSyncedChecksum,
  readLocalUpdatedAtMs,
  resolveBackupRootFolder,
  saveLocalBackupSnapshot,
  uploadDriveBackupMultipart,
  writeLastSyncedChecksum,
  writeLocalUpdatedAtMs,
} from './utils/googleDriveBackup';
import { isCardDue } from './utils/sm2';
import { playChime } from './utils/sound';
import { safeWriteLocalStorage } from './utils/storageMigration';

const TUTOR_TARGET_STORAGE_KEY = 'caderno_tutor_target_v1';
const SEEN_ACHIEVEMENTS_STORAGE_KEY = 'caderno_seen_unlocked_achievements_v1';
const INACTIVITY_CONFIG_STORAGE_KEY = 'caderno_inactivity_alert_config_v1';

function loadSeenUnlockedAchievements(
  initialState: StudyState,
  inactivityConfig?: InactivityAlertConfig
): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_ACHIEVEMENTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((id): id is string => typeof id === 'string'));
      }
    }
  } catch {
    // Ignore storage errors
  }
  const initialUnlocked = computeGamification(initialState, new Date(), inactivityConfig)
    .achievements.filter((a) => a.unlocked)
    .map((a) => a.id);
  safeWriteLocalStorage(SEEN_ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(initialUnlocked));
  return new Set(initialUnlocked);
}

function saveSeenUnlockedAchievements(ids: Set<string>) {
  safeWriteLocalStorage(SEEN_ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(Array.from(ids)));
}

function loadInitialInactivityConfig(): InactivityAlertConfig {
  const defaults = getDefaultInactivityConfig();
  try {
    const raw = localStorage.getItem(INACTIVITY_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InactivityAlertConfig>;
      return normalizeInactivityConfig(parsed);
    }
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

function loadInitialTutorTarget(): TutorTargetConfig {
  try {
    const raw = localStorage.getItem(TUTOR_TARGET_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TutorTargetConfig>;
      if (
        parsed &&
        (parsed.mode === 'geral' || parsed.mode === 'concurso' || parsed.mode === 'certificacao')
      ) {
        return {
          mode: parsed.mode,
          concursoPreset:
            parsed.concursoPreset === 'trf3_ti' || parsed.concursoPreset === 'custom'
              ? parsed.concursoPreset
              : 'trf3_admin',
          customConcursoName:
            typeof parsed.customConcursoName === 'string' ? parsed.customConcursoName : '',
          certificationName:
            typeof parsed.certificationName === 'string' && parsed.certificationName.trim()
              ? parsed.certificationName
              : 'CompTIA CySA+ (CS0-003)',
        };
      }
    }
    const legacyArea = localStorage.getItem('caderno_tutor_trf3_area_v1');
    return {
      mode: 'concurso',
      concursoPreset: legacyArea === 'ti' ? 'trf3_ti' : 'trf3_admin',
      customConcursoName: '',
      certificationName: 'CompTIA CySA+ (CS0-003)',
    };
  } catch {
    return {
      mode: 'concurso',
      concursoPreset: 'trf3_admin',
      customConcursoName: '',
      certificationName: 'CompTIA CySA+ (CS0-003)',
    };
  }
}

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Hoje',
    subtitle: 'Ação principal do dia, meta de 90 min, revisões e próximo evento',
  },
  tutor: {
    title: 'Professor Particular',
    subtitle: 'Diagnóstico, chat socrático, explicações detalhadas e revisão guiada',
  },
  simulado: {
    title: 'Simulados Cronometrados',
    subtitle: 'Provas por domínio do blueprint oficial, causa raiz dos erros e análise de tendência',
  },
  caderno: {
    title: 'Caderno · Quadro Negro',
    subtitle: 'Anotações organizadas em sequência lógica para você copiar no seu caderno físico',
  },
  materials: {
    title: 'Materiais (Google Drive)',
    subtitle: 'Pasta estudos conectada para leitura e importação de conteúdos',
  },
  classroom: {
    title: 'Google Classroom',
    subtitle: 'Turmas, atividades, materiais de aula e avisos integrados ao seu estudo',
  },
  calendar: {
    title: 'Google Calendar',
    subtitle: 'Agenda de estudos, blocos de foco, prazos de revisão e eventos sincronizados',
  },
  references: {
    title: 'Referências Web & Atualizações',
    subtitle: 'Versões atualizadas dos seus materiais e matérias que os citam como referência',
  },
  flashcards: {
    title: 'Flashcards',
    subtitle: 'Baralhos ativos e algoritmo de repetição espaçada',
  },
  pomodoro: {
    title: 'Timer de Foco',
    subtitle: 'Blocos de concentração vinculados às suas matérias',
  },
  notes: {
    title: 'Anotações',
    subtitle: 'Folhas de estudo estruturadas no método Cornell',
  },
  planner: {
    title: 'Planejamento',
    subtitle: 'Tarefas, prazos e prioridades de estudo',
  },
  gamification: {
    title: 'Gamificação',
    subtitle: 'Nível, sequência de estudos, missões diárias e conquistas reais',
  },
};

export default function App() {
  const {
    state,
    storageError,
    storageNotice,
    dismissStorageError,
    dismissStorageNotice,
    compactLocalCaches,
    addSubject,
    deleteSubject,
    addDeck,
    deleteDeck,
    addCard,
    updateCard,
    deleteCard,
    reviewCard,
    addNote,
    addStructuredNote,
    updateNote,
    deleteNote,
    addTask,
    toggleTask,
    deleteTask,
    logFocusSession,
    deleteSession,
    updateSettings,
    clearAllData,
    importState,
    applyGeneratedSubjects,
    upsertWeakPoints,
    resolveWeakPoint,
    deleteWeakPoint,
    updateWeakPointRootCause,
    appendTutorMessages,
    clearTutorMessages,
    answerTutorGuidedQuestion,
    markTutorQuestionDoubt,
    markTutorTrapSaved,
    recordQuestionOutcome,
    saveTutorSuggestedFlashcard,
    savePostErrorRemediation,
    saveMockExamAttempt,
    deleteMockExamAttempt,
    saveReviewedFlashcardsBatch,
    mergeResearchCache,
    createSubjectFromResearch,
    addChalkboardEntry,
    toggleChalkboardCopied,
    deleteChalkboardEntry,
  } = useStudyStore();

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [quickReviewDeckId, setQuickReviewDeckId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(state.notes[0]?.id ?? null);
  const [calendarPrefill, setCalendarPrefill] = useState<CalendarSchedulePrefill | null>(null);
  const [tutorPromptRequest, setTutorPromptRequest] = useState<{
    id: string;
    prompt: string;
    subjectId?: string;
  } | null>(null);
  const [tutorTarget, setTutorTarget] = useState<TutorTargetConfig>(() => loadInitialTutorTarget());

  useEffect(() => {
    safeWriteLocalStorage(TUTOR_TARGET_STORAGE_KEY, JSON.stringify(tutorTarget));
  }, [tutorTarget]);

  // Persistent Pomodoro timer state across section switches
  const [timerMode, setTimerMode] = useState<TimerMode>('focus');
  const [secondsLeft, setSecondsLeft] = useState(state.settings.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [sessionNote, setSessionNote] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [achievementQueue, setAchievementQueue] = useState<AchievementItem[]>([]);
  const [inactivityConfig, setInactivityConfig] = useState<InactivityAlertConfig>(() =>
    loadInitialInactivityConfig()
  );
  const [inactivityModalMode, setInactivityModalMode] = useState<InactivityModalMode>(null);
  const [isSendingInactivityAlert, setIsSendingInactivityAlert] = useState(false);
  const [inactivityModalError, setInactivityModalError] = useState<string | null>(null);
  const [hasLiveGoogleToken, setHasLiveGoogleToken] = useState(
    () => Boolean(getCachedAuthSnapshot())
  );
  const [clockTick, setClockTick] = useState(() => Date.now());

  // Google Drive cloud backup & sync state
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('idle');
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(null);
  const [cloudFolderName, setCloudFolderName] = useState<string | null>(
    () => getSavedBackupFolder()?.name ?? null
  );
  const [cloudBackupFileId, setCloudBackupFileId] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudReconnectSeconds, setCloudReconnectSeconds] = useState<number | null>(null);
  const [syncConflict, setSyncConflict] = useState<SyncConflictState | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  const [conflictResolveError, setConflictResolveError] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const tutorTargetRef = useRef(tutorTarget);
  tutorTargetRef.current = tutorTarget;
  const inactivityConfigRef = useRef(inactivityConfig);
  inactivityConfigRef.current = inactivityConfig;
  const importStateRef = useRef(importState);
  importStateRef.current = importState;
  const applyGeneratedSubjectsRef = useRef(applyGeneratedSubjects);
  applyGeneratedSubjectsRef.current = applyGeneratedSubjects;
  const seenUnlockedIdsRef = useRef<Set<string> | null>(null);
  if (seenUnlockedIdsRef.current === null) {
    seenUnlockedIdsRef.current = loadSeenUnlockedAchievements(state, inactivityConfig);
  }
  const suppressAchievementToastRef = useRef(false);
  const isAutoInactivityInFlightRef = useRef(false);

  const cloudFolderIdRef = useRef<string | null>(getSavedBackupFolder()?.id ?? null);
  const cloudBackupFileIdRef = useRef<string | null>(null);
  const cloudStatusRef = useRef<CloudSyncStatus>('idle');
  cloudStatusRef.current = cloudStatus;
  const hadDriveSessionRef = useRef(false);
  const blockedByBrowserPopupRef = useRef(false);
  const reconnectControllerRef = useRef<DriveReconnectController | null>(null);
  const performInitialDriveSyncRef = useRef<(token: string) => Promise<void>>(async () => undefined);
  const hasInitialCloudCheckRef = useRef(false);
  const isRestoringRef = useRef(false);
  const isSyncInFlightRef = useRef(false);
  const syncInFlightPromiseRef = useRef<Promise<void> | null>(null);
  const pendingUploadAfterSyncRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const hasMountedRef = useRef(false);
  const prevSerializedRef = useRef<string>('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const autoSyncDriveMaterials = useCallback(
    async (
      token: string,
      folder: { id: string; name: string },
      options?: { notifyWhenNoChanges?: boolean }
    ) => {
      if (!token || !folder.id) return;
      try {
        const result = await syncDriveMaterialsAndGeneratePlans({
          token,
          rootFolder: folder,
        });
        if (result.plans.length > 0) {
          const preview = mergeGeneratedSubjectsIntoState(stateRef.current, result.plans, 'merge');
          const hasAdditions =
            preview.addedSubjectsCount > 0 ||
            preview.addedNotesCount > 0 ||
            preview.addedCardsCount > 0 ||
            preview.addedTasksCount > 0;
          if (hasAdditions) {
            applyGeneratedSubjectsRef.current(result.plans, 'merge');
            const summaryParts: string[] = [];
            if (preview.addedSubjectsCount > 0) {
              summaryParts.push(
                `${preview.addedSubjectsCount} ${preview.addedSubjectsCount === 1 ? 'matéria' : 'matérias'}`
              );
            }
            if (preview.addedNotesCount > 0) {
              summaryParts.push(
                `${preview.addedNotesCount} ${preview.addedNotesCount === 1 ? 'anotação' : 'anotações'}`
              );
            }
            if (preview.addedCardsCount > 0) {
              summaryParts.push(`${preview.addedCardsCount} cards`);
            }
            if (preview.addedTasksCount > 0 && summaryParts.length === 0) {
              summaryParts.push(`${preview.addedTasksCount} tarefas`);
            }
            showToast(
              `Drive sincronizado automaticamente: ${summaryParts.join(', ')} adicionados.`
            );
          } else if (options?.notifyWhenNoChanges) {
            showToast('Materiais do Google Drive sincronizados (matérias já atualizadas).');
          }
        }
        window.dispatchEvent(
          new CustomEvent<DriveMaterialsAutoSyncResult>('caderno-drive-materials-synced', {
            detail: result,
          })
        );
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedToken();
          setCloudStatus('needs_auth');
        }
        window.dispatchEvent(
          new CustomEvent('caderno-drive-materials-sync-error', {
            detail: {
              message:
                err instanceof Error
                  ? err.message
                  : 'Erro ao sincronizar materiais do Google Drive.',
            },
          })
        );
      }
    },
    [showToast]
  );

  const applyDriveRestore = useCallback(
    (payload: CloudBackupPayload, remoteModifiedTime?: string) => {
      isRestoringRef.current = true;
      suppressAchievementToastRef.current = true;
      const restoredUnlocked = computeGamification(
        payload,
        new Date(),
        payload.inactivityConfig ?? inactivityConfigRef.current
      ).achievements.filter((a) => a.unlocked);
      const seen = seenUnlockedIdsRef.current ?? new Set<string>();
      restoredUnlocked.forEach((a) => seen.add(a.id));
      seenUnlockedIdsRef.current = seen;
      saveSeenUnlockedAchievements(seen);

      importStateRef.current(payload);
      if (
        payload.tutorTarget &&
        (payload.tutorTarget.mode === 'geral' ||
          payload.tutorTarget.mode === 'concurso' ||
          payload.tutorTarget.mode === 'certificacao')
      ) {
        setTutorTarget(payload.tutorTarget);
      }
      if (payload.inactivityConfig && typeof payload.inactivityConfig === 'object') {
        setInactivityConfig(normalizeInactivityConfig(payload.inactivityConfig));
      }
      applyTutorCachesFromBackup(payload);
      const remoteMs = Date.parse(payload.updatedAt || remoteModifiedTime || '') || Date.now();
      writeLocalUpdatedAtMs(remoteMs);
      if (payload.checksum) {
        writeLastSyncedChecksum(payload.checksum);
      }
      setCloudLastSyncedAt(payload.updatedAt || remoteModifiedTime || new Date().toISOString());
      setSelectedNoteId((prev) => {
        if (prev && payload.notes?.some((n) => n.id === prev)) return prev;
        return payload.notes?.[0]?.id ?? null;
      });
    },
    []
  );

  const uploadBackupNow = useCallback(
    async (
      tokenOverride?: string,
      options?: { forceSnapshot?: boolean; payloadOverride?: CloudBackupPayload }
    ): Promise<void> => {
      if (isSyncInFlightRef.current) {
        pendingUploadAfterSyncRef.current = true;
        return;
      }

      const token = tokenOverride ?? (await getAccessToken());
      if (!token) {
        setCloudStatus('needs_auth');
        return;
      }

      isSyncInFlightRef.current = true;
      setCloudStatus('syncing');
      setCloudError(null);

      try {
        if (!cloudFolderIdRef.current) {
          const folder = await resolveBackupRootFolder(token);
          cloudFolderIdRef.current = folder.id;
          setCloudFolderName(folder.name);
        }

        const localMs = readLocalUpdatedAtMs() || Date.now();
        writeLocalUpdatedAtMs(localMs);
        const updatedIso = new Date(localMs).toISOString();
        const payload =
          options?.payloadOverride ??
          buildCloudBackupPayload(
            stateRef.current,
            tutorTargetRef.current,
            updatedIso,
            inactivityConfigRef.current
          );

        const prevSyncedChecksum = readLastSyncedChecksum();
        const uploaded = await uploadDriveBackupMultipart(token, payload, {
          fileId: cloudBackupFileIdRef.current,
          folderId: cloudFolderIdRef.current,
        });

        cloudBackupFileIdRef.current = uploaded.id;
        setCloudBackupFileId(uploaded.id);
        writeLastSyncedChecksum(payload.checksum);
        setCloudLastSyncedAt(payload.updatedAt || updatedIso);
        setCloudStatus('synced');

        // Create versioned snapshot on explicit backups or when content changed after >= 5 min
        const SNAPSHOT_THROTTLE_MS = 5 * 60 * 1000;
        const shouldSnapshot =
          Boolean(options?.forceSnapshot) ||
          (payload.checksum !== prevSyncedChecksum &&
            Date.now() - readLastSnapshotAtMs() >= SNAPSHOT_THROTTLE_MS);

        if (shouldSnapshot) {
          void createDriveVersionedSnapshot(token, payload, cloudFolderIdRef.current).catch(
            () => undefined
          );
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedToken();
          setCloudStatus('needs_auth');
          setCloudError('Sessão do Google Drive expirou. Reconecte para sincronizar.');
        } else {
          setCloudStatus('error');
          setCloudError(
            err instanceof Error ? err.message : 'Falha ao enviar backup para o Google Drive.'
          );
        }
        throw err;
      } finally {
        isSyncInFlightRef.current = false;
        if (pendingUploadAfterSyncRef.current) {
          pendingUploadAfterSyncRef.current = false;
          window.setTimeout(() => {
            void uploadBackupNow().catch(() => undefined);
          }, 3000);
        }
      }
    },
    []
  );

  const scheduleDebouncedCloudSave = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!hasInitialCloudCheckRef.current) {
      return;
    }

    // Never overwrite an existing Drive backup automatically when local state is empty
    if (cloudBackupFileIdRef.current && isLocalStateEmptyForRestore(stateRef.current)) {
      return;
    }

    debounceTimerRef.current = window.setTimeout(async () => {
      debounceTimerRef.current = null;
      if (!hasInitialCloudCheckRef.current) return;
      if (cloudBackupFileIdRef.current && isLocalStateEmptyForRestore(stateRef.current)) return;

      const token = await getAccessToken();
      if (!token) {
        setCloudStatus('needs_auth');
        return;
      }

      void uploadBackupNow(token).catch(() => undefined);
    }, 3000);
  }, [uploadBackupNow]);

  const performInitialDriveSync = useCallback(
    async (token: string) => {
      if (syncInFlightPromiseRef.current) {
        await syncInFlightPromiseRef.current;
        return;
      }
      if (isSyncInFlightRef.current) return;

      const runSync = (async () => {
        isSyncInFlightRef.current = true;
        setCloudStatus('restoring');
        setCloudError(null);

        let shouldUploadAfterCheck = false;
        let syncedFolderForMaterials: { id: string; name: string } | null = null;
        let hasConflict = false;

        try {
          const folder = await resolveBackupRootFolder(token);
          cloudFolderIdRef.current = folder.id;
          setCloudFolderName(folder.name);
          syncedFolderForMaterials = { id: folder.id, name: folder.name };

          const existingFile = await findDriveBackupFile(token, folder.id);
          if (existingFile) {
            cloudBackupFileIdRef.current = existingFile.id;
            setCloudBackupFileId(existingFile.id);

            const remotePayload = await downloadDriveBackup(token, existingFile.id);
            const localState = stateRef.current;
            const localUpdatedMs = readLocalUpdatedAtMs();
            const remoteUpdatedMs =
              Date.parse(remotePayload.updatedAt || existingFile.modifiedTime || '') || 0;
            const localPayload = buildCloudBackupPayload(
              localState,
              tutorTargetRef.current,
              new Date(localUpdatedMs || Date.now()).toISOString(),
              inactivityConfigRef.current
            );

            const decision = detectBackupDivergence({
              localPayload,
              remotePayload,
              lastSyncedChecksum: readLastSyncedChecksum(),
              localUpdatedMs,
              remoteUpdatedMs,
            });

            if (decision === 'auto_restore_remote') {
              if (!isLocalStateEmptyForRestore(localState)) {
                saveLocalBackupSnapshot(
                  localPayload,
                  'pre_restore',
                  'Snapshot automático antes de restaurar do Google Drive'
                );
              }
              applyDriveRestore(remotePayload, existingFile.modifiedTime);
              hasInitialCloudCheckRef.current = true;
              setSyncConflict(null);
              setConflictModalOpen(false);
              setCloudStatus('synced');
              showToast('Aulas, anotações, flashcards e tarefas restaurados do Google Drive.');
            } else if (decision === 'auto_upload_local') {
              hasInitialCloudCheckRef.current = true;
              setSyncConflict(null);
              setConflictModalOpen(false);
              shouldUploadAfterCheck = true;
            } else if (decision === 'conflict') {
              hasConflict = true;
              const mergePreview = mergeCloudBackupsLww(localPayload, remotePayload);
              hasInitialCloudCheckRef.current = false;
              setSyncConflict({
                localPayload,
                remotePayload,
                remoteFileId: existingFile.id,
                remoteModifiedTime: existingFile.modifiedTime,
                mergePreview,
                detectedAt: new Date().toISOString(),
              });
              setConflictResolveError(null);
              setConflictModalOpen(true);
              setCloudStatus('conflict');
            } else {
              hasInitialCloudCheckRef.current = true;
              setSyncConflict(null);
              setConflictModalOpen(false);
              writeLastSyncedChecksum(remotePayload.checksum ?? localPayload.checksum);
              setCloudLastSyncedAt(
                remotePayload.updatedAt || existingFile.modifiedTime || new Date().toISOString()
              );
              setCloudStatus('synced');
            }
          } else {
            cloudBackupFileIdRef.current = null;
            setCloudBackupFileId(null);
            hasInitialCloudCheckRef.current = true;
            setSyncConflict(null);
            setConflictModalOpen(false);

            if (
              countStudyRecords(stateRef.current) > 0 ||
              hasLessonsOrNotes(stateRef.current)
            ) {
              shouldUploadAfterCheck = true;
            } else {
              setCloudStatus('synced');
            }
          }
        } catch (err) {
          if (err instanceof DriveAuthError) {
            clearCachedToken();
            setCloudStatus('needs_auth');
            setCloudError('Reconecte sua conta Google para habilitar o backup em nuvem.');
          } else {
            setCloudStatus('error');
            setCloudError(
              err instanceof Error ? err.message : 'Erro ao verificar backup no Google Drive.'
            );
          }
        } finally {
          isSyncInFlightRef.current = false;
        }

        if (shouldUploadAfterCheck) {
          await uploadBackupNow(token).catch(() => undefined);
        }

        if (syncedFolderForMaterials && !hasConflict) {
          void autoSyncDriveMaterials(token, syncedFolderForMaterials);
        }
      })();

      syncInFlightPromiseRef.current = runSync;
      try {
        await runSync;
      } finally {
        if (syncInFlightPromiseRef.current === runSync) {
          syncInFlightPromiseRef.current = null;
        }
      }
    },
    [applyDriveRestore, autoSyncDriveMaterials, showToast, uploadBackupNow]
  );

  performInitialDriveSyncRef.current = performInitialDriveSync;

  // Automatic 5-second reconnect & sync controller whenever Google Drive disconnects
  useEffect(() => {
    const controller = createDriveReconnectController({
      delayMs: DRIVE_RECONNECT_DELAY_MS,
      onCountdownChange: (seconds) => {
        setCloudReconnectSeconds(seconds);
      },
      onBlockedNeedsUser: () => {
        blockedByBrowserPopupRef.current = true;
        setCloudError(
          'Google Drive desconectado. Clique em "Conectar Drive" para autorizar a sincronização.'
        );
      },
      onAttemptSync: async () => {
        if (wasGoogleExplicitlyLoggedOut()) {
          return 'synced';
        }

        const liveToken = await getAccessToken();
        if (liveToken) {
          await performInitialDriveSyncRef.current(liveToken);
          const status = cloudStatusRef.current;
          return status === 'synced' || status === 'conflict' ? 'synced' : 'retryable_error';
        }

        const hasKnownUser = Boolean(getCurrentGoogleUser()) || hadDriveSessionRef.current;
        if (!hasKnownUser) {
          return 'blocked_needs_user';
        }

        try {
          const authRes = await googleSignIn();
          if (!authRes?.accessToken) {
            return 'blocked_needs_user';
          }
          blockedByBrowserPopupRef.current = false;
          await performInitialDriveSyncRef.current(authRes.accessToken);
          const status = cloudStatusRef.current;
          return status === 'synced' || status === 'conflict' ? 'synced' : 'retryable_error';
        } catch (err) {
          if (isPopupBlockedOrCancelledError(err)) {
            return 'blocked_needs_user';
          }
          return 'retryable_error';
        }
      },
    });

    reconnectControllerRef.current = controller;

    const handleOnline = () => {
      blockedByBrowserPopupRef.current = false;
      if (
        shouldScheduleDriveReconnect({
          nextStatus: cloudStatusRef.current,
          explicitLogout: wasGoogleExplicitlyLoggedOut(),
          hasKnownSession: hadDriveSessionRef.current,
          blockedByBrowser: false,
        })
      ) {
        controller.notifyDisconnected({ resetFailureCounter: true });
      }
    };

    const handleOffline = () => {
      if (hadDriveSessionRef.current && !wasGoogleExplicitlyLoggedOut()) {
        setCloudStatus('error');
        setCloudError('Conexão com a internet perdida. Nova tentativa em 5 segundos.');
      }
    };

    const handleWindowResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!hadDriveSessionRef.current || wasGoogleExplicitlyLoggedOut()) return;
      if (getCachedAuthSnapshot()) return;

      void getAccessToken().then((token) => {
        if (
          !token &&
          shouldScheduleDriveReconnect({
            nextStatus: cloudStatusRef.current,
            explicitLogout: wasGoogleExplicitlyLoggedOut(),
            hasKnownSession: hadDriveSessionRef.current,
            blockedByBrowser: blockedByBrowserPopupRef.current,
          })
        ) {
          controller.notifyDisconnected();
        }
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleWindowResume);
    document.addEventListener('visibilitychange', handleWindowResume);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleWindowResume);
      document.removeEventListener('visibilitychange', handleWindowResume);
      controller.cancel();
      reconnectControllerRef.current = null;
    };
  }, []);

  // Schedule 5-second sync whenever cloudStatus enters disconnected/error state unexpectedly
  useEffect(() => {
    const controller = reconnectControllerRef.current;
    if (!controller) return;

    if (cloudStatus === 'synced' || cloudStatus === 'conflict') {
      hadDriveSessionRef.current = true;
      blockedByBrowserPopupRef.current = false;
      controller.notifyConnected();
      return;
    }

    if (
      shouldScheduleDriveReconnect({
        nextStatus: cloudStatus,
        explicitLogout: wasGoogleExplicitlyLoggedOut(),
        hasKnownSession: hadDriveSessionRef.current,
        blockedByBrowser: blockedByBrowserPopupRef.current,
      })
    ) {
      controller.notifyDisconnected();
    }
  }, [cloudStatus]);

  // Listen to Firebase/Google Auth state & in-memory token updates across views
  useEffect(() => {
    const unsubAuth = initAuth(
      (_user, token) => {
        hadDriveSessionRef.current = true;
        blockedByBrowserPopupRef.current = false;
        setHasLiveGoogleToken(true);
        reconnectControllerRef.current?.notifyConnected();
        void performInitialDriveSync(token);
      },
      (user) => {
        setHasLiveGoogleToken(false);
        hasInitialCloudCheckRef.current = false;
        if (user) {
          hadDriveSessionRef.current = true;
        } else if (wasGoogleExplicitlyLoggedOut()) {
          hadDriveSessionRef.current = false;
          blockedByBrowserPopupRef.current = false;
          reconnectControllerRef.current?.notifyConnected();
        }
        setCloudStatus('needs_auth');
      }
    );

    const unsubToken = subscribeTokenChange((token, user) => {
      setHasLiveGoogleToken(Boolean(token));
      if (token) {
        hadDriveSessionRef.current = true;
        blockedByBrowserPopupRef.current = false;
        reconnectControllerRef.current?.notifyConnected();
        if (!hasInitialCloudCheckRef.current || cloudStatusRef.current !== 'synced') {
          void performInitialDriveSync(token);
        }
      } else {
        hasInitialCloudCheckRef.current = false;
        if (!user && wasGoogleExplicitlyLoggedOut()) {
          hadDriveSessionRef.current = false;
          blockedByBrowserPopupRef.current = false;
          reconnectControllerRef.current?.notifyConnected();
        } else if (user || hadDriveSessionRef.current) {
          hadDriveSessionRef.current = true;
        }
        setCloudStatus('needs_auth');
      }
    });

    void getAccessToken().then((token) => {
      setHasLiveGoogleToken(Boolean(token));
      if (token && !hasInitialCloudCheckRef.current) {
        hadDriveSessionRef.current = true;
        void performInitialDriveSync(token);
      }
    });

    return () => {
      unsubAuth();
      unsubToken();
    };
  }, [performInitialDriveSync]);

  // Listen for root study folder updates from DriveMaterialsView and Tutor cache edits
  useEffect(() => {
    const handleFolderSelected = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; name?: string }>).detail;
      if (detail?.id && detail?.name) {
        cloudFolderIdRef.current = detail.id;
        setCloudFolderName(detail.name);
        void getAccessToken().then((token) => {
          if (token && !hasInitialCloudCheckRef.current) {
            void performInitialDriveSync(token);
          }
        });
      }
    };

    const handleTutorCacheUpdated = () => {
      writeLocalUpdatedAtMs(Date.now());
      scheduleDebouncedCloudSave();
    };

    const handleInactivityRestored = (event: Event) => {
      const detail = (event as CustomEvent<InactivityAlertConfig>).detail;
      if (detail && typeof detail === 'object') {
        setInactivityConfig(detail);
      }
    };

    window.addEventListener('caderno-drive-folder-selected', handleFolderSelected);
    window.addEventListener('caderno-tutor-cache-updated', handleTutorCacheUpdated);
    window.addEventListener('caderno-inactivity-config-restored', handleInactivityRestored);
    return () => {
      window.removeEventListener('caderno-drive-folder-selected', handleFolderSelected);
      window.removeEventListener('caderno-tutor-cache-updated', handleTutorCacheUpdated);
      window.removeEventListener('caderno-inactivity-config-restored', handleInactivityRestored);
    };
  }, [performInitialDriveSync, scheduleDebouncedCloudSave]);

  // 3-second debounced auto-save to Google Drive whenever state, tutorTarget or inactivityConfig changes
  useEffect(() => {
    const serialized = JSON.stringify({ state, tutorTarget, inactivityConfig });
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevSerializedRef.current = serialized;
      return;
    }

    if (isRestoringRef.current) {
      isRestoringRef.current = false;
      prevSerializedRef.current = serialized;
      return;
    }

    if (serialized === prevSerializedRef.current) {
      return;
    }

    prevSerializedRef.current = serialized;
    writeLocalUpdatedAtMs(Date.now());
    scheduleDebouncedCloudSave();
  }, [state, tutorTarget, inactivityConfig, scheduleDebouncedCloudSave]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleConnectCloudDrive = async () => {
    blockedByBrowserPopupRef.current = false;
    const authRes = await googleSignIn();
    if (!authRes) {
      throw new Error('Login cancelado.');
    }
    hadDriveSessionRef.current = true;
    reconnectControllerRef.current?.notifyConnected();
    await performInitialDriveSync(authRes.accessToken);
  };

  const handleManualBackupToDrive = async () => {
    const authRes = await ensureAccessTokenInteractive();
    if (!authRes) {
      throw new Error('Autenticação com o Google Drive necessária para enviar o backup.');
    }
    if (!cloudFolderIdRef.current) {
      const folder = await resolveBackupRootFolder(authRes.accessToken);
      cloudFolderIdRef.current = folder.id;
      setCloudFolderName(folder.name);
    }
    if (!cloudBackupFileIdRef.current) {
      const existing = await findDriveBackupFile(authRes.accessToken, cloudFolderIdRef.current);
      if (existing) {
        cloudBackupFileIdRef.current = existing.id;
        setCloudBackupFileId(existing.id);
      }
    }
    hasInitialCloudCheckRef.current = true;
    setSyncConflict(null);
    setConflictModalOpen(false);
    writeLocalUpdatedAtMs(Date.now());
    await uploadBackupNow(authRes.accessToken, { forceSnapshot: true });
    showToast('Backup completo e snapshot versionado salvos no Google Drive.');
    if (cloudFolderIdRef.current) {
      void autoSyncDriveMaterials(authRes.accessToken, {
        id: cloudFolderIdRef.current,
        name: cloudFolderName || 'estudos',
      });
    }
  };

  const handlePreviewRestoreFromDrive = async (): Promise<CloudBackupPayload | null> => {
    const authRes = await ensureAccessTokenInteractive();
    if (!authRes) {
      throw new Error('Autenticação com o Google Drive necessária para buscar o backup.');
    }
    const folder = await resolveBackupRootFolder(authRes.accessToken);
    cloudFolderIdRef.current = folder.id;
    setCloudFolderName(folder.name);

    const existing = await findDriveBackupFile(authRes.accessToken, folder.id);
    if (!existing) {
      cloudBackupFileIdRef.current = null;
      setCloudBackupFileId(null);
      return null;
    }
    cloudBackupFileIdRef.current = existing.id;
    setCloudBackupFileId(existing.id);
    return downloadDriveBackup(authRes.accessToken, existing.id);
  };

  const handleConfirmRestoreFromDrive = (payload: CloudBackupPayload) => {
    hasInitialCloudCheckRef.current = true;
    setSyncConflict(null);
    setConflictModalOpen(false);
    applyDriveRestore(payload, payload.updatedAt);
    setCloudStatus('synced');
    showToast('Workspace restaurado com sucesso.');
  };

  const handleImportBackupPayload = (payload: CloudBackupPayload, sourceLabel: string) => {
    applyDriveRestore(payload, payload.updatedAt);
    if (hasLiveGoogleToken) {
      hasInitialCloudCheckRef.current = true;
    }
    setSyncConflict(null);
    setConflictModalOpen(false);
    showToast(sourceLabel);
  };

  const handleListDriveSnapshots = async (): Promise<DriveFile[]> => {
    const token = await getAccessToken();
    if (!token) return [];
    if (!cloudFolderIdRef.current) {
      const folder = await resolveBackupRootFolder(token);
      cloudFolderIdRef.current = folder.id;
      setCloudFolderName(folder.name);
    }
    return listDriveBackupSnapshots(token, cloudFolderIdRef.current);
  };

  const handleDownloadDriveSnapshot = async (fileId: string): Promise<CloudBackupPayload> => {
    const authRes = await ensureAccessTokenInteractive();
    if (!authRes) {
      throw new Error('Conecte sua conta Google para baixar versões do Drive.');
    }
    return downloadDriveBackup(authRes.accessToken, fileId);
  };

  const handleResolveConflictMerge = async () => {
    if (!syncConflict) return;
    setIsResolvingConflict(true);
    setConflictResolveError(null);
    try {
      const authRes = await ensureAccessTokenInteractive();
      if (!authRes) {
        throw new Error('Conecte sua conta Google para concluir a mesclagem no Drive.');
      }
      saveLocalBackupSnapshot(
        syncConflict.localPayload,
        'pre_merge',
        'Snapshot local antes da mesclagem'
      );
      await createDriveVersionedSnapshot(
        authRes.accessToken,
        syncConflict.remotePayload,
        cloudFolderIdRef.current
      ).catch(() => undefined);

      const mergedPayload = syncConflict.mergePreview.merged;
      applyDriveRestore(mergedPayload, mergedPayload.updatedAt);
      hasInitialCloudCheckRef.current = true;
      await uploadBackupNow(authRes.accessToken, {
        forceSnapshot: true,
        payloadOverride: mergedPayload,
      });

      setSyncConflict(null);
      setConflictModalOpen(false);
      showToast('Conflito resolvido: alterações locais e do Drive foram mescladas por item.');
    } catch (err) {
      setConflictResolveError(
        err instanceof Error ? err.message : 'Falha ao aplicar mesclagem no Google Drive.'
      );
    } finally {
      setIsResolvingConflict(false);
    }
  };

  const handleResolveConflictUseRemote = async () => {
    if (!syncConflict) return;
    setIsResolvingConflict(true);
    setConflictResolveError(null);
    try {
      saveLocalBackupSnapshot(
        syncConflict.localPayload,
        'pre_restore',
        'Snapshot local antes de usar versão do Drive'
      );
      hasInitialCloudCheckRef.current = true;
      applyDriveRestore(
        syncConflict.remotePayload,
        syncConflict.remoteModifiedTime || syncConflict.remotePayload.updatedAt
      );
      setSyncConflict(null);
      setConflictModalOpen(false);
      setCloudStatus('synced');
      showToast('Versão do Google Drive aplicada (backup local salvo como snapshot).');
    } catch (err) {
      setConflictResolveError(
        err instanceof Error ? err.message : 'Falha ao aplicar versão do Google Drive.'
      );
    } finally {
      setIsResolvingConflict(false);
    }
  };

  const handleResolveConflictKeepLocal = async () => {
    if (!syncConflict) return;
    setIsResolvingConflict(true);
    setConflictResolveError(null);
    try {
      const authRes = await ensureAccessTokenInteractive();
      if (!authRes) {
        throw new Error('Conecte sua conta Google para enviar a versão local para o Drive.');
      }
      await createDriveVersionedSnapshot(
        authRes.accessToken,
        syncConflict.remotePayload,
        cloudFolderIdRef.current
      ).catch(() => undefined);

      hasInitialCloudCheckRef.current = true;
      writeLocalUpdatedAtMs(Date.now());
      await uploadBackupNow(authRes.accessToken, { forceSnapshot: true });
      setSyncConflict(null);
      setConflictModalOpen(false);
      showToast('Versão local mantida e enviada ao Drive (versão anterior salva no histórico).');
    } catch (err) {
      setConflictResolveError(
        err instanceof Error ? err.message : 'Falha ao enviar versão local para o Drive.'
      );
    } finally {
      setIsResolvingConflict(false);
    }
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const getModeSeconds = (mode: TimerMode) => {
    if (mode === 'focus') return state.settings.focusMinutes * 60;
    if (mode === 'shortBreak') return state.settings.shortBreakMinutes * 60;
    return state.settings.longBreakMinutes * 60;
  };

  // Ensure selectedSubjectId remains valid if subjects change
  useEffect(() => {
    if (!state.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(state.subjects[0]?.id ?? '');
    }
  }, [state.subjects, selectedSubjectId]);

  // Sync timer duration when settings change while paused at full time
  useEffect(() => {
    if (!isRunning) {
      setSecondsLeft(getModeSeconds(timerMode));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.settings.focusMinutes, state.settings.shortBreakMinutes, state.settings.longBreakMinutes]);

  const finishCycle = (elapsedMinutes?: number) => {
    setIsRunning(false);
    if (state.settings.soundEnabled) {
      playChime();
    }

    if (timerMode === 'focus') {
      const mins = elapsedMinutes ?? state.settings.focusMinutes;
      if (mins >= 1) {
        const targetSubjId = selectedSubjectId || state.subjects[0]?.id || '';
        const targetSubj = state.subjects.find((s) => s.id === targetSubjId) ?? state.subjects[0];
        logFocusSession(
          targetSubjId,
          mins,
          selectedTaskId || undefined,
          sessionNote || undefined
        );
        if (targetSubj) {
          const deckIds = new Set(
            state.decks.filter((d) => d.subjectId === targetSubj.id).map((d) => d.id)
          );
          addChalkboardEntry(
            studySessionToChalkboardDraft({
              subjectId: targetSubj.id,
              subjectName: targetSubj.name,
              minutes: mins,
              origin: 'estudo',
              sourceLabel: `Timer de Foco (${mins} min)`,
              sessionNote: sessionNote || undefined,
              relatedNotes: state.notes.filter((n) => n.subjectId === targetSubj.id).slice(0, 3),
              sampleCards: state.cards.filter((c) => deckIds.has(c.deckId)).slice(0, 4),
            })
          );
        }
        showToast(`Sessão de ${mins} minutos registrada e anotada no Caderno.`);
      }
      setTimerMode('shortBreak');
      setSecondsLeft(state.settings.shortBreakMinutes * 60);
    } else {
      showToast('Pausa concluída. Pronto para retomar o foco.');
      setTimerMode('focus');
      setSecondsLeft(state.settings.focusMinutes * 60);
    }
  };

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          // Defer finishCycle outside state updater
          window.setTimeout(() => finishCycle(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, timerMode, selectedSubjectId, selectedTaskId, sessionNote, state.settings]);

  // Update browser tab title when timer is active
  useEffect(() => {
    if (isRunning) {
      const label = timerMode === 'focus' ? 'Foco' : 'Pausa';
      document.title = `${formatMmSs(secondsLeft)} (${label}) — Caderno`;
    } else {
      document.title = 'Caderno — Workspace de Estudos';
    }
  }, [isRunning, secondsLeft, timerMode]);

  const handleSwitchMode = (nextMode: TimerMode) => {
    setIsRunning(false);
    setTimerMode(nextMode);
    setSecondsLeft(getModeSeconds(nextMode));
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    setSecondsLeft(getModeSeconds(timerMode));
  };

  const handleCompleteEarly = () => {
    const total = getModeSeconds(timerMode);
    const elapsedMins = Math.max(1, Math.round((total - secondsLeft) / 60));
    finishCycle(elapsedMins);
  };

  const handleStartQuickReview = (deckId?: string) => {
    setQuickReviewDeckId(deckId ?? 'ALL_DUE');
    setActiveSection('flashcards');
  };

  const handleFocusTask = (task: StudyTask) => {
    setSelectedSubjectId(task.subjectId);
    setSelectedTaskId(task.id);
    setSessionNote(task.title);
    setTimerMode('focus');
    setSecondsLeft(state.settings.focusMinutes * 60);
    setIsRunning(true);
    setActiveSection('pomodoro');
  };

  const handleImportDriveNote = (subjectId: string, title: string, content: string) => {
    const created = addNote(subjectId, title);
    updateNote(created.id, { content });
    setSelectedNoteId(created.id);
    setActiveSection('notes');
    showToast(`Material "${title}" importado para Anotações.`);
  };

  const handleCreateTaskFromDrive = (subjectId: string, fileName: string) => {
    const d = new Date();
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    addTask({
      subjectId,
      title: `Estudar material: ${fileName}`,
      dueDate: todayYmd,
      priority: 'medium',
      estimatedMinutes: 30,
    });
    showToast(`Tarefa criada para "${fileName}".`);
  };

  const handleFocusDriveFile = (subjectId: string, fileName: string) => {
    setSelectedSubjectId(subjectId);
    setSelectedTaskId('');
    setSessionNote(`Estudando: ${fileName}`);
    setTimerMode('focus');
    setSecondsLeft(state.settings.focusMinutes * 60);
    setIsRunning(true);
    setActiveSection('pomodoro');
  };

  const dueCardsCount = state.cards.filter((c) => isCardDue(c)).length;
  const pendingTasksCount = state.tasks.filter((t) => !t.completed).length;
  const activeWeakPointsCount = (state.weakPoints ?? []).filter((w) => w.severity !== 'resolved').length;
  const uncopiedCadernoCount = (state.chalkboardEntries ?? []).filter(
    (entry) => !entry.copiedToPhysicalNotebook
  ).length;
  const gamificationSummary = computeGamification(state, new Date(clockTick), inactivityConfig);
  const inactivityStatus = computeInactivityStatus(
    state,
    inactivityConfig,
    new Date(clockTick)
  );

  // Persist inactivity alert config
  useEffect(() => {
    safeWriteLocalStorage(INACTIVITY_CONFIG_STORAGE_KEY, JSON.stringify(inactivityConfig));
  }, [inactivityConfig]);

  // Minute tick to keep inactivity duration & 12x36 shift window fresh
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  // Detect newly unlocked achievements and trigger animated game-trophy toast
  useEffect(() => {
    if (suppressAchievementToastRef.current) {
      suppressAchievementToastRef.current = false;
      return;
    }

    const seen = seenUnlockedIdsRef.current ?? new Set<string>();
    const newlyUnlocked = gamificationSummary.achievements.filter(
      (ach) => ach.unlocked && !seen.has(ach.id)
    );

    if (newlyUnlocked.length > 0) {
      newlyUnlocked.forEach((ach) => seen.add(ach.id));
      seenUnlockedIdsRef.current = seen;
      saveSeenUnlockedAchievements(seen);

      if (state.settings.soundEnabled) {
        playChime();
      }
      setAchievementQueue((prev) => [...prev, ...newlyUnlocked]);
    }
  }, [gamificationSummary.achievements, state.settings.soundEnabled]);

  const schedulePreventiveCalendarReminder = useCallback(
    async (interactive: boolean) => {
      const obtainToken = async (forceConsent = false): Promise<string> => {
        if (forceConsent) {
          const res = await googleSignIn({ forceConsent: true });
          if (!res) throw new Error('Autorização cancelada.');
          return res.accessToken;
        }
        if (interactive) {
          const res = await ensureAccessTokenInteractive();
          if (!res) {
            throw new Error('Conecte sua conta Google para agendar o lembrete preventivo.');
          }
          return res.accessToken;
        }
        const existing = await getAccessToken();
        if (!existing) throw new Error('Token Google indisponível.');
        return existing;
      };

      const createWithToken = async (token: string) => {
        const eventInput = buildPreventiveCalendarReminderInput(
          inactivityStatus,
          inactivityConfig
        );
        return createCalendarEvent(token, 'primary', eventInput);
      };

      let token = await obtainToken(false);
      let createdEvent;
      try {
        createdEvent = await createWithToken(token);
      } catch (err) {
        if (interactive && err instanceof CalendarAuthError && err.needsConsent) {
          token = await obtainToken(true);
          createdEvent = await createWithToken(token);
        } else {
          throw err;
        }
      }

      const nowIso = new Date().toISOString();
      setInactivityConfig((prev) => ({
        ...prev,
        lastAlertSentAt: nowIso,
        lastAlertForActivityAt: inactivityStatus.lastActivityAt ?? nowIso,
        lastCalendarEventLink: createdEvent.htmlLink,
      }));
    },
    [inactivityConfig, inactivityStatus]
  );

  // Automatic preventive scheduling when inactivity > threshold and user previously opted in via modal
  useEffect(() => {
    if (
      !hasLiveGoogleToken ||
      !inactivityStatus.shouldTriggerAutoAlert ||
      isAutoInactivityInFlightRef.current
    ) {
      return;
    }

    isAutoInactivityInFlightRef.current = true;
    void schedulePreventiveCalendarReminder(false)
      .then(() => {
        showToast('Bloco preventivo agendado no Google Calendar fora do plantão.');
      })
      .catch(() => {
        // Silent fallback when background token lacks consent or expired; user sees status in Gamificação
      })
      .finally(() => {
        isAutoInactivityInFlightRef.current = false;
      });
  }, [
    hasLiveGoogleToken,
    inactivityStatus.shouldTriggerAutoAlert,
    schedulePreventiveCalendarReminder,
    showToast,
  ]);

  const handleConfirmInactivityModal = async () => {
    if (!inactivityModalMode) return;
    setInactivityModalError(null);

    if (inactivityModalMode === 'enable_auto') {
      setIsSendingInactivityAlert(true);
      try {
        await schedulePreventiveCalendarReminder(true);
        setInactivityConfig((prev) => ({
          ...prev,
          enabled: true,
        }));
        setInactivityModalMode(null);
        showToast(
          'Lembretes preventivos ativados e próximo bloco agendado no Google Calendar.'
        );
      } catch (err) {
        setInactivityModalError(
          err instanceof Error
            ? err.message
            : 'Não foi possível ativar os lembretes preventivos no Google Calendar.'
        );
      } finally {
        setIsSendingInactivityAlert(false);
      }
      return;
    }

    // dispatch_now
    setIsSendingInactivityAlert(true);
    try {
      await schedulePreventiveCalendarReminder(true);
      setInactivityModalMode(null);
      showToast('Bloco preventivo agendado no Google Calendar com notificações ativas.');
    } catch (err) {
      setInactivityModalError(
        err instanceof Error ? err.message : 'Falha ao agendar lembrete no Google Calendar.'
      );
    } finally {
      setIsSendingInactivityAlert(false);
    }
  };

  const handleStartQuickGoalFocus = (minutes = 15) => {
    setIsRunning(false);
    setTimerMode('focus');
    setSecondsLeft(minutes * 60);
    setSessionNote('Meta rápida para manter sequência de estudos');
    setIsRunning(true);
    setActiveSection('pomodoro');
  };
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const handleConnectGoogleFromToday = useCallback(async () => {
    const authRes = await ensureAccessTokenInteractive();
    if (!authRes) {
      throw new Error('Conexão com a conta Google cancelada.');
    }
    setHasLiveGoogleToken(true);
  }, []);

  const handlePracticeWeakPointFromToday = useCallback(
    (topic: string, subjectId?: string) => {
      setTutorPromptRequest({
        id: `today-weak-${Date.now().toString(36)}`,
        prompt: topic
          ? `Quero reforçar este ponto fraco agora com explicação objetiva e 2 questões situacionais comentadas: ${topic}`
          : 'Quero praticar meu ponto fraco prioritário com diagnóstico e questões guiadas.',
        subjectId,
      });
      setActiveSection('tutor');
    },
    []
  );

  const targetLabel = getTargetSummaryLabel(tutorTarget);
  const currentMeta =
    activeSection === 'tutor'
      ? {
          title:
            tutorTarget.mode === 'concurso'
              ? `Professor para Concurso · ${targetLabel}`
              : tutorTarget.mode === 'certificacao'
                ? `Professor · ${targetLabel}`
                : 'Professor Particular · Estudo Geral',
          subtitle:
            tutorTarget.mode === 'concurso'
              ? `Modo Concurso ativo — preparação direcionada para ${targetLabel}`
              : tutorTarget.mode === 'certificacao'
                ? `Modo Certificação ativo — foco nos domínios e cenários do exame ${targetLabel}`
                : 'Modo Estudo Geral — acompanhando as matérias do seu workspace',
        }
      : SECTION_META[activeSection];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-blue-600 focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Ir para o conteúdo principal
      </a>
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        dueCardsCount={dueCardsCount}
        pendingTasksCount={pendingTasksCount}
        activeWeakPointsCount={activeWeakPointsCount}
        uncopiedCadernoCount={uncopiedCadernoCount}
        mockExamsCount={state.mockExamAttempts?.length ?? 0}
        userLevel={gamificationSummary.level}
        subjects={state.subjects}
        theme={state.settings.theme}
        onToggleTheme={() =>
          updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activePomodoroRunning={isRunning}
        pomodoroTimeText={formatMmSs(secondsLeft)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 py-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menu de navegação"
                className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  {currentMeta.title}
                </h1>
                <p className="hidden sm:block text-xs text-slate-600 dark:text-slate-400 truncate">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                aria-label="Abrir busca global (Ctrl+K)"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Buscar</span>
                <kbd className="hidden lg:inline font-mono text-[10px] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1">
                  Ctrl+K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (cloudStatus === 'conflict' && syncConflict) {
                    setConflictModalOpen(true);
                  } else if (cloudStatus === 'needs_auth' || cloudStatus === 'idle') {
                    void handleConnectCloudDrive().catch(() => setSettingsOpen(true));
                  } else {
                    setSettingsOpen(true);
                  }
                }}
                title={
                  cloudStatus === 'conflict'
                    ? 'Conflito de sincronização detectado. Clique para escolher ou mesclar alterações.'
                    : cloudReconnectSeconds !== null
                      ? `Google Drive desconectado. Tentando sincronizar automaticamente em ${cloudReconnectSeconds}s.`
                      : cloudError ||
                        (cloudLastSyncedAt
                          ? `Última sincronização: ${new Date(cloudLastSyncedAt).toLocaleString('pt-BR')}`
                          : 'Gerenciar backup e sincronização com Google Drive')
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  cloudStatus === 'synced'
                    ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                    : cloudStatus === 'conflict'
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60'
                      : cloudStatus === 'syncing' || cloudStatus === 'restoring'
                        ? 'border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                        : cloudStatus === 'error'
                          ? 'border-red-200 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100/70'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cloudStatus === 'syncing' || cloudStatus === 'restoring' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                ) : cloudStatus === 'conflict' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                ) : cloudStatus === 'needs_auth' || cloudStatus === 'error' || cloudStatus === 'idle' ? (
                  <CloudOff className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Cloud className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {cloudStatus === 'synced' && 'Nuvem: Sincronizado com Drive'}
                  {cloudStatus === 'conflict' && 'Nuvem: Conflito — resolver'}
                  {cloudStatus === 'syncing' && 'Sincronizando...'}
                  {cloudStatus === 'restoring' && 'Restaurando do Drive...'}
                  {cloudStatus === 'needs_auth' &&
                    (cloudReconnectSeconds !== null
                      ? `Nuvem: Reconectando em ${cloudReconnectSeconds}s...`
                      : 'Nuvem: Conectar Drive')}
                  {cloudStatus === 'error' &&
                    (cloudReconnectSeconds !== null
                      ? `Nuvem: Tentando sincronizar em ${cloudReconnectSeconds}s...`
                      : 'Nuvem: Erro ao sincronizar')}
                  {cloudStatus === 'idle' && 'Nuvem: Conectar Drive'}
                </span>
                <span className="sm:hidden">
                  {cloudStatus === 'synced' && 'Sincronizado'}
                  {cloudStatus === 'conflict' && 'Conflito'}
                  {cloudStatus === 'syncing' && 'Sincronizando...'}
                  {cloudStatus === 'restoring' && 'Restaurando...'}
                  {(cloudStatus === 'needs_auth' || cloudStatus === 'idle') &&
                    (cloudReconnectSeconds !== null ? `Sync ${cloudReconnectSeconds}s` : 'Conectar Drive')}
                  {cloudStatus === 'error' &&
                    (cloudReconnectSeconds !== null ? `Sync ${cloudReconnectSeconds}s` : 'Erro Drive')}
                </span>
              </button>

              {activeSection !== 'pomodoro' ? (
                <button
                  type="button"
                  onClick={() => setActiveSection('pomodoro')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{isRunning ? `Foco ${formatMmSs(secondsLeft)}` : 'Iniciar foco'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSection('overview')}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Voltar ao painel
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-8 py-6 sm:py-8 focus:outline-none">
          <div className="max-w-6xl mx-auto">
            {storageNotice && !storageError && (
              <div
                role="status"
                className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-semibold">Armazenamento local otimizado automaticamente</p>
                  <p className="text-xs opacity-90">{storageNotice}</p>
                </div>
                <button
                  type="button"
                  onClick={dismissStorageNotice}
                  aria-label="Fechar aviso de compactação"
                  className="p-1 rounded-md hover:bg-blue-200/60 dark:hover:bg-blue-900/50 transition-colors shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {storageError && (
              <div
                role="alert"
                className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Atenção: limite de armazenamento local</p>
                    <p className="text-xs opacity-90">{storageError}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors whitespace-nowrap"
                  >
                    Abrir backup Drive
                  </button>
                  <button
                    type="button"
                    onClick={dismissStorageError}
                    aria-label="Fechar aviso de armazenamento"
                    className="p-1 rounded-md hover:bg-amber-200/60 dark:hover:bg-amber-900/50 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            {activeSection === 'overview' && (
              <OverviewView
                state={state}
                hasLiveGoogleToken={hasLiveGoogleToken}
                inactivityConfig={inactivityConfig}
                inactivityStatus={inactivityStatus}
                currentStreak={gamificationSummary.currentStreak}
                streakProtectionReason={gamificationSummary.streakProtectionReason}
                onConnectGoogle={handleConnectGoogleFromToday}
                onNavigate={setActiveSection}
                onStartQuickReview={handleStartQuickReview}
                onToggleTask={toggleTask}
                onFocusTask={handleFocusTask}
                onPracticeWeakPoint={handlePracticeWeakPointFromToday}
                onDisableInactivityAlert={() => {
                  setInactivityConfig((prev) => ({
                    ...prev,
                    inactivityAlertsEnabled: false,
                    enabled: false,
                  }));
                  showToast('Alerta de inatividade 24h desativado.');
                }}
              />
            )}

            {activeSection === 'tutor' && (
              <TutorView
                state={state}
                tutorTarget={tutorTarget}
                onChangeTutorTarget={setTutorTarget}
                onUpsertWeakPoints={upsertWeakPoints}
                onResolveWeakPoint={resolveWeakPoint}
                onDeleteWeakPoint={deleteWeakPoint}
                onAppendMessages={appendTutorMessages}
                onClearMessages={clearTutorMessages}
                onAnswerGuidedQuestion={answerTutorGuidedQuestion}
                onMarkQuestionDoubt={markTutorQuestionDoubt}
                onMarkTrapSaved={markTutorTrapSaved}
                onRecordQuestionOutcome={recordQuestionOutcome}
                onSaveFlashcard={(msgId, subjId, card) => {
                  saveTutorSuggestedFlashcard(msgId, subjId, card);
                  showToast('Flashcard salvo no baralho para revisão.');
                }}
                onSavePostErrorRemediation={(params) => {
                  savePostErrorRemediation(params);
                  showToast('Erro fixado em 1 clique: Flashcard de reforço + Lousa no Caderno!');
                }}
                onSaveExplanationNote={(subjectId, title, cues, content, summary) => {
                  const created = addStructuredNote(subjectId, title, cues, content, summary);
                  setSelectedNoteId(created.id);
                  showToast(`Explicação "${title}" salva em Anotações.`);
                }}
                onReviewCard={reviewCard}
                onApplyTrf3Subjects={(area) => {
                  const plans = getTrf3SubjectPlans(area);
                  applyGeneratedSubjects(plans, 'merge');
                  showToast(
                    `Matérias do edital TRF-3 Técnico (${area === 'ti' ? 'Apoio Especializado TI' : 'Área Administrativa'}) adicionadas ao workspace.`
                  );
                }}
                onCreateSubject={(name, customColor) => {
                  const palette = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0284C7'];
                  const color = customColor || palette[state.subjects.length % palette.length];
                  const created = addSubject(name, color);
                  showToast(`Matéria "${created.name}" criada e selecionada.`);
                  return created;
                }}
                onCreateChalkboardEntry={(draft) => {
                  const created = addChalkboardEntry(draft);
                  showToast(
                    `Lousa "${created.title}" adicionada em sequência ao Caderno.`
                  );
                  return created;
                }}
                onOpenCaderno={() => setActiveSection('caderno')}
                onUpdateWeakPointRootCause={updateWeakPointRootCause}
                pendingPromptRequest={tutorPromptRequest}
                onConsumePendingPrompt={() => setTutorPromptRequest(null)}
                onOpenSimulado={() => setActiveSection('simulado')}
              />
            )}

            {activeSection === 'simulado' && (
              <MockExamView
                state={state}
                tutorTarget={tutorTarget}
                onSaveMockExamAttempt={saveMockExamAttempt}
                onDeleteMockExamAttempt={deleteMockExamAttempt}
                onRecordQuestionOutcome={recordQuestionOutcome}
                onSaveReviewedFlashcards={saveReviewedFlashcardsBatch}
                onNavigateToTutorWithPrompt={(prompt, subjectId) => {
                  setTutorPromptRequest({
                    id: `sim-prompt-${Date.now().toString(36)}`,
                    prompt,
                    subjectId,
                  });
                  setActiveSection('tutor');
                }}
                onShowToast={showToast}
              />
            )}

            {activeSection === 'caderno' && (
              <CadernoView
                state={state}
                tutorTarget={tutorTarget}
                onAddChalkboardEntry={(draft) => {
                  const created = addChalkboardEntry(draft);
                  showToast(`Anotação "${created.title}" escrita no quadro.`);
                  return created;
                }}
                onToggleCopied={toggleChalkboardCopied}
                onDeleteEntry={deleteChalkboardEntry}
                onNavigateToTutor={() => setActiveSection('tutor')}
              />
            )}

            {activeSection === 'materials' && (
              <DriveMaterialsView
                subjects={state.subjects}
                onImportToNote={handleImportDriveNote}
                onCreateTaskFromFile={handleCreateTaskFromDrive}
                onStartFocusOnFile={handleFocusDriveFile}
                onSyncDriveMaterials={autoSyncDriveMaterials}
                cloudReconnectSeconds={cloudReconnectSeconds}
              />
            )}

            {activeSection === 'classroom' && (
              <ClassroomView
                subjects={state.subjects}
                onImportToNote={(subjectId, title, cues, content, summary) => {
                  const created = addStructuredNote(subjectId, title, cues, content, summary);
                  setSelectedNoteId(created.id);
                  setActiveSection('notes');
                  showToast(`"${title}" importado para Anotações.`);
                }}
                onCreateTask={(subjectId, title, dueDate) => {
                  const d = new Date();
                  const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  addTask({
                    subjectId,
                    title,
                    dueDate: dueDate || todayYmd,
                    priority: 'medium',
                    estimatedMinutes: 30,
                  });
                  showToast(`Tarefa "${title}" adicionada ao Planejamento.`);
                }}
                onStartFocus={(subjectId, label) => {
                  handleFocusDriveFile(subjectId, label);
                }}
                onSyncCoursesToSubjects={(courses) => {
                  const palette = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0284C7'];
                  const plans = courses.map((course, idx) => ({
                    name: course.name,
                    color: palette[idx % palette.length],
                    sourceFiles: [],
                    note: {
                      title: `Visão geral: ${course.name}`,
                      cues: [course.section ? `Turma: ${course.section}` : '', course.room ? `Sala: ${course.room}` : '']
                        .filter(Boolean)
                        .join('\n'),
                      content: course.description || `Matéria sincronizada a partir da turma "${course.name}" no Google Classroom.`,
                      summary: `Turma importada do Google Classroom.`,
                    },
                    flashcards: [],
                    tasks: [],
                  }));
                  if (plans.length > 0) {
                    applyGeneratedSubjects(plans, 'merge');
                    showToast(
                      `${plans.length} ${plans.length === 1 ? 'turma sincronizada' : 'turmas sincronizadas'} com suas matérias.`
                    );
                  }
                }}
              />
            )}

            {activeSection === 'calendar' && (
              <CalendarView
                subjects={state.subjects}
                tasks={state.tasks}
                prefillDraft={calendarPrefill}
                onConsumePrefill={() => setCalendarPrefill(null)}
                onCreateTask={(subjectId, title, dueDate) => {
                  const d = new Date();
                  const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  addTask({
                    subjectId,
                    title,
                    dueDate: dueDate || todayYmd,
                    priority: 'medium',
                    estimatedMinutes: 30,
                  });
                  showToast(`Tarefa "${title}" adicionada ao Planejamento.`);
                }}
                onStartFocus={(subjectId, label) => {
                  handleFocusDriveFile(subjectId, label);
                }}
              />
            )}

            {activeSection === 'references' && (
              <ReferencesView
                state={state}
                onNavigate={setActiveSection}
                onMergeResearchCache={mergeResearchCache}
                onSaveUpdateToNote={(upd) => {
                  const content = [
                    upd.whatChanged ? `O que mudou / atualização:\n${upd.whatChanged}` : '',
                    upd.content,
                    upd.sourceUrl
                      ? `\nFonte oficial: ${upd.sourceTitle || upd.sourceUrl}\n${upd.sourceUrl}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join('\n\n');
                  const created = addStructuredNote(
                    upd.baseSubjectId,
                    `Atualização: ${upd.title}`,
                    upd.cues,
                    content,
                    upd.summary
                  );
                  setSelectedNoteId(created.id);
                  showToast(`Atualização "${upd.title}" salva em Anotações.`);
                }}
                onCreateUpdateTask={(subjectId, title) => {
                  const d = new Date();
                  const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  addTask({
                    subjectId,
                    title,
                    dueDate: todayYmd,
                    priority: 'medium',
                    estimatedMinutes: 30,
                  });
                  showToast('Tarefa de atualização adicionada ao planejamento.');
                }}
                onAddRelatedSubject={(rel) => {
                  createSubjectFromResearch(rel);
                  showToast(`Matéria "${rel.title}" adicionada ao workspace.`);
                }}
                onCreateRelatedTask={(subjectId, title, estimatedMinutes, priority) => {
                  const d = new Date();
                  const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  addTask({
                    subjectId,
                    title,
                    dueDate: todayYmd,
                    priority,
                    estimatedMinutes,
                  });
                  showToast('Tarefa criada no planejamento.');
                }}
              />
            )}

            {activeSection === 'flashcards' && (
              <FlashcardsView
                subjects={state.subjects}
                decks={state.decks}
                cards={state.cards}
                initialReviewDeckId={quickReviewDeckId}
                onClearInitialReview={() => setQuickReviewDeckId(null)}
                onAddDeck={addDeck}
                onDeleteDeck={deleteDeck}
                onAddCard={addCard}
                onUpdateCard={updateCard}
                onDeleteCard={deleteCard}
                onReviewCard={reviewCard}
              />
            )}

            {activeSection === 'pomodoro' && (
              <PomodoroView
                mode={timerMode}
                secondsLeft={secondsLeft}
                totalSeconds={getModeSeconds(timerMode)}
                isRunning={isRunning}
                selectedSubjectId={selectedSubjectId}
                selectedTaskId={selectedTaskId}
                sessionNote={sessionNote}
                soundEnabled={state.settings.soundEnabled}
                subjects={state.subjects}
                tasks={state.tasks}
                sessions={state.sessions}
                onSwitchMode={handleSwitchMode}
                onToggleRun={() => setIsRunning((prev) => !prev)}
                onReset={handleResetTimer}
                onCompleteEarly={handleCompleteEarly}
                onChangeSubject={setSelectedSubjectId}
                onChangeTask={setSelectedTaskId}
                onChangeNote={setSessionNote}
                onToggleSound={() => updateSettings({ soundEnabled: !state.settings.soundEnabled })}
                onLogManualSession={(subjId, mins, note) => {
                  logFocusSession(subjId, mins, undefined, note);
                  const targetSubj = state.subjects.find((s) => s.id === subjId);
                  if (targetSubj) {
                    const deckIds = new Set(
                      state.decks.filter((d) => d.subjectId === targetSubj.id).map((d) => d.id)
                    );
                    addChalkboardEntry(
                      studySessionToChalkboardDraft({
                        subjectId: targetSubj.id,
                        subjectName: targetSubj.name,
                        minutes: mins,
                        origin: 'estudo',
                        sourceLabel: `Sessão manual (${mins} min)`,
                        sessionNote: note || undefined,
                        relatedNotes: state.notes
                          .filter((n) => n.subjectId === targetSubj.id)
                          .slice(0, 3),
                        sampleCards: state.cards
                          .filter((c) => deckIds.has(c.deckId))
                          .slice(0, 4),
                      })
                    );
                  }
                  showToast(`Sessão de ${mins} minutos adicionada e anotada no Caderno.`);
                }}
                onDeleteSession={deleteSession}
              />
            )}

            {activeSection === 'notes' && (
              <NotesView
                subjects={state.subjects}
                notes={state.notes}
                decks={state.decks}
                selectedNoteId={selectedNoteId}
                onSelectNote={setSelectedNoteId}
                onAddNote={addNote}
                onUpdateNote={updateNote}
                onDeleteNote={deleteNote}
                onSaveReviewedFlashcards={saveReviewedFlashcardsBatch}
                onDeepDiveInTutor={(note) => {
                  const subjName =
                    state.subjects.find((s) => s.id === note.subjectId)?.name ?? 'Matéria';
                  const snippet = [note.cues, note.summary, note.content]
                    .filter((v) => v && v.trim())
                    .join('\n')
                    .slice(0, 700);
                  setTutorPromptRequest({
                    id: `note-tutor-${Date.now().toString(36)}`,
                    subjectId: note.subjectId,
                    prompt: `Aprofunde comigo esta anotação Cornell de ${subjName} ("${note.title || 'Sem título'}") com 2 questões práticas e pontos de pegadinha:\n\n${snippet}`,
                  });
                  setActiveSection('tutor');
                }}
                onShowToast={showToast}
              />
            )}

            {activeSection === 'planner' && (
              <PlannerView
                subjects={state.subjects}
                tasks={state.tasks}
                tutorTarget={tutorTarget}
                onAddTask={addTask}
                onToggleTask={toggleTask}
                onDeleteTask={deleteTask}
                onFocusTask={handleFocusTask}
                onScheduleInCalendar={(task) => {
                  setCalendarPrefill({
                    title: task.title,
                    subjectId: task.subjectId,
                    date: task.dueDate,
                    durationMinutes: task.estimatedMinutes,
                  });
                  setActiveSection('calendar');
                }}
                onCreateSubject={(name, customColor) => {
                  const palette = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0284C7'];
                  const color = customColor || palette[state.subjects.length % palette.length];
                  const created = addSubject(name, color);
                  showToast(`Matéria "${created.name}" criada na ordem da trilha.`);
                  return created;
                }}
              />
            )}

            {activeSection === 'gamification' && (
              <GamificationView
                state={state}
                onNavigate={setActiveSection}
                inactivityConfig={inactivityConfig}
                inactivityStatus={inactivityStatus}
                onUpdateInactivityConfig={(patch) =>
                  setInactivityConfig((prev) => normalizeInactivityConfig({ ...prev, ...patch }))
                }
                onRequestEnableAutoAlert={() => {
                  setInactivityModalError(null);
                  setInactivityModalMode('enable_auto');
                }}
                onDisableAutoAlert={() => {
                  setInactivityConfig((prev) => ({ ...prev, enabled: false }));
                  showToast('Agendamento automático preventivo pausado.');
                }}
                onRequestDispatchAlertNow={() => {
                  setInactivityModalError(null);
                  setInactivityModalMode('dispatch_now');
                }}
                onPreviewAchievementToast={(ach) => {
                  if (state.settings.soundEnabled) {
                    playChime();
                  }
                  setAchievementQueue((prev) => [...prev, ach]);
                }}
                onStartQuickFocus={handleStartQuickGoalFocus}
                onStartQuickFlashcards={() => handleStartQuickReview('ALL_DUE')}
                onShowToast={showToast}
                googleConnected={hasLiveGoogleToken}
              />
            )}
          </div>
        </main>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        state={state}
        tutorTarget={tutorTarget}
        inactivityConfig={inactivityConfig}
        onUpdateSettings={updateSettings}
        onAddSubject={addSubject}
        onDeleteSubject={deleteSubject}
        onClearAll={clearAllData}
        onImportBackupPayload={handleImportBackupPayload}
        cloudStatus={cloudStatus}
        cloudLastSyncedAt={cloudLastSyncedAt}
        cloudFolderName={cloudFolderName}
        cloudBackupExists={Boolean(cloudBackupFileId)}
        cloudError={cloudError}
        cloudReconnectSeconds={cloudReconnectSeconds}
        onConnectCloudDrive={handleConnectCloudDrive}
        onManualBackupToDrive={handleManualBackupToDrive}
        onPreviewRestoreFromDrive={handlePreviewRestoreFromDrive}
        onConfirmRestoreFromDrive={handleConfirmRestoreFromDrive}
        onOpenConflictModal={() => setConflictModalOpen(true)}
        onListDriveSnapshots={handleListDriveSnapshots}
        onDownloadDriveSnapshot={handleDownloadDriveSnapshot}
        onCompactLocalCaches={compactLocalCaches}
      />

      <SyncConflictModal
        conflict={conflictModalOpen ? syncConflict : null}
        isResolving={isResolvingConflict}
        errorMessage={conflictResolveError}
        onResolveMerge={handleResolveConflictMerge}
        onResolveUseRemote={handleResolveConflictUseRemote}
        onResolveKeepLocal={handleResolveConflictKeepLocal}
        onDismissLater={() => setConflictModalOpen(false)}
      />

      <InactivityAlertModal
        mode={inactivityModalMode}
        config={inactivityConfig}
        status={inactivityStatus}
        isSubmitting={isSendingInactivityAlert}
        errorMessage={inactivityModalError}
        onToggleEmailOptIn={(enabled) =>
          setInactivityConfig((prev) => normalizeInactivityConfig({ ...prev, emailOptIn: enabled }))
        }
        onConfirm={() => void handleConfirmInactivityModal()}
        onCancel={() => {
          if (!isSendingInactivityAlert) {
            setInactivityModalMode(null);
            setInactivityModalError(null);
          }
        }}
      />

      <AchievementUnlockToast
        queue={achievementQueue}
        onDismissCurrent={() => setAchievementQueue((prev) => prev.slice(1))}
        onViewGamification={() => setActiveSection('gamification')}
      />

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        state={state}
        onSelectSubject={(subjectId) => {
          setSelectedSubjectId(subjectId);
          const firstNote = state.notes.find((n) => n.subjectId === subjectId);
          if (firstNote) {
            setSelectedNoteId(firstNote.id);
            setActiveSection('notes');
          } else {
            setActiveSection('planner');
          }
          const name = state.subjects.find((s) => s.id === subjectId)?.name ?? 'Matéria';
          showToast(`Matéria "${name}" selecionada.`);
        }}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          setActiveSection('notes');
        }}
        onSelectDeck={(deckId) => {
          setQuickReviewDeckId(deckId);
          setActiveSection('flashcards');
        }}
        onOpenReferences={() => setActiveSection('references')}
      />

      {toastMessage && achievementQueue.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2.5 rounded-lg shadow-md text-xs font-medium"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
