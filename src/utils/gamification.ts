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

export interface WeeklyMission {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  baseTarget: number;
  unitLabel: string;
  xpReward: number;
  completed: boolean;
  actionSection: NavSection;
  actionLabel: string;
}

export interface WeeklyScheduleSummary {
  weekStartYmd: string;
  weekEndYmd: string;
  dutyDaysInWeek: number;
  restDaysInWeek: number;
  scaleFactor: number;
  loadLabel: string;
  adjustmentNote: string;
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

export type AchievementCategory = 'resultado' | 'consistencia';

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
  category: AchievementCategory;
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
  masteredTopics: number;
  bestMockScorePct: number | null;
}

export interface EnergyStudyWindow {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  startLabel: string;
  endLabel: string;
  durationMinutes: number;
  energy: 'alta' | 'moderada';
  label: string;
}

export interface ShiftCalendarDay {
  ymd: string;
  weekdayLabel: string;
  dayNumber: string;
  isToday: boolean;
  isDutyDay: boolean;
  isPostShiftRecovery: boolean;
  isRestDay: boolean;
  isStreakFrozen: boolean;
  energyWindows: EnergyStudyWindow[];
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
  restStreakPreserved: boolean;
  freezeStreakPreserved: boolean;
  streakProtectionReason: 'shift' | 'rest' | 'freeze' | null;
  streakFreezesAvailable: number;
  canFreezeTargetYmd: string | null;
  last14Days: Array<{
    ymd: string;
    label: string;
    active: boolean;
    shiftProtected: boolean;
    restDay: boolean;
    streakFrozen: boolean;
    dutyDay: boolean;
    isToday: boolean;
  }>;
  breakdown: XpBreakdownItem[];
  dailyMissions: DailyMission[];
  weeklyScheduleSummary: WeeklyScheduleSummary;
  weeklyMissions: WeeklyMission[];
  achievements: AchievementItem[];
  subjectProgress: SubjectXpProgress[];
  mockImprovementBestPp: number;
  masteredTopicsCount: number;
  bestMockScorePct: number;
}

export interface QuickGoalSuggestion {
  type: 'focus' | 'flashcards';
  headline: string;
  detail: string;
  ctaLabel: string;
  focusMinutes: number;
  cardCount: number;
}

export type InactivitySuppressionReason =
  | 'disabled'
  | 'on_shift'
  | 'post_shift_rest'
  | 'rest_day'
  | null;

export interface InactivityStatus {
  lastActivityAt: string | null;
  lastActivityLabel: string;
  hoursInactive: number | null;
  daysInactive: number | null;
  isAtRisk: boolean;
  hasAnyActivity: boolean;
  onNightShiftNow: boolean;
  inRestWindowNow: boolean;
  isRestDayToday: boolean;
  isSuppressedByShiftOrRest: boolean;
  suppressionReason: InactivitySuppressionReason;
  shouldShowInAppAlert: boolean;
  emailOptInActive: boolean;
  shiftStatusLabel: string;
  nextShiftLabel: string;
  recommendedSlot: {
    start: Date;
    end: Date;
    label: string;
    energy: 'alta' | 'moderada';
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

function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalYmd(dt);
}

function getWeekdayFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d, 12, 0, 0).getDay();
}

function clampHour(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(23, Math.trunc(value)));
}

function sanitizeYmdList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.trim())) {
      seen.add(item.trim());
    }
  }
  return Array.from(seen).sort();
}

