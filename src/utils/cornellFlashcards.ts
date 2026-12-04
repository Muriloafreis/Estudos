import type {
  ErrorRootCause,
  MockExamQuestion,
  StudyNote,
} from '../types/study.ts';

export interface FlashcardDraftItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  selected: boolean;
  sourceLabel?: string;
}

const ROOT_CAUSE_LABELS: Record<ErrorRootCause, string> = {
  conceito: 'Conceito base',
  pegadinha: 'Pegadinha de enunciado',
  confusao_servicos: 'Confusão entre serviços parecidos',
  atencao: 'Falta de atenção',
};

function cleanLine(line: string): string {
  return line.replace(/^[-•*\d.)\s]+/, '').trim();
}

export function generateFlashcardDraftsFromCornellNote(
  note: Pick<StudyNote, 'id' | 'title' | 'cues' | 'content' | 'summary'>,
  subjectName: string
): FlashcardDraftItem[] {
  const drafts: FlashcardDraftItem[] = [];
  const title = (note.title || '').trim() || subjectName;

  const cueLines = String(note.cues ?? '')
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 4 && !/^https?:\/\//i.test(l));

  const contentParagraphs = String(note.content ?? '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 12);

  const contentLines = String(note.content ?? '')
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 10 && !/^https?:\/\//i.test(l));

  // 1. Pair Cornell cues with matching content sections or paragraphs
  cueLines.slice(0, 4).forEach((cue, idx) => {
    const matchedParagraph =
      contentParagraphs.find((p) =>
        p.toLowerCase().includes(cue.toLowerCase().slice(0, Math.min(18, cue.length)))
      ) ??
      contentParagraphs[idx] ??
      contentLines[idx] ??
      note.summary;

    const cleanBack = String(matchedParagraph ?? '').trim();
    if (!cleanBack) return;

    const frontText = cue.endsWith('?')
      ? `[${subjectName} · ${title}] ${cue}`
      : `[${subjectName} · ${title}] Explique o ponto-chave: ${cue}`;

    drafts.push({
      id: `draft-cue-${idx + 1}`,
      front: frontText.slice(0, 400),
      back: cleanBack.slice(0, 900),
      hint: title,
      selected: true,
      sourceLabel: 'Tópico Cornell',
    });
  });

  // 2. Always include synthesis card when summary or content exists and drafts < 5
  const summaryClean = String(note.summary ?? '').trim();
  const fallbackContent = contentParagraphs[0] || contentLines.slice(0, 3).join('\n');
  const synthesisBack = summaryClean || fallbackContent;
  if (synthesisBack && drafts.length < 5) {
    drafts.push({
      id: 'draft-summary',
      front: `[${subjectName}] Qual é a síntese central e aplicação prática de "${title}"?`,
      back: synthesisBack.slice(0, 900),
      hint: cueLines.slice(0, 2).join(' · ') || subjectName,
      selected: true,
      sourceLabel: summaryClean ? 'Síntese Cornell' : 'Conteúdo principal',
    });
  }

  // 3. Deduplicate by normalized front
  const seen = new Set<string>();
  return drafts.filter((d) => {
    const key = d.front.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function generateFlashcardDraftFromExamError(params: {
  certCode: string;
  question: MockExamQuestion;
  chosenIndex?: number;
  rootCause?: ErrorRootCause;
}): FlashcardDraftItem {
  const { certCode, question, chosenIndex, rootCause } = params;
  const subtopic = question.subtopic?.trim() || question.domain?.trim() || 'Cenário do exame';
  const correctLetter = String.fromCharCode(65 + question.correctIndex);
  const correctOption = question.options[question.correctIndex] ?? '';
  const correctReason = question.correctReason?.trim() || question.explanation?.trim() || '';

  let distractorNote = '';
  if (
    typeof chosenIndex === 'number' &&
    chosenIndex >= 0 &&
    chosenIndex !== question.correctIndex &&
    question.options[chosenIndex]
  ) {
    const chosenLetter = String.fromCharCode(65 + chosenIndex);
    const chosenReason = (question.distractorAnalysis ?? []).find(
      (d) => d.optionIndex === chosenIndex
    )?.reason;
    distractorNote = chosenReason
      ? `Por que evitei ${chosenLetter}) ${question.options[chosenIndex]}: ${chosenReason}`
      : `Distrator marcado (${chosenLetter}): ${question.options[chosenIndex]}`;
  }

  const rootCauseLine = rootCause ? `Causa raiz registrada: ${ROOT_CAUSE_LABELS[rootCause]}` : '';

  const backParts = [
    `Resposta correta (${correctLetter}): ${correctOption}`,
    rootCauseLine,
    correctReason,
    distractorNote,
    question.goldenRule ? `Regra de ouro: ${question.goldenRule}` : '',
  ].filter(Boolean);

  return {
    id: `draft-exam-${question.id}`,
    front: `[${certCode} · ${subtopic}] ${question.question.trim()}`.slice(0, 500),
    back: backParts.join('\n\n').slice(0, 1400),
    hint: question.goldenRule || `${question.domain ?? certCode} · ${subtopic}`,
    selected: true,
    sourceLabel: rootCause ? `Erro (${ROOT_CAUSE_LABELS[rootCause]})` : 'Erro do simulado',
  };
}
