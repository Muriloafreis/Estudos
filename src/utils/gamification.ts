import { InactivityAlertConfig, NavSection, StudyState } from '../types/study';
import type { CreateCalendarEventInput } from './googleCalendar';
import { isCardDue } from './sm2';
export type { InactivityAlertConfig };

export interface XpBreakdownItem {
  id: string;
  label: string;
  countLabel: string;
  xp: number;
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  xpReward: number;
  completed: boolean;
  actionSection: NavSection;
  actionLabel: string;
}

export type AchievementIconKey =
  | 'flame'
  | 'target'
  | 'clock'
  | 'brain'
  | 'book'
  | 'shield'
  | 'check'
  | 'trophy';

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  unlocked: boolean;
  xpBonus: number;
  xpLabel: string;
  iconKey: AchievementIconKey;
}

export interface SubjectXpProgress {
  subjectId: string;
  name: string;
  color: string;
  xp: number;
  focusMinutes: number;
  masteredCards: number;
  totalCards: number;
  resolvedWeakPoints: number;
}

export interface GamificationSummary {
  totalXp: number;
  level: number;
  rankTitle: string;
  xpCurrentLevelStart: number;
  xpNextLevelThreshold: number;
  xpIntoLevel: number;
  xpNeededForLevel: number;
  levelProgressPct: number;
  currentStreak: number;
  bestStreak: number;
  shiftStreakPreserved: boolean;
  last14Days: Array<{
    ymd: string;
    label: string;
    active: boolean;
    shiftProtected: boolean;
    isToday: boolean;
  }>;
  breakdown: XpBreakdownItem[];
  dailyMissions: DailyMission[];
  achievements: AchievementItem[];
  subjectProgress: SubjectXpProgress[];
}

// InactivityAlertConfig imported and re-exported from ../types/study

export interface QuickGoalSuggestion {
  type: 'focus' | 'flashcards';
  headline: string;
  detail: string;
  ctaLabel: string;
  focusMinutes: number;
  cardCount: number;
}

export interface InactivityStatus {
  lastActivityAt: string | null;
  lastActivityLabel: string;
  hoursInactive: number | null;
  daysInactive: number | null;
  isAtRisk: boolean;
  hasAnyActivity: boolean;
  onNightShiftNow: boolean;
  shiftStatusLabel: string;
  nextShiftLabel: string;
  recommendedSlot: {
    start: Date;
    end: Date;
    label: string;
  };
  quickGoal: QuickGoalSuggestion;
  cooldownActive: boolean;
  shouldTriggerAutoAlert: boolean;
}

export function getLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultInactivityConfig(defaultEmail = ''): InactivityAlertConfig {
  return {
    enabled: false,
    nightShift12x36Enabled: true,
    shiftAnchorDate: getLocalYmd(new Date()),
    shiftStartHour: 19,
    shiftEndHour: 7,
    thresholdHours: 24,
    ...(defaultEmail ? { recipientEmail: defaultEmail } : {}),
  };
}

function diffDaysYmd(aYmd: string, bYmd: string): number {
  const [ay, am, ad] = aYmd.split('-').map(Number);
  const [by, bm, bd] = bYmd.split('-').map(Number);
  if (!ay || !am || !ad || !by || !bm || !bd) return 0;
  const aUtc = Date.UTC(ay, am - 1, ad);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((aUtc - bUtc) / 86400000);
}

function isShiftNightDate(ymd: string, anchorYmd: string): boolean {
  const diff = diffDaysYmd(ymd, anchorYmd);
  return Math.abs(diff) % 2 === 0;
}

