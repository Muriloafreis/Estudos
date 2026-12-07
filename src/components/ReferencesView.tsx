import {
  ArrowRight,
  BookPlus,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Globe,
  NotebookPen,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  MaterialUpdateItem,
  NavSection,
  RelatedReferenceItem,
  ResearchResult,
  StudyState,
  TaskPriority,
} from '../types/study';
import { apiFetch } from '../utils/apiClient';
import {
  type ParsedApiQuotaInfo,
  parseApiRateLimitOrFallback,
} from '../utils/apiErrorHandling';
import { safeReadJsonResponse } from '../utils/safeJsonFetch';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { ApiQuotaNotice } from './ApiQuotaNotice';

interface ReferencesViewProps {
  state: StudyState;
  onNavigate: (section: NavSection) => void;
  onMergeResearchCache: (
    result: ResearchResult,
    targetSubjectIds: string[],
    targetSubjectNames: string[]
  ) => void;
  onSaveUpdateToNote: (item: MaterialUpdateItem) => void;
  onCreateUpdateTask: (subjectId: string, title: string) => void;
  onAddRelatedSubject: (item: RelatedReferenceItem) => void;
  onCreateRelatedTask: (
    subjectId: string,
    title: string,
    minutes: number,
    priority: TaskPriority
  ) => void;
}

const RELATION_LABELS: Record<RelatedReferenceItem['relationType'], string> = {
  cites: 'Cita seu material como referência',
  prerequisite_for: 'Usa seu material como base',
  standard_or_framework: 'Norma ou framework relacionado',
  advanced_continuation: 'Continuação avançada',
};

