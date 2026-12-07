import { FileText, GraduationCap, Layers, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Deck, StudyNote, Subject } from '../types/study';
import {
  FlashcardDraftItem,
  generateFlashcardDraftsFromCornellNote,
} from '../utils/cornellFlashcards';
import { FlashcardDraftReviewModal } from './FlashcardDraftReviewModal';

interface NotesViewProps {
  subjects: Subject[];
  notes: StudyNote[];
  decks?: Deck[];
  selectedNoteId?: string | null;
  onSelectNote?: (noteId: string | null) => void;
  onAddNote: (subjectId: string, title: string) => StudyNote;
  onUpdateNote: (
    noteId: string,
    patch: Partial<Pick<StudyNote, 'title' | 'subjectId' | 'cues' | 'content' | 'summary'>>
  ) => void;
  onDeleteNote: (noteId: string) => void;
  onSaveReviewedFlashcards?: (params: {
    subjectId: string;
    deckId?: string;
    newDeckTitle?: string;
    cards: Array<{ front: string; back: string; hint?: string }>;
  }) => { deckId: string; addedCount: number };
  onDeepDiveInTutor?: (note: StudyNote) => void;
  onShowToast?: (msg: string) => void;
}

export function NotesView({
  subjects,
  notes,
  decks = [],
  selectedNoteId,
  onSelectNote,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onSaveReviewedFlashcards,
  onDeepDiveInTutor,
  onShowToast,
}: NotesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [localActiveNoteId, setLocalActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [flashcardDraftModalOpen, setFlashcardDraftModalOpen] = useState(false);
  const [flashcardDrafts, setFlashcardDrafts] = useState<FlashcardDraftItem[]>([]);

  const activeNoteId = selectedNoteId !== undefined ? selectedNoteId : localActiveNoteId;
  const setActiveNoteId = (id: string | null) => {
    setLocalActiveNoteId(id);
    onSelectNote?.(id);
  };

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const filteredNotes = notes.filter((n) => {
    const matchesSubject = subjectFilter === 'all' || n.subjectId === subjectFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.cues.toLowerCase().includes(q) ||
      n.summary.toLowerCase().includes(q);
    return matchesSubject && matchesQuery;
  });

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? filteredNotes[0] ?? null;

  const handleCreateNote = () => {
    const subjId = subjectFilter !== 'all' ? subjectFilter : subjects[0]?.id;
    if (!subjId) {
      onShowToast?.('Crie ou importe uma matéria primeiro para vincular sua anotação.');
      return;
    }
    const created = onAddNote(subjId, 'Nova anotação de estudo');
    setActiveNoteId(created.id);
  };

  const handleOpenCornellFlashcards = () => {
    if (!activeNote) return;
    const subjName = subjectMap.get(activeNote.subjectId)?.name ?? 'Estudos';
    const drafts = generateFlashcardDraftsFromCornellNote(activeNote, subjName);
    setFlashcardDrafts(drafts);
    setFlashcardDraftModalOpen(true);
  };

  const wordCount = activeNote
    ? `${activeNote.cues} ${activeNote.content} ${activeNote.summary}`
        .trim()
        .split(/\s+/)
        .filter(Boolean).length
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Notes Directory */}
      <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Notas ({filteredNotes.length})
          </h3>
          <button
            type="button"
            onClick={handleCreateNote}
            disabled={subjects.length === 0}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nova nota</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar nas anotações..."
              aria-label="Buscar nas anotações"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filtrar anotações por matéria"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">Todas as matérias</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-400">
            {subjects.length === 0
              ? 'Adicione uma matéria em Configurações ou importe do Drive para criar anotações.'
              : 'Nenhuma anotação encontrada.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
            {filteredNotes.map((note) => {
              const isSelected = activeNote?.id === note.id;
              const subj = subjectMap.get(note.subjectId);
              const dateText = new Date(note.updatedAt).toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
              });
              return (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => setActiveNoteId(note.id)}
                    className={`w-full text-left py-3 px-2.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span className="truncate">{subj?.name ?? 'Geral'}</span>
                      <span className="font-mono tabular-nums shrink-0">{dateText}</span>
                    </div>
                    <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {note.title || 'Sem título'}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      {/* Cornell Structured Note Editor */}
      <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        {!activeNote ? (
          <div className="py-16 text-center space-y-3">
            <FileText className="h-8 w-8 text-slate-500 dark:text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {subjects.length === 0
                ? 'Conecte seus materiais no Drive ou adicione uma matéria em Configurações para começar suas anotações Cornell.'
                : 'Selecione uma anotação ou crie uma nova folha no método Cornell.'}
            </p>
            {subjects.length > 0 && (
              <button
                type="button"
                onClick={handleCreateNote}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Criar primeira anotação
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  value={activeNote.title}
                  onChange={(e) => onUpdateNote(activeNote.id, { title: e.target.value })}
                  placeholder="Título do assunto"
                  aria-label="Título da anotação"
                  className="w-full font-display text-xl font-semibold text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                  <select
                    value={activeNote.subjectId}
                    onChange={(e) => onUpdateNote(activeNote.id, { subjectId: e.target.value })}
                    aria-label="Matéria da anotação"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{wordCount} palavras</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Editado em{' '}
                    {new Date(activeNote.updatedAt).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                {onSaveReviewedFlashcards && (
                  <button
                    type="button"
                    onClick={handleOpenCornellFlashcards}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gerar flashcards (1 clique)</span>
                  </button>
                )}

                {onDeepDiveInTutor && (
                  <button
                    type="button"
                    onClick={() => onDeepDiveInTutor(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Aprofundar no Tutor</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onDeleteNote(activeNote.id);
                    setActiveNoteId(null);
                  }}
                  aria-label="Excluir anotação"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Excluir</span>
                </button>
              </div>
            </div>

            {/* Cornell Two-Column Body: Cues + Main Notes */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-4 space-y-1.5">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Tópicos e perguntas-guia
                </label>
                <textarea
                  rows={12}
                  value={activeNote.cues}
                  onChange={(e) => onUpdateNote(activeNote.id, { cues: e.target.value })}
                  placeholder="Conceitos-chave, dúvidas ou perguntas de revisão ativa..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                />
              </div>

              <div className="md:col-span-8 space-y-1.5">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Desenvolvimento e anotações principais
                </label>
                <textarea
                  rows={12}
                  value={activeNote.content}
                  onChange={(e) => onUpdateNote(activeNote.id, { content: e.target.value })}
                  placeholder="Registre explicações, fórmulas, exemplos e conexões entre ideias..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                />
              </div>
            </div>

            {/* Cornell Summary Bottom Area */}
            <div className="space-y-1.5 pt-2">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Síntese final (resumo com suas próprias palavras)
              </label>
              <textarea
                rows={3}
                value={activeNote.summary}
                onChange={(e) => onUpdateNote(activeNote.id, { summary: e.target.value })}
                placeholder="Em 2 ou 3 frases, qual é a ideia central desta folha?"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
              />
            </div>
          </div>
        )}
      </section>

      {onSaveReviewedFlashcards && activeNote && (
        <FlashcardDraftReviewModal
          open={flashcardDraftModalOpen}
          title="Revisar flashcards da anotação Cornell"
          subtitle={`Extraído de "${activeNote.title || 'Anotação'}" — edite frente, verso ou desmarque antes de enviar para repetição espaçada (SM-2).`}
          initialDrafts={flashcardDrafts}
          subjects={subjects}
          decks={decks}
          defaultSubjectId={activeNote.subjectId}
          defaultNewDeckTitle={`${subjectMap.get(activeNote.subjectId)?.name ?? 'Estudos'} · Anotações`}
          onSave={(params) => {
            const res = onSaveReviewedFlashcards(params);
            onShowToast?.(
              `${res.addedCount} ${res.addedCount === 1 ? 'flashcard salvo' : 'flashcards salvos'} para revisão SM-2!`
            );
          }}
          onClose={() => setFlashcardDraftModalOpen(false)}
        />
      )}
    </div>
  );
}

