import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from '../src/data/seedData';
import type { MockExamAttempt, StudyNote, TutorTargetConfig } from '../src/types/study';
import {
  buildBlueprintExamDistribution,
  computeMockExamReport,
  CURATED_CONFUSABLE_SERVICE_PAIRS,
  ERROR_ROOT_CAUSE_META,
  EXAM_BLUEPRINTS,
  extractExamCode,
  type SupportedExamCode,
} from '../src/utils/adaptiveStudy';
import { attachBackupChecksum, CloudBackupPayload, mergeCloudBackupsLww } from '../src/utils/backupSyncEngine';
import {
  generateFlashcardDraftFromExamError,
  generateFlashcardDraftsFromCornellNote,
} from '../src/utils/cornellFlashcards';
import { validateMicrosoftGroundingAndTerminology } from '../src/utils/microsoftNomenclature';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
  PRE_V3_MIGRATION_SNAPSHOT_KEY,
  StorageLike,
} from '../src/utils/storageMigration';
import { buildFallbackMockExamQuestions } from '../server/mockExamFallback';
import { TutorMockExamBodySchema } from '../server/requestSchemas';

const ALL_EXAMS: SupportedExamCode[] = [
  'SC-200',
  'SC-300',
  'AZ-500',
  'SC-401',
  'SC-100',
  'AZ-900',
  'Security+',
  'CySA+',
  'C|SA',
];

const DEFAULT_TARGET: TutorTargetConfig = {
  mode: 'certificacao',
  concursoPreset: 'trf3_ti',
  customConcursoName: '',
  certificationName: 'Microsoft SC-200',
};

test('FASE 4: todos os 9 blueprints somam 100%, extractExamCode reconhece aliases e distribuição é exata', () => {
  for (const code of ALL_EXAMS) {
    const bp = EXAM_BLUEPRINTS[code];
    assert.ok(bp, `Blueprint ausente para ${code}`);
    const weightSum = bp.domains.reduce((acc, d) => acc + d.weightPct, 0);
    assert.equal(weightSum, 100, `Pesos do blueprint ${code} somam ${weightSum}, esperado 100`);

    const dist10 = buildBlueprintExamDistribution(code, 10);
    const totalCount = dist10.reduce((acc, d) => acc + d.count, 0);
    assert.equal(totalCount, 10, `Distribuição de ${code} deveria somar 10 questões`);
    assert.ok(dist10.every((d) => d.count >= 1), `Cada domínio de ${code} deve receber ao menos 1 questão`);
  }

  assert.equal(extractExamCode('CompTIA Security+ (SY0-701)'), 'Security+');
  assert.equal(extractExamCode('SY0-701'), 'Security+');
  assert.equal(extractExamCode('CompTIA CySA+ (CS0-003)'), 'CySA+');
  assert.equal(extractExamCode('CS0-003'), 'CySA+');
  assert.equal(extractExamCode('Microsoft SC-200: Security Operations'), 'SC-200');
  assert.equal(extractExamCode('EC-Council C|SA 312-39 v2'), 'C|SA');
});

test('FASE 4: gerador fallback de simulado produz questões situacionais completas com gabarito comentado', () => {
  for (const code of ['SC-200', 'Security+', 'CySA+'] as SupportedExamCode[]) {
    const questions = buildFallbackMockExamQuestions(code, 6, ['Contoso Bank']);
    assert.equal(questions.length, 6);

    for (const q of questions) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
      assert.ok(q.correctReason.length >= 20);
      assert.ok((q.goldenRule ?? '').length >= 10);
      assert.equal(q.distractorAnalysis.length, 3);
      assert.ok(
        q.distractorAnalysis.every((d) => d.optionIndex !== q.correctIndex && d.reason.length > 10),
        'Cada alternativa incorreta precisa de justificativa explícita'
      );
      assert.notEqual(q.scenarioCompany, 'Contoso Bank');
    }
  }
});