export function getShiftStateAt(
  date: Date,
  config: InactivityAlertConfig
): {
  onShift: boolean;
  justEndedShiftRecently: boolean;
  nextShiftStart: Date;
} {
  const todayYmd = getLocalYmd(date);
  const yestDate = new Date(date);
  yestDate.setDate(date.getDate() - 1);
  const yestYmd = getLocalYmd(yestDate);

  const hour = date.getHours();
  const startH = config.shiftStartHour;
  const endH = config.shiftEndHour;

  const todayIsShiftNight = isShiftNightDate(todayYmd, config.shiftAnchorDate);
  const yestIsShiftNight = isShiftNightDate(yestYmd, config.shiftAnchorDate);

  const onShift =
    config.nightShift12x36Enabled &&
    ((todayIsShiftNight && hour >= startH) || (yestIsShiftNight && hour < endH));

  // Typical post-shift sleep/recovery window (07:00 to 14:00 right after finishing a 12h night shift)
  const justEndedShiftRecently =
    config.nightShift12x36Enabled && yestIsShiftNight && hour >= endH && hour < 14;

  // Compute next 19:00 shift start
  const nextShift = new Date(date);
  nextShift.setSeconds(0, 0);
  nextShift.setMinutes(0);
  nextShift.setHours(startH);
  if (todayIsShiftNight && hour < startH) {
    // Tonight at 19:00
  } else {
    for (let offset = 1; offset <= 3; offset++) {
      const candidate = new Date(date);
      candidate.setDate(date.getDate() + offset);
      if (isShiftNightDate(getLocalYmd(candidate), config.shiftAnchorDate)) {
        nextShift.setFullYear(candidate.getFullYear(), candidate.getMonth(), candidate.getDate());
        break;
      }
    }
  }

  return {
    onShift,
    justEndedShiftRecently,
    nextShiftStart: nextShift,
  };
}

export function findNextStudySlot12x36(
  now: Date,
  config: InactivityAlertConfig
): { start: Date; end: Date; label: string } {
  const candidate = new Date(now.getTime() + 30 * 60000);
  candidate.setSeconds(0, 0);
  const mins = candidate.getMinutes();
  if (mins > 0 && mins <= 30) {
    candidate.setMinutes(30);
  } else if (mins > 30) {
    candidate.setMinutes(0);
    candidate.setHours(candidate.getHours() + 1);
  }

  for (let i = 0; i < 96; i++) {
    const slotStart = new Date(candidate.getTime() + i * 30 * 60000);
    const slotEnd = new Date(slotStart.getTime() + 20 * 60000);
    const hour = slotStart.getHours();

    if (config.nightShift12x36Enabled) {
      const shiftInfoStart = getShiftStateAt(slotStart, config);
      const shiftInfoEnd = getShiftStateAt(slotEnd, config);
      if (
        shiftInfoStart.onShift ||
        shiftInfoEnd.onShift ||
        shiftInfoStart.justEndedShiftRecently
      ) {
        continue;
      }
      // Prefer sensible awake hours (08:30–22:00) outside night shifts
      if (hour < 8 || hour >= 22) {
        continue;
      }
    } else {
      if (hour < 8 || hour >= 22) {
        continue;
      }
    }

    const dayLabel =
      getLocalYmd(slotStart) === getLocalYmd(now)
        ? 'Hoje'
        : slotStart.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
    const timeLabel = slotStart.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      start: slotStart,
      end: slotEnd,
      label: `${dayLabel}, ${timeLabel}`,
    };
  }

  const fallbackStart = new Date(now.getTime() + 60 * 60000);
  const fallbackEnd = new Date(fallbackStart.getTime() + 20 * 60000);
  return {
    start: fallbackStart,
    end: fallbackEnd,
    label: fallbackStart.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export function getLastRealStudyActivity(state: StudyState): {
  timestamp: string | null;
  ms: number | null;
  sourceLabel: string;
} {
  const candidates: Array<{ ms: number; iso: string; label: string }> = [];

  const pushCandidate = (iso: string | undefined, label: string) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > 0) {
      candidates.push({ ms, iso, label });
    }
  };

  for (const s of state.sessions) {
    pushCandidate(s.completedAt, `Timer de Foco (${s.minutes} min)`);
  }
  for (const c of state.cards) {
    if (c.lastReviewedAt) {
      pushCandidate(c.lastReviewedAt, 'Revisão de Flashcards');
    }
  }
  for (const m of state.tutorMessages ?? []) {
    if (m.role === 'user') {
      pushCandidate(m.timestamp, 'Aula com Professor Particular');
    }
  }
  for (const entry of state.chalkboardEntries ?? []) {
    pushCandidate(entry.createdAt, `Caderno · ${entry.topic}`);
  }
  for (const note of state.notes) {
    if (note.content.trim().length > 0 || note.cues.trim().length > 0 || note.summary.trim().length > 0) {
      pushCandidate(note.updatedAt, `Anotação (${note.title})`);
    }
  }

  if (candidates.length === 0) {
    return { timestamp: null, ms: null, sourceLabel: 'Nenhuma atividade registrada ainda' };
  }

  candidates.sort((a, b) => b.ms - a.ms);
  return {
    timestamp: candidates[0].iso,
    ms: candidates[0].ms,
    sourceLabel: candidates[0].label,
  };
}

