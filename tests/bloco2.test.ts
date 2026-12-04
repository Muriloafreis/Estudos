import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXAM_BLUEPRINTS,
  buildAdaptiveQuestionPlan,
  buildWeightedBlueprintSubtopicPool,
  extractExamCode,
  formatAdaptivePlanForPrompt,
  getBlueprintCoverage,
  resolveAdaptiveCertKey,
} from '../src/utils/adaptiveStudy.ts';
import {
  buildFollowUpScenarioPrompt,
  buildPostErrorFlashcard,
  buildPostErrorRemediationBundle,
} from '../src/utils/postErrorRemediation.ts';
import { findMatchingOfficialDocs } from '../src/data/officialDocs.ts';

test('blueprints: SC-200 e C|SA (312-39 v2) possuem pesos somando 100% e extração exata', () => {
  const sc200 = EXAM_BLUEPRINTS['SC-200'];
  const csa = EXAM_BLUEPRINTS['C|SA'];

  assert.equal(sc200.domains.length, 4);
  assert.equal(
    sc200.domains.reduce((sum, d) => sum + d.weightPct, 0),
    100
  );

  assert.equal(csa.domains.length, 6);
  assert.equal(
    csa.domains.reduce((sum, d) => sum + d.weightPct, 0),
    100
  );

  assert.equal(extractExamCode('EC-Council C|SA (312-39 v2)'), 'C|SA');
  assert.equal(extractExamCode('Certified SOC Analyst 312-39'), 'C|SA');
  assert.equal(extractExamCode('1. Analista de Operações de Segurança (Microsoft SC-200)'), 'SC-200');
  assert.equal(resolveAdaptiveCertKey({ certName: 'EC-Council C|SA (312-39 v2)' }), 'C|SA');
});

test('blueprints: pool ponderado favorece domínios de maior peso oficial', () => {
  const csaPool = buildWeightedBlueprintSubtopicPool(EXAM_BLUEPRINTS['C|SA'].domains, 0);
  const counts = new Map<string, number>();
  for (const item of csaPool) {
    counts.set(item.domain, (counts.get(item.domain) ?? 0) + 1);
  }

  // Domínios de 20% devem ter mais slots (2) do que domínio de 10% (1)
  assert.equal(counts.get('Incident Detection with SIEM'), 2);
  assert.equal(counts.get('Enhanced Incident Detection with Threat Intelligence'), 1);
});

