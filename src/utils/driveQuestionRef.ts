export interface DriveExtractedQuestionItem {
  id: string;
  domain: string;
  subtopic: string;
  stem: string;
  correctConcept: string;
  distractors: string[];
  explanationHint?: string;
}

export interface DriveQuestionReference {
  id: string;
  examCode: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  folderPath: string;
  webViewLink?: string;
  modifiedTime?: string;
  syncedAt: string;
  totalExtracted: number;
  styleNotes: string;
  items: DriveExtractedQuestionItem[];
  usedFallbackParser?: boolean;
}

export interface DriveQuestionRefPromptPayload {
  examCode: string;
  fileName: string;
  folderPath: string;
  webViewLink?: string;
  styleNotes: string;
  totalExtracted: number;
  items: Array<{
    id: string;
    domain: string;
    subtopic: string;
    stem: string;
    correctConcept: string;
    distractors: string[];
    explanationHint?: string;
  }>;
}

export interface DriveFileCandidateInput {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

const READABLE_QUESTION_EXTENSIONS = ['.pdf', '.doc', '.docx', '.txt', '.md', '.csv', '.json', '.pptx'];
const READABLE_QUESTION_MIMES = new Set([
  'application/pdf',
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/json',
]);

export function isReadableQuestionFile(file: Pick<DriveFileCandidateInput, 'name' | 'mimeType'>): boolean {
  const nameLower = (file.name ?? '').toLowerCase();
  if (nameLower.startsWith('caderno-estudos-backup')) {
    return false;
  }
  const mime = (file.mimeType ?? '').toLowerCase();
  if (mime === 'application/vnd.google-apps.folder') return false;
  if (mime.startsWith('video/') || mime.startsWith('audio/') || mime.startsWith('image/')) {
    return false;
  }
  if (mime.startsWith('text/') || READABLE_QUESTION_MIMES.has(mime)) {
    return true;
  }
  return READABLE_QUESTION_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
}

export function isSecurityBrainFolderName(folderName: string): boolean {
  const norm = (folderName ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  return norm.includes('security brain') || (norm.includes('security') && norm.includes('brain'));
}

export function isSc200StudyContext(params: {
  examCode?: string | null;
  certificationName?: string | null;
  subjectName?: string | null;
}): boolean {
  const combined = [params.examCode, params.certificationName, params.subjectName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase();
  return /\bsc[\s\-_]?200\b/.test(combined);
}

export function scoreDriveQuestionFileCandidate(
  file: Pick<DriveFileCandidateInput, 'name' | 'mimeType'>,
  examCode = 'SC-200',
  folderPath = ''
): { score: number; fromSecurityBrain: boolean } {
  if (!isReadableQuestionFile(file)) {
    return { score: -1, fromSecurityBrain: false };
  }

  const nameLower = (file.name ?? '').toLowerCase();
  const pathLower = (folderPath ?? '').toLowerCase();
  const fromSecurityBrain = isSecurityBrainFolderName(folderPath);

  const normalizedExam = examCode.trim().toLowerCase();
  const examCompact = normalizedExam.replace(/[^a-z0-9]/g, '');
  const examRegex = new RegExp(`\\b${examCompact.replace(/(\D+)(\d+)/, '$1[\\s\\-_]?$2')}\\b`, 'i');

  let score = 0;

  if (fromSecurityBrain) score += 35;
  if (examRegex.test(nameLower) || nameLower.includes(normalizedExam) || nameLower.includes(examCompact)) {
    score += 50;
  } else if (examRegex.test(pathLower) || pathLower.includes(normalizedExam) || pathLower.includes(examCompact)) {
    score += 20;
  }

  if (/\b(pergunta|perguntas|questao|questoes|questões|question|questions|simulado|quiz|exam|banco|prova|dump|practice)\b/i.test(nameLower)) {
    score += 25;
  }
  if (/\b(sc[\s\-_]?200|sentinel|defender|kql|soc)\b/i.test(nameLower)) {
    score += 10;
  }

  // Penalize files clearly belonging to another certification when searching for SC-200
  if (examCompact === 'sc200' && /\b(sc[\s\-_]?300|sc[\s\-_]?100|sc[\s\-_]?401|az[\s\-_]?500|az[\s\-_]?900|cysa|security\+|cisa|csa)\b/i.test(nameLower)) {
    score -= 40;
  }

  // Slight preference for Google Docs, PDFs, Markdown, and Text files
  const mime = (file.mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf' || mime === 'application/vnd.google-apps.document' || mime.startsWith('text/')) {
    score += 5;
  }

  return { score, fromSecurityBrain };
}

function tokenizeNormalized(text: string): Set<string> {
  return new Set(
    (text ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
  );
}

function overlapRatio(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared += 1;
  }
  return shared / Math.max(1, Math.min(a.size, b.size));
}

export function selectReferenceQuestionsForPrompt(
  ref: DriveQuestionReference,
  options?: {
    topic?: string;
    userMessage?: string;
    recentTexts?: string[];
    maxItems?: number;
  }
): DriveExtractedQuestionItem[] {
  const items = Array.isArray(ref?.items) ? ref.items : [];
  if (items.length === 0) return [];

  const maxItems = Math.max(1, Math.min(15, options?.maxItems ?? 6));
  const queryTokens = tokenizeNormalized(`${options?.topic ?? ''} ${options?.userMessage ?? ''}`);
  const recentTokenSets = (options?.recentTexts ?? []).slice(-10).map((t) => tokenizeNormalized(t));

  const ranked = items.map((item, index) => {
    const itemTokens = tokenizeNormalized(
      `${item.domain} ${item.subtopic} ${item.stem} ${item.correctConcept}`
    );

    let relevance = 0;
    if (queryTokens.size > 0) {
      relevance += overlapRatio(queryTokens, itemTokens) * 10;
    }

    let maxRecentOverlap = 0;
    for (const rSet of recentTokenSets) {
      const ov = overlapRatio(itemTokens, rSet);
      if (ov > maxRecentOverlap) maxRecentOverlap = ov;
    }

    // Strongly penalize stems already used recently in chat so questions rotate naturally
    const noveltyPenalty = maxRecentOverlap >= 0.45 ? 12 : maxRecentOverlap * 6;
    const score = relevance - noveltyPenalty;

    return { item, index, score };
  });

  // Stable sort by score desc, then deterministic rotation offset by recent count
  const rotationOffset = (options?.recentTexts?.length ?? 0) % items.length;
  ranked.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.25) {
      return b.score - a.score;
    }
    const rotA = (a.index - rotationOffset + items.length) % items.length;
    const rotB = (b.index - rotationOffset + items.length) % items.length;
    return rotA - rotB;
  });

