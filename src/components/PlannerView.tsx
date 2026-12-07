import { CalendarPlus, Check, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  findMatchingSubjectForCertification,
  findMicrosoftTrailStage,
  getCertificationPlannerSuggestions,
  MICROSOFT_SECURITY_TRAIL,
} from '../data/trf3Preset';
import { StudyTask, Subject, TaskPriority, TutorTargetConfig } from '../types/study';

interface PlannerViewProps {
  subjects: Subject[];
  tasks: StudyTask[];
  tutorTarget?: TutorTargetConfig;
  onAddTask: (task: Omit<StudyTask, 'id' | 'completed' | 'createdAt'>) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onFocusTask: (task: StudyTask) => void;
  onScheduleInCalendar?: (task: StudyTask) => void;
  onCreateSubject?: (name: string, color?: string) => Subject;
}

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa',
};

export function PlannerView({
  subjects,
  tasks,
  tutorTarget,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onFocusTask,
  onScheduleInCalendar,
  onCreateSubject,
}: PlannerViewProps) {
  const [statusFilter, setStatusFilter] = useState<'pending' | 'completed' | 'all'>('pending');
  const [subjectFilter, setSubjectFilter] = useState('all');

  const todayYmd = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const activeCertStage =
    tutorTarget?.mode === 'certificacao'
      ? findMicrosoftTrailStage(tutorTarget.certificationName ?? '')
      : null;

  const [previewStageCode, setPreviewStageCode] = useState<string>(
    activeCertStage?.code ?? 'SC-200'
  );

  useEffect(() => {
    if (activeCertStage) {
      setPreviewStageCode(activeCertStage.code);
    }
  }, [activeCertStage?.code]);

  const initialMatchedSubject =
    tutorTarget?.mode === 'certificacao'
      ? findMatchingSubjectForCertification(tutorTarget.certificationName ?? '', subjects)
      : null;

  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(
    initialMatchedSubject?.id ?? subjects[0]?.id ?? ''
  );
  const [dueDate, setDueDate] = useState(todayYmd);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [estimatedMinutes, setEstimatedMinutes] = useState('25');

  useEffect(() => {
    if (tutorTarget?.mode === 'certificacao') {
      const matched = findMatchingSubjectForCertification(
        tutorTarget.certificationName ?? '',
        subjects
      );
      if (matched) {
        setSubjectId(matched.id);
      }
    }
  }, [tutorTarget?.mode, tutorTarget?.certificationName, subjects]);

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const previewTrailStage =
    MICROSOFT_SECURITY_TRAIL.find((s) => s.code === previewStageCode) ??
    MICROSOFT_SECURITY_TRAIL[0];

  const nonTrailCertSuggestions =
    tutorTarget?.mode === 'certificacao' && !activeCertStage
      ? getCertificationPlannerSuggestions(tutorTarget)
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const mins = Math.max(5, parseInt(estimatedMinutes, 10) || 25);
    onAddTask({
      subjectId: subjectId || subjects[0]?.id || '',
      title,
      dueDate: dueDate || todayYmd,
      priority,
      estimatedMinutes: mins,
    });
    setTitle('');
  };

  const filteredTasks = tasks
    .filter((t) => {
      if (statusFilter === 'pending' && t.completed) return false;
      if (statusFilter === 'completed' && !t.completed) return false;
      if (subjectFilter !== 'all' && t.subjectId !== subjectFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add Task Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Nova tarefa ou meta
        </h3>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Descrição
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Ler capítulo 4 e fazer resumo"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Matéria
          </label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Prazo
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Estimativa (min)
            </label>
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Prioridade
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                  priority === p
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>Adicionar tarefa</span>
        </button>
      </form>

      {/* Task List & Microsoft Trail Planning Suggestions */}
      <div className="lg:col-span-8 space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {nonTrailCertSuggestions
                  ? `Sugestões de planejamento · ${nonTrailCertSuggestions.targetLabel}`
                  : 'Sugestões progressivas · Trilha Microsoft (AZ-900 + Etapas 1 a 5)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {nonTrailCertSuggestions
                  ? 'Adicione metas práticas alinhadas ao exame selecionado.'
                  : `${previewTrailStage.badgeLabel} (${previewTrailStage.pillarLabel}) — ${previewTrailStage.rationale}`}
              </p>
            </div>
            {!nonTrailCertSuggestions && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                Etapa {previewTrailStage.stage} · {previewTrailStage.code}
              </span>
            )}
          </div>

          {!nonTrailCertSuggestions && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {MICROSOFT_SECURITY_TRAIL.map((stage) => {
                const isSelected = stage.code === previewTrailStage.code;
                const isGlobalActive = activeCertStage?.code === stage.code;
                return (
                  <button
                    key={stage.code}
                    type="button"
                    onClick={() => {
                      setPreviewStageCode(stage.code);
                      const matched = findMatchingSubjectForCertification(stage.targetValue, subjects);
                      if (matched) setSubjectId(matched.id);
                    }}
                    className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-400'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-mono tabular-nums font-semibold truncate ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {stage.stage === 0
                        ? 'Etapa 0 · Base'
                        : stage.stage === 1
                          ? 'Etapa 1 · Foco'
                          : `Etapa ${stage.stage}`}
                      {isGlobalActive ? ' · Ativa' : ''}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {stage.code}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!nonTrailCertSuggestions && (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {previewTrailStage.previousStageConnection}
            </p>
          )}

          <div className="space-y-2">
            {(nonTrailCertSuggestions ? nonTrailCertSuggestions.tasks : previewTrailStage.plannerTasks).map(
              (sug, idx) => {
                const alreadyAdded = tasks.some(
                  (t) => t.title.trim().toLowerCase() === sug.title.trim().toLowerCase()
                );
                return (
                  <div
                    key={`${sug.title}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                        {sug.title}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">{sug.estimatedMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span>Prioridade {PRIORITY_LABEL[sug.priority].toLowerCase()}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => {
                        const targetCertName = nonTrailCertSuggestions
                          ? nonTrailCertSuggestions.targetLabel
                          : previewTrailStage.targetValue;
                        let targetSubj = findMatchingSubjectForCertification(
                          targetCertName,
                          subjects
                        );
                        if (!targetSubj && onCreateSubject) {
                          targetSubj = onCreateSubject(
                            nonTrailCertSuggestions
                              ? nonTrailCertSuggestions.targetLabel
                              : previewTrailStage.subjectName,
                            nonTrailCertSuggestions ? undefined : previewTrailStage.color
                          );
                        }
                        const finalSubjId = targetSubj?.id || subjectId || subjects[0]?.id || '';
                        if (targetSubj) {
                          setSubjectId(targetSubj.id);
                        }
                        onAddTask({
                          subjectId: finalSubjId,
                          title: sug.title,
                          dueDate: todayYmd,
                          priority: sug.priority,
                          estimatedMinutes: sug.estimatedMinutes,
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        alreadyAdded
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 cursor-default'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {alreadyAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>No planejamento</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>Adicionar meta</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              }
            )}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(
              [
                { id: 'pending', label: 'Pendentes' },
                { id: 'completed', label: 'Concluídas' },
                { id: 'all', label: 'Todas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filtrar tarefas por matéria"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300"
          >
            <option value="all">Todas as matérias</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {filteredTasks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
            Nenhuma tarefa encontrada neste filtro.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTasks.map((task) => {
              const subj = subjectMap.get(task.subjectId);
              const isOverdue = !task.completed && task.dueDate < todayYmd;
              const isToday = !task.completed && task.dueDate === todayYmd;
              const dateDisplay = isOverdue
                ? 'Atrasada'
                : isToday
                ? 'Hoje'
                : new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                  });

              return (
                <li
                  key={task.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={() => onToggleTask(task.id)}
                      aria-label={`Marcar "${task.title}" como concluída`}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          task.completed
                            ? 'line-through text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span>{subj?.name ?? 'Geral'}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isOverdue
                              ? 'text-red-700 dark:text-red-400 font-medium'
                              : isToday
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : ''
                          }
                        >
                          {dateDisplay}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Prioridade {PRIORITY_LABEL[task.priority].toLowerCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {!task.completed && onScheduleInCalendar && (
                      <button
                        type="button"
                        onClick={() => onScheduleInCalendar(task)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                        <span>Calendar</span>
                      </button>
                    )}
                    {!task.completed && (
                      <button
                        type="button"
                        onClick={() => onFocusTask(task)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>Focar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`Excluir tarefa "${task.title}"`}
                      className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
