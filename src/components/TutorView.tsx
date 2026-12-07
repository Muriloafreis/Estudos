import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookmarkPlus,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Compass,
  ExternalLink,
  Eye,
  Globe,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  NotebookPen,
  PenTool,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  Target,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findMatchingOfficialDocs } from '../data/officialDocs';
import {
  findMatchingSubjectForCertification,
  findMicrosoftTrailStage,
  getCertificationActionPrompts,
  getTargetCacheKey,
  getTargetSummaryLabel,
  getTargetTopicSuggestions,
  MICROSOFT_SECURITY_TRAIL,
  MicrosoftTrailStage,
  OTHER_CERTIFICATION_PRESETS,
} from '../data/trf3Preset';
import {
  ChalkboardEntry,
  ChalkboardEntryDraft,
  CustomOfficialDocEntry,
  DetailedExplanationResult,
  DetailedRevisionResult,
  ErrorRootCause,
  ExplanationDepth,
  GroundSourceLink,
  ReviewRating,
  RevisionFocusMode,
  RevisionQuizItem,
  StudyState,
  Subject,
  Trf3TechnicianArea,
  TutorGuidedQuestion,
  TutorMessage,
  TutorMode,
  TutorSuggestedFlashcard,
  TutorTargetConfig,
  WeakPointRecord,
} from '../types/study';
import {
  CURATED_CONFUSABLE_SERVICE_PAIRS,
  ERROR_ROOT_CAUSE_META,
  extractExamCode,
  extractRecentCompaniesFromMessages,
  getAdaptiveGapSummary,
  getBlueprintCoverage,
  resolveAdaptiveCertKey,
} from '../utils/adaptiveStudy';
import {
  chatMessageToChalkboardDraft,
  explanationToChalkboardDraft,
  revisionToChalkboardDraft,
} from '../utils/chalkboard';
import {
  type DriveQuestionReference,
  isSc200StudyContext,
  toDriveQuestionRefPromptPayload,
} from '../utils/driveQuestionRef';
import { getDriveQuestionRefForExam } from '../utils/driveQuestionRefStorage';
import { readCustomOfficialDocs, saveCustomOfficialDocs } from '../utils/officialDocsStorage';
import { buildFollowUpScenarioPrompt } from '../utils/postErrorRemediation';
import { apiFetch } from '../utils/apiClient';
import {
  type ParsedApiQuotaInfo,
  parseApiRateLimitOrFallback,
} from '../utils/apiErrorHandling';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { isCardDue } from '../utils/sm2';
import { safeWriteLocalStorage } from '../utils/storageMigration';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { ApiQuotaNotice } from './ApiQuotaNotice';
import { SecurityBrainRefCard } from './SecurityBrainRefCard';

interface TutorViewProps {
  state: StudyState;
  tutorTarget: TutorTargetConfig;
  onChangeTutorTarget: (next: TutorTargetConfig) => void;
  onUpsertWeakPoints: (
    incoming: Array<{
      subjectId: string;
      topic: string;
      evidence: string;
      actionPlan: string;
      severity: 'high' | 'medium';
      rootCause?: ErrorRootCause;
    }>,
    replaceUnresolved?: boolean
  ) => void;
  onResolveWeakPoint: (weakPointId: string) => void;
  onDeleteWeakPoint: (weakPointId: string) => void;
  onUpdateWeakPointRootCause?: (weakPointId: string, rootCause: ErrorRootCause) => void;
  onAppendMessages: (msgs: TutorMessage[]) => void;
  onClearMessages: () => void;
  onAnswerGuidedQuestion: (messageId: string, optionIndex: number, questionIndex?: number) => void;
  onMarkQuestionDoubt: (messageId: string, questionIndex?: number) => void;
  onMarkTrapSaved: (messageId: string, questionIndex?: number) => void;
  onRecordQuestionOutcome: (params: {
    certCode: string;
    subjectId: string;
    domain: string;
    subtopic: string;
    isCorrect: boolean;
    withDoubt?: boolean;
    rootCause?: ErrorRootCause;
    company?: string;
    questionSummary?: string;
    goldenRule?: string;
    chosenOptionText?: string;
    correctOptionText?: string;
  }) => void;
  onSaveFlashcard: (
    messageId: string,
    subjectId: string,
    card: TutorSuggestedFlashcard
  ) => void;
  onSavePostErrorRemediation: (params: {
    messageId?: string;
    questionIndex?: number;
    subjectId: string;
    certKey: string;
    question: TutorGuidedQuestion | RevisionQuizItem;
    chosenOptionIndex?: number;
    isCorrect: boolean;
    withDoubt?: boolean;
  }) => void;
  onSaveExplanationNote: (
    subjectId: string,
    title: string,
    cues: string,
    content: string,
    summary: string
  ) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onApplyTrf3Subjects: (area: Trf3TechnicianArea) => void;
  onCreateSubject: (name: string, color?: string) => Subject;
  onCreateChalkboardEntry: (draft: ChalkboardEntryDraft) => ChalkboardEntry;
  onOpenCaderno: () => void;
  pendingPromptRequest?: { id: string; prompt: string; subjectId?: string } | null;
  onConsumePendingPrompt?: () => void;
  onOpenSimulado?: () => void;
}

const MODE_OPTIONS: { id: TutorMode; label: string; description: string }[] = [
  {
    id: 'socratic',
    label: 'Estudo guiado',
    description: 'Explica um conceito por vez no foco escolhido e faz perguntas com alternativas para validar seu raciocínio.',
  },
  {
    id: 'quiz',
    label: 'Simulado diagnóstico',
    description: 'Aplica questões no estilo do seu objetivo atual e mapeia pegadinhas que você erra.',
  },
  {
    id: 'explain',
    label: 'Tirar dúvida',
    description: 'Explica conceitos, regras e cenários práticos com clareza e foco no objetivo ativo.',
  },
];

const DEPTH_OPTIONS: { id: ExplanationDepth; label: string; hint: string }[] = [
  {
    id: 'complete',
    label: 'Aula completa',
    hint: 'Do básico ao nível avançado de prova com fundamentos e exemplos práticos.',
  },
  {
    id: 'exam_review',
    label: 'Revisão para prova',
    hint: 'Pontos de maior incidência, exceções literais, comparações rápidas e pegadinhas.',
  },
  {
    id: 'practical',
    label: 'Casos e questões comentadas',
    hint: 'Situações hipotéticas e cenários aplicados passo a passo.',
  },
];

const EXPLANATIONS_CACHE_KEY = 'caderno_tutor_explanations_v3';
const REVIEWS_CACHE_KEY = 'caderno_tutor_reviews_v3';

const REVISION_MODE_OPTIONS: { id: RevisionFocusMode; label: string; hint: string }[] = [
  {
    id: 'recall',
    label: 'Recordação ativa',
    hint: 'Perguntas para você responder de memória antes de conferir o gabarito.',
  },
  {
    id: 'sprint',
    label: 'Resumo express',
    hint: 'Regras decisivas e comparações para não cair em pegadinhas.',
  },
  {
    id: 'quiz',
    label: 'Quiz comentado',
    hint: 'Questões objetivas comentadas alinhadas ao objetivo selecionado.',
  },
];

function normalizeLessonsArray(raw: unknown): DetailedExplanationResult[] {
  const arr = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return arr
    .filter((item): item is DetailedExplanationResult => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      ...item,
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id
          : `lesson-${item.subjectId || 'subj'}-${idx + 1}`,
      lessonNumber:
        typeof item.lessonNumber === 'number' && Number.isInteger(item.lessonNumber) && item.lessonNumber > 0
          ? item.lessonNumber
          : idx + 1,
    }))
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
}

