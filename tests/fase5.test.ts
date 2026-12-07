import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedState } from '../src/data/seedData';
import type { CustomOfficialDocEntry, StudyState } from '../src/types/study';
import { parseApiRateLimitOrFallback } from '../src/utils/apiErrorHandling';
import type { DriveQuestionReference } from '../src/utils/driveQuestionRef';
import { searchWorkspaceGlobal } from '../src/utils/globalSearch';
import { computeTodayPrimaryAction, getLocalYmd } from '../src/utils/todaySuggestion';

function makeBaseState(now: Date): StudyState {
  const seed = createSeedState();
  const todayIso = now.toISOString();
  return {
    ...seed,
    subjects: [
      {
        id: 'subj-sc200',
        name: 'SC-200 Security Operations',
        color: '#1D4ED8',
        updatedAt: todayIso,
      },
      {
        id: 'subj-trf3',
        name: 'Direito Administrativo TRF-3',
        color: '#059669',
        updatedAt: todayIso,
      },
    ],
    decks: [],
    cards: [],
    notes: [],
    tasks: [],
    sessions: [],
    weakPoints: [],
    settings: {
      ...seed.settings,
      dailyGoalMinutes: 90,
    },
  };
}

test('computeTodayPrimaryAction: onboarding_drive when workspace has no subjects', () => {
  const now = new Date('2026-12-06T10:00:00');
  const state = makeBaseState(now);
  state.subjects = [];

  const action = computeTodayPrimaryAction(state, now);
  assert.equal(action.kind, 'onboarding_drive');
  assert.equal(action.goalMinutes, 90);
  assert.equal(action.todayMinutes, 0);
  assert.equal(action.remainingGoalMinutes, 90);
  assert.equal(action.goalProgressPct, 0);
});

test('computeTodayPrimaryAction: prioritizes due flashcards over weak points and tasks', () => {
  const now = new Date('2026-12-06T10:00:00');
  const state = makeBaseState(now);
  state.cards = [
    {
      id: 'card-1',
      deckId: 'deck-1',
      front: 'Qual operador KQL agrega linhas por coluna?',
      back: 'summarize',
      repetitions: 1,
      intervalDays: 1,
      easeFactor: 2.5,
      nextReviewAt: '2026-12-05T10:00:00.000Z',
      createdAt: now.toISOString(),
    },
  ];
  state.weakPoints = [
    {
      id: 'wp-1',
      subjectId: 'subj-sc200',
      topic: 'KQL Join vs Lookup',
      evidence: 'Errou 2 questões',
      actionPlan: 'Praticar operadores',
      severity: 'high',
      updatedAt: now.toISOString(),
    },
  ];

  const action = computeTodayPrimaryAction(state, now);
  assert.equal(action.kind, 'due_reviews');
  assert.equal(action.dueCount, 1);
  assert.match(action.ctaLabel, /1/);
});

test('computeTodayPrimaryAction: selects highest-priority weak point when no cards are due', () => {
  const now = new Date('2026-12-06T10:00:00');
  const state = makeBaseState(now);
  state.weakPoints = [
    {
      id: 'wp-med',
      subjectId: 'subj-trf3',
      topic: 'Atos Administrativos',
      evidence: 'Dúvida na revisão',
      actionPlan: 'Rever atributos',
      severity: 'medium',
      updatedAt: '2026-12-06T09:00:00.000Z',
    },
    {
      id: 'wp-high',
      subjectId: 'subj-sc200',
      topic: 'Defender XDR vs Sentinel Automation',
      evidence: 'Confusão de portal',
      actionPlan: 'Comparar playbooks e analytics rules',
      severity: 'high',
      updatedAt: '2026-12-06T08:00:00.000Z',
    },
  ];

  const action = computeTodayPrimaryAction(state, now);
  assert.equal(action.kind, 'weak_point');
  assert.equal(action.weakPointId, 'wp-high');
  assert.equal(action.weakPointTopic, 'Defender XDR vs Sentinel Automation');
  assert.equal(action.subjectId, 'subj-sc200');
});