function sanitizeWeekdayList(list: unknown): number[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<number>();
  for (const item of list) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) {
      seen.add(item);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function getDefaultInactivityConfig(defaultEmail = ''): InactivityAlertConfig {
  return {
    enabled: false,
    inactivityAlertsEnabled: true,
    emailOptIn: false,
    nightShift12x36Enabled: true,
    shiftAnchorDate: getLocalYmd(new Date()),
    shiftStartHour: 19,
    shiftEndHour: 7,
    restStartHour: 7,
    restEndHour: 14,
    energyStudyStartHour: 8,
    energyStudyEndHour: 22,
    restDaysOfWeek: [],
    manualRestDates: [],
    streakFreezeDates: [],
    streakFreezesAvailable: 2,
    thresholdHours: 24,
    ...(defaultEmail ? { recipientEmail: defaultEmail } : {}),
  };
}

export function normalizeInactivityConfig(
  raw?: Partial<InactivityAlertConfig> | null,
  defaultEmail = ''
): InactivityAlertConfig {
  const defaults = getDefaultInactivityConfig(defaultEmail);
  if (!raw || typeof raw !== 'object') return defaults;

  const shiftStartHour = clampHour(raw.shiftStartHour, defaults.shiftStartHour);
  const shiftEndHour = clampHour(raw.shiftEndHour, defaults.shiftEndHour);
  const restStartHour = clampHour(raw.restStartHour, shiftEndHour);
  const restEndHour = clampHour(raw.restEndHour, 14);
  const energyStudyStartHour = clampHour(raw.energyStudyStartHour, 8);
  const energyStudyEndHour = clampHour(raw.energyStudyEndHour, 22);

  return {
    enabled: Boolean(raw.enabled),
    inactivityAlertsEnabled: raw.inactivityAlertsEnabled !== false,
    emailOptIn: raw.emailOptIn === true,
    nightShift12x36Enabled: raw.nightShift12x36Enabled !== false,
    shiftAnchorDate:
      typeof raw.shiftAnchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.shiftAnchorDate)
        ? raw.shiftAnchorDate
        : defaults.shiftAnchorDate,
    shiftStartHour,
    shiftEndHour,
    restStartHour,
    restEndHour,
    energyStudyStartHour,
    energyStudyEndHour,
    restDaysOfWeek: sanitizeWeekdayList(raw.restDaysOfWeek),
    manualRestDates: sanitizeYmdList(raw.manualRestDates),
    streakFreezeDates: sanitizeYmdList(raw.streakFreezeDates),
    streakFreezesAvailable:
      typeof raw.streakFreezesAvailable === 'number' && Number.isFinite(raw.streakFreezesAvailable)
        ? Math.max(0, Math.min(5, Math.trunc(raw.streakFreezesAvailable)))
        : 2,
    thresholdHours:
      typeof raw.thresholdHours === 'number' && Number.isFinite(raw.thresholdHours) && raw.thresholdHours >= 6
        ? raw.thresholdHours
        : 24,
    recipientEmail:
      typeof raw.recipientEmail === 'string' ? raw.recipientEmail : defaults.recipientEmail,
    lastAlertSentAt: typeof raw.lastAlertSentAt === 'string' ? raw.lastAlertSentAt : undefined,
    lastAlertForActivityAt:
      typeof raw.lastAlertForActivityAt === 'string' ? raw.lastAlertForActivityAt : undefined,
    lastCalendarEventLink:
      typeof raw.lastCalendarEventLink === 'string' ? raw.lastCalendarEventLink : undefined,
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

export function isShiftNightDate(ymd: string, anchorYmd: string): boolean {
  const diff = diffDaysYmd(ymd, anchorYmd);
  return Math.abs(diff) % 2 === 0;
}

export function isConfiguredRestDate(ymd: string, config: InactivityAlertConfig): boolean {
  if ((config.manualRestDates ?? []).includes(ymd)) return true;
  const weekday = getWeekdayFromYmd(ymd);
  return (config.restDaysOfWeek ?? []).includes(weekday);
}

export function isHourInWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  // Overnight window (e.g. 19 -> 7)
  return hour >= startHour || hour < endHour;
}

export function getShiftStateAt(
  date: Date,
  rawConfig: InactivityAlertConfig
): {
  onShift: boolean;
  justEndedShiftRecently: boolean;
  inRestWindow: boolean;
  isRestDay: boolean;
  isStreakFrozen: boolean;
  nextShiftStart: Date;
} {
  const config = normalizeInactivityConfig(rawConfig);
  const todayYmd = getLocalYmd(date);
  const yestDate = new Date(date);
  yestDate.setDate(date.getDate() - 1);
  const yestYmd = getLocalYmd(yestDate);

  const hour = date.getHours();
  const startH = config.shiftStartHour;
  const endH = config.shiftEndHour;
  const restStartH = config.restStartHour ?? endH;
  const restEndH = config.restEndHour ?? 14;
  const isOvernightShift = startH > endH;

  const todayIsShift = isShiftNightDate(todayYmd, config.shiftAnchorDate);
  const yestIsShift = isShiftNightDate(yestYmd, config.shiftAnchorDate);

  let onShift = false;
  if (config.nightShift12x36Enabled) {
    if (isOvernightShift) {
      onShift = (todayIsShift && hour >= startH) || (yestIsShift && hour < endH);
    } else if (startH < endH) {
      onShift = todayIsShift && hour >= startH && hour < endH;
    }
  }

  let inRestWindow = false;
  if (config.nightShift12x36Enabled && !onShift) {
    if (isOvernightShift) {
      inRestWindow = yestIsShift && isHourInWindow(hour, restStartH, restEndH);
    } else {
      inRestWindow = todayIsShift && isHourInWindow(hour, restStartH, restEndH);
    }
  }

  const isRestDay = isConfiguredRestDate(todayYmd, config);
  const isStreakFrozen = (config.streakFreezeDates ?? []).includes(todayYmd);

  // Compute next shift start
  const nextShift = new Date(date);
  nextShift.setSeconds(0, 0);
  nextShift.setMinutes(0);
  nextShift.setHours(startH);
  if (todayIsShift && hour < startH) {
    // Today at shiftStartHour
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
    justEndedShiftRecently: inRestWindow,
    inRestWindow,
    isRestDay,
    isStreakFrozen,
    nextShiftStart: nextShift,
  };
}

function formatHourMinute(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function getRealEnergyWindowsForDay(
  date: Date,
  rawConfig: InactivityAlertConfig
): EnergyStudyWindow[] {
  const config = normalizeInactivityConfig(rawConfig);
  const ymd = getLocalYmd(date);
  if (isConfiguredRestDate(ymd, config)) {
    return [];
  }

  const awakeStart = config.energyStudyStartHour ?? 8;
  const awakeEnd = config.energyStudyEndHour ?? 22;
  const [y, m, d] = ymd.split('-').map(Number);

  // Build 30-min grid from 00:00 to 23:30
  const availableSlots: Array<{ startMin: number; endMin: number; energy: 'alta' | 'moderada' }> = [];
  for (let min = 0; min < 24 * 60; min += 30) {
    const hh = Math.floor(min / 60);
    const mm = min % 60;

    if (!isHourInWindow(hh, awakeStart, awakeEnd)) {
      continue;
    }

    const probeStart = new Date(y, m - 1, d, hh, mm, 0);
    const probeEnd = new Date(probeStart.getTime() + 29 * 60000);
    const stateStart = getShiftStateAt(probeStart, config);
    const stateEnd = getShiftStateAt(probeEnd, config);

    if (
      stateStart.onShift ||
      stateEnd.onShift ||
      stateStart.inRestWindow ||
      stateEnd.inRestWindow
    ) {
      continue;
    }

    const yestShift = config.nightShift12x36Enabled && isShiftNightDate(addDaysToYmd(ymd, -1), config.shiftAnchorDate);
    const isHighEnergy = yestShift ? hh >= 16 && hh < 21 : (hh >= 8 && hh < 12) || (hh >= 16 && hh < 21);

    availableSlots.push({
      startMin: min,
      endMin: min + 30,
      energy: isHighEnergy ? 'alta' : 'moderada',
    });
  }

  if (availableSlots.length === 0) return [];

  // Coalesce adjacent slots with identical energy level (min 30 min)
  const merged: EnergyStudyWindow[] = [];
  let cur = availableSlots[0];

  const pushWindow = (block: { startMin: number; endMin: number; energy: 'alta' | 'moderada' }) => {
    const durationMinutes = block.endMin - block.startMin;
    if (durationMinutes < 30) return;
    const sh = Math.floor(block.startMin / 60);
    const sm = block.startMin % 60;
    const eh = Math.floor(block.endMin / 60);
    const em = block.endMin % 60;
    const startLabel = formatHourMinute(sh, sm);
    const endLabel = formatHourMinute(eh, em);
    merged.push({
      startHour: sh,
      startMinute: sm,
      endHour: eh,
      endMinute: em,
      startLabel,
      endLabel,
      durationMinutes,
      energy: block.energy,
      label: `${startLabel}–${endLabel} (${block.energy === 'alta' ? 'energia alta' : 'energia moderada'})`,
    });
  };

  for (let i = 1; i < availableSlots.length; i++) {
    const next = availableSlots[i];
    if (next.startMin === cur.endMin && next.energy === cur.energy) {
      cur = { ...cur, endMin: next.endMin };
    } else {
      pushWindow(cur);
      cur = next;
    }
  }
  pushWindow(cur);

  return merged;
}

export function build12x36CalendarDays(
  startDate: Date,
  daysCount: number,
  rawConfig: InactivityAlertConfig
): ShiftCalendarDay[] {
  const config = normalizeInactivityConfig(rawConfig);
  const todayYmd = getLocalYmd(new Date());
  const days: ShiftCalendarDay[] = [];

  for (let i = 0; i < daysCount; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const ymd = getLocalYmd(d);
    const prevYmd = addDaysToYmd(ymd, -1);

    const isDutyDay =
      config.nightShift12x36Enabled && isShiftNightDate(ymd, config.shiftAnchorDate);
    const isPostShiftRecovery =
      config.nightShift12x36Enabled &&
      !isDutyDay &&
      isShiftNightDate(prevYmd, config.shiftAnchorDate);
    const isRestDay = isConfiguredRestDate(ymd, config);
    const isStreakFrozen = (config.streakFreezeDates ?? []).includes(ymd);
    const energyWindows = getRealEnergyWindowsForDay(d, config);

    days.push({
      ymd,
      weekdayLabel: d
        .toLocaleDateString('pt-BR', { weekday: 'short' })
        .replace('.', ''),
      dayNumber: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      isToday: ymd === todayYmd,
      isDutyDay,
      isPostShiftRecovery,
      isRestDay,
      isStreakFrozen,
      energyWindows,
    });
  }

  return days;
}

export function findNextStudySlot12x36(
  now: Date,
  rawConfig: InactivityAlertConfig
): { start: Date; end: Date; label: string; energy: 'alta' | 'moderada' } {
  const config = normalizeInactivityConfig(rawConfig);
  const candidate = new Date(now.getTime() + 30 * 60000);
  candidate.setSeconds(0, 0);
  const mins = candidate.getMinutes();
  if (mins > 0 && mins <= 30) {
    candidate.setMinutes(30);
  } else if (mins > 30) {
    candidate.setMinutes(0);
    candidate.setHours(candidate.getHours() + 1);
  }

  const awakeStart = config.energyStudyStartHour ?? 8;
  const awakeEnd = config.energyStudyEndHour ?? 22;

  // Search up to 7 days ahead (336 * 30-min steps)
  for (let i = 0; i < 336; i++) {
    const slotStart = new Date(candidate.getTime() + i * 30 * 60000);
    const slotEnd = new Date(slotStart.getTime() + 20 * 60000);
    const hour = slotStart.getHours();

    if (!isHourInWindow(hour, awakeStart, awakeEnd)) {
      continue;
    }

    const shiftInfoStart = getShiftStateAt(slotStart, config);
    const shiftInfoEnd = getShiftStateAt(slotEnd, config);

    if (shiftInfoStart.isRestDay || shiftInfoEnd.isRestDay) {
      continue;
    }

    if (
      config.nightShift12x36Enabled &&
      (shiftInfoStart.onShift ||
        shiftInfoEnd.onShift ||
        shiftInfoStart.inRestWindow ||
        shiftInfoEnd.inRestWindow)
    ) {
      continue;
    }

    const slotYmd = getLocalYmd(slotStart);
    const yestShift =
      config.nightShift12x36Enabled &&
      isShiftNightDate(addDaysToYmd(slotYmd, -1), config.shiftAnchorDate);
    const energy: 'alta' | 'moderada' = yestShift
      ? hour >= 16 && hour < 21
        ? 'alta'
        : 'moderada'
      : (hour >= 8 && hour < 12) || (hour >= 16 && hour < 21)
        ? 'alta'
        : 'moderada';

    const dayLabel =
      slotYmd === getLocalYmd(now)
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
      energy,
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
    energy: 'moderada',
  };
}

export function toggleManualRestDateInConfig(
  config: InactivityAlertConfig,
  ymd: string
): InactivityAlertConfig {
  const normalized = normalizeInactivityConfig(config);
  const existing = normalized.manualRestDates ?? [];
  const next = existing.includes(ymd)
    ? existing.filter((d) => d !== ymd)
    : [...existing, ymd].sort();
  return { ...normalized, manualRestDates: next };
}

export function toggleRestWeekdayInConfig(
  config: InactivityAlertConfig,
  weekday: number
): InactivityAlertConfig {
  const normalized = normalizeInactivityConfig(config);
  const existing = normalized.restDaysOfWeek ?? [];
  const next = existing.includes(weekday)
    ? existing.filter((d) => d !== weekday)
    : [...existing, weekday].sort((a, b) => a - b);
  return { ...normalized, restDaysOfWeek: next };
}

export function toggleStreakFreezeInConfig(
  config: InactivityAlertConfig,
  ymd: string
): { config: InactivityAlertConfig; applied: boolean; reason?: string } {
  const normalized = normalizeInactivityConfig(config);
  const frozen = normalized.streakFreezeDates ?? [];
  const shields = normalized.streakFreezesAvailable ?? 2;

  if (frozen.includes(ymd)) {
    return {
      config: {
        ...normalized,
        streakFreezeDates: frozen.filter((d) => d !== ymd),
        streakFreezesAvailable: Math.min(5, shields + 1),
      },
      applied: false,
      reason: 'Congelamento removido e escudo devolvido.',
    };
  }

  if (shields <= 0) {
    return {
      config: normalized,
      applied: false,
      reason: 'Sem escudos de congelamento disponíveis no momento.',
    };
  }

  return {
    config: {
      ...normalized,
      streakFreezeDates: [...frozen, ymd].sort(),
      streakFreezesAvailable: shields - 1,
    },
    applied: true,
    reason: `Sequência congelada para ${ymd}.`,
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
  for (const attempt of state.mockExamAttempts ?? []) {
    pushCandidate(attempt.completedAt, `Simulado ${attempt.examCode} (${attempt.scorePct}%)`);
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
  rawConfig: InactivityAlertConfig,
  now: Date = new Date()
): InactivityStatus {
  const config = normalizeInactivityConfig(rawConfig);
  const last = getLastRealStudyActivity(state);
  const shiftInfo = getShiftStateAt(now, config);
  const recommendedSlot = findNextStudySlot12x36(now, config);
  const quickGoal = buildQuickGoalSuggestion(state);

  const hoursInactive =
    last.ms !== null ? Math.max(0, (now.getTime() - last.ms) / 3600000) : null;
  const daysInactive = hoursInactive !== null ? Math.floor(hoursInactive / 24) : null;
  const rawAtRisk = hoursInactive !== null && hoursInactive >= config.thresholdHours;

  const alertsDisabled = config.inactivityAlertsEnabled === false;
  const isSuppressedByShiftOrRest = Boolean(
    (config.nightShift12x36Enabled && (shiftInfo.onShift || shiftInfo.inRestWindow)) ||
      shiftInfo.isRestDay
  );

  let suppressionReason: InactivitySuppressionReason = null;
  if (alertsDisabled) {
    suppressionReason = 'disabled';
  } else if (config.nightShift12x36Enabled && shiftInfo.onShift) {
    suppressionReason = 'on_shift';
  } else if (config.nightShift12x36Enabled && shiftInfo.inRestWindow) {
    suppressionReason = 'post_shift_rest';
  } else if (shiftInfo.isRestDay) {
    suppressionReason = 'rest_day';
  }

  const isAtRisk = rawAtRisk && !alertsDisabled;

  const lastAlertMs = config.lastAlertSentAt ? Date.parse(config.lastAlertSentAt) : 0;
  const hoursSinceLastAlert = lastAlertMs > 0 ? (now.getTime() - lastAlertMs) / 3600000 : Infinity;
  const sameActivityAlreadyAlerted =
    Boolean(last.timestamp) &&
    config.lastAlertForActivityAt === last.timestamp &&
    hoursSinceLastAlert < 24;

  const cooldownActive = sameActivityAlreadyAlerted || hoursSinceLastAlert < 18;

  const shiftStartStr = `${String(config.shiftStartHour).padStart(2, '0')}h`;
  const shiftEndStr = `${String(config.shiftEndHour).padStart(2, '0')}h`;
  const restStartStr = `${String(config.restStartHour ?? config.shiftEndHour).padStart(2, '0')}h`;
  const restEndStr = `${String(config.restEndHour ?? 14).padStart(2, '0')}h`;

  const shiftStatusLabel = shiftInfo.isRestDay
    ? 'Dia de descanso configurado · sequência protegida'
    : !config.nightShift12x36Enabled
      ? 'Rotina padrão ativa'
      : shiftInfo.onShift
        ? `Em plantão agora (${shiftStartStr}–${shiftEndStr})`
        : shiftInfo.inRestWindow
          ? `Janela de descanso pós-plantão (${restStartStr}–${restEndStr})`
          : 'Fora do plantão · janela livre de energia para estudo';

  const nextShiftLabel = shiftInfo.nextShiftStart.toLocaleString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Inactivity 24h alerts (in-app and automatic Calendar scheduling) strictly respect:
  // 1. User disable toggle (`inactivityAlertsEnabled !== false`)
  // 2. Duty shift window (19h–7h) & post-shift rest window (07h–14h) & rest days
  // 3. Cooldown to prevent spam
  const shouldShowInAppAlert = Boolean(!alertsDisabled && rawAtRisk && !isSuppressedByShiftOrRest);
  const shouldTriggerAutoAlert = Boolean(
    config.enabled &&
      !alertsDisabled &&
      rawAtRisk &&
      !cooldownActive &&
      !isSuppressedByShiftOrRest
  );

  return {
    lastActivityAt: last.timestamp,
    lastActivityLabel: last.sourceLabel,
    hoursInactive,
    daysInactive,
    isAtRisk,
    hasAnyActivity: last.ms !== null,
    onNightShiftNow: shiftInfo.onShift,
    inRestWindowNow: shiftInfo.inRestWindow,
    isRestDayToday: shiftInfo.isRestDay,
    isSuppressedByShiftOrRest,
    suppressionReason,
    shouldShowInAppAlert,
    emailOptInActive: config.emailOptIn === true,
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
  rawConfig: InactivityAlertConfig
): CreateCalendarEventInput {
  const config = normalizeInactivityConfig(rawConfig);
  const lastLabel = status.lastActivityAt
    ? new Date(status.lastActivityAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'sem registro anterior';

  const restStartH = config.restStartHour ?? config.shiftEndHour;
  const restEndH = config.restEndHour ?? 14;
  const shiftDesc = config.nightShift12x36Enabled
    ? `Janela calculada fora do plantão 12x36 (${String(config.shiftStartHour).padStart(2, '0')}h às ${String(config.shiftEndHour).padStart(2, '0')}h) e após o descanso (${String(restStartH).padStart(2, '0')}h às ${String(restEndH).padStart(2, '0')}h).`
    : 'Janela sugerida para manter a consistência diária.';

  // Strict explicit opt-in guard: never attach email notifications without config.emailOptIn === true
  const reminderOverrides: Array<{ method: 'popup' | 'email'; minutes: number }> = [
    { method: 'popup', minutes: 30 },
  ];
  if (config.emailOptIn === true) {
    reminderOverrides.push({ method: 'email', minutes: 60 });
  }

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
    reminderOverrides,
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

type GapCheckResult = {
  tolerated: boolean;
  usedShift: boolean;
  usedRest: boolean;
  usedFreeze: boolean;
};

function checkStreakGap(
  olderYmd: string,
  newerYmd: string,
  config: InactivityAlertConfig
): GapCheckResult {
  const gapDays = diffDaysYmd(newerYmd, olderYmd);
  if (gapDays <= 0) {
    return { tolerated: false, usedShift: false, usedRest: false, usedFreeze: false };
  }
  if (gapDays === 1) {
    return { tolerated: true, usedShift: false, usedRest: false, usedFreeze: false };
  }

  const frozenSet = new Set(config.streakFreezeDates ?? []);
  let usedShift = false;
  let usedRest = false;
  let usedFreeze = false;
  let unprotectedSingleDays = 0;

  for (let offset = 1; offset < gapDays; offset++) {
    const midYmd = addDaysToYmd(olderYmd, offset);
    if (frozenSet.has(midYmd)) {
      usedFreeze = true;
      continue;
    }
    if (isConfiguredRestDate(midYmd, config)) {
      usedRest = true;
      continue;
    }
    if (config.nightShift12x36Enabled && unprotectedSingleDays === 0 && gapDays === 2) {
      unprotectedSingleDays += 1;
      usedShift = true;
      continue;
    }
    return { tolerated: false, usedShift: false, usedRest: false, usedFreeze: false };
  }

  return { tolerated: true, usedShift, usedRest, usedFreeze };
}

function getMondayOfWeekYmd(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return getLocalYmd(d);
}

function computeMockExamMetrics(state: StudyState): {
  bestMockScorePct: number;
  bestImprovementPp: number;
  passedExam70Count: number;
} {
  const attempts = [...(state.mockExamAttempts ?? [])].sort(
    (a, b) => (Date.parse(a.completedAt) || 0) - (Date.parse(b.completedAt) || 0)
  );
  if (attempts.length === 0) {
    return { bestMockScorePct: 0, bestImprovementPp: 0, passedExam70Count: 0 };
  }

  let bestMockScorePct = 0;
  let passedExam70Count = 0;
  const byExam = new Map<string, number[]>();

  for (const attempt of attempts) {
    if (attempt.scorePct > bestMockScorePct) {
      bestMockScorePct = attempt.scorePct;
    }
    if (attempt.scorePct >= 70) {
      passedExam70Count += 1;
    }
    const key = attempt.examCode.trim().toUpperCase() || attempt.subjectId || 'GERAL';
    const arr = byExam.get(key) ?? [];
    arr.push(attempt.scorePct);
    byExam.set(key, arr);
  }

  let bestImprovementPp = 0;
  for (const scores of byExam.values()) {
    if (scores.length < 2) continue;
    let minSoFar = scores[0];
    for (let i = 1; i < scores.length; i++) {
      const delta = Math.round(scores[i] - minSoFar);
      if (delta > bestImprovementPp) {
        bestImprovementPp = delta;
      }
      if (scores[i] < minSoFar) {
        minSoFar = scores[i];
      }
    }
  }

  // Fallback across consecutive attempts of different exams if no exam has >=2 attempts yet
  if (bestImprovementPp === 0 && attempts.length >= 2) {
    let minSoFar = attempts[0].scorePct;
    for (let i = 1; i < attempts.length; i++) {
      const delta = Math.round(attempts[i].scorePct - minSoFar);
      if (delta > bestImprovementPp) {
        bestImprovementPp = delta;
      }
      if (attempts[i].scorePct < minSoFar) {
        minSoFar = attempts[i].scorePct;
      }
    }
  }

  return { bestMockScorePct, bestImprovementPp, passedExam70Count };
}

export function computeGamification(
  state: StudyState,
  now: Date = new Date(),
  rawInactivityConfig?: InactivityAlertConfig
): GamificationSummary {
  const config = normalizeInactivityConfig(rawInactivityConfig ?? state.inactivityConfig);
  const todayYmd = getLocalYmd(now);
  const yesterdayYmd = addDaysToYmd(todayYmd, -1);

  // Real activity counts
  const totalFocusMinutes = state.sessions.reduce((sum, s) => sum + s.minutes, 0);
  const totalCardReviews = state.cards.reduce((sum, c) => sum + (c.reviewCount ?? 0), 0);
  const masteredCards = state.cards.filter((c) => c.repetitions >= 2).length;
  const completedTasks = state.tasks.filter((t) => t.completed).length;
  const totalNotes = state.notes.length;
  const resolvedWeakPoints = (state.weakPoints ?? []).filter((w) => w.severity === 'resolved').length;
  const tutorInteractions = (state.tutorMessages ?? []).filter((m) => m.role === 'user').length;
  const mockAttempts = state.mockExamAttempts ?? [];
  const masteredTopicsCount = (state.topicMastery ?? []).filter((t) => t.mastered).length;
  const mockMetrics = computeMockExamMetrics(state);

  const focusXp = totalFocusMinutes * 2;
  const reviewXp = totalCardReviews * 10 + masteredCards * 15;
  const taskXp = completedTasks * 35;
  const noteXp = totalNotes * 40;
  const tutorXp = resolvedWeakPoints * 60 + tutorInteractions * 15;
  const assessmentXp = mockAttempts.length * 40 + masteredTopicsCount * 50;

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
  for (const a of mockAttempts) {
    activeDates.add(getLocalYmd(new Date(a.completedAt)));
  }

  const sortedDates = Array.from(activeDates).sort();

  // Tolerant Streak:
  // Supports 12x36 single-day plantão bridge + explicit rest days + streak freeze shields
  let anchorYmd: string | null = null;
  let shiftStreakPreserved = false;
  let restStreakPreserved = false;
  let freezeStreakPreserved = false;

  if (activeDates.has(todayYmd)) {
    anchorYmd = todayYmd;
  } else {
    // Walk backward from the most recent active date <= todayYmd to see if gap to today is tolerated
    const pastOrTodayDates = sortedDates.filter((ymd) => ymd <= todayYmd);
    const latestActive = pastOrTodayDates[pastOrTodayDates.length - 1];
    if (latestActive) {
      if (latestActive === yesterdayYmd) {
        anchorYmd = latestActive;
      } else {
        // Virtual day after today check: are all days from latestActive+1 .. yesterday (or today if today is rest/frozen) tolerated?
        const frozenSet = new Set(config.streakFreezeDates ?? []);
        const gapFromLatest = diffDaysYmd(todayYmd, latestActive);

        if (config.nightShift12x36Enabled && gapFromLatest === 2) {
          // Studied anteontem, yesterday was plantão/recovery, today is still open
          anchorYmd = latestActive;
          shiftStreakPreserved = true;
          if (isConfiguredRestDate(yesterdayYmd, config)) restStreakPreserved = true;
          if (frozenSet.has(yesterdayYmd)) freezeStreakPreserved = true;
        } else if (gapFromLatest >= 2 && gapFromLatest <= 14) {
          let allDaysCovered = true;
          let stepUsedRest = false;
          let stepUsedFreeze = false;
          for (let offset = 1; offset < gapFromLatest; offset++) {
            const dYmd = addDaysToYmd(latestActive, offset);
            if (frozenSet.has(dYmd)) {
              stepUsedFreeze = true;
            } else if (isConfiguredRestDate(dYmd, config)) {
              stepUsedRest = true;
            } else {
              allDaysCovered = false;
              break;
            }
          }
          if (allDaysCovered) {
            anchorYmd = latestActive;
            if (stepUsedRest) restStreakPreserved = true;
            if (stepUsedFreeze) freezeStreakPreserved = true;
          }
        }
      }
    }
  }

  let currentStreak = 0;
  if (anchorYmd) {
    const anchorIdx = sortedDates.lastIndexOf(anchorYmd);
    if (anchorIdx >= 0) {
      currentStreak = 1;
      let cursorYmd = sortedDates[anchorIdx];
      for (let i = anchorIdx - 1; i >= 0; i--) {
        const prevYmd = sortedDates[i];
        const step = checkStreakGap(prevYmd, cursorYmd, config);
        if (step.tolerated) {
          currentStreak++;
          if (step.usedShift) shiftStreakPreserved = true;
          if (step.usedRest) restStreakPreserved = true;
          if (step.usedFreeze) freezeStreakPreserved = true;
          cursorYmd = prevYmd;
        } else {
          break;
        }
      }
    }
  }

  let bestStreak = currentStreak;
  let running = 0;
  let prevYmdInRun: string | null = null;
  for (const ymd of sortedDates) {
    if (prevYmdInRun !== null) {
      const step = checkStreakGap(prevYmdInRun, ymd, config);
      running = step.tolerated ? running + 1 : 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevYmdInRun = ymd;
  }

  const streakProtectionReason: 'shift' | 'rest' | 'freeze' | null = freezeStreakPreserved
    ? 'freeze'
    : restStreakPreserved
      ? 'rest'
      : shiftStreakPreserved
        ? 'shift'
        : null;

  const frozenSet = new Set(config.streakFreezeDates ?? []);
  const canFreezeTargetYmd = !activeDates.has(todayYmd) && !frozenSet.has(todayYmd)
    ? todayYmd
    : !activeDates.has(yesterdayYmd) && !frozenSet.has(yesterdayYmd)
      ? yesterdayYmd
      : null;

  // Last 14 days grid
  const last14Days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (13 - i));
    const ymd = getLocalYmd(d);
    const active = activeDates.has(ymd);
    const restDay = isConfiguredRestDate(ymd, config);
    const streakFrozen = frozenSet.has(ymd);
    const dutyDay =
      config.nightShift12x36Enabled && isShiftNightDate(ymd, config.shiftAnchorDate);

    let shiftProtected = false;
    if (!active && !restDay && !streakFrozen && config.nightShift12x36Enabled) {
      const prevYmd = addDaysToYmd(ymd, -1);
      const nextYmd = addDaysToYmd(ymd, 1);
      const prevActive = activeDates.has(prevYmd);
      const nextActive = activeDates.has(nextYmd);
      shiftProtected = prevActive && (nextActive || ymd === yesterdayYmd);
    }

    return {
      ymd,
      label: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      active,
      shiftProtected,
      restDay,
      streakFrozen,
      dutyDay,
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

  // Weekly Missions adjusted dynamically to 12x36 shift load & rest days
  const weekStartYmd = getMondayOfWeekYmd(now);
  const weekEndYmd = addDaysToYmd(weekStartYmd, 6);
  let dutyDaysInWeek = 0;
  let restDaysInWeek = 0;
  const weekYmds = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysToYmd(weekStartYmd, i);
    weekYmds.add(ymd);
    if (config.nightShift12x36Enabled && isShiftNightDate(ymd, config.shiftAnchorDate)) {
      dutyDaysInWeek += 1;
    }
    if (isConfiguredRestDate(ymd, config)) {
      restDaysInWeek += 1;
    }
  }

  const shiftPenalty =
    !config.nightShift12x36Enabled
      ? 0
      : dutyDaysInWeek >= 4
        ? 0.3
        : dutyDaysInWeek === 3
          ? 0.15
          : 0;
  const restPenalty = Math.min(0.2, restDaysInWeek * 0.1);
  const scaleFactor = Math.max(0.55, Math.min(1, Number((1 - shiftPenalty - restPenalty).toFixed(2))));

  const loadLabel = !config.nightShift12x36Enabled
    ? 'Rotina padrão'
    : dutyDaysInWeek >= 4
      ? `Semana pesada (${dutyDaysInWeek} plantões 12x36)`
      : `Semana de ${dutyDaysInWeek} plantões 12x36`;

  const adjustmentNote =
    scaleFactor < 1
      ? `Metas semanais reduzidas em ${Math.round((1 - scaleFactor) * 100)}% para respeitar ${dutyDaysInWeek} plantão(ões) e ${restDaysInWeek} descanso(s).`
      : 'Carga semanal padrão sem redução necessária.';

  const weeklyFocusMinutes = state.sessions
    .filter((s) => weekYmds.has(getLocalYmd(new Date(s.completedAt))))
    .reduce((sum, s) => sum + s.minutes, 0);

  const weeklyCardsReviewed = state.cards.filter(
    (c) => c.lastReviewedAt && weekYmds.has(getLocalYmd(new Date(c.lastReviewedAt)))
  ).length;

  const weeklyMocksDone = mockAttempts.filter((a) =>
    weekYmds.has(getLocalYmd(new Date(a.completedAt)))
  ).length;
  const weeklyTutorTurns = (state.tutorMessages ?? []).filter(
    (m) => m.role === 'user' && weekYmds.has(getLocalYmd(new Date(m.timestamp)))
  ).length;
  const weeklyPracticeScore = weeklyMocksDone + Math.floor(weeklyTutorTurns / 3);

  const weeklyCompletedTasks = state.tasks.filter(
    (t) => t.completed && t.updatedAt && weekYmds.has(getLocalYmd(new Date(t.updatedAt)))
  ).length;

  const weeklyFocusTarget = Math.max(60, Math.round((300 * scaleFactor) / 15) * 15);
  const weeklyCardsTarget = Math.max(10, Math.round(30 * scaleFactor));
  const weeklyPracticeTarget = scaleFactor <= 0.7 ? 1 : 2;
  const weeklyTasksTarget = Math.max(1, Math.round(3 * scaleFactor));

  const weeklyMissions: WeeklyMission[] = [
    {
      id: 'weekly-focus',
      title: 'Tempo focado na semana',
      description: `Meta ajustada à sua carga de plantões (${weeklyFocusTarget} min na semana).`,
      current: Math.min(weeklyFocusTarget, weeklyFocusMinutes),
      target: weeklyFocusTarget,
      baseTarget: 300,
      unitLabel: 'min',
      xpReward: 120,
      completed: weeklyFocusMinutes >= weeklyFocusTarget,
      actionSection: 'pomodoro',
      actionLabel: 'Focar agora',
    },
    {
      id: 'weekly-cards',
      title: 'Retenção espaçada semanal',
      description: `Revise ${weeklyCardsTarget} flashcards ativos nesta semana.`,
      current: Math.min(weeklyCardsTarget, weeklyCardsReviewed),
      target: weeklyCardsTarget,
      baseTarget: 30,
      unitLabel: 'cartões',
      xpReward: 90,
      completed: weeklyCardsReviewed >= weeklyCardsTarget,
      actionSection: 'flashcards',
      actionLabel: 'Revisar',
    },
    {
      id: 'weekly-practice',
      title: 'Prática avaliativa semanal',
      description: `Conclua ${weeklyPracticeTarget} simulado(s) ou blocos de 3 questões com o Professor.`,
      current: Math.min(weeklyPracticeTarget, weeklyPracticeScore),
      target: weeklyPracticeTarget,
      baseTarget: 2,
      unitLabel: 'sessões',
      xpReward: 110,
      completed: weeklyPracticeScore >= weeklyPracticeTarget,
      actionSection: 'simulado',
      actionLabel: 'Abrir simulado',
    },
    {
      id: 'weekly-tasks',
      title: 'Entregas da semana',
      description: `Conclua ${weeklyTasksTarget} tarefa(s) do planejamento nesta semana.`,
      current: Math.min(weeklyTasksTarget, weeklyCompletedTasks),
      target: weeklyTasksTarget,
      baseTarget: 3,
      unitLabel: 'tarefas',
      xpReward: 80,
      completed: weeklyCompletedTasks >= weeklyTasksTarget,
      actionSection: 'planner',
      actionLabel: 'Ver plano',
    },
  ];

  // Achievements: prioritized by learning outcomes + routine consistency
  const goalMinutes = Math.max(1, state.settings.dailyGoalMinutes);
  const achievements: AchievementItem[] = [
    {
      id: 'ach-topic-mastered-1',
      title: 'Primeiro Tópico Dominado',
      description: 'Alcançou confirmação espaçada sem dúvida em pelo menos 1 tópico do exame.',
      current: Math.min(1, masteredTopicsCount),
      target: 1,
      unlocked: masteredTopicsCount >= 1,
      xpBonus: 80,
      xpLabel: '+80 XP bônus',
      iconKey: 'brain',
      category: 'resultado',
    },
    {
      id: 'ach-topic-mastered-5',
      title: 'Domínio em Série',
      description: 'Dominou 5 tópicos oficiais no motor adaptativo sem erro recente.',
      current: Math.min(5, masteredTopicsCount),
      target: 5,
      unlocked: masteredTopicsCount >= 5,
      xpBonus: 160,
      xpLabel: '+160 XP bônus',
      iconKey: 'shield',
      category: 'resultado',
    },
    {
      id: 'ach-mock-pass-70',
      title: 'Patamar de Aprovação (≥ 70%)',
      description: 'Atingiu 70% ou mais de acerto em um simulado cronometrado.',
      current: Math.min(70, Math.round(mockMetrics.bestMockScorePct)),
      target: 70,
      unlocked: mockMetrics.passedExam70Count >= 1,
      xpBonus: 150,
      xpLabel: '+150 XP bônus',
      iconKey: 'trophy',
      category: 'resultado',
    },
    {
      id: 'ach-mock-improvement',
      title: 'Evolução Entre Simulados',
      description:
        mockMetrics.bestImprovementPp > 0
          ? `Elevou sua nota entre simulados (melhor salto: +${mockMetrics.bestImprovementPp} p.p.).`
          : 'Subiu a pontuação comparando um simulado mais recente com o anterior.',
      current: mockMetrics.bestImprovementPp > 0 ? 1 : 0,
      target: 1,
      unlocked: mockMetrics.bestImprovementPp > 0,
      xpBonus: 120,
      xpLabel: '+120 XP bônus',
      iconKey: 'target',
      category: 'resultado',
    },
    {
      id: 'ach-weakpoint-1',
      title: 'Ponto Fraco Superado',
      description: 'Marcou pelo menos 1 ponto fraco como dominado após revisão.',
      current: Math.min(1, resolvedWeakPoints),
      target: 1,
      unlocked: resolvedWeakPoints >= 1,
      xpBonus: 60,
      xpLabel: '+60 XP bônus',
      iconKey: 'shield',
      category: 'resultado',
    },
    {
      id: 'ach-weakpoints-resolved-3',
      title: 'Gaps Fechados na Raiz',
      description: 'Superou 3 pontos fracos registrados a partir de erros reais.',
      current: Math.min(3, resolvedWeakPoints),
      target: 3,
      unlocked: resolvedWeakPoints >= 3,
      xpBonus: 120,
      xpLabel: '+120 XP bônus',
      iconKey: 'check',
      category: 'resultado',
    },
    {
      id: 'ach-cards-5',
      title: 'Memória Firme',
      description: 'Dominou 5 flashcards com 2 ou mais revisões espaçadas.',
      current: Math.min(5, masteredCards),
      target: 5,
      unlocked: masteredCards >= 5,
      xpBonus: 60,
      xpLabel: '+60 XP bônus',
      iconKey: 'brain',
      category: 'resultado',
    },
    {
      id: 'ach-streak-3',
      title: 'Constância de 3 Dias',
      description: 'Manteve 3 dias de estudo com proteção da escala 12x36 e descanso.',
      current: Math.min(3, bestStreak),
      target: 3,
      unlocked: bestStreak >= 3,
      xpBonus: 75,
      xpLabel: '+75 XP bônus',
      iconKey: 'flame',
      category: 'consistencia',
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
      category: 'consistencia',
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
      category: 'consistencia',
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
      category: 'consistencia',
    },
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
      category: 'consistencia',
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
      category: 'consistencia',
    },
  ];

  const unlockedAchievements = achievements.filter((a) => a.unlocked);
  const achievementBonusXp = unlockedAchievements.reduce((sum, a) => sum + a.xpBonus, 0);

  const totalXp = focusXp + reviewXp + taskXp + noteXp + tutorXp + assessmentXp + achievementBonusXp;

  let level = 1;
  while (totalXp >= levelThreshold(level + 1)) {
    level++;
  }

  const xpCurrentLevelStart = levelThreshold(level);
  const xpNextLevelThreshold = levelThreshold(level + 1);
  const xpIntoLevel = totalXp - xpCurrentLevelStart;
  const xpNeededForLevel = Math.max(1, xpNextLevelThreshold - xpCurrentLevelStart);
  const levelProgressPct = Math.min(100, Math.round((xpIntoLevel / xpNeededForLevel) * 100));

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
    const subjMasteredTopics = (state.topicMastery ?? []).filter(
      (t) => t.subjectId === subj.id && t.mastered
    ).length;
    const subjMocks = mockAttempts.filter((a) => a.subjectId === subj.id);
    const bestSubjMock =
      subjMocks.length > 0 ? Math.max(...subjMocks.map((a) => a.scorePct)) : null;

    const xp =
      focusMinutes * 2 +
      subjReviews * 10 +
      subjMastered * 15 +
      subjTasksDone * 35 +
      subjNotes * 40 +
      subjResolved * 60 +
      subjMocks.length * 40 +
      subjMasteredTopics * 50;

    return {
      subjectId: subj.id,
      name: subj.name,
      color: subj.color,
      xp,
      focusMinutes,
      masteredCards: subjMastered,
      totalCards: subjCards.length,
      resolvedWeakPoints: subjResolved,
      masteredTopics: subjMasteredTopics,
      bestMockScorePct: bestSubjMock,
    };
  });

  const breakdown: XpBreakdownItem[] = [
    {
      id: 'xp-assessment',
      label: 'Simulados e domínio de tópicos',
      countLabel: `${mockAttempts.length} simulados · ${masteredTopicsCount} tópicos dominados`,
      xp: assessmentXp,
    },
    {
      id: 'xp-cards',
      label: 'Flashcards e domínio',
      countLabel: `${totalCardReviews} revisões · ${masteredCards} dominados`,
      xp: reviewXp,
    },
    {
      id: 'xp-tutor',
      label: 'Professor Particular e superação',
      countLabel: `${tutorInteractions} respostas · ${resolvedWeakPoints} pontos fracos superados`,
      xp: tutorXp,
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
      id: 'xp-focus',
      label: 'Tempo focado',
      countLabel: `${totalFocusMinutes} min`,
      xp: focusXp,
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
    restStreakPreserved,
    freezeStreakPreserved,
    streakProtectionReason,
    streakFreezesAvailable: config.streakFreezesAvailable ?? 2,
    canFreezeTargetYmd,
    last14Days,
    breakdown,
    dailyMissions,
    weeklyScheduleSummary: {
      weekStartYmd,
      weekEndYmd,
      dutyDaysInWeek,
      restDaysInWeek,
      scaleFactor,
      loadLabel,
      adjustmentNote,
    },
    weeklyMissions,
    achievements,
    subjectProgress,
    mockImprovementBestPp: mockMetrics.bestImprovementPp,
    masteredTopicsCount,
    bestMockScorePct: Math.round(mockMetrics.bestMockScorePct),
  };
}
