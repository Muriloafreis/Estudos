import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Flame,
  Lock,
  Moon,
  Play,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { NavSection, StudyState } from '../types/study';
import {
  AchievementItem,
  computeGamification,
  getLocalYmd,
  InactivityAlertConfig,
  InactivityStatus,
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
  googleConnected: boolean;
}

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
  googleConnected,
}: GamificationViewProps) {
  const summary = computeGamification(state, new Date(), inactivityConfig);
  const completedMissionsCount = summary.dailyMissions.filter((m) => m.completed).length;
  const unlockedAchievementsCount = summary.achievements.filter((a) => a.unlocked).length;
  const remainingXpForNext = Math.max(0, summary.xpNeededForLevel - summary.xpIntoLevel);
  const maxSubjectXp = Math.max(100, ...summary.subjectProgress.map((s) => s.xp));

  const todayYmd = getLocalYmd(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowYmd = getLocalYmd(tomorrowDate);

  const previewTarget =
    summary.achievements.find((a) => a.unlocked) ?? summary.achievements[0];

  return (
    <div className="space-y-8">
      {/* Hero Card: Level Progress & 14-Day Streak Consistency */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Level & XP Progress */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold">
                <Trophy className="h-3.5 w-3.5" />
                <span>Nível {summary.level}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{summary.rankTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {unlockedAchievementsCount}/{summary.achievements.length} conquistas
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {summary.totalXp.toLocaleString('pt-BR')} XP
              </h2>
              <span className="text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                acumulados em estudos reais
              </span>
            </div>

            <div className="space-y-2 max-w-xl">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  {summary.xpIntoLevel.toLocaleString('pt-BR')} /{' '}
                  {summary.xpNeededForLevel.toLocaleString('pt-BR')} XP neste nível
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                  {summary.levelProgressPct}% · faltam {remainingXpForNext.toLocaleString('pt-BR')} XP
                  para o Nível {summary.level + 1}
                </span>
              </div>
              <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${summary.levelProgressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Streak & 14-day Consistency Grid */}
          <div className="lg:col-span-5 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-8 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Flame
                    className={`h-3.5 w-3.5 ${
                      summary.currentStreak > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>Sequência atual</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.currentStreak} {summary.currentStreak === 1 ? 'dia' : 'dias'}
                </div>
                {summary.shiftStreakPreserved && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                    <Shield className="h-3 w-3 shrink-0" />
                    <span>Protegida pelo plantão 12x36</span>
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Melhor sequência
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.bestStreak} {summary.bestStreak === 1 ? 'dia' : 'dias'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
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
                        : day.shiftProtected
                          ? 'Folga/descanso de plantão 12x36 protegido (sequência preservada)'
                          : 'Sem atividade registrada'
                    }`}
                    className={`h-7 rounded-md flex items-center justify-center text-[11px] font-mono tabular-nums border transition-colors ${
                      day.active
                        ? 'bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500 text-white font-semibold'
                        : day.shiftProtected
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-medium'
                          : day.isToday
                            ? 'bg-slate-50 dark:bg-slate-800/80 border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {day.label.slice(0, 2)}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Azul indica estudo registrado; lilás indica dia único de plantão/descanso 12x36
                protegido sem quebrar a sequência.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Preventive Google Calendar Reminders & 12x36 Night-Shift Protection */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Lembretes Preventivos no Calendar · Rotina Noturna 12x36</span>
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                · Plantão {String(inactivityConfig.shiftStartHour).padStart(2, '0')}h às{' '}
                {String(inactivityConfig.shiftEndHour).padStart(2, '0')}h
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Agenda blocos preventivos no Google Calendar fora do plantão 12x36, com avisos
              nativos (popup e e-mail do próprio Calendar) mesmo quando o app estiver fechado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {inactivityConfig.enabled ? (
              <button
                type="button"
                onClick={onDisableAutoAlert}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors whitespace-nowrap"
              >
                Lembretes preventivos ativos · Pausar
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestEnableAutoAlert}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Ativar lembrete preventivo (Calendar)</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRequestDispatchAlertNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Agendar bloco agora</span>
            </button>
          </div>
        </div>

        {/* Status Summary Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 py-5 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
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
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {inactivityStatus.lastActivityLabel} ·{' '}
              <span className="font-mono tabular-nums">
                {formatDurationPt(inactivityStatus.hoursInactive)}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Estado da sequência
            </div>
            <div
              className={`flex items-center gap-1.5 text-sm font-semibold ${
                inactivityStatus.isAtRisk
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {inactivityStatus.isAtRisk ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Sequência em risco (&gt; {inactivityConfig.thresholdHours}h)</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {inactivityStatus.hasAnyActivity
                      ? 'Ritmo protegido'
                      : 'Pronto para iniciar hoje'}
                  </span>
                </>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Próxima janela livre no Calendar:{' '}
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {inactivityStatus.recommendedSlot.label}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Moon className="h-3.5 w-3.5" />
              <span>Escala 12x36 (19h às 7h)</span>
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {inactivityStatus.shiftStatusLabel}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Próximo plantão: {inactivityStatus.nextShiftLabel}
            </div>
          </div>
        </div>

        {/* Quick-Goal Recovery Action + Shift/Notification Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 items-start">
          {/* Quick Goal */}
          <div className="lg:col-span-6 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Meta rápida para não perder o ritmo
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {inactivityStatus.quickGoal.detail}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onStartQuickFocus(15)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Iniciar 15 min de foco</span>
              </button>
              <button
                type="button"
                onClick={onStartQuickFlashcards}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>Revisar 5 flashcards</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {(inactivityConfig.lastAlertSentAt || inactivityConfig.lastCalendarEventLink) && (
              <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                {inactivityConfig.lastAlertSentAt && (
                  <span className="font-mono tabular-nums inline-flex items-center gap-1">
                    <Bell className="h-3.5 w-3.5" />
                    Último lembrete agendado:{' '}
                    {new Date(inactivityConfig.lastAlertSentAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                {(() => {
                  const safeLink = toSafeExternalUrl(inactivityConfig.lastCalendarEventLink);
                  if (!safeLink) return null;
                  return (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Abrir evento no Calendar</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  );
                })()}
              </div>
            )}
          </div>

          {/* 12x36 & Preventive Calendar Reminder Settings */}
          <div className="lg:col-span-6 lg:border-l lg:border-slate-100 dark:lg:border-slate-800 lg:pl-6 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="inactivity-shift-protection"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Regra da escala 12x36
                </label>
                <button
                  id="inactivity-shift-protection"
                  type="button"
                  onClick={() =>
                    onUpdateInactivityConfig({
                      nightShift12x36Enabled: !inactivityConfig.nightShift12x36Enabled,
                    })
                  }
                  className={`w-full px-3 py-2 text-xs font-medium rounded-lg border text-left flex items-center justify-between transition-colors ${
                    inactivityConfig.nightShift12x36Enabled
                      ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span>Proteção de plantão 19h–7h</span>
                  <span className="font-mono text-[11px]">
                    {inactivityConfig.nightShift12x36Enabled ? 'Ativa' : 'Desativada'}
                  </span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="inactivity-threshold"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Prazo sem estudar
                </label>
                <select
                  id="inactivity-threshold"
                  value={inactivityConfig.thresholdHours}
                  onChange={(e) =>
                    onUpdateInactivityConfig({ thresholdHours: Number(e.target.value) || 24 })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value={24}>Mais de 1 dia (24h)</option>
                  <option value={36}>Ciclo completo 12x36 (36h)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Dia de plantão (19h–7h):{' '}
                <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {inactivityConfig.shiftAnchorDate}
                </span>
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
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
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
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Amanhã é plantão
                </button>
              </div>
            </div>

            {!googleConnected && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Conecte sua conta Google no cabeçalho ou ao agendar um bloco para gravar os
                lembretes preventivos no Google Calendar.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Two-Column Split: Missions + Subject Mastery | XP Breakdown + Achievements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Daily Missions */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Target className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Missões de hoje</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Objetivos diários calculados automaticamente a partir da sua atividade real
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 shrink-0">
                {completedMissionsCount}/{summary.dailyMissions.length} concluídas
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
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            · +{mission.xpReward} XP
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {mission.description}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-3">
                        {mission.completed ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Concluída</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate(mission.actionSection)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            <span>{mission.actionLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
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
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 w-14 text-right">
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
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Evolução de XP, foco e domínio em cada matéria cadastrada
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {summary.subjectProgress.length}{' '}
                {summary.subjectProgress.length === 1 ? 'matéria' : 'matérias'}
              </span>
            </div>

            {summary.subjectProgress.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Nenhuma matéria cadastrada ainda para acompanhar o progresso.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('materials')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <span>Importar matérias do Google Drive</span>
                  <ArrowRight className="h-3.5 w-3.5" />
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

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>{subj.focusMinutes} min foco</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {subj.masteredCards}/{subj.totalCards} cartões dominados
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {subj.resolvedWeakPoints}{' '}
                          {subj.resolvedWeakPoints === 1
                            ? 'ponto fraco superado'
                            : 'pontos fracos superados'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: XP Breakdown & Achievements */}
        <div className="lg:col-span-5 space-y-6">
          {/* XP Breakdown */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Origem do XP
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pontuação transparente baseada nas suas ações no workspace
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
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {item.countLabel}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    +{item.xp.toLocaleString('pt-BR')} XP
                  </span>
                </div>
              ))}

              <div className="pt-3 flex items-center justify-between gap-4">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Total acumulado
                </span>
                <span className="font-mono text-base font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                  {summary.totalXp.toLocaleString('pt-BR')} XP
                </span>
              </div>
            </div>
          </section>

          {/* Achievements */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Conquistas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Marcos de consistência, memorização e superação
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewAchievementToast(previewTarget)}
                  title="Visualizar animação de troféu na tela"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="h-3 w-3 text-amber-500" />
                  <span>Ver alerta</span>
                </button>
                <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {unlockedAchievementsCount}/{summary.achievements.length}
                </span>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.achievements.map((ach) => (
                <div
                  key={ach.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        ach.unlocked
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {ach.unlocked ? (
                        <AchievementIcon iconKey={ach.iconKey} className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" />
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
                        <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          · {ach.xpLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {ach.description}
                      </p>
                      <div className="mt-1.5 flex items-center gap-3 text-xs font-mono tabular-nums">
                        {ach.unlocked ? (
                          <>
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              Desbloqueada
                            </span>
                            <button
                              type="button"
                              onClick={() => onPreviewAchievementToast(ach)}
                              className="text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 underline underline-offset-2"
                            >
                              Rever troféu
                            </button>
                          </>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            Em andamento: {ach.current}/{ach.target}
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