test('FASE 4: computeMockExamReport calcula nota por domínio, tempo médio, tendência e próximos 3 tópicos', () => {
  const qs = buildFallbackMockExamQuestions('SC-200', 4, []);
  const pastAttempt: MockExamAttempt = {
    id: 'sim-past-1',
    examCode: 'SC-200',
    subjectId: 'subj-sc200',
    subjectName: 'Microsoft SC-200',
    startedAt: '2026-12-01T10:00:00.000Z',
    completedAt: '2026-12-01T10:08:00.000Z',
    durationLimitSeconds: 600,
    elapsedSeconds: 480,
    totalQuestions: 4,
    correctCount: 2,
    scorePct: 50,
    avgSecondsPerQuestion: 120,
    questions: qs,
    answers: [
      { questionIndex: 0, selectedIndex: qs[0].correctIndex, isCorrect: true, elapsedSeconds: 90 },
      { questionIndex: 1, selectedIndex: qs[1].correctIndex, isCorrect: true, elapsedSeconds: 110 },
      { questionIndex: 2, selectedIndex: (qs[2].correctIndex + 1) % 4, isCorrect: false, rootCause: 'conceito', elapsedSeconds: 140 },
      { questionIndex: 3, selectedIndex: (qs[3].correctIndex + 1) % 4, isCorrect: false, rootCause: 'confusao_servicos', elapsedSeconds: 140 },
    ],
    domainBreakdown: [],
    recommendedNextTopics: [],
  };

  const currentAttempt: MockExamAttempt = {
    ...pastAttempt,
    id: 'sim-curr-2',
    startedAt: '2026-12-03T10:00:00.000Z',
    completedAt: '2026-12-03T10:05:00.000Z',
    elapsedSeconds: 300,
    correctCount: 3,
    scorePct: 75,
    avgSecondsPerQuestion: 75,
    answers: [
      { questionIndex: 0, selectedIndex: qs[0].correctIndex, isCorrect: true, elapsedSeconds: 60 },
      { questionIndex: 1, selectedIndex: qs[1].correctIndex, isCorrect: true, elapsedSeconds: 70 },
      { questionIndex: 2, selectedIndex: qs[2].correctIndex, isCorrect: true, elapsedSeconds: 80 },
      { questionIndex: 3, selectedIndex: (qs[3].correctIndex + 1) % 4, isCorrect: false, rootCause: 'confusao_servicos', elapsedSeconds: 90 },
    ],
  };

  const report = computeMockExamReport({
    attempt: currentAttempt,
    pastAttempts: [pastAttempt],
    topicMastery: [
      {
        id: 'tm-1',
        certCode: 'SC-200',
        subjectId: 'subj-sc200',
        domain: qs[3].domain,
        subtopic: 'KQL Join vs Union',
        attempts: 3,
        correctCount: 1,
        wrongCount: 2,
        doubtCount: 1,
        consecutiveCorrect: 0,
        mastered: false,
        gapWeight: 8,
        lastAttemptAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        rootCauseCounts: { confusao_servicos: 2 },
      },
    ],
  });

  assert.equal(report.scorePct, 75);
  assert.equal(report.correctCount, 3);
  assert.equal(report.avgSecondsPerQuestion, 75);
  assert.equal(report.previousScorePct, 50);
  assert.equal(report.trendDeltaPct, 25);
  assert.equal(report.trendDirection, 'up');
  assert.equal(report.rootCauseCounts.confusao_servicos, 1);
  assert.ok(report.domainBreakdown.length >= 1);
  assert.ok(report.recommendedNextTopics.length >= 2 && report.recommendedNextTopics.length <= 3);
});

