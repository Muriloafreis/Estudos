import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Flag,
  GraduationCap,
  Layers,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ErrorRootCause,
  GroundingStatus,
  GroundSourceLink,
  MockExamAnswerRecord,
  MockExamAttempt,
  MockExamQuestion,
  StudyState,
  TutorTargetConfig,
} from '../types/study';
import {
  buildBlueprintExamDistribution,
  computeMockExamReport,
  CURATED_CONFUSABLE_SERVICE_PAIRS,
  ERROR_ROOT_CAUSE_META,
  EXAM_BLUEPRINTS,
  extractExamCode,
  type SupportedExamCode,
} from '../utils/adaptiveStudy';
import { apiFetch } from '../utils/apiClient';
import {
  type ParsedApiQuotaInfo,
  parseApiRateLimitOrFallback,
} from '../utils/apiErrorHandling';
import {
  type FlashcardDraftItem,
  generateFlashcardDraftFromExamError,
} from '../utils/cornellFlashcards';
import {
  type DriveQuestionReference,
  toDriveQuestionRefPromptPayload,
} from '../utils/driveQuestionRef';
import { getDriveQuestionRefForExam } from '../utils/driveQuestionRefStorage';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { ApiQuotaNotice } from './ApiQuotaNotice';
import { FlashcardDraftReviewModal } from './FlashcardDraftReviewModal';
import { SecurityBrainRefCard } from './SecurityBrainRefCard';

interface MockExamViewProps {
  state: StudyState;
  tutorTarget: TutorTargetConfig;
  onSaveMockExamAttempt: (attempt: MockExamAttempt) => void;
  onDeleteMockExamAttempt: (attemptId: string) => void;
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
  onSaveReviewedFlashcards: (params: {
    subjectId: string;
    deckId?: string;
    newDeckTitle?: string;
    cards: Array<{ front: string; back: string; hint?: string }>;
  }) => { deckId: string; addedCount: number };
  onNavigateToTutorWithPrompt: (prompt: string, subjectId?: string) => void;
  onShowToast: (msg: string) => void;
}

const AVAILABLE_EXAMS: SupportedExamCode[] = [
  'SC-200',
  'SC-300',
  'AZ-500',
  'SC-401',
  'SC-100',
  'AZ-900',
  'Security+',
  'CySA+',
  'C|SA',
];

const ROOT_CAUSE_KEYS: ErrorRootCause[] = [
  'conceito',
  'pegadinha',
  'confusao_servicos',
  'atencao',
];

function formatTimerMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface ActiveSessionState {
  id: string;
  examCode: SupportedExamCode;
  subjectId: string;
  subjectName: string;
  startedAt: string;
  durationLimitSeconds: number;
  remainingSeconds: number;
  questions: MockExamQuestion[];
  answers: Record<number, MockExamAnswerRecord>;
  currentIndex: number;
  questionStartedAtMs: number;
  officialSources: GroundSourceLink[];
  groundingStatus: GroundingStatus;
  unverifiedWarning?: string;
  usedFallback?: boolean;
  notice?: string;
}

