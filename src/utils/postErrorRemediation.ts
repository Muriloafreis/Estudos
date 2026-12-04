import type {
  ChalkboardEntryDraft,
  GroundSourceLink,
  RevisionQuizItem,
  TutorGuidedQuestion,
  TutorSuggestedFlashcard,
} from '../types/study.ts';
import { questionTrapToChalkboardDraft } from './chalkboard.ts';

export function buildPostErrorFlashcard(params: {
  certKey: string;
  question: TutorGuidedQuestion | RevisionQuizItem;
  chosenOptionIndex?: number;
}): TutorSuggestedFlashcard {
  const q = params.question;
  const subtopicLabel = q.subtopic?.trim() || q.focusLabel?.trim() || 'Decisão Crítica';
  const domainLabel = q.domain?.trim() || params.certKey;
  const correctLetter = String.fromCharCode(65 + q.correctIndex);
  const correctOpt = q.options[q.correctIndex] ?? '';
  const correctReason = q.correctReason?.trim() || q.explanation?.trim() || '';

  let chosenMistakeLine = '';
  if (
    typeof params.chosenOptionIndex === 'number' &&
    params.chosenOptionIndex !== q.correctIndex &&
    q.options[params.chosenOptionIndex]
  ) {
    const chosenLetter = String.fromCharCode(65 + params.chosenOptionIndex);
    const chosenOpt = q.options[params.chosenOptionIndex];
    const distractorReason = (q.distractorAnalysis ?? []).find(
      (d) => d.optionIndex === params.chosenOptionIndex
    )?.reason;
    chosenMistakeLine = distractorReason
      ? `Por que evitei (${chosenLetter} — ${chosenOpt}): ${distractorReason}`
      : `Distrator marcado (${chosenLetter}): ${chosenOpt}`;
  }

  const front = `[${params.certKey} · ${subtopicLabel}] ${q.question.trim()}`.slice(0, 600);
  const back = [
    `Ação correta (${correctLetter}): ${correctOpt}`,
    correctReason,
    chosenMistakeLine,
    q.goldenRule?.trim() ? `Regra de Ouro: ${q.goldenRule.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    front,
    back,
    hint: q.goldenRule?.trim() || `${domainLabel} · ${subtopicLabel}`,
  };
}

export function buildPostErrorRemediationBundle(params: {
  certKey: string;
  subjectId: string;
  subjectName: string;
  question: TutorGuidedQuestion | RevisionQuizItem;
  chosenOptionIndex?: number;
  officialSources?: GroundSourceLink[];
}): {
  flashcard: TutorSuggestedFlashcard;
  chalkboardDraft: ChalkboardEntryDraft;
} {
  const flashcard = buildPostErrorFlashcard({
    certKey: params.certKey,
    question: params.question,
    chosenOptionIndex: params.chosenOptionIndex,
  });

  const chalkboardDraft = questionTrapToChalkboardDraft({
    subjectId: params.subjectId,
    subjectName: params.subjectName,
    question: {
      question: params.question.question,
      options: params.question.options,
      correctIndex: params.question.correctIndex,
      explanation: params.question.explanation,
      domain: params.question.domain,
      subtopic: params.question.subtopic,
      focusType: params.question.focusType,
      focusLabel: params.question.focusLabel,
      scenarioCompany: params.question.scenarioCompany,
      correctReason: params.question.correctReason,
      distractorAnalysis: params.question.distractorAnalysis,
      goldenRule: params.question.goldenRule,
    },
    chosenOptionIndex: params.chosenOptionIndex,
    officialSources: params.officialSources,
  });

  return { flashcard, chalkboardDraft };
}

export function buildFollowUpScenarioPrompt(params: {
  question: TutorGuidedQuestion | RevisionQuizItem;
  chosenIndex: number;
  isCorrect: boolean;
  answeredWithDoubt?: boolean;
}): string {
  const q = params.question;
  const chosenLetter = String.fromCharCode(65 + params.chosenIndex);
  const chosenText = q.options[params.chosenIndex] ?? '';
  const correctLetter = String.fromCharCode(65 + q.correctIndex);
  const correctText = q.options[q.correctIndex] ?? '';
  const subtopic = q.subtopic || q.domain || q.question.slice(0, 90);
  const avoidCompany = q.scenarioCompany
    ? ` (diferente de ${q.scenarioCompany})`
    : '';

  if (params.isCorrect && !params.answeredWithDoubt) {
    return `Na questão anterior (${subtopic}), respondi ${chosenLetter}) "${chosenText}" e acertei! Siga a regra adaptativa 70/30 e gere uma nova questão situacional inédita com empresa fictícia diferente${avoidCompany} atacando meus gaps ativos ou revisando outro domínio do blueprint.`;
  }

  return `Na questão sobre "${subtopic}", ${
    params.answeredWithDoubt
      ? 'acertei mas marquei dúvida'
      : `marquei ${chosenLetter}) "${chosenText}" quando o correto era ${correctLetter}) "${correctText}"`
  }. Gere agora 1 novo cenário inédito com empresa fictícia diferente${avoidCompany} testando esse mesmo conceito (${subtopic}) por outro ângulo técnico.`;
}
