import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  GraduationCap,
  Layers,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InactivityAlertConfig, NavSection, StudyState, StudyTask } from '../types/study';
import type { InactivityStatus } from '../utils/gamification';
import { getAccessToken } from '../utils/googleAuth';
import {
  CalendarAuthError,
  CalendarEvent,
  formatEventTimeRange,
  getEventYmd,
  listCalendarEvents,
} from '../utils/googleCalendar';
import { isCardDue } from '../utils/sm2';
import { computeTodayPrimaryAction, getLocalYmd } from '../utils/todaySuggestion';
import { toSafeExternalUrl } from '../utils/urlSafety';

interface OverviewViewProps {
  state: StudyState;
  hasLiveGoogleToken: boolean;
  inactivityConfig?: InactivityAlertConfig;
  inactivityStatus?: InactivityStatus;
  currentStreak?: number;
  streakProtectionReason?: 'shift' | 'rest' | 'freeze' | null;
  onConnectGoogle: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onStartQuickReview: (deckId?: string) => void;
  onToggleTask: (taskId: string) => void;
  onFocusTask: (task: StudyTask) => void;
  onPracticeWeakPoint: (topic: string, subjectId?: string) => void;
  onDisableInactivityAlert?: () => void;
}

export function OverviewView({
  state,
  hasLiveGoogleToken,
  inactivityConfig,
  inactivityStatus,
  currentStreak = 0,
  streakProtectionReason = null,
  onConnectGoogle,
  onNavigate,
  onStartQuickReview,
  onToggleTask,
  onFocusTask,
  onPracticeWeakPoint,
  onDisableInactivityAlert,
}: OverviewViewProps) {
  const now = new Date();
  const todayYmd = getLocalYmd(now);

  const primaryAction = useMemo(() => computeTodayPrimaryAction(state, now), [state, todayYmd]);

  const dueCards = state.cards.filter((c) => isCardDue(c, now));
  const pendingTasks = state.tasks
    .filter((t) => !t.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarNeedsConsent, setCalendarNeedsConsent] = useState(false);
  const [connectingCalendar, setConnectingCalendar] = useState(false);

  const loadUpcomingCalendar = useCallback(async () => {
    if (!hasLiveGoogleToken) {
      setUpcomingEvents([]);
      setCalendarError(null);
      setCalendarNeedsConsent(false);
      return;
    }

    setCalendarLoading(true);
    setCalendarError(null);
    setCalendarNeedsConsent(false);
    try {
      const token = await getAccessToken();
      if (!token) {
        setUpcomingEvents([]);
        return;
      }
      const start = new Date();
      const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
      const events = await listCalendarEvents(token, 'primary', {
        timeMin: start.toISOString(),
        timeMax: end.toISOString(),
        maxResults: 5,
      });
      setUpcomingEvents(events);
    } catch (err) {
      if (err instanceof CalendarAuthError) {
        setCalendarNeedsConsent(err.needsConsent);
        setCalendarError(err.message);
      } else {
        setCalendarError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar os próximos eventos do Google Calendar.'
        );
      }
    } finally {
      setCalendarLoading(false);
    }
  }, [hasLiveGoogleToken]);

  useEffect(() => {
    void loadUpcomingCalendar();
  }, [loadUpcomingCalendar]);

  const handleConnectCalendarClick = async () => {
    setConnectingCalendar(true);
    setCalendarError(null);
    try {
      await onConnectGoogle();
      await loadUpcomingCalendar();
    } catch (err) {
      setCalendarError(
        err instanceof Error ? err.message : 'Autenticação do Google Calendar cancelada.'
      );
    } finally {
      setConnectingCalendar(false);
    }
  };

  const handlePrimaryCta = () => {
    switch (primaryAction.kind) {
      case 'onboarding_drive':
        onNavigate('materials');
        return;
      case 'due_reviews':
        onStartQuickReview();
        return;
      case 'weak_point':
        onPracticeWeakPoint(primaryAction.weakPointTopic || '', primaryAction.subjectId);
        return;
      case 'pending_task': {
        const target = state.tasks.find((t) => t.id === primaryAction.taskId);
        if (target) {
          onFocusTask(target);
        } else {
          onNavigate('planner');
        }
        return;
      }
      case 'daily_goal':
        onNavigate('pomodoro');
        return;
      case 'mock_exam':
        onNavigate('simulado');
        return;
    }
  };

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

  const goalMinutes = primaryAction.goalMinutes;
  const maxWeekMinutes = Math.max(goalMinutes, ...weekDays.map((d) => d.minutes), 60);
  const weekTotalMinutes = weekDays.reduce((sum, d) => sum + d.minutes, 0);

  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));

  const formattedDate = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(now.getDate() + 1);
  const tomorrowYmd = getLocalYmd(tomorrowDate);

  const formatEventDateBadge = (ev: CalendarEvent) => {
    const ymd = getEventYmd(ev);
    if (!ymd) return '';
    if (ymd === todayYmd) return 'Hoje';
    if (ymd === tomorrowYmd) return 'Amanhã';
    return new Date(`${ymd}T12:00:00`).toLocaleDateString('pt-BR', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Contextual 24h Inactivity Alert (only outside shift, rest window, and rest days, and when enabled) */}
      {inactivityStatus?.shouldShowInAppAlert && (
        <section
          role="region"
          aria-label="Alerta preventivo de inatividade"
          className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Mais de {inactivityConfig?.thresholdHours ?? 24}h sem estudo registrado (janela livre agora)
              </span>
            </div>
            <p className="text-xs text-amber-900/90 dark:text-amber-100/90">
              {inactivityStatus.quickGoal.headline}. Sugestão fora do plantão:{' '}
              <span className="font-mono tabular-nums font-medium">
                {inactivityStatus.recommendedSlot.label}
              </span>
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('pomodoro')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              15 min agora
            </button>
            {onDisableInactivityAlert && (
              <button
                type="button"
                onClick={onDisableInactivityAlert}
                className="px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                Desativar alerta 24h
              </button>
            )}
          </div>
        </section>
      )}

      {/* Focal Hero: 1 Principal Suggested Action + 90-min Daily Goal */}
      <section
        aria-labelledby="today-primary-heading"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8"
      >
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 capitalize">
              {formattedDate} · {primaryAction.kicker}
            </p>
            <h2
              id="today-primary-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance"
            >
              {primaryAction.headline}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {primaryAction.description}
            </p>
            {inactivityStatus && (
              <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{inactivityStatus.shiftStatusLabel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Próxima janela ({inactivityStatus.recommendedSlot.energy}):{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                    {inactivityStatus.recommendedSlot.label}
                  </span>
                </span>
                {currentStreak > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Sequência: {currentStreak}d
                      {streakProtectionReason === 'shift' && ' (protegida 12x36)'}
                      {streakProtectionReason === 'rest' && ' (dia de descanso)'}
                      {streakProtectionReason === 'freeze' && ' (congelada)'}
                    </span>
                  </>
                )}
              </p>
            )}

            {/* Explicit 90-minute Daily Goal Progress Bar */}
            <div className="pt-3 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span className="font-medium">Meta diária de estudo</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {primaryAction.todayMinutes} / {goalMinutes} min ({primaryAction.goalProgressPct}%)
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progresso da meta diária de estudo"
                aria-valuenow={primaryAction.goalProgressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    primaryAction.remainingGoalMinutes === 0
                      ? 'bg-emerald-600 dark:bg-emerald-500'
                      : 'bg-blue-600 dark:bg-blue-500'
                  }`}
                  style={{ width: `${primaryAction.goalProgressPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {primaryAction.remainingGoalMinutes === 0
                  ? `Meta de ${goalMinutes} min concluída hoje.`
                  : `Faltam ${primaryAction.remainingGoalMinutes} min para atingir sua meta de ${goalMinutes} min.`}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              {primaryAction.kind === 'onboarding_drive' && <FolderOpen className="h-4 w-4" aria-hidden="true" />}
              {primaryAction.kind === 'due_reviews' && <Layers className="h-4 w-4" aria-hidden="true" />}
              {primaryAction.kind === 'weak_point' && <GraduationCap className="h-4 w-4" aria-hidden="true" />}
              {(primaryAction.kind === 'pending_task' || primaryAction.kind === 'daily_goal') && (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {primaryAction.kind === 'mock_exam' && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              <span>{primaryAction.ctaLabel}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('tutor')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Professor
              </button>
              <button
                type="button"
                onClick={() => onNavigate('simulado')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Simulados
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Anotações
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pomodoro')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Timer
              </button>
            </div>
          </div>
        </div>

        {/* 4-column metric strip */}
        <div className="mt-7 pt-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Foco hoje</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {primaryAction.todayMinutes}m
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                / {goalMinutes}m
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Revisões vencidas</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dueCards.length}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                de {state.cards.length} cartões
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Foco na semana</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {(weekTotalMinutes / 60).toFixed(1)}h
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {weekTotalMinutes} min totais
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Anotações salvas</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {state.notes.length}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                em {state.subjects.length} matérias
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Next Google Calendar Event Widget */}
      <section
        aria-labelledby="today-calendar-heading"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <h3
              id="today-calendar-heading"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Próximo evento do Google Calendar
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {hasLiveGoogleToken && (
              <button
                type="button"
                onClick={() => void loadUpcomingCalendar()}
                disabled={calendarLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${calendarLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Atualizar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span>Abrir Calendar</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!hasLiveGoogleToken ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Conecte sua conta Google para visualizar seus próximos blocos de estudo e eventos de prova aqui na tela Hoje.
            </p>
            <button
              type="button"
              onClick={() => void handleConnectCalendarClick()}
              disabled={connectingCalendar}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {connectingCalendar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{connectingCalendar ? 'Conectando...' : 'Conectar Google Calendar'}</span>
            </button>
          </div>
        ) : calendarLoading ? (
          <div className="flex items-center gap-2.5 py-4 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Buscando próximos eventos na sua agenda principal...</span>
          </div>
        ) : calendarError ? (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-4 text-xs sm:text-sm text-amber-950 dark:text-amber-100"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{calendarError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {calendarNeedsConsent ? (
                <button
                  type="button"
                  onClick={() => void handleConnectCalendarClick()}
                  className="px-3 py-1.5 text-xs font-medium bg-amber-700 hover:bg-amber-800 text-white rounded-lg whitespace-nowrap"
                >
                  Autorizar Calendar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadUpcomingCalendar()}
                  className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg whitespace-nowrap"
                >
                  Tentar novamente
                </button>
              )}
            </div>
          </div>
        ) : upcomingEvents.length === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Nenhum evento agendado nos próximos 7 dias no calendário principal.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-lg whitespace-nowrap shrink-0"
            >
              Agendar bloco de estudo
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingEvents.slice(0, 2).map((ev) => {
              const safeLink = toSafeExternalUrl(ev.htmlLink);
              const dateBadge = formatEventDateBadge(ev);
              const timeRange = formatEventTimeRange(ev);
              return (
                <li
                  key={ev.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-blue-700 dark:text-blue-300">{dateBadge}</span>
                      {timeRange && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{timeRange}</span>
                        </>
                      )}
                      {ev.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{ev.location}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {ev.summary || 'Evento sem título'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Abrir no Google</span>
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Two-Column Split: Weekly Activity Chart + Priority Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Horas focadas nos últimos 7 dias
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Meta diária configurada: {goalMinutes} minutos
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pomodoro')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span>Registrar sessão</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
                  <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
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
                        : 'text-slate-600 dark:text-slate-400'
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
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span>Ver todas</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {pendingTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-sm text-slate-600 dark:text-slate-400">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 mb-2" aria-hidden="true" />
              <p>Nenhuma tarefa pendente.</p>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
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
                          {isOverdue
                            ? 'Atrasada'
                            : isToday
                              ? 'Hoje'
                              : new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                })}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onFocusTask(task)}
                      aria-label={`Focar na tarefa "${task.title}" no Pomodoro`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>Focar</span>
                    </button>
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
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            <span>Abrir flashcards</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {state.decks.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400 py-4">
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
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>{subj?.name ?? 'Geral'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{deckCards.length} cartões</span>
                      {deckDue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-700 dark:text-blue-400 font-medium tabular-nums">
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
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 self-start sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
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
