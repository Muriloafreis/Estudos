import type { GeneratedSubjectPlan } from '../hooks/useStudyStore';
import type {
  Deck,
  Flashcard,
  StudyNote,
  StudyState,
  StudyTask,
  Subject,
  TaskPriority,
} from '../types/study';
import { apiFetch } from './apiClient';
import { type ParsedApiQuotaInfo, parseApiRateLimitOrFallback } from './apiErrorHandling';
import {
  collectDriveTreeRecursively,
  DriveAuthError,
} from './googleDrive';
import { safeReadJsonResponse } from './safeJsonFetch';

export interface DriveMaterialTreeLike {
  folders: Array<{ id?: string; name: string; folderPath: string; depth: number }>;
  files: Array<{ id: string; name: string; mimeType: string; folderPath: string; size?: string }>;
}

export interface DriveMaterialsSyncStats {
  totalFilesScanned: number;
  totalFoldersScanned?: number;
  textFilesRead: number;
  pdfFilesRead: number;
}

export interface DriveMaterialsAutoSyncResult {
  status: 'success' | 'fallback' | 'empty';
  folderId: string;
  folderName: string;
  fingerprint: string;
  summary: string;
  plans: GeneratedSubjectPlan[];
  stats: DriveMaterialsSyncStats;
  usedFallback: boolean;
  quotaInfo?: ParsedApiQuotaInfo;
  syncedAt: string;
}

export interface MergeGeneratedSubjectsResult {
  nextState: StudyState;
  addedSubjectsCount: number;
  addedNotesCount: number;
  addedDecksCount: number;
  addedCardsCount: number;
  addedTasksCount: number;
}

