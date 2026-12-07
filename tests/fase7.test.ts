import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createApiAuthMiddleware, type AuthenticatedRequest } from '../server/authMiddleware';
import { AiJobStore } from '../server/aiJobs';
import { createUserRateLimiters } from '../server/rateLimiters';
import { JobIdParamSchema } from '../server/requestSchemas';
import type { Flashcard, MockExamAttempt, MockExamQuestion } from '../src/types/study';
import {
  buildBlueprintExamDistribution,
  computeMockExamReport,
  EXAM_BLUEPRINTS,
  type SupportedExamCode,
} from '../src/utils/adaptiveStudy';
import { calculateNextReview, isCardDue, previewIntervalLabel } from '../src/utils/sm2';
import {
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
  PRE_MIGRATION_SNAPSHOT_KEY,
  PRE_V2_MIGRATION_SNAPSHOT_KEY,
  PRE_V3_MIGRATION_SNAPSHOT_KEY,
  PRE_V4_MIGRATION_SNAPSHOT_KEY,
  safeWriteLocalStorage,
  TUTOR_EXPLANATIONS_CACHE_KEY,
  type StorageLike,
} from '../src/utils/storageMigration';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

function createMemoryStorage(maxBytes = Infinity): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  const totalBytes = () => {
    let sum = 0;
    for (const [k, v] of store.entries()) sum += k.length + v.length;
    return sum;
  };
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      const prevLen = store.has(key) ? key.length + (store.get(key)?.length ?? 0) : 0;
      const nextTotal = totalBytes() - prevLen + key.length + value.length;
      if (nextTotal > maxBytes) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Autorização por uid nos jobs (unit + HTTP end-to-end)
