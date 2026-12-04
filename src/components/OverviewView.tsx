import { ArrowRight, CheckCircle2, Clock, FolderOpen, GraduationCap, Layers } from 'lucide-react';
import { NavSection, StudyState } from '../types/study';
import { isCardDue } from '../utils/sm2';

interface OverviewViewProps {
  state: StudyState;
  onNavigate: (section: NavSection) => void;
  onStartQuickReview: (deckId?: string) => void;
  onToggleTask: (taskId: string) => void;
}

function getLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function OverviewView({ state, onNavigate, onStartQuickReview, onToggleTask }: OverviewViewProps) {
  const now = new Date();
  const todayYmd = getLocalYmd(now);

  const dueCards = state.cards.filter((c) => isCardDue(c, now));
  const pendingTasks = state.tasks
    .filter((t) => !t.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const todayMinutes = state.sessions
    .filter((s) => getLocalYmd(new Date(s.completedAt)) === todayYmd)
    .reduce((acc, s) => acc + s.minutes, 0);

  const goalMinutes = Math.max(1, state.settings.dailyGoalMinutes);
  const goalProgress = Math.min(100, Math.round((todayMinutes / goalMinutes) * 100));

  // Build last 7 days chart data from real sessions
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    const ymd = getLocalYmd(d);
    const label = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    const minutes = state.sessions
      .filter((s) => getLocalYmd(new Date(s.completedAt)) === ymd)
      .reduce((sum, s) => sum + s.minutes, 0);
    return { ymd, label, minutes, isToday: ymd === todayYmd };
  });

  const maxWeekMinutes = Math.max(goalMinutes, ...weekDays.map((d) => d.minutes), 60);
  const weekTotalMinutes = weekDays.reduce((sum, d) => sum + d.minutes, 0);

  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));

  const formattedDate = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="space-y-8">
      {/* Focal Hero Banner: Today's Study Summary or Drive Onboarding */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8">
        {state.subjects.length === 0 ? (
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
                {formattedDate}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Carregue suas matérias reais da pasta estudos no Google Drive.
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Conecte sua conta Google para ler os arquivos da sua pasta{' '}
                <strong className="font-semibold text-slate-900 dark:text-slate-100">estudos</strong>.
                As matérias, anotações, flashcards e metas serão criados automaticamente com base no seu material.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('materials')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Conectar pasta estudos (Drive)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
                {formattedDate}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                {dueCards.length > 0
                  ? `Você tem ${dueCards.length} ${dueCards.length === 1 ? 'cartão para revisar' : 'cartões para revisar'} hoje.`
                  : 'Todas as revisões programadas foram concluídas.'}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                {pendingTasks.length > 0
                  ? `${pendingTasks.length} ${pendingTasks.length === 1 ? 'tarefa pendente' : 'tarefas pendentes'} no planejamento e ${todayMinutes} de ${goalMinutes} minutos focados hoje.`
                  : `Nenhuma tarefa pendente no momento. Você acumulou ${todayMinutes} de ${goalMinutes} minutos focados hoje.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {dueCards.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onStartQuickReview()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Layers className="h-4 w-4" />
                  <span>Iniciar revisão ({dueCards.length})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('flashcards')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Layers className="h-4 w-4" />
                  <span>Gerenciar baralhos</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('tutor')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <GraduationCap className="h-4 w-4" />
                <span>Estudar com Professor</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('materials')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Pasta estudos (Drive)</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pomodoro')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Clock className="h-4 w-4" />
                <span>Abrir timer</span>
              </button>
            </div>
          </div>
        )}

        {/* 4-column metric strip inside clean hairline divider */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Foco hoje</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {todayMinutes}m
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                / {goalMinutes}m ({goalProgress}%)
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-300"
                style={{ width: `${goalProgress}%` }}
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Revisões pendentes</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dueCards.length}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                de {state.cards.length} cartões
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Foco na semana</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {(weekTotalMinutes / 60).toFixed(1)}h
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {weekTotalMinutes} min totais
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Anotações salvas</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {state.notes.length}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                em {state.subjects.length} matérias
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Two-Column Split: Weekly Activity Chart + Priority Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Horas focadas nos últimos 7 dias
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Meta diária configurada: {goalMinutes} minutos
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pomodoro')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <span>Registrar sessão</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative h-48 flex items-end gap-3 pt-6">
            {/* Daily goal reference line */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-slate-300 dark:border-slate-700 pointer-events-none"
              style={{ bottom: `${Math.min(100, (goalMinutes / maxWeekMinutes) * 100)}%` }}
            />
            {weekDays.map((day) => {
              const heightPct = day.minutes > 0 ? Math.max(6, Math.round((day.minutes / maxWeekMinutes) * 100)) : 2;
              return (
                <div key={day.ymd} className="flex-1 flex flex-col items-center h-full justify-end gap-2">
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {day.minutes > 0 ? `${day.minutes}m` : '—'}
                  </span>
                  <div className="w-full max-w-[40px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        day.isToday
                          ? 'bg-blue-600 dark:bg-blue-500'
                          : day.minutes > 0
                          ? 'bg-slate-300 dark:bg-slate-700'
                          : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`${day.label}: ${day.minutes} minutos`}
                    />
                  </div>
                  <span
                    className={`text-xs capitalize ${
                      day.isToday
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Próximas tarefas
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <span>Ver todas</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {pendingTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-sm text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 mb-2" />
              <p>Nenhuma tarefa pendente.</p>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Adicionar nova tarefa
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingTasks.slice(0, 5).map((task) => {
                const subj = subjectMap.get(task.subjectId);
                const isOverdue = task.dueDate < todayYmd;
                const isToday = task.dueDate === todayYmd;
                return (
                  <li key={task.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={() => onToggleTask(task.id)}
                      aria-label={`Marcar "${task.title}" como concluída`}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {task.title}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{subj?.name ?? 'Geral'}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isOverdue
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : isToday
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : ''
                          }
                        >
                          {isOverdue ? 'Atrasada' : isToday ? 'Hoje' : new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Decks Quick Access */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Baralhos de revisão espaçada
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('flashcards')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
          >
            <span>Abrir flashcards</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {state.decks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            Nenhum baralho criado ainda. Acesse Flashcards para criar seu primeiro baralho.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.decks.map((deck) => {
              const deckCards = state.cards.filter((c) => c.deckId === deck.id);
              const deckDue = deckCards.filter((c) => isCardDue(c, now)).length;
              const subj = subjectMap.get(deck.subjectId);
              return (
                <div
                  key={deck.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{subj?.name ?? 'Geral'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{deckCards.length} cartões</span>
                      {deckDue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium tabular-nums">
                            {deckDue} para revisar
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {deck.title}
                    </h4>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartQuickReview(deck.id)}
                    disabled={deckCards.length === 0}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    {deckDue > 0 ? 'Revisar agora' : 'Praticar baralho'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