export function buildQuickGoalSuggestion(state: StudyState): QuickGoalSuggestion {
  const dueCount = state.cards.filter((c) => isCardDue(c)).length;
  const topSubject = state.subjects[0]?.name;

  if (dueCount >= 3) {
    const count = Math.min(5, dueCount);
    return {
      type: 'flashcards',
      headline: `Revisar ${count} flashcards ou fazer 15 min de foco`,
      detail: `Você tem ${dueCount} ${dueCount === 1 ? 'cartão vencido' : 'cartões vencidos'}. Uma rodada rápida de ${count} cartões ou 15 minutos no timer já garante o dia.`,
      ctaLabel: `Revisar ${count} flashcards`,
      focusMinutes: 15,
      cardCount: count,
    };
  }

  return {
    type: 'focus',
    headline: topSubject
      ? `15 minutos de foco em ${topSubject} ou 5 flashcards`
      : '15 minutos de foco ou 5 flashcards rápidos',
    detail:
      'Meta enxuta pensada para sua rotina 12x36: 15 minutos de foco ou 5 flashcards já mantêm sua sequência viva.',
    ctaLabel: 'Iniciar 15 min de foco',
    focusMinutes: 15,
    cardCount: 5,
  };
}

export function computeInactivityStatus(
  state: StudyState,
  config: InactivityAlertConfig,
  now: Date = new Date()
): InactivityStatus {
  const last = getLastRealStudyActivity(state);
  const shiftInfo = getShiftStateAt(now, config);
  const recommendedSlot = findNextStudySlot12x36(now, config);
  const quickGoal = buildQuickGoalSuggestion(state);

  const hoursInactive =
    last.ms !== null ? Math.max(0, (now.getTime() - last.ms) / 3600000) : null;
  const daysInactive = hoursInactive !== null ? Math.floor(hoursInactive / 24) : null;
  const isAtRisk = hoursInactive !== null && hoursInactive >= config.thresholdHours;

  const lastAlertMs = config.lastAlertSentAt ? Date.parse(config.lastAlertSentAt) : 0;
  const hoursSinceLastAlert = lastAlertMs > 0 ? (now.getTime() - lastAlertMs) / 3600000 : Infinity;
  const sameActivityAlreadyAlerted =
    Boolean(last.timestamp) &&
    config.lastAlertForActivityAt === last.timestamp &&
    hoursSinceLastAlert < 24;

  const cooldownActive = sameActivityAlreadyAlerted || hoursSinceLastAlert < 18;

  const shiftStatusLabel = !config.nightShift12x36Enabled
    ? 'Rotina padrão ativa'
    : shiftInfo.onShift
      ? 'Em plantão noturno agora (19h–7h)'
      : shiftInfo.justEndedShiftRecently
        ? 'Janela pós-plantão (descanso após 7h)'
        : 'Fora do plantão · janela livre para estudo';

  const nextShiftLabel = shiftInfo.nextShiftStart.toLocaleString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Trigger preventive Calendar reminder once inactivity exceeds threshold
  // (works natively via Google Calendar notifications even when the app is closed)
  const shouldTriggerAutoAlert =
    config.enabled &&
    isAtRisk &&
    !cooldownActive;

  return {
    lastActivityAt: last.timestamp,
    lastActivityLabel: last.sourceLabel,
    hoursInactive,
    daysInactive,
    isAtRisk,
    hasAnyActivity: last.ms !== null,
    onNightShiftNow: shiftInfo.onShift,
    shiftStatusLabel,
    nextShiftLabel,
    recommendedSlot,
    quickGoal,
    cooldownActive,
    shouldTriggerAutoAlert,
  };
}