// ---------------------------------------------------------------------------
test('FASE 7 - Autorização por uid nos jobs: isola leitura/cancelamento por ownerUid e bloqueia acessos não autenticados', async () => {
  const jobStore = new AiJobStore(10 * 60 * 1000);
  const app = express();
  app.use(express.json());

  const authMiddleware = createApiAuthMiddleware(async (token) => {
    if (token === 'token-alice') return { uid: 'uid-alice', email: 'alice@example.com' };
    if (token === 'token-bob') return { uid: 'uid-bob', email: 'bob@example.com' };
    throw new Error('Invalid token');
  });

  app.use('/api', authMiddleware);

  app.post('/api/ai-jobs', (req, res) => {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const job = jobStore.createRetryJob({
      ownerUid: uid,
      kind: 'tutor_mock_exam',
      requestedWaitSeconds: 60,
      onTrigger: async () => undefined,
    });
    res.status(202).json({ jobId: job.id, status: job.status });
  });

  app.get('/api/ai-jobs/:jobId', (req, res) => {
    const parsed = JobIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: 'ID de job inválido.' });
      return;
    }
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const job = jobStore.getForUser(parsed.data.jobId, uid);
    if (!job) {
      res.status(404).json({ error: 'Job não encontrado.' });
      return;
    }
    res.json({ id: job.id, status: job.status, kind: job.kind });
  });

  app.delete('/api/ai-jobs/:jobId', (req, res) => {
    const parsed = JobIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: 'ID de job inválido.' });
      return;
    }
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const deleted = jobStore.deleteForUser(parsed.data.jobId, uid);
    if (!deleted) {
      res.status(404).json({ error: 'Job não encontrado.' });
      return;
    }
    res.json({ deleted: true });
  });

  try {
    await withServer(app, async (baseUrl) => {
      // Sem token -> 401
      const unauth = await fetch(`${baseUrl}/api/ai-jobs`, { method: 'POST' });
      assert.equal(unauth.status, 401);

      // Token inválido -> 401
      const badToken = await fetch(`${baseUrl}/api/ai-jobs`, {
        method: 'POST',
        headers: { Authorization: 'Bearer invalid-token' },
      });
      assert.equal(badToken.status, 401);

      // Alice cria job -> 202
      const createRes = await fetch(`${baseUrl}/api/ai-jobs`, {
        method: 'POST',
        headers: { Authorization: 'Bearer token-alice' },
      });
      assert.equal(createRes.status, 202);
      const { jobId } = (await createRes.json()) as { jobId: string };
      assert.ok(jobId);

      // Alice lê o próprio job -> 200
      const aliceRead = await fetch(`${baseUrl}/api/ai-jobs/${jobId}`, {
        headers: { Authorization: 'Bearer token-alice' },
      });
      assert.equal(aliceRead.status, 200);
      const alicePayload = (await aliceRead.json()) as { id: string; kind: string };
      assert.equal(alicePayload.id, jobId);
      assert.equal(alicePayload.kind, 'tutor_mock_exam');

      // Bob tenta ler o job da Alice -> 404 (isolamento estrito por uid)
      const bobRead = await fetch(`${baseUrl}/api/ai-jobs/${jobId}`, {
        headers: { Authorization: 'Bearer token-bob' },
      });
      assert.equal(bobRead.status, 404);

      // Bob tenta cancelar o job da Alice -> 404
      const bobDelete = await fetch(`${baseUrl}/api/ai-jobs/${jobId}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-bob' },
      });
      assert.equal(bobDelete.status, 404);

      // UUID malformado -> 400
      const badId = await fetch(`${baseUrl}/api/ai-jobs/not-a-uuid`, {
        headers: { Authorization: 'Bearer token-alice' },
      });
      assert.equal(badId.status, 400);

      // Alice cancela o próprio job -> 200 e depois 404
      const aliceDelete = await fetch(`${baseUrl}/api/ai-jobs/${jobId}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-alice' },
      });
      assert.equal(aliceDelete.status, 200);

      const afterDelete = await fetch(`${baseUrl}/api/ai-jobs/${jobId}`, {
        headers: { Authorization: 'Bearer token-alice' },
      });
      assert.equal(afterDelete.status, 404);
    });

    // Expiração por TTL remove acesso até do próprio dono
    const now = 1_700_000_000_000;
    const expiringJob = jobStore.createRetryJob({
      ownerUid: 'uid-alice',
      kind: 'tutor_chat',
      requestedWaitSeconds: 60,
      onTrigger: async () => undefined,
      now,
    });
    assert.ok(jobStore.getForUser(expiringJob.id, 'uid-alice', now + 1000));
    assert.equal(jobStore.getForUser(expiringJob.id, 'uid-alice', expiringJob.expiresAtMs + 1), null);
  } finally {
    jobStore.clearAll();
  }
});

// ---------------------------------------------------------------------------
// 2. Rate limit por uid e separação de buckets (IA vs API geral)
// ---------------------------------------------------------------------------
test('FASE 7 - Rate limit: isola contadores por uid, retorna Retry-After em 429 e separa buckets IA/API', async () => {
  const { aiRateLimiter, generalApiRateLimiter } = createUserRateLimiters({
    aiWindowMs: 60_000,
    aiMaxRequests: 2,
    generalWindowMs: 60_000,
    generalMaxRequests: 3,
  });

  const app = express();
  app.use((req, _res, next) => {
    const uidHeader = req.headers['x-test-uid'];
    if (typeof uidHeader === 'string' && uidHeader.trim()) {
      (req as AuthenticatedRequest).authUser = { uid: uidHeader.trim() };
    }
    next();
  });

  app.get('/api/ai/mock', aiRateLimiter, (_req, res) => {
    res.json({ ok: true, bucket: 'ai' });
  });
  app.get('/api/general/ping', generalApiRateLimiter, (_req, res) => {
    res.json({ ok: true, bucket: 'general' });
  });

  await withServer(app, async (baseUrl) => {
    // Alice faz 2 chamadas de IA (permitidas) e a 3ª retorna 429
    const r1 = await fetch(`${baseUrl}/api/ai/mock`, { headers: { 'x-test-uid': 'uid-alice' } });
    const r2 = await fetch(`${baseUrl}/api/ai/mock`, { headers: { 'x-test-uid': 'uid-alice' } });
    const r3 = await fetch(`${baseUrl}/api/ai/mock`, { headers: { 'x-test-uid': 'uid-alice' } });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    const retryAfterHeader = Number(r3.headers.get('retry-after'));
    assert.ok(Number.isFinite(retryAfterHeader) && retryAfterHeader >= 1);
    const body3 = (await r3.json()) as { retryAfterSeconds: number; error: string };
    assert.ok(body3.retryAfterSeconds >= 1);
    assert.match(body3.error, /Limite de requisições/i);

    // Bob no mesmo IP (127.0.0.1) continua com quota cheia -> 200
    const bobRes = await fetch(`${baseUrl}/api/ai/mock`, { headers: { 'x-test-uid': 'uid-bob' } });
    assert.equal(bobRes.status, 200);

    // Bucket geral da Alice continua disponível mesmo após estourar o bucket de IA
    const aliceGeneral = await fetch(`${baseUrl}/api/general/ping`, {
      headers: { 'x-test-uid': 'uid-alice' },
    });
    assert.equal(aliceGeneral.status, 200);
  });
});

