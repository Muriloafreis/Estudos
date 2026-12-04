import {
  ChalkboardComparison,
  ChalkboardEntry,
  ChalkboardEntryDraft,
  ChalkboardSchemeGroup,
  DetailedExplanationResult,
  DetailedRevisionResult,
  GroundSourceLink,
  TutorGuidedQuestion,
  TutorSuggestedFlashcard,
} from '../types/study';

function compactSentences(raw: unknown, maxItems = 4): string[] {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/)
    .map((p) => p.trim())
    .filter((p) => p.length > 8);
  if (parts.length === 0) return [cleaned.slice(0, 220)];
  return parts.slice(0, maxItems).map((p) => (p.length > 220 ? `${p.slice(0, 217)}...` : p));
}

export function explanationToChalkboardDraft(
  lesson: DetailedExplanationResult,
  sourceLabel = 'Explicação detalhada'
): ChalkboardEntryDraft {
  const safeTitle = String(lesson?.title ?? '').trim() || 'Aula detalhada';
  const safeOverview = String(lesson?.overview ?? '').trim();
  const safeSections = Array.isArray(lesson?.sections) ? lesson.sections : [];
  const safeMistakes = Array.isArray(lesson?.commonMistakes) ? lesson.commonMistakes : [];
  const safeChecklist = Array.isArray(lesson?.studyChecklist) ? lesson.studyChecklist : [];
  const safeCards = Array.isArray(lesson?.suggestedFlashcards) ? lesson.suggestedFlashcards : [];

  const seqPrefix =
    typeof lesson?.lessonNumber === 'number' && lesson.lessonNumber > 0
      ? `Aula ${String(lesson.lessonNumber).padStart(2, '0')}`
      : '';
  const hasPrefix =
    seqPrefix &&
    safeTitle.toLowerCase().startsWith(seqPrefix.toLowerCase());
  const numberedTitle = seqPrefix && !hasPrefix ? `${seqPrefix} · ${safeTitle}` : safeTitle;
  const effectiveSourceLabel = seqPrefix ? `${sourceLabel} · ${seqPrefix}` : sourceLabel;

  const schemeGroups: ChalkboardSchemeGroup[] = safeSections
    .filter((sec) => Boolean(sec && typeof sec === 'object'))
    .slice(0, 5)
    .map((sec, idx) => {
      const pts = compactSentences(sec.explanation, 3);
      const takeaway = String(sec.keyTakeaway ?? '').trim();
      if (takeaway) {
        pts.push(`Regra-chave → ${takeaway}`);
      }
      return {
        title: String(sec.heading ?? '').trim() || `Tópico ${idx + 1}`,
        points: pts.length > 0 ? pts : [takeaway || 'Ponto central do tópico'],
      };
    });

  const comparisons: ChalkboardComparison[] = safeMistakes
    .map((m) => String(m ?? '').trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((mistake, idx) => ({
      leftLabel: `Erro comum ${idx + 1}`,
      rightLabel: 'Regra correta',
      summary: mistake,
    }));

  const exampleSection = safeSections.find(
    (s) => s && typeof s.practicalExample === 'string' && s.practicalExample.trim()
  );
  const workedExample = exampleSection
    ? `${String(exampleSection.heading ?? 'Exemplo').trim()}: ${String(exampleSection.practicalExample).trim()}`
    : String(safeSections[0]?.keyTakeaway ?? '').trim() ||
      'Aplique a regra geral verificando primeiro conceito central, condições e exceções.';

  const threeLineSummary =
    safeSections
      .slice(0, 3)
      .map((s) => String(s?.keyTakeaway ?? '').trim())
      .filter(Boolean)
      .join(' ') || safeOverview.slice(0, 260);

  const memorizeItems = [
    ...safeChecklist.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 3),
    ...safeCards
      .filter((fc) => fc && fc.front && fc.back)
      .slice(0, 2)
      .map((fc) => `${String(fc.front).trim()} → ${String(fc.back).trim()}`),
  ].slice(0, 4);

  const safeSubjectName = String(lesson?.subjectName ?? '').trim() || 'Estudos Gerais';
  const safeTopic = String(lesson?.topic ?? '').trim() || safeSubjectName;

  return {
    subjectId: String(lesson?.subjectId ?? ''),
    subjectName: safeSubjectName,
    origin: 'estudo',
    sourceLabel: effectiveSourceLabel,
    topic: safeTopic,
    title: numberedTitle,
    objective: `Compreender a base teórica e os acertos de prova sobre ${safeTopic}.`,
    centralConcept:
      safeOverview ||
      String(safeSections[0]?.explanation ?? '').trim() ||
      safeTitle,
    schemeGroups,
    comparisons,
    workedExample,
    threeLineSummary,
    memorizeItems,
    officialSources: Array.isArray(lesson?.officialSources) ? lesson.officialSources : undefined,
  };
}