test('computeTodayPrimaryAction: selects overdue/high-priority task and tracks 90m goal math', () => {
  const now = new Date('2026-12-06T15:00:00');
  const todayYmd = getLocalYmd(now);
  const state = makeBaseState(now);

  state.sessions = [
    {
      id: 'sess-1',
      subjectId: 'subj-sc200',
      minutes: 45,
      completedAt: '2026-12-06T12:00:00',
    },
  ];
  state.tasks = [
    {
      id: 'task-later',
      subjectId: 'subj-trf3',
      title: 'Ler resumo Lei 14.133',
      dueDate: todayYmd,
      completed: false,
      priority: 'low',
      estimatedMinutes: 25,
      createdAt: now.toISOString(),
    },
    {
      id: 'task-overdue',
      subjectId: 'subj-sc200',
      title: 'Praticar KQL hunting queries',
      dueDate: '2026-12-05',
      completed: false,
      priority: 'medium',
      estimatedMinutes: 30,
      createdAt: now.toISOString(),
    },
  ];

  const action = computeTodayPrimaryAction(state, now);
  assert.equal(action.kind, 'pending_task');
  assert.equal(action.taskId, 'task-overdue');
  assert.equal(action.todayMinutes, 45);
  assert.equal(action.goalMinutes, 90);
  assert.equal(action.remainingGoalMinutes, 45);
  assert.equal(action.goalProgressPct, 50);
});

test('computeTodayPrimaryAction: falls back to daily_goal then mock_exam when goal is completed', () => {
  const now = new Date('2026-12-06T15:00:00');
  const state = makeBaseState(now);
  state.sessions = [
    {
      id: 'sess-1',
      subjectId: 'subj-sc200',
      minutes: 60,
      completedAt: '2026-12-06T11:00:00',
    },
  ];

  const partialGoalAction = computeTodayPrimaryAction(state, now);
  assert.equal(partialGoalAction.kind, 'daily_goal');
  assert.equal(partialGoalAction.remainingGoalMinutes, 30);
  assert.equal(partialGoalAction.goalProgressPct, 67);

  state.sessions.push({
    id: 'sess-2',
    subjectId: 'subj-sc200',
    minutes: 35,
    completedAt: '2026-12-06T14:00:00',
  });
  const completedGoalAction = computeTodayPrimaryAction(state, now);
  assert.equal(completedGoalAction.kind, 'mock_exam');
  assert.equal(completedGoalAction.remainingGoalMinutes, 0);
  assert.equal(completedGoalAction.goalProgressPct, 100);
});