// ---------------------------------------------------------------------------
// 3. Migrações de storage (v0/v1 -> v4, snapshots, normalização e quota cheia)
// ---------------------------------------------------------------------------
test('FASE 7 - Migrações de storage: encadeia v1->v4 preservando snapshots, docs legados, idempotência e quota', () => {
  const mem = createMemoryStorage();

  const legacyV0Raw = {
    subjects: [{ id: 's1', name: 'SC-200', color: '#1D4ED8' }],
    decks: [{ id: 'd1', subjectId: 's1', title: 'KQL' }],
    cards: [
      {
        id: 'c1',
        deckId: 'd1',
        front: 'O que faz summarize?',
        back: 'Agrega linhas em KQL.',
        intervalDays: 1,
        easeFactor: 2.5,
        repetitions: 1,
        nextReviewAt: '2026-12-01T06:00:00.000Z',
        createdAt: '2026-11-20T10:00:00.000Z',
      },
    ],
    notes: [],
    tasks: [],
    sessions: [],
    inactivityConfig: {
      enabled: true,
      nightShift12x36Enabled: true,
      shiftAnchorDate: '2026-12-01',
      shiftStartHour: 99, // inválido -> deve ser normalizado/clamped
      shiftEndHour: -5,
    },
    settings: {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      dailyGoalMinutes: 90,
      theme: 'light',
      soundEnabled: true,
    },
  };

  const first = migrateStudyState(legacyV0Raw, {
    storage: mem,
    legacyCustomDocs: [
      {
        id: 'doc-legacy-1',
        subjectId: 's1',
        title: 'Microsoft Learn Sentinel',
        url: 'https://learn.microsoft.com/azure/sentinel/',
        addedAt: '2026-11-10T10:00:00.000Z',
      },
    ],
  });

  assert.equal(first.migrated, true);
  assert.equal(first.snapshotSaved, true);
  assert.equal(first.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);
  assert.equal(first.state.customOfficialDocs?.length, 1);
  assert.equal(first.state.customOfficialDocs?.[0].id, 'doc-legacy-1');
  assert.ok(first.state.subjects[0].updatedAt);
  assert.ok(first.state.cards[0].updatedAt);
  assert.ok(Array.isArray(first.state.mockExamAttempts));
  assert.equal(first.state.inactivityConfig?.emailOptIn, false);
  assert.ok(
    (first.state.inactivityConfig?.shiftStartHour ?? 0) >= 0 &&
      (first.state.inactivityConfig?.shiftStartHour ?? 0) <= 23
  );

  // Snapshot de segurança salvo para a versão de origem (v0 -> pre_v1) e cobertura de v1/v2/v3
  assert.ok(mem.getItem(PRE_MIGRATION_SNAPSHOT_KEY));
  migrateStudyState({ ...legacyV0Raw, schemaVersion: 1 }, { storage: mem });
  assert.ok(mem.getItem(PRE_V2_MIGRATION_SNAPSHOT_KEY));
  migrateStudyState({ ...legacyV0Raw, schemaVersion: 2 }, { storage: mem });
  assert.ok(mem.getItem(PRE_V3_MIGRATION_SNAPSHOT_KEY));
  migrateStudyState({ ...legacyV0Raw, schemaVersion: 3 }, { storage: mem });
  assert.ok(mem.getItem(PRE_V4_MIGRATION_SNAPSHOT_KEY));

  // Idempotência: segunda execução não altera estado nem marca migrated=true
  const second = migrateStudyState(first.state, { storage: mem });
  assert.equal(second.migrated, false);
  assert.deepEqual(second.state, first.state);

  // Quota cheia: compacta cache do tutor sem apagar estado principal
  const tightMem = createMemoryStorage(2200);
  tightMem.setItem('caderno_study_workspace_v1', JSON.stringify({ ok: true }));
  tightMem.setItem(
    TUTOR_EXPLANATIONS_CACHE_KEY,
    JSON.stringify({
      sub1: [
        { id: '1', generatedAt: '2026-11-01T00:00:00Z', overview: 'x'.repeat(700) },
        { id: '2', generatedAt: '2026-11-02T00:00:00Z', overview: 'y'.repeat(700) },
      ],
    })
  );

  const writeRes = safeWriteLocalStorage(
    'caderno_study_workspace_v1',
    JSON.stringify({ ok: true, notes: 'z'.repeat(900) }),
    tightMem
  );
  assert.equal(writeRes.ok, true);
  if (writeRes.ok) {
    assert.equal(writeRes.compacted, true);
    assert.ok((writeRes.freedBytes ?? 0) > 0);
  }
  assert.ok(tightMem.getItem('caderno_study_workspace_v1')?.includes('zzzz'));
});