test('FASE 4: pares confundíveis curados e causas raiz cobrem toda a trilha', () => {
  for (const code of ALL_EXAMS) {
    const pairs = CURATED_CONFUSABLE_SERVICE_PAIRS[code];
    assert.ok(Array.isArray(pairs) && pairs.length >= 2, `Faltam pares confundíveis em ${code}`);
  }

  const sc200Text = CURATED_CONFUSABLE_SERVICE_PAIRS['SC-200']
    .map((p) => `${p.conceptA} ${p.conceptB}`)
    .join(' ');
  assert.match(sc200Text, /Defender for Endpoint/i);
  assert.match(sc200Text, /Defender for Cloud Apps/i);
  assert.match(sc200Text, /Analytics Rule/i);
  assert.match(sc200Text, /Automation Rule/i);

  assert.deepEqual(Object.keys(ERROR_ROOT_CAUSE_META).sort(), [
    'atencao',
    'conceito',
    'confusao_servicos',
    'pegadinha',
  ]);
});

test('FASE 4: geração 1-clique de flashcards a partir de nota Cornell e erro de simulado', () => {
  const note: StudyNote = {
    id: 'note-1',
    subjectId: 'subj-sc200',
    title: 'Microsoft Sentinel Analytics vs Automation',
    cues: 'Quando usar Analytics Rule?\nDiferença para Automation Rule',
    content:
      'Analytics Rule detecta ameaças via KQL e cria incidentes ou alertas.\n\nAutomation Rule orquestra resposta automática e dispara playbooks quando um incidente é criado.',
    summary: 'Analytics detecta e gera incidente; Automation aplica triagem e dispara playbooks.',
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
  };

  const cornellDrafts = generateFlashcardDraftsFromCornellNote(note, 'SC-200');
  assert.ok(cornellDrafts.length >= 2);
  assert.ok(cornellDrafts.every((d) => d.selected && d.front.length > 10 && d.back.length > 10));

  const q = buildFallbackMockExamQuestions('SC-200', 1)[0];
  const wrongIdx = (q.correctIndex + 1) % 4;
  const examDraft = generateFlashcardDraftFromExamError({
    certCode: 'SC-200',
    question: q,
    chosenIndex: wrongIdx,
    rootCause: 'confusao_servicos',
  });
  assert.equal(examDraft.selected, true);
  assert.match(examDraft.front, /SC-200/);
  assert.match(examDraft.back, /Regra de ouro/i);
  assert.match(examDraft.back, /Confusão entre serviços parecidos/i);
});

