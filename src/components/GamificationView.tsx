import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Flame,
  Lock,
  Mail,
  Moon,
  Play,
  Shield,
  Snowflake,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { useState } from 'react';
import { NavSection, StudyState } from '../types/study';
import {
  AchievementCategory,
  AchievementItem,
  build12x36CalendarDays,
  computeGamification,
  getLocalYmd,
  InactivityAlertConfig,
  InactivityStatus,
  toggleManualRestDateInConfig,
  toggleRestWeekdayInConfig,
  toggleStreakFreezeInConfig,
} from '../utils/gamification';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { AchievementIcon } from './AchievementIcon';

interface GamificationViewProps {
  state: StudyState;
  onNavigate: (section: NavSection) => void;
  inactivityConfig: InactivityAlertConfig;
  inactivityStatus: InactivityStatus;
  onUpdateInactivityConfig: (patch: Partial<InactivityAlertConfig>) => void;
  onRequestEnableAutoAlert: () => void;
  onDisableAutoAlert: () => void;
  onRequestDispatchAlertNow: () => void;
  onPreviewAchievementToast: (achievement: AchievementItem) => void;
  onStartQuickFocus: (minutes: number) => void;
  onStartQuickFlashcards: () => void;
  onShowToast?: (message: string) => void;
  googleConnected: boolean;
}