export function MockExamView({
  state,
  tutorTarget,
  onSaveMockExamAttempt,
  onDeleteMockExamAttempt,
  onRecordQuestionOutcome,
  onSaveReviewedFlashcards,
  onNavigateToTutorWithPrompt,
  onShowToast,
}: MockExamViewProps) {
  const defaultExam: SupportedExamCode =
    extractExamCode(tutorTarget.certificationName || '') ?? 'SC-200';

  const [selectedExam, setSelectedExam] = useState<SupportedExamCode>(defaultExam);
  const [questionCount, setQuestionCount] = useState<number>(8);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadQuotaInfo, setLoadQuotaInfo] = useState<ParsedApiQuotaInfo | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [activeSession, setActiveSession] = useState<ActiveSessionState | null>(null);
  const [selectedReportAttempt, setSelectedReportAttempt] = useState<MockExamAttempt | null>(
    null
  );

  // Flashcard draft review modal state
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [draftModalTitle, setDraftModalTitle] = useState('Revisar flashcards antes de salvar');
  const [draftModalSubtitle, setDraftModalSubtitle] = useState<string | undefined>(undefined);
  const [draftModalItems, setDraftModalItems] = useState<FlashcardDraftItem[]>([]);
  const [draftModalSubjectId, setDraftModalSubjectId] = useState<string>(
    state.subjects[0]?.id ?? ''
  );
  const [sc200DriveRef, setSc200DriveRef] = useState<DriveQuestionReference | null>(() =>
    getDriveQuestionRefForExam('SC-200')
  );

  useEffect(() => {
    const syncRef = () => setSc200DriveRef(getDriveQuestionRefForExam('SC-200'));
    window.addEventListener('caderno-drive-question-ref-updated', syncRef);
    window.addEventListener('caderno-tutor-cache-updated', syncRef);
    return () => {
      window.removeEventListener('caderno-drive-question-ref-updated', syncRef);
      window.removeEventListener('caderno-tutor-cache-updated', syncRef);
    };
  }, []);

  const blueprint = EXAM_BLUEPRINTS[selectedExam];
  const distributionPreview = useMemo(
    () => buildBlueprintExamDistribution(selectedExam, questionCount),
    [selectedExam, questionCount]
  );

  const resolveSubjectForExam = (code: SupportedExamCode) => {
    const codeNorm = code.toLowerCase();
    const matched = state.subjects.find(
      (s) =>
        s.name.toLowerCase().includes(codeNorm) ||
        extractExamCode(s.name) === code
    );
    return matched ?? state.subjects[0];
  };

  // Timed exam countdown tick
  useEffect(() => {
    if (!activeSession) return;
    const interval = window.setInterval(() => {
      setActiveSession((prev) => {
        if (!prev) return null;
        if (prev.remainingSeconds <= 1) {
          return { ...prev, remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeSession?.id]);

  // Auto-finalize when countdown hits 0
  useEffect(() => {
    if (activeSession && activeSession.remainingSeconds === 0) {
      finalizeActiveExam(activeSession);
    }
  }, [activeSession?.remainingSeconds]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSeconds]);

  const handleStartExam = async () => {
    setIsGenerating(true);
    setLoadError(null);
    setLoadQuotaInfo(null);
    setSelectedReportAttempt(null);

    const targetSubj = resolveSubjectForExam(selectedExam);
    const subjectId = targetSubj?.id ?? '';
    const subjectName = targetSubj?.name ?? blueprint.officialTitle;

    try {
      const res = await apiFetch('/api/tutor/mock-exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examCode: selectedExam,
          tutorTarget: {
            ...tutorTarget,
            mode: 'certificacao',
            certificationName: blueprint.officialTitle,
          },
          subjectId,
          subjectName,
          questionCount,
          weakPointsContext: (state.weakPoints ?? [])
            .filter((w) => w.severity !== 'resolved')
            .slice(0, 8)
            .map((w) => ({ topic: w.topic, evidence: w.evidence, severity: w.severity })),
          topicMasteryContext: state.topicMastery ?? [],
          driveQuestionReference:
            selectedExam === 'SC-200'
              ? toDriveQuestionRefPromptPayload(sc200DriveRef, { maxItems: 12 })
              : undefined,
        }),
      });

      const data = await safeReadJsonResponse<{
        examCode?: string;
        questions?: MockExamQuestion[];
        officialSources?: GroundSourceLink[];
        groundingStatus?: GroundingStatus;
        unverifiedWarning?: string;
        usedFallback?: boolean;
        notice?: string;
        error?: string;
        retryAfterSeconds?: number;
      }>(res, 'Não foi possível carregar as questões do simulado.');

      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data: data as Record<string, unknown>,
        defaultError: 'Erro ao iniciar simulado.',
        defaultFallbackLabel: 'Questões geradas pelo banco local do blueprint oficial.',
      });

      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setLoadQuotaInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Erro ao iniciar simulado.');
      }
      setCooldownSeconds(0);

      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error('O servidor não retornou questões válidas para o simulado.');
      }

      const durationLimitSeconds = data.questions.length * 120;
      const officialSources = Array.isArray(data.officialSources) ? data.officialSources : [];
      const groundingStatus: GroundingStatus =
        data.groundingStatus === 'verified' && officialSources.length > 0
          ? 'verified'
          : officialSources.length > 0
            ? data.groundingStatus ?? 'verified'
            : 'unverified';

      setActiveSession({
        id: `mock-${Date.now().toString(36)}`,
        examCode: selectedExam,
        subjectId,
        subjectName,
        startedAt: new Date().toISOString(),
        durationLimitSeconds,
        remainingSeconds: durationLimitSeconds,
        questions: data.questions,
        answers: {},
        currentIndex: 0,
        questionStartedAtMs: Date.now(),
        officialSources,
        groundingStatus,
        unverifiedWarning:
          data.unverifiedWarning ??
          (groundingStatus === 'unverified'
            ? 'Conteúdo não verificado: sem fontes oficiais confirmadas.'
            : undefined),
        usedFallback: Boolean(data.usedFallback),
        notice: typeof data.notice === 'string' ? data.notice : undefined,
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Não foi possível iniciar o simulado.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectOption = (questionIndex: number, optIdx: number) => {
    setActiveSession((prev) => {
      if (!prev) return null;
      const q = prev.questions[questionIndex];
      if (!q) return prev;
      const existing = prev.answers[questionIndex];
      if (existing) return prev;

      const elapsedSeconds = Math.max(
        1,
        Math.round((Date.now() - prev.questionStartedAtMs) / 1000)
      );
      const isCorrect = optIdx === q.correctIndex;

      onRecordQuestionOutcome({
        certCode: prev.examCode,
        subjectId: prev.subjectId,
        domain: q.domain,
        subtopic: q.subtopic,
        isCorrect,
        withDoubt: false,
        company: q.scenarioCompany,
        questionSummary: q.question,
        goldenRule: q.goldenRule,
        chosenOptionText: q.options[optIdx],
        correctOptionText: q.options[q.correctIndex],
      });

      return {
        ...prev,
        answers: {
          ...prev.answers,
          [questionIndex]: {
            questionIndex,
            selectedIndex: optIdx,
            isCorrect,
            elapsedSeconds,
          },
        },
      };
    });
  };

  const handleSetRootCause = (questionIndex: number, rootCause: ErrorRootCause) => {
    setActiveSession((prev) => {
      if (!prev) return null;
      const ans = prev.answers[questionIndex];
      const q = prev.questions[questionIndex];
      if (!ans || !q) return prev;

      onRecordQuestionOutcome({
        certCode: prev.examCode,
        subjectId: prev.subjectId,
        domain: q.domain,
        subtopic: q.subtopic,
        isCorrect: ans.isCorrect,
        withDoubt: !ans.isCorrect ? false : true,
        rootCause,
        company: q.scenarioCompany,
        questionSummary: q.question,
        goldenRule: q.goldenRule,
        chosenOptionText: q.options[ans.selectedIndex],
        correctOptionText: q.options[q.correctIndex],
      });

      return {
        ...prev,
        answers: {
          ...prev.answers,
          [questionIndex]: {
            ...ans,
            rootCause,
          },
        },
      };
    });
    onShowToast(`Causa raiz registrada: ${ERROR_ROOT_CAUSE_META[rootCause].shortLabel}.`);
  };

  const handleToggleDoubt = (questionIndex: number) => {
    setActiveSession((prev) => {
      if (!prev) return null;
      const ans = prev.answers[questionIndex];
      const q = prev.questions[questionIndex];
      if (!ans || !q || ans.withDoubt) return prev;

      onRecordQuestionOutcome({
        certCode: prev.examCode,
        subjectId: prev.subjectId,
        domain: q.domain,
        subtopic: q.subtopic,
        isCorrect: ans.isCorrect,
        withDoubt: true,
        rootCause: ans.rootCause,
        company: q.scenarioCompany,
        questionSummary: q.question,
        goldenRule: q.goldenRule,
        chosenOptionText: q.options[ans.selectedIndex],
        correctOptionText: q.options[q.correctIndex],
      });

      return {
        ...prev,
        answers: {
          ...prev.answers,
          [questionIndex]: {
            ...ans,
            withDoubt: true,
          },
        },
      };
    });
  };

  const handleNavigateQuestion = (nextIndex: number) => {
    setActiveSession((prev) => {
      if (!prev) return null;
      const bounded = Math.max(0, Math.min(prev.questions.length - 1, nextIndex));
      return {
        ...prev,
        currentIndex: bounded,
        questionStartedAtMs: Date.now(),
      };
    });
  };

  const finalizeActiveExam = (session: ActiveSessionState) => {
    const answersList: MockExamAnswerRecord[] = session.questions.map((_, idx) => {
      return (
        session.answers[idx] ?? {
          questionIndex: idx,
          selectedIndex: -1,
          isCorrect: false,
          elapsedSeconds: 0,
        }
      );
    });

    const elapsedSeconds = Math.max(1, session.durationLimitSeconds - session.remainingSeconds);
    const completedAt = new Date().toISOString();

    const draftAttempt: MockExamAttempt = {
      id: session.id,
      examCode: session.examCode,
      subjectId: session.subjectId,
      subjectName: session.subjectName,
      startedAt: session.startedAt,
      completedAt,
      durationLimitSeconds: session.durationLimitSeconds,
      elapsedSeconds,
      totalQuestions: session.questions.length,
      correctCount: answersList.filter((a) => a.isCorrect).length,
      scorePct: 0,
      avgSecondsPerQuestion: 0,
      groundingStatus: session.groundingStatus,
      unverifiedWarning: session.unverifiedWarning,
      officialSources: session.officialSources,
      usedFallback: session.usedFallback,
      questions: session.questions,
      answers: answersList,
      domainBreakdown: [],
      recommendedNextTopics: [],
      updatedAt: completedAt,
    };

    const report = computeMockExamReport({
      attempt: draftAttempt,
      pastAttempts: state.mockExamAttempts ?? [],
      topicMastery: state.topicMastery ?? [],
      weakPoints: state.weakPoints ?? [],
    });

    const finalizedAttempt: MockExamAttempt = {
      ...draftAttempt,
      correctCount: report.correctCount,
      scorePct: report.scorePct,
      avgSecondsPerQuestion: report.avgSecondsPerQuestion,
      domainBreakdown: report.domainBreakdown,
      rootCauseCounts: report.rootCauseCounts,
      recommendedNextTopics: report.recommendedNextTopics.map((r) => r.topic),
    };

    onSaveMockExamAttempt(finalizedAttempt);
    setActiveSession(null);
    setSelectedReportAttempt(finalizedAttempt);
    onShowToast(`Simulado ${session.examCode} concluído: ${report.scorePct}% de acerto!`);
  };

  const openErrorFlashcardsReview = (params: {
    examCode: string;
    subjectId: string;
    items: Array<{
      question: MockExamQuestion;
      chosenIndex: number;
      rootCause?: ErrorRootCause;
    }>;
  }) => {
    const drafts = params.items.map((item) =>
      generateFlashcardDraftFromExamError({
        certCode: params.examCode,
        question: item.question,
        chosenIndex: item.chosenIndex,
        rootCause: item.rootCause,
      })
    );
    setDraftModalTitle(`Revisar flashcards (${params.examCode}) antes de salvar`);
    setDraftModalSubtitle(
      'Edite frente, verso ou dica e desmarque o que não quiser enviar ao baralho SM-2.'
    );
    setDraftModalItems(drafts);
    setDraftModalSubjectId(params.subjectId || state.subjects[0]?.id || '');
    setDraftModalOpen(true);
  };

  const savedAttempts = state.mockExamAttempts ?? [];

  // -------------------------------------------------------------------------
  // Render Report View when an attempt is selected
  // -------------------------------------------------------------------------
  if (selectedReportAttempt) {
    const reportCode = extractExamCode(selectedReportAttempt.examCode) ?? 'SC-200';
    const report = computeMockExamReport({
      attempt: selectedReportAttempt,
      pastAttempts: savedAttempts,
      topicMastery: state.topicMastery ?? [],
      weakPoints: state.weakPoints ?? [],
    });
    const confusablePairs = CURATED_CONFUSABLE_SERVICE_PAIRS[reportCode] ?? [];
    const errorItems = selectedReportAttempt.questions
      .map((q, idx) => {
        const ans = selectedReportAttempt.answers.find((a) => a.questionIndex === idx);
        return { q, ans, idx };
      })
      .filter((item) => !item.ans?.isCorrect || item.ans?.withDoubt);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedReportAttempt(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Voltar aos simulados</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {errorItems.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  openErrorFlashcardsReview({
                    examCode: selectedReportAttempt.examCode,
                    subjectId: selectedReportAttempt.subjectId,
                    items: errorItems.map((it) => ({
                      question: it.q,
                      chosenIndex: it.ans?.selectedIndex ?? -1,
                      rootCause: it.ans?.rootCause,
                    })),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Gerar flashcards dos {errorItems.length} erros (1 clique)</span>
              </button>
            )}
          </div>
        </div>

        {/* Grounding Verification Banner */}
        {selectedReportAttempt.groundingStatus === 'unverified' ? (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Não verificado:</strong>{' '}
              {selectedReportAttempt.unverifiedWarning ||
                'Este simulado não possui fontes oficiais verificadas vinculadas ou contém termos suspeitos.'}
            </div>
          </div>
        ) : (
          selectedReportAttempt.officialSources &&
          selectedReportAttempt.officialSources.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-3 flex flex-wrap items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-medium">Referências oficiais verificadas:</span>
              {selectedReportAttempt.officialSources.slice(0, 4).map((src) => {
                const safeUri = toSafeExternalUrl(src.uri);
                if (!safeUri) return null;
                return (
                  <a
                    key={safeUri}
                    href={safeUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline hover:opacity-80"
                  >
                    <span>{src.title}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                );
              })}
            </div>
          )
        )}

        {/* Top KPI Summary */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Aproveitamento geral</div>
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {report.scorePct}%
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {report.correctCount} de {report.totalQuestions} acertos ({selectedReportAttempt.examCode})
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Ritmo médio</div>
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {report.avgSecondsPerQuestion}s
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              por questão · total {formatTimerMmSs(selectedReportAttempt.elapsedSeconds)}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Tendência ({selectedReportAttempt.examCode})
            </div>
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 tabular-nums">
              {report.trendDirection === 'first' ? (
                <span>1º simulado</span>
              ) : (
                <>
                  {report.trendDirection === 'up' && (
                    <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {report.trendDirection === 'down' && (
                    <TrendingDown className="h-5 w-5 text-red-600 dark:text-red-400" />
                  )}
                  <span>
                    {report.trendDeltaPct !== null && report.trendDeltaPct > 0 ? '+' : ''}
                    {report.trendDeltaPct ?? 0} p.p.
                  </span>
                </>
              )}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {report.previousScorePct !== null
                ? `Anterior: ${report.previousScorePct}% · ${report.attemptHistory.length} simulados`
                : 'Base inicial de comparação'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Status de prontidão</div>
            <div className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Award
                className={`h-5 w-5 ${
                  report.scorePct >= 75
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : report.scorePct >= 55
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                }`}
              />
              <span>
                {report.scorePct >= 75
                  ? 'Nível de aprovação'
                  : report.scorePct >= 55
                    ? 'Em consolidação'
                    : 'Reforço prioritário'}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Meta recomendada: ≥ 75% nos domínios-chave
            </div>
          </div>
        </section>

        {/* Domain Breakdown & Trend History */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Nota por domínio do blueprint oficial
            </h3>
            <div className="space-y-3">
              {report.domainBreakdown.map((dom) => (
                <div key={dom.domain} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {dom.domain}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {dom.correct}/{dom.total} ({dom.accuracyPct}%) · peso {dom.weightPct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        dom.accuracyPct >= 75
                          ? 'bg-emerald-600'
                          : dom.accuracyPct >= 50
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                      }`}
                      style={{ width: `${dom.accuracyPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {Object.keys(report.rootCauseCounts).length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Causa raiz dos erros marcados
                </h4>
                <div className="flex flex-wrap gap-2">
                  {ROOT_CAUSE_KEYS.filter((k) => (report.rootCauseCounts[k] ?? 0) > 0).map(
                    (cause) => (
                      <span
                        key={cause}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                      >
                        <span>{ERROR_ROOT_CAUSE_META[cause].label}:</span>
                        <strong className="font-mono">{report.rootCauseCounts[cause]}</strong>
                      </span>
                    )
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Próximos 3 tópicos recomendados
            </h3>
            <ol className="space-y-3">
              {report.recommendedNextTopics.map((rec, idx) => (
                <li
                  key={rec.topic}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                        Prioridade {idx + 1} · {rec.domain}
                      </span>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {rec.topic}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {rec.reason}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateToTutorWithPrompt(
                        `Quero reforçar o tópico "${rec.topic}" (${selectedReportAttempt.examCode} · ${rec.domain}) onde tive dificuldade no simulado (${rec.reason}). Me explique a regra central e me dê 1 cenário novo.`,
                        selectedReportAttempt.subjectId
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>Praticar no Tutor (1 clique)</span>
                  </button>
                </li>
              ))}
            </ol>

            {report.attemptHistory.length > 1 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Tendência entre simulados ({selectedReportAttempt.examCode})
                </h4>
                <div className="space-y-1.5">
                  {report.attemptHistory.slice(-5).map((pt, i) => (
                    <div key={pt.attemptId} className="flex items-center gap-2 text-xs">
                      <span className="w-16 font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        #{i + 1} ({new Date(pt.completedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${pt.scorePct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {pt.scorePct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Curated Confusable Pairs */}
        {confusablePairs.length > 0 && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Não confunda na prova ({selectedReportAttempt.examCode})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {confusablePairs.map((pair) => (
                <div
                  key={`${pair.conceptA}-${pair.conceptB}`}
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
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    <strong>Pegadinha:</strong> {pair.examTrap}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Detailed Question Review */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Gabarito comentado questão a questão
          </h3>
          <div className="space-y-4">
            {selectedReportAttempt.questions.map((q, idx) => {
              const ans = selectedReportAttempt.answers.find((a) => a.questionIndex === idx);
              const isCorrect = Boolean(ans?.isCorrect);
              return (
                <article
                  key={q.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      {isCorrect ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Questão {idx + 1} · {q.domain}
                      </span>
                      {ans?.rootCause && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-medium">
                          {ERROR_ROOT_CAUSE_META[ans.rootCause].shortLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!isCorrect && (
                        <button
                          type="button"
                          onClick={() =>
                            openErrorFlashcardsReview({
                              examCode: selectedReportAttempt.examCode,
                              subjectId: selectedReportAttempt.subjectId,
                              items: [
                                {
                                  question: q,
                                  chosenIndex: ans?.selectedIndex ?? -1,
                                  rootCause: ans?.rootCause,
                                },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 rounded-md hover:underline"
                        >
                          <Layers className="h-3 w-3" />
                          <span>Flashcard</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToTutorWithPrompt(
                            `Revise comigo esta questão do simulado ${selectedReportAttempt.examCode} (${q.subtopic}):\n"${q.question}"\nMinha dúvida é sobre por que "${q.options[q.correctIndex]}" é a correta.`,
                            selectedReportAttempt.subjectId
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:underline"
                      >
                        <GraduationCap className="h-3 w-3" />
                        <span>Abrir no Tutor</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                    {q.question}
                  </p>

                  <div className="text-xs space-y-1 bg-slate-50 dark:bg-slate-950 rounded-lg p-3">
                    <div className="text-emerald-700 dark:text-emerald-400">
                      <strong>Correta ({String.fromCharCode(65 + q.correctIndex)}):</strong>{' '}
                      {q.options[q.correctIndex]}
                    </div>
                    {ans && ans.selectedIndex >= 0 && !isCorrect && (
                      <div className="text-red-600 dark:text-red-400">
                        <strong>Sua resposta ({String.fromCharCode(65 + ans.selectedIndex)}):</strong>{' '}
                        {q.options[ans.selectedIndex]}
                      </div>
                    )}
                    <p className="text-slate-700 dark:text-slate-300 pt-1">
                      <strong>Por que está certa:</strong> {q.correctReason}
                    </p>
                    {q.distractorAnalysis.map((d) => (
                      <p key={d.optionIndex} className="text-slate-600 dark:text-slate-400">
                        <strong>Por que a {String.fromCharCode(65 + d.optionIndex)} está errada:</strong>{' '}
                        {d.reason}
                      </p>
                    ))}
                    {q.goldenRule && (
                      <p className="text-amber-700 dark:text-amber-300 pt-1">
                        <strong>Regra de ouro:</strong> {q.goldenRule}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <FlashcardDraftReviewModal
          open={draftModalOpen}
          title={draftModalTitle}
          subtitle={draftModalSubtitle}
          initialDrafts={draftModalItems}
          subjects={state.subjects}
          decks={state.decks}
          defaultSubjectId={draftModalSubjectId}
          defaultNewDeckTitle={`${selectedReportAttempt.examCode} · Erros de Simulado`}
          onSave={(saveParams) => {
            const res = onSaveReviewedFlashcards(saveParams);
            onShowToast(
              `${res.addedCount} ${res.addedCount === 1 ? 'flashcard salvo' : 'flashcards salvos'} no baralho SM-2.`
            );
          }}
          onClose={() => setDraftModalOpen(false)}
        />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render Active Timed Exam Runner
  // -------------------------------------------------------------------------
  if (activeSession) {
    const q = activeSession.questions[activeSession.currentIndex];
    const ans = activeSession.answers[activeSession.currentIndex];
    const answeredCount = Object.keys(activeSession.answers).length;
    const isUrgentTime = activeSession.remainingSeconds < activeSession.durationLimitSeconds * 0.2;

    return (
      <div className="space-y-5">
        {/* Top Timer & Progress Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold">
              {activeSession.examCode}
            </span>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Questão {activeSession.currentIndex + 1} de {activeSession.questions.length} ·{' '}
              {answeredCount} respondida(s)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-mono text-sm font-semibold tabular-nums ${
                isUrgentTime
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatTimerMmSs(activeSession.remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => finalizeActiveExam(activeSession)}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              Finalizar e ver relatório
            </button>
          </div>
        </div>

        {/* Notice, Fallback or Grounding Warning */}
        {(activeSession.usedFallback || activeSession.notice) && (
          <ApiQuotaNotice
            usedFallback={Boolean(activeSession.usedFallback)}
            fallbackLabel={
              activeSession.usedFallback
                ? 'Banco local do blueprint oficial (simulado gerado sem dependência da IA).'
                : undefined
            }
            message={
              activeSession.notice ||
              'Simulado montado com fallback local do blueprint oficial.'
            }
          />
        )}
        {activeSession.groundingStatus === 'unverified' && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Não verificado:</strong> {activeSession.unverifiedWarning}
            </span>
          </div>
        )}

        {/* Question Card */}
        {q && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                <strong>Domínio:</strong> {q.domain}
              </span>
              {q.scenarioCompany && (
                <span className="font-mono">Cenário: {q.scenarioCompany}</span>
              )}
            </div>

            <div className="text-xs font-medium text-blue-700 dark:text-blue-300">
              Subtópico: {q.subtopic}
            </div>

            <p className="text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
              {q.question}
            </p>

            {/* Options */}
            <div className="space-y-2.5">
              {q.options.map((opt, optIdx) => {
                const isSelected = ans?.selectedIndex === optIdx;
                const isCorrectOpt = optIdx === q.correctIndex;
                let styleClass =
                  'border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 bg-white dark:bg-slate-950';
                if (ans) {
                  if (isCorrectOpt) {
                    styleClass =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100';
                  } else if (isSelected && !ans.isCorrect) {
                    styleClass =
                      'border-red-500 bg-red-50 dark:bg-red-950/30 text-red-950 dark:text-red-100';
                  } else {
                    styleClass =
                      'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 opacity-75';
                  }
                }

                return (
                  <button
                    key={optIdx}
                    type="button"
                    disabled={Boolean(ans)}
                    onClick={() => handleSelectOption(activeSession.currentIndex, optIdx)}
                    className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm transition-colors flex items-start gap-3 ${styleClass}`}
                  >
                    <span className="font-mono font-semibold shrink-0 mt-0.5">
                      {String.fromCharCode(65 + optIdx)})
                    </span>
                    <span className="leading-relaxed">{opt}</span>
                  </button>
                );
              })}
            </div>

            {/* Commented Key + Root Cause + 1-Click Actions after answering */}
            {ans && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div
                  className={`rounded-xl p-4 space-y-2.5 text-xs ${
                    ans.isCorrect
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900'
                      : 'bg-red-50/80 dark:bg-red-950/20 border border-red-200 dark:border-red-900'
                  }`}
                >
                  <div className="font-semibold text-sm flex items-center justify-between gap-2">
                    <span
                      className={
                        ans.isCorrect
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-red-800 dark:text-red-300'
                      }
                    >
                      {ans.isCorrect ? 'Resposta correta!' : 'Resposta incorreta — gabarito comentado'}
                    </span>
                    <span className="font-mono text-slate-500">{ans.elapsedSeconds}s</span>
                  </div>

                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    <strong>Por que a correta está certa:</strong> {q.correctReason}
                  </p>

                  {q.distractorAnalysis.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        Por que cada errada falha:
                      </div>
                      {q.distractorAnalysis.map((d) => (
                        <p key={d.optionIndex} className="text-slate-600 dark:text-slate-400">
                          <strong>{String.fromCharCode(65 + d.optionIndex)})</strong> {d.reason}
                        </p>
                      ))}
                    </div>
                  )}

                  {q.goldenRule && (
                    <p className="text-amber-800 dark:text-amber-300 pt-1">
                      <strong>Regra de ouro:</strong> {q.goldenRule}
                    </p>
                  )}
                </div>

                {/* Root Cause Diagnosis when wrong or doubtful */}
                {(!ans.isCorrect || ans.withDoubt) && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Registrar causa raiz do erro (alimenta Pontos Fracos e Revisão):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ROOT_CAUSE_KEYS.map((cause) => {
                        const selected = ans.rootCause === cause;
                        return (
                          <button
                            key={cause}
                            type="button"
                            onClick={() => handleSetRootCause(activeSession.currentIndex, cause)}
                            title={ERROR_ROOT_CAUSE_META[cause].description}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              selected
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500'
                            }`}
                          >
                            {ERROR_ROOT_CAUSE_META[cause].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 1-Click Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {ans.isCorrect && !ans.withDoubt && (
                    <button
                      type="button"
                      onClick={() => handleToggleDoubt(activeSession.currentIndex)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>Acertei no chute / marcar dúvida</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      openErrorFlashcardsReview({
                        examCode: activeSession.examCode,
                        subjectId: activeSession.subjectId,
                        items: [
                          {
                            question: q,
                            chosenIndex: ans.selectedIndex,
                            rootCause: ans.rootCause,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Gerar flashcard (revisar antes)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onNavigateToTutorWithPrompt(
                        `Estou fazendo o simulado ${activeSession.examCode} e quero aprofundar a questão sobre "${q.subtopic}" (${q.domain}).\nCenário: ${q.question}\nAlternativa correta: ${q.options[q.correctIndex]}.`,
                        activeSession.subjectId
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>Praticar no Tutor</span>
                  </button>
                </div>
              </div>
            )}

            {/* Question Navigation Footer */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={activeSession.currentIndex === 0}
                onClick={() => handleNavigateQuestion(activeSession.currentIndex - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 disabled:opacity-40 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Anterior</span>
              </button>

              <div className="flex flex-wrap justify-center gap-1.5">
                {activeSession.questions.map((_, idx) => {
                  const qAns = activeSession.answers[idx];
                  const isCurrent = idx === activeSession.currentIndex;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleNavigateQuestion(idx)}
                      className={`w-7 h-7 rounded-md font-mono text-xs font-semibold transition-colors ${
                        isCurrent
                          ? 'ring-2 ring-blue-600 bg-blue-600 text-white'
                          : qAns
                            ? qAns.isCorrect
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {activeSession.currentIndex < activeSession.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => handleNavigateQuestion(activeSession.currentIndex + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  <span>Próxima</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => finalizeActiveExam(activeSession)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <span>Concluir</span>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </section>
        )}

        <FlashcardDraftReviewModal
          open={draftModalOpen}
          title={draftModalTitle}
          subtitle={draftModalSubtitle}
          initialDrafts={draftModalItems}
          subjects={state.subjects}
          decks={state.decks}
          defaultSubjectId={draftModalSubjectId}
          defaultNewDeckTitle={`${activeSession.examCode} · Erros de Simulado`}
          onSave={(saveParams) => {
            const res = onSaveReviewedFlashcards(saveParams);
            onShowToast(
              `${res.addedCount} ${res.addedCount === 1 ? 'flashcard salvo' : 'flashcards salvos'} no baralho SM-2.`
            );
          }}
          onClose={() => setDraftModalOpen(false)}
        />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Launcher & Saved History View
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Configurar simulado cronometrado oficial</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Questões situacionais distribuídas proporcionalmente pelos domínios do blueprint oficial, com gabarito comentado por alternativa e diagnóstico de causa raiz.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Exame / Certificação
              </label>
              <select
                value={selectedExam}
                onChange={(e) => setSelectedExam(e.target.value as SupportedExamCode)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {AVAILABLE_EXAMS.map((code) => (
                  <option key={code} value={code}>
                    {code} — {EXAM_BLUEPRINTS[code].officialTitle}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Quantidade de questões e tempo limite
              </label>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value={5}>5 questões (10 min)</option>
                <option value={8}>8 questões (16 min)</option>
                <option value={10}>10 questões (20 min)</option>
                <option value={15}>15 questões (30 min)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Distribuição prevista pelo blueprint ({blueprint.officialTitle})
            </div>
            <ul className="space-y-1.5">
              {distributionPreview.map((slot) => (
                <li
                  key={slot.domain}
                  className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400"
                >
                  <span className="truncate">{slot.domain}</span>
                  <span className="font-mono shrink-0 text-slate-800 dark:text-slate-200">
                    {slot.count} q. ({slot.weightLabel})
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {selectedExam === 'SC-200' && (
            <SecurityBrainRefCard
              examCode="SC-200"
              variant="simulado"
              activeRef={sc200DriveRef}
              onToast={onShowToast}
            />
          )}

          {loadError && (
            <ApiQuotaNotice
              message={loadQuotaInfo?.message ?? loadError}
              isRateLimited={loadQuotaInfo?.isRateLimited}
              retryAfterSeconds={cooldownSeconds}
              usedFallback={loadQuotaInfo?.usedFallback}
              fallbackLabel={loadQuotaInfo?.fallbackLabel}
              onRetry={() => void handleStartExam()}
              retryLabel="Tentar novamente"
              retryDisabled={isGenerating}
            />
          )}

          <button
            type="button"
            disabled={isGenerating || cooldownSeconds > 0}
            onClick={() => void handleStartExam()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Gerando simulado oficial...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                <span>Iniciar simulado cronometrado</span>
              </>
            )}
          </button>
        </section>

        {/* History & Quick Confusable Reference */}
        <aside className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Histórico de simulados ({savedAttempts.length})
            </h3>
            {savedAttempts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Nenhum simulado finalizado ainda. Conclua um simulado ao lado para acompanhar evolução por domínio, velocidade e próximos tópicos recomendados.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                {savedAttempts.map((attempt) => (
                  <li key={attempt.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedReportAttempt(attempt)}
                      className="text-left min-w-0 flex-1 hover:opacity-80"
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {attempt.examCode}
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {attempt.scorePct}% ({attempt.correctCount}/{attempt.totalQuestions})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {new Date(attempt.completedAt).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {attempt.avgSecondsPerQuestion}s/questão
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMockExamAttempt(attempt.id)}
                      aria-label="Excluir simulado do histórico"
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pares confundíveis em foco ({selectedExam})
            </h3>
            <div className="space-y-2.5">
              {(CURATED_CONFUSABLE_SERVICE_PAIRS[selectedExam] ?? []).map((pair) => (
                <div
                  key={`${pair.conceptA}-${pair.conceptB}`}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {pair.conceptA} × {pair.conceptB}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pair.examTrap}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