export function revisionToChalkboardDraft(
  rev: DetailedRevisionResult,
  sourceLabel = 'Sessão de revisão'
): ChalkboardEntryDraft {
  const safeSubjectName = String(rev?.subjectName ?? '').trim() || 'Estudos Gerais';
  const safeTopic = String(rev?.topic ?? '').trim() || safeSubjectName;
  const safeTitle = String(rev?.title ?? '').trim() || `Revisão: ${safeTopic}`;
  const safeOverview = String(rev?.overview ?? '').trim();
  const safeKeyPoints = Array.isArray(rev?.keyPoints)
    ? rev.keyPoints.map((k) => String(k ?? '').trim()).filter(Boolean)
    : [];
  const safeRecall = Array.isArray(rev?.recallQuestions)
    ? rev.recallQuestions.filter((rq) => Boolean(rq && typeof rq === 'object'))
    : [];
  const safePairs = Array.isArray(rev?.confusionPairs)
    ? rev.confusionPairs.filter((p) => Boolean(p && typeof p === 'object'))
    : [];
  const safeQuiz = Array.isArray(rev?.quizItems)
    ? rev.quizItems.filter((q) => Boolean(q && typeof q === 'object'))
    : [];
  const safeCards = Array.isArray(rev?.suggestedFlashcards)
    ? rev.suggestedFlashcards.filter((fc) => Boolean(fc && fc.front && fc.back))
    : [];

  const schemeGroups: ChalkboardSchemeGroup[] = [];

  if (safeKeyPoints.length > 0) {
    schemeGroups.push({
      title: 'Pontos-chave de alta incidência',
      points: safeKeyPoints.slice(0, 6),
    });
  }

  if (safeRecall.length > 0) {
    schemeGroups.push({
      title: 'Gabarito rápido de recordação ativa',
      points: safeRecall
        .slice(0, 4)
        .map((rq) => `${String(rq.question ?? '').trim()} → ${String(rq.expectedAnswer ?? '').trim()}`),
    });
  }

  const comparisons: ChalkboardComparison[] = safePairs.slice(0, 4).map((pair) => ({
    leftLabel: String(pair.conceptA ?? '').trim() || 'Conceito A',
    rightLabel: String(pair.conceptB ?? '').trim() || 'Conceito B',
    summary: String(pair.difference ?? '').trim(),
  }));

  const firstQuiz = safeQuiz[0];
  const quizOptions = Array.isArray(firstQuiz?.options) ? firstQuiz.options : [];
  const workedExample = firstQuiz
    ? `Questão de revisão: ${String(firstQuiz.question ?? '').trim()}\nResposta certa: ${String(quizOptions[firstQuiz.correctIndex] ?? '').trim()}\nPor quê: ${String(firstQuiz.explanation ?? '').trim()}`
    : safeRecall[0]
    ? `Pergunta-chave: ${String(safeRecall[0].question ?? '').trim()}\nResposta esperada: ${String(safeRecall[0].expectedAnswer ?? '').trim()}`
    : safeOverview || `Revise os pontos-chave de ${safeTopic}.`;

  const threeLineSummary =
    safeOverview ||
    safeKeyPoints.slice(0, 3).join(' ') ||
    `Revisão consolidada de ${safeTopic}.`;

  const memorizeItems = [
    ...safeKeyPoints.slice(0, 2),
    ...safeCards.slice(0, 2).map((fc) => `${String(fc.front).trim()} → ${String(fc.back).trim()}`),
  ].slice(0, 4);

  return {
    subjectId: String(rev?.subjectId ?? ''),
    subjectName: safeSubjectName,
    origin: 'revisao',
    sourceLabel,
    topic: safeTopic,
    title: safeTitle,
    objective: `Consolidar prazos, diferenças críticas e pegadinhas de ${safeTopic} para revisão rápida.`,
    centralConcept: safeOverview || safeKeyPoints[0] || safeTitle,
    schemeGroups,
    comparisons,
    workedExample,
    threeLineSummary,
    memorizeItems,
    officialSources: Array.isArray(rev?.officialSources) ? rev.officialSources : undefined,
  };
}