  return ranked.slice(0, maxItems).map((r) => r.item);
}

export function toDriveQuestionRefPromptPayload(
  ref: DriveQuestionReference | null | undefined,
  options?: {
    topic?: string;
    userMessage?: string;
    recentTexts?: string[];
    maxItems?: number;
  }
): DriveQuestionRefPromptPayload | undefined {
  if (!ref || !Array.isArray(ref.items) || ref.items.length === 0) {
    return undefined;
  }
  const selected = selectReferenceQuestionsForPrompt(ref, options);
  if (selected.length === 0) return undefined;

  return {
    examCode: ref.examCode,
    fileName: ref.fileName,
    folderPath: ref.folderPath,
    webViewLink: ref.webViewLink,
    styleNotes: (ref.styleNotes ?? '').slice(0, 1000),
    totalExtracted: ref.totalExtracted || ref.items.length,
    items: selected.map((item) => ({
      id: item.id,
      domain: item.domain.slice(0, 220),
      subtopic: item.subtopic.slice(0, 220),
      stem: item.stem.slice(0, 1500),
      correctConcept: item.correctConcept.slice(0, 750),
      distractors: (item.distractors ?? []).slice(0, 4).map((d) => d.slice(0, 380)),
      explanationHint: item.explanationHint ? item.explanationHint.slice(0, 750) : undefined,
    })),
  };
}