const FOLDER_PALETTE = ['#1D4ED8', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0284C7'];

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function makeMergeId(prefix: string, index: number): string {
  return `${prefix}_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Pure, idempotent merge of Drive-generated subject plans into StudyState.
 * In 'merge' mode, never overwrites or duplicates existing subjects, notes, decks, cards, or tasks.
 */
export function mergeGeneratedSubjectsIntoState(
  prev: StudyState,
  plans: GeneratedSubjectPlan[],
  mode: 'replace' | 'merge',
  now: Date = new Date()
): MergeGeneratedSubjectsResult {
  const nowIso = now.toISOString();
  const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const newSubjects: Subject[] = [];
  const newDecks: Deck[] = [];
  const newCards: Flashcard[] = [];
  const newNotes: StudyNote[] = [];
  const newTasks: StudyTask[] = [];

  const subjectByNormName = new Map<string, Subject>();
  if (mode === 'merge') {
    for (const s of prev.subjects) {
      subjectByNormName.set(normalizeKey(s.name), s);
    }
  }

  const existingNoteKeys = new Set<string>();
  const existingDeckBySubjTitle = new Map<string, Deck>();
  const existingCardKeys = new Set<string>();
  const existingTaskKeys = new Set<string>();

  if (mode === 'merge') {
    const deckSubjectMap = new Map<string, string>();
    for (const d of prev.decks) {
      deckSubjectMap.set(d.id, d.subjectId);
      existingDeckBySubjTitle.set(`${d.subjectId}::${normalizeKey(d.title)}`, d);
    }
    for (const n of prev.notes) {
      existingNoteKeys.add(`${n.subjectId}::${normalizeKey(n.title)}`);
    }
    for (const c of prev.cards) {
      const subjId = deckSubjectMap.get(c.deckId) ?? c.deckId;
      existingCardKeys.add(`${subjId}::${normalizeKey(c.front)}`);
    }
    for (const t of prev.tasks) {
      existingTaskKeys.add(`${t.subjectId}::${normalizeKey(t.title)}`);
    }
  }

  let seq = 0;

  for (const plan of plans) {
    const cleanName = String(plan.name ?? '').trim();
    if (!cleanName) continue;
    const normName = normalizeKey(cleanName);

    const existingSubject = subjectByNormName.get(normName);
    const subjectId = existingSubject ? existingSubject.id : makeMergeId('subj', ++seq);

    if (!existingSubject) {
      const createdSubject: Subject = {
        id: subjectId,
        name: cleanName,
        color: /^#[0-9A-Fa-f]{6}$/.test(plan.color) ? plan.color : '#1D4ED8',
        updatedAt: nowIso,
      };
      newSubjects.push(createdSubject);
      subjectByNormName.set(normName, createdSubject);
    }

    if (plan.note && (plan.note.title || plan.note.content)) {
      const noteTitle = (plan.note.title || `Resumo de ${cleanName}`).trim();
      const noteKey = `${subjectId}::${normalizeKey(noteTitle)}`;
      if (!existingNoteKeys.has(noteKey)) {
        existingNoteKeys.add(noteKey);
        newNotes.push({
          id: makeMergeId('note', ++seq),
          subjectId,
          title: noteTitle,
          cues: plan.note.cues || '',
          content: plan.note.content || '',
          summary: plan.note.summary || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    if (Array.isArray(plan.flashcards) && plan.flashcards.length > 0) {
      const pendingCards = plan.flashcards.filter((fc) => {
        const front = String(fc?.front ?? '').trim();
        const back = String(fc?.back ?? '').trim();
        if (!front || !back) return false;
        const cardKey = `${subjectId}::${normalizeKey(front)}`;
        if (existingCardKeys.has(cardKey)) return false;
        existingCardKeys.add(cardKey);
        return true;
      });

      if (pendingCards.length > 0) {
        const deckTitle = `${cleanName} · Revisão Drive`;
        const deckLookupKey = `${subjectId}::${normalizeKey(deckTitle)}`;
        const existingDeck = existingDeckBySubjTitle.get(deckLookupKey);
        const deckId = existingDeck ? existingDeck.id : makeMergeId('deck', ++seq);

        if (!existingDeck) {
          const createdDeck: Deck = {
            id: deckId,
            subjectId,
            title: deckTitle,
            description:
              Array.isArray(plan.sourceFiles) && plan.sourceFiles.length > 0
                ? `Baseado em: ${plan.sourceFiles.slice(0, 3).join(', ')}`
                : 'Gerado a partir dos materiais do Google Drive.',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          newDecks.push(createdDeck);
          existingDeckBySubjTitle.set(deckLookupKey, createdDeck);
        }

        for (const fc of pendingCards) {
          newCards.push({
            id: makeMergeId('card', ++seq),
            deckId,
            front: fc.front.trim(),
            back: fc.back.trim(),
            hint: fc.hint?.trim() || undefined,
            intervalDays: 0,
            easeFactor: 2.5,
            repetitions: 0,
            nextReviewAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    }

    if (Array.isArray(plan.tasks)) {
      for (const t of plan.tasks) {
        const taskTitle = String(t?.title ?? '').trim();
        if (!taskTitle) continue;
        const taskKey = `${subjectId}::${normalizeKey(taskTitle)}`;
        if (existingTaskKeys.has(taskKey)) continue;
        existingTaskKeys.add(taskKey);

        const validPriority: TaskPriority =
          t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium';
        newTasks.push({
          id: makeMergeId('task', ++seq),
          subjectId,
          title: taskTitle,
          dueDate: todayYmd,
          priority: validPriority,
          estimatedMinutes: Math.max(10, Number(t.estimatedMinutes) || 30),
          completed: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  const nextState: StudyState =
    mode === 'replace'
      ? {
          ...prev,
          subjects: newSubjects.length > 0 ? newSubjects : prev.subjects,
          decks: newDecks,
          cards: newCards,
          notes: newNotes,
          tasks: newTasks,
          sessions: [],
          weakPoints: [],
          topicMastery: [],
          tutorMessages: [],
          chalkboardEntries: [],
          mockExamAttempts: [],
        }
      : {
          ...prev,
          subjects: [...prev.subjects, ...newSubjects],
          decks: [...newDecks, ...prev.decks],
          cards: [...newCards, ...prev.cards],
          notes: [...newNotes, ...prev.notes],
          tasks: [...newTasks, ...prev.tasks],
        };

  return {
    nextState,
    addedSubjectsCount: newSubjects.length,
    addedNotesCount: newNotes.length,
    addedDecksCount: newDecks.length,
    addedCardsCount: newCards.length,
    addedTasksCount: newTasks.length,
  };
}

/**
 * Pure local fallback that turns Drive subfolders and top-level files into subject plans
 * whenever AI analysis is temporarily unavailable or rate-limited.
 */
export function buildPlansFromDriveFoldersOnly(
  rootFolderName: string,
  tree: DriveMaterialTreeLike
): GeneratedSubjectPlan[] {
  const groups = new Map<string, string[]>();

  for (const folder of tree.folders) {
    if (folder.depth === 1 && folder.name.trim()) {
      groups.set(folder.name.trim(), []);
    }
  }

  const prefix = `${rootFolderName}/`;
  for (const file of tree.files) {
    const relative =
      file.folderPath === rootFolderName
        ? ''
        : file.folderPath.startsWith(prefix)
          ? file.folderPath.slice(prefix.length)
          : file.folderPath;
    const topFolder = relative.split('/').filter(Boolean)[0];
    const subjectName = (topFolder || file.name.replace(/\.[^/.]+$/, '')).trim();
    if (!subjectName) continue;
    const existing = groups.get(subjectName) ?? [];
    existing.push(file.name);
    groups.set(subjectName, existing);
  }

  return Array.from(groups.entries()).map(([name, fileNames], idx) => ({
    name,
    color: FOLDER_PALETTE[idx % FOLDER_PALETTE.length],
    sourceFiles: fileNames,
    note: {
      title: `Guia de estudo: ${name}`,
      cues: fileNames.map((f) => `- ${f}`).join('\n'),
      content:
        fileNames.length > 0
          ? `Arquivos encontrados na pasta do Google Drive:\n${fileNames.map((f) => `• ${f}`).join('\n')}`
          : `Pasta "${name}" sincronizada do Google Drive.`,
      summary: `Matéria organizada automaticamente a partir de ${fileNames.length} arquivo(s) em ${rootFolderName}.`,
    },
    flashcards: [],
    tasks: fileNames.slice(0, 3).map((f) => ({
      title: `Estudar material: ${f}`,
      estimatedMinutes: 30,
      priority: 'medium',
    })),
  }));
}

export function computeDriveTreeFingerprint(
  folderId: string,
  tree: DriveMaterialTreeLike
): string {
  const folderSig = tree.folders
    .map((f) => `${f.depth}:${f.folderPath}`)
    .sort()
    .join('|');
  const fileSig = tree.files
    .map((f) => `${f.id}:${f.name}:${f.size ?? ''}:${f.folderPath}`)
    .sort()
    .join('|');
  return `${folderId}::${tree.folders.length}:${tree.files.length}::${folderSig.length}:${fileSig.length}::${fileSig.slice(0, 400)}`;
}

// In-flight deduplication across App.tsx and DriveMaterialsView.tsx
const inFlightByFolder = new Map<string, Promise<DriveMaterialsAutoSyncResult>>();
let lastResultCache: DriveMaterialsAutoSyncResult | null = null;

export function getLastDriveMaterialsSyncResult(): DriveMaterialsAutoSyncResult | null {
  return lastResultCache;
}

export function resetDriveMaterialsSyncCacheForTest(): void {
  inFlightByFolder.clear();
  lastResultCache = null;
}

export interface SyncDriveMaterialsOptions {
  token: string;
  rootFolder: { id: string; name: string };
  forceReanalyze?: boolean;
}

/**
 * Automatically scans the Google Drive root folder, calls /api/analyze-drive-materials
 * (with automatic local folder-structure fallback on 429/transient errors), and returns
 * GeneratedSubjectPlan[] ready to merge idempotently into the workspace.
 */
export async function syncDriveMaterialsAndGeneratePlans(
  options: SyncDriveMaterialsOptions
): Promise<DriveMaterialsAutoSyncResult> {
  const { token, rootFolder, forceReanalyze } = options;
  const existingPromise = inFlightByFolder.get(rootFolder.id);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<DriveMaterialsAutoSyncResult> => {
    window.dispatchEvent(
      new CustomEvent('caderno-drive-materials-syncing', {
        detail: { folderId: rootFolder.id, folderName: rootFolder.name },
      })
    );

    const tree = await collectDriveTreeRecursively(token, rootFolder.id, rootFolder.name);
    const fingerprint = computeDriveTreeFingerprint(rootFolder.id, tree);

    if (
      !forceReanalyze &&
      lastResultCache &&
      lastResultCache.status === 'success' &&
      lastResultCache.fingerprint === fingerprint
    ) {
      return lastResultCache;
    }

    if (tree.files.length === 0 && tree.folders.length === 0) {
      const emptyResult: DriveMaterialsAutoSyncResult = {
        status: 'empty',
        folderId: rootFolder.id,
        folderName: rootFolder.name,
        fingerprint,
        summary: `Nenhum arquivo ou subpasta encontrado em "${rootFolder.name}".`,
        plans: [],
        stats: {
          totalFilesScanned: 0,
          totalFoldersScanned: 0,
          textFilesRead: 0,
          pdfFilesRead: 0,
        },
        usedFallback: false,
        syncedAt: new Date().toISOString(),
      };
      lastResultCache = emptyResult;
      return emptyResult;
    }

    const res = await apiFetch('/api/analyze-drive-materials', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Google-Access-Token': token,
      },
      body: JSON.stringify({
        folderName: rootFolder.name,
        folders: tree.folders.map((f) => ({
          name: f.name,
          folderPath: f.folderPath,
          depth: f.depth,
        })),
        files: tree.files.map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          folderPath: f.folderPath,
          size: f.size,
        })),
      }),
    });

    const data = await safeReadJsonResponse<any>(
      res,
      'Não foi possível ler a análise automática dos materiais do Drive.'
    );

    if (!res.ok) {
      if (res.status === 401 && String(data?.error || '').toLowerCase().includes('drive')) {
        throw new DriveAuthError('Sessão do Google Drive expirou. Reconecte para sincronizar.');
      }

      const parsedQuota = parseApiRateLimitOrFallback({
        status: res.status,
        data,
        defaultError: 'Análise com IA indisponível no momento; matérias sincronizadas pelas pastas do Drive.',
        defaultFallbackLabel: 'Estrutura local das pastas do Google Drive.',
      });

      const fallbackPlans = buildPlansFromDriveFoldersOnly(rootFolder.name, tree);
      const fallbackResult: DriveMaterialsAutoSyncResult = {
        status: 'fallback',
        folderId: rootFolder.id,
        folderName: rootFolder.name,
        fingerprint,
        summary: `${fallbackPlans.length} matéria(s) organizadas automaticamente pela estrutura de pastas do Drive.`,
        plans: fallbackPlans,
        stats: {
          totalFilesScanned: tree.files.length,
          totalFoldersScanned: tree.folders.length,
          textFilesRead: 0,
          pdfFilesRead: 0,
        },
        usedFallback: true,
        quotaInfo: {
          ...parsedQuota,
          usedFallback: true,
          fallbackLabel: 'Estrutura local das pastas do Google Drive.',
        },
        syncedAt: new Date().toISOString(),
      };
      lastResultCache = fallbackResult;
      return fallbackResult;
    }

    const plans = Array.isArray(data?.subjects) ? (data.subjects as GeneratedSubjectPlan[]) : [];
    const result: DriveMaterialsAutoSyncResult = {
      status: 'success',
      folderId: rootFolder.id,
      folderName: rootFolder.name,
      fingerprint,
      summary:
        typeof data?.summary === 'string' && data.summary.trim()
          ? data.summary
          : `${plans.length} matéria(s) sincronizadas automaticamente a partir do Google Drive.`,
      plans,
      stats: {
        totalFilesScanned: Number(data?.stats?.totalFilesScanned ?? tree.files.length),
        totalFoldersScanned: Number(data?.stats?.totalFoldersScanned ?? tree.folders.length),
        textFilesRead: Number(data?.stats?.textFilesRead ?? 0),
        pdfFilesRead: Number(data?.stats?.pdfFilesRead ?? 0),
      },
      usedFallback: false,
      syncedAt: new Date().toISOString(),
    };
    lastResultCache = result;
    return result;
  })();

  inFlightByFolder.set(rootFolder.id, run);
  try {
    return await run;
  } finally {
    inFlightByFolder.delete(rootFolder.id);
  }
}