test('searchWorkspaceGlobal finds and ranks subjects, Cornell notes, flashcards, and references accent-insensitively', () => {
  const now = new Date('2026-12-06T10:00:00');
  const state = makeBaseState(now);
  state.notes = [
    {
      id: 'note-1',
      subjectId: 'subj-sc200',
      title: 'Consultas KQL no Microsoft Sentinel',
      cues: 'Operadores summarize, project e join',
      content: 'Usar arg_max para pegar o último evento de alerta.',
      summary: 'Solução rápida de investigação KQL.',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ];
  state.decks = [
    {
      id: 'deck-sc200',
      subjectId: 'subj-sc200',
      title: 'Comandos KQL',
      description: 'Tabelas SecurityIncident e DeviceEvents',
      createdAt: now.toISOString(),
    },
  ];
  state.cards = [
    {
      id: 'card-kql',
      deckId: 'deck-sc200',
      front: 'Como filtrar alertas recentes em KQL sem duplicidade?',
      back: 'summarize arg_max(TimeGenerated, *) by SystemAlertId',
      hint: 'Agregação por ID do alerta',
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: now.toISOString(),
      createdAt: now.toISOString(),
    },
  ];
  state.researchCache = {
    searchedAt: now.toISOString(),
    scopeLabel: 'SC-200 Security Operations',
    overview: 'Atualizações recentes de hunting e Unified SecOps.',
    groundingSources: [],
    updates: [
      {
        id: 'upd-1',
        baseSubjectId: 'subj-sc200',
        baseSubjectName: 'SC-200 Security Operations',
        title: 'Unified SecOps portal KQL hunting',
        whatChanged: 'Nova experiência unificada Defender + Sentinel',
        publishedOrUpdatedInfo: '2026-11',
        summary: 'Atualização oficial de hunting.',
        cues: 'Unified SecOps',
        content: 'Consultas KQL integradas no portal Defender.',
        sourceTitle: 'Microsoft Learn',
        sourceUrl: 'https://learn.microsoft.com/en-us/unified-secops-platform/',
      },
    ],
    relatedMaterials: [],
  };

  const customOfficialDocs: CustomOfficialDocEntry[] = [
    {
      id: 'custom-1',
      subjectId: 'subj-sc200',
      title: 'Guia Rápido KQL',
      url: 'https://learn.microsoft.com/en-us/kusto/query/',
      notes: 'Referência oficial Kusto Query Language',
      addedAt: now.toISOString(),
    },
  ];

  const driveQuestionRefs: DriveQuestionReference[] = [
    {
      id: 'drv-sc200',
      examCode: 'SC-200',
      fileId: 'f1',
      fileName: 'Perguntas KQL SC-200.pdf',
      mimeType: 'application/pdf',
      folderPath: 'Security Brain/SC-200',
      syncedAt: now.toISOString(),
      totalExtracted: 1,
      styleNotes: 'Cenários práticos com KQL',
      items: [
        {
          id: 'q1',
          domain: 'Manage a security operations environment',
          subtopic: 'KQL hunting',
          stem: 'Analyze SigninLogs...',
          correctConcept: 'join kind=inner',
          distractors: ['union'],
        },
      ],
    },
  ];

  const allKql = searchWorkspaceGlobal(
    { state, customOfficialDocs, driveQuestionRefs },
    'kql',
    'all'
  );
  const kinds = new Set(allKql.map((r) => r.kind));
  assert.ok(kinds.has('notes'));
  assert.ok(kinds.has('flashcards'));
  assert.ok(kinds.has('references'));

  // Accent/case-insensitive search on notes
  const accentMatch = searchWorkspaceGlobal({ state }, 'ultimo evento', 'notes');
  assert.equal(accentMatch.length, 1);
  assert.equal(accentMatch[0].noteId, 'note-1');

  // Category filter excludes other categories
  const onlySubjects = searchWorkspaceGlobal({ state }, 'trf', 'subjects');
  assert.equal(onlySubjects.length, 1);
  assert.equal(onlySubjects[0].subjectId, 'subj-trf3');
});

test('parseApiRateLimitOrFallback surfaces 429 wait countdown and fallback mode accurately', () => {
  const rateLimited = parseApiRateLimitOrFallback({
    status: 429,
    data: {
      error: 'Limite de requisições atingido.',
      retryAfterSeconds: 42,
    },
  });
  assert.equal(rateLimited.isRateLimited, true);
  assert.equal(rateLimited.retryAfterSeconds, 42);
  assert.equal(rateLimited.usedFallback, false);
  assert.match(rateLimited.message, /42s/);

  const rateLimitedDefaultWait = parseApiRateLimitOrFallback({
    status: 429,
    data: {},
    defaultError: 'Muitas chamadas em sequência.',
  });
  assert.equal(rateLimitedDefaultWait.isRateLimited, true);
  assert.equal(rateLimitedDefaultWait.retryAfterSeconds, 30);
  assert.match(rateLimitedDefaultWait.message, /30s/);

  const fallbackSuccess = parseApiRateLimitOrFallback({
    status: 200,
    data: {
      usedFallback: true,
      notice: 'Simulado montado pelo banco local por limite de IA.',
      retryAfterSeconds: 18,
    },
  });
  assert.equal(fallbackSuccess.usedFallback, true);
  assert.equal(fallbackSuccess.isRateLimited, true);
  assert.equal(fallbackSuccess.retryAfterSeconds, 18);
  assert.match(fallbackSuccess.message, /18s/);
  assert.match(fallbackSuccess.fallbackLabel ?? '', /banco local/i);

  const cleanSuccess = parseApiRateLimitOrFallback({
    status: 200,
    data: { ok: true },
  });
  assert.equal(cleanSuccess.isRateLimited, false);
  assert.equal(cleanSuccess.retryAfterSeconds, 0);
  assert.equal(cleanSuccess.usedFallback, false);
});
