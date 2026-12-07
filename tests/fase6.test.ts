import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnalyzeDriveMaterialsBodySchema,
  TutorChatBodySchema,
  TutorDiagnoseBodySchema,
  TutorMockExamBodySchema,
} from '../server/requestSchemas';
import type { StudyState } from '../src/types/study';
import {
  buildPlansFromDriveFoldersOnly,
  mergeGeneratedSubjectsIntoState,
} from '../src/utils/driveMaterialsAutoSync';
import {
  build12x36CalendarDays,
  buildPreventiveCalendarReminderInput,
  computeGamification,
  computeInactivityStatus,
  getDefaultInactivityConfig,
  getRealEnergyWindowsForDay,
  normalizeInactivityConfig,
  toggleManualRestDateInConfig,
  toggleStreakFreezeInConfig,
} from '../src/utils/gamification';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
} from '../src/utils/storageMigration';

function makeStudyState(overrides: Partial<StudyState> = {}): StudyState {
  return {
    schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
    subjects: [{ id: 's1', name: 'SC-200 · Microsoft Sentinel', color: '#1D4ED8' }],
    decks: [],
    cards: [],
    notes: [],
    tasks: [],
    sessions: [],
    weakPoints: [],
    topicMastery: [],
    tutorMessages: [],
    chalkboardEntries: [],
    mockExamAttempts: [],
    researchCache: null,
    customOfficialDocs: [],
    settings: {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      dailyGoalMinutes: 90,
      theme: 'light',
      soundEnabled: false,
    },
    ...overrides,
  };
}

test('FASE 6: calendário 12x36 configurável gera janelas reais de energia e respeita horário de plantão e descanso', () => {
  const config = normalizeInactivityConfig({
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-12-01',
    shiftStartHour: 19,
    shiftEndHour: 7,
    restStartHour: 7,
    restEndHour: 14,
  });

  // Dia de plantão (01/12): energia apenas antes das 19h (não à noite)
  const shiftDay = new Date(2026, 11, 1, 10, 0, 0);
  const shiftWindows = getRealEnergyWindowsForDay(shiftDay, config);
  assert.ok(shiftWindows.length > 0);
  assert.ok(shiftWindows.every((w) => w.endHour <= 19));

  // Dia pós-plantão (02/12): descanso 07h-14h -> energia apenas >= 14h
  const postShiftDay = new Date(2026, 11, 2, 10, 0, 0);
  const postShiftWindows = getRealEnergyWindowsForDay(postShiftDay, config);
  assert.ok(postShiftWindows.length > 0);
  assert.ok(postShiftWindows.every((w) => w.startHour >= 14));

  // Grade de 7 dias
  const calendar = build12x36CalendarDays(shiftDay, 7, config);
  assert.equal(calendar.length, 7);
  assert.equal(calendar[0].isDutyDay, true);
  assert.equal(calendar[1].isPostShiftRecovery, true);
});

test('FASE 6: streak tolerante protege dias de descanso e congelamento de streak sem zerar', () => {
  const now = new Date(2026, 11, 5, 16, 0, 0); // 2026-12-05 (sábado)
  const baseState = makeStudyState({
    sessions: [
      {
        id: 'sess-1',
        subjectId: 's1',
        minutes: 30,
        completedAt: new Date(2026, 11, 2, 16, 0, 0).toISOString(), // 02/12
      },
      {
        id: 'sess-2',
        subjectId: 's1',
        minutes: 30,
        completedAt: new Date(2026, 11, 3, 16, 0, 0).toISOString(), // 03/12
      },
      {
        id: 'sess-3',
        subjectId: 's1',
        minutes: 30,
        completedAt: new Date(2026, 11, 5, 15, 0, 0).toISOString(), // 05/12 (pulou 04/12)
      },
    ],
  });

  // Sem proteção (12x36 off, sem descanso/freeze) -> quebra no dia 04/12
  const plainConfig = normalizeInactivityConfig({ nightShift12x36Enabled: false });
  const plainSummary = computeGamification(baseState, now, plainConfig);
  assert.equal(plainSummary.currentStreak, 1);

  // Com dia de descanso manual em 2026-12-04 -> streak preservado!
  const withRestDay = toggleManualRestDateInConfig(plainConfig, '2026-12-04');
  const restSummary = computeGamification(baseState, now, withRestDay);
  assert.equal(restSummary.currentStreak, 3);
  assert.equal(restSummary.streakProtectionReason, 'rest');

  // Com congelamento de streak em 2026-12-04 -> streak preservado e consome 1 escudo!
  const freezeRes = toggleStreakFreezeInConfig(plainConfig, '2026-12-04');
  assert.equal(freezeRes.applied, true);
  const freezeSummary = computeGamification(baseState, now, freezeRes.config);
  assert.equal(freezeSummary.currentStreak, 3);
  assert.equal(freezeSummary.streakProtectionReason, 'freeze');
  assert.equal(freezeSummary.streakFreezesAvailable, 1);
});