// ---------------------------------------------------------------------------
// 4. SM-2 (repetição espaçada completa)
// ---------------------------------------------------------------------------
test('FASE 7 - SM-2: calcula intervalos, easeFactor (piso 1.3 e teto 2.8), isCardDue, labels e imutabilidade', () => {
  const baseNow = new Date('2026-12-07T14:00:00.000Z');
  const card: Flashcard = {
    id: 'fc-1',
    deckId: 'dk-1',
    front: 'Diferença entre Analytics Rule e Automation Rule no Sentinel',
    back: 'Analytics Rule detecta e gera alertas/incidentes; Automation Rule faz triagem/orquestração.',
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    nextReviewAt: '2026-12-07T14:00:00.000Z',
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  // isCardDue fronteiras
  assert.equal(isCardDue(card, baseNow), true);
  assert.equal(isCardDue(card, new Date('2026-12-07T13:59:59.000Z')), false);
  assert.equal(isCardDue(card, new Date('2026-12-07T14:00:01.000Z')), true);

  // Progressão GOOD: rep 0 -> 1d, rep 1 -> 3d, rep 2 -> round(3 * 2.5) = 8d
  const g1 = calculateNextReview(card, 'good', baseNow);
  assert.equal(g1.repetitions, 1);
  assert.equal(g1.intervalDays, 1);
  assert.equal(g1.easeFactor, 2.5);
  assert.equal(card.repetitions, 0, 'Original card deve permanecer imutável');

  const g2 = calculateNextReview(g1, 'good', baseNow);
  assert.equal(g2.repetitions, 2);
  assert.equal(g2.intervalDays, 3);

  const g3 = calculateNextReview(g2, 'good', baseNow);
  assert.equal(g3.repetitions, 3);
  assert.equal(g3.intervalDays, 8);

  // Progressão EASY: rep 0 -> 3d, rep 1 -> 6d, rep 2 -> round(6 * ease * 1.3), teto ease = 2.8
  const e1 = calculateNextReview(card, 'easy', baseNow);
  assert.equal(e1.intervalDays, 3);
  assert.equal(e1.easeFactor, 2.65);

  const e2 = calculateNextReview(e1, 'easy', baseNow);
  assert.equal(e2.intervalDays, 6);
  assert.equal(e2.easeFactor, 2.8);

  const e3 = calculateNextReview(e2, 'easy', baseNow);
  assert.equal(e3.easeFactor, 2.8, 'Ease factor não deve ultrapassar teto 2.8');
  assert.equal(e3.intervalDays, Math.round(6 * 2.8 * 1.3));

  // HARD: reseta repetições, agenda +10 min e respeita piso 1.3
  const h1 = calculateNextReview(g3, 'hard', baseNow);
  assert.equal(h1.repetitions, 0);
  assert.equal(h1.intervalDays, 0);
  assert.equal(h1.easeFactor, 2.3);
  assert.equal(
    new Date(h1.nextReviewAt).getTime() - baseNow.getTime(),
    10 * 60 * 1000
  );

  let floorCard = h1;
  for (let i = 0; i < 10; i++) {
    floorCard = calculateNextReview(floorCard, 'hard', baseNow);
  }
  assert.equal(floorCard.easeFactor, 1.3, 'Ease factor não deve cair abaixo do piso 1.3');

  // Labels de prévia
  assert.equal(previewIntervalLabel(card, 'hard'), '10 min');
  assert.equal(previewIntervalLabel(card, 'good'), '1 dia');
  assert.equal(previewIntervalLabel(card, 'easy'), '3 dias');
});

// ---------------------------------------------------------------------------
// 5. Cálculo de domínio por simulado (distribuição, acurácia, tendência e prioridades)
// ---------------------------------------------------------------------------
test('FASE 7 - Cálculo de domínio por simulado: distribuição ponderada, acurácia por domínio, tendência e top 3 tópicos', () => {
  // Distribuição exata para múltiplos tamanhos de simulado
  const examsToCheck: SupportedExamCode[] = [
    'SC-200',
    'SC-300',
    'AZ-500',
    'SC-401',
    'SC-100',
    'AZ-900',
    'Security+',
    'CySA+',
  ];
  for (const exam of examsToCheck) {
    for (const total of [4, 8, 12, 20]) {
      const dist = buildBlueprintExamDistribution(exam, total);
      const sum = dist.reduce((acc, item) => acc + item.count, 0);
      assert.equal(sum, total, `${exam} (${total}q) deve somar exatamente ${total}`);
      if (total >= EXAM_BLUEPRINTS[exam].domains.length) {
        assert.ok(dist.every((d) => d.count >= 1), `${exam} deve cobrir todos os domínios`);
      }
    }
  }

  const sc200Domains = EXAM_BLUEPRINTS['SC-200'].domains;
  const d0 = sc200Domains[0].domain; // 25%
  const d1 = sc200Domains[1].domain; // 30%
  const d2 = sc200Domains[2].domain; // 25%
  const d3 = sc200Domains[3].domain; // 20%

  const makeQ = (id: string, domain: string, subtopic: string): MockExamQuestion => ({
    id,
    question: `Questão ${id} sobre ${subtopic}`,
    options: ['A', 'B', 'C', 'D'],
    correctIndex: 0,
    explanation: 'Explicação oficial',
    domain,
    subtopic,
    correctReason: 'A atende ao requisito.',
    distractorAnalysis: [
      { optionIndex: 1, reason: 'Incorreta B' },
      { optionIndex: 2, reason: 'Incorreta C' },
      { optionIndex: 3, reason: 'Incorreta D' },
    ],
  });

  const currentAttempt: MockExamAttempt = {
    id: 'att-current',
    examCode: 'SC-200',
    subjectId: 'subj-sc200',
    subjectName: 'SC-200',
    startedAt: '2026-12-07T10:00:00.000Z',
    completedAt: '2026-12-07T10:10:00.000Z',
    durationLimitSeconds: 1200,
    elapsedSeconds: 400,
    totalQuestions: 6,
    correctCount: 4,
    scorePct: 67,
    avgSecondsPerQuestion: 67,
    questions: [
      makeQ('q1', d0, 'Custos _IsBillable no Sentinel'),
      makeQ('q2', d0, 'DCR e Basic Logs'),
      makeQ('q3', d1, 'Revogação de refresh tokens no Defender XDR'),
      makeQ('q4', d1, 'ZAP no Defender for Office 365'),
      makeQ('q5', d2, 'Analytics Rule vs Automation Rule'),
      makeQ('q6', d3, 'Otimização de queries KQL'),
    ],
    answers: [
      { questionIndex: 0, selectedIndex: 0, isCorrect: true, elapsedSeconds: 50 },
      { questionIndex: 1, selectedIndex: 0, isCorrect: true, elapsedSeconds: 70 },
      {
        questionIndex: 2,
        selectedIndex: 1,
        isCorrect: false,
        elapsedSeconds: 90,
        rootCause: 'confusao_servicos',
      },
      {
        questionIndex: 3,
        selectedIndex: 2,
        isCorrect: false,
        elapsedSeconds: 80,
        rootCause: 'pegadinha',
      },
      { questionIndex: 4, selectedIndex: 0, isCorrect: true, elapsedSeconds: 60 },
      { questionIndex: 5, selectedIndex: 0, isCorrect: true, elapsedSeconds: 50, withDoubt: true },
    ],
    domainBreakdown: [],
    recommendedNextTopics: [],
  };

  const pastSc200: MockExamAttempt = {
    ...currentAttempt,
    id: 'att-past-sc200',
    completedAt: '2026-12-03T10:00:00.000Z',
    scorePct: 50,
    correctCount: 3,
  };
  const unrelatedAz500: MockExamAttempt = {
    ...currentAttempt,
    id: 'att-other-az500',
    examCode: 'AZ-500',
    completedAt: '2026-12-05T10:00:00.000Z',
    scorePct: 95,
  };

  const report = computeMockExamReport({
    attempt: currentAttempt,
    pastAttempts: [pastSc200, unrelatedAz500],
  });

  // Acurácia geral e tempo médio exato: (50+70+90+80+60+50)/6 = 400/6 = 67s
  assert.equal(report.correctCount, 4);
  assert.equal(report.totalQuestions, 6);
  assert.equal(report.scorePct, 67);
  assert.equal(report.avgSecondsPerQuestion, 67);

  // Tendência deve comparar apenas com histórico do mesmo exame (SC-200: 67 - 50 = +17)
  assert.equal(report.previousScorePct, 50);
  assert.equal(report.trendDeltaPct, 17);

  // Domínio d0 = 2/2 (100%), d1 = 0/2 (0%), d2 = 1/1 (100%), d3 = 1/1 (100%)
  const domByName = new Map(report.domainBreakdown.map((d) => [d.domain, d]));
  assert.equal(domByName.get(d0)?.accuracyPct, 100);
  assert.equal(domByName.get(d1)?.accuracyPct, 0);
  assert.equal(domByName.get(d2)?.accuracyPct, 100);
  assert.equal(domByName.get(d3)?.accuracyPct, 100);

  // Causas raiz contabilizadas
  assert.equal(report.rootCauseCounts.confusao_servicos, 1);
  assert.equal(report.rootCauseCounts.pegadinha, 1);

  // Top 3 recomendações devem priorizar os 2 erros do domínio d1 (peso 30%) antes da dúvida em d3
  assert.equal(report.recommendedNextTopics.length, 3);
  assert.equal(report.recommendedNextTopics[0].domain, d1);
  assert.equal(report.recommendedNextTopics[1].domain, d1);
  assert.equal(report.recommendedNextTopics[2].domain, d3);
});
