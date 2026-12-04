import type { MockExamQuestion } from '../src/types/study.ts';
import {
  buildBlueprintExamDistribution,
  CURATED_CONFUSABLE_SERVICE_PAIRS,
  EXAM_BLUEPRINTS,
  type SupportedExamCode,
} from '../src/utils/adaptiveStudy.ts';

export function buildFallbackMockExamQuestions(
  examCode: SupportedExamCode,
  questionCount: number,
  recentCompanies: string[] = []
): MockExamQuestion[] {
  const blueprint = EXAM_BLUEPRINTS[examCode];
  const distribution = buildBlueprintExamDistribution(examCode, questionCount);
  const confusablePairs = CURATED_CONFUSABLE_SERVICE_PAIRS[examCode] ?? [];
  const companyPool = blueprint.fictitiousCompanies;
  const recentSet = new Set(recentCompanies.map((c) => c.trim().toLowerCase()));

  const result: MockExamQuestion[] = [];
  let globalIdx = 0;

  for (const alloc of distribution) {
    for (let j = 0; j < alloc.count; j++) {
      const subtopic = alloc.subtopics[j % alloc.subtopics.length] ?? alloc.domain;
      const company =
        companyPool.find((c) => !recentSet.has(c.toLowerCase())) ??
        companyPool[globalIdx % companyPool.length];
      recentSet.add(company.toLowerCase());

      const pair = confusablePairs[globalIdx % Math.max(1, confusablePairs.length)];
      const correctIndex = globalIdx % 4;

      const correctOptionText = pair
        ? `Aplicar exatamente o recurso nativo indicado para o cenário (${pair.conceptA}), validando a regra oficial do domínio "${alloc.domain}" sem desativar controles preventivos.`
        : `Priorizar a mitigação oficial prevista em ${blueprint.officialTitle} para "${subtopic}", preservando evidências e menor privilégio.`;

      const wrongOptionA = pair
        ? `Substituir por ${pair.conceptB} imediatamente sem avaliar o escopo real do incidente ou a diferença de plano de controle.`
        : `Aplicar solução paliativa manual fora do escopo nativo antes de conter a exposição no domínio "${alloc.domain}".`;

      const wrongOptionB =
        'Desabilitar temporariamente a regra de monitoramento/política para silenciar alertas enquanto o time coleta logs manualmente por 7 dias.';

      const wrongOptionC =
        'Redefinir apenas a senha do usuário ou reiniciar o servidor afetado imediatamente sem revogar sessões ativas nem preservar telemetria.';

      const distractorReasons = [
        pair
          ? `Incorreta porque ${pair.conceptB} atende a outro escopo: ${pair.difference}`
          : 'Incorreta porque contorna o fluxo oficial do blueprint e aumenta risco operacional e custo de manutenção.',
        'Incorreta porque desabilitar detecções ou políticas cria ponto cego grave e viola boas práticas de resposta e governança.',
        'Incorreta porque reiniciar o ativo ou trocar apenas a senha mantém tokens/sessões válidas ou destrói evidências voláteis críticas.',
      ];

      const options: string[] = ['', '', '', ''];
      const wrongTexts = [wrongOptionA, wrongOptionB, wrongOptionC];
      const distractorAnalysis: Array<{ optionIndex: number; reason: string }> = [];

      let wrongCursor = 0;
      for (let optIdx = 0; optIdx < 4; optIdx++) {
        if (optIdx === correctIndex) {
          options[optIdx] = correctOptionText;
        } else {
          options[optIdx] = wrongTexts[wrongCursor];
          distractorAnalysis.push({
            optionIndex: optIdx,
            reason: distractorReasons[wrongCursor],
          });
          wrongCursor += 1;
        }
      }

      const correctReason = pair
        ? `${pair.conceptA} resolve o cenário dentro do domínio ${alloc.domain} (${alloc.weightLabel}). ${pair.examTrap}`
        : `Atende integralmente ao objetivo "${subtopic}" do domínio ${alloc.domain} (${alloc.weightLabel}) seguindo a documentação oficial.`;

      const goldenRule = pair
        ? pair.examTrap
        : `Em ${examCode}, priorize o controle nativo previsto para "${subtopic}" antes de medidas destrutivas ou manuais.`;

      result.push({
        id: `mock-fb-${examCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${globalIdx + 1}`,
        question:
          `Cenário (${company} · ${blueprint.officialTitle}):\n` +
          `A equipe de segurança da ${company} detectou um evento crítico associado ao subtópico "${subtopic}" dentro do domínio ${alloc.domain} (peso ${alloc.weightLabel}).\n` +
          `Qual deve ser a primeira decisão técnica alinhada ao blueprint oficial da ${examCode}?`,
        options,
        correctIndex,
        explanation: `${correctReason} Regra de Ouro: ${goldenRule}`,
        domain: alloc.domain,
        subtopic,
        scenarioCompany: company,
        correctReason,
        distractorAnalysis,
        goldenRule,
      });

      globalIdx += 1;
    }
  }

  return result;
}