test('FASE 6: missões semanais se ajustam à carga de plantão 12x36 e dias de descanso', () => {
  const now = new Date(2026, 11, 3, 16, 0, 0);
  const state = makeStudyState();

  const standardConfig = normalizeInactivityConfig({
    nightShift12x36Enabled: false,
    restDaysOfWeek: [],
  });
  const heavyShiftConfig = normalizeInactivityConfig({
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-12-01',
    restDaysOfWeek: [0], // domingo descanso
  });

  const standardGamification = computeGamification(state, now, standardConfig);
  const shiftGamification = computeGamification(state, now, heavyShiftConfig);

  const stdMinutesMission = standardGamification.weeklyMissions.find((m) => m.id === 'weekly-focus');
  const shiftMinutesMission = shiftGamification.weeklyMissions.find((m) => m.id === 'weekly-focus');

  assert.ok(stdMinutesMission && shiftMinutesMission);
  assert.ok(
    shiftMinutesMission.target < stdMinutesMission.target,
    'Meta semanal de minutos deve reduzir proporcionalmente aos plantões/descansos'
  );
  assert.ok(shiftGamification.weeklyScheduleSummary.dutyDaysInWeek > 0);
});

test('FASE 6: alerta 24h respeita plantão, descanso pós-plantão, dia de descanso, desativação e opt-in de e-mail', () => {
  const state = makeStudyState({
    sessions: [
      {
        id: 'old-1',
        subjectId: 's1',
        minutes: 30,
        completedAt: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
      },
    ],
  });

  const baseConfig = normalizeInactivityConfig({
    enabled: true,
    inactivityAlertsEnabled: true,
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-12-03',
    shiftStartHour: 19,
    shiftEndHour: 7,
    restStartHour: 7,
    restEndHour: 14,
  });

  // 1) Durante o plantão (03/12 22:00) -> suprimido
  const onShiftStatus = computeInactivityStatus(state, baseConfig, new Date(2026, 11, 3, 22, 0, 0));
  assert.equal(onShiftStatus.suppressionReason, 'on_shift');
  assert.equal(onShiftStatus.shouldShowInAppAlert, false);
  assert.equal(onShiftStatus.shouldTriggerAutoAlert, false);

  // 2) Durante descanso pós-plantão (04/12 10:00) -> suprimido
  const postShiftStatus = computeInactivityStatus(state, baseConfig, new Date(2026, 11, 4, 10, 0, 0));
  assert.equal(postShiftStatus.suppressionReason, 'post_shift_rest');
  assert.equal(postShiftStatus.shouldShowInAppAlert, false);

  // 3) Em dia de descanso manual (04/12 16:00) -> suprimido
  const restConfig = toggleManualRestDateInConfig(baseConfig, '2026-12-04');
  const restStatus = computeInactivityStatus(state, restConfig, new Date(2026, 11, 4, 16, 0, 0));
  assert.equal(restStatus.suppressionReason, 'rest_day');
  assert.equal(restStatus.shouldShowInAppAlert, false);

  // 4) Com alerta desativado -> suprimido mesmo em janela livre
  const disabledConfig = { ...baseConfig, inactivityAlertsEnabled: false };
  const disabledStatus = computeInactivityStatus(
    state,
    disabledConfig,
    new Date(2026, 11, 4, 16, 0, 0)
  );
  assert.equal(disabledStatus.suppressionReason, 'disabled');
  assert.equal(disabledStatus.shouldShowInAppAlert, false);

  // 5) Em janela livre com alerta ativo -> exibe alerta e NUNCA inclui e-mail sem opt-in explícito
  const freeStatus = computeInactivityStatus(state, baseConfig, new Date(2026, 11, 4, 16, 0, 0));
  assert.equal(freeStatus.shouldShowInAppAlert, true);
  const defaultReminder = buildPreventiveCalendarReminderInput(freeStatus, baseConfig);
  assert.ok(defaultReminder.reminderOverrides?.every((r) => r.method !== 'email'));

  const optedInReminder = buildPreventiveCalendarReminderInput(freeStatus, {
    ...baseConfig,
    emailOptIn: true,
  });
  assert.ok(optedInReminder.reminderOverrides?.some((r) => r.method === 'email'));
});

