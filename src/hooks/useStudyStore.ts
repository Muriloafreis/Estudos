import { useEffect, useState } from 'react';
import { createSeedState } from '../data/seedData';
import {
  ChalkboardEntry,
  ChalkboardEntryDraft,
  Deck,
  ErrorRootCause,
  Flashcard,
  FocusSession,
  MockExamAttempt,
  RelatedReferenceItem,
  ResearchResult,
  ReviewRating,
  RevisionQuizItem,
  StudyNote,
  StudySettings,
  StudyState,
  StudyTask,
  Subject,
  TaskPriority,
  TopicMasteryRecord,
  TutorGuidedQuestion,
  TutorMessage,
  TutorSuggestedFlashcard,
  WeakPointRecord,
} from '../types/study';
import { readCustomOfficialDocs } from '../utils/officialDocsStorage';
import { buildPostErrorRemediationBundle } from '../utils/postErrorRemediation';
import { calculateNextReview } from '../utils/sm2';
import {
  compactTutorCachesForQuota,
  CURRENT_STUDY_SCHEMA_VERSION,
  migrateStudyState,
  recordStudyEntityDeletions,
  safeWriteLocalStorage,
  STORAGE_QUOTA_COMPACTED_EVENT,
  STORAGE_QUOTA_ERROR_EVENT,
} from '../utils/storageMigration';

export interface GeneratedSubjectPlan {
  name: string;
  color: string;
  sourceFiles: string[];
  note: {
    title: string;
    cues: string;
    content: string;
    summary: string;
  };
  flashcards: Array<{
    front: string;
    back: string;
    hint?: string;
  }>;
  tasks: Array<{
    title: string;
    estimatedMinutes: number;
    priority: string;
  }>;
}

const STORAGE_KEY = 'caderno_study_workspace_v1';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const LEGACY_SEED_SUBJECT_IDS = new Set(['subj-bio', 'subj-calc', 'subj-hist', 'subj-eng']);

function loadInitialState(): StudyState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...createSeedState(),
        customOfficialDocs: readCustomOfficialDocs(),
      };
    }
    const parsed = JSON.parse(raw) as StudyState;
    if (!parsed || !Array.isArray(parsed.subjects) || !parsed.settings) {
      return createSeedState();
    }

    // If localStorage still contains only the initial legacy mock subjects, reset to clean Drive-ready state
    const hasOnlyLegacySubjects =
      parsed.subjects.length > 0 &&
      parsed.subjects.every((s) => LEGACY_SEED_SUBJECT_IDS.has(s.id));

    if (hasOnlyLegacySubjects) {
      return {
        ...createSeedState(),
        schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
        customOfficialDocs: readCustomOfficialDocs(),
        settings: parsed.settings,
      };
    }

    return migrateStudyState(parsed, {
      rawSerializedForSnapshot: raw,
      legacyCustomDocs: readCustomOfficialDocs(),
    }).state;
  } catch {
    return createSeedState();
  }
}