export function ReferencesView({
  state,
  onNavigate,
  onMergeResearchCache,
  onSaveUpdateToNote,
  onCreateUpdateTask,
  onAddRelatedSubject,
  onCreateRelatedTask,
}: ReferencesViewProps) {
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('ALL');
  const [activeResultTab, setActiveResultTab] = useState<string>('ALL');
  const [customFocus, setCustomFocus] = useState('');
  const [loadingTarget, setLoadingTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorQuotaInfo, setErrorQuotaInfo] = useState<ParsedApiQuotaInfo | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [pendingJob, setPendingJob] = useState<{
    jobId: string;
    targetIds: string[];
    targetNames: string[];
    remainingSeconds: number;
    status: 'waiting_retry' | 'retrying';
  } | null>(null);
  const [autoRetrySuccessMsg, setAutoRetrySuccessMsg] = useState<string | null>(null);
  const [savedUpdateIds, setSavedUpdateIds] = useState<Set<string>>(new Set());
  const [savedTaskIds, setSavedTaskIds] = useState<Set<string>>(new Set());

  const cache = state.researchCache ?? null;
  const existingSubjectNames = new Set(state.subjects.map((s) => s.name.trim().toLowerCase()));
  const loading = loadingTarget !== null;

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
        const job = await safeReadJsonResponse<any>(
          res,
          'Falha ao consultar tarefa de referências.'
        );
        if (job.status === 'completed' && job.result) {
          onMergeResearchCache(
            job.result as ResearchResult,
            pendingJob.targetIds,
            pendingJob.targetNames
          );
          setPendingJob(null);
          setAutoRetrySuccessMsg(
            'Nova tentativa automática após 1 minuto concluída com a Pesquisa Google da IA.'
          );
        } else if (job.status === 'failed') {
          setPendingJob(null);
          if (job.error) setError(job.error);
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
        // Ignore transient network poll error
      }
    };

    const pollId = window.setInterval(pollJob, 3000);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(pollId);
    };
  }, [pendingJob?.jobId, onMergeResearchCache]);

  const cancelPendingRetry = async () => {
    if (!pendingJob) return;
    const jobId = pendingJob.jobId;
    setPendingJob(null);
    try {
      await apiFetch(`/api/ai-jobs/${jobId}`, { method: 'DELETE' });
    } catch {
      // Ignore cleanup errors
    }
  };

  const handleRunSearch = async (overrideSubjectFilter?: string) => {
    if (state.subjects.length === 0) return;

    const activeFilter = overrideSubjectFilter ?? selectedSubjectFilter;
    if (overrideSubjectFilter) {
      setSelectedSubjectFilter(overrideSubjectFilter);
    }

    const targetSubjects =
      activeFilter === 'ALL'
        ? state.subjects
        : state.subjects.filter((s) => s.id === activeFilter);

    if (targetSubjects.length === 0) return;

    setLoadingTarget(activeFilter);
    setError(null);
    setAutoRetrySuccessMsg(null);
    if (pendingJob) {
      void cancelPendingRetry();
    }

    try {
      const payloadSubjects = targetSubjects.map((subj) => {
        const subjNotes = state.notes.filter((n) => n.subjectId === subj.id);
        const subjDecks = state.decks.filter((d) => d.subjectId === subj.id);
        const deckIds = new Set(subjDecks.map((d) => d.id));
        const subjCards = state.cards.filter((c) => deckIds.has(c.deckId));

        const sourceFiles: string[] = [];
        for (const deck of subjDecks) {
          if (deck.description.startsWith('Baseado em:')) {
            const raw = deck.description.replace('Baseado em:', '').trim();
            for (const part of raw.split(',')) {
              const clean = part.trim();
              if (clean) sourceFiles.push(clean);
            }
          }
        }
        for (const note of subjNotes) {
          if (note.title) sourceFiles.push(note.title);
        }

        return {
          id: subj.id,
          name: subj.name,
          color: subj.color,
          sourceFiles: Array.from(new Set(sourceFiles)).slice(0, 8),
          noteSummaries: subjNotes
            .map((n) => `${n.title}: ${n.summary || n.cues || n.content.slice(0, 180)}`)
            .slice(0, 2),
          cardTopics: subjCards.map((c) => c.front).slice(0, 6),
        };
      });

      const res = await apiFetch('/api/research-materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjects: payloadSubjects,
          customFocus: customFocus.trim() || undefined,
        }),
      });

      const data = await safeReadJsonResponse<any>(
        res,
        'Não foi possível ler as referências retornadas pelo servidor.'
      );
      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Não foi possível pesquisar referências atualizadas.',
        defaultFallbackLabel: 'Catálogo de documentação oficial local + fontes da Web (OpenAlex/Wikipedia).',
      });
      if (!res.ok) {
        if (parsedQuota.retryAfterSeconds > 0) {
          setCooldownSeconds(parsedQuota.retryAfterSeconds);
        }
        setErrorQuotaInfo(parsedQuota);
        throw new Error(parsedQuota.message || 'Não foi possível pesquisar referências atualizadas.');
      }
      setCooldownSeconds(0);
      setErrorQuotaInfo(parsedQuota.usedFallback ? parsedQuota : null);

      const targetIds = targetSubjects.map((s) => s.id);
      const targetNames = targetSubjects.map((s) => s.name);
      onMergeResearchCache(data as ResearchResult, targetIds, targetNames);

      if (typeof data?.pendingRetryJobId === 'string') {
        setPendingJob({
          jobId: data.pendingRetryJobId,
          targetIds,
          targetNames,
          remainingSeconds: Number(data.retryAfterSeconds) || 60,
          status: 'waiting_retry',
        });
      }

      if (activeFilter !== 'ALL') {
        setActiveResultTab(activeFilter);
      } else {
        setActiveResultTab('ALL');
      }
      setSavedUpdateIds(new Set());
      setSavedTaskIds(new Set());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao buscar versões atualizadas e matérias relacionadas.'
      );
    } finally {
      setLoadingTarget(null);
    }
  };

  if (state.subjects.length === 0) {
    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 space-y-5">
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
            Importe seus materiais primeiro para pesquisar atualizações
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Esta área usa suas matérias, anotações e arquivos do Google Drive como base para encontrar versões mais recentes na web e outras matérias que citam esses conteúdos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('materials')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <FolderOpen className="h-4 w-4" />
          <span>Ir para Materiais (Drive)</span>
        </button>
      </div>
    );
  }

  // Group cached results by each base subject
  const subjectGroups = state.subjects.map((subj) => {
    const subjLower = subj.name.trim().toLowerCase();
    const updates = (cache?.updates ?? []).filter(
      (u) =>
        u.baseSubjectId === subj.id ||
        u.baseSubjectName.trim().toLowerCase() === subjLower
    );
    const related = (cache?.relatedMaterials ?? []).filter((r) =>
      r.baseSubjectNames.some((bn) => bn.trim().toLowerCase() === subjLower)
    );
    return { subject: subj, updates, related };
  });

  // Catch any updates/related items whose base name didn't match an active subject cleanly
  const matchedUpdateIds = new Set(subjectGroups.flatMap((g) => g.updates.map((u) => u.id)));
  const matchedRelatedIds = new Set(subjectGroups.flatMap((g) => g.related.map((r) => r.id)));
  const unmatchedUpdates = (cache?.updates ?? []).filter((u) => !matchedUpdateIds.has(u.id));
  const unmatchedRelated = (cache?.relatedMaterials ?? []).filter(
    (r) => !matchedRelatedIds.has(r.id)
  );

  const visibleSubjectGroups =
    activeResultTab === 'ALL'
      ? subjectGroups.filter((g) => g.updates.length > 0 || g.related.length > 0)
      : subjectGroups.filter((g) => g.subject.id === activeResultTab);

  return (
    <div className="space-y-6">
      {/* Control Panel + Per-Subject Research Launcher */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Pesquisa separada por matéria (atualizações e citações)</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Pesquise uma matéria de cada vez para economizar cota e manter os resultados organizados individualmente, ou busque todas juntas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label
              htmlFor="research-subject-filter"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Escopo da busca
            </label>
            <select
              id="research-subject-filter"
              value={selectedSubjectFilter}
              onChange={(e) => setSelectedSubjectFilter(e.target.value)}
              disabled={loading}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">Todas as matérias ({state.subjects.length})</option>
              {state.subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="research-custom-focus"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Foco opcional (ex: edições 2025/2026, frameworks, artigos)
            </label>
            <input
              id="research-custom-focus"
              type="text"
              value={customFocus}
              onChange={(e) => setCustomFocus(e.target.value)}
              disabled={loading}
              placeholder="Ex: novas versões de exame, normas NIST/MITRE, próximos níveis..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="button"
              onClick={() => handleRunSearch()}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Pesquisando...' : 'Buscar selecionada(s)'}</span>
            </button>
          </div>
        </div>

        {/* Separated list of subjects with 1-click individual search */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Matérias separadas ({state.subjects.length}) — clique para buscar individualmente (1 chamada por vez)
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {subjectGroups.map(({ subject, updates, related }) => {
              const isSearchingThis = loadingTarget === subject.id;
              return (
                <div
                  key={subject.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: subject.color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {subject.name}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                      · {updates.length} {updates.length === 1 ? 'atualização' : 'atualizações'} · {related.length} {related.length === 1 ? 'referência' : 'referências'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRunSearch(subject.id)}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center shrink-0"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{isSearchingThis ? 'Buscando...' : 'Buscar só esta'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {error && (
        <div className="space-y-2">
          <ApiQuotaNotice
            message={errorQuotaInfo?.message ?? error}
            isRateLimited={errorQuotaInfo?.isRateLimited}
            retryAfterSeconds={cooldownSeconds}
            usedFallback={errorQuotaInfo?.usedFallback}
            fallbackLabel={errorQuotaInfo?.fallbackLabel}
            onRetry={() => handleRunSearch()}
            retryLabel="Tentar novamente"
            retryDisabled={loading}
          />
          {(errorQuotaInfo?.isRateLimited || error.includes('429')) &&
            selectedSubjectFilter === 'ALL' &&
            state.subjects.length > 1 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRunSearch(state.subjects[0].id)}
                  disabled={loading || cooldownSeconds > 0}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  Buscar só {state.subjects[0].name}
                </button>
              </div>
            )}
        </div>
      )}

      {loading && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
            <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
            <span>Consultando fontes atualizadas e referências cruzadas na Pesquisa Google...</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Buscando edições mais recentes e outras matérias, certificações ou normas que citam seus materiais.
          </p>
        </section>
      )}

      {pendingJob && (
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
            <RefreshCw className="h-4 w-4 animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              {pendingJob.status === 'retrying'
                ? 'Executando nova tentativa automática com a Pesquisa Google da IA no backend...'
                : (
                  <>
                    Limite 429 atingido — nova tentativa automática programada no backend em{' '}
                    <strong className="font-mono tabular-nums">{pendingJob.remainingSeconds}s</strong>.
                  </>
                )}
            </span>
          </div>
          <button
            type="button"
            onClick={cancelPendingRetry}
            className="px-3 py-1.5 text-xs font-medium text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center shrink-0"
          >
            Cancelar espera
          </button>
        </div>
      )}

      {autoRetrySuccessMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4 flex items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
            {autoRetrySuccessMsg}
          </p>
          <button
            type="button"
            onClick={() => setAutoRetrySuccessMsg(null)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {cache && !loading && (
        <div className="space-y-6">
          {cache.notice && !pendingJob && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
                {cache.notice}
              </p>
              <button
                type="button"
                onClick={() => handleRunSearch()}
                disabled={loading}
                className="px-3.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-100 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Refazer com Gemini
              </button>
            </div>
          )}

          {/* Overview + Subject Separation Tabs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                <span>Última busca: {cache.scopeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {new Date(cache.searchedAt).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                <span>{cache.updates.length} atualizações</span>
                <span aria-hidden="true">·</span>
                <span>{cache.relatedMaterials.length} matérias relacionadas</span>
                <span aria-hidden="true">·</span>
                <span>{cache.groundingSources.length} fontes web</span>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {cache.overview}
            </p>

            {/* Subject Filter Strip */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveResultTab('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  activeResultTab === 'ALL'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Todas com resultados
              </button>
              {subjectGroups.map(({ subject, updates, related }) => {
                const count = updates.length + related.length;
                const isActive = activeResultTab === subject.id;
                return (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => setActiveResultTab(subject.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-sm shrink-0"
                      style={{ backgroundColor: subject.color }}
                      aria-hidden="true"
                    />
                    <span>{subject.name}</span>
                    <span className="font-mono tabular-nums opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Separated Per-Subject Cards */}
          {visibleSubjectGroups.map(({ subject, updates, related }) => (
            <section
              key={subject.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: subject.color }}
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {subject.name}
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                  <span>{updates.length} atualizações</span>
                  <span aria-hidden="true">·</span>
                  <span>{related.length} referências citadas</span>
                </div>
              </div>

              {updates.length === 0 && related.length === 0 ? (
                <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Nenhuma busca salva ainda para {subject.name}.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRunSearch(subject.id)}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Buscar agora para {subject.name}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Updated Versions for this Subject */}
                  {updates.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Versões e materiais mais atualizados ({updates.length})
                      </h4>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {updates.map((upd) => {
                          const isNoteSaved = savedUpdateIds.has(upd.id);
                          const isTaskSaved = savedTaskIds.has(upd.id);

                          return (
                            <article key={upd.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                  {upd.publishedOrUpdatedInfo && (
                                    <div className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-medium">
                                      {upd.publishedOrUpdatedInfo}
                                    </div>
                                  )}
                                  <h5 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                                    {upd.title}
                                  </h5>
                                </div>

                                {(() => {
                                  const safeSourceUrl = toSafeExternalUrl(upd.sourceUrl);
                                  if (!safeSourceUrl) return null;
                                  return (
                                    <a
                                      href={safeSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                      <span>Abrir fonte</span>
                                    </a>
                                  );
                                })()}
                              </div>

                              {upd.whatChanged && (
                                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                                    O que mudou:
                                  </strong>{' '}
                                  {upd.whatChanged}
                                </p>
                              )}

                              {upd.summary && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                  {upd.summary}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {isNoteSaved ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 px-2 py-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Salvo em Anotações</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSaveUpdateToNote({ ...upd, baseSubjectId: subject.id });
                                      setSavedUpdateIds((prev) => new Set(prev).add(upd.id));
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <NotebookPen className="h-3.5 w-3.5" />
                                    <span>Importar para Anotações</span>
                                  </button>
                                )}

                                {isTaskSaved ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 px-2 py-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Tarefa criada</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onCreateUpdateTask(
                                        subject.id,
                                        `Estudar atualização: ${upd.title}`
                                      );
                                      setSavedTaskIds((prev) => new Set(prev).add(upd.id));
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>Criar tarefa no planejamento</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Related/Citing Materials for this Subject */}
                  {related.length > 0 && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Outras matérias que citam ou referenciam {subject.name} ({related.length})
                      </h4>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {related.map((rel) => {
                          const alreadyInWorkspace = existingSubjectNames.has(
                            rel.title.trim().toLowerCase()
                          );
                          const isTaskAdded = savedTaskIds.has(rel.id);

                          return (
                            <article key={rel.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                  <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                                    {RELATION_LABELS[rel.relationType] ?? 'Referência relacionada'}
                                  </div>
                                  <div className="flex items-center gap-2.5">
                                    <span
                                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                                      style={{ backgroundColor: rel.suggestedColor }}
                                      aria-hidden="true"
                                    />
                                    <h5 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                                      {rel.title}
                                    </h5>
                                  </div>
                                </div>

                                {(() => {
                                  const safeSourceUrl = toSafeExternalUrl(rel.sourceUrl);
                                  if (!safeSourceUrl) return null;
                                  return (
                                    <a
                                      href={safeSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                      <span>Abrir fonte</span>
                                    </a>
                                  );
                                })()}
                              </div>

                              {rel.relationExplanation && (
                                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                                    Conexão:
                                  </strong>{' '}
                                  {rel.relationExplanation}
                                </p>
                              )}

                              {rel.summary && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                  {rel.summary}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {alreadyInWorkspace ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 px-2 py-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Matéria adicionada ao workspace</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onAddRelatedSubject(rel)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <BookPlus className="h-3.5 w-3.5" />
                                    <span>Adicionar como nova matéria</span>
                                  </button>
                                )}

                                {!alreadyInWorkspace && !isTaskAdded && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onCreateRelatedTask(
                                        subject.id,
                                        `Explorar referência citada: ${rel.title}`,
                                        30,
                                        'medium'
                                      );
                                      setSavedTaskIds((prev) => new Set(prev).add(rel.id));
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>Criar tarefa de leitura</span>
                                  </button>
                                )}

                                {isTaskAdded && (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 px-2 py-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Tarefa criada</span>
                                  </span>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          ))}

          {/* Fallback section for any unmatched cross-subject entries */}
          {activeResultTab === 'ALL' && (unmatchedUpdates.length > 0 || unmatchedRelated.length > 0) && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Referências transversais
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {unmatchedUpdates.map((upd) => (
                  <div key={upd.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {upd.baseSubjectName}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {upd.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{upd.whatChanged}</p>
                  </div>
                ))}
                {unmatchedRelated.map((rel) => (
                  <div key={rel.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-blue-600 dark:text-blue-400">
                        {RELATION_LABELS[rel.relationType]} · Base: {rel.baseSubjectNames.join(', ')}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {rel.title}
                      </div>
                    </div>
                    {!existingSubjectNames.has(rel.title.trim().toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => onAddRelatedSubject(rel)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Adicionar matéria
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Grounding web URLs */}
          {cache.groundingSources.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Fontes consultadas na Pesquisa Google ({cache.groundingSources.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Links reais retornados durante a verificação na web
                </p>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {cache.groundingSources.map((src, idx) => {
                  const safeUri = toSafeExternalUrl(src.uri);
                  if (!safeUri) return null;
                  return (
                    <li key={`${safeUri}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                      <a
                        href={safeUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-4 text-sm text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <span className="truncate">{src.title || safeUri}</span>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          <span>Visitar</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