export function chatMessageToChalkboardDraft(params: {
  subjectId: string;
  subjectName: string;
  userPrompt?: string;
  tutorReply: string;
  suggestedFlashcard?: TutorSuggestedFlashcard;
  guidedQuestion?: TutorGuidedQuestion;
  officialSources?: GroundSourceLink[];
}): ChalkboardEntryDraft {
  const cleanLines = params.tutorReply
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const firstTopicSource = params.userPrompt?.trim() || cleanLines[0] || params.subjectName;
  const shortTopic =
    firstTopicSource.length > 68 ? `${firstTopicSource.slice(0, 65)}...` : firstTopicSource;

  const bulletLines = cleanLines
    .filter((l) => /^([-•*]|\d+[.)])\s+/.test(l))
    .map((l) => l.replace(/^([-•*]|\d+[.)])\s+/, '').trim());

  const paragraphLines = cleanLines.filter((l) => !/^([-•*]|\d+[.)])\s+/.test(l));

  const centralConcept =
    paragraphLines[0] || cleanLines[0] || `Síntese da dúvida estudada em ${params.subjectName}.`;

  const remainingPoints =
    bulletLines.length > 0
      ? bulletLines.slice(0, 6)
      : compactSentences(paragraphLines.slice(1).join(' '), 5);

  const schemeGroups: ChalkboardSchemeGroup[] = [
    {
      title: 'Roteiro lógico explicado na aula',
      points:
        remainingPoints.length > 0
          ? remainingPoints
          : compactSentences(params.tutorReply, 4),
    },
  ];

  const comparisons: ChalkboardComparison[] = [];
  if (params.suggestedFlashcard) {
    comparisons.push({
      leftLabel: 'Pergunta de prova',
      rightLabel: 'Resposta exata',
      summary: `${params.suggestedFlashcard.front} → ${params.suggestedFlashcard.back}`,
    });
  }

  const gq = params.guidedQuestion;
  const gqCorrectOption =
    gq && Array.isArray(gq.options) ? gq.options[gq.correctIndex] : undefined;

  const workedExample = gq
    ? `Pergunta: ${gq.question}\nResposta certa: ${gqCorrectOption ?? ''}\nComentário: ${gq.explanation}`
    : paragraphLines.find((p) => /exemplo|caso|quest[ãa]o|art\.|alternativa/i.test(p)) ||
      paragraphLines[1] ||
      'Releia a regra acima e teste em 1 questão estilo prova antes de avançar.';

  const threeLineSummary =
    paragraphLines.slice(-2).join(' ').slice(0, 260) ||
    centralConcept.slice(0, 220);

  const memorizeItems = params.suggestedFlashcard
    ? [`${params.suggestedFlashcard.front} → ${params.suggestedFlashcard.back}`]
    : remainingPoints.slice(0, 3);

  return {
    subjectId: params.subjectId,
    subjectName: params.subjectName,
    origin: 'estudo',
    sourceLabel: 'Aula no chat',
    topic: shortTopic,
    title: `Quadro da aula: ${shortTopic}`,
    objective: `Registrar no caderno o raciocínio trabalhado com o professor em ${params.subjectName}.`,
    centralConcept,
    schemeGroups,
    comparisons,
    workedExample,
    threeLineSummary,
    memorizeItems,
    officialSources: Array.isArray(params.officialSources) ? params.officialSources : undefined,
  };
}