export function buildPreventiveCalendarReminderInput(
  status: InactivityStatus,
  config: InactivityAlertConfig
): CreateCalendarEventInput {
  const lastLabel = status.lastActivityAt
    ? new Date(status.lastActivityAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'sem registro anterior';

  const shiftDesc = config.nightShift12x36Enabled
    ? `Janela calculada fora do plantão 12x36 (${String(config.shiftStartHour).padStart(2, '0')}h às ${String(config.shiftEndHour).padStart(2, '0')}h) e após o descanso pós-plantão.`
    : 'Janela sugerida para manter a consistência diária.';

  return {
    summary: 'Caderno · Bloco preventivo fora do plantão (15 min ou 5 flashcards)',
    description: [
      `Lembrete preventivo do Caderno (${status.quickGoal.headline}).`,
      `Última atividade registrada: ${lastLabel} (${status.lastActivityLabel}).`,
      shiftDesc,
      'Meta enxuta para proteger sua sequência: 15 minutos no Timer de Foco ou 5 flashcards.',
    ].join('\n\n'),
    startDateTime: status.recommendedSlot.start.toISOString(),
    endDateTime: status.recommendedSlot.end.toISOString(),
    timeZone: 'America/Sao_Paulo',
    reminderOverrides: [
      { method: 'popup', minutes: 30 },
      { method: 'email', minutes: 60 },
    ],
  };
}

function getRankTitle(level: number): string {
  if (level <= 1) return 'Iniciante';
  if (level === 2) return 'Aprendiz';
  if (level === 3) return 'Praticante';
  if (level === 4) return 'Dedicado';
  if (level === 5) return 'Analista';
  if (level === 6) return 'Estrategista';
  if (level === 7) return 'Especialista';
  if (level <= 9) return 'Mestre em Formação';
  return 'Referência';
}

function levelThreshold(level: number): number {
  if (level <= 1) return 0;
  return (level - 1) * (level - 1) * 120;
}

export function computeGamification(
  state: StudyState,
  now: Date = new Date(),
  inactivityConfig?: InactivityAlertConfig
): GamificationSummary {
  const todayYmd = getLocalYmd(now);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterdayYmd = getLocalYmd(yesterdayDate);
  const twoDaysAgoDate = new Date(now);
  twoDaysAgoDate.setDate(now.getDate() - 2);
  const twoDaysAgoYmd = getLocalYmd(twoDaysAgoDate);

  const shiftBridgeEnabled = Boolean(inactivityConfig?.nightShift12x36Enabled);
  const maxAllowedGapDays = shiftBridgeEnabled ? 2 : 1;

  // Real activity counts
  const totalFocusMinutes = state.sessions.reduce((sum, s) => sum + s.minutes, 0);
  const totalCardReviews = state.cards.reduce((sum, c) => sum + (c.reviewCount ?? 0), 0);
  const masteredCards = state.cards.filter((c) => c.repetitions >= 2).length;
  const completedTasks = state.tasks.filter((t) => t.completed).length;
  const totalNotes = state.notes.length;
  const resolvedWeakPoints = (state.weakPoints ?? []).filter((w) => w.severity === 'resolved').length;
  const tutorInteractions = (state.tutorMessages ?? []).filter((m) => m.role === 'user').length;

  const focusXp = totalFocusMinutes * 2;
  const reviewXp = totalCardReviews * 10 + masteredCards * 15;
  const taskXp = completedTasks * 35;
  const noteXp = totalNotes * 40;
  const tutorXp = resolvedWeakPoints * 60 + tutorInteractions * 15;

  // Compute real active study days set
  const activeDates = new Set<string>();
  for (const s of state.sessions) {
    activeDates.add(getLocalYmd(new Date(s.completedAt)));
  }
  for (const c of state.cards) {
    if (c.lastReviewedAt) {
      activeDates.add(getLocalYmd(new Date(c.lastReviewedAt)));
    }
  }
  for (const m of state.tutorMessages ?? []) {
    if (m.role === 'user') {
      activeDates.add(getLocalYmd(new Date(m.timestamp)));
    }
  }

  const sortedDates = Array.from(activeDates).sort();

  // Current streak:
  // - Standard: active today or yesterday, consecutive 1-day steps
  // - 12x36 night shift (19h–07h): allows bridging a single missed plantão/recovery day (gap <= 2 days)
  //   without ever bridging 2 consecutive missed days.
  let anchorYmd: string | null = null;
  let shiftStreakPreserved = false;
  if (activeDates.has(todayYmd)) {
    anchorYmd = todayYmd;
  } else if (activeDates.has(yesterdayYmd)) {
    anchorYmd = yesterdayYmd;
  } else if (shiftBridgeEnabled && activeDates.has(twoDaysAgoYmd)) {
    anchorYmd = twoDaysAgoYmd;
    shiftStreakPreserved = true;
  }

  let currentStreak = 0;
  if (anchorYmd) {
    const anchorIdx = sortedDates.lastIndexOf(anchorYmd);
    if (anchorIdx >= 0) {
      currentStreak = 1;
      let cursorYmd = sortedDates[anchorIdx];
      for (let i = anchorIdx - 1; i >= 0; i--) {
        const prevYmd = sortedDates[i];
        const gapDays = diffDaysYmd(cursorYmd, prevYmd);
        if (gapDays >= 1 && gapDays <= maxAllowedGapDays) {
          currentStreak++;
          if (gapDays === 2) {
            shiftStreakPreserved = true;
          }
          cursorYmd = prevYmd;
        } else {
          break;
        }
      }
    }
  }

  // Best streak from sorted dates (counting real active study days across unbroken runs)
  let bestStreak = currentStreak;
  let running = 0;
  let prevYmdInRun: string | null = null;
  for (const ymd of sortedDates) {
    if (prevYmdInRun !== null) {
      const gapDays = diffDaysYmd(ymd, prevYmdInRun);
      if (gapDays >= 1 && gapDays <= maxAllowedGapDays) {
        running++;
      } else {
        running = 1;
      }
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevYmdInRun = ymd;
  }

  // Last 14 days grid
  const last14Days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (13 - i));
    const ymd = getLocalYmd(d);
    const active = activeDates.has(ymd);

    let shiftProtected = false;
    if (!active && shiftBridgeEnabled) {
      const prevD = new Date(d);
      prevD.setDate(d.getDate() - 1);
      const nextD = new Date(d);
      nextD.setDate(d.getDate() + 1);
      const prevActive = activeDates.has(getLocalYmd(prevD));
      const nextActive = activeDates.has(getLocalYmd(nextD));
      // A single missed plantão day between two active days, OR yesterday if today is still open
      shiftProtected = prevActive && (nextActive || ymd === yesterdayYmd);
    }

    return {
      ymd,
      label: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      active,
      shiftProtected,
      isToday: ymd === todayYmd,
    };
  });

  // Today's missions
  const todayMinutes = state.sessions
    .filter((s) => getLocalYmd(new Date(s.completedAt)) === todayYmd)
    .reduce((sum, s) => sum + s.minutes, 0);

  const todayReviewedCards = state.cards.filter(
    (c) => c.lastReviewedAt && getLocalYmd(new Date(c.lastReviewedAt)) === todayYmd
  ).length;

  const todayTutorReplies = (state.tutorMessages ?? []).filter(
    (m) => m.role === 'user' && getLocalYmd(new Date(m.timestamp)) === todayYmd
  ).length;

  const dailyMissions: DailyMission[] = [
    {
      id: 'mission-focus',
      title: 'Bloco de concentração',
      description: 'Acumule pelo menos 25 minutos no Timer de Foco hoje.',
      current: Math.min(25, todayMinutes),
      target: 25,
      xpReward: 50,
      completed: todayMinutes >= 25,
      actionSection: 'pomodoro',
      actionLabel: 'Abrir timer',
    },
    {
      id: 'mission-cards',
      title: 'Revisão ativa',
      description: 'Revise pelo menos 5 flashcards hoje para fortalecer a memória.',
      current: Math.min(5, todayReviewedCards),
      target: 5,
      xpReward: 50,
      completed: todayReviewedCards >= 5,
      actionSection: 'flashcards',
      actionLabel: 'Revisar cartões',
    },
    {
      id: 'mission-tutor',
      title: 'Prática com o Professor',
      description: 'Responda a pelo menos 1 exercício ou pergunta na tutoria hoje.',
      current: Math.min(1, todayTutorReplies),
      target: 1,
      xpReward: 15,
      completed: todayTutorReplies >= 1,
      actionSection: 'tutor',
      actionLabel: 'Ir para aula',
    },
    {
      id: 'mission-task',
      title: 'Avanço no cronograma',
      description: 'Tenha pelo menos 1 tarefa concluída no planejamento.',
      current: Math.min(1, completedTasks),
      target: 1,
      xpReward: 35,
      completed: completedTasks >= 1,
      actionSection: 'planner',
      actionLabel: 'Ver tarefas',
    },
  ];

  // Achievements with explicit numeric XP bonus and domain icons
  const goalMinutes = Math.max(1, state.settings.dailyGoalMinutes);
  const achievements: AchievementItem[] = [
    {
      id: 'ach-first-focus',
      title: 'Primeiro Bloco',
      description: 'Concluiu sua primeira sessão de foco registrada.',
      current: Math.min(1, state.sessions.length),
      target: 1,
      unlocked: state.sessions.length >= 1,
      xpBonus: 25,
      xpLabel: '+25 XP bônus',
      iconKey: 'clock',
    },
    {
      id: 'ach-daily-goal',
      title: 'Meta Diária Cumprida',
      description: `Atingiu a meta de ${goalMinutes} minutos focados em um dia.`,
      current: Math.min(goalMinutes, todayMinutes),
      target: goalMinutes,
      unlocked: todayMinutes >= goalMinutes,
      xpBonus: 50,
      xpLabel: '+50 XP bônus',
      iconKey: 'target',
    },
    {
      id: 'ach-streak-3',
      title: 'Constância de 3 Dias',
      description: 'Estudou por 3 dias consecutivos.',
      current: Math.min(3, bestStreak),
      target: 3,
      unlocked: bestStreak >= 3,
      xpBonus: 75,
      xpLabel: '+75 XP bônus',
      iconKey: 'flame',
    },
    {
      id: 'ach-cards-5',
      title: 'Memória Firme',
      description: 'Dominou 5 flashcards com 2 ou mais revisões seguidas.',
      current: Math.min(5, masteredCards),
      target: 5,
      unlocked: masteredCards >= 5,
      xpBonus: 60,
      xpLabel: '+60 XP bônus',
      iconKey: 'brain',
    },
    {
      id: 'ach-notes-3',
      title: 'Síntese Cornell',
      description: 'Criou ou importou 3 folhas de anotação estruturadas.',
      current: Math.min(3, totalNotes),
      target: 3,
      unlocked: totalNotes >= 3,
      xpBonus: 50,
      xpLabel: '+50 XP bônus',
      iconKey: 'book',
    },
    {
      id: 'ach-weakpoint-1',
      title: 'Ponto Fraco Superado',
      description: 'Marcou pelo menos 1 ponto fraco como dominado com o Professor.',
      current: Math.min(1, resolvedWeakPoints),
      target: 1,
      unlocked: resolvedWeakPoints >= 1,
      xpBonus: 60,
      xpLabel: '+60 XP bônus',
      iconKey: 'shield',
    },
    {
      id: 'ach-tasks-5',
      title: 'Disciplina no Plano',
      description: 'Concluiu 5 tarefas de estudo no planejamento.',
      current: Math.min(5, completedTasks),
      target: 5,
      unlocked: completedTasks >= 5,
      xpBonus: 80,
      xpLabel: '+80 XP bônus',
      iconKey: 'check',
    },
    {
      id: 'ach-focus-300',
      title: 'Cinco Horas de Imersão',
      description: 'Acumulou 300 minutos totais de estudo focado.',
      current: Math.min(300, totalFocusMinutes),
      target: 300,
      unlocked: totalFocusMinutes >= 300,
      xpBonus: 150,
      xpLabel: '+150 XP bônus',
      iconKey: 'trophy',
    },
  ];

  const unlockedAchievements = achievements.filter((a) => a.unlocked);
  const achievementBonusXp = unlockedAchievements.reduce((sum, a) => sum + a.xpBonus, 0);

  const totalXp = focusXp + reviewXp + taskXp + noteXp + tutorXp + achievementBonusXp;

  // Compute level from totalXp
  let level = 1;
  while (totalXp >= levelThreshold(level + 1)) {
    level++;
  }

  const xpCurrentLevelStart = levelThreshold(level);
  const xpNextLevelThreshold = levelThreshold(level + 1);
  const xpIntoLevel = totalXp - xpCurrentLevelStart;
  const xpNeededForLevel = Math.max(1, xpNextLevelThreshold - xpCurrentLevelStart);
  const levelProgressPct = Math.min(100, Math.round((xpIntoLevel / xpNeededForLevel) * 100));

  // Per-subject mastery & XP
  const deckToSubj = new Map(state.decks.map((d) => [d.id, d.subjectId]));
  const subjectProgress: SubjectXpProgress[] = state.subjects.map((subj) => {
    const focusMinutes = state.sessions
      .filter((s) => s.subjectId === subj.id)
      .reduce((sum, s) => sum + s.minutes, 0);
    const subjCards = state.cards.filter((c) => deckToSubj.get(c.deckId) === subj.id);
    const subjMastered = subjCards.filter((c) => c.repetitions >= 2).length;
    const subjReviews = subjCards.reduce((sum, c) => sum + (c.reviewCount ?? 0), 0);
    const subjTasksDone = state.tasks.filter((t) => t.subjectId === subj.id && t.completed).length;
    const subjNotes = state.notes.filter((n) => n.subjectId === subj.id).length;
    const subjResolved = (state.weakPoints ?? []).filter(
      (w) => w.subjectId === subj.id && w.severity === 'resolved'
    ).length;

    const xp =
      focusMinutes * 2 +
      subjReviews * 10 +
      subjMastered * 15 +
      subjTasksDone * 35 +
      subjNotes * 40 +
      subjResolved * 60;

    return {
      subjectId: subj.id,
      name: subj.name,
      color: subj.color,
      xp,
      focusMinutes,
      masteredCards: subjMastered,
      totalCards: subjCards.length,
      resolvedWeakPoints: subjResolved,
    };
  });

  const breakdown: XpBreakdownItem[] = [
    {
      id: 'xp-focus',
      label: 'Tempo focado',
      countLabel: `${totalFocusMinutes} min`,
      xp: focusXp,
    },
    {
      id: 'xp-cards',
      label: 'Flashcards e domínio',
      countLabel: `${totalCardReviews} revisões · ${masteredCards} dominados`,
      xp: reviewXp,
    },
    {
      id: 'xp-notes',
      label: 'Anotações Cornell',
      countLabel: `${totalNotes} folhas`,
      xp: noteXp,
    },
    {
      id: 'xp-tasks',
      label: 'Tarefas concluídas',
      countLabel: `${completedTasks} tarefas`,
      xp: taskXp,
    },
    {
      id: 'xp-tutor',
      label: 'Professor Particular',
      countLabel: `${tutorInteractions} respostas · ${resolvedWeakPoints} superados`,
      xp: tutorXp,
    },
    {
      id: 'xp-achievements',
      label: 'Bônus de conquistas',
      countLabel: `${unlockedAchievements.length}/${achievements.length} troféus`,
      xp: achievementBonusXp,
    },
  ];

  return {
    totalXp,
    level,
    rankTitle: getRankTitle(level),
    xpCurrentLevelStart,
    xpNextLevelThreshold,
    xpIntoLevel,
    xpNeededForLevel,
    levelProgressPct,
    currentStreak,
    bestStreak,
    shiftStreakPreserved,
    last14Days,
    breakdown,
    dailyMissions,
    achievements,
    subjectProgress,
  };
}