test('adaptivePlan: aplica 70/30 e empresas distintas para C|SA e SC-200', () => {
  const csaPlan = buildAdaptiveQuestionPlan({
    certKey: 'C|SA',
    subjectId: 'subj-csa',
    subjectName: 'EC-Council C|SA (312-39 v2)',
    questionCount: 4,
    topicMastery: [
      {
        id: 'tm-1',
        certCode: 'C|SA',
        subjectId: 'subj-csa',
        domain: 'Incidents, Events, and Logging',
        subtopic: 'Windows Event ID 4624 vs 4625 vs 4648',
        attempts: 2,
        correctCount: 0,
        wrongCount: 2,
        doubtCount: 0,
        consecutiveCorrect: 0,
        gapWeight: 8,
        mastered: false,
        lastAttemptAt: '2026-11-28T00:00:00.000Z',
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    ],
  });

  assert.equal(csaPlan.examCode, 'C|SA');
  assert.equal(csaPlan.slots.length, 4);
  assert.equal(csaPlan.slots.filter((s) => s.focusType === 'gap').length, 3);
  assert.equal(csaPlan.slots.filter((s) => s.focusType === 'domain_review').length, 1);

  const companies = new Set(csaPlan.slots.map((s) => s.preferredCompany));
  assert.equal(companies.size, 4);
  assert.ok(EXAM_BLUEPRINTS['C|SA'].fictitiousCompanies.includes(csaPlan.slots[0].preferredCompany));

  const promptText = formatAdaptivePlanForPrompt(csaPlan);
  assert.ok(promptText.includes('EC-Council Certified SOC Analyst'));
  assert.ok(promptText.includes('Incident Detection with SIEM (20%)'));
});

test('blueprintCoverage: agrega acertos e gaps ativos por domínio do blueprint', () => {
  const cov = getBlueprintCoverage({
    certKey: 'SC-200',
    subjectId: 'subj-sc200',
    topicMastery: [
      {
        id: 'tm-sc-1',
        certCode: 'SC-200',
        subjectId: 'subj-sc200',
        domain: 'Investigação e Contenção no Portal Unificado Defender XDR',
        subtopic: 'Contenção de credenciais: revogação de sessões/refresh tokens vs redefinição simples de senha',
        attempts: 3,
        correctCount: 2,
        wrongCount: 1,
        doubtCount: 0,
        consecutiveCorrect: 1,
        gapWeight: 4,
        mastered: false,
        lastAttemptAt: '2026-11-28T00:00:00.000Z',
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    ],
  });

  assert.equal(cov.blueprint?.code, 'SC-200');
  const defenderDomain = cov.domains.find((d) =>
    d.domain.includes('Defender XDR')
  );
  assert.ok(defenderDomain);
  assert.equal(defenderDomain.attempts, 3);
  assert.equal(defenderDomain.correctCount, 2);
  assert.equal(defenderDomain.wrongCount, 1);
  assert.equal(defenderDomain.activeGaps, 1);
  assert.equal(defenderDomain.accuracyPct, 67);
});

test('postErrorRemediation: gera flashcard, lousa no caderno e prompt de variação em 1 clique', () => {
  const q = {
    question:
      'Na Vanguard FinTech, o SIEM disparou sequência de Event ID 4625 seguido de 4624 (Logon Type 10) e Event ID 4698. Qual a primeira ação de contenção?',
    options: [
      'Formatar imediatamente a estação de trabalho',
      'Isolar o host no EDR, revogar sessões da conta suspeita e preservar memória RAM antes de erradicar',
      'Desativar a regra SIEM para reduzir alertas',
      'Reiniciar o controlador de domínio',
    ],
    correctIndex: 1,
    explanation: 'Contenção isolando host e preservando RAM antes de erradicação.',
    domain: 'Incident Response',
    subtopic: 'Ordem de volatilidade e contenção L1→L2',
    scenarioCompany: 'Vanguard FinTech',
    correctReason: 'Isolar via EDR contém movimentação lateral preservando RAM.',
    distractorAnalysis: [
      { optionIndex: 0, reason: 'Formatar destrói evidência volátil.' },
      { optionIndex: 2, reason: 'Silencia detecção legítima.' },
      { optionIndex: 3, reason: 'Causa indisponibilidade e limpa memória RAM.' },
    ],
    goldenRule: 'Sempre contenha preservando evidência volátil antes de reiniciar ou formatar.',
  };

  const fc = buildPostErrorFlashcard({
    certKey: 'C|SA',
    question: q,
    chosenOptionIndex: 0,
  });
  assert.ok(fc.front.startsWith('[C|SA · Ordem de volatilidade'));
  assert.ok(fc.back.includes('Por que evitei (A — Formatar'));
  assert.ok(fc.back.includes('Regra de Ouro:'));

  const bundle = buildPostErrorRemediationBundle({
    certKey: 'C|SA',
    subjectId: 'subj-csa',
    subjectName: 'EC-Council C|SA (312-39 v2)',
    question: q,
    chosenOptionIndex: 0,
  });
  assert.equal(bundle.chalkboardDraft.origin, 'revisao');
  assert.equal(bundle.chalkboardDraft.comparisons.length, 3);
  assert.ok(bundle.chalkboardDraft.title.includes('Ordem de volatilidade'));

  const followUp = buildFollowUpScenarioPrompt({
    question: q,
    chosenIndex: 0,
    isCorrect: false,
  });
  assert.ok(followUp.includes('diferente de Vanguard FinTech'));
  assert.ok(followUp.includes('Ordem de volatilidade'));
});

test('officialDocs: cataloga e localiza documentação oficial C|SA (312-39 v2)', () => {
  const docs = findMatchingOfficialDocs({
    subjectName: 'EC-Council C|SA (312-39 v2)',
    topic: 'Windows Event ID 4624 SIEM STIX TAXII',
  });
  assert.ok(docs.some((d) => d.id === 'ec-council-csa'));
});