export function studySessionToChalkboardDraft(params: {
  subjectId: string;
  subjectName: string;
  minutes: number;
  origin?: 'estudo' | 'revisao';
  sourceLabel?: string;
  sessionNote?: string;
  relatedNotes?: Array<{ title: string; cues: string; summary: string }>;
  sampleCards?: Array<{ front: string; back: string }>;
}): ChalkboardEntryDraft {
  const topic = String(params.sessionNote ?? '').trim() || `Bloco de estudo (${params.minutes} min)`;
  const origin = params.origin ?? 'estudo';
  const noteCues = (params.relatedNotes ?? [])
    .flatMap((n) =>
      String(n?.cues ?? '')
        .split('\n')
        .map((line) => line.replace(/^[-•*\s]+/, '').trim())
        .filter((line) => line && !line.startsWith('http'))
    )
    .slice(0, 5);

  const cardPoints = (params.sampleCards ?? [])
    .slice(0, 4)
    .map((c) => `${String(c?.front ?? '').trim()} → ${String(c?.back ?? '').trim()}`);

  const schemeGroups: ChalkboardSchemeGroup[] = [];
  if (noteCues.length > 0) {
    schemeGroups.push({
      title: 'Tópicos-guia da matéria para estruturar no caderno',
      points: noteCues,
    });
  }
  if (cardPoints.length > 0) {
    schemeGroups.push({
      title: 'Conceitos ativos vinculados aos flashcards',
      points: cardPoints,
    });
  }
  if (schemeGroups.length === 0) {
    schemeGroups.push({
      title: 'Estrutura sugerida para anotar este bloco',
      points: [
        `Tema estudado: ${topic}`,
        'Anote a definição principal com suas palavras em até 3 linhas.',
        'Registre 1 regra geral e pelo menos 1 exceção ou detalhe crítico de prova.',
        'Escreva 1 exemplo prático ou questão comentada para revisão futura.',
      ],
    });
  }

  const firstSummary = (params.relatedNotes ?? [])
    .map((n) => String(n?.summary ?? '').trim())
    .find(Boolean);

  return {
    subjectId: params.subjectId,
    subjectName: params.subjectName,
    origin,
    sourceLabel: params.sourceLabel || `Foco ${params.minutes} min`,
    topic,
    title: `${origin === 'revisao' ? 'Revisão' : 'Estudo'}: ${topic}`,
    objective: `Organizar os pontos centrais da sessão de ${params.minutes} minutos em ${params.subjectName} em formato lógico de caderno.`,
    centralConcept:
      firstSummary ||
      `Registro estruturado após bloco de ${params.minutes} min dedicado a "${topic}" em ${params.subjectName}.`,
    schemeGroups,
    comparisons: [
      {
        leftLabel: 'Regra geral',
        rightLabel: 'Ponto de atenção (FCC)',
        summary: 'Diferencie a regra principal das exceções literais e prazos específicos ao passar a limpo.',
      },
    ],
    workedExample:
      cardPoints[0] ||
      `Resolva 2 questões curtas sobre "${topic}" e anote no caderno o motivo da alternativa correta.`,
    threeLineSummary:
      firstSummary?.slice(0, 240) ||
      `Bloco concluído em ${params.subjectName} (${params.minutes} min). Revise os tópicos acima em 24h e 7 dias para consolidação.`,
    memorizeItems:
      cardPoints.length > 0
        ? cardPoints.slice(0, 3)
        : [
            `Tema: ${topic}`,
            'Regra central + exceção legal',
            '1 exemplo prático resolvido',
          ],
  };
}