test('FASE 6: conquistas ligadas a resultado real de aprendizado (domínio, aprovação e evolução entre simulados)', () => {
  const now = new Date(2026, 11, 5, 16, 0, 0);
  const state = makeStudyState({
    topicMastery: [
      {
        id: 'tm1',
        subjectId: 's1',
        certCode: 'SC-200',
        domain: 'Manage a SOC',
        subtopic: 'KQL Hunting',
        attempts: 4,
        correctCount: 4,
        wrongCount: 0,
        doubtCount: 0,
        consecutiveCorrect: 3,
        mastered: true,
        gapWeight: 0,
        lastAttemptAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ],
    weakPoints: [
      {
        id: 'wp1',
        subjectId: 's1',
        topic: 'Analytics Rule vs Automation Rule',
        evidence: 'Resolvido após revisão',
        actionPlan: 'Comparar gatilhos',
        severity: 'resolved',
        updatedAt: now.toISOString(),
      },
    ],
    mockExamAttempts: [
      {
        id: 'm1',
        examCode: 'SC-200',
        subjectId: 's1',
        subjectName: 'SC-200',
        startedAt: new Date(2026, 11, 1, 15, 0, 0).toISOString(),
        completedAt: new Date(2026, 11, 1, 15, 20, 0).toISOString(),
        durationLimitSeconds: 1800,
        elapsedSeconds: 1200,
        avgSecondsPerQuestion: 133,
        scorePct: 55,
        correctCount: 5,
        totalQuestions: 9,
        questions: [],
        answers: [],
        domainBreakdown: [],
        recommendedNextTopics: [],
        updatedAt: new Date(2026, 11, 1, 15, 20, 0).toISOString(),
      },
      {
        id: 'm2',
        examCode: 'SC-200',
        subjectId: 's1',
        subjectName: 'SC-200',
        startedAt: new Date(2026, 11, 4, 15, 0, 0).toISOString(),
        completedAt: new Date(2026, 11, 4, 15, 18, 0).toISOString(),
        durationLimitSeconds: 1800,
        elapsedSeconds: 1080,
        avgSecondsPerQuestion: 120,
        scorePct: 78,
        correctCount: 7,
        totalQuestions: 9,
        questions: [],
        answers: [],
        domainBreakdown: [],
        recommendedNextTopics: [],
        updatedAt: new Date(2026, 11, 4, 15, 18, 0).toISOString(),
      },
    ],
  });

  const summary = computeGamification(state, now, getDefaultInactivityConfig());
  const byId = new Map(summary.achievements.map((a) => [a.id, a]));

  assert.equal(byId.get('ach-topic-mastered-1')?.unlocked, true);
  assert.equal(byId.get('ach-mock-pass-70')?.unlocked, true);
  assert.equal(byId.get('ach-mock-improvement')?.unlocked, true);
  assert.equal(byId.get('ach-weakpoint-1')?.unlocked, true);
  assert.equal(byId.get('ach-mock-pass-70')?.category, 'resultado');
});

test('FASE 6: migração de schema v3 -> v4 é idempotente', () => {
  const v3State = {
    ...makeStudyState(),
    schemaVersion: 3,
  };
  const first = migrateStudyState(v3State);
  assert.equal(first.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);
  assert.equal(first.migrated, true);

  const second = migrateStudyState(first.state);
  assert.equal(second.migrated, false);
  assert.equal(second.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);
});

test('FIX Zod 240/600: schemas aceitam e normalizam strings >240 e >600 caracteres sem erro 400, mantendo limite de segurança', () => {
  const longTitle = 'A'.repeat(350);
  const longPath = 'estudos/' + 'subpasta-longa/'.repeat(60); // > 900 chars
  const longEvidence = 'Evidência detalhada de erro em simulado: ' + 'X'.repeat(900);

  const driveParsed = AnalyzeDriveMaterialsBodySchema.safeParse({
    folderName: 'estudos',
    folders: [{ name: longTitle, folderPath: longPath, depth: 2 }],
    files: [
      {
        id: 'file_12345678',
        name: longTitle,
        mimeType: 'application/pdf',
        folderPath: longPath,
      },
    ],
  });
  assert.equal(driveParsed.success, true);

  const diagnoseParsed = TutorDiagnoseBodySchema.safeParse({
    subjects: [{ id: 's1', name: 'SC-200' }],
    cards: [
      {
        subjectId: 's1',
        front: 'Pergunta longa: ' + 'P'.repeat(900),
        back: 'Resposta longa: ' + 'R'.repeat(1500),
        intervalDays: 1,
        easeFactor: 2.5,
        isDue: true,
      },
    ],
    notes: [
      {
        subjectId: 's1',
        title: longTitle,
        cues: 'C'.repeat(1200),
        summary: 'S'.repeat(1200),
      },
    ],
  });
  assert.equal(diagnoseParsed.success, true);

  const chatParsed = TutorChatBodySchema.safeParse({
    userMessage: 'Explique Microsoft Sentinel vs Defender XDR',
    weakPointsContext: [{ topic: longTitle, evidence: longEvidence, severity: 'high' }],
  });
  assert.equal(chatParsed.success, true);

  const mockParsed = TutorMockExamBodySchema.safeParse({
    examCode: 'SC-200',
    weakPointsContext: [{ topic: longTitle, evidence: longEvidence }],
  });
  assert.equal(mockParsed.success, true);

  // Security ceiling must still reject abusive oversized payloads (> 32KB)
  const abusiveParsed = AnalyzeDriveMaterialsBodySchema.safeParse({
    folderName: 'estudos',
    folders: [{ name: 'N'.repeat(50000), folderPath: 'estudos', depth: 1 }],
    files: [],
  });
  assert.equal(abusiveParsed.success, false);
});

test('Drive auto-sync: mergeGeneratedSubjectsIntoState é idempotente em sincronizações repetidas e preserva progresso', () => {
  const initial = makeStudyState({
    subjects: [{ id: 's-existing', name: 'SC-200', color: '#1D4ED8' }],
    sessions: [
      {
        id: 'sess-keep',
        subjectId: 's-existing',
        minutes: 45,
        completedAt: '2026-12-01T12:00:00.000Z',
      },
    ],
  });

  const plans = buildPlansFromDriveFoldersOnly('estudos', {
    folders: [
      { id: 'f1', name: 'SC-200', folderPath: 'estudos/SC-200', depth: 1 },
      { id: 'f2', name: 'AZ-500', folderPath: 'estudos/AZ-500', depth: 1 },
    ],
    files: [
      {
        id: 'doc1',
        name: 'KQL Cheat Sheet.pdf',
        mimeType: 'application/pdf',
        folderPath: 'estudos/SC-200',
      },
      {
        id: 'doc2',
        name: 'Azure Firewall Notes.pdf',
        mimeType: 'application/pdf',
        folderPath: 'estudos/AZ-500',
      },
    ],
  });

  const firstRun = mergeGeneratedSubjectsIntoState(initial, plans, 'merge');
  assert.equal(firstRun.addedSubjectsCount, 1); // apenas AZ-500 (SC-200 já existia)
  assert.equal(firstRun.nextState.subjects.length, 2);
  assert.equal(firstRun.nextState.sessions.length, 1); // preserva sessões existentes
  assert.equal(firstRun.addedNotesCount, 2);
  assert.equal(firstRun.addedTasksCount, 2);

  // Segunda sincronização com os mesmos planos -> zero duplicatas!
  const secondRun = mergeGeneratedSubjectsIntoState(firstRun.nextState, plans, 'merge');
  assert.equal(secondRun.addedSubjectsCount, 0);
  assert.equal(secondRun.addedNotesCount, 0);
  assert.equal(secondRun.addedDecksCount, 0);
  assert.equal(secondRun.addedCardsCount, 0);
  assert.equal(secondRun.addedTasksCount, 0);
  assert.equal(secondRun.nextState.subjects.length, 2);
  assert.equal(secondRun.nextState.notes.length, firstRun.nextState.notes.length);
  assert.equal(secondRun.nextState.tasks.length, firstRun.nextState.tasks.length);
});