test('FASE 4: proteção de nomenclatura Microsoft e sinalização "não verificado" sem fonte oficial', () => {
  const legacyUrlCheck = validateMicrosoftGroundingAndTerminology(
    'Acesse endpoint.microsoft.com e Azure AD no portal securitycenter.windows.com (ref: https://learn.microsoft.com/entra/).',
    { officialSourcesCount: 2 }
  );
  assert.match(legacyUrlCheck.normalizedText, /security\.microsoft\.com/);
  assert.match(legacyUrlCheck.normalizedText, /intune\.microsoft\.com/);
  assert.match(legacyUrlCheck.normalizedText, /Microsoft Entra ID/);
  assert.match(legacyUrlCheck.normalizedText, /https:\/\/learn\.microsoft\.com\/entra\//);
  assert.equal(legacyUrlCheck.groundingStatus, 'verified');

  const noSourcesCheck = validateMicrosoftGroundingAndTerminology(
    'Use Microsoft Sentinel com Microsoft Defender XDR.',
    { officialSourcesCount: 0 }
  );
  assert.equal(noSourcesCheck.groundingStatus, 'unverified');
  assert.match(noSourcesCheck.unverifiedWarning ?? '', /não verificado/i);

  const inventedSkuCheck = validateMicrosoftGroundingAndTerminology(
    'Contrate a licença Microsoft 365 E9 e abra fakeportal.microsoft.com.',
    { officialSourcesCount: 1 }
  );
  assert.equal(inventedSkuCheck.groundingStatus, 'unverified');
  assert.ok(inventedSkuCheck.suspectTerms.length >= 2);
});

test('FASE 4: migração v2 -> v3 idempotente com snapshot e merge LWW de mockExamAttempts', () => {
  const store = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  const seed = createSeedState();
  const legacyV2 = {
    ...seed,
    schemaVersion: 2,
  };
  delete (legacyV2 as Record<string, unknown>).mockExamAttempts;

  const first = migrateStudyState(legacyV2, { storage });
  assert.equal(first.migrated, true);
  assert.equal(first.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);
  assert.ok(Array.isArray(first.state.mockExamAttempts));
  assert.ok(store.has(PRE_V3_MIGRATION_SNAPSHOT_KEY));

  const second = migrateStudyState(first.state, { storage });
  assert.equal(second.migrated, false);
  assert.equal(second.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);

  const q = buildFallbackMockExamQuestions('SC-200', 1)[0];
  const attemptA: MockExamAttempt = {
    id: 'att-a',
    examCode: 'SC-200',
    subjectId: seed.subjects[0]?.id ?? 'subj-sc200',
    subjectName: seed.subjects[0]?.name ?? 'Microsoft SC-200',
    startedAt: '2026-12-03T08:00:00.000Z',
    completedAt: '2026-12-03T08:10:00.000Z',
    updatedAt: '2026-12-03T08:10:00.000Z',
    durationLimitSeconds: 600,
    elapsedSeconds: 300,
    totalQuestions: 1,
    correctCount: 1,
    scorePct: 100,
    avgSecondsPerQuestion: 300,
    questions: [q],
    answers: [{ questionIndex: 0, selectedIndex: q.correctIndex, isCorrect: true, elapsedSeconds: 300 }],
    domainBreakdown: [],
    recommendedNextTopics: [],
  };
  const attemptB: MockExamAttempt = {
    ...attemptA,
    id: 'att-b',
    completedAt: '2026-12-03T09:10:00.000Z',
    updatedAt: '2026-12-03T09:10:00.000Z',
  };

  const localPayload: CloudBackupPayload = attachBackupChecksum({
    ...first.state,
    mockExamAttempts: [attemptA],
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: '2026-12-03T08:15:00.000Z',
    tutorTarget: DEFAULT_TARGET,
  });

  const remotePayload: CloudBackupPayload = attachBackupChecksum({
    ...first.state,
    mockExamAttempts: [attemptB],
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: '2026-12-03T09:15:00.000Z',
    tutorTarget: DEFAULT_TARGET,
  });

  const { merged } = mergeCloudBackupsLww(localPayload, remotePayload);
  assert.equal(merged.mockExamAttempts?.length, 2);
});

test('FASE 4: TutorMockExamBodySchema valida requisição de simulado e TopicMasteryRecord do frontend', () => {
  const validMockBody = TutorMockExamBodySchema.safeParse({
    examCode: 'SC-200',
    questionCount: 10,
    subjectId: 'subj-1',
    subjectName: 'Microsoft SC-200',
    tutorTarget: DEFAULT_TARGET,
    topicMasteryContext: [
      {
        id: 'tm-1',
        certCode: 'SC-200',
        subjectId: 'subj-1',
        domain: 'Mitigate threats',
        subtopic: 'KQL',
        attempts: 2,
        correctCount: 1,
        wrongCount: 1,
        doubtCount: 0,
        consecutiveCorrect: 0,
        mastered: false,
        gapWeight: 5,
        lastAttemptAt: '2026-12-03T10:00:00.000Z',
        lastCompanyUsed: 'Fabrikam',
        rootCauseCounts: { conceito: 1 },
        updatedAt: '2026-12-03T10:00:00.000Z',
      },
    ],
  });
  assert.equal(validMockBody.success, true);

  const invalidMockBody = TutorMockExamBodySchema.safeParse({
    tutorTarget: DEFAULT_TARGET,
    questionCount: 25,
  });
  assert.equal(invalidMockBody.success, false);
});