/**
 * Fallback parser determinístico para extrair perguntas de arquivos texto/Markdown/Docs
 * quando a API Gemini estiver em cooldown/429 ou para pré-processamento rápido.
 */
export function parseQuestionsFromPlainText(
  rawText: string,
  options?: { examCode?: string; maxItems?: number }
): DriveExtractedQuestionItem[] {
  const clean = (rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const maxItems = Math.max(1, Math.min(40, options?.maxItems ?? 30));
  const examLabel = options?.examCode?.trim() || 'SC-200';

  // Split by typical numbered question headers: "Q1.", "Question 1:", "1.", "1)", "Pergunta 1:"
  const blocks = clean
    .split(/\n(?=(?:Q(?:uest[aã]o|uestion)?\s*#?\d+\b|\d{1,3}[\)\.\-:]\s+|Pergunta\s+\d+\b))/i)
    .map((b) => b.trim())
    .filter((b) => b.length >= 25);

  const items: DriveExtractedQuestionItem[] = [];
  for (let idx = 0; idx < blocks.length && items.length < maxItems; idx++) {
    const block = blocks[idx];
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const optionLines: Array<{ letter: string; text: string }> = [];
    const stemLines: string[] = [];
    let answerHint = '';
    let explanationHint = '';

    for (const line of lines) {
      const optMatch = line.match(/^([A-Ea-e])[\)\.\-:]\s+(.+)$/);
      if (optMatch) {
        optionLines.push({
          letter: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
        });
        continue;
      }

      const ansMatch = line.match(/^(?:Answer|Gabarito|Resposta(?:\s+correta)?|Correct\s+Answer)\s*[:\-]\s*(.+)$/i);
      if (ansMatch) {
        answerHint = ansMatch[1].trim();
        continue;
      }

      const expMatch = line.match(/^(?:Explanation|Explica[cç][aã]o|Justificativa|Refer[eê]ncia|Reference)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        explanationHint = explanationHint ? `${explanationHint} ${expMatch[1].trim()}` : expMatch[1].trim();
        continue;
      }

      if (optionLines.length === 0 && !answerHint) {
        stemLines.push(line);
      } else if (explanationHint) {
        explanationHint += ` ${line}`;
      }
    }

    const stem = stemLines
      .join(' ')
      .replace(/^(?:Q(?:uest[aã]o|uestion)?\s*#?\d+[\)\.\-:]?\s*|\d{1,3}[\)\.\-:]\s+|Pergunta\s+\d+[\)\.\-:]?\s*)/i, '')
      .trim()
      .slice(0, 1400);

    if (stem.length < 18) continue;

    let correctConcept = answerHint;
    const distractors: string[] = [];

    if (optionLines.length > 0) {
      const answerLetter = answerHint.match(/^([A-E])\b/i)?.[1]?.toUpperCase();
      for (const opt of optionLines) {
        if (answerLetter && opt.letter === answerLetter) {
          correctConcept = opt.text;
        } else {
          distractors.push(opt.text.slice(0, 350));
        }
      }
      if (!correctConcept && optionLines[0]) {
        correctConcept = optionLines[0].text;
      }
    }

    if (!correctConcept) {
      correctConcept = explanationHint || `Conceito cobrado no banco ${examLabel} para este cenário.`;
    }

    items.push({
      id: `drive-q-${idx + 1}`,
      domain: `${examLabel} · Banco Security Brain`,
      subtopic: stem.slice(0, 90),
      stem,
      correctConcept: correctConcept.slice(0, 700),
      distractors: distractors.slice(0, 4),
      explanationHint: explanationHint ? explanationHint.slice(0, 700) : undefined,
    });
  }

  return items;
}