function readExplanationsCache(): Record<string, DetailedExplanationResult[]> {
  try {
    const raw = localStorage.getItem(EXPLANATIONS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const normalized: Record<string, DetailedExplanationResult[]> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const list = normalizeLessonsArray(val);
      if (list.length > 0) {
        normalized[key] = list;
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

function saveExplanationsCache(cache: Record<string, DetailedExplanationResult[]>) {
  const res = safeWriteLocalStorage(EXPLANATIONS_CACHE_KEY, JSON.stringify(cache));
  if (res.ok) {
    window.dispatchEvent(new CustomEvent('caderno-tutor-cache-updated'));
  }
}

function readReviewsCache(): Record<string, DetailedRevisionResult> {
  try {
    const raw = localStorage.getItem(REVIEWS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveReviewsCache(cache: Record<string, DetailedRevisionResult>) {
  const res = safeWriteLocalStorage(REVIEWS_CACHE_KEY, JSON.stringify(cache));
  if (res.ok) {
    window.dispatchEvent(new CustomEvent('caderno-tutor-cache-updated'));
  }
}

function makeMsgId(): string {
  return `tmsg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function TutorView({
  state,
  tutorTarget,
  onChangeTutorTarget,
  onUpsertWeakPoints,
  onResolveWeakPoint,
  onDeleteWeakPoint,
  onUpdateWeakPointRootCause,
  onAppendMessages,
  onClearMessages,
  onAnswerGuidedQuestion,
  onMarkQuestionDoubt,
  onMarkTrapSaved,
  onRecordQuestionOutcome,
  onSaveFlashcard,
  onSavePostErrorRemediation,
  onSaveExplanationNote,
  onReviewCard,
  onApplyTrf3Subjects,
  onCreateSubject,
  onCreateChalkboardEntry,
  onOpenCaderno,
  pendingPromptRequest,
  onConsumePendingPrompt,
  onOpenSimulado,
}: TutorViewProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'explanations' | 'review'>('chat');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    if (tutorTarget.mode === 'certificacao') {
      return (
        findMatchingSubjectForCertification(tutorTarget.certificationName ?? '', state.subjects)
          ?.id ?? ''
      );
    }
    return state.subjects[0]?.id ?? '';
  });
  const [mode, setMode] = useState<TutorMode>('socratic');
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diagnoseNotice, setDiagnoseNotice] = useState<string | null>(null);
  const [quotaErrorInfo, setQuotaErrorInfo] = useState<ParsedApiQuotaInfo | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [questionRootCauses, setQuestionRootCauses] = useState<Record<string, ErrorRootCause>>({});
  const lastConsumedPromptIdRef = useRef<string | null>(null);

  // Detailed explanations tab state
  const [explainTopic, setExplainTopic] = useState('');
  const [explainDepth, setExplainDepth] = useState<ExplanationDepth>('complete');
  const [isExplaining, setIsExplaining] = useState(false);
  const [reloadingLessonId, setReloadingLessonId] = useState<string | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [lastExplainAttempt, setLastExplainAttempt] = useState<{
    topic: string;
    depth: ExplanationDepth;
    reloadLesson?: DetailedExplanationResult;
  } | null>(null);
  const [explanationsBySubject, setExplanationsBySubject] = useState<
    Record<string, DetailedExplanationResult[]>
  >(() => readExplanationsCache());
  const [selectedLessonIdByKey, setSelectedLessonIdByKey] = useState<Record<string, string>>({});
  const [savedLessonFlashcardKeys, setSavedLessonFlashcardKeys] = useState<Set<string>>(
    new Set()
  );
  const [savedLessonNoteKeys, setSavedLessonNoteKeys] = useState<Set<string>>(new Set());

  // Revision tab state
  const [reviewTopic, setReviewTopic] = useState('');
  const [reviewFocusMode, setReviewFocusMode] = useState<RevisionFocusMode>('recall');
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewsBySubject, setReviewsBySubject] = useState<
    Record<string, DetailedRevisionResult>
  >(() => readReviewsCache());

  useEffect(() => {
    const handleRestored = () => {
      setExplanationsBySubject(readExplanationsCache());
      setReviewsBySubject(readReviewsCache());
    };
    const handleDocsRestored = () => {
      setCustomOfficialDocs(readCustomOfficialDocs());
    };
    window.addEventListener('caderno-tutor-cache-restored', handleRestored);
    window.addEventListener('caderno-official-docs-restored', handleDocsRestored);
    return () => {
      window.removeEventListener('caderno-tutor-cache-restored', handleRestored);
      window.removeEventListener('caderno-official-docs-restored', handleDocsRestored);
    };
  }, []);
  const [recallDrafts, setRecallDrafts] = useState<Record<string, string>>({});
  const [revealedRecallKeys, setRevealedRecallKeys] = useState<Set<string>>(new Set());
  const [recallSelfGrades, setRecallSelfGrades] = useState<
    Record<string, 'mastered' | 'review_again'>
  >({});
  const [selectedQuizOptions, setSelectedQuizOptions] = useState<Record<string, number>>({});
  const [reviewDoubtKeys, setReviewDoubtKeys] = useState<Set<string>>(new Set());
  const [reviewSavedTrapKeys, setReviewSavedTrapKeys] = useState<Set<string>>(new Set());
  const [savedReviewFlashcardKeys, setSavedReviewFlashcardKeys] = useState<Set<string>>(
    new Set()
  );
  const [savedReviewNoteKeys, setSavedReviewNoteKeys] = useState<Set<string>>(new Set());
  const [savedBoardKeys, setSavedBoardKeys] = useState<Set<string>>(new Set());
  const [cardQueueFilter, setCardQueueFilter] = useState<'due_or_hard' | 'all'>('due_or_hard');
  const [showReviewCardBack, setShowReviewCardBack] = useState(false);
  const [showReviewCardHint, setShowReviewCardHint] = useState(false);
  const [reviewedInSessionCount, setReviewedInSessionCount] = useState(0);

  const [pendingJob, setPendingJob] = useState<{
    jobId: string;
    kind: 'tutor_diagnose' | 'tutor_chat' | 'tutor_explain' | 'tutor_review';
    subjectId?: string;
    targetKey?: string;
    replaceLessonId?: string;
    lessonNumber?: number;
    remainingSeconds: number;
    status: 'waiting_retry' | 'retrying';
  } | null>(null);

  // Official Documentation Knowledge Base state
  const [customOfficialDocs, setCustomOfficialDocs] = useState<CustomOfficialDocEntry[]>(() =>
    readCustomOfficialDocs()
  );
  const [sc200DriveRef, setSc200DriveRef] = useState<DriveQuestionReference | null>(() =>
    getDriveQuestionRefForExam('SC-200')
  );
  const [showOfficialDocsPanel, setShowOfficialDocsPanel] = useState(false);

  useEffect(() => {
    const syncDriveRef = () => setSc200DriveRef(getDriveQuestionRefForExam('SC-200'));
    window.addEventListener('caderno-drive-question-ref-updated', syncDriveRef);
    window.addEventListener('caderno-tutor-cache-updated', syncDriveRef);
    return () => {
      window.removeEventListener('caderno-drive-question-ref-updated', syncDriveRef);
      window.removeEventListener('caderno-tutor-cache-updated', syncDriveRef);
    };
  }, []);
  const [showBlueprintPanel, setShowBlueprintPanel] = useState(false);
  const [liveDocsByKey, setLiveDocsByKey] = useState<
    Record<
      string,
      {
        digest: string;
        sources: GroundSourceLink[];
        fetchedAt: string;
        usedLiveSearch: boolean;
      }
    >
  >({});
  const [liveDocsTopic, setLiveDocsTopic] = useState('');
  const [isConsultingLiveDocs, setIsConsultingLiveDocs] = useState(false);
  const [liveDocsError, setLiveDocsError] = useState<string | null>(null);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocUrl, setNewDocUrl] = useState('');
  const [newDocNotes, setNewDocNotes] = useState('');

  const targetCacheKey = getTargetCacheKey(tutorTarget);
  const targetLabel = getTargetSummaryLabel(tutorTarget);
  const isConcursoMode = tutorTarget.mode === 'concurso';
  const isCertMode = tutorTarget.mode === 'certificacao';
  const isTrf3Preset =
    isConcursoMode &&
    (tutorTarget.concursoPreset === 'trf3_admin' || tutorTarget.concursoPreset === 'trf3_ti');
  const certTrimmed = (tutorTarget.certificationName ?? '').trim();
  const activeMicrosoftStage = useMemo(
    () => (isCertMode ? findMicrosoftTrailStage(certTrimmed) : null),
    [isCertMode, certTrimmed]
  );
  const matchedCertSubject = useMemo(
    () => (isCertMode ? findMatchingSubjectForCertification(certTrimmed, state.subjects) : null),
    [isCertMode, certTrimmed, state.subjects]
  );
  const autoCreatedTrailRef = useRef<Record<string, string>>({});

  useEffect(() => {
    for (const stage of MICROSOFT_SECURITY_TRAIL) {
      const matched = findMatchingSubjectForCertification(stage.targetValue, state.subjects);
      if (matched) {
        delete autoCreatedTrailRef.current[stage.code];
      }
    }
  }, [state.subjects]);

  const ensureSubjectForTrailStage = (
    stage: MicrosoftTrailStage,
    subjectsList: Subject[] = state.subjects
  ): Subject => {
    const existing = findMatchingSubjectForCertification(stage.targetValue, subjectsList);
    if (existing) return existing;
    const pendingId = autoCreatedTrailRef.current[stage.code];
    if (pendingId) {
      return { id: pendingId, name: stage.subjectName, color: stage.color };
    }
    const created = onCreateSubject(stage.subjectName, stage.color);
    autoCreatedTrailRef.current[stage.code] = created.id;
    return created;
  };

  const selectMicrosoftTrailStage = (stage: MicrosoftTrailStage) => {
    const targetSubj = ensureSubjectForTrailStage(stage);
    onChangeTutorTarget({
      ...tutorTarget,
      mode: 'certificacao',
      certificationName: stage.targetValue,
    });
    setSelectedSubjectId(targetSubj.id);
  };

  const syncSubjectForCertification = (
    nextMode: TutorTargetConfig['mode'],
    nextCertName: string,
    subjectsList: Subject[] = state.subjects,
    autoCreateTrail = false
  ) => {
    if (nextMode === 'certificacao') {
      const matched = findMatchingSubjectForCertification(nextCertName, subjectsList);
      if (matched) {
        setSelectedSubjectId(matched.id);
        return;
      }
      if (autoCreateTrail) {
        const trailStage = findMicrosoftTrailStage(nextCertName);
        if (trailStage) {
          const created = ensureSubjectForTrailStage(trailStage, subjectsList);
          setSelectedSubjectId(created.id);
          return;
        }
      }
      setSelectedSubjectId('');
    } else if (!selectedSubjectId && subjectsList.length > 0) {
      setSelectedSubjectId(subjectsList[0].id);
    }
  };

  const handleManualSubjectSelect = (nextSubjectId: string) => {
    setSelectedSubjectId(nextSubjectId);
    if (!isCertMode || !nextSubjectId) return;
    const subj = state.subjects.find((s) => s.id === nextSubjectId);
    if (!subj) return;
    const matchedStage = findMicrosoftTrailStage(subj.name);
    if (matchedStage && matchedStage.code !== activeMicrosoftStage?.code) {
      onChangeTutorTarget({
        ...tutorTarget,
        mode: 'certificacao',
        certificationName: matchedStage.targetValue,
      });
    }
  };

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (!pendingJob) return;

    const tickId = window.setInterval(() => {
      setPendingJob((prev) =>
        prev
          ? {
              ...prev,
              remainingSeconds: prev.remainingSeconds > 0 ? prev.remainingSeconds - 1 : 0,
            }
          : null
      );
    }, 1000);

    const pollJob = async () => {
      try {
        const res = await apiFetch(`/api/ai-jobs/${pendingJob.jobId}`);
        if (!res.ok) {
          setPendingJob(null);
          return;
        }
        const job = await safeReadJsonResponse<any>(res, 'Falha ao consultar tarefa da IA.');
        if (job.status === 'completed' && job.result) {
          if (pendingJob.kind === 'tutor_diagnose') {
            const validSubjectIds = new Set(state.subjects.map((s) => s.id));
            const fallbackSubjId = state.subjects[0]?.id ?? '';
            const mappedPoints = (job.result.weakPoints ?? []).map(
              (wp: {
                subjectId: string;
                topic: string;
                evidence: string;
                actionPlan: string;
                severity: string;
              }) => ({
                subjectId: validSubjectIds.has(wp.subjectId) ? wp.subjectId : fallbackSubjId,
                topic: wp.topic,
                evidence: wp.evidence,
                actionPlan: wp.actionPlan,
                severity: (wp.severity === 'high' ? 'high' : 'medium') as 'high' | 'medium',
              })
            );
            if (mappedPoints.length > 0) {
              onUpsertWeakPoints(mappedPoints, true);
            }
            if (job.result.tutorOpeningMessage) {
              onAppendMessages([
                {
                  id: makeMsgId(),
                  role: 'tutor',
                  text: job.result.tutorOpeningMessage,
                  timestamp: new Date().toISOString(),
                  officialSources: Array.isArray(job.result.officialSources)
                    ? job.result.officialSources
                    : undefined,
                  groundingStatus: job.result.groundingStatus,
                  unverifiedWarning: job.result.unverifiedWarning,
                },
              ]);
            }
            setDiagnoseNotice(null);
            setErrorMsg(null);
          } else if (pendingJob.kind === 'tutor_explain') {
            const rawLesson = job.result as DetailedExplanationResult;
            const subjKey = rawLesson.subjectId || pendingJob.subjectId || '';
            const tKey = pendingJob.targetKey ?? targetCacheKey;
            const bucketKey = `${subjKey}::${tKey}`;
            const currentList = explanationsBySubject[bucketKey] ?? [];
            const replaceId = pendingJob.replaceLessonId;
            const nextNum =
              replaceId && typeof pendingJob.lessonNumber === 'number' && pendingJob.lessonNumber > 0
                ? pendingJob.lessonNumber
                : typeof rawLesson.lessonNumber === 'number' &&
                    rawLesson.lessonNumber > 0 &&
                    !currentList.some((l) => l.lessonNumber === rawLesson.lessonNumber)
                  ? rawLesson.lessonNumber
                  : currentList.length > 0
                    ? Math.max(...currentList.map((l) => l.lessonNumber)) + 1
                    : 1;
            const lesson: DetailedExplanationResult = {
              ...rawLesson,
              id:
                replaceId ||
                rawLesson.id ||
                `lesson-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              lessonNumber: nextNum,
              sections: Array.isArray(rawLesson.sections) ? rawLesson.sections : [],
              commonMistakes: Array.isArray(rawLesson.commonMistakes)
                ? rawLesson.commonMistakes
                : [],
              studyChecklist: Array.isArray(rawLesson.studyChecklist)
                ? rawLesson.studyChecklist
                : [],
              suggestedFlashcards: Array.isArray(rawLesson.suggestedFlashcards)
                ? rawLesson.suggestedFlashcards
                : [],
            };
            if (subjKey) {
              setExplanationsBySubject((prev) => {
                const prevList = prev[bucketKey] ?? [];
                const updatedList = (
                  replaceId && prevList.some((item) => item.id === replaceId)
                    ? prevList.map((item) => (item.id === replaceId ? lesson : item))
                    : [...prevList, lesson]
                ).sort((a, b) => a.lessonNumber - b.lessonNumber);
                const next = { ...prev, [bucketKey]: updatedList };
                saveExplanationsCache(next);
                return next;
              });
              setSelectedLessonIdByKey((prev) => ({ ...prev, [bucketKey]: lesson.id }));
            }
            onCreateChalkboardEntry(explanationToChalkboardDraft(lesson, 'Explicação automática'));
            setSavedBoardKeys((prev) =>
              new Set(prev).add(`exp-${lesson.id}`)
            );
            setExplainError(null);
            setLastExplainAttempt(null);
          } else if (pendingJob.kind === 'tutor_review') {
            const rev = job.result as DetailedRevisionResult;
            const subjKey = rev.subjectId || pendingJob.subjectId || '';
            const tKey = pendingJob.targetKey ?? targetCacheKey;
            if (subjKey) {
              setReviewsBySubject((prev) => {
                const next = { ...prev, [`${subjKey}::${tKey}`]: rev };
                saveReviewsCache(next);
                return next;
              });
            }
            onCreateChalkboardEntry(revisionToChalkboardDraft(rev, 'Revisão automática'));
            setSavedBoardKeys((prev) =>
              new Set(prev).add(`rev-${rev.subjectId}-${rev.generatedAt}`)
            );
            setReviewError(null);
          } else {
            const subjTarget =
              subjectMap.get(pendingJob.subjectId ?? '') ?? state.subjects[0];
            if (job.result.detectedWeakPoint?.topic && subjTarget) {
              onUpsertWeakPoints([
                {
                  subjectId: subjTarget.id,
                  topic: job.result.detectedWeakPoint.topic,
                  evidence:
                    job.result.detectedWeakPoint.evidence ||
                    'Dificuldade identificada durante a tutoria.',
                  actionPlan:
                    job.result.detectedWeakPoint.actionPlan ||
                    'Revisar o conceito passo a passo e resolver um exercício guiado.',
                  severity:
                    job.result.detectedWeakPoint.severity === 'high' ? 'high' : 'medium',
                },
              ]);
            }
            if (job.result.resolvedTopic) {
              const match = weakPoints.find(
                (w) =>
                  w.severity !== 'resolved' &&
                  w.topic.toLowerCase().includes(String(job.result.resolvedTopic).toLowerCase())
              );
              if (match) {
                onResolveWeakPoint(match.id);
              }
            }
            onAppendMessages([
              {
                id: makeMsgId(),
                role: 'tutor',
                text: job.result.reply,
                timestamp: new Date().toISOString(),
                suggestedFlashcard: job.result.suggestedFlashcard,
                guidedQuestion: job.result.guidedQuestion,
                guidedQuestions: Array.isArray(job.result.guidedQuestions)
                  ? job.result.guidedQuestions
                  : undefined,
                officialSources: Array.isArray(job.result.officialSources)
                  ? job.result.officialSources
                  : undefined,
                groundingStatus: job.result.groundingStatus,
                unverifiedWarning: job.result.unverifiedWarning,
              },
            ]);
            setErrorMsg(null);
          }
          setPendingJob(null);
        } else if (job.status === 'failed') {
          if (pendingJob.kind === 'tutor_explain') {
            if (job.error) setExplainError(job.error);
          } else if (pendingJob.kind === 'tutor_review') {
            if (job.error) setReviewError(job.error);
          } else {
            if (job.error) setErrorMsg(job.error);
          }
          setPendingJob(null);
        } else if (job.status === 'retrying' || job.status === 'waiting_retry') {
          setPendingJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: job.status,
                  remainingSeconds:
                    typeof job.remainingSeconds === 'number'
                      ? job.remainingSeconds
                      : prev.remainingSeconds,
                }
              : null
          );
        }
      } catch {
        // Ignore transient poll error
      }
    };

    const pollId = window.setInterval(pollJob, 3000);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(pollId);
    };
  }, [pendingJob?.jobId]);

  const weakPoints = state.weakPoints ?? [];
  const messages = state.tutorMessages ?? [];
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));

  const lastCertSyncKeyRef = useRef<string>('');
  useEffect(() => {
    const subjectIdsSig = state.subjects.map((s) => `${s.id}:${s.name}`).join('|');
    const syncKey = `${tutorTarget.mode}::${certTrimmed.toLowerCase()}::${subjectIdsSig}`;
    if (lastCertSyncKeyRef.current !== syncKey) {
      lastCertSyncKeyRef.current = syncKey;
      if (isCertMode) {
        setSelectedSubjectId(matchedCertSubject?.id ?? '');
        return;
      }
      if (!selectedSubjectId && state.subjects.length > 0) {
        setSelectedSubjectId(state.subjects[0].id);
        return;
      }
    }

    if (isCertMode) {
      if (selectedSubjectId && !state.subjects.some((s) => s.id === selectedSubjectId)) {
        setSelectedSubjectId(matchedCertSubject?.id ?? '');
      }
      return;
    }

    if (!state.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(state.subjects[0]?.id ?? '');
    }
  }, [
    state.subjects,
    selectedSubjectId,
    isCertMode,
    tutorTarget.mode,
    certTrimmed,
    matchedCertSubject,
  ]);

  // Compute real per-subject signals from local study records
  const subjectStats = state.subjects.map((subj) => {
    const deckIds = new Set(
      state.decks.filter((d) => d.subjectId === subj.id).map((d) => d.id)
    );
    const subjCards = state.cards.filter((c) => deckIds.has(c.deckId));
    const strugglingCards = subjCards.filter(
      (c) => (c.hardCount ?? 0) > 0 || c.easeFactor < 2.35
    );
    const dueCards = subjCards.filter((c) => isCardDue(c));
    const totalMinutes = state.sessions
      .filter((s) => s.subjectId === subj.id)
      .reduce((sum, s) => sum + s.minutes, 0);
    const notesCount = state.notes.filter((n) => n.subjectId === subj.id).length;

    return {
      subject: subj,
      totalCards: subjCards.length,
      strugglingCount: strugglingCards.length,
      dueCount: dueCards.length,
      totalMinutes,
      notesCount,
    };
  });

  const handleRunDiagnosis = async () => {
    setIsDiagnosing(true);
    setErrorMsg(null);
    try {
      const deckToSubject = new Map(state.decks.map((d) => [d.id, d.subjectId]));
      const payload = {
        tutorTarget,
        subjects: state.subjects.map((s) => ({ id: s.id, name: s.name })),
        cards: state.cards.map((c) => ({
          subjectId: deckToSubject.get(c.deckId) ?? state.subjects[0]?.id ?? '',
          front: c.front,
          back: c.back,
          intervalDays: c.intervalDays,
          easeFactor: c.easeFactor,
          hardCount: c.hardCount ?? 0,
          reviewCount: c.reviewCount ?? 0,
          isDue: isCardDue(c),
        })),
        notes: state.notes.map((n) => ({
          subjectId: n.subjectId,
          title: n.title,
          cues: n.cues.slice(0, 400),
          summary: n.summary.slice(0, 400),
        })),
        tasks: state.tasks.map((t) => ({
          subjectId: t.subjectId,
          title: t.title,
          completed: t.completed,
          dueDate: t.dueDate,
        })),
        sessions: state.sessions.map((s) => ({
          subjectId: s.subjectId,
          minutes: s.minutes,
        })),
        topicMastery: state.topicMastery ?? [],
        customOfficialDocs: customOfficialDocs.slice(0, 6),
        driveQuestionReference: isSc200StudyContext({
          certificationName: tutorTarget.certificationName,
          subjectName: subjectMap.get(selectedSubjectId)?.name,
        })
          ? toDriveQuestionRefPromptPayload(sc200DriveRef, { maxItems: 6 })
          : undefined,
      };

      const res = await apiFetch('/api/tutor/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler o diagnóstico gerado pelo servidor.'
      );
      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Não foi possível gerar o diagnóstico.',
        defaultFallbackLabel: 'Diagnóstico local por métricas de cartões, erros e sessões.',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setQuotaErrorInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Não foi possível gerar o diagnóstico.');
      }
      setQuotaErrorInfo(parsedQuota.usedFallback ? parsedQuota : null);
      setDiagnoseNotice(
        parsedQuota.usedFallback
          ? parsedQuota.message
          : typeof data?.notice === 'string'
            ? data.notice
            : null
      );
      if (typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          kind: 'tutor_diagnose',
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
      }

      const validSubjectIds = new Set(state.subjects.map((s) => s.id));
      const fallbackSubjId = state.subjects[0]?.id ?? '';
      const mappedPoints = (data.weakPoints ?? []).map(
        (wp: {
          subjectId: string;
          topic: string;
          evidence: string;
          actionPlan: string;
          severity: string;
        }) => ({
          subjectId: validSubjectIds.has(wp.subjectId) ? wp.subjectId : fallbackSubjId,
          topic: wp.topic,
          evidence: wp.evidence,
          actionPlan: wp.actionPlan,
          severity: (wp.severity === 'high' ? 'high' : 'medium') as 'high' | 'medium',
        })
      );

      if (mappedPoints.length > 0) {
        onUpsertWeakPoints(mappedPoints, true);
      }

      onAppendMessages([
        {
          id: makeMsgId(),
          role: 'tutor',
          text: data.tutorOpeningMessage,
          timestamp: new Date().toISOString(),
          officialSources: Array.isArray(data.officialSources) ? data.officialSources : undefined,
          groundingStatus: data.groundingStatus,
          unverifiedWarning: data.unverifiedWarning,
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao analisar seus dados de estudo.'
      );
    } finally {
      setIsDiagnosing(false);
    }
  };

  const sendMessage = async (
    textToSend: string,
    overrideSubjectId?: string,
    overrideMode?: TutorMode
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;

    const targetSubjId = overrideSubjectId ?? selectedSubjectId;
    const targetMode = overrideMode ?? mode;
    const targetSubject = targetSubjId
      ? subjectMap.get(targetSubjId)
      : !isCertMode
        ? state.subjects[0]
        : undefined;

    const userMsg: TutorMessage = {
      id: makeMsgId(),
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    onAppendMessages([userMsg]);
    if (!overrideSubjectId) setInput('');
    setIsSending(true);
    setErrorMsg(null);

    try {
      const deckIds = new Set(
        state.decks
          .filter((d) => !targetSubject || d.subjectId === targetSubject.id)
          .map((d) => d.id)
      );

      const notesContext = state.notes
        .filter((n) => !targetSubject || n.subjectId === targetSubject.id)
        .slice(0, 5)
        .map((n) => ({
          title: n.title,
          cues: n.cues.slice(0, 500),
          content: n.content.slice(0, 1200),
          summary: n.summary.slice(0, 400),
        }));

      const weakCardsContext = state.cards
        .filter((c) => deckIds.has(c.deckId))
        .sort((a, b) => (b.hardCount ?? 0) - (a.hardCount ?? 0))
        .slice(0, 8)
        .map((c) => ({
          front: c.front,
          back: c.back,
          hardCount: c.hardCount ?? 0,
        }));

      const weakPointsContext = weakPoints
        .filter((w) => !targetSubject || w.subjectId === targetSubject.id)
        .map((w) => ({
          topic: w.topic,
          evidence: w.evidence,
          severity: w.severity,
        }));

      const history = [...messages.slice(-8), userMsg].map((m) => {
        let formattedText = m.text;
        if (m.role === 'tutor' && m.guidedQuestion) {
          const optsText = m.guidedQuestion.options
            .map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`)
            .join(' | ');
          formattedText = `${m.text}\n[Pergunta: ${m.guidedQuestion.question} | Alternativas: ${optsText}]`;
        } else if (m.role === 'tutor' && Array.isArray(m.guidedQuestions) && m.guidedQuestions.length > 0) {
          const qSummaries = m.guidedQuestions
            .map((q, qIdx) => {
              const optsText = q.options
                .map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`)
                .join(' | ');
              return `Q${qIdx + 1}: ${q.question} [${optsText}]`;
            })
            .join('\n');
          formattedText = `${m.text}\n[Mini simulado:\n${qSummaries}]`;
        }
        return {
          role: m.role,
          text: formattedText,
        };
      });

      const res = await apiFetch('/api/tutor/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutorTarget,
          mode: targetMode,
          subjectId: targetSubject?.id ?? '',
          subjectName:
            targetSubject?.name ?? (isCertMode ? certTrimmed || 'Certificação' : 'Estudos Gerais'),
          notesContext,
          weakCardsContext,
          weakPointsContext,
          weakPointsFull: weakPoints,
          topicMasteryContext: state.topicMastery ?? [],
          recentCompanies: extractRecentCompaniesFromMessages(messages),
          history,
          userMessage: trimmed,
          customOfficialDocs: customOfficialDocs.filter(
            (d) => !targetSubject || d.subjectId === targetSubject.id || d.subjectId === '__all__'
          ),
          driveQuestionReference: isSc200StudyContext({
            certificationName: tutorTarget.certificationName,
            subjectName: targetSubject?.name,
          })
            ? toDriveQuestionRefPromptPayload(sc200DriveRef, {
                userMessage: trimmed,
                recentTexts: messages
                  .slice(-10)
                  .map((m) => [m.text, m.guidedQuestion?.question ?? ''].join(' ')),
                maxItems: 6,
              })
            : undefined,
        }),
      });

      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler a resposta do professor particular.'
      );
      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Erro na resposta do professor particular.',
        defaultFallbackLabel: 'Modo offline/local de orientação.',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setQuotaErrorInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Erro na resposta do professor particular.');
      }
      setCooldownSeconds(0);
      setQuotaErrorInfo(null);

      if (res.status === 202 && typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          kind: 'tutor_chat',
          subjectId: targetSubject?.id,
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
        return;
      }

      if (data.detectedWeakPoint?.topic && targetSubject) {
        onUpsertWeakPoints([
          {
            subjectId: targetSubject.id,
            topic: data.detectedWeakPoint.topic,
            evidence: data.detectedWeakPoint.evidence || 'Dificuldade identificada durante a tutoria.',
            actionPlan:
              data.detectedWeakPoint.actionPlan ||
              'Revisar o conceito passo a passo e resolver um exercício guiado.',
            severity: data.detectedWeakPoint.severity === 'high' ? 'high' : 'medium',
          },
        ]);
      }

      if (data.resolvedTopic) {
        const match = weakPoints.find(
          (w) =>
            w.severity !== 'resolved' &&
            w.topic.toLowerCase().includes(String(data.resolvedTopic).toLowerCase())
        );
        if (match) {
          onResolveWeakPoint(match.id);
        }
      }

      const tutorMsg: TutorMessage = {
        id: makeMsgId(),
        role: 'tutor',
        text: data.reply,
        timestamp: new Date().toISOString(),
        suggestedFlashcard: data.suggestedFlashcard,
        guidedQuestion: data.guidedQuestion,
        guidedQuestions: Array.isArray(data.guidedQuestions) ? data.guidedQuestions : undefined,
        officialSources: Array.isArray(data.officialSources) ? data.officialSources : undefined,
        groundingStatus: data.groundingStatus,
        unverifiedWarning: data.unverifiedWarning,
      };
      onAppendMessages([tutorMsg]);
    } catch (err) {
      if (!overrideSubjectId) {
        setInput((prev) => (prev.trim() ? prev : trimmed));
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao conversar com o professor particular.'
      );
    } finally {
      setIsSending(false);
    }
  };

  useEffect(() => {
    if (!pendingPromptRequest) return;
    if (lastConsumedPromptIdRef.current === pendingPromptRequest.id) return;
    lastConsumedPromptIdRef.current = pendingPromptRequest.id;
    setActiveTab('chat');
    if (
      pendingPromptRequest.subjectId &&
      state.subjects.some((s) => s.id === pendingPromptRequest.subjectId)
    ) {
      setSelectedSubjectId(pendingPromptRequest.subjectId);
    }
    setMode('socratic');
    void sendMessage(pendingPromptRequest.prompt, pendingPromptRequest.subjectId, 'socratic');
    onConsumePendingPrompt?.();
  }, [pendingPromptRequest]);

  const handleGenerateDetailedExplanation = async (
    overrideTopic?: string,
    overrideDepth?: ExplanationDepth,
    options?: {
      reloadLesson?: DetailedExplanationResult;
      forceRefresh?: boolean;
    }
  ) => {
    const reloadTarget = options?.reloadLesson;
    const targetSubject =
      (reloadTarget ? subjectMap.get(reloadTarget.subjectId) : undefined) ??
      (selectedSubjectId
        ? subjectMap.get(selectedSubjectId)
        : !isCertMode
          ? state.subjects[0]
          : undefined);
    if (!targetSubject || isExplaining) {
      if (!targetSubject && isCertMode) {
        setExplainError(
          'Crie ou selecione uma matéria correspondente para esta certificação antes de gerar aulas.'
        );
      }
      return;
    }

    const fallbackReloadTopic =
      reloadTarget && reloadTarget.topic !== reloadTarget.subjectName
        ? String(reloadTarget.topic ?? '')
        : '';
    const chosenTopic = String(
      (reloadTarget
        ? (overrideTopic !== undefined ? overrideTopic : fallbackReloadTopic)
        : (overrideTopic ?? explainTopic)) ?? ''
    ).trim();
    const chosenDepth = overrideDepth ?? reloadTarget?.depth ?? explainDepth;
    if (!reloadTarget) {
      if (overrideTopic !== undefined) setExplainTopic(overrideTopic);
      if (overrideDepth !== undefined) setExplainDepth(overrideDepth);
    }

    setLastExplainAttempt({
      topic: chosenTopic,
      depth: chosenDepth,
      reloadLesson: reloadTarget,
    });
    setIsExplaining(true);
    setReloadingLessonId(reloadTarget?.id ?? null);
    setExplainError(null);

    try {
      const deckIds = new Set(
        state.decks
          .filter((d) => d.subjectId === targetSubject.id)
          .map((d) => d.id)
      );

      const notesContext = state.notes
        .filter((n) => n.subjectId === targetSubject.id)
        .slice(0, 4)
        .map((n) => ({
          title: String(n.title ?? '').slice(0, 140),
          cues: String(n.cues ?? '').slice(0, 220),
          content: String(n.content ?? '').slice(0, 500),
          summary: String(n.summary ?? '').slice(0, 220),
        }));

      const cardsContext = state.cards
        .filter((c) => deckIds.has(c.deckId))
        .slice(0, 6)
        .map((c) => ({
          front: String(c.front ?? '').slice(0, 180),
          back: String(c.back ?? '').slice(0, 220),
        }));

      const weakPointsContext = weakPoints
        .filter((w) => w.subjectId === targetSubject.id && w.severity !== 'resolved')
        .slice(0, 4)
        .map((w) => ({
          topic: String(w.topic ?? '').slice(0, 140),
          evidence: String(w.evidence ?? '').slice(0, 200),
        }));

      const bucketKey = `${targetSubject.id}::${targetCacheKey}`;
      const existingLessons = [...(explanationsBySubject[bucketKey] ?? [])].sort(
        (a, b) => a.lessonNumber - b.lessonNumber
      );
      const targetLessonNumber = reloadTarget
        ? reloadTarget.lessonNumber
        : existingLessons.length > 0
          ? Math.max(...existingLessons.map((l) => l.lessonNumber)) + 1
          : 1;
      const priorPool = reloadTarget
        ? existingLessons.filter((l) => l.lessonNumber < reloadTarget.lessonNumber)
        : existingLessons;
      const previousLessons = priorPool.slice(-8).map((l) => ({
        lessonNumber: l.lessonNumber,
        title: String(l.title ?? '').slice(0, 120),
        topic: String(l.topic ?? '').slice(0, 100),
      }));

      const res = await apiFetch('/api/tutor/explain-subject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutorTarget,
          subjectId: targetSubject.id,
          subjectName: targetSubject.name,
          topic: chosenTopic,
          depth: chosenDepth,
          lessonNumber: targetLessonNumber,
          forceRefresh: Boolean(options?.forceRefresh || reloadTarget),
          previousLessons,
          notesContext,
          cardsContext,
          weakPointsContext,
          customOfficialDocs: customOfficialDocs.filter(
            (d) => d.subjectId === targetSubject.id || d.subjectId === '__all__'
          ),
        }),
      });

      const data = await safeReadJsonResponse<Record<string, unknown>>(
        res,
        `Não foi possível ler a explicação detalhada (HTTP ${res.status}).`
      );

      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: `Não foi possível gerar a explicação detalhada (HTTP ${res.status}).`,
        defaultFallbackLabel: 'Documentação oficial local + roteiro estruturado.',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setQuotaErrorInfo(parsedQuota);
        throw new Error(
          parsedQuota.message || `Não foi possível gerar a explicação detalhada (HTTP ${res.status}).`
        );
      }
      setCooldownSeconds(0);
      setQuotaErrorInfo(null);

      if (res.status === 202 && typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          kind: 'tutor_explain',
          subjectId: targetSubject.id,
          targetKey: targetCacheKey,
          replaceLessonId: reloadTarget?.id,
          lessonNumber: targetLessonNumber,
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
        return;
      }

      const rawLesson = data as unknown as DetailedExplanationResult;
      const lesson: DetailedExplanationResult = {
        ...rawLesson,
        id:
          reloadTarget?.id ||
          rawLesson.id ||
          `lesson-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        lessonNumber: reloadTarget
          ? reloadTarget.lessonNumber
          : typeof rawLesson.lessonNumber === 'number' && rawLesson.lessonNumber > 0
            ? rawLesson.lessonNumber
            : targetLessonNumber,
        sections: Array.isArray(rawLesson.sections) ? rawLesson.sections : [],
        commonMistakes: Array.isArray(rawLesson.commonMistakes) ? rawLesson.commonMistakes : [],
        studyChecklist: Array.isArray(rawLesson.studyChecklist) ? rawLesson.studyChecklist : [],
        suggestedFlashcards: Array.isArray(rawLesson.suggestedFlashcards)
          ? rawLesson.suggestedFlashcards
          : [],
      };
      setExplanationsBySubject((prev) => {
        const prevList = prev[bucketKey] ?? [];
        const updatedList = (
          reloadTarget && prevList.some((item) => item.id === reloadTarget.id)
            ? prevList.map((item) => (item.id === reloadTarget.id ? lesson : item))
            : [...prevList, lesson]
        ).sort((a, b) => a.lessonNumber - b.lessonNumber);
        const next = { ...prev, [bucketKey]: updatedList };
        saveExplanationsCache(next);
        return next;
      });
      setSelectedLessonIdByKey((prev) => ({ ...prev, [bucketKey]: lesson.id }));
      if (!reloadTarget) {
        setExplainTopic('');
      }
      setLastExplainAttempt(null);
      onCreateChalkboardEntry(explanationToChalkboardDraft(lesson, 'Explicação detalhada'));
      setSavedBoardKeys((prev) => new Set(prev).add(`exp-${lesson.id}`));
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Erro ao gerar explicação detalhada.'
      );
    } finally {
      setIsExplaining(false);
      setReloadingLessonId(null);
    }
  };

  const handleGenerateReviewSession = async (
    overrideTopic?: string,
    overrideFocusMode?: RevisionFocusMode
  ) => {
    const targetSubject = selectedSubjectId
      ? subjectMap.get(selectedSubjectId)
      : !isCertMode
        ? state.subjects[0]
        : undefined;
    if (!targetSubject || isReviewLoading) {
      if (!targetSubject && isCertMode) {
        setReviewError(
          'Crie ou selecione uma matéria correspondente para esta certificação antes de iniciar a revisão.'
        );
      }
      return;
    }

    const chosenTopic = (overrideTopic ?? reviewTopic).trim();
    const chosenMode = overrideFocusMode ?? reviewFocusMode;
    if (overrideTopic !== undefined) setReviewTopic(overrideTopic);
    if (overrideFocusMode !== undefined) setReviewFocusMode(overrideFocusMode);

    setIsReviewLoading(true);
    setReviewError(null);

    try {
      const deckIds = new Set(
        state.decks
          .filter((d) => d.subjectId === targetSubject.id)
          .map((d) => d.id)
      );

      const notesContext = state.notes
        .filter((n) => n.subjectId === targetSubject.id)
        .slice(0, 5)
        .map((n) => ({
          title: n.title,
          cues: n.cues.slice(0, 400),
          content: n.content.slice(0, 1000),
          summary: n.summary.slice(0, 400),
        }));

      const cardsContext = state.cards
        .filter((c) => deckIds.has(c.deckId))
        .sort((a, b) => (b.hardCount ?? 0) - (a.hardCount ?? 0))
        .slice(0, 10)
        .map((c) => ({
          front: c.front,
          back: c.back,
          hardCount: c.hardCount ?? 0,
        }));

      const weakPointsContext = weakPoints
        .filter((w) => w.subjectId === targetSubject.id && w.severity !== 'resolved')
        .slice(0, 5)
        .map((w) => ({ topic: w.topic, evidence: w.evidence }));

      const res = await apiFetch('/api/tutor/review-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutorTarget,
          subjectId: targetSubject.id,
          subjectName: targetSubject.name,
          topic: chosenTopic,
          focusMode: chosenMode,
          notesContext,
          cardsContext,
          weakPointsContext,
          weakPointsFull: weakPoints,
          topicMasteryContext: state.topicMastery ?? [],
          recentCompanies: extractRecentCompaniesFromMessages(messages),
          customOfficialDocs: customOfficialDocs.filter(
            (d) => d.subjectId === targetSubject.id || d.subjectId === '__all__'
          ),
          driveQuestionReference: isSc200StudyContext({
            certificationName: tutorTarget.certificationName,
            subjectName: targetSubject.name,
          })
            ? toDriveQuestionRefPromptPayload(sc200DriveRef, {
                topic: chosenTopic,
                recentTexts: messages
                  .slice(-8)
                  .map((m) => m.guidedQuestion?.question ?? ''),
                maxItems: 6,
              })
            : undefined,
        }),
      });

      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler a sessão de revisão gerada.'
      );
      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Não foi possível gerar a sessão de revisão.',
        defaultFallbackLabel: 'Bateria local com seus cartões e pontos fracos.',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setQuotaErrorInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Não foi possível gerar a sessão de revisão.');
      }
      setCooldownSeconds(0);
      setQuotaErrorInfo(null);

      if (res.status === 202 && typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          kind: 'tutor_review',
          subjectId: targetSubject.id,
          targetKey: targetCacheKey,
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
        return;
      }

      const rev = data as DetailedRevisionResult;
      setReviewsBySubject((prev) => {
        const next = { ...prev, [`${targetSubject.id}::${targetCacheKey}`]: rev };
        saveReviewsCache(next);
        return next;
      });
      onCreateChalkboardEntry(revisionToChalkboardDraft(rev, 'Sessão de revisão'));
      setSavedBoardKeys((prev) =>
        new Set(prev).add(`rev-${rev.subjectId}-${rev.generatedAt}`)
      );
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Erro ao montar a sessão de revisão.'
      );
    } finally {
      setIsReviewLoading(false);
    }
  };

  const handlePracticeWeakPoint = (wp: WeakPointRecord) => {
    setActiveTab('chat');
    setSelectedSubjectId(wp.subjectId);
    setMode('socratic');
    const subjName = subjectMap.get(wp.subjectId)?.name ?? 'esta matéria';
    sendMessage(
      `Quero praticar e superar meu ponto fraco em "${wp.topic}" (${subjName}) no estudo guiado. Explique o ponto central e me faça uma pergunta com alternativas para testar.`,
      wp.subjectId,
      'socratic'
    );
  };

  const activeWeakPoints = weakPoints.filter((w) => w.severity !== 'resolved');
  const resolvedWeakPoints = weakPoints.filter((w) => w.severity === 'resolved');
  const currentModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];

  const activeSubject = selectedSubjectId
    ? subjectMap.get(selectedSubjectId)
    : !isCertMode
      ? state.subjects[0]
      : undefined;

  const activeAdaptiveCertKey = useMemo(
    () =>
      resolveAdaptiveCertKey({
        certName: tutorTarget.certificationName,
        subjectName: activeSubject?.name,
        targetLabel,
        subjectId: activeSubject?.id,
      }),
    [tutorTarget.certificationName, activeSubject?.name, targetLabel, activeSubject?.id]
  );

  const isSc200Active = isSc200StudyContext({
    examCode: activeAdaptiveCertKey,
    certificationName: tutorTarget.certificationName,
    subjectName: activeSubject?.name,
  });

  const adaptiveGapSummary = useMemo(() => {
    const subjDecks = new Set(
      state.decks
        .filter((d) => !activeSubject?.id || d.subjectId === activeSubject.id)
        .map((d) => d.id)
    );
    const weakCards = state.cards
      .filter((c) => subjDecks.has(c.deckId) && (c.hardCount ?? 0) > 0)
      .map((c) => ({ front: c.front, back: c.back, hardCount: c.hardCount ?? 0 }));
    return getAdaptiveGapSummary({
      certKey: activeAdaptiveCertKey,
      subjectId: activeSubject?.id,
      subjectName: activeSubject?.name,
      topicMastery: state.topicMastery,
      weakPoints,
      weakCards,
    });
  }, [activeAdaptiveCertKey, activeSubject?.id, activeSubject?.name, state.topicMastery, weakPoints, state.cards, state.decks]);

  const blueprintCoverage = useMemo(
    () =>
      getBlueprintCoverage({
        certKey: activeAdaptiveCertKey,
        subjectId: activeSubject?.id,
        subjectName: activeSubject?.name,
        topicMastery: state.topicMastery,
        weakPoints,
      }),
    [activeAdaptiveCertKey, activeSubject?.id, activeSubject?.name, state.topicMastery, weakPoints]
  );

  const ensureSubjectForTrapSave = (): Subject => {
    if (activeSubject) return activeSubject;
    if (matchedCertSubject) return matchedCertSubject;
    if (isCertMode && certTrimmed) {
      const created = onCreateSubject(certTrimmed);
      setSelectedSubjectId(created.id);
      return created;
    }
    if (state.subjects[0]) return state.subjects[0];
    const created = onCreateSubject('Segurança Microsoft');
    setSelectedSubjectId(created.id);
    return created;
  };

  const handleSelectChatAnswer = (
    msgId: string,
    optIdx: number,
    gq: TutorGuidedQuestion,
    qIdx?: number
  ) => {
    onAnswerGuidedQuestion(msgId, optIdx, qIdx);
    const subj = activeSubject ?? matchedCertSubject ?? state.subjects[0];
    onRecordQuestionOutcome({
      certCode: activeAdaptiveCertKey,
      subjectId: subj?.id ?? '',
      domain: gq.domain || 'Geral do Exame',
      subtopic: gq.subtopic || gq.focusLabel || 'Cenário Situacional',
      isCorrect: optIdx === gq.correctIndex,
      withDoubt: false,
      company: gq.scenarioCompany,
      questionSummary: gq.question,
      goldenRule: gq.goldenRule,
      chosenOptionText: gq.options[optIdx],
      correctOptionText: gq.options[gq.correctIndex],
    });
  };

  const handleFlagChatDoubt = (msgId: string, gq: TutorGuidedQuestion, qIdx?: number) => {
    onMarkQuestionDoubt(msgId, qIdx);
    const subj = activeSubject ?? matchedCertSubject ?? state.subjects[0];
    const chosenIdx = gq.selectedOptionIndex;
    onRecordQuestionOutcome({
      certCode: activeAdaptiveCertKey,
      subjectId: subj?.id ?? '',
      domain: gq.domain || 'Geral do Exame',
      subtopic: gq.subtopic || gq.focusLabel || 'Cenário Situacional',
      isCorrect: chosenIdx === gq.correctIndex,
      withDoubt: true,
      company: gq.scenarioCompany,
      questionSummary: gq.question,
      goldenRule: gq.goldenRule,
      chosenOptionText: chosenIdx !== undefined ? gq.options[chosenIdx] : undefined,
      correctOptionText: gq.options[gq.correctIndex],
    });
  };

  const handleSaveChatTrap = (
    msgId: string,
    gq: TutorGuidedQuestion,
    chosenIdx: number | undefined,
    qIdx?: number
  ) => {
    const targetSubj = ensureSubjectForTrapSave();
    const isCorrect = typeof chosenIdx === 'number' && chosenIdx === gq.correctIndex;
    onSavePostErrorRemediation({
      messageId: msgId,
      questionIndex: qIdx,
      subjectId: targetSubj.id,
      certKey: activeAdaptiveCertKey,
      question: gq,
      chosenOptionIndex: chosenIdx,
      isCorrect,
      withDoubt: gq.answeredWithDoubt,
    });
  };

  const handleSaveAndPracticeVariation = (params: {
    msgId?: string;
    qIdx?: number;
    question: TutorGuidedQuestion | RevisionQuizItem;
    chosenIdx: number;
    isCorrect: boolean;
    answeredWithDoubt?: boolean;
    alreadySaved?: boolean;
    subjectIdOverride?: string;
    reviewKey?: string;
  }) => {
    const targetSubj =
      (params.subjectIdOverride ? subjectMap.get(params.subjectIdOverride) : undefined) ??
      ensureSubjectForTrapSave();

    if (!params.alreadySaved) {
      onSavePostErrorRemediation({
        messageId: params.msgId,
        questionIndex: params.qIdx,
        subjectId: targetSubj.id,
        certKey: activeAdaptiveCertKey,
        question: params.question,
        chosenOptionIndex: params.chosenIdx,
        isCorrect: params.isCorrect,
        withDoubt: params.answeredWithDoubt,
      });
      if (params.reviewKey) {
        setReviewSavedTrapKeys((prev) => new Set(prev).add(params.reviewKey!));
      }
    }

    const followUp = buildFollowUpScenarioPrompt({
      question: params.question,
      chosenIndex: params.chosenIdx,
      isCorrect: params.isCorrect,
      answeredWithDoubt: params.answeredWithDoubt,
    });
    setActiveTab('chat');
    void sendMessage(
      followUp,
      targetSubj.id,
      mode === 'quiz' ? 'quiz' : 'socratic'
    );
  };

  const handleSelectReviewQuizAnswer = (
    qKey: string,
    optIdx: number,
    qItem: RevisionQuizItem,
    subjectIdOverride?: string
  ) => {
    setSelectedQuizOptions((prev) => ({ ...prev, [qKey]: optIdx }));
    const subjId = subjectIdOverride || activeSubject?.id || matchedCertSubject?.id || state.subjects[0]?.id || '';
    onRecordQuestionOutcome({
      certCode: activeAdaptiveCertKey,
      subjectId: subjId,
      domain: qItem.domain || 'Revisão do Exame',
      subtopic: qItem.subtopic || qItem.focusLabel || 'Cenário Situacional',
      isCorrect: optIdx === qItem.correctIndex,
      withDoubt: false,
      company: qItem.scenarioCompany,
      questionSummary: qItem.question,
      goldenRule: qItem.goldenRule,
      chosenOptionText: qItem.options[optIdx],
      correctOptionText: qItem.options[qItem.correctIndex],
    });
  };

  const handleFlagReviewQuizDoubt = (
    qKey: string,
    qItem: RevisionQuizItem,
    subjectIdOverride?: string
  ) => {
    setReviewDoubtKeys((prev) => new Set(prev).add(qKey));
    const chosenIdx = selectedQuizOptions[qKey];
    const subjId = subjectIdOverride || activeSubject?.id || matchedCertSubject?.id || state.subjects[0]?.id || '';
    onRecordQuestionOutcome({
      certCode: activeAdaptiveCertKey,
      subjectId: subjId,
      domain: qItem.domain || 'Revisão do Exame',
      subtopic: qItem.subtopic || qItem.focusLabel || 'Cenário Situacional',
      isCorrect: chosenIdx === qItem.correctIndex,
      withDoubt: true,
      company: qItem.scenarioCompany,
      questionSummary: qItem.question,
      goldenRule: qItem.goldenRule,
      chosenOptionText: chosenIdx !== undefined ? qItem.options[chosenIdx] : undefined,
      correctOptionText: qItem.options[qItem.correctIndex],
    });
  };

  const handleSaveReviewQuizTrap = (
    qKey: string,
    qItem: RevisionQuizItem,
    chosenIdx: number | undefined,
    subjectIdOverride?: string
  ) => {
    const targetSubj =
      (subjectIdOverride ? subjectMap.get(subjectIdOverride) : undefined) ?? ensureSubjectForTrapSave();
    const isCorrect = typeof chosenIdx === 'number' && chosenIdx === qItem.correctIndex;
    onSavePostErrorRemediation({
      subjectId: targetSubj.id,
      certKey: activeAdaptiveCertKey,
      question: qItem,
      chosenOptionIndex: chosenIdx,
      isCorrect,
      withDoubt: reviewDoubtKeys.has(qKey),
    });
    setReviewSavedTrapKeys((prev) => new Set(prev).add(qKey));
  };

  const renderQuestionFocusHeader = (q: {
    focusType?: 'gap' | 'domain_review' | 'review';
    focusLabel?: string;
    domain?: string;
    subtopic?: string;
    scenarioCompany?: string;
  }) => {
    if (!q.focusType && !q.focusLabel && !q.domain && !q.subtopic) return null;
    const isGap = q.focusType === 'gap';
    const focusTitle = isGap
      ? `Foco em Gap Identificado: ${q.subtopic || q.focusLabel || 'Ponto Fraco Ativo'}`
      : q.focusLabel ||
        (q.subtopic ? `Revisão Geral de Domínio: ${q.subtopic}` : 'Revisão Geral de Domínio');

    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-snug">
        <span
          className={`inline-flex items-center gap-1 font-medium ${
            isGap
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Target className="h-3 w-3 shrink-0" />
          <span>{focusTitle}</span>
        </span>
        {q.domain && (
          <>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400">{q.domain}</span>
          </>
        )}
        {q.scenarioCompany && (
          <>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400">{q.scenarioCompany}</span>
          </>
        )}
      </div>
    );
  };

  const renderStructuredAnswerKey = (params: {
    question: TutorGuidedQuestion | RevisionQuizItem;
    chosenIndex: number;
    answeredWithDoubt?: boolean;
    savedTrapToStudy?: boolean;
    selectedRootCause?: ErrorRootCause;
    onSelectRootCause?: (cause: ErrorRootCause) => void;
    onFlagDoubt: () => void;
    onSaveTrap: () => void;
    onSaveAndTrainVariation?: () => void;
    hideFollowUpVariation?: boolean;
  }) => {
    const {
      question: q,
      chosenIndex,
      answeredWithDoubt,
      savedTrapToStudy,
      selectedRootCause,
      onSelectRootCause,
      onFlagDoubt,
      onSaveTrap,
      onSaveAndTrainVariation,
      hideFollowUpVariation,
    } = params;
    const isCorrect = chosenIndex === q.correctIndex;
    const needsRemediation = !isCorrect || Boolean(answeredWithDoubt);
    const correctReasonText = q.correctReason || q.explanation;
    const distractors = (q.distractorAnalysis ?? [])
      .filter((d) => d.optionIndex !== q.correctIndex && d.reason)
      .sort((a, b) => a.optionIndex - b.optionIndex);

    return (
      <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs leading-relaxed">
        {correctReasonText && (
          <div className="space-y-1">
            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
              1. Por que a alternativa {String.fromCharCode(65 + q.correctIndex)} resolve o cenário
            </div>
            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
              {correctReasonText}
            </p>
          </div>
        )}

        {distractors.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              2. Por que as demais alternativas estão incorretas neste contexto
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-400">
              {distractors.map((d) => {
                const letter = String.fromCharCode(65 + d.optionIndex);
                const wasChosen = chosenIndex === d.optionIndex;
                return (
                  <li key={d.optionIndex} className="whitespace-pre-wrap break-words">
                    <span
                      className={`font-mono font-semibold mr-1.5 ${
                        wasChosen
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {letter})
                    </span>
                    {wasChosen && (
                      <span className="text-red-600 dark:text-red-400 font-medium mr-1">
                        [Sua escolha]
                      </span>
                    )}
                    <span>{d.reason}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {q.goldenRule && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-amber-950 dark:text-amber-200">
            <span className="font-semibold">3. Pegadinha de Prova / Regra de Ouro: </span>
            <span className="whitespace-pre-wrap break-words">{q.goldenRule}</span>
          </div>
        )}

        {needsRemediation && onSelectRootCause && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3 py-2 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Causa raiz deste erro / dúvida (alimenta sua aba de Revisão):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['conceito', 'pegadinha', 'confusao_servicos', 'atencao'] as ErrorRootCause[]).map(
                (cause) => {
                  const meta = ERROR_ROOT_CAUSE_META[cause];
                  const active = selectedRootCause === cause;
                  return (
                    <button
                      key={cause}
                      type="button"
                      onClick={() => onSelectRootCause(cause)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-blue-400'
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {savedTrapToStudy ? (
            <button
              type="button"
              onClick={onOpenCaderno}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 hover:underline whitespace-nowrap"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Fixado (Flashcard + Lousa) · Ver Caderno</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSaveTrap}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                needsRemediation
                  ? 'text-slate-900 dark:text-slate-100 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 hover:bg-amber-200/70 dark:hover:bg-amber-900/60'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
              <span>
                {needsRemediation
                  ? 'Fixar erro em 1 clique (Flashcard + Lousa)'
                  : 'Salvar pegadinha (Flashcard + Lousa)'}
              </span>
            </button>
          )}

          {needsRemediation && onSaveAndTrainVariation && !hideFollowUpVariation && (
            <button
              type="button"
              disabled={isSending}
              onClick={onSaveAndTrainVariation}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <span>
                {savedTrapToStudy ? 'Treinar novo cenário deste gap' : 'Fixar e treinar variação'}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}

          {isCorrect && !answeredWithDoubt && (
            <button
              type="button"
              onClick={onFlagDoubt}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Respondi com dúvida (reforçar)</span>
            </button>
          )}

          {answeredWithDoubt && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Marcada para reforço 70/30</span>
            </span>
          )}
        </div>
      </div>
    );
  };

  const activeSubjectCustomDocs = useMemo(
    () =>
      customOfficialDocs.filter(
        (d) => !activeSubject || d.subjectId === activeSubject.id || d.subjectId === '__all__'
      ),
    [customOfficialDocs, activeSubject]
  );

  const matchedCatalogDocs = useMemo(
    () =>
      findMatchingOfficialDocs({
        subjectName: activeSubject?.name ?? certTrimmed,
        topic: liveDocsTopic || explainTopic || reviewTopic,
        targetLabel,
        limit: 4,
      }),
    [activeSubject?.name, certTrimmed, liveDocsTopic, explainTopic, reviewTopic, targetLabel]
  );

  const liveDocsBucketKey = `${activeSubject?.id || certTrimmed || 'geral'}::${targetCacheKey}`;
  const currentLiveDocs = liveDocsByKey[liveDocsBucketKey] ?? null;

  const handleConsultLiveOfficialDocs = async (forceRefresh = true) => {
    if (isConsultingLiveDocs) return;
    setIsConsultingLiveDocs(true);
    setLiveDocsError(null);
    setShowOfficialDocsPanel(true);

    try {
      const res = await apiFetch('/api/tutor/official-docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutorTarget,
          subjectName: activeSubject?.name ?? certTrimmed ?? 'Estudos Gerais',
          topic: liveDocsTopic.trim() || explainTopic.trim() || reviewTopic.trim(),
          customOfficialDocs: activeSubjectCustomDocs,
          liveSearch: true,
          forceRefresh,
        }),
      });
      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler a documentação oficial retornada.'
      );
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível consultar a documentação oficial.');
      }
      setLiveDocsByKey((prev) => ({
        ...prev,
        [liveDocsBucketKey]: {
          digest: String(data?.liveDigest ?? '').trim(),
          sources: Array.isArray(data?.officialSources) ? data.officialSources : [],
          fetchedAt: String(data?.fetchedAt ?? new Date().toISOString()),
          usedLiveSearch: Boolean(data?.usedLiveSearch),
        },
      }));
    } catch (err) {
      setLiveDocsError(
        err instanceof Error ? err.message : 'Falha ao consultar fontes oficiais.'
      );
    } finally {
      setIsConsultingLiveDocs(false);
    }
  };

  const handleAddCustomOfficialDoc = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newDocTitle.trim();
    if (!title) return;
    const rawUrl = newDocUrl.trim();
    const safeUrl = rawUrl ? toSafeExternalUrl(rawUrl) : null;
    if (rawUrl && !safeUrl) {
      setLiveDocsError('Informe uma URL válida iniciando com https:// ou http://.');
      return;
    }
    setLiveDocsError(null);
    const entry: CustomOfficialDocEntry = {
      id: `cdoc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      subjectId: activeSubject?.id || '__all__',
      title,
      url: safeUrl ?? undefined,
      notes: newDocNotes.trim() || undefined,
      addedAt: new Date().toISOString(),
    };
    const next = [entry, ...customOfficialDocs];
    setCustomOfficialDocs(next);
    saveCustomOfficialDocs(next);
    setNewDocTitle('');
    setNewDocUrl('');
    setNewDocNotes('');
  };

  const handleRemoveCustomOfficialDoc = (docId: string) => {
    const next = customOfficialDocs.filter((d) => d.id !== docId);
    setCustomOfficialDocs(next);
    saveCustomOfficialDocs(next);
  };
  const activeLessonBucketKey = activeSubject ? `${activeSubject.id}::${targetCacheKey}` : '';
  const activeSubjectLessons = activeLessonBucketKey
    ? [...(explanationsBySubject[activeLessonBucketKey] ?? [])].sort(
        (a, b) => a.lessonNumber - b.lessonNumber
      )
    : [];
  const selectedLessonId = activeLessonBucketKey
    ? selectedLessonIdByKey[activeLessonBucketKey]
    : undefined;
  const activeLesson =
    activeSubjectLessons.find((l) => l.id === selectedLessonId) ??
    activeSubjectLessons[activeSubjectLessons.length - 1];
  const activeLessonIndex = activeLesson
    ? activeSubjectLessons.findIndex((l) => l.id === activeLesson.id)
    : -1;
  const nextLessonNumberForActive =
    activeSubjectLessons.length > 0
      ? Math.max(...activeSubjectLessons.map((l) => l.lessonNumber)) + 1
      : 1;

  const handleDeleteLesson = (lessonId: string) => {
    if (!activeLessonBucketKey) return;
    setExplanationsBySubject((prev) => {
      const current = prev[activeLessonBucketKey] ?? [];
      const remaining = current
        .filter((l) => l.id !== lessonId)
        .sort((a, b) => a.lessonNumber - b.lessonNumber)
        .map((l, idx) => ({ ...l, lessonNumber: idx + 1 }));
      const next = { ...prev };
      if (remaining.length > 0) {
        next[activeLessonBucketKey] = remaining;
      } else {
        delete next[activeLessonBucketKey];
      }
      saveExplanationsCache(next);
      return next;
    });
  };

  const activeReview = activeSubject
    ? reviewsBySubject[`${activeSubject.id}::${targetCacheKey}`]
    : undefined;

  const activeSubjectDeckIds = new Set(
    state.decks
      .filter((d) => activeSubject && d.subjectId === activeSubject.id)
      .map((d) => d.id)
  );
  const activeSubjectAllCards = state.cards.filter((c) => activeSubjectDeckIds.has(c.deckId));
  const activeSubjectDueOrHardCards = activeSubjectAllCards
    .filter((c) => isCardDue(c) || (c.hardCount ?? 0) > 0 || c.easeFactor < 2.35)
    .sort((a, b) => (b.hardCount ?? 0) - (a.hardCount ?? 0));
  const inlineReviewQueue =
    cardQueueFilter === 'due_or_hard' ? activeSubjectDueOrHardCards : activeSubjectAllCards;
  const currentInlineCard = inlineReviewQueue[0];

  useEffect(() => {
    setShowReviewCardBack(false);
    setShowReviewCardHint(false);
  }, [selectedSubjectId, cardQueueFilter, currentInlineCard?.id]);

  // Quick topic suggestions combining local study items + target-mode suggestions
  const subjectTopicSuggestions: string[] = (() => {
    if (!activeSubject) return [];
    const suggestions: string[] = [];
    const seen = new Set<string>();
    const addSuggestion = (raw: unknown) => {
      const clean = String(raw ?? '').trim();
      if (!clean || clean.length < 3) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      suggestions.push(clean);
    };

    for (const wp of weakPoints) {
      if (wp.subjectId === activeSubject.id && wp.severity !== 'resolved') {
        addSuggestion(wp.topic);
      }
    }
    for (const targetTopic of getTargetTopicSuggestions(activeSubject.name, tutorTarget)) {
      addSuggestion(targetTopic);
    }
    for (const note of state.notes) {
      if (note.subjectId === activeSubject.id) {
        addSuggestion(note.title);
        for (const line of String(note.cues ?? '').split('\n')) {
          const stripped = line.replace(/^[-•*\s]+/, '').trim();
          if (stripped && !stripped.startsWith('http')) addSuggestion(stripped);
        }
      }
    }
    const deckIds = new Set(
      state.decks.filter((d) => d.subjectId === activeSubject.id).map((d) => d.id)
    );
    for (const card of state.cards) {
      if (deckIds.has(card.deckId)) {
        addSuggestion(String(card.front ?? '').slice(0, 75));
      }
    }
    return suggestions.slice(0, 8);
  })();

  return (
    <div className="space-y-6">
      {/* Professor Target Mode Switcher (Geral | Professor para Concurso | Certificação X) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {isConcursoMode ? (
              <Scale className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            ) : isCertMode ? (
              <Award className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            ) : (
              <GraduationCap className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                {isConcursoMode
                  ? 'Modo Professor para Concurso Público'
                  : isCertMode
                  ? 'Modo Professor para Certificação'
                  : 'Modo Professor Geral (Livre)'}
              </div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {targetLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isConcursoMode
                  ? 'Aulas, simulados, revisões e quadro negro ajustados para banca, lei seca e questões de concurso.'
                  : isCertMode
                  ? 'Aulas, cenários práticos, simulados e lousas direcionados ao exame da certificação escolhida.'
                  : 'Professor guiado livremente pelas suas matérias, materiais do Drive e anotações.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Quick 1-click toggle button for "Professor para Concurso" */}
            <button
              type="button"
              onClick={() =>
                onChangeTutorTarget({
                  ...tutorTarget,
                  mode: isConcursoMode ? 'geral' : 'concurso',
                })
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                isConcursoMode
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white'
              }`}
            >
              <Scale className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isConcursoMode
                  ? 'Professor para Concurso: Ativo'
                  : 'Ativar Professor para Concurso'}
              </span>
            </button>

            {/* Mode Segmented Selector */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'geral', label: 'Estudo Geral' },
                  { id: 'concurso', label: 'Concurso' },
                  { id: 'certificacao', label: 'Certificação X' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeTutorTarget({
                      ...tutorTarget,
                      mode: item.id,
                    });
                    syncSubjectForCertification(item.id, tutorTarget.certificationName);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    tutorTarget.mode === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sub-configuration for Concurso mode */}
        {isConcursoMode && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'trf3_admin', label: 'TRF-3 · Área Admin' },
                    { id: 'trf3_ti', label: 'TRF-3 · Técnico TI' },
                    { id: 'custom', label: 'Outro concurso' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      onChangeTutorTarget({
                        ...tutorTarget,
                        concursoPreset: sub.id,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      tutorTarget.concursoPreset === sub.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {tutorTarget.concursoPreset === 'custom' && (
                <input
                  type="text"
                  value={tutorTarget.customConcursoName}
                  onChange={(e) =>
                    onChangeTutorTarget({
                      ...tutorTarget,
                      customConcursoName: e.target.value,
                    })
                  }
                  placeholder="Ex: TJ-SP Escrevente (Vunesp), PF Agente (Cebraspe)..."
                  aria-label="Nome do concurso público"
                  className="min-w-[260px] flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              )}
            </div>

            {isTrf3Preset && (
              <button
                type="button"
                onClick={() =>
                  onApplyTrf3Subjects(tutorTarget.concursoPreset === 'trf3_ti' ? 'ti' : 'admin')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap self-start lg:self-auto"
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Carregar matérias do edital TRF-3</span>
              </button>
            )}
          </div>
        )}

        {/* Sub-configuration for Certificação X mode */}
        {isCertMode && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="tutor-certification-input"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Certificação alvo:
              </label>
              <input
                id="tutor-certification-input"
                type="text"
                value={tutorTarget.certificationName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  onChangeTutorTarget({
                    ...tutorTarget,
                    certificationName: nextName,
                  });
                  syncSubjectForCertification('certificacao', nextName, state.subjects, true);
                }}
                placeholder="Digite a certificação ou código (ex: AZ-900, SC-200, SC-300, AZ-500, SC-401, SC-100...)"
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {certTrimmed.length > 0 && !matchedCertSubject && !activeMicrosoftStage && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 px-3 py-2 text-xs">
                <span className="text-amber-800 dark:text-amber-200">
                  Nenhuma matéria equivalente encontrada para{' '}
                  <strong className="font-semibold">{certTrimmed}</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const created = onCreateSubject(certTrimmed);
                    setSelectedSubjectId(created.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <span>+ Criar matéria para esta certificação</span>
                </button>
              </div>
            )}

            {/* Progressive Microsoft Trail (AZ-900 + Security Stages 1 to 5) */}
            {(() => {
              const totalSteps = MICROSOFT_SECURITY_TRAIL.length;
              const registeredTrailCount = MICROSOFT_SECURITY_TRAIL.filter((stage) =>
                Boolean(findMatchingSubjectForCertification(stage.targetValue, state.subjects))
              ).length;
              const activeIdx = activeMicrosoftStage
                ? MICROSOFT_SECURITY_TRAIL.findIndex((s) => s.code === activeMicrosoftStage.code)
                : -1;
              const progressPct =
                activeIdx >= 0
                  ? Math.round(((activeIdx + 1) / totalSteps) * 100)
                  : Math.round((1 / totalSteps) * 100);

              return (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Trilha Microsoft · Ordem Progressiva (AZ-900 + Etapas 1 a 5)
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Clique em qualquer etapa para criar a matéria numerada automaticamente (se faltar) e sincronizar a aula.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      <span>
                        {activeMicrosoftStage
                          ? `Etapa ${activeMicrosoftStage.stage} · ${activeMicrosoftStage.code}`
                          : 'Base AZ-900 / Etapa 1 (SC-200)'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {registeredTrailCount}/{totalSteps} matérias
                      </span>
                    </div>
                  </div>

                  {/* Journey Progress Track */}
                  <div className="space-y-1.5" aria-label="Progresso na Trilha Microsoft">
                    <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {MICROSOFT_SECURITY_TRAIL.map((stage, idx) => {
                        const reached = activeIdx >= idx;
                        const isCurr = activeIdx === idx;
                        return (
                          <div
                            key={`track-${stage.code}`}
                            className={`truncate ${
                              isCurr
                                ? 'text-blue-600 dark:text-blue-400 font-semibold'
                                : reached
                                  ? 'text-slate-600 dark:text-slate-300'
                                  : ''
                            }`}
                          >
                            {stage.stage}. {stage.code}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ordered Stage Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
                    {MICROSOFT_SECURITY_TRAIL.map((stage) => {
                      const isSelected = activeMicrosoftStage?.code === stage.code;
                      const stageSubject = findMatchingSubjectForCertification(
                        stage.targetValue,
                        state.subjects
                      );

                      return (
                        <button
                          key={stage.code}
                          type="button"
                          onClick={() => selectMicrosoftTrailStage(stage)}
                          className={`text-left rounded-lg border p-3 transition-colors flex flex-col justify-between gap-2 ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/75 dark:bg-blue-950/35'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-400 dark:hover:border-blue-700'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                              <span
                                className={`font-semibold ${
                                  isSelected
                                    ? 'text-blue-700 dark:text-blue-300'
                                    : stage.stage === 1
                                      ? 'text-slate-700 dark:text-slate-200'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {stage.badgeLabel}
                              </span>
                              <span
                                className={`shrink-0 ${
                                  isSelected
                                    ? 'text-blue-700 dark:text-blue-300 font-medium'
                                    : stageSubject
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {isSelected ? 'Ativa' : stageSubject ? 'Criada' : 'Auto'}
                              </span>
                            </div>

                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                {stage.roleTitle}
                              </div>
                              <div className="text-[11px] font-mono font-medium text-blue-600 dark:text-blue-400 mt-0.5">
                                Microsoft {stage.code} · {stage.pillarLabel}
                              </div>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {stage.domainsSummary}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {activeMicrosoftStage && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3.5 py-2.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {activeMicrosoftStage.badgeLabel} · {activeMicrosoftStage.pillarLabel}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {activeMicrosoftStage.rationale}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {activeMicrosoftStage.previousStageConnection}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                Outras certificações:
              </span>
              {OTHER_CERTIFICATION_PRESETS.map((cert) => {
                const isSelected =
                  (tutorTarget.certificationName ?? '').trim().toLowerCase() ===
                  cert.toLowerCase();
                return (
                  <button
                    key={cert}
                    type="button"
                    onClick={() => {
                      onChangeTutorTarget({
                        ...tutorTarget,
                        mode: 'certificacao',
                        certificationName: cert,
                      });
                      syncSubjectForCertification('certificacao', cert);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                    }`}
                  >
                    {cert}
                  </button>
                );
              })}
            </div>

            {blueprintCoverage.blueprint && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowBlueprintPanel((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-900/70 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Award className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Blueprint Oficial · {blueprintCoverage.blueprint.officialTitle}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {blueprintCoverage.domains.length} domínios ponderados
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                    <span>{showBlueprintPanel ? 'Ocultar domínios' : 'Ver domínios & treinar'}</span>
                    {showBlueprintPanel ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                {showBlueprintPanel && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {blueprintCoverage.domains.map((dom) => (
                      <div
                        key={dom.domain}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              {dom.domain}
                            </span>
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                              {dom.weightLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {dom.subtopics[0]}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            <span>
                              {dom.attempts > 0
                                ? `${dom.accuracyPct}% (${dom.correctCount}/${dom.attempts})`
                                : 'Sem tentativas'}
                            </span>
                            {dom.activeGaps > 0 && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                · {dom.activeGaps} gap(s)
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isSending}
                            onClick={() => {
                              const targetSubj = ensureSubjectForTrapSave();
                              setActiveTab('chat');
                              void sendMessage(
                                `Quero treinar especificamente o domínio "${dom.domain}" (${dom.weightLabel}) do blueprint oficial ${blueprintCoverage.blueprint!.code}. Gere 1 cenário situacional realista exigindo decisão técnica de prova.`,
                                targetSubj.id,
                                'quiz'
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>Simular domínio</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs inside Professor Particular */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <MessageSquare className="h-4 w-4 shrink-0" />
            <span>Aula e Chat Guiado</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('explanations')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'explanations'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            <span>Explicações Detalhadas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'review'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>Revisão</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-2">
          <label
            htmlFor="tutor-global-subject"
            className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
          >
            Matéria selecionada:
          </label>
          <select
            id="tutor-global-subject"
            value={selectedSubjectId}
            onChange={(e) => handleManualSubjectSelect(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            {selectedSubjectId === '' && (
              <option value="">
                {isCertMode
                  ? 'Nenhuma matéria para esta certificação'
                  : 'Selecione uma matéria'}
              </option>
            )}
            {state.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {onOpenSimulado && (
            <button
              type="button"
              onClick={onOpenSimulado}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-lg transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Simulado cronometrado</span>
            </button>
          )}
        </div>
      </div>

      {isSc200Active && (
        <SecurityBrainRefCard
          examCode="SC-200"
          variant="tutor"
          activeRef={sc200DriveRef}
        />
      )}

      {/* Professor's Official Documentation Knowledge Base Bar & Collapsible Inspector */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookMarked className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                <span>Banco de documentação oficial do professor</span>
                <span className="font-mono tabular-nums text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  ({matchedCatalogDocs.length} oficial{matchedCatalogDocs.length === 1 ? '' : 'is'}
                  {activeSubjectCustomDocs.length > 0
                    ? ` + ${activeSubjectCustomDocs.length} própria${activeSubjectCustomDocs.length === 1 ? '' : 's'}`
                    : ''}
                  )
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {matchedCatalogDocs.length > 0
                  ? matchedCatalogDocs.map((d) => d.authority).join(' · ') +
                    ' — ' +
                    matchedCatalogDocs[0].title
                  : 'Nenhuma doc catalogada automaticamente para esta matéria; o professor consulta fontes oficiais na web quando necessário.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleConsultLiveOfficialDocs(true)}
              disabled={isConsultingLiveDocs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Globe className={`h-3.5 w-3.5 ${isConsultingLiveDocs ? 'animate-spin' : ''}`} />
              <span>{isConsultingLiveDocs ? 'Consultando...' : 'Consultar web oficial'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOfficialDocsPanel((prev) => !prev)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>{showOfficialDocsPanel ? 'Ocultar fontes' : 'Ver fontes oficiais'}</span>
              {showOfficialDocsPanel ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {showOfficialDocsPanel && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4 bg-slate-50/50 dark:bg-slate-950/40">
            {/* Live Official Docs Query Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={liveDocsTopic}
                onChange={(e) => setLiveDocsTopic(e.target.value)}
                placeholder={`Filtrar/consultar tópico oficial para ${activeSubject?.name ?? targetLabel} (ex: Conditional Access, art. 37, KQL summarize...)`}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() => void handleConsultLiveOfficialDocs(true)}
                disabled={isConsultingLiveDocs}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isConsultingLiveDocs ? 'animate-spin' : ''}`} />
                <span>Buscar / atualizar na doc oficial</span>
              </button>
            </div>

            {liveDocsError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {liveDocsError}
              </div>
            )}

            {currentLiveDocs && (currentLiveDocs.digest || currentLiveDocs.sources.length > 0) && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-900/70 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-700 dark:text-blue-300">
                    Resumo consultado na documentação oficial online
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {new Date(currentLiveDocs.fetchedAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {currentLiveDocs.digest && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {currentLiveDocs.digest}
                  </p>
                )}
                {currentLiveDocs.sources.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {currentLiveDocs.sources.map((src) => {
                      const safeUri = toSafeExternalUrl(src.uri);
                      if (!safeUri) return null;
                      return (
                        <a
                          key={safeUri}
                          href={safeUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-md hover:underline max-w-xs truncate"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Matched Curated Authoritative Entries */}
            {matchedCatalogDocs.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {matchedCatalogDocs.map((doc) => {
                  const safeDocUrl = toSafeExternalUrl(doc.url);
                  return (
                  <div
                    key={doc.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {doc.authority}
                        </span>
                        {safeDocUrl && (
                          <a
                            href={safeDocUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0"
                          >
                            <span>Abrir oficial</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {doc.title}
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {doc.summary}
                      </p>
                      <ul className="space-y-1 pt-1 text-[11px] text-slate-700 dark:text-slate-300">
                        {doc.keyPoints.slice(0, 2).map((kp, idx) => (
                          <li key={idx} className="leading-snug">
                            • {kp}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {doc.secondaryUrls && doc.secondaryUrls.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                        {doc.secondaryUrls.map((sec) => {
                          const safeSecUri = toSafeExternalUrl(sec.uri);
                          if (!safeSecUri) return null;
                          return (
                            <a
                              key={safeSecUri}
                              href={safeSecUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate max-w-full"
                            >
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{sec.title}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            )}

            {/* User Custom Official References for Active Subject */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Adicionar documentação ou norma oficial própria ({activeSubject?.name ?? 'Geral'})
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cole links oficiais (ex: portaria, edital, RFC, página do Microsoft Learn) ou trechos literais para o professor consultar prioritariamente nas aulas desta matéria.
                </p>
              </div>

              <form onSubmit={handleAddCustomOfficialDoc} className="grid grid-cols-1 md:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Título da norma ou guia oficial"
                  className="md:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="url"
                  value={newDocUrl}
                  onChange={(e) => setNewDocUrl(e.target.value)}
                  placeholder="https://learn.microsoft.com/... (opcional)"
                  className="md:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={newDocNotes}
                  onChange={(e) => setNewDocNotes(e.target.value)}
                  placeholder="Artigo, regra exata ou observação (opcional)"
                  className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!newDocTitle.trim()}
                  className="md:col-span-1 inline-flex items-center justify-center px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors"
                >
                  Adicionar
                </button>
              </form>

              {activeSubjectCustomDocs.length > 0 && (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeSubjectCustomDocs.map((cd) => (
                    <li key={cd.id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                          <span>{cd.title}</span>
                          {(() => {
                            const safeCustomUrl = toSafeExternalUrl(cd.url);
                            if (!safeCustomUrl) return null;
                            return (
                              <a
                                href={safeCustomUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>Abrir link</span>
                              </a>
                            );
                          })()}
                        </div>
                        {cd.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                            {cd.notes}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomOfficialDoc(cd.id)}
                        aria-label="Remover documentação própria"
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {activeTab === 'review' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Revision Subject Queue & Session Controls */}
          <aside className="lg:col-span-4 space-y-5">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Sessão focada em revisão
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Revise cartões pendentes, teste sua memória com perguntas de recordação ativa e reforce os pontos que mais caem.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Matérias para revisar
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {subjectStats.map((st) => {
                    const isSelected = st.subject.id === activeSubject?.id;
                    const urgentCount = st.dueCount + st.strugglingCount;
                    return (
                      <li key={st.subject.id} className="py-2 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => handleManualSubjectSelect(st.subject.id)}
                          className={`w-full flex items-center justify-between gap-2 text-left px-2.5 py-2 rounded-lg transition-colors ${
                            isSelected
                              ? 'bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: st.subject.color }}
                              aria-hidden="true"
                            />
                            <span className="text-sm truncate">{st.subject.name}</span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                            {urgentCount > 0 ? `${st.dueCount} pend · ${st.strugglingCount} dif` : `${st.totalCards} cartões`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenerateReviewSession();
                }}
                className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="review-topic-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Recorte ou tópico para revisar (opcional)
                  </label>
                  <input
                    id="review-topic-input"
                    type="text"
                    value={reviewTopic}
                    onChange={(e) => setReviewTopic(e.target.value)}
                    placeholder={`Ex: revisão geral de ${activeSubject?.name ?? 'matéria'}...`}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {subjectTopicSuggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Tópicos prioritários dos seus registros:
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {subjectTopicSuggestions.slice(0, 4).map((suggestion, idx) => (
                        <button
                          key={`rev-${suggestion}-${idx}`}
                          type="button"
                          onClick={() => handleGenerateReviewSession(suggestion)}
                          disabled={isReviewLoading}
                          className="text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors truncate"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Foco da revisão
                  </div>
                  <div className="space-y-1.5">
                    {REVISION_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReviewFocusMode(opt.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                          reviewFocusMode === opt.id
                            ? 'border-blue-600 dark:border-blue-500 bg-slate-50 dark:bg-slate-800/60'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.hint}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isReviewLoading || !activeSubject}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <RotateCcw className={`h-4 w-4 ${isReviewLoading ? 'animate-spin' : ''}`} />
                  <span>
                    {isReviewLoading ? 'Montando revisão...' : 'Gerar revisão com o professor'}
                  </span>
                </button>
              </form>
            </section>
          </aside>

          {/* Right Column: Instant SM-2 Flashcard Queue + AI Guided Review Session */}
          <section className="lg:col-span-8 space-y-5">
            {/* Inline SM-2 Flashcard Queue (Always available without consuming API quota) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                    Revisão rápida de cartões — {activeSubject?.name ?? 'Matéria'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {activeSubjectDueOrHardCards.length} pendente(s) ou difíceis · {activeSubjectAllCards.length} no total · {reviewedInSessionCount} revisado(s) agora
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCardQueueFilter('due_or_hard')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      cardQueueFilter === 'due_or_hard'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Pendentes e difíceis
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardQueueFilter('all')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      cardQueueFilter === 'all'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Todos ({activeSubjectAllCards.length})
                  </button>
                </div>
              </div>

              {activeSubjectAllCards.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Ainda não há flashcards cadastrados nesta matéria. Gere a revisão abaixo ou salve sugestões do professor para criar sua fila.
                </p>
              ) : !currentInlineCard ? (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Todos os cartões pendentes e difíceis desta matéria foram revisados.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCardQueueFilter('all')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Revisar todos os {activeSubjectAllCards.length} cartões
                  </button>
                </div>
              ) : (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      Restantes na fila: {inlineReviewQueue.length}
                      {(currentInlineCard.hardCount ?? 0) > 0
                        ? ` · marcado difícil ${currentInlineCard.hardCount}x`
                        : ''}
                    </span>
                    {currentInlineCard.hint && !showReviewCardBack && (
                      <button
                        type="button"
                        onClick={() => setShowReviewCardHint((prev) => !prev)}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {showReviewCardHint ? 'Ocultar dica' : 'Ver dica'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                      {currentInlineCard.front}
                    </p>
                    {showReviewCardHint && currentInlineCard.hint && !showReviewCardBack && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Dica: {currentInlineCard.hint}
                      </p>
                    )}
                  </div>

                  {showReviewCardBack ? (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                        {currentInlineCard.back}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onReviewCard(currentInlineCard.id, 'hard');
                            setShowReviewCardBack(false);
                            setReviewedInSessionCount((c) => c + 1);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 hover:bg-red-100 dark:hover:bg-red-950/70 rounded-lg transition-colors"
                        >
                          Difícil (rever em breve)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onReviewCard(currentInlineCard.id, 'good');
                            setShowReviewCardBack(false);
                            setReviewedInSessionCount((c) => c + 1);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                        >
                          Bom (lembrei)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onReviewCard(currentInlineCard.id, 'easy');
                            setShowReviewCardBack(false);
                            setReviewedInSessionCount((c) => c + 1);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 rounded-lg transition-colors"
                        >
                          Fácil (espaçar mais)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowReviewCardBack(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Mostrar resposta</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Curated Confusable Service Pairs for Active Exam */}
            {(() => {
              const activeExamCode = extractExamCode(activeAdaptiveCertKey);
              const curatedPairs = activeExamCode
                ? CURATED_CONFUSABLE_SERVICE_PAIRS[activeExamCode]
                : [];
              if (curatedPairs.length === 0) return null;
              return (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        <span>Pares confundíveis em foco ({activeExamCode})</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Comparativo direto para evitar erro por confusão entre serviços parecidos.
                      </p>
                    </div>
                    {onOpenSimulado && (
                      <button
                        type="button"
                        onClick={onOpenSimulado}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        <span>Testar no simulado</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {curatedPairs.map((pair, idx) => (
                      <div
                        key={`${pair.conceptA}-${pair.conceptB}-${idx}`}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1.5"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {pair.conceptA}{' '}
                          <span className="text-slate-400 font-normal">×</span>{' '}
                          {pair.conceptB}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {pair.difference}
                        </p>
                        <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          Pegadinha de prova: {pair.examTrap}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {pendingJob && pendingJob.kind === 'tutor_review' && (
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
                  {pendingJob.status === 'retrying'
                    ? 'Executando nova tentativa automática da sessão de revisão no backend...'
                    : `Limite 429 detectado — o backend montará sua revisão automaticamente em ${pendingJob.remainingSeconds}s.`}
                </span>
                <span className="font-mono tabular-nums font-semibold shrink-0">
                  {pendingJob.remainingSeconds}s
                </span>
              </div>
            )}

            {reviewError && (
              <ApiQuotaNotice
                message={quotaErrorInfo?.message ?? reviewError}
                isRateLimited={quotaErrorInfo?.isRateLimited}
                retryAfterSeconds={cooldownSeconds}
                usedFallback={quotaErrorInfo?.usedFallback}
                fallbackLabel={quotaErrorInfo?.fallbackLabel}
              />
            )}

            {isReviewLoading && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                  <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
                  <span>
                    Preparando bateria de revisão para {activeSubject?.name ?? 'a matéria'}...
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Selecionando perguntas de recordação ativa, pares de comparação, pontos-chave e questões comentadas.
                </p>
              </div>
            )}

            {!isReviewLoading && !activeReview ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
                <RotateCcw className="h-9 w-9 text-slate-400 mx-auto" />
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Nenhuma bateria de revisão gerada para {activeSubject?.name ?? 'esta matéria'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Gere uma sessão focada para receber perguntas de recordação ativa, comparações de conceitos e quiz rápido com correção comentada.
                  </p>
                </div>
                {activeSubject && (
                  <button
                    type="button"
                    onClick={() => handleGenerateReviewSession()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    <Lightbulb className="h-4 w-4" />
                    <span>Iniciar revisão de {activeSubject.name}</span>
                  </button>
                )}
              </div>
            ) : (
              activeReview && (
                <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                  {/* Review Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        {activeReview.subjectName} ·{' '}
                        {REVISION_MODE_OPTIONS.find((m) => m.id === activeReview.focusMode)
                          ?.label ?? 'Revisão'}
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
                        {activeReview.title}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {savedReviewNoteKeys.has(
                        `${activeReview.subjectId}-${activeReview.generatedAt}`
                      ) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Salvo em Anotações</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const noteCues = activeReview.keyPoints
                              .map((p) => `- ${p}`)
                              .join('\n');
                            const noteContent = [
                              activeReview.overview,
                              activeReview.keyPoints.length > 0
                                ? `Pontos-chave de revisão:\n${activeReview.keyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n')}`
                                : '',
                              activeReview.confusionPairs.length > 0
                                ? `Não confunda:\n${activeReview.confusionPairs.map((cp) => `• ${cp.conceptA} vs ${cp.conceptB}: ${cp.difference}`).join('\n')}`
                                : '',
                              activeReview.recallQuestions.length > 0
                                ? `Perguntas de recordação:\n${activeReview.recallQuestions.map((rq, i) => `${i + 1}. ${rq.question}\nResposta: ${rq.expectedAnswer}`).join('\n\n')}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join('\n\n');

                            onSaveExplanationNote(
                              activeReview.subjectId || activeSubject?.id || '',
                              `Revisão: ${activeReview.title}`,
                              noteCues,
                              noteContent,
                              activeReview.keyPoints.slice(0, 2).join(' · ')
                            );
                            setSavedReviewNoteKeys((prev) =>
                              new Set(prev).add(
                                `${activeReview.subjectId}-${activeReview.generatedAt}`
                              )
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <NotebookPen className="h-3.5 w-3.5" />
                          <span>Salvar resumo</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const boardKey = `rev-${activeReview.subjectId}-${activeReview.generatedAt}`;
                          if (savedBoardKeys.has(boardKey)) {
                            onOpenCaderno();
                            return;
                          }
                          onCreateChalkboardEntry(
                            revisionToChalkboardDraft(activeReview, 'Sessão de revisão')
                          );
                          setSavedBoardKeys((prev) => new Set(prev).add(boardKey));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>
                          {savedBoardKeys.has(`rev-${activeReview.subjectId}-${activeReview.generatedAt}`)
                            ? 'Ver lousa no Caderno'
                            : 'Passar para o Caderno'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('chat');
                          sendMessage(
                            `Estou revisando "${activeReview.title}" (${activeReview.subjectName}). Quero tirar dúvidas sobre os pontos que errei na revisão.`,
                            activeReview.subjectId || activeSubject?.id,
                            'quiz'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Praticar no Chat</span>
                      </button>
                    </div>
                  </div>

                  {(activeReview.groundingStatus === 'unverified' ||
                    !(activeReview.officialSources && activeReview.officialSources.length > 0)) && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                      <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Não verificado: </span>
                        <span>
                          {activeReview.unverifiedWarning ||
                            'Esta sessão foi gerada sem fontes oficiais verificadas anexadas. Confira na documentação oficial antes da prova.'}
                        </span>
                      </div>
                    </div>
                  )}

                  {activeReview.overview && (
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {activeReview.overview}
                    </p>
                  )}

                  {/* Key Points */}
                  {activeReview.keyPoints.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Pontos-chave para fixação
                      </h3>
                      <ol className="space-y-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                        {activeReview.keyPoints.map((point, idx) => (
                          <li
                            key={idx}
                            className="flex items-baseline gap-2.5 leading-relaxed"
                          >
                            <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Confusion Pairs (AI + Curated Exam Pairs) */}
                  {(() => {
                    const activeExamCode = extractExamCode(activeAdaptiveCertKey);
                    const curatedPairs = activeExamCode
                      ? CURATED_CONFUSABLE_SERVICE_PAIRS[activeExamCode]
                      : [];
                    const mergedPairs = [...activeReview.confusionPairs];
                    for (const cp of curatedPairs) {
                      const alreadyPresent = mergedPairs.some(
                        (p) =>
                          p.conceptA.toLowerCase() === cp.conceptA.toLowerCase() &&
                          p.conceptB.toLowerCase() === cp.conceptB.toLowerCase()
                      );
                      if (!alreadyPresent) {
                        mergedPairs.push({
                          conceptA: cp.conceptA,
                          conceptB: cp.conceptB,
                          difference: `${cp.difference} (${cp.examTrap})`,
                        });
                      }
                    }
                    if (mergedPairs.length === 0) return null;
                    return (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Não confunda
                        </h3>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                          {mergedPairs.map((pair, idx) => (
                            <div key={idx} className="p-3.5 space-y-1">
                              <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {pair.conceptA}{' '}
                                <span className="text-slate-400 font-normal">vs</span>{' '}
                                {pair.conceptB}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {pair.difference}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Active Recall Questions */}
                  {activeReview.recallQuestions.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Recordação ativa — tente responder antes de abrir o gabarito
                      </h3>
                      <div className="space-y-4">
                        {activeReview.recallQuestions.map((rq, idx) => {
                          const rKey = `${activeReview.generatedAt}-rq-${idx}`;
                          const isRevealed = revealedRecallKeys.has(rKey);
                          const grade = recallSelfGrades[rKey];
                          return (
                            <div
                              key={rKey}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                            >
                              <div className="space-y-1">
                                <div className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                                  Pergunta {idx + 1}
                                </div>
                                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                                  {rq.question}
                                </p>
                                {rq.tip && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Dica: {rq.tip}
                                  </p>
                                )}
                              </div>

                              <textarea
                                rows={2}
                                value={recallDrafts[rKey] ?? ''}
                                onChange={(e) =>
                                  setRecallDrafts((prev) => ({
                                    ...prev,
                                    [rKey]: e.target.value,
                                  }))
                                }
                                placeholder="Escreva sua resposta de memória..."
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedRecallKeys((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(rKey)) next.delete(rKey);
                                      else next.add(rKey);
                                      return next;
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>{isRevealed ? 'Ocultar gabarito' : 'Conferir gabarito'}</span>
                                </button>

                                {isRevealed && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRecallSelfGrades((prev) => ({
                                          ...prev,
                                          [rKey]: 'mastered',
                                        }))
                                      }
                                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                                        grade === 'mastered'
                                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                      }`}
                                    >
                                      Dominei
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRecallSelfGrades((prev) => ({
                                          ...prev,
                                          [rKey]: 'review_again',
                                        }))
                                      }
                                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                                        grade === 'review_again'
                                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-700 dark:text-amber-300'
                                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                      }`}
                                    >
                                      Preciso revisar
                                    </button>
                                  </div>
                                )}
                              </div>

                              {isRevealed && (
                                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                                    Resposta esperada:
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                    {rq.expectedAnswer}
                                  </p>
                                  {grade === 'review_again' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveTab('chat');
                                        sendMessage(
                                          `Na revisão de ${activeReview.subjectName}, tive dificuldade nesta pergunta: "${rq.question}". Pode me ajudar a fixar a resposta passo a passo?`,
                                          activeReview.subjectId || activeSubject?.id,
                                          'explain'
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                                    >
                                      <span>Tirar dúvida deste ponto no Chat</span>
                                      <ArrowRight className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Multiple-Choice Revision Quiz */}
                  {activeReview.quizItems.length > 0 && (() => {
                    const answeredCount = activeReview.quizItems.filter(
                      (_, idx) => selectedQuizOptions[`${activeReview.generatedAt}-q-${idx}`] !== undefined
                    ).length;
                    const correctCount = activeReview.quizItems.filter(
                      (q, idx) =>
                        selectedQuizOptions[`${activeReview.generatedAt}-q-${idx}`] === q.correctIndex
                    ).length;
                    return (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Quiz rápido de revisão
                          </h3>
                          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                            {correctCount}/{activeReview.quizItems.length} acertos ({answeredCount} respondidas)
                          </span>
                        </div>

                        <div className="space-y-4">
                          {activeReview.quizItems.map((qItem, qIdx) => {
                            const qKey = `${activeReview.generatedAt}-q-${qIdx}`;
                            const chosen = selectedQuizOptions[qKey];
                            const hasAnswered = chosen !== undefined;
                            return (
                              <div
                                key={qKey}
                                className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                              >
                                {renderQuestionFocusHeader(qItem)}

                                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                                  <span className="font-mono text-xs text-blue-600 dark:text-blue-400 mr-2 tabular-nums">
                                    {String(qIdx + 1).padStart(2, '0')}.
                                  </span>
                                  {qItem.question}
                                </p>

                                <div className="space-y-1.5">
                                  {qItem.options.map((opt, optIdx) => {
                                    const letter = String.fromCharCode(65 + optIdx);
                                    const isChosen = chosen === optIdx;
                                    const isCorrectOpt = qItem.correctIndex === optIdx;
                                    let optionClass =
                                      'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600';
                                    if (hasAnswered) {
                                      if (isCorrectOpt) {
                                        optionClass =
                                          'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium';
                                      } else if (isChosen) {
                                        optionClass =
                                          'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200';
                                      } else {
                                        optionClass =
                                          'border-slate-200 dark:border-slate-800 opacity-60 text-slate-600 dark:text-slate-400';
                                      }
                                    }

                                    return (
                                      <button
                                        key={optIdx}
                                        type="button"
                                        disabled={hasAnswered}
                                        onClick={() =>
                                          handleSelectReviewQuizAnswer(
                                            qKey,
                                            optIdx,
                                            qItem,
                                            activeReview.subjectId
                                          )
                                        }
                                        className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 text-xs sm:text-sm rounded-lg border transition-colors disabled:cursor-default ${optionClass}`}
                                      >
                                        <span className="flex items-baseline gap-2 min-w-0">
                                          <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                                            {letter})
                                          </span>
                                          <span className="break-words">{opt}</span>
                                        </span>
                                        {hasAnswered && isCorrectOpt && (
                                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        )}
                                        {hasAnswered && isChosen && !isCorrectOpt && (
                                          <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                {hasAnswered &&
                                  renderStructuredAnswerKey({
                                    question: qItem,
                                    chosenIndex: chosen,
                                    answeredWithDoubt: reviewDoubtKeys.has(qKey),
                                    savedTrapToStudy: reviewSavedTrapKeys.has(qKey),
                                    selectedRootCause: questionRootCauses[qKey],
                                    onSelectRootCause: (cause) => {
                                      setQuestionRootCauses((prev) => ({ ...prev, [qKey]: cause }));
                                      onRecordQuestionOutcome({
                                        certCode: activeAdaptiveCertKey,
                                        subjectId: activeReview.subjectId || activeSubject?.id || '',
                                        domain: qItem.domain || 'Revisão do Exame',
                                        subtopic: qItem.subtopic || qItem.focusLabel || 'Cenário Situacional',
                                        isCorrect: chosen === qItem.correctIndex,
                                        withDoubt: reviewDoubtKeys.has(qKey),
                                        rootCause: cause,
                                        company: qItem.scenarioCompany,
                                        questionSummary: qItem.question,
                                        goldenRule: qItem.goldenRule,
                                        chosenOptionText: qItem.options[chosen],
                                        correctOptionText: qItem.options[qItem.correctIndex],
                                      });
                                    },
                                    onFlagDoubt: () =>
                                      handleFlagReviewQuizDoubt(
                                        qKey,
                                        qItem,
                                        activeReview.subjectId
                                      ),
                                    onSaveTrap: () =>
                                      handleSaveReviewQuizTrap(
                                        qKey,
                                        qItem,
                                        chosen,
                                        activeReview.subjectId
                                      ),
                                    onSaveAndTrainVariation: () =>
                                      handleSaveAndPracticeVariation({
                                        question: qItem,
                                        chosenIdx: chosen,
                                        isCorrect: chosen === qItem.correctIndex,
                                        answeredWithDoubt: reviewDoubtKeys.has(qKey),
                                        alreadySaved: reviewSavedTrapKeys.has(qKey),
                                        subjectIdOverride: activeReview.subjectId,
                                        reviewKey: qKey,
                                      }),
                                  })}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Suggested Flashcards for Revision */}
                  {activeReview.suggestedFlashcards.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Flashcards para reforçar na repetição espaçada ({activeReview.suggestedFlashcards.length})
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activeReview.suggestedFlashcards.map((fc, idx) => {
                          const key = `revfc-${activeReview.generatedAt}-${idx}`;
                          const isSaved = savedReviewFlashcardKeys.has(key);
                          return (
                            <div
                              key={key}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 flex flex-col justify-between"
                            >
                              <div className="space-y-1.5 text-xs">
                                <div className="text-slate-900 dark:text-slate-100">
                                  <strong>Frente:</strong> {fc.front}
                                </div>
                                <div className="text-slate-600 dark:text-slate-400">
                                  <strong>Verso:</strong> {fc.back}
                                </div>
                              </div>
                              <div className="pt-1">
                                {isSaved ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Salvo no baralho</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSaveFlashcard(
                                        key,
                                        activeReview.subjectId || activeSubject?.id || '',
                                        fc
                                      );
                                      setSavedReviewFlashcardKeys((prev) =>
                                        new Set(prev).add(key)
                                      );
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                                  >
                                    <BookmarkPlus className="h-3.5 w-3.5" />
                                    <span>Salvar flashcard</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeReview.officialSources && activeReview.officialSources.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Documentações oficiais consultadas ({activeReview.officialSources.length})
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {activeReview.officialSources.map((src) => {
                          const safeUri = toSafeExternalUrl(src.uri);
                          if (!safeUri) return null;
                          return (
                            <a
                              key={safeUri}
                              href={safeUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-md hover:underline max-w-sm truncate"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              )
            )}
          </section>
        </div>
      ) : activeTab === 'explanations' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Subject Picker & Lesson Builder */}
          <aside className="lg:col-span-4 space-y-5">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Explicação detalhada por matéria
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Escolha uma matéria e receba uma aula completa, organizada em tópicos, exemplos práticos e erros comuns a evitar.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Matérias do workspace
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {subjectStats.map((st) => {
                    const isSelected = st.subject.id === activeSubject?.id;
                    const lessonCount =
                      (explanationsBySubject[`${st.subject.id}::${targetCacheKey}`] ?? []).length;
                    return (
                      <li key={st.subject.id} className="py-2 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => handleManualSubjectSelect(st.subject.id)}
                          className={`w-full flex items-center justify-between gap-2 text-left px-2.5 py-2 rounded-lg transition-colors ${
                            isSelected
                              ? 'bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: st.subject.color }}
                              aria-hidden="true"
                            />
                            <span className="text-sm truncate">{st.subject.name}</span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                            {lessonCount > 0
                              ? `${lessonCount} ${lessonCount === 1 ? 'aula' : 'aulas'}`
                              : `${st.notesCount}n`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenerateDetailedExplanation();
                }}
                className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="explain-topic-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Tópico específico (opcional)
                  </label>
                  <input
                    id="explain-topic-input"
                    type="text"
                    value={explainTopic}
                    onChange={(e) => setExplainTopic(e.target.value)}
                    placeholder={`Ex: fundamentos de ${activeSubject?.name ?? 'matéria'}...`}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {subjectTopicSuggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Sugestões dos seus materiais:
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {subjectTopicSuggestions.slice(0, 5).map((suggestion, idx) => (
                        <button
                          key={`${suggestion}-${idx}`}
                          type="button"
                          onClick={() => handleGenerateDetailedExplanation(suggestion)}
                          disabled={isExplaining}
                          className="text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors truncate"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Estilo da explicação
                  </div>
                  <div className="space-y-1.5">
                    {DEPTH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExplainDepth(opt.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                          explainDepth === opt.id
                            ? 'border-blue-600 dark:border-blue-500 bg-slate-50 dark:bg-slate-800/60'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.hint}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isExplaining || !activeSubject}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <RefreshCw className={`h-4 w-4 ${isExplaining ? 'animate-spin' : ''}`} />
                  <span className="tabular-nums">
                    {isExplaining
                      ? `Preparando Aula ${String(nextLessonNumberForActive).padStart(2, '0')}...`
                      : activeSubjectLessons.length > 0
                        ? `Gerar Aula ${String(nextLessonNumberForActive).padStart(2, '0')} (próxima)`
                        : 'Gerar Aula 01'}
                  </span>
                </button>
              </form>
            </section>

            {/* Sequential Saved Lessons Index */}
            {activeSubject && activeSubjectLessons.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Aulas salvas em ordem
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {activeSubjectLessons.length}{' '}
                    {activeSubjectLessons.length === 1 ? 'aula' : 'aulas'}
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {activeSubjectLessons.map((lesson) => {
                    const isCurrent = activeLesson?.id === lesson.id;
                    const seq = String(lesson.lessonNumber).padStart(2, '0');
                    return (
                      <li key={lesson.id} className="py-1.5 first:pt-0 last:pb-0">
                        <div
                          className={`flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                            isCurrent
                              ? 'bg-slate-100 dark:bg-slate-800'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedLessonIdByKey((prev) => ({
                                ...prev,
                                [activeLessonBucketKey]: lesson.id,
                              }))
                            }
                            className="flex-1 min-w-0 text-left space-y-0.5"
                          >
                            <div className="flex items-center gap-2 text-xs">
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  isCurrent
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Aula {seq}
                              </span>
                              <span aria-hidden="true" className="text-slate-400">
                                ·
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                {new Date(lesson.generatedAt).toLocaleDateString('pt-BR')}
                              </span>
                            </div>
                            <div
                              className={`text-xs sm:text-sm truncate ${
                                isCurrent
                                  ? 'font-semibold text-slate-900 dark:text-slate-100'
                                  : 'font-medium text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {lesson.title}
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={isExplaining}
                              onClick={() =>
                                void handleGenerateDetailedExplanation(
                                  lesson.topic === lesson.subjectName ? '' : lesson.topic,
                                  lesson.depth,
                                  { reloadLesson: lesson, forceRefresh: true }
                                )
                              }
                              aria-label={`Recarregar Aula ${seq}`}
                              title={`Recarregar Aula ${seq}`}
                              className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors shrink-0"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${
                                  reloadingLessonId === lesson.id ? 'animate-spin text-blue-600 dark:text-blue-400' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              disabled={isExplaining}
                              onClick={() => handleDeleteLesson(lesson.id)}
                              aria-label={`Remover Aula ${seq}`}
                              title={`Remover Aula ${seq}`}
                              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </aside>

          {/* Right Column: Detailed Lesson Content */}
          <section className="lg:col-span-8 space-y-5">
            {pendingJob && pendingJob.kind === 'tutor_explain' && (
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
                  {pendingJob.status === 'retrying'
                    ? 'Executando nova tentativa automática da explicação no backend...'
                    : `Limite 429 detectado — o backend preparará a aula detalhada automaticamente em ${pendingJob.remainingSeconds}s.`}
                </span>
                <span className="font-mono tabular-nums font-semibold shrink-0">
                  {pendingJob.remainingSeconds}s
                </span>
              </div>
            )}

            {explainError && (
              <ApiQuotaNotice
                message={quotaErrorInfo?.message ?? explainError}
                isRateLimited={quotaErrorInfo?.isRateLimited}
                retryAfterSeconds={cooldownSeconds}
                usedFallback={quotaErrorInfo?.usedFallback}
                fallbackLabel={quotaErrorInfo?.fallbackLabel}
                onRetry={() => {
                  if (lastExplainAttempt) {
                    void handleGenerateDetailedExplanation(
                      lastExplainAttempt.topic,
                      lastExplainAttempt.depth,
                      {
                        reloadLesson: lastExplainAttempt.reloadLesson,
                        forceRefresh: true,
                      }
                    );
                  } else if (activeLesson) {
                    void handleGenerateDetailedExplanation(
                      activeLesson.topic === activeLesson.subjectName ? '' : activeLesson.topic,
                      activeLesson.depth,
                      { reloadLesson: activeLesson, forceRefresh: true }
                    );
                  } else {
                    void handleGenerateDetailedExplanation(undefined, undefined, {
                      forceRefresh: true,
                    });
                  }
                }}
                retryLabel="Tentar novamente"
                retryDisabled={isExplaining}
              />
            )}

            {isExplaining && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                  <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
                  <span>
                    Estruturando explicação detalhada sobre {activeSubject?.name ?? 'a matéria'}...
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Organizando fundamentos, exemplos práticos, erros comuns e flashcards de fixação.
                </p>
              </div>
            )}

            {!isExplaining && !activeLesson ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
                <BookOpen className="h-9 w-9 text-slate-400 mx-auto" />
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {activeSubject
                      ? `Nenhuma aula gerada ainda para ${activeSubject.name}`
                      : isCertMode && certTrimmed
                        ? `Nenhuma matéria vinculada a "${certTrimmed}"`
                        : 'Nenhuma matéria selecionada'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {activeSubject
                      ? 'Clique em Gerar Aula 01 ao lado (ou escolha uma sugestão dos seus materiais) para iniciar uma trilha sequencial de aulas numeradas.'
                      : 'Crie uma matéria para esta certificação para organizar e salvar suas aulas em sequência.'}
                  </p>
                </div>
                {activeSubject ? (
                  <button
                    type="button"
                    onClick={() => handleGenerateDetailedExplanation()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    <Lightbulb className="h-4 w-4" />
                    <span>Gerar Aula 01 de {activeSubject.name}</span>
                  </button>
                ) : isCertMode && certTrimmed ? (
                  <button
                    type="button"
                    onClick={() => {
                      const created = onCreateSubject(certTrimmed);
                      setSelectedSubjectId(created.id);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>+ Criar matéria para esta certificação</span>
                  </button>
                ) : null}
              </div>
            ) : (
              activeLesson && (
                <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                  {/* Sequential Lesson Bar + Header */}
                  {activeSubjectLessons.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={activeLessonIndex <= 0}
                          onClick={() => {
                            if (activeLessonIndex > 0) {
                              const prevLesson = activeSubjectLessons[activeLessonIndex - 1];
                              setSelectedLessonIdByKey((prev) => ({
                                ...prev,
                                [activeLessonBucketKey]: prevLesson.id,
                              }));
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span>Aula anterior</span>
                        </button>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 px-1">
                          {activeLessonIndex + 1}/{activeSubjectLessons.length}
                        </span>
                        <button
                          type="button"
                          disabled={
                            activeLessonIndex < 0 ||
                            activeLessonIndex >= activeSubjectLessons.length - 1
                          }
                          onClick={() => {
                            if (
                              activeLessonIndex >= 0 &&
                              activeLessonIndex < activeSubjectLessons.length - 1
                            ) {
                              const nextLesson = activeSubjectLessons[activeLessonIndex + 1];
                              setSelectedLessonIdByKey((prev) => ({
                                ...prev,
                                [activeLessonBucketKey]: nextLesson.id,
                              }));
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                        >
                          <span>Próxima aula</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isExplaining}
                          onClick={() =>
                            void handleGenerateDetailedExplanation(
                              activeLesson.topic === activeLesson.subjectName
                                ? ''
                                : activeLesson.topic,
                              activeLesson.depth,
                              { reloadLesson: activeLesson, forceRefresh: true }
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              reloadingLessonId === activeLesson.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span className="tabular-nums">
                            Recarregar Aula {String(activeLesson.lessonNumber).padStart(2, '0')}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isExplaining}
                          onClick={() => void handleGenerateDetailedExplanation()}
                          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          <span className="tabular-nums">
                            Gerar Aula {String(nextLessonNumberForActive).padStart(2, '0')}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Lesson Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-xs font-medium text-blue-600 dark:text-blue-400 font-mono tabular-nums">
                        Aula {String(activeLesson.lessonNumber).padStart(2, '0')} ·{' '}
                        <span className="font-sans">
                          {activeLesson.subjectName} ·{' '}
                          {DEPTH_OPTIONS.find((d) => d.id === activeLesson.depth)?.label ?? 'Aula'}
                        </span>
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
                        Aula {String(activeLesson.lessonNumber).padStart(2, '0')} — {activeLesson.title}
                      </h2>
                      {(activeLesson.groundingStatus === 'unverified' ||
                        !(activeLesson.officialSources && activeLesson.officialSources.length > 0)) && (
                        <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Não verificado — {activeLesson.unverifiedWarning || 'sem fonte oficial vinculada nesta aula.'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {savedLessonNoteKeys.has(
                        activeLesson.id || `${activeLesson.subjectId}-${activeLesson.generatedAt}`
                      ) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Salvo em Anotações</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const lessonPrefix = `Aula ${String(activeLesson.lessonNumber).padStart(2, '0')}`;
                            const noteCues = activeLesson.sections
                              .map((s) => `- ${s.heading}`)
                              .join('\n');
                            const noteContent = [
                              activeLesson.overview,
                              ...activeLesson.sections.map(
                                (s, idx) =>
                                  `${idx + 1}. ${s.heading}\n${s.explanation}\n\nExemplo prático:\n${s.practicalExample}\n\nIdeia central: ${s.keyTakeaway}`
                              ),
                              activeLesson.commonMistakes.length > 0
                                ? `Erros comuns a evitar:\n${activeLesson.commonMistakes.map((m) => `• ${m}`).join('\n')}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join('\n\n');
                            onSaveExplanationNote(
                              activeLesson.subjectId || activeSubject?.id || '',
                              `${lessonPrefix} · ${activeLesson.title}`,
                              noteCues,
                              noteContent,
                              activeLesson.studyChecklist.slice(0, 3).join(' · ')
                            );
                            setSavedLessonNoteKeys((prev) =>
                              new Set(prev).add(
                                activeLesson.id ||
                                  `${activeLesson.subjectId}-${activeLesson.generatedAt}`
                              )
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <NotebookPen className="h-3.5 w-3.5" />
                          <span>Salvar em Anotações</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const boardKey = `exp-${activeLesson.id || `${activeLesson.subjectId}-${activeLesson.generatedAt}`}`;
                          if (savedBoardKeys.has(boardKey)) {
                            onOpenCaderno();
                            return;
                          }
                          onCreateChalkboardEntry(
                            explanationToChalkboardDraft(activeLesson, 'Explicação detalhada')
                          );
                          setSavedBoardKeys((prev) => new Set(prev).add(boardKey));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span>
                          {savedBoardKeys.has(
                            `exp-${activeLesson.id || `${activeLesson.subjectId}-${activeLesson.generatedAt}`}`
                          )
                            ? 'Ver lousa no Caderno'
                            : 'Passar para o Caderno'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('chat');
                          sendMessage(
                            `Li a Aula ${String(activeLesson.lessonNumber).padStart(2, '0')} ("${activeLesson.title}", ${activeLesson.subjectName}). Quero tirar uma dúvida e praticar o conteúdo com você.`,
                            activeLesson.subjectId || activeSubject?.id,
                            'explain'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Tirar dúvida no Chat</span>
                      </button>
                    </div>
                  </div>

                  {/* Overview */}
                  {activeLesson.overview && (
                    <div className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {activeLesson.overview}
                    </div>
                  )}

                  {/* Sections */}
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeLesson.sections.map((sec, idx) => (
                      <section key={`${sec.heading}-${idx}`} className="py-5 first:pt-0 last:pb-0 space-y-3">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                            {sec.heading}
                          </h3>
                        </div>

                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {sec.explanation}
                        </p>

                        {sec.practicalExample && (
                          <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                              Exemplo prático
                            </div>
                            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                              {sec.practicalExample}
                            </p>
                          </div>
                        )}

                        {sec.keyTakeaway && (
                          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                            <strong className="font-semibold text-blue-600 dark:text-blue-400">
                              Ideia central:
                            </strong>{' '}
                            {sec.keyTakeaway}
                          </p>
                        )}
                      </section>
                    ))}
                  </div>

                  {/* Common Mistakes & Study Checklist */}
                  {(activeLesson.commonMistakes.length > 0 ||
                    activeLesson.studyChecklist.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                      {activeLesson.commonMistakes.length > 0 && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
                            Erros comuns a evitar
                          </h4>
                          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                            {activeLesson.commonMistakes.map((mistake, idx) => (
                              <li key={idx} className="leading-relaxed">
                                • {mistake}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeLesson.studyChecklist.length > 0 && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                            Checklist de fixação
                          </h4>
                          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                            {activeLesson.studyChecklist.map((step, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {idx + 1}. {step}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Suggested Flashcards */}
                  {activeLesson.suggestedFlashcards.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Flashcards recomendados desta aula ({activeLesson.suggestedFlashcards.length})
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activeLesson.suggestedFlashcards.map((fc, idx) => {
                          const key = `${activeLesson.generatedAt}-${idx}`;
                          const isSaved = savedLessonFlashcardKeys.has(key);
                          return (
                            <div
                              key={key}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 flex flex-col justify-between"
                            >
                              <div className="space-y-1.5 text-xs">
                                <div className="text-slate-900 dark:text-slate-100">
                                  <strong>Frente:</strong> {fc.front}
                                </div>
                                <div className="text-slate-600 dark:text-slate-400">
                                  <strong>Verso:</strong> {fc.back}
                                </div>
                              </div>
                              <div className="pt-1">
                                {isSaved ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Salvo no baralho</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSaveFlashcard(
                                        `lesson-${key}`,
                                        activeLesson.subjectId || activeSubject?.id || '',
                                        fc
                                      );
                                      setSavedLessonFlashcardKeys((prev) =>
                                        new Set(prev).add(key)
                                      );
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                                  >
                                    <BookmarkPlus className="h-3.5 w-3.5" />
                                    <span>Salvar flashcard</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeLesson.officialSources && activeLesson.officialSources.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Documentações oficiais consultadas ({activeLesson.officialSources.length})
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {activeLesson.officialSources.map((src) => {
                          const safeUri = toSafeExternalUrl(src.uri);
                          if (!safeUri) return null;
                          return (
                            <a
                              key={safeUri}
                              href={safeUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-md hover:underline max-w-sm truncate"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              )
            )}
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Real Weak Point Diagnostics & Subject Mastery */}
          <aside className="lg:col-span-5 space-y-6">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Diagnóstico de pontos fracos
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Mapeado a partir das suas revisões difíceis, tarefas e sessões.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRunDiagnosis}
                disabled={isDiagnosing}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                <RefreshCw className={`h-4 w-4 ${isDiagnosing ? 'animate-spin' : ''}`} />
                <span>
                  {isDiagnosing ? 'Analisando seu histórico...' : 'Analisar meus pontos fracos'}
                </span>
              </button>

              {/* Real Subject Indicators */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Panorama por matéria
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {subjectStats.map((st) => (
                    <li key={st.subject.id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedSubjectId(st.subject.id)}
                          className={`flex items-center gap-2 text-sm font-medium text-left truncate hover:underline ${
                            selectedSubjectId === st.subject.id
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: st.subject.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{st.subject.name}</span>
                        </button>
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {st.totalMinutes}m
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{st.totalCards} cartões</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            st.strugglingCount > 0
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : ''
                          }
                        >
                          {st.strugglingCount} com dificuldade
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{st.notesCount} notas</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Adaptive 70/30 Gap Mastery Radar */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Foco adaptativo 70/30 ({activeAdaptiveCertKey})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    70% nos gaps abaixo até acertar 2 seguidas; 30% revisão geral dos domínios.
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {adaptiveGapSummary.masteredCount} dominados
                </span>
              </div>

              {adaptiveGapSummary.activeGaps.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum gap pendente para {activeAdaptiveCertKey}. Ao errar uma questão, marcar dúvida ou sinalizar flashcards difíceis, o subtópico entra automaticamente na fila prioritária.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {adaptiveGapSummary.activeGaps.slice(0, 5).map((gap, idx) => (
                    <li key={`${gap.subtopic}-${idx}`} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {gap.subtopic}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                          {gap.consecutiveCorrect}/2 seguidas
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="truncate max-w-[65%]">{gap.domain}</span>
                        {gap.wrongCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{gap.wrongCount} erro(s)</span>
                          </>
                        )}
                        {gap.doubtCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{gap.doubtCount} dúvida(s)</span>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Identified Weak Points List */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pontos fracos identificados ({activeWeakPoints.length})
                </h3>
              </div>

              {weakPoints.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <Compass className="h-6 w-6 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Clique em <strong>Analisar meus pontos fracos</strong> acima ou faça um teste diagnóstico com o professor ao lado para mapear suas dificuldades.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeWeakPoints.map((wp) => {
                    const subj = subjectMap.get(wp.subjectId);
                    return (
                      <li key={wp.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs">
                              <AlertTriangle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  wp.severity === 'high'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              />
                              <span
                                className={`font-medium ${
                                  wp.severity === 'high'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {wp.severity === 'high' ? 'Prioridade alta' : 'Reforço recomendado'}
                              </span>
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate">
                                {subj?.name ?? 'Geral'}
                              </span>
                            </div>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                              {wp.topic}
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteWeakPoint(wp.id)}
                            aria-label="Remover ponto fraco"
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {wp.evidence}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <strong className="font-medium">Plano:</strong> {wp.actionPlan}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {wp.rootCause && (
                            <span className="inline-flex items-center px-2 py-0.5 font-medium rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                              Causa raiz: {ERROR_ROOT_CAUSE_META[wp.rootCause].shortLabel}
                            </span>
                          )}
                          {onUpdateWeakPointRootCause && (
                            <select
                              aria-label={`Classificar causa raiz de ${wp.topic}`}
                              value={wp.rootCause ?? ''}
                              onChange={(e) => {
                                const val = e.target.value as ErrorRootCause | '';
                                if (val) onUpdateWeakPointRootCause(wp.id, val);
                              }}
                              className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-300"
                            >
                              <option value="">Classificar causa raiz...</option>
                              {(['conceito', 'pegadinha', 'confusao_servicos', 'atencao'] as ErrorRootCause[]).map(
                                (cause) => (
                                  <option key={cause} value={cause}>
                                    {ERROR_ROOT_CAUSE_META[cause].label}
                                  </option>
                                )
                              )}
                            </select>
                          )}
                        </div>

                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handlePracticeWeakPoint(wp)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                          >
                            <span>Praticar agora</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveWeakPoint(wp.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Marcar dominado</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}

                  {resolvedWeakPoints.map((wp) => {
                    const subj = subjectMap.get(wp.subjectId);
                    return (
                      <li key={wp.id} className="py-3 last:pb-0 flex items-center justify-between gap-3 opacity-70">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Dominado · {subj?.name ?? 'Geral'}</span>
                          </div>
                          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 line-through truncate mt-0.5">
                            {wp.topic}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolveWeakPoint(wp.id)}
                          className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                        >
                          Reabrir
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </aside>

          {/* Right Column: Interactive Private Tutor Session */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[620px] max-h-[78vh]">
            {/* Tutor Controls Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="tutor-subject-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Matéria em aula:
                  </label>
                  <select
                    id="tutor-subject-select"
                    value={selectedSubjectId}
                    onChange={(e) => handleManualSubjectSelect(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                  >
                    {selectedSubjectId === '' && (
                      <option value="">
                        {isCertMode
                          ? 'Nenhuma matéria para esta certificação'
                          : 'Selecione uma matéria'}
                      </option>
                    )}
                    {state.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearMessages}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 self-start sm:self-center"
                  >
                    Limpar aula
                  </button>
                )}
              </div>

              {/* Mode Segmented Control */}
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg max-w-full overflow-x-auto">
                  {MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        mode === opt.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentModeMeta.description}
                </p>
              </div>
            </div>

            {/* Conversation Feed — static scrollbar ([overflow-anchor:none], no auto scrollIntoView) */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 [overflow-anchor:none]">
              {messages.length === 0 ? (
                (() => {
                  const certActions = isCertMode
                    ? getCertificationActionPrompts(certTrimmed, activeSubject?.name)
                    : null;
                  return (
                    <div className="h-full flex flex-col justify-center items-center text-center max-w-lg mx-auto py-8 space-y-5">
                      <div className="space-y-2">
                        {certActions?.stage && (
                          <div className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                            {certActions.stage.badgeLabel} · {certActions.stage.pillarLabel}
                          </div>
                        )}
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {targetLabel}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          {isConcursoMode
                            ? 'Estude no ritmo da banca: questões diretas, regras, prazos exatos e correção imediata dos pontos que mais derrubam candidatos.'
                            : certActions?.stage
                              ? `${certActions.stage.domainsSummary}.`
                              : isCertMode
                                ? 'Treine os domínios do exame, cenários práticos de prova e armadilhas clássicas com feedback imediato.'
                                : 'Estude no seu ritmo com explicações passo a passo, perguntas ativas e reforço dos seus pontos fracos.'}
                        </p>
                        {certActions?.bridgeHint && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
                            {certActions.bridgeHint}
                          </p>
                        )}
                      </div>

                      <div className="w-full space-y-2 text-left">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 text-center">
                          Escolha como começar agora:
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            sendMessage(
                              certActions
                                ? certActions.quizMessage
                                : `Quero fazer um simulado diagnóstico focado em "${targetLabel}" nesta matéria. Comece com 1 questão objetiva comentada.`,
                              selectedSubjectId,
                              'quiz'
                            )
                          }
                          className="w-full text-left px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors"
                        >
                          {certActions
                            ? certActions.quizLabel
                            : `Simular questão estilo ${isConcursoMode ? 'concurso' : 'avaliação'} desta matéria`}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sendMessage(
                              certActions
                                ? certActions.socraticMessage
                                : `Me explique os tópicos de maior incidência e as pegadinhas clássicas nesta matéria para "${targetLabel}", um ponto por vez.`,
                              selectedSubjectId,
                              'socratic'
                            )
                          }
                          className="w-full text-left px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors"
                        >
                          {certActions
                            ? certActions.socraticLabel
                            : 'Estudar o que mais cai e pegadinhas passo a passo'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sendMessage(
                              certActions
                                ? certActions.plan25Message
                                : `Monte um roteiro rápido de 25 minutos focado em "${targetLabel}" para esta matéria e me faça a primeira pergunta.`,
                              selectedSubjectId,
                              'socratic'
                            )
                          }
                          className="w-full text-left px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors"
                        >
                          {certActions
                            ? certActions.plan25Label
                            : 'Roteiro de 25 min focado no objetivo atual'}
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mb-1">
                      <span>{msg.role === 'user' ? 'Você' : 'Professor Particular'}</span>
                      {msg.role === 'tutor' &&
                        (msg.groundingStatus === 'unverified' ||
                          !(msg.officialSources && msg.officialSources.length > 0)) && (
                          <span
                            title={
                              msg.unverifiedWarning ||
                              'Resposta sem fonte oficial vinculada nesta sessão.'
                            }
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded"
                          >
                            <ShieldAlert className="h-2.5 w-2.5 shrink-0" />
                            <span>Não verificado</span>
                          </span>
                        )}
                    </div>
                    <div
                      className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.text}
                    </div>

                    {msg.role === 'tutor' && msg.guidedQuestion && (() => {
                      const gq = msg.guidedQuestion;
                      const chosen = gq.selectedOptionIndex;
                      const hasAnswered = chosen !== undefined;
                      const isCorrect = hasAnswered && chosen === gq.correctIndex;
                      const isLatestMessage = messages[messages.length - 1]?.id === msg.id;

                      return (
                        <div className="mt-2.5 w-full max-w-[88%] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                              Cenário de decisão técnica
                            </span>
                            {hasAnswered && (
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  isCorrect
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {isCorrect ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    <span>Resposta correta</span>
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                                    <span>Gap registrado para reforço</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>

                          {renderQuestionFocusHeader(gq)}

                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                            {gq.question}
                          </p>

                          <div className="space-y-1.5">
                            {gq.options.map((opt, optIdx) => {
                              const letter = String.fromCharCode(65 + optIdx);
                              const isChosen = chosen === optIdx;
                              const isCorrectOpt = gq.correctIndex === optIdx;

                              let optionClass =
                                'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600';
                              if (hasAnswered) {
                                if (isCorrectOpt) {
                                  optionClass =
                                    'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium';
                                } else if (isChosen) {
                                  optionClass =
                                    'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200';
                                } else {
                                  optionClass =
                                    'border-slate-200 dark:border-slate-800 opacity-60 text-slate-600 dark:text-slate-400';
                                }
                              }

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={hasAnswered}
                                  onClick={() => handleSelectChatAnswer(msg.id, optIdx, gq)}
                                  className={`w-full flex items-center justify-between gap-3 text-left px-3 py-2 text-xs sm:text-sm rounded-lg border transition-colors disabled:cursor-default ${optionClass}`}
                                >
                                  <span className="flex items-baseline gap-2 min-w-0">
                                    <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                                      {letter})
                                    </span>
                                    <span className="break-words">{opt}</span>
                                  </span>
                                  {hasAnswered && isCorrectOpt && (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  )}
                                  {hasAnswered && isChosen && !isCorrectOpt && (
                                    <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {hasAnswered && (
                            <div className="space-y-3">
                              {renderStructuredAnswerKey({
                                question: gq,
                                chosenIndex: chosen,
                                answeredWithDoubt: gq.answeredWithDoubt,
                                savedTrapToStudy: gq.savedTrapToStudy,
                                selectedRootCause: questionRootCauses[msg.id],
                                onSelectRootCause: (cause) => {
                                  setQuestionRootCauses((prev) => ({ ...prev, [msg.id]: cause }));
                                  const subj = activeSubject ?? matchedCertSubject ?? state.subjects[0];
                                  onRecordQuestionOutcome({
                                    certCode: activeAdaptiveCertKey,
                                    subjectId: subj?.id ?? '',
                                    domain: gq.domain || 'Geral do Exame',
                                    subtopic: gq.subtopic || gq.focusLabel || 'Cenário Situacional',
                                    isCorrect,
                                    withDoubt: gq.answeredWithDoubt,
                                    rootCause: cause,
                                    company: gq.scenarioCompany,
                                    questionSummary: gq.question,
                                    goldenRule: gq.goldenRule,
                                    chosenOptionText: gq.options[chosen],
                                    correctOptionText: gq.options[gq.correctIndex],
                                  });
                                },
                                onFlagDoubt: () => handleFlagChatDoubt(msg.id, gq),
                                onSaveTrap: () => handleSaveChatTrap(msg.id, gq, chosen),
                                onSaveAndTrainVariation: isLatestMessage
                                  ? () =>
                                      handleSaveAndPracticeVariation({
                                        msgId: msg.id,
                                        question: gq,
                                        chosenIdx: chosen,
                                        isCorrect,
                                        answeredWithDoubt: gq.answeredWithDoubt,
                                        alreadySaved: gq.savedTrapToStudy,
                                      })
                                  : undefined,
                                hideFollowUpVariation: !isLatestMessage,
                              })}

                              {isLatestMessage && !isSending && isCorrect && !gq.answeredWithDoubt && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const followUp = buildFollowUpScenarioPrompt({
                                      question: gq,
                                      chosenIndex: chosen,
                                      isCorrect: true,
                                      answeredWithDoubt: false,
                                    });
                                    void sendMessage(
                                      followUp,
                                      selectedSubjectId,
                                      mode === 'quiz' ? 'quiz' : 'socratic'
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap text-white bg-blue-600 hover:bg-blue-700"
                                >
                                  <span>Próxima questão (foco adaptativo 70/30)</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {msg.role === 'tutor' &&
                      Array.isArray(msg.guidedQuestions) &&
                      msg.guidedQuestions.length > 0 &&
                      (() => {
                        const list = msg.guidedQuestions;
                        const answeredCount = list.filter(
                          (q) => q.selectedOptionIndex !== undefined
                        ).length;
                        const correctCount = list.filter(
                          (q) =>
                            q.selectedOptionIndex !== undefined &&
                            q.selectedOptionIndex === q.correctIndex
                        ).length;
                        const allAnswered = answeredCount === list.length;
                        const isLatestMessage = messages[messages.length - 1]?.id === msg.id;

                        return (
                          <div className="mt-2.5 w-full max-w-[88%] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                                Mini simulado ({list.length} questões)
                              </span>
                              <span className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">
                                Respondidas: {answeredCount}/{list.length}
                                {answeredCount > 0 ? ` · Acertos: ${correctCount}/${answeredCount}` : ''}
                              </span>
                            </div>

                            <div className="space-y-4">
                              {list.map((gq, qIdx) => {
                                const chosen = gq.selectedOptionIndex;
                                const hasAnswered = chosen !== undefined;
                                const isCorrect = hasAnswered && chosen === gq.correctIndex;

                                return (
                                  <div
                                    key={qIdx}
                                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                        Q{String(qIdx + 1).padStart(2, '0')}
                                      </span>
                                      {hasAnswered && (
                                        <span
                                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                            isCorrect
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : 'text-red-600 dark:text-red-400'
                                          }`}
                                        >
                                          {isCorrect ? (
                                            <>
                                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                              <span>Correta</span>
                                            </>
                                          ) : (
                                            <>
                                              <XCircle className="h-3.5 w-3.5 shrink-0" />
                                              <span>Gap registrado</span>
                                            </>
                                          )}
                                        </span>
                                      )}
                                    </div>

                                    {renderQuestionFocusHeader(gq)}

                                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                                      {gq.question}
                                    </p>

                                    <div className="space-y-1.5">
                                      {gq.options.map((opt, optIdx) => {
                                        const letter = String.fromCharCode(65 + optIdx);
                                        const isChosen = chosen === optIdx;
                                        const isCorrectOpt = gq.correctIndex === optIdx;

                                        let optionClass =
                                          'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600';
                                        if (hasAnswered) {
                                          if (isCorrectOpt) {
                                            optionClass =
                                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium';
                                          } else if (isChosen) {
                                            optionClass =
                                              'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200';
                                          } else {
                                            optionClass =
                                              'border-slate-200 dark:border-slate-800 opacity-60 text-slate-600 dark:text-slate-400';
                                          }
                                        }

                                        return (
                                          <button
                                            key={optIdx}
                                            type="button"
                                            disabled={hasAnswered}
                                            onClick={() =>
                                              handleSelectChatAnswer(msg.id, optIdx, gq, qIdx)
                                            }
                                            className={`w-full flex items-center justify-between gap-3 text-left px-3 py-2 text-xs sm:text-sm rounded-lg border transition-colors disabled:cursor-default ${optionClass}`}
                                          >
                                            <span className="flex items-baseline gap-2 min-w-0">
                                              <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                                                {letter})
                                              </span>
                                              <span className="break-words">{opt}</span>
                                            </span>
                                            {hasAnswered && isCorrectOpt && (
                                              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                            )}
                                            {hasAnswered && isChosen && !isCorrectOpt && (
                                              <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>

                                    {hasAnswered &&
                                      renderStructuredAnswerKey({
                                        question: gq,
                                        chosenIndex: chosen,
                                        answeredWithDoubt: gq.answeredWithDoubt,
                                        savedTrapToStudy: gq.savedTrapToStudy,
                                        selectedRootCause: questionRootCauses[`${msg.id}-${qIdx}`],
                                        onSelectRootCause: (cause) => {
                                          const rk = `${msg.id}-${qIdx}`;
                                          setQuestionRootCauses((prev) => ({ ...prev, [rk]: cause }));
                                          const subj =
                                            activeSubject ?? matchedCertSubject ?? state.subjects[0];
                                          onRecordQuestionOutcome({
                                            certCode: activeAdaptiveCertKey,
                                            subjectId: subj?.id ?? '',
                                            domain: gq.domain || 'Geral do Exame',
                                            subtopic:
                                              gq.subtopic || gq.focusLabel || 'Cenário Situacional',
                                            isCorrect,
                                            withDoubt: gq.answeredWithDoubt,
                                            rootCause: cause,
                                            company: gq.scenarioCompany,
                                            questionSummary: gq.question,
                                            goldenRule: gq.goldenRule,
                                            chosenOptionText: gq.options[chosen],
                                            correctOptionText: gq.options[gq.correctIndex],
                                          });
                                        },
                                        onFlagDoubt: () => handleFlagChatDoubt(msg.id, gq, qIdx),
                                        onSaveTrap: () =>
                                          handleSaveChatTrap(msg.id, gq, chosen, qIdx),
                                        onSaveAndTrainVariation: () =>
                                          handleSaveAndPracticeVariation({
                                            msgId: msg.id,
                                            qIdx,
                                            question: gq,
                                            chosenIdx: chosen,
                                            isCorrect,
                                            answeredWithDoubt: gq.answeredWithDoubt,
                                            alreadySaved: gq.savedTrapToStudy,
                                          }),
                                      })}
                                  </div>
                                );
                              })}
                            </div>

                            {allAnswered && isLatestMessage && !isSending && (
                              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                                  Placar final: {correctCount}/{list.length} acertos
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const missed = list
                                      .filter((q) => q.selectedOptionIndex !== q.correctIndex || q.answeredWithDoubt)
                                      .map((q) => q.subtopic || q.question.slice(0, 80))
                                      .join(' ; ');
                                    const followUp = missed
                                      ? `Terminei o mini simulado com ${correctCount}/${list.length} acertos. Tive erro ou dúvida em: ${missed}. Gere um novo mini simulado adaptativo (regra 70/30) com cenários corporativos inéditos e empresas fictícias diferentes atacando esses gaps.`
                                      : `Gabaritei o mini simulado (${correctCount}/${list.length})! Gere o próximo mini simulado adaptativo (regra 70/30) mantendo a exigência SOC/CSIRT com novos cenários e empresas fictícias.`;
                                    void sendMessage(
                                      followUp,
                                      selectedSubjectId,
                                      mode === 'quiz' ? 'quiz' : 'socratic'
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap"
                                >
                                  <span>Gerar próximo mini simulado (70/30)</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    {msg.role === 'tutor' && (
                      <div className="mt-1.5 flex items-center gap-3">
                        {savedBoardKeys.has(`chat-${msg.id}`) ? (
                          <button
                            type="button"
                            onClick={onOpenCaderno}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Anotado no Caderno · Ver lousa</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              let targetSubj = selectedSubjectId
                                ? subjectMap.get(selectedSubjectId)
                                : !isCertMode
                                  ? state.subjects[0]
                                  : undefined;
                              if (!targetSubj && isCertMode && certTrimmed) {
                                targetSubj = onCreateSubject(certTrimmed);
                                setSelectedSubjectId(targetSubj.id);
                              }
                              if (!targetSubj) return;
                              const msgIdx = messages.findIndex((m) => m.id === msg.id);
                              const prevUserMsg =
                                msgIdx > 0 && messages[msgIdx - 1]?.role === 'user'
                                  ? messages[msgIdx - 1].text
                                  : undefined;
                                onCreateChalkboardEntry(
                                chatMessageToChalkboardDraft({
                                  subjectId: targetSubj.id,
                                  subjectName: targetSubj.name,
                                  userPrompt: prevUserMsg,
                                  tutorReply: msg.text,
                                  suggestedFlashcard: msg.suggestedFlashcard,
                                  guidedQuestion: msg.guidedQuestion ?? msg.guidedQuestions?.[0],
                                  officialSources: msg.officialSources,
                                })
                              );
                              setSavedBoardKeys((prev) => new Set(prev).add(`chat-${msg.id}`));
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                          >
                            <PenTool className="h-3 w-3" />
                            <span>Passar explicação para o Caderno</span>
                          </button>
                        )}
                      </div>
                    )}

                    {msg.role === 'tutor' && msg.officialSources && msg.officialSources.length > 0 && (
                      <div className="mt-1.5 max-w-[88%] flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Fontes oficiais:
                        </span>
                        {msg.officialSources.slice(0, 4).map((src) => {
                          const safeUri = toSafeExternalUrl(src.uri);
                          if (!safeUri) return null;
                          return (
                            <a
                              key={safeUri}
                              href={safeUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded hover:underline max-w-[240px] truncate"
                            >
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {msg.role === 'tutor' && msg.suggestedFlashcard && (
                      <div className="mt-2 max-w-[88%] border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-slate-950 space-y-2">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Sugestão de flashcard para fixar este ponto
                        </div>
                        <div className="text-xs text-slate-900 dark:text-slate-100">
                          <strong>Frente:</strong> {msg.suggestedFlashcard.front}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          <strong>Verso:</strong> {msg.suggestedFlashcard.back}
                        </div>
                        {msg.savedFlashcard ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Salvo no baralho</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              let targetId = selectedSubjectId;
                              if (!targetId) {
                                if (isCertMode && certTrimmed) {
                                  const created = onCreateSubject(certTrimmed);
                                  targetId = created.id;
                                  setSelectedSubjectId(created.id);
                                } else {
                                  targetId = state.subjects[0]?.id ?? '';
                                }
                              }
                              if (!targetId) return;
                              onSaveFlashcard(msg.id, targetId, msg.suggestedFlashcard!);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            <span>Salvar como flashcard</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}

              {isSending && (
                <div className="flex flex-col items-start">
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Professor Particular
                  </div>
                  <div className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-xl px-4 py-3 text-sm">
                    Analisando sua resposta...
                  </div>
                </div>
              )}
            </div>

            {pendingJob && (pendingJob.kind === 'tutor_chat' || pendingJob.kind === 'tutor_diagnose') && (
              <div className="mx-5 mb-3 px-3.5 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
                  {pendingJob.status === 'retrying'
                    ? 'Executando nova tentativa automática com a IA no backend...'
                    : `Limite 429 detectado — o backend fará nova tentativa automática em ${pendingJob.remainingSeconds}s.`}
                </span>
                <span className="font-mono tabular-nums font-medium shrink-0">
                  {pendingJob.remainingSeconds}s
                </span>
              </div>
            )}

            {diagnoseNotice && (!pendingJob || pendingJob.kind !== 'tutor_diagnose') && (
              <ApiQuotaNotice
                className="mx-5 mb-3"
                usedFallback={true}
                isRateLimited={cooldownSeconds > 0}
                retryAfterSeconds={cooldownSeconds}
                fallbackLabel="Diagnóstico local baseado em seus cartões, sessões e histórico de acertos."
                message={diagnoseNotice}
              />
            )}

            {errorMsg && (
              <ApiQuotaNotice
                className="mx-5 mb-3"
                message={quotaErrorInfo?.message ?? errorMsg}
                isRateLimited={quotaErrorInfo?.isRateLimited}
                retryAfterSeconds={cooldownSeconds}
                usedFallback={quotaErrorInfo?.usedFallback}
                fallbackLabel={quotaErrorInfo?.fallbackLabel}
              />
            )}

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-end gap-2"
            >
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder="Pergunte sobre um conceito, peça questão comentada ou responda ao professor..."
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || isSending}
                aria-label="Enviar mensagem ao professor"
                className="px-4 py-2.5 h-[42px] inline-flex items-center gap-1.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors shrink-0"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