const WEEKDAYS_SHORT = [
  { day: 0, label: 'Dom' },
  { day: 1, label: 'Seg' },
  { day: 2, label: 'Ter' },
  { day: 3, label: 'Qua' },
  { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' },
  { day: 6, label: 'Sáb' },
];

const HOURS_OPTIONS = Array.from({ length: 24 }, (_, h) => h);

function formatDurationPt(hours: number | null): string {
  if (hours === null) return 'Sem registros ainda';
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins} min atrás`;
  }
  if (hours < 24) {
    return `${Math.round(hours)}h atrás`;
  }
  const days = Math.floor(hours / 24);
  const remHours = Math.round(hours % 24);
  return remHours > 0
    ? `${days}d ${remHours}h sem estudar`
    : `${days} ${days === 1 ? 'dia' : 'dias'} sem estudar`;
}

export function GamificationView({
  state,
  onNavigate,
  inactivityConfig,
  inactivityStatus,
  onUpdateInactivityConfig,
  onRequestEnableAutoAlert,
  onDisableAutoAlert,
  onRequestDispatchAlertNow,
  onPreviewAchievementToast,
  onStartQuickFocus,
  onStartQuickFlashcards,
  onShowToast,
  googleConnected,
}: GamificationViewProps) {
  const [achievementFilter, setAchievementFilter] = useState<'all' | AchievementCategory>('all');
  const now = new Date();
  const summary = computeGamification(state, now, inactivityConfig);
  const shiftCalendarDays = build12x36CalendarDays(now, 7, inactivityConfig);

  const completedDailyCount = summary.dailyMissions.filter((m) => m.completed).length;
  const completedWeeklyCount = summary.weeklyMissions.filter((m) => m.completed).length;
  const unlockedAchievementsCount = summary.achievements.filter((a) => a.unlocked).length;
  const remainingXpForNext = Math.max(0, summary.xpNeededForLevel - summary.xpIntoLevel);
  const maxSubjectXp = Math.max(100, ...summary.subjectProgress.map((s) => s.xp));

  const todayYmd = getLocalYmd(now);
  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(now.getDate() + 1);
  const tomorrowYmd = getLocalYmd(tomorrowDate);

  const previewTarget =
    summary.achievements.find((a) => a.unlocked) ?? summary.achievements[0];

  const filteredAchievements =
    achievementFilter === 'all'
      ? summary.achievements
      : summary.achievements.filter((a) => a.category === achievementFilter);

  const handleToggleFreezeTarget = (targetYmd: string) => {
    const res = toggleStreakFreezeInConfig(inactivityConfig, targetYmd);
    onUpdateInactivityConfig(res.config);
    if (res.reason && onShowToast) {
      onShowToast(res.reason);
    }
  };

  const handleToggleRestDate = (ymd: string) => {
    const updated = toggleManualRestDateInConfig(inactivityConfig, ymd);
    onUpdateInactivityConfig({ manualRestDates: updated.manualRestDates });
  };

  const handleToggleRestWeekday = (weekday: number) => {
    const updated = toggleRestWeekdayInConfig(inactivityConfig, weekday);
    onUpdateInactivityConfig({ restDaysOfWeek: updated.restDaysOfWeek });
  };

  const restStartH = inactivityConfig.restStartHour ?? inactivityConfig.shiftEndHour;
  const restEndH = inactivityConfig.restEndHour ?? 14;
  const energyStartH = inactivityConfig.energyStudyStartHour ?? 8;
  const energyEndH = inactivityConfig.energyStudyEndHour ?? 22;
  const inactivityAlertsEnabled = inactivityConfig.inactivityAlertsEnabled !== false;
  const emailOptIn = inactivityConfig.emailOptIn === true;

  return (
    <div className="space-y-8">
      {/* Hero Card: Level Progress & Tolerant Streak */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Level & XP Progress */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-semibold">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nível {summary.level}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{summary.rankTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {unlockedAchievementsCount}/{summary.achievements.length} conquistas
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {summary.masteredTopicsCount} tópicos dominados
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {summary.totalXp.toLocaleString('pt-BR')} XP
              </h2>
              <span className="text-sm text-slate-600 dark:text-slate-400">
                acumulados em estudos, simulados e revisões
              </span>
            </div>

            <div className="space-y-2 max-w-xl">
              <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span className="font-mono tabular-nums">
                  {summary.xpIntoLevel.toLocaleString('pt-BR')} /{' '}
                  {summary.xpNeededForLevel.toLocaleString('pt-BR')} XP neste nível
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                  {summary.levelProgressPct}% · faltam {remainingXpForNext.toLocaleString('pt-BR')} XP
                  para o Nível {summary.level + 1}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progresso de XP para o próximo nível"
                aria-valuenow={summary.levelProgressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${summary.levelProgressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Tolerant Streak & 14-Day Grid */}
          <div className="lg:col-span-5 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-8 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <Flame
                    className={`h-3.5 w-3.5 ${
                      summary.currentStreak > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Sequência tolerante</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.currentStreak} {summary.currentStreak === 1 ? 'dia' : 'dias'}
                </div>
                {summary.streakProtectionReason && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                    <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {summary.streakProtectionReason === 'freeze'
                        ? 'Congelada com escudo'
                        : summary.streakProtectionReason === 'rest'
                          ? 'Protegida por dia de descanso'
                          : 'Protegida pelo plantão 12x36'}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Melhor sequência
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.bestStreak} {summary.bestStreak === 1 ? 'dia' : 'dias'}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Escudos: {summary.streakFreezesAvailable} disponíveis
                </div>
              </div>
            </div>

            {summary.canFreezeTargetYmd && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Dia apertado? Congele a sequência sem zerar.
                </span>
                <button
                  type="button"
                  disabled={summary.streakFreezesAvailable <= 0}
                  onClick={() => handleToggleFreezeTarget(summary.canFreezeTargetYmd!)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Congelar {summary.canFreezeTargetYmd === todayYmd ? 'hoje' : 'ontem'}
                  </span>
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Últimos 14 dias</span>
                <span className="font-mono tabular-nums">
                  {summary.last14Days.filter((d) => d.active).length}/14 dias ativos
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {summary.last14Days.map((day) => (
                  <div
                    key={day.ymd}
                    title={`${day.label}: ${
                      day.active
                        ? 'Dia ativo com estudo registrado'
                        : day.streakFrozen
                          ? 'Sequência congelada com escudo'
                          : day.restDay
                            ? 'Dia de descanso configurado (sequência protegida)'
                            : day.shiftProtected
                              ? 'Folga/descanso de plantão 12x36 protegido'
                              : 'Sem atividade registrada'
                    }`}
                    className={`h-7 rounded-md flex items-center justify-center text-[11px] font-mono tabular-nums border transition-colors ${
                      day.active
                        ? 'bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500 text-white font-semibold'
                        : day.streakFrozen
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 font-medium'
                          : day.restDay
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium'
                            : day.shiftProtected
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-medium'
                              : day.isToday
                                ? 'bg-slate-50 dark:bg-slate-800/80 border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {day.label.slice(0, 2)}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Azul = estudo · Lilás = ponte de plantão · Verde = descanso · Ciano = congelado.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Configurable 12x36 Shift Calendar, Real Energy Windows & 24h Inactivity Alert */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Moon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <span>Calendário de Plantão 12x36, Janelas Reais e Alerta 24h</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Plantão {String(inactivityConfig.shiftStartHour).padStart(2, '0')}h–
              {String(inactivityConfig.shiftEndHour).padStart(2, '0')}h · descanso pós-plantão{' '}
              {String(restStartH).padStart(2, '0')}h–{String(restEndH).padStart(2, '0')}h · janela de estudo{' '}
              {String(energyStartH).padStart(2, '0')}h–{String(energyEndH).padStart(2, '0')}h
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {inactivityConfig.enabled ? (
              <button
                type="button"
                onClick={onDisableAutoAlert}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Agendamento Calendar ativo · Pausar
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestEnableAutoAlert}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ativar lembrete no Calendar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRequestDispatchAlertNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agendar próximo bloco</span>
            </button>
          </div>
        </div>

        {/* Status Summary Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Última atividade real
            </div>
            <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {inactivityStatus.lastActivityAt
                ? new Date(inactivityStatus.lastActivityAt).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Nenhuma registrada'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {inactivityStatus.lastActivityLabel} ·{' '}
              <span className="font-mono tabular-nums">
                {formatDurationPt(inactivityStatus.hoursInactive)}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Alerta de inatividade ({inactivityConfig.thresholdHours}h)
            </div>
            <div
              className={`flex items-center gap-1.5 text-sm font-semibold ${
                !inactivityAlertsEnabled
                  ? 'text-slate-700 dark:text-slate-300'
                  : inactivityStatus.isSuppressedByShiftOrRest
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : inactivityStatus.isAtRisk
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {!inactivityAlertsEnabled ? (
                <span>Alerta de 24h desativado</span>
              ) : inactivityStatus.isSuppressedByShiftOrRest ? (
                <>
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {inactivityStatus.suppressionReason === 'on_shift'
                      ? 'Silenciado durante o plantão'
                      : inactivityStatus.suppressionReason === 'post_shift_rest'
                        ? 'Silenciado na janela de descanso'
                        : 'Silenciado no dia de descanso'}
                  </span>
                </>
              ) : inactivityStatus.isAtRisk ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Janela livre · &gt; {inactivityConfig.thresholdHours}h sem estudo</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {inactivityStatus.hasAnyActivity
                      ? 'Ritmo em dia'
                      : 'Pronto para iniciar hoje'}
                  </span>
                </>
              )}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Próxima janela real ({inactivityStatus.recommendedSlot.energy}):{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                {inactivityStatus.recommendedSlot.label}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Estado atual da escala
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {inactivityStatus.shiftStatusLabel}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              Próximo plantão: {inactivityStatus.nextShiftLabel}
            </div>
          </div>
        </div>

        {/* Configurable Shift Hours, Rest Window, Rest Days & Alert Opt-In Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Shift & Energy Hours Config */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                Configurar horários do plantão 12x36 e descanso
              </h4>
              <button
                type="button"
                onClick={() =>
                  onUpdateInactivityConfig({
                    nightShift12x36Enabled: !inactivityConfig.nightShift12x36Enabled,
                  })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  inactivityConfig.nightShift12x36Enabled
                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                Escala 12x36: {inactivityConfig.nightShift12x36Enabled ? 'Ativa' : 'Desativada'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="shift-start-hour"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Início do plantão
                </label>
                <select
                  id="shift-start-hour"
                  value={inactivityConfig.shiftStartHour}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ shiftStartHour: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {HOURS_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="shift-end-hour"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Fim do plantão
                </label>
                <select
                  id="shift-end-hour"
                  value={inactivityConfig.shiftEndHour}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ shiftEndHour: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {HOURS_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="shift-anchor-date"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Dia-âncora de plantão
                </label>
                <input
                  id="shift-anchor-date"
                  type="date"
                  value={inactivityConfig.shiftAnchorDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      onUpdateInactivityConfig({
                        nightShift12x36Enabled: true,
                        shiftAnchorDate: e.target.value,
                      });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rest-start-hour"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Início descanso pós-plantão
                </label>
                <select
                  id="rest-start-hour"
                  value={restStartH}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ restStartHour: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {HOURS_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rest-end-hour"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Fim descanso pós-plantão
                </label>
                <select
                  id="rest-end-hour"
                  value={restEndH}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ restEndHour: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {HOURS_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="inactivity-threshold"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Prazo alerta inatividade
                </label>
                <select
                  id="inactivity-threshold"
                  value={inactivityConfig.thresholdHours}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ thresholdHours: Number(e.target.value) || 24 })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value={24}>24 horas</option>
                  <option value={36}>36 horas (ciclo 12x36)</option>
                  <option value={48}>48 horas</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 mr-1">
                  Dias fixos de descanso:
                </span>
                {WEEKDAYS_SHORT.map((wd) => {
                  const selected = (inactivityConfig.restDaysOfWeek ?? []).includes(wd.day);
                  return (
                    <button
                      key={wd.day}
                      type="button"
                      onClick={() => handleToggleRestWeekday(wd.day)}
                      aria-pressed={selected}
                      className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        selected
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {wd.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateInactivityConfig({
                      nightShift12x36Enabled: true,
                      shiftAnchorDate: todayYmd,
                    })
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    inactivityConfig.nightShift12x36Enabled &&
                    inactivityConfig.shiftAnchorDate === todayYmd
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Hoje é plantão
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateInactivityConfig({
                      nightShift12x36Enabled: true,
                      shiftAnchorDate: tomorrowYmd,
                    })
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    inactivityConfig.nightShift12x36Enabled &&
                    inactivityConfig.shiftAnchorDate === tomorrowYmd
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Amanhã é plantão
                </button>
              </div>
            </div>
          </div>

          {/* 24h Alert Controls + Strict Email Opt-in + Quick Recovery */}
          <div className="lg:col-span-5 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-6 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
              Privacidade do alerta e retomada rápida
            </h4>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <input
                type="checkbox"
                checked={inactivityAlertsEnabled}
                onChange={(e) =>
                  onUpdateInactivityConfig({ inactivityAlertsEnabled: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Ativar alerta de inatividade ({inactivityConfig.thresholdHours}h)
                </span>
                <br />
                Respeita automaticamente horários de plantão, descanso pós-plantão e folgas.
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <input
                type="checkbox"
                checked={emailOptIn}
                onChange={(e) => onUpdateInactivityConfig({ emailOptIn: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold inline-flex items-center gap-1 text-slate-900 dark:text-slate-100">
                  <Mail className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span>Permitir aviso por e-mail (opt-in explícito)</span>
                </span>
                <br />
                Quando desmarcado, nenhum e-mail é enviado ou anexado aos eventos do Calendar.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onStartQuickFocus(15)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Iniciar 15 min de foco</span>
              </button>
              <button
                type="button"
                onClick={onStartQuickFlashcards}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>Revisar 5 flashcards</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {!googleConnected && (
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Conecte sua conta Google se quiser gravar blocos preventivos no Google Calendar.
              </p>
            )}

            {inactivityConfig.lastCalendarEventLink && (() => {
              const safeLink = toSafeExternalUrl(inactivityConfig.lastCalendarEventLink);
              if (!safeLink) return null;
              return (
                <a
                  href={safeLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Abrir último bloco agendado no Calendar</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              );
            })()}
          </div>
        </div>

        {/* 7-Day Shift & Real Energy Windows Preview */}
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                Próximos 7 dias · Janelas reais de energia fora do plantão e descanso
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Clique em &quot;Descanso&quot; para folgar sem quebrar sua sequência nem reduzir sua constância.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            {shiftCalendarDays.map((day) => {
              const firstHigh = day.energyWindows.find((w) => w.energy === 'alta');
              const primaryWin = firstHigh ?? day.energyWindows[0];
              return (
                <div
                  key={day.ymd}
                  className={`rounded-lg border p-3 flex flex-col justify-between gap-2.5 ${
                    day.isRestDay
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : day.isDutyDay
                        ? 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="font-semibold capitalize text-slate-900 dark:text-slate-100">
                        {day.isToday ? 'Hoje' : day.weekdayLabel}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {day.dayNumber}
                      </span>
                    </div>

                    <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {day.isRestDay
                        ? 'Dia de descanso'
                        : day.isDutyDay
                          ? `Plantão ${String(inactivityConfig.shiftStartHour).padStart(2, '0')}h`
                          : day.isPostShiftRecovery
                            ? `Pós-plantão (${String(restStartH).padStart(2, '0')}h–${String(restEndH).padStart(2, '0')}h)`
                            : 'Folga livre'}
                    </div>

                    {day.energyWindows.length === 0 ? (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Sem carga obrigatória
                      </div>
                    ) : (
                      <div className="text-[11px] font-mono tabular-nums text-blue-700 dark:text-blue-300">
                        {primaryWin.startLabel}–{primaryWin.endLabel}{' '}
                        <span className="font-sans text-slate-600 dark:text-slate-400">
                          ({primaryWin.energy})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleToggleRestDate(day.ymd)}
                      className={`flex-1 py-1 px-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                        day.isRestDay
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      {day.isRestDay ? 'Descansando' : 'Descanso'}
                    </button>
                    <button
                      type="button"
                      title={
                        day.isStreakFrozen
                          ? 'Remover escudo de congelamento'
                          : 'Congelar sequência neste dia'
                      }
                      onClick={() => handleToggleFreezeTarget(day.ymd)}
                      aria-label={`Congelar sequência em ${day.dayNumber}`}
                      className={`p-1 rounded border transition-colors ${
                        day.isStreakFrozen
                          ? 'border-sky-500 bg-sky-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <Snowflake className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Two-Column Split: Missions (Weekly + Daily) + Subject Mastery | XP Breakdown + Achievements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Weekly Missions Adjusted to Shift Load */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Missões da semana ({summary.weeklyScheduleSummary.loadLabel})</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {summary.weeklyScheduleSummary.adjustmentNote}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 shrink-0">
                {completedWeeklyCount}/{summary.weeklyMissions.length} concluídas
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.weeklyMissions.map((mission) => {
                const pct = Math.min(
                  100,
                  Math.round((mission.current / Math.max(1, mission.target)) * 100)
                );
                return (
                  <div key={mission.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {mission.title}
                          </h4>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            · +{mission.xpReward} XP
                          </span>
                          {mission.target < mission.baseTarget && (
                            <span className="text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                              · ajustada de {mission.baseTarget} para {mission.target} {mission.unitLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {mission.description}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-3">
                        {mission.completed ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>Concluída</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate(mission.actionSection)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            <span>{mission.actionLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            mission.completed
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 w-16 text-right">
                        {mission.current}/{mission.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Daily Missions */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Target className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Missões de hoje</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Objetivos diários calculados automaticamente a partir da sua atividade real
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 shrink-0">
                {completedDailyCount}/{summary.dailyMissions.length} concluídas
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.dailyMissions.map((mission) => {
                const pct = Math.min(
                  100,
                  Math.round((mission.current / Math.max(1, mission.target)) * 100)
                );
                return (
                  <div key={mission.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {mission.title}
                          </h4>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            · +{mission.xpReward} XP
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {mission.description}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-3">
                        {mission.completed ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>Concluída</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate(mission.actionSection)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            <span>{mission.actionLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            mission.completed
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 w-14 text-right">
                        {mission.current}/{mission.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Subject Mastery */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Maestria por matéria
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Domínio de tópicos, notas em simulados, flashcards e tempo focado
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                {summary.subjectProgress.length}{' '}
                {summary.subjectProgress.length === 1 ? 'matéria' : 'matérias'}
              </span>
            </div>

            {summary.subjectProgress.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Nenhuma matéria cadastrada ainda para acompanhar o progresso.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('materials')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <span>Importar matérias do Google Drive</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.subjectProgress.map((subj) => {
                  const barPct =
                    subj.xp > 0 ? Math.max(6, Math.round((subj.xp / maxSubjectXp) * 100)) : 0;
                  return (
                    <div key={subj.subjectId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: subj.color }}
                            aria-hidden="true"
                          />
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {subj.name}
                          </h4>
                        </div>
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                          {subj.xp.toLocaleString('pt-BR')} XP
                        </span>
                      </div>

                      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${barPct}%`, backgroundColor: subj.color }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                        <span>{subj.masteredTopics} tópicos dominados</span>
                        {subj.bestMockScorePct !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>melhor simulado: {Math.round(subj.bestMockScorePct)}%</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {subj.masteredCards}/{subj.totalCards} cartões
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{subj.resolvedWeakPoints} gaps superados</span>
                        <span aria-hidden="true">·</span>
                        <span>{subj.focusMinutes} min</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: XP Breakdown & Outcome-Driven Achievements */}
        <div className="lg:col-span-5 space-y-6">
          {/* XP Breakdown */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Origem do XP
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Pontuação transparente com peso maior para domínio real e resolução de erros
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.breakdown.map((item) => (
                <div
                  key={item.id}
                  className="py-3 first:pt-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      {item.countLabel}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    +{item.xp.toLocaleString('pt-BR')} XP
                  </span>
                </div>
              ))}

              <div className="pt-3 flex items-center justify-between gap-4">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Total acumulado
                </span>
                <span className="font-mono text-base font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {summary.totalXp.toLocaleString('pt-BR')} XP
                </span>
              </div>
            </div>
          </section>

          {/* Achievements */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Conquistas por resultado e consistência
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Domínio de tópicos, evolução entre simulados e superação de gaps
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewAchievementToast(previewTarget)}
                  title="Visualizar animação de troféu na tela"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  <span>Ver alerta</span>
                </button>
                <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {unlockedAchievementsCount}/{summary.achievements.length}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-4">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'resultado', label: 'Resultado de aprendizado' },
                  { id: 'consistencia', label: 'Consistência' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAchievementFilter(tab.id)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    achievementFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAchievements.map((ach) => (
                <div
                  key={ach.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        ach.unlocked
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {ach.unlocked ? (
                        <AchievementIcon iconKey={ach.iconKey} className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4
                          className={`text-sm font-semibold ${
                            ach.unlocked
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {ach.title}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          · {ach.xpLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {ach.description}
                      </p>
                      <div className="mt-1.5 flex items-center gap-3 text-xs font-mono tabular-nums">
                        {ach.unlocked ? (
                          <>
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Desbloqueada
                            </span>
                            <button
                              type="button"
                              onClick={() => onPreviewAchievementToast(ach)}
                              className="text-slate-600 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 underline underline-offset-2"
                            >
                              Rever troféu
                            </button>
                          </>
                        ) : (
                          <span className="text-slate-600 dark:text-slate-400">
                            {ach.category === 'resultado' ? 'Resultado' : 'Progresso'}: {ach.current}/{ach.target}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