export function questionTrapToChalkboardDraft(params: {
  subjectId: string;
  subjectName: string;
  question: TutorGuidedQuestion;
  chosenOptionIndex?: number;
  officialSources?: GroundSourceLink[];
}): ChalkboardEntryDraft {
  const q = params.question;
  const subtopic = q.subtopic?.trim() || q.domain?.trim() || params.subjectName;
  const domainLabel = q.domain?.trim() || params.subjectName;
  const correctOpt = q.options[q.correctIndex] ?? '';
  const correctLetter = String.fromCharCode(65 + q.correctIndex);
  const chosenLetter =
    typeof params.chosenOptionIndex === 'number'
      ? String.fromCharCode(65 + params.chosenOptionIndex)
      : undefined;
  const chosenOpt =
    typeof params.chosenOptionIndex === 'number' ? q.options[params.chosenOptionIndex] : undefined;

  const correctReason = q.correctReason?.trim() || q.explanation?.trim() || '';
  const goldenRule =
    q.goldenRule?.trim() ||
    compactSentences(correctReason, 1)[0] ||
    `Sempre priorizar ${correctOpt} conforme fluxo oficial.`;

  const distractorLines = (q.distractorAnalysis ?? []).map((d) => {
    const letter = String.fromCharCode(65 + d.optionIndex);
    return `${letter}) ${d.reason}`;
  });

  const comparisons: ChalkboardComparison[] = (q.distractorAnalysis ?? [])
    .slice(0, 3)
    .map((d) => {
      const letter = String.fromCharCode(65 + d.optionIndex);
      const optText = q.options[d.optionIndex] ?? `Alternativa ${letter}`;
      return {
        leftLabel: `Distrator ${letter}: ${optText.slice(0, 48)}`,
        rightLabel: `Correta ${correctLetter}`,
        summary: d.reason,
      };
    });

  if (comparisons.length === 0 && chosenOpt && params.chosenOptionIndex !== q.correctIndex) {
    comparisons.push({
      leftLabel: `Marcada (${chosenLetter})`,
      rightLabel: `Oficial (${correctLetter})`,
      summary: `${chosenOpt} não resolve o cenário; o correto é ${correctOpt}.`,
    });
  }

  return {
    subjectId: params.subjectId,
    subjectName: params.subjectName,
    origin: 'revisao',
    sourceLabel: 'Pegadinha de Simulado',
    topic: subtopic,
    title: `Pegadinha: ${subtopic}`,
    objective: `Dominar o critério de decisão oficial em "${domainLabel}" para não errar novamente.`,
    centralConcept: goldenRule,
    schemeGroups: [
      {
        title: `Por que ${correctLetter}) resolve o cenário`,
        points: [
          `Ação oficial → ${correctLetter}) ${correctOpt}`,
          ...(correctReason ? compactSentences(correctReason, 3) : []),
        ],
      },
      ...(distractorLines.length > 0
        ? [
            {
              title: 'Por que os 3 distratores falham neste contexto',
              points: distractorLines,
            },
          ]
        : []),
    ],
    comparisons,
    workedExample: `Cenário (${q.scenarioCompany || 'Caso prático'}): ${q.question}\nGabarito oficial: ${correctLetter}) ${correctOpt}`,
    threeLineSummary: `Regra de Ouro: ${goldenRule}`,
    memorizeItems: [
      `Subtópico: ${subtopic}`,
      `Gabarito: ${correctLetter}) ${correctOpt}`,
      `Pegadinha: ${goldenRule}`,
    ],
    officialSources: Array.isArray(params.officialSources) ? params.officialSources : undefined,
  };
}

export function formatChalkboardForCopy(entry: ChalkboardEntry): string {
  const num = String(entry.orderNumber).padStart(2, '0');
  const tag = entry.origin === 'revisao' ? 'REVISÃO' : 'AULA';
  const dateLabel = new Date(entry.createdAt).toLocaleDateString('pt-BR');

  const lines: string[] = [
    `[${entry.subjectName.toUpperCase()} · ${tag} ${num}] — ${dateLabel}`,
    `${entry.title}`,
    `Objetivo: ${entry.objective}`,
    '',
    '1. CONCEITO CENTRAL',
    entry.centralConcept,
    '',
    '2. ESQUEMA DO QUADRO',
  ];

  entry.schemeGroups.forEach((group, idx) => {
    lines.push(`   ${idx + 1}) ${group.title}`);
    group.points.forEach((pt) => {
      lines.push(`      → ${pt}`);
    });
  });

  if (entry.comparisons.length > 0) {
    lines.push('', '3. REGRA × EXCEÇÃO / NÃO CONFUNDA');
    entry.comparisons.forEach((c) => {
      lines.push(`   • ${c.leftLabel} × ${c.rightLabel}: ${c.summary}`);
    });
  }

  if (entry.workedExample) {
    lines.push('', '4. EXEMPLO / CASO DE PROVA (TRF-3)', entry.workedExample);
  }

  lines.push('', '5. SÍNTESE FINAL PARA SUBLINHAR', entry.threeLineSummary);

  if (entry.memorizeItems.length > 0) {
    lines.push('', 'MEMORIZAR NO CADERNO:');
    entry.memorizeItems.forEach((item) => {
      lines.push(`   [ ] ${item}`);
    });
  }

  if (Array.isArray(entry.officialSources) && entry.officialSources.length > 0) {
    lines.push('', 'FONTES OFICIAIS CONSULTADAS:');
    entry.officialSources.forEach((src) => {
      lines.push(`   - ${src.title}: ${src.uri}`);
    });
  }

  return lines.join('\n');
}
