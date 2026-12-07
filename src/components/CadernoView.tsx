import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  PenTool,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findMatchingOfficialDocs } from '../data/officialDocs';
import {
  findMatchingSubjectForCertification,
  findMicrosoftTrailStage,
  getTargetSummaryLabel,
  getTargetTopicSuggestions,
} from '../data/trf3Preset';
import {
  ChalkboardEntry,
  ChalkboardEntryDraft,
  ChalkboardOrigin,
  StudyState,
  TutorTargetConfig,
} from '../types/study';
import { formatChalkboardForCopy, studySessionToChalkboardDraft } from '../utils/chalkboard';
import { getCustomOfficialDocsForSubject } from '../utils/officialDocsStorage';
import { apiFetch } from '../utils/apiClient';
import {
  type ParsedApiQuotaInfo,
  parseApiRateLimitOrFallback,
} from '../utils/apiErrorHandling';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { ApiQuotaNotice } from './ApiQuotaNotice';

interface CadernoViewProps {
  state: StudyState;
  tutorTarget: TutorTargetConfig;
  onAddChalkboardEntry: (draft: ChalkboardEntryDraft) => ChalkboardEntry;
  onToggleCopied: (entryId: string) => void;
  onDeleteEntry: (entryId: string) => void;
  onNavigateToTutor: () => void;
}

const ORIGIN_OPTIONS: { id: ChalkboardOrigin; label: string }[] = [
  { id: 'estudo', label: 'Aula de estudo' },
  { id: 'revisao', label: 'Revisão' },
];

