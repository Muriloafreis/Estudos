import { OFFICIAL_DOC_CATALOG } from '../data/officialDocs';
import type { CustomOfficialDocEntry, StudyState } from '../types/study';
import type { DriveQuestionReference } from './driveQuestionRef';

export type GlobalSearchCategory =
  | 'all'
  | 'subjects'
  | 'notes'
  | 'flashcards'
  | 'references';

export type GlobalSearchItemKind = Exclude<GlobalSearchCategory, 'all'>;

export interface GlobalSearchResultItem {
  id: string;
  kind: GlobalSearchItemKind;
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  subjectId?: string;
  noteId?: string;
  deckId?: string;
  externalUrl?: string;
}

export interface GlobalSearchInputs {
  state: StudyState;
  customOfficialDocs?: CustomOfficialDocEntry[];
  driveQuestionRefs?: DriveQuestionReference[];
}

function normalizeSearchText(text: string): string {
  return (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function scoreMatch(queryNorm: string, primary: string, secondary = ''): number {
  const p = normalizeSearchText(primary);
  const s = normalizeSearchText(secondary);
  if (!queryNorm) return 1;

  const tokens = queryNorm.split(/\s+/).filter(Boolean);
  let score = 0;

  if (p === queryNorm) score += 120;
  else if (p.startsWith(queryNorm)) score += 90;
  else if (p.includes(queryNorm)) score += 70;
  else if (s.includes(queryNorm)) score += 45;

  if (tokens.length > 1) {
    const allInCombined = tokens.every((t) => p.includes(t) || s.includes(t));
    if (allInCombined) {
      score += 35;
    }
  } else if (score === 0) {
    const single = tokens[0];
    if (single && (p.includes(single) || s.includes(single))) {
      score += 25;
    }
  }

  return score;
}

function makeSnippet(text: string, queryNorm: string, maxLen = 130): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (!queryNorm) {
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
  }
  const idx = normalizeSearchText(clean).indexOf(queryNorm);
  if (idx < 0 || clean.length <= maxLen) {
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
  }
  const start = Math.max(0, idx - 35);
  const slice = clean.slice(start, start + maxLen);
  return `${start > 0 ? '…' : ''}${slice}${start + maxLen < clean.length ? '…' : ''}`;
}

export function searchWorkspaceGlobal(
  inputs: GlobalSearchInputs,
  query: string,
  category: GlobalSearchCategory = 'all',
  limit = 40
): GlobalSearchResultItem[] {
  const queryNorm = normalizeSearchText(query);
  const { state, customOfficialDocs = [], driveQuestionRefs = [] } = inputs;
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));
  const deckMap = new Map(state.decks.map((d) => [d.id, d]));

  const results: GlobalSearchResultItem[] = [];

  if (category === 'all' || category === 'subjects') {
    for (const subj of state.subjects) {
      const notesCount = state.notes.filter((n) => n.subjectId === subj.id).length;
      const decksCount = state.decks.filter((d) => d.subjectId === subj.id).length;
      const pendingCount = state.tasks.filter((t) => t.subjectId === subj.id && !t.completed).length;
      const score = scoreMatch(queryNorm, subj.name);
      if (score > 0) {
        results.push({
          id: `subj:${subj.id}`,
          kind: 'subjects',
          title: subj.name,
          subtitle: 'Matéria',
          snippet: `${notesCount} anotações · ${decksCount} baralhos · ${pendingCount} tarefas pendentes`,
          score: score + 10,
          subjectId: subj.id,
        });
      }
    }
  }

  if (category === 'all' || category === 'notes') {
    for (const note of state.notes) {
      const subjName = subjectMap.get(note.subjectId)?.name ?? 'Geral';
      const bodyText = `${note.cues} ${note.content} ${note.summary}`;
      const score = scoreMatch(queryNorm, note.title, `${subjName} ${bodyText}`);
      if (score > 0) {
        results.push({
          id: `note:${note.id}`,
          kind: 'notes',
          title: note.title || 'Anotação sem título',
          subtitle: `Anotação · ${subjName}`,
          snippet: makeSnippet(note.summary || note.cues || note.content, queryNorm) || 'Folha Cornell vazia',
          score,
          subjectId: note.subjectId,
          noteId: note.id,
        });
      }
    }
  }

  if (category === 'all' || category === 'flashcards') {
    for (const deck of state.decks) {
      const subjName = subjectMap.get(deck.subjectId)?.name ?? 'Geral';
      const deckCardCount = state.cards.filter((c) => c.deckId === deck.id).length;
      const score = scoreMatch(queryNorm, deck.title, `${subjName} ${deck.description}`);
      if (score > 0) {
        results.push({
          id: `deck:${deck.id}`,
          kind: 'flashcards',
          title: deck.title,
          subtitle: `Baralho SM-2 · ${subjName}`,
          snippet: `${deckCardCount} cartões${deck.description ? ` · ${makeSnippet(deck.description, queryNorm, 80)}` : ''}`,
          score: score + 5,
          subjectId: deck.subjectId,
          deckId: deck.id,
        });
      }
    }

    for (const card of state.cards) {
      const deck = deckMap.get(card.deckId);
      const subjName = deck ? subjectMap.get(deck.subjectId)?.name ?? 'Geral' : 'Geral';
      const secondary = `${card.back} ${card.hint ?? ''} ${deck?.title ?? ''} ${subjName}`;
      const score = scoreMatch(queryNorm, card.front, secondary);
      if (score > 0) {
        results.push({
          id: `card:${card.id}`,
          kind: 'flashcards',
          title: card.front,
          subtitle: `Flashcard · ${deck?.title ?? subjName}`,
          snippet: makeSnippet(card.back, queryNorm),
          score,
          subjectId: deck?.subjectId,
          deckId: card.deckId,
        });
      }
    }
  }

  if (category === 'all' || category === 'references') {
    for (const upd of state.researchCache?.updates ?? []) {
      const secondary = `${upd.baseSubjectName} ${upd.whatChanged} ${upd.summary} ${upd.content}`;
      const score = scoreMatch(queryNorm, upd.title, secondary);
      if (score > 0) {
        results.push({
          id: `ref-upd:${upd.id}`,
          kind: 'references',
          title: upd.title,
          subtitle: `Atualização Web · ${upd.baseSubjectName}`,
          snippet: makeSnippet(upd.whatChanged || upd.summary, queryNorm),
          score,
          subjectId: upd.baseSubjectId,
          externalUrl: upd.sourceUrl,
        });
      }
    }

    for (const rel of state.researchCache?.relatedMaterials ?? []) {
      const secondary = `${rel.baseSubjectNames.join(', ')} ${rel.relationExplanation} ${rel.summary}`;
      const score = scoreMatch(queryNorm, rel.title, secondary);
      if (score > 0) {
        results.push({
          id: `ref-rel:${rel.id}`,
          kind: 'references',
          title: rel.title,
          subtitle: `Referência relacionada · ${rel.baseSubjectNames[0] ?? 'Web'}`,
          snippet: makeSnippet(rel.relationExplanation || rel.summary, queryNorm),
          score,
          externalUrl: rel.sourceUrl,
        });
      }
    }

    for (const customDoc of customOfficialDocs) {
      const subjName =
        customDoc.subjectId === '__all__'
          ? 'Todas as matérias'
          : subjectMap.get(customDoc.subjectId)?.name ?? 'Geral';
      const score = scoreMatch(queryNorm, customDoc.title, `${subjName} ${customDoc.notes ?? ''} ${customDoc.url ?? ''}`);
      if (score > 0) {
        results.push({
          id: `ref-custom:${customDoc.id}`,
          kind: 'references',
          title: customDoc.title,
          subtitle: `Fonte própria · ${subjName}`,
          snippet: makeSnippet(customDoc.notes || customDoc.url || 'Documentação adicionada por você', queryNorm),
          score: score + 4,
          subjectId: customDoc.subjectId === '__all__' ? undefined : customDoc.subjectId,
          externalUrl: customDoc.url,
        });
      }
    }

    for (const driveRef of driveQuestionRefs) {
      const score = scoreMatch(
        queryNorm,
        `${driveRef.examCode} ${driveRef.fileName}`,
        `${driveRef.folderPath} ${driveRef.styleNotes}`
      );
      if (score > 0) {
        results.push({
          id: `ref-drive:${driveRef.id}`,
          kind: 'references',
          title: `${driveRef.examCode} · ${driveRef.fileName}`,
          subtitle: `Banco Security Brain (Drive) · ${driveRef.items.length} questões`,
          snippet: makeSnippet(driveRef.styleNotes || driveRef.folderPath, queryNorm),
          score: score + 6,
          externalUrl: driveRef.webViewLink,
        });
      }
    }

    for (const doc of OFFICIAL_DOC_CATALOG) {
      const secondary = `${doc.authority} ${doc.matchTokens.join(' ')} ${doc.summary} ${doc.keyPoints.join(' ')}`;
      const score = scoreMatch(queryNorm, doc.title, secondary);
      if (score > 0) {
        results.push({
          id: `ref-official:${doc.id}`,
          kind: 'references',
          title: doc.title,
          subtitle: `Documentação oficial · ${doc.authority}`,
          snippet: makeSnippet(doc.summary, queryNorm),
          score,
          externalUrl: doc.url,
        });
      }
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  return results.slice(0, Math.max(1, limit));
}