export function useStudyStore() {
  const [state, setState] = useState<StudyState>(loadInitialState);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  useEffect(() => {
    const handleStorageError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        setStorageError(detail.message);
      }
    };
    const handleStorageCompacted = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        setStorageNotice(detail.message);
      }
    };
    window.addEventListener(STORAGE_QUOTA_ERROR_EVENT, handleStorageError);
    window.addEventListener(STORAGE_QUOTA_COMPACTED_EVENT, handleStorageCompacted);
    return () => {
      window.removeEventListener(STORAGE_QUOTA_ERROR_EVENT, handleStorageError);
      window.removeEventListener(STORAGE_QUOTA_COMPACTED_EVENT, handleStorageCompacted);
    };
  }, []);

  useEffect(() => {
    const result = safeWriteLocalStorage(STORAGE_KEY, JSON.stringify(state));
    if (result.ok) {
      setStorageError((prev) => (prev ? null : prev));
      if (result.compacted && result.message) {
        setStorageNotice(result.message);
      }
    } else {
      setStorageError(result.message);
    }
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.theme]);

  const getTrailOrder = (subjectName: string): number | null => {
    const clean = subjectName.trim().toLowerCase();
    if (/sc[-_\s]?200/.test(clean)) return 1;
    if (/sc[-_\s]?300/.test(clean)) return 2;
    if (/az[-_\s]?500/.test(clean)) return 3;
    if (/sc[-_\s]?401/.test(clean)) return 4;
    if (/sc[-_\s]?100/.test(clean)) return 5;
    const prefix = clean.match(/^([1-5])\.\s+/);
    return prefix ? Number(prefix[1]) : null;
  };

  const addSubject = (name: string, color: string) => {
    const nowIso = new Date().toISOString();
    const cleanName = name.trim();
    const newSubject: Subject = { id: makeId('subj'), name: cleanName, color, updatedAt: nowIso };
    const newOrder = getTrailOrder(cleanName);

    setState((prev) => {
      if (newOrder === null) {
        return { ...prev, subjects: [...prev.subjects, newSubject] };
      }

      const nextSubjects = [...prev.subjects];
      const insertBeforeIdx = nextSubjects.findIndex((s) => {
        const ord = getTrailOrder(s.name);
        return ord !== null && ord > newOrder;
      });
      if (insertBeforeIdx >= 0) {
        nextSubjects.splice(insertBeforeIdx, 0, newSubject);
        return { ...prev, subjects: nextSubjects };
      }

      let lastTrailIdx = -1;
      for (let i = 0; i < nextSubjects.length; i++) {
        if (getTrailOrder(nextSubjects[i].name) !== null) {
          lastTrailIdx = i;
        }
      }
      if (lastTrailIdx >= 0) {
        nextSubjects.splice(lastTrailIdx + 1, 0, newSubject);
        return { ...prev, subjects: nextSubjects };
      }

      return { ...prev, subjects: [...prev.subjects, newSubject] };
    });

    return newSubject;
  };

  const deleteSubject = (subjectId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const deletedDecks = prev.decks.filter((d) => d.subjectId === subjectId);
      const deletedDeckIds = new Set(deletedDecks.map((d) => d.id));
      const remainingDecks = prev.decks.filter((d) => d.subjectId !== subjectId);
      const remainingDeckIds = new Set(remainingDecks.map((d) => d.id));
      const deletedEntries = [
        { kind: 'subject', id: subjectId },
        ...deletedDecks.map((d) => ({ kind: 'deck', id: d.id })),
        ...prev.cards.filter((c) => deletedDeckIds.has(c.deckId)).map((c) => ({ kind: 'card', id: c.id })),
        ...prev.notes.filter((n) => n.subjectId === subjectId).map((n) => ({ kind: 'note', id: n.id })),
        ...prev.tasks.filter((t) => t.subjectId === subjectId).map((t) => ({ kind: 'task', id: t.id })),
      ];
      return {
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subjectId),
        decks: remainingDecks,
        cards: prev.cards.filter((c) => remainingDeckIds.has(c.deckId)),
        notes: prev.notes.filter((n) => n.subjectId !== subjectId),
        tasks: prev.tasks.filter((t) => t.subjectId !== subjectId),
        deletedRecords: recordStudyEntityDeletions(prev.deletedRecords, deletedEntries, nowIso),
      };
    });
  };

  const addDeck = (subjectId: string, title: string, description: string) => {
    const nowIso = new Date().toISOString();
    const deck: Deck = {
      id: makeId('deck'),
      subjectId,
      title: title.trim(),
      description: description.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({ ...prev, decks: [deck, ...prev.decks] }));
    return deck;
  };

  const deleteDeck = (deckId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const deletedEntries = [
        { kind: 'deck', id: deckId },
        ...prev.cards.filter((c) => c.deckId === deckId).map((c) => ({ kind: 'card', id: c.id })),
      ];
      return {
        ...prev,
        decks: prev.decks.filter((d) => d.id !== deckId),
        cards: prev.cards.filter((c) => c.deckId !== deckId),
        deletedRecords: recordStudyEntityDeletions(prev.deletedRecords, deletedEntries, nowIso),
      };
    });
  };

  const addCard = (deckId: string, front: string, back: string, hint?: string) => {
    const now = new Date().toISOString();
    const card: Flashcard = {
      id: makeId('card'),
      deckId,
      front: front.trim(),
      back: back.trim(),
      hint: hint?.trim() || undefined,
      intervalDays: 0,
      easeFactor: 2.5,
      repetitions: 0,
      nextReviewAt: now,
      createdAt: now,
      updatedAt: now,
    };
    setState((prev) => ({ ...prev, cards: [card, ...prev.cards] }));
    return card;
  };

  const updateCard = (cardId: string, front: string, back: string, hint?: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) =>
        c.id === cardId
          ? {
              ...c,
              front: front.trim(),
              back: back.trim(),
              hint: hint?.trim() || undefined,
              updatedAt: nowIso,
            }
          : c
      ),
    }));
  };

  const deleteCard = (cardId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      cards: prev.cards.filter((c) => c.id !== cardId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'card', id: cardId }],
        nowIso
      ),
    }));
  };

  const reviewCard = (cardId: string, rating: ReviewRating) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => {
        if (c.id !== cardId) return c;
        const updated = calculateNextReview(c, rating);
        return {
          ...updated,
          reviewCount: (c.reviewCount ?? 0) + 1,
          hardCount: (c.hardCount ?? 0) + (rating === 'hard' ? 1 : 0),
          updatedAt: nowIso,
        };
      }),
    }));
  };

  const addNote = (subjectId: string, title: string) => {
    const now = new Date().toISOString();
    const note: StudyNote = {
      id: makeId('note'),
      subjectId,
      title: title.trim() || 'Nova anotação',
      cues: '',
      content: '',
      summary: '',
      createdAt: now,
      updatedAt: now,
    };
    setState((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    return note;
  };

  const updateNote = (noteId: string, patch: Partial<Pick<StudyNote, 'title' | 'subjectId' | 'cues' | 'content' | 'summary'>>) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
      ),
    }));
  };

  const deleteNote = (noteId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== noteId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'note', id: noteId }],
        nowIso
      ),
    }));
  };

  const addTask = (taskInput: Omit<StudyTask, 'id' | 'completed' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    const task: StudyTask = {
      ...taskInput,
      id: makeId('task'),
      title: taskInput.title.trim(),
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
    return task;
  };

  const toggleTask = (taskId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed, updatedAt: nowIso } : t
      ),
    }));
  };

  const deleteTask = (taskId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'task', id: taskId }],
        nowIso
      ),
    }));
  };

  const logFocusSession = (subjectId: string, minutes: number, taskId?: string, note?: string) => {
    const nowIso = new Date().toISOString();
    const session: FocusSession = {
      id: makeId('sess'),
      subjectId,
      taskId: taskId || undefined,
      minutes,
      completedAt: nowIso,
      note: note?.trim() || undefined,
      updatedAt: nowIso,
    };
    setState((prev) => ({ ...prev, sessions: [session, ...prev.sessions] }));
    return session;
  };

  const deleteSession = (sessionId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'session', id: sessionId }],
        nowIso
      ),
    }));
  };

  const updateSettings = (patch: Partial<StudySettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      settingsUpdatedAt: new Date().toISOString(),
    }));
  };

  const resetToSeed = () => {
    setState(createSeedState());
  };

  const clearAllData = () => {
    setState((prev) => ({
      schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
      subjects: [{ id: 'subj-geral', name: 'Estudos Gerais', color: '#1D4ED8' }],
      decks: [],
      cards: [],
      notes: [],
      tasks: [],
      sessions: [],
      weakPoints: [],
      topicMastery: [],
      tutorMessages: [],
      chalkboardEntries: [],
      mockExamAttempts: [],
      researchCache: null,
      customOfficialDocs: [],
      settings: prev.settings,
    }));
  };

  const importState = (imported: StudyState) => {
    const migrated = migrateStudyState(imported, {
      legacyCustomDocs: readCustomOfficialDocs(),
    }).state;
    setState(migrated);
  };

  const applyGeneratedSubjects = (
    plans: GeneratedSubjectPlan[],
    mode: 'replace' | 'merge'
  ) => {
    const nowIso = new Date().toISOString();
    const d = new Date();
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const newSubjects: Subject[] = [];
    const newDecks: Deck[] = [];
    const newCards: Flashcard[] = [];
    const newNotes: StudyNote[] = [];
    const newTasks: StudyTask[] = [];

    for (const plan of plans) {
      const cleanName = plan.name.trim();
      if (!cleanName) continue;

      const existingSubject =
        mode === 'merge'
          ? state.subjects.find((s) => s.name.toLowerCase() === cleanName.toLowerCase())
          : undefined;

      const subjectId = existingSubject ? existingSubject.id : makeId('subj');

      if (!existingSubject) {
        newSubjects.push({
          id: subjectId,
          name: cleanName,
          color: /^#[0-9A-Fa-f]{6}$/.test(plan.color) ? plan.color : '#1D4ED8',
          updatedAt: nowIso,
        });
      }

      if (plan.note && (plan.note.title || plan.note.content)) {
        newNotes.push({
          id: makeId('note'),
          subjectId,
          title: plan.note.title || `Resumo de ${cleanName}`,
          cues: plan.note.cues || '',
          content: plan.note.content || '',
          summary: plan.note.summary || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (Array.isArray(plan.flashcards) && plan.flashcards.length > 0) {
        const deckId = makeId('deck');
        newDecks.push({
          id: deckId,
          subjectId,
          title: `${cleanName} · Revisão Drive`,
          description:
            plan.sourceFiles.length > 0
              ? `Baseado em: ${plan.sourceFiles.slice(0, 3).join(', ')}`
              : 'Gerado a partir dos materiais do Google Drive.',
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        for (const fc of plan.flashcards) {
          if (!fc.front || !fc.back) continue;
          newCards.push({
            id: makeId('card'),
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

      if (Array.isArray(plan.tasks)) {
        for (const t of plan.tasks) {
          if (!t.title) continue;
          const validPriority: TaskPriority =
            t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium';
          newTasks.push({
            id: makeId('task'),
            subjectId,
            title: t.title.trim(),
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

    setState((prev) => {
      if (mode === 'replace') {
        return {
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
        };
      }
      return {
        ...prev,
        subjects: [...prev.subjects, ...newSubjects],
        decks: [...newDecks, ...prev.decks],
        cards: [...newCards, ...prev.cards],
        notes: [...newNotes, ...prev.notes],
        tasks: [...newTasks, ...prev.tasks],
      };
    });
  };

  const upsertWeakPoints = (
    incoming: Array<{
      subjectId: string;
      topic: string;
      evidence: string;
      actionPlan: string;
      severity: 'high' | 'medium';
      rootCause?: ErrorRootCause;
    }>,
    replaceUnresolved = false
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const existing = prev.weakPoints ?? [];
      const base = replaceUnresolved
        ? existing.filter((w) => w.severity === 'resolved')
        : [...existing];

      for (const item of incoming) {
        const cleanTopic = String(item?.topic ?? '').trim();
        if (!cleanTopic) continue;
        const idx = base.findIndex(
          (w) =>
            w.subjectId === item.subjectId &&
            w.topic.toLowerCase() === cleanTopic.toLowerCase()
        );
        const record: WeakPointRecord = {
          id: idx >= 0 ? base[idx].id : makeId('wp'),
          subjectId: item.subjectId,
          topic: cleanTopic,
          evidence: String(item?.evidence ?? '').trim(),
          actionPlan: String(item?.actionPlan ?? '').trim(),
          severity: item.severity,
          rootCause: item.rootCause ?? (idx >= 0 ? base[idx].rootCause : undefined),
          updatedAt: nowIso,
        };
        if (idx >= 0) {
          base[idx] = record;
        } else {
          base.unshift(record);
        }
      }

      return { ...prev, weakPoints: base };
    });
  };

  const resolveWeakPoint = (weakPointId: string) => {
    setState((prev) => ({
      ...prev,
      weakPoints: (prev.weakPoints ?? []).map((w) =>
        w.id === weakPointId
          ? { ...w, severity: w.severity === 'resolved' ? 'medium' : 'resolved', updatedAt: new Date().toISOString() }
          : w
      ),
    }));
  };

  const deleteWeakPoint = (weakPointId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      weakPoints: (prev.weakPoints ?? []).filter((w) => w.id !== weakPointId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'weakPoint', id: weakPointId }],
        nowIso
      ),
    }));
  };

  const appendTutorMessages = (msgs: TutorMessage[]) => {
    const nowIso = new Date().toISOString();
    const stamped = msgs.map((m) => ({ ...m, updatedAt: m.updatedAt ?? nowIso }));
    setState((prev) => ({
      ...prev,
      tutorMessages: [...(prev.tutorMessages ?? []), ...stamped].slice(-40),
    }));
  };

  const clearTutorMessages = () => {
    setState((prev) => ({
      ...prev,
      tutorMessages: [],
    }));
  };

  const answerTutorGuidedQuestion = (
    messageId: string,
    optionIndex: number,
    questionIndex?: number
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tutorMessages: (prev.tutorMessages ?? []).map((m) => {
        if (m.id !== messageId) return m;
        if (typeof questionIndex === 'number' && Array.isArray(m.guidedQuestions)) {
          return {
            ...m,
            updatedAt: nowIso,
            guidedQuestions: m.guidedQuestions.map((q, idx) =>
              idx === questionIndex ? { ...q, selectedOptionIndex: optionIndex } : q
            ),
          };
        }
        if (!m.guidedQuestion) return m;
        return {
          ...m,
          updatedAt: nowIso,
          guidedQuestion: {
            ...m.guidedQuestion,
            selectedOptionIndex: optionIndex,
          },
        };
      }),
    }));
  };

  const markTutorQuestionDoubt = (messageId: string, questionIndex?: number) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tutorMessages: (prev.tutorMessages ?? []).map((m) => {
        if (m.id !== messageId) return m;
        if (typeof questionIndex === 'number' && Array.isArray(m.guidedQuestions)) {
          return {
            ...m,
            updatedAt: nowIso,
            guidedQuestions: m.guidedQuestions.map((q, idx) =>
              idx === questionIndex ? { ...q, answeredWithDoubt: true } : q
            ),
          };
        }
        if (!m.guidedQuestion) return m;
        return {
          ...m,
          updatedAt: nowIso,
          guidedQuestion: {
            ...m.guidedQuestion,
            answeredWithDoubt: true,
          },
        };
      }),
    }));
  };

  const markTutorTrapSaved = (messageId: string, questionIndex?: number) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tutorMessages: (prev.tutorMessages ?? []).map((m) => {
        if (m.id !== messageId) return m;
        if (typeof questionIndex === 'number' && Array.isArray(m.guidedQuestions)) {
          return {
            ...m,
            updatedAt: nowIso,
            guidedQuestions: m.guidedQuestions.map((q, idx) =>
              idx === questionIndex ? { ...q, savedTrapToStudy: true } : q
            ),
          };
        }
        if (!m.guidedQuestion) return m;
        return {
          ...m,
          updatedAt: nowIso,
          guidedQuestion: {
            ...m.guidedQuestion,
            savedTrapToStudy: true,
          },
        };
      }),
    }));
  };

  const recordQuestionOutcome = (params: {
    certCode: string;
    subjectId: string;
    domain: string;
    subtopic: string;
    isCorrect: boolean;
    withDoubt?: boolean;
    rootCause?: ErrorRootCause;
    company?: string;
    questionSummary?: string;
    goldenRule?: string;
    chosenOptionText?: string;
    correctOptionText?: string;
  }) => {
    const cleanSubtopic = String(params.subtopic ?? '').trim();
    const cleanDomain = String(params.domain ?? '').trim() || 'Domínio Geral';
    const cleanCert = String(params.certCode ?? '').trim() || 'geral';
    if (!cleanSubtopic) return;

    const norm = (v: string) =>
      v
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const nowIso = new Date().toISOString();
    const targetSubKey = norm(cleanSubtopic);
    const targetCertKey = norm(cleanCert);

    setState((prev) => {
      const existingList = [...(prev.topicMastery ?? [])];
      const idx = existingList.findIndex(
        (rec) => norm(rec.certCode) === targetCertKey && norm(rec.subtopic) === targetSubKey
      );
      const prevRec = idx >= 0 ? existingList[idx] : null;
      const confidentCorrect = params.isCorrect && !params.withDoubt;

      const nextRootCauseCounts: Partial<Record<ErrorRootCause, number>> = {
        ...(prevRec?.rootCauseCounts ?? {}),
      };
      if (params.rootCause) {
        nextRootCauseCounts[params.rootCause] =
          (nextRootCauseCounts[params.rootCause] ?? 0) + 1;
      }

      let updatedRecord: TopicMasteryRecord;
      if (params.withDoubt && prevRec && params.isCorrect) {
        // User already answered right then flagged doubt: keep attempts same, convert hit into doubt
        const nextConsecutive = 0;
        updatedRecord = {
          ...prevRec,
          doubtCount: prevRec.doubtCount + 1,
          consecutiveCorrect: nextConsecutive,
          gapWeight: Math.min(20, prevRec.gapWeight + 3),
          mastered: false,
          rootCauseCounts:
            Object.keys(nextRootCauseCounts).length > 0 ? nextRootCauseCounts : undefined,
          lastCompanyUsed: params.company || prevRec.lastCompanyUsed,
          lastAttemptAt: nowIso,
          updatedAt: nowIso,
        };
      } else {
        const nextAttempts = (prevRec?.attempts ?? 0) + 1;
        const nextCorrect = (prevRec?.correctCount ?? 0) + (params.isCorrect ? 1 : 0);
        const nextWrong = (prevRec?.wrongCount ?? 0) + (!params.isCorrect ? 1 : 0);
        const nextDoubt = (prevRec?.doubtCount ?? 0) + (params.withDoubt ? 1 : 0);
        const nextConsecutive = confidentCorrect ? (prevRec?.consecutiveCorrect ?? 0) + 1 : 0;
        const nextGapWeight = confidentCorrect
          ? Math.max(0, (prevRec?.gapWeight ?? 2) - 2)
          : Math.min(20, (prevRec?.gapWeight ?? 0) + (!params.isCorrect ? 4 : 3));
        const nextMastered = confidentCorrect && nextConsecutive >= 2;

        updatedRecord = {
          id: prevRec?.id ?? makeId('tm'),
          certCode: cleanCert,
          subjectId: params.subjectId || prevRec?.subjectId || '',
          domain: cleanDomain,
          subtopic: cleanSubtopic,
          attempts: nextAttempts,
          correctCount: nextCorrect,
          wrongCount: nextWrong,
          doubtCount: nextDoubt,
          consecutiveCorrect: nextConsecutive,
          gapWeight: nextGapWeight,
          mastered: nextMastered,
          rootCauseCounts:
            Object.keys(nextRootCauseCounts).length > 0 ? nextRootCauseCounts : undefined,
          lastQuestionSummary: params.questionSummary?.slice(0, 180) || prevRec?.lastQuestionSummary,
          lastCompanyUsed: params.company || prevRec?.lastCompanyUsed,
          lastAttemptAt: nowIso,
          updatedAt: nowIso,
        };
      }

      if (idx >= 0) {
        existingList[idx] = updatedRecord;
      } else {
        existingList.unshift(updatedRecord);
      }

      // Sync with weakPoints automatically
      const nextWeakPoints = [...(prev.weakPoints ?? [])];
      const wpSubjId = params.subjectId || prev.subjects[0]?.id || '';
      const wpIdx = nextWeakPoints.findIndex(
        (w) =>
          (!wpSubjId || w.subjectId === wpSubjId) &&
          (norm(w.topic) === targetSubKey ||
            norm(w.topic).includes(targetSubKey) ||
            targetSubKey.includes(norm(w.topic)))
      );

      if (!confidentCorrect && wpSubjId) {
        const evidenceText = !params.isCorrect
          ? `Erro no simulado (${params.company || cleanDomain}): marcou "${(params.chosenOptionText ?? '').slice(0, 90)}" em vez de "${(params.correctOptionText ?? '').slice(0, 90)}".`
          : `Marcado com dúvida no simulado (${params.company || cleanDomain}). Precisa acertar 2 seguidas para dominar.`;
        const actionPlanText =
          params.goldenRule?.trim() ||
          `Refazer cenário prático de "${cleanSubtopic}" com nova empresa até atingir 2 acertos consecutivos.`;

        if (wpIdx >= 0) {
          nextWeakPoints[wpIdx] = {
            ...nextWeakPoints[wpIdx],
            evidence: evidenceText,
            actionPlan: actionPlanText,
            severity: updatedRecord.wrongCount >= 2 || !params.isCorrect ? 'high' : 'medium',
            rootCause: params.rootCause ?? nextWeakPoints[wpIdx].rootCause,
            updatedAt: nowIso,
          };
        } else {
          nextWeakPoints.unshift({
            id: makeId('wp'),
            subjectId: wpSubjId,
            topic: cleanSubtopic,
            evidence: evidenceText,
            actionPlan: actionPlanText,
            severity: !params.isCorrect ? 'high' : 'medium',
            rootCause: params.rootCause,
            updatedAt: nowIso,
          });
        }
      } else if (updatedRecord.mastered && wpIdx >= 0 && nextWeakPoints[wpIdx].severity !== 'resolved') {
        nextWeakPoints[wpIdx] = {
          ...nextWeakPoints[wpIdx],
          severity: 'resolved',
          evidence: `Dominado após ${updatedRecord.consecutiveCorrect} acertos consecutivos sem dúvida.`,
          updatedAt: nowIso,
        };
      }

      return {
        ...prev,
        topicMastery: existingList,
        weakPoints: nextWeakPoints,
      };
    });
  };

  const saveTutorSuggestedFlashcard = (
    messageId: string,
    subjectId: string,
    cardData: TutorSuggestedFlashcard
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      let targetDeck = prev.decks.find((d) => d.subjectId === subjectId);
      const nextDecks = [...prev.decks];

      if (!targetDeck) {
        const subj = prev.subjects.find((s) => s.id === subjectId);
        targetDeck = {
          id: makeId('deck'),
          subjectId,
          title: `${subj?.name ?? 'Estudos'} · Reforço com Professor`,
          description: 'Cartões criados durante as sessões de tutoria para reforçar pontos fracos.',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextDecks.unshift(targetDeck);
      }

      const newCard: Flashcard = {
        id: makeId('card'),
        deckId: targetDeck.id,
        front: String(cardData?.front ?? '').trim(),
        back: String(cardData?.back ?? '').trim(),
        hint: cardData?.hint ? String(cardData.hint).trim() || undefined : undefined,
        intervalDays: 0,
        easeFactor: 2.5,
        repetitions: 0,
        nextReviewAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      return {
        ...prev,
        decks: nextDecks,
        cards: [newCard, ...prev.cards],
        tutorMessages: (prev.tutorMessages ?? []).map((m) =>
          m.id === messageId ? { ...m, savedFlashcard: true, updatedAt: nowIso } : m
        ),
      };
    });
  };

  const setResearchCache = (result: ResearchResult | null) => {
    setState((prev) => ({
      ...prev,
      researchCache: result,
    }));
  };

  const mergeResearchCache = (
    incoming: ResearchResult,
    targetSubjectIds: string[],
    targetSubjectNames: string[]
  ) => {
    const idSet = new Set(targetSubjectIds);
    const nameSet = new Set(targetSubjectNames.map((n) => n.trim().toLowerCase()));

    setState((prev) => {
      const existing = prev.researchCache;
      if (!existing || targetSubjectIds.length >= prev.subjects.length) {
        return { ...prev, researchCache: incoming };
      }

      const keptUpdates = existing.updates.filter((u) => !idSet.has(u.baseSubjectId));
      const keptRelated = existing.relatedMaterials.filter(
        (r) => !r.baseSubjectNames.some((bn) => nameSet.has(bn.trim().toLowerCase()))
      );

      const mergedSourcesMap = new Map<string, { title: string; uri: string }>();
      for (const s of existing.groundingSources) mergedSourcesMap.set(s.uri, s);
      for (const s of incoming.groundingSources) mergedSourcesMap.set(s.uri, s);

      return {
        ...prev,
        researchCache: {
          searchedAt: incoming.searchedAt,
          scopeLabel: incoming.scopeLabel,
          overview: incoming.overview,
          updates: [...incoming.updates, ...keptUpdates],
          relatedMaterials: [...incoming.relatedMaterials, ...keptRelated],
          groundingSources: Array.from(mergedSourcesMap.values()),
          usedFallback: incoming.usedFallback,
          notice: incoming.notice,
        },
      };
    });
  };

  const addStructuredNote = (
    subjectId: string,
    title: string,
    cues: string,
    content: string,
    summary: string
  ) => {
    const now = new Date().toISOString();
    const note: StudyNote = {
      id: makeId('note'),
      subjectId,
      title: String(title ?? '').trim() || 'Referência atualizada',
      cues: String(cues ?? '').trim(),
      content: String(content ?? '').trim(),
      summary: String(summary ?? '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    setState((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    return note;
  };

  const createSubjectFromResearch = (item: RelatedReferenceItem): Subject => {
    const nowIso = new Date().toISOString();
    const d = new Date();
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const cleanName = item.title.trim();
    const existing = state.subjects.find(
      (s) => s.name.toLowerCase() === cleanName.toLowerCase()
    );
    const subjectId = existing ? existing.id : makeId('subj');
    const color = /^#[0-9A-Fa-f]{6}$/.test(item.suggestedColor)
      ? item.suggestedColor
      : '#0284C7';

    const newSubject: Subject = existing ?? {
      id: subjectId,
      name: cleanName,
      color,
      updatedAt: nowIso,
    };

    const noteContent = [
      item.content,
      item.sourceUrl ? `\nFonte oficial / referência: ${item.sourceTitle || item.sourceUrl}\n${item.sourceUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const newNote: StudyNote = {
      id: makeId('note'),
      subjectId,
      title: `Referência: ${cleanName}`,
      cues: item.cues || `- Relação com: ${item.baseSubjectNames.join(', ')}`,
      content: noteContent,
      summary: `${item.relationExplanation} ${item.summary}`.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newTasks: StudyTask[] = (item.tasks ?? []).map((t) => ({
      id: makeId('task'),
      subjectId,
      title: t.title.trim(),
      dueDate: todayYmd,
      priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
      estimatedMinutes: Math.max(10, Number(t.estimatedMinutes) || 30),
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    setState((prev) => ({
      ...prev,
      subjects: existing ? prev.subjects : [...prev.subjects, newSubject],
      notes: [newNote, ...prev.notes],
      tasks: [...newTasks, ...prev.tasks],
    }));

    return newSubject;
  };

  const addChalkboardEntry = (draft: ChalkboardEntryDraft): ChalkboardEntry => {
    const nowIso = draft.createdAt ?? new Date().toISOString();
    const existingList = state.chalkboardEntries ?? [];
    const maxOrderForSubject = existingList
      .filter((e) => e.subjectId === draft.subjectId)
      .reduce((max, e) => (e.orderNumber > max ? e.orderNumber : max), 0);

    const safeSubjectName = String(draft?.subjectName ?? '').trim() || 'Estudos Gerais';
    const newEntry: ChalkboardEntry = {
      id: makeId('lousa'),
      subjectId: String(draft?.subjectId ?? ''),
      subjectName: safeSubjectName,
      orderNumber: maxOrderForSubject + 1,
      origin: draft?.origin === 'revisao' ? 'revisao' : 'estudo',
      sourceLabel: String(draft?.sourceLabel ?? '').trim() || 'Anotação de aula',
      topic: String(draft?.topic ?? '').trim() || safeSubjectName,
      title:
        String(draft?.title ?? '').trim() ||
        `${safeSubjectName} — Quadro ${maxOrderForSubject + 1}`,
      objective: String(draft?.objective ?? '').trim(),
      centralConcept: String(draft?.centralConcept ?? '').trim(),
      schemeGroups: Array.isArray(draft?.schemeGroups) ? draft.schemeGroups : [],
      comparisons: Array.isArray(draft?.comparisons) ? draft.comparisons : [],
      workedExample: String(draft?.workedExample ?? '').trim(),
      threeLineSummary: String(draft?.threeLineSummary ?? '').trim(),
      memorizeItems: Array.isArray(draft?.memorizeItems) ? draft.memorizeItems : [],
      copiedToPhysicalNotebook: Boolean(draft?.copiedToPhysicalNotebook),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setState((prev) => {
      const current = prev.chalkboardEntries ?? [];
      // Prevent exact duplicate back-to-back creation for same title & origin within 2 minutes
      const duplicate = current.find(
        (e) =>
          e.subjectId === newEntry.subjectId &&
          e.origin === newEntry.origin &&
          e.title.toLowerCase() === newEntry.title.toLowerCase() &&
          Math.abs(new Date(newEntry.createdAt).getTime() - new Date(e.createdAt).getTime()) < 120000
      );
      if (duplicate) return prev;

      const latestMax = current
        .filter((e) => e.subjectId === newEntry.subjectId)
        .reduce((max, e) => (e.orderNumber > max ? e.orderNumber : max), 0);

      return {
        ...prev,
        chalkboardEntries: [
          { ...newEntry, orderNumber: latestMax + 1 },
          ...current,
        ],
      };
    });

    return newEntry;
  };

  const toggleChalkboardCopied = (entryId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      chalkboardEntries: (prev.chalkboardEntries ?? []).map((entry) =>
        entry.id === entryId
          ? {
              ...entry,
              copiedToPhysicalNotebook: !entry.copiedToPhysicalNotebook,
              updatedAt: nowIso,
            }
          : entry
      ),
    }));
  };

  const deleteChalkboardEntry = (entryId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      chalkboardEntries: (prev.chalkboardEntries ?? []).filter((entry) => entry.id !== entryId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'chalkboard', id: entryId }],
        nowIso
      ),
    }));
  };

  const savePostErrorRemediation = (params: {
    messageId?: string;
    questionIndex?: number;
    subjectId: string;
    certKey: string;
    question: TutorGuidedQuestion | RevisionQuizItem;
    chosenOptionIndex?: number;
    isCorrect: boolean;
    withDoubt?: boolean;
  }) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const subj = prev.subjects.find((s) => s.id === params.subjectId);
      const subjectName = subj?.name ?? params.certKey;
      const { flashcard, chalkboardDraft } = buildPostErrorRemediationBundle({
        certKey: params.certKey,
        subjectId: params.subjectId,
        subjectName,
        question: params.question,
        chosenOptionIndex: params.chosenOptionIndex,
      });

      let targetDeck = prev.decks.find((d) => d.subjectId === params.subjectId);
      const nextDecks = [...prev.decks];
      if (!targetDeck) {
        targetDeck = {
          id: makeId('deck'),
          subjectId: params.subjectId,
          title: `${subjectName} · Reforço com Professor`,
          description: 'Cartões criados durante as sessões de tutoria para reforçar pontos fracos.',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextDecks.unshift(targetDeck);
      }

      const normalizedFront = flashcard.front.trim().toLowerCase();
      const cardExists = prev.cards.some(
        (c) => c.deckId === targetDeck!.id && c.front.trim().toLowerCase() === normalizedFront
      );
      const nextCards = cardExists
        ? prev.cards
        : [
            {
              id: makeId('card'),
              deckId: targetDeck.id,
              front: flashcard.front,
              back: flashcard.back,
              hint: flashcard.hint,
              intervalDays: 0,
              easeFactor: 2.5,
              repetitions: 0,
              hardCount: !params.isCorrect || params.withDoubt ? 1 : 0,
              nextReviewAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            ...prev.cards,
          ];

      const currentBoards = prev.chalkboardEntries ?? [];
      const boardDuplicate = currentBoards.some(
        (e) =>
          e.subjectId === params.subjectId &&
          e.origin === 'revisao' &&
          e.title.trim().toLowerCase() === chalkboardDraft.title.trim().toLowerCase() &&
          e.workedExample.trim().slice(0, 120) ===
            chalkboardDraft.workedExample.trim().slice(0, 120)
      );
      const latestMax = currentBoards
        .filter((e) => e.subjectId === params.subjectId)
        .reduce((max, e) => (e.orderNumber > max ? e.orderNumber : max), 0);

      const nextBoards = boardDuplicate
        ? currentBoards
        : [
            {
              id: makeId('lousa'),
              subjectId: params.subjectId,
              subjectName,
              orderNumber: latestMax + 1,
              origin: chalkboardDraft.origin,
              sourceLabel: chalkboardDraft.sourceLabel,
              topic: chalkboardDraft.topic,
              title: chalkboardDraft.title,
              objective: chalkboardDraft.objective,
              centralConcept: chalkboardDraft.centralConcept,
              schemeGroups: chalkboardDraft.schemeGroups,
              comparisons: chalkboardDraft.comparisons,
              workedExample: chalkboardDraft.workedExample,
              threeLineSummary: chalkboardDraft.threeLineSummary,
              memorizeItems: chalkboardDraft.memorizeItems,
              officialSources: chalkboardDraft.officialSources,
              copiedToPhysicalNotebook: false,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            ...currentBoards,
          ];

      const nextMessages = params.messageId
        ? (prev.tutorMessages ?? []).map((m) => {
            if (m.id !== params.messageId) return m;
            if (typeof params.questionIndex === 'number' && Array.isArray(m.guidedQuestions)) {
              return {
                ...m,
                updatedAt: nowIso,
                guidedQuestions: m.guidedQuestions.map((q, idx) =>
                  idx === params.questionIndex ? { ...q, savedTrapToStudy: true } : q
                ),
              };
            }
            if (!m.guidedQuestion) return m;
            return {
              ...m,
              updatedAt: nowIso,
              guidedQuestion: {
                ...m.guidedQuestion,
                savedTrapToStudy: true,
              },
            };
          })
        : prev.tutorMessages;

      return {
        ...prev,
        decks: nextDecks,
        cards: nextCards,
        chalkboardEntries: nextBoards,
        tutorMessages: nextMessages,
      };
    });
  };

  const compactLocalCaches = () => {
    const report = compactTutorCachesForQuota();
    if (report.compacted) {
      setStorageNotice(
        `Caches do Professor compactados (${Math.max(1, Math.round(report.freedBytes / 1024))} KB liberados).`
      );
    }
    return report;
  };

  const updateWeakPointRootCause = (weakPointId: string, rootCause: ErrorRootCause) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      weakPoints: (prev.weakPoints ?? []).map((w) =>
        w.id === weakPointId ? { ...w, rootCause, updatedAt: nowIso } : w
      ),
    }));
  };

  const saveMockExamAttempt = (attempt: MockExamAttempt) => {
    const nowIso = new Date().toISOString();
    const normalizedAttempt: MockExamAttempt = {
      ...attempt,
      id: attempt.id || makeId('mock'),
      updatedAt: attempt.updatedAt ?? nowIso,
    };
    setState((prev) => {
      const existing = prev.mockExamAttempts ?? [];
      const idx = existing.findIndex((item) => item.id === normalizedAttempt.id);
      const next =
        idx >= 0
          ? existing.map((item, i) => (i === idx ? normalizedAttempt : item))
          : [normalizedAttempt, ...existing].slice(0, 40);
      return {
        ...prev,
        mockExamAttempts: next,
      };
    });
  };

  const deleteMockExamAttempt = (attemptId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      mockExamAttempts: (prev.mockExamAttempts ?? []).filter((a) => a.id !== attemptId),
      deletedRecords: recordStudyEntityDeletions(
        prev.deletedRecords,
        [{ kind: 'mockExam', id: attemptId }],
        nowIso
      ),
    }));
  };

  const saveReviewedFlashcardsBatch = (params: {
    subjectId: string;
    deckId?: string;
    newDeckTitle?: string;
    cards: Array<{ front: string; back: string; hint?: string }>;
  }): { deckId: string; addedCount: number } => {
    const validCards = (params.cards ?? [])
      .map((c) => ({
        front: String(c.front ?? '').trim(),
        back: String(c.back ?? '').trim(),
        hint: c.hint ? String(c.hint).trim() || undefined : undefined,
      }))
      .filter((c) => c.front.length > 0 && c.back.length > 0);

    if (validCards.length === 0) {
      return { deckId: params.deckId || '', addedCount: 0 };
    }

    const nowIso = new Date().toISOString();
    let resolvedDeckId = params.deckId || '';
    let addedCount = 0;

    setState((prev) => {
      const nextDecks = [...prev.decks];
      let targetDeck = resolvedDeckId
        ? nextDecks.find((d) => d.id === resolvedDeckId)
        : nextDecks.find((d) => d.subjectId === params.subjectId);

      if (!targetDeck || (params.newDeckTitle && !params.deckId)) {
        const subj = prev.subjects.find((s) => s.id === params.subjectId);
        targetDeck = {
          id: makeId('deck'),
          subjectId: params.subjectId || prev.subjects[0]?.id || 'subj-geral',
          title:
            params.newDeckTitle?.trim() ||
            `${subj?.name ?? 'Estudos'} · Revisão Ativa`,
          description: 'Baralho SM-2 criado a partir de revisões de anotações e simulados.',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextDecks.unshift(targetDeck);
      }

      resolvedDeckId = targetDeck.id;
      const existingFronts = new Set(
        prev.cards
          .filter((c) => c.deckId === targetDeck!.id)
          .map((c) => c.front.trim().toLowerCase())
      );

      const createdCards: Flashcard[] = [];
      for (const item of validCards) {
        const key = item.front.toLowerCase();
        if (existingFronts.has(key)) continue;
        existingFronts.add(key);
        createdCards.push({
          id: makeId('card'),
          deckId: targetDeck.id,
          front: item.front,
          back: item.back,
          hint: item.hint,
          intervalDays: 0,
          easeFactor: 2.5,
          repetitions: 0,
          nextReviewAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      addedCount = createdCards.length;
      if (createdCards.length === 0) return prev;

      return {
        ...prev,
        decks: nextDecks,
        cards: [...createdCards, ...prev.cards],
      };
    });

    return { deckId: resolvedDeckId, addedCount };
  };

  return {
    state,
    storageError,
    storageNotice,
    dismissStorageError: () => setStorageError(null),
    dismissStorageNotice: () => setStorageNotice(null),
    compactLocalCaches,
    addSubject,
    deleteSubject,
    addDeck,
    deleteDeck,
    addCard,
    updateCard,
    deleteCard,
    reviewCard,
    addNote,
    addStructuredNote,
    updateNote,
    deleteNote,
    addTask,
    toggleTask,
    deleteTask,
    logFocusSession,
    deleteSession,
    updateSettings,
    resetToSeed,
    clearAllData,
    importState,
    applyGeneratedSubjects,
    upsertWeakPoints,
    updateWeakPointRootCause,
    resolveWeakPoint,
    deleteWeakPoint,
    appendTutorMessages,
    clearTutorMessages,
    answerTutorGuidedQuestion,
    markTutorQuestionDoubt,
    markTutorTrapSaved,
    recordQuestionOutcome,
    saveTutorSuggestedFlashcard,
    savePostErrorRemediation,
    saveMockExamAttempt,
    deleteMockExamAttempt,
    saveReviewedFlashcardsBatch,
    setResearchCache,
    mergeResearchCache,
    createSubjectFromResearch,
    addChalkboardEntry,
    toggleChalkboardCopied,
    deleteChalkboardEntry,
  };
}