export function CadernoView({
  state,
  tutorTarget,
  onAddChalkboardEntry,
  onToggleCopied,
  onDeleteEntry,
  onNavigateToTutor,
}: CadernoViewProps) {
  const entries = state.chalkboardEntries ?? [];
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [originFilter, setOriginFilter] = useState<'ALL' | ChalkboardOrigin>('ALL');
  const [copyFilter, setCopyFilter] = useState<'ALL' | 'UNCOPIED' | 'COPIED'>('ALL');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(entries[0]?.id ?? null);

  // New chalkboard generator state
  const [genSubjectId, setGenSubjectId] = useState<string>(() => {
    if (tutorTarget.mode === 'certificacao') {
      const matched = findMatchingSubjectForCertification(
        tutorTarget.certificationName ?? '',
        state.subjects
      );
      if (matched) return matched.id;
    }
    return state.subjects[0]?.id ?? '';
  });
  const [genOrigin, setGenOrigin] = useState<ChalkboardOrigin>('estudo');
  const [genTopic, setGenTopic] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genQuotaInfo, setGenQuotaInfo] = useState<ParsedApiQuotaInfo | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [copiedTextState, setCopiedTextState] = useState(false);

  const [pendingJob, setPendingJob] = useState<{
    jobId: string;
    subjectId: string;
    subjectName: string;
    remainingSeconds: number;
    status: 'waiting_retry' | 'retrying';
  } | null>(null);

  const subjectMap = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );

  const lastCadernoCertSyncRef = useRef<string>('');
  useEffect(() => {
    const subjSig = state.subjects.map((s) => s.id).join('|');
    const syncKey = `${tutorTarget.mode}::${(tutorTarget.certificationName ?? '').trim().toLowerCase()}::${subjSig}`;
    if (lastCadernoCertSyncRef.current !== syncKey) {
      lastCadernoCertSyncRef.current = syncKey;
      if (tutorTarget.mode === 'certificacao') {
        const matched = findMatchingSubjectForCertification(
          tutorTarget.certificationName ?? '',
          state.subjects
        );
        if (matched) {
          setGenSubjectId(matched.id);
          return;
        }
      }
    }
    if (!state.subjects.some((s) => s.id === genSubjectId)) {
      setGenSubjectId(state.subjects[0]?.id ?? '');
    }
  }, [tutorTarget.mode, tutorTarget.certificationName, state.subjects, genSubjectId]);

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
        const job = await safeReadJsonResponse<any>(res, 'Falha ao consultar tarefa da lousa.');
        if (job.status === 'completed' && job.result) {
          const payload = job.result as Omit<
            ChalkboardEntryDraft,
            'copiedToPhysicalNotebook' | 'createdAt'
          >;
          const created = onAddChalkboardEntry({
            ...payload,
            subjectId: payload.subjectId || pendingJob.subjectId,
            subjectName: payload.subjectName || pendingJob.subjectName,
          });
          setSelectedEntryId(created.id);
          setGenError(null);
          setPendingJob(null);
        } else if (job.status === 'failed') {
          if (job.error) setGenError(job.error);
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
        // Ignore transient poll errors
      }
    };

    const pollId = window.setInterval(pollJob, 3000);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(pollId);
    };
  }, [pendingJob?.jobId]);

  const filteredEntries = useMemo(() => {
    const filtered = entries.filter((e) => {
      if (subjectFilter !== 'ALL' && e.subjectId !== subjectFilter) return false;
      if (originFilter !== 'ALL' && e.origin !== originFilter) return false;
      if (copyFilter === 'UNCOPIED' && e.copiedToPhysicalNotebook) return false;
      if (copyFilter === 'COPIED' && !e.copiedToPhysicalNotebook) return false;
      return true;
    });

    // When filtering a single subject, sort sequentially (01 -> 02 -> 03) so the notebook flows logically;
    // when viewing all subjects, sort by subject name then ascending orderNumber.
    return [...filtered].sort((a, b) => {
      if (subjectFilter === 'ALL') {
        const subjCmp = a.subjectName.localeCompare(b.subjectName, 'pt-BR');
        if (subjCmp !== 0) return subjCmp;
      }
      return a.orderNumber - b.orderNumber;
    });
  }, [entries, subjectFilter, originFilter, copyFilter]);

  useEffect(() => {
    if (filteredEntries.length === 0) {
      setSelectedEntryId(null);
      return;
    }
    if (!selectedEntryId || !filteredEntries.some((e) => e.id === selectedEntryId)) {
      // Default to first uncopied board in sequence, or the latest in sequence
      const firstUncopied = filteredEntries.find((e) => !e.copiedToPhysicalNotebook);
      setSelectedEntryId(firstUncopied ? firstUncopied.id : filteredEntries[filteredEntries.length - 1].id);
    }
  }, [filteredEntries, selectedEntryId]);

  const activeEntry =
    filteredEntries.find((e) => e.id === selectedEntryId) ?? filteredEntries[0] ?? null;

  const activeIndex = activeEntry
    ? filteredEntries.findIndex((e) => e.id === activeEntry.id)
    : -1;

  const copiedCount = entries.filter((e) => e.copiedToPhysicalNotebook).length;
  const genSubject = subjectMap.get(genSubjectId) ?? state.subjects[0];
  const targetSummary = getTargetSummaryLabel(tutorTarget);
  const activeMicrosoftStage = useMemo(() => {
    if (tutorTarget.mode === 'certificacao') {
      return (
        findMicrosoftTrailStage(tutorTarget.certificationName ?? '') ??
        (genSubject ? findMicrosoftTrailStage(genSubject.name) : null)
      );
    }
    return genSubject ? findMicrosoftTrailStage(genSubject.name) : null;
  }, [tutorTarget.mode, tutorTarget.certificationName, genSubject]);
  const genTopicSuggestions = genSubject
    ? getTargetTopicSuggestions(genSubject.name, tutorTarget).slice(0, 4)
    : [];
  const matchedOfficialDocs = useMemo(
    () =>
      genSubject
        ? findMatchingOfficialDocs({
            subjectName: genSubject.name,
            topic: genTopic,
            targetLabel: targetSummary,
            limit: 2,
          })
        : [],
    [genSubject, genTopic, targetSummary]
  );

  const handleGenerateBoard = async (overrideTopic?: string) => {
    if (!genSubject || isGenerating) return;
    const topicToUse = (overrideTopic ?? genTopic).trim();
    if (overrideTopic !== undefined) setGenTopic(overrideTopic);

    setIsGenerating(true);
    setGenError(null);

    try {
      const deckIds = new Set(
        state.decks.filter((d) => d.subjectId === genSubject.id).map((d) => d.id)
      );
      const notesContext = state.notes
        .filter((n) => n.subjectId === genSubject.id)
        .slice(0, 3)
        .map((n) => ({
          title: n.title,
          cues: n.cues.slice(0, 300),
          content: n.content.slice(0, 600),
          summary: n.summary.slice(0, 300),
        }));
      const cardsContext = state.cards
        .filter((c) => deckIds.has(c.deckId))
        .slice(0, 8)
        .map((c) => ({ front: c.front, back: c.back }));
      const weakPointsContext = (state.weakPoints ?? [])
        .filter((w) => w.subjectId === genSubject.id && w.severity !== 'resolved')
        .slice(0, 4)
        .map((w) => ({ topic: w.topic, evidence: w.evidence }));
      const previousTitles = entries
        .filter((e) => e.subjectId === genSubject.id)
        .sort((a, b) => a.orderNumber - b.orderNumber)
        .map((e) => `${String(e.orderNumber).padStart(2, '0')}. ${e.title}`);

      const res = await apiFetch('/api/caderno/generate-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutorTarget,
          subjectId: genSubject.id,
          subjectName: genSubject.name,
          origin: genOrigin,
          topic: topicToUse,
          previousTitles,
          notesContext,
          cardsContext,
          weakPointsContext,
          customOfficialDocs: getCustomOfficialDocsForSubject(genSubject.id),
        }),
      });

      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler a resposta da lousa.'
      );
      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Não foi possível escrever a lousa.',
        defaultFallbackLabel: 'Roteiro offline montado com suas anotações e cartões locais.',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setGenQuotaInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Não foi possível escrever a lousa.');
      }
      setCooldownSeconds(0);
      setGenQuotaInfo(null);

      if (res.status === 202 && typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          subjectId: genSubject.id,
          subjectName: genSubject.name,
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
        return;
      }

      const created = onAddChalkboardEntry(data as ChalkboardEntryDraft);
      setSubjectFilter(created.subjectId);
      setOriginFilter('ALL');
      setCopyFilter('ALL');
      setSelectedEntryId(created.id);
      setGenTopic('');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao gerar lousa.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCreateLocalBoard = () => {
    if (!genSubject) return;
    const deckIds = new Set(
      state.decks.filter((d) => d.subjectId === genSubject.id).map((d) => d.id)
    );
    const draft = studySessionToChalkboardDraft({
      subjectId: genSubject.id,
      subjectName: genSubject.name,
      minutes: state.settings.focusMinutes,
      origin: genOrigin,
      sourceLabel: genOrigin === 'revisao' ? 'Roteiro de revisão' : 'Roteiro de estudo',
      sessionNote: genTopic.trim() || genTopicSuggestions[0] || `Tópico em ${genSubject.name}`,
      relatedNotes: state.notes.filter((n) => n.subjectId === genSubject.id).slice(0, 3),
      sampleCards: state.cards.filter((c) => deckIds.has(c.deckId)).slice(0, 4),
    });
    const created = onAddChalkboardEntry(draft);
    setSubjectFilter(created.subjectId);
    setOriginFilter('ALL');
    setCopyFilter('ALL');
    setSelectedEntryId(created.id);
    setGenTopic('');
    setGenError(null);
  };

  const handleCopyBoardText = async () => {
    if (!activeEntry) return;
    try {
      await navigator.clipboard.writeText(formatChalkboardForCopy(activeEntry));
      setCopiedTextState(true);
      window.setTimeout(() => setCopiedTextState(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Sequential Notebook Index & Board Builder */}
      <aside className="lg:col-span-4 space-y-5">
        {/* Generator Card */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Nova anotação no quadro
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Toda aula explicada, revisão ou bloco de foco gera uma lousa em sequência lógica. Você também pode pedir uma nova lousa direto aqui.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenerateBoard();
            }}
            className="space-y-3.5"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="caderno-gen-subject"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Matéria
              </label>
              <select
                id="caderno-gen-subject"
                value={genSubjectId}
                onChange={(e) => setGenSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Tipo de lousa
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {ORIGIN_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGenOrigin(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      genOrigin === opt.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="caderno-gen-topic"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Assunto / tópico (opcional)
              </label>
              <input
                id="caderno-gen-topic"
                type="text"
                value={genTopic}
                onChange={(e) => setGenTopic(e.target.value)}
                placeholder={`Ex: próximo tópico de ${genSubject?.name ?? 'estudo'}...`}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {activeMicrosoftStage && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3 py-2.5 space-y-1">
                <div className="text-[11px] font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-300">
                  {activeMicrosoftStage.badgeLabel} · {activeMicrosoftStage.pillarLabel}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeMicrosoftStage.previousStageConnection}
                </p>
              </div>
            )}

            {matchedOfficialDocs.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Base oficial consultada automaticamente:
                </div>
                <div className="truncate">
                  {matchedOfficialDocs.map((d) => `${d.authority} (${d.title})`).join(' · ')}
                </div>
              </div>
            )}

            {genTopicSuggestions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Sugestões para {activeMicrosoftStage ? `${activeMicrosoftStage.code} (Etapa ${activeMicrosoftStage.stage})` : targetSummary}:
                </div>
                <div className="flex flex-col gap-1.5">
                  {genTopicSuggestions.map((sug, idx) => (
                    <button
                      key={`${sug}-${idx}`}
                      type="button"
                      onClick={() => handleGenerateBoard(sug)}
                      disabled={isGenerating}
                      className="text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-lg transition-colors truncate"
                      title={sug}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={isGenerating || !genSubject}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                <PenTool className={`h-4 w-4 ${isGenerating ? 'animate-pulse' : ''}`} />
                <span>{isGenerating ? 'Escrevendo no quadro...' : 'Escrever no quadro (IA)'}</span>
              </button>

              <button
                type="button"
                onClick={handleCreateLocalBoard}
                disabled={!genSubject}
                className="w-full px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                Montar roteiro offline com meus dados
              </button>
            </div>
          </form>

          {pendingJob && (
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3 flex items-center justify-between gap-2 text-xs text-blue-900 dark:text-blue-200">
              <span className="inline-flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
                {pendingJob.status === 'retrying'
                  ? 'Escrevendo lousa no backend...'
                  : `Limite 429 — nova tentativa em ${pendingJob.remainingSeconds}s`}
              </span>
              <span className="font-mono tabular-nums font-semibold shrink-0">
                {pendingJob.remainingSeconds}s
              </span>
            </div>
          )}

          {genError && (
            <ApiQuotaNotice
              message={genQuotaInfo?.message ?? genError}
              isRateLimited={genQuotaInfo?.isRateLimited}
              retryAfterSeconds={cooldownSeconds}
              usedFallback={genQuotaInfo?.usedFallback}
              fallbackLabel={genQuotaInfo?.fallbackLabel}
            />
          )}
        </section>

        {/* Sequential Index */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sequência do Caderno ({filteredEntries.length})
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {copiedCount}/{entries.length} copiadas
            </span>
          </div>

          <div className="space-y-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filtrar lousas por matéria"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">Todas as matérias ({entries.length})</option>
              {state.subjects.map((subj) => {
                const count = entries.filter((e) => e.subjectId === subj.id).length;
                return (
                  <option key={subj.id} value={subj.id}>
                    {subj.name} ({count})
                  </option>
                );
              })}
            </select>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'ALL', label: 'Todas' },
                  { id: 'UNCOPIED', label: 'A copiar' },
                  { id: 'COPIED', label: 'Copiadas' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCopyFilter(item.id)}
                  className={`py-1 rounded-md font-medium transition-colors ${
                    copyFilter === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'ALL', label: 'Estudo + Rev' },
                  { id: 'estudo', label: 'Aulas' },
                  { id: 'revisao', label: 'Revisões' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setOriginFilter(item.id)}
                  className={`py-1 rounded-md font-medium transition-colors ${
                    originFilter === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center leading-relaxed">
              Nenhuma lousa neste filtro ainda. Estude no Professor Particular, conclua um bloco no Timer ou gere uma lousa acima.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {filteredEntries.map((entry) => {
                const subj = subjectMap.get(entry.subjectId);
                const isActive = activeEntry?.id === entry.id;
                const seqNum = String(entry.orderNumber).padStart(2, '0');
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedEntryId(entry.id)}
                      className={`w-full text-left px-3 py-2.5 transition-colors flex items-start justify-between gap-2.5 ${
                        isActive
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{ backgroundColor: subj?.color ?? '#1D4ED8' }}
                            aria-hidden="true"
                          />
                          <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                            {entry.origin === 'revisao' ? 'REV' : 'AULA'} {seqNum}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{entry.subjectName}</span>
                        </div>
                        <div className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {entry.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {entry.sourceLabel} · {new Date(entry.createdAt).toLocaleDateString('pt-BR')}
                        </div>
                      </div>

                      {entry.copiedToPhysicalNotebook && (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                          aria-label="Já copiada para o caderno físico"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </aside>

      {/* Right Column: School Chalkboard Canvas */}
      <section className="lg:col-span-8 space-y-4">
        {!activeEntry ? (
          <div className="bg-[#16251f] text-[#eef2ea] border border-[#2c4239] border-b-4 border-b-[#6e5239] rounded-xl p-10 text-center space-y-5">
            <BookMarked className="h-10 w-10 text-[#f4d57b] mx-auto" />
            <div className="space-y-2 max-w-lg mx-auto">
              <h2 className="font-display text-xl font-semibold text-[#fffdf5]">
                Seu quadro negro de estudos ainda está limpo
              </h2>
              <p className="text-xs sm:text-sm text-[#cbd8d0] leading-relaxed">
                Cada vez que você gerar uma <strong>Explicação Detalhada</strong>, fizer uma <strong>Revisão</strong> com o Professor ou concluir um <strong>Timer de Foco</strong>, o sistema organiza o conteúdo aqui em sequência numérica pronta para copiar no seu caderno físico.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleGenerateBoard()}
                disabled={!genSubject || isGenerating}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-[#16251f] bg-[#f4d57b] hover:bg-[#fae093] rounded-lg transition-colors"
              >
                <PenTool className="h-4 w-4" />
                <span>Escrever primeira aula no quadro</span>
              </button>
              <button
                type="button"
                onClick={onNavigateToTutor}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-[#eef2ea] border border-[#eef2ea]/25 hover:bg-white/5 rounded-lg transition-colors"
              >
                Ir para Professor Particular
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Notebook Toolbar */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => {
                    if (activeIndex > 0) setSelectedEntryId(filteredEntries[activeIndex - 1].id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Anterior</span>
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 px-1">
                  {activeIndex + 1}/{filteredEntries.length}
                </span>
                <button
                  type="button"
                  disabled={activeIndex < 0 || activeIndex >= filteredEntries.length - 1}
                  onClick={() => {
                    if (activeIndex >= 0 && activeIndex < filteredEntries.length - 1) {
                      setSelectedEntryId(filteredEntries[activeIndex + 1].id);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <span>Próxima</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleCopied(activeEntry.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    activeEntry.copiedToPhysicalNotebook
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {activeEntry.copiedToPhysicalNotebook
                      ? 'Copiada no meu caderno'
                      : 'Marcar como copiada no caderno'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyBoardText()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedTextState ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedTextState ? 'Texto copiado' : 'Copiar roteiro'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                  title="Imprimir lousa"
                >
                  <Printer className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteEntry(activeEntry.id)}
                  aria-label="Apagar anotação da lousa"
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Authentic School Chalkboard (Quadro Negro) */}
            <article className="bg-[#16251f] text-[#f1f4ec] border border-[#2c4239] border-b-4 border-b-[#6e5239] rounded-xl p-6 sm:p-8 space-y-6 shadow-sm">
              {/* Board Header */}
              <header className="pb-5 border-b border-[#eef2ea]/15 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#95d5b2]">
                  <span>
                    {activeEntry.subjectName.toUpperCase()} ·{' '}
                    {activeEntry.origin === 'revisao' ? 'REVISÃO' : 'AULA'}{' '}
                    {String(activeEntry.orderNumber).padStart(2, '0')}
                  </span>
                  <span className="text-[#c5d4cb]">
                    {activeEntry.sourceLabel} ·{' '}
                    {new Date(activeEntry.createdAt).toLocaleDateString('pt-BR')}
                  </span>
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#fffdf5] text-balance">
                  {activeEntry.title}
                </h2>

                {activeEntry.objective && (
                  <p className="text-xs sm:text-sm text-[#c7ddd1] leading-relaxed">
                    <span className="text-[#f4d57b] font-semibold">Objetivo da folha:</span>{' '}
                    {activeEntry.objective}
                  </p>
                )}
              </header>

              {/* 1. Central Concept */}
              <section className="space-y-2">
                <h3 className="font-mono text-xs sm:text-sm font-semibold uppercase tracking-wide text-[#f4d57b]">
                  1. Conceito Central (escreva no topo da página)
                </h3>
                <div className="rounded-lg border border-[#eef2ea]/20 bg-[#121f1a] px-4 py-3.5 text-sm sm:text-base text-[#f6f8f2] leading-relaxed whitespace-pre-wrap">
                  {activeEntry.centralConcept}
                </div>
              </section>

              {/* 2. Logical Hierarchical Outline */}
              {activeEntry.schemeGroups.length > 0 && (
                <section className="space-y-3.5">
                  <h3 className="font-mono text-xs sm:text-sm font-semibold uppercase tracking-wide text-[#f4d57b]">
                    2. Esquema Lógico do Quadro (copie em tópicos e setas)
                  </h3>
                  <div className="space-y-4">
                    {activeEntry.schemeGroups.map((group, gIdx) => (
                      <div
                        key={`${group.title}-${gIdx}`}
                        className="rounded-lg border border-[#eef2ea]/12 bg-[#13211c] p-4 space-y-2"
                      >
                        <div className="text-sm font-semibold text-[#8ecae6] flex items-baseline gap-2">
                          <span className="font-mono text-xs tabular-nums">
                            2.{gIdx + 1}
                          </span>
                          <span>{group.title}</span>
                        </div>
                        <ul className="space-y-1.5 pl-1">
                          {group.points.map((pt, pIdx) => (
                            <li
                              key={pIdx}
                              className="flex items-start gap-2 text-xs sm:text-sm text-[#edf2e8] leading-relaxed"
                            >
                              <span
                                className="font-mono text-[#f4d57b] shrink-0 mt-0.5"
                                aria-hidden="true"
                              >
                                →
                              </span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. Rule vs Exception / FCC Confusion Guard */}
              {activeEntry.comparisons.length > 0 && (
                <section className="space-y-3">
                  <h3 className="font-mono text-xs sm:text-sm font-semibold uppercase tracking-wide text-[#f6a6a1]">
                    3. Atenção na Prova · Regra × Exceção
                  </h3>
                  <div className="divide-y divide-[#eef2ea]/15 border border-[#f6a6a1]/35 bg-[#192420] rounded-lg">
                    {activeEntry.comparisons.map((comp, idx) => (
                      <div key={idx} className="p-3.5 space-y-1">
                        <div className="text-xs sm:text-sm font-semibold flex flex-wrap items-center gap-1.5">
                          <span className="text-[#f6a6a1]">{comp.leftLabel}</span>
                          <span className="text-[#9cb3a7] font-normal">×</span>
                          <span className="text-[#95d5b2]">{comp.rightLabel}</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#e4ebe1] leading-relaxed">
                          {comp.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 4. Worked Example */}
              {activeEntry.workedExample && (
                <section className="space-y-2">
                  <h3 className="font-mono text-xs sm:text-sm font-semibold uppercase tracking-wide text-[#8ecae6]">
                    4. Exemplo / Caso Comentado
                  </h3>
                  <div className="rounded-lg border border-[#8ecae6]/30 bg-[#121f1a] p-4 text-xs sm:text-sm text-[#edf2e8] leading-relaxed whitespace-pre-wrap">
                    {activeEntry.workedExample}
                  </div>
                </section>
              )}

              {/* 5. Final 3-Line Summary + Memorize Box */}
              <footer className="pt-4 border-t border-[#eef2ea]/15 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-[#f4d57b]/35 bg-[#121f1a] p-4 space-y-2">
                  <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#f4d57b]">
                    5. Síntese para Sublinhar no Caderno
                  </h3>
                  <p className="text-xs sm:text-sm text-[#f6f8f2] leading-relaxed underline decoration-[#f4d57b]/45 underline-offset-4">
                    {activeEntry.threeLineSummary}
                  </p>
                </div>

                {activeEntry.memorizeItems.length > 0 && (
                  <div className="rounded-lg border border-[#95d5b2]/35 bg-[#121f1a] p-4 space-y-2">
                    <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#95d5b2]">
                      Quadro de Decoreba (Prazos / Regras)
                    </h3>
                    <ul className="space-y-1.5 text-xs sm:text-sm text-[#edf2e8]">
                      {activeEntry.memorizeItems.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2 leading-relaxed">
                          <span className="font-mono text-[#95d5b2] shrink-0">[ ]</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </footer>

              <div className="pt-2 border-t border-[#eef2ea]/10 text-xs text-[#a9bdb2] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Ordem lógica no papel: Cabeçalho → 1. Definição → 2. Esquema com setas → 3. Tabela Regra × Exceção → 4. Exemplo → 5. Sublinhar síntese.
                </span>
                <span className="font-mono tabular-nums text-[#f4d57b]">
                  Folha #{String(activeEntry.orderNumber).padStart(2, '0')}
                </span>
              </div>

              {activeEntry.officialSources && activeEntry.officialSources.length > 0 && (
                <div className="pt-3 border-t border-[#eef2ea]/10 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wide text-[#95d5b2]">
                    Fontes oficiais consultadas
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeEntry.officialSources.slice(0, 5).map((src) => {
                      const safeHref = toSafeExternalUrl(src.uri);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={safeHref}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#8ecae6] bg-[#121f1a] border border-[#8ecae6]/30 rounded hover:border-[#8ecae6] max-w-xs truncate"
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
          </>
        )}
      </section>
    </div>
  );
}
