import { Check, Layers, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Deck, Subject } from '../types/study';
import type { FlashcardDraftItem } from '../utils/cornellFlashcards';

interface FlashcardDraftReviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  initialDrafts: FlashcardDraftItem[];
  subjects: Subject[];
  decks: Deck[];
  defaultSubjectId: string;
  defaultNewDeckTitle?: string;
  onSave: (params: {
    subjectId: string;
    deckId?: string;
    newDeckTitle?: string;
    cards: Array<{ front: string; back: string; hint?: string }>;
  }) => void;
  onClose: () => void;
}

export function FlashcardDraftReviewModal({
  open,
  title,
  subtitle,
  initialDrafts,
  subjects,
  decks,
  defaultSubjectId,
  defaultNewDeckTitle,
  onSave,
  onClose,
}: FlashcardDraftReviewModalProps) {
  const [drafts, setDrafts] = useState<FlashcardDraftItem[]>(initialDrafts);
  const [subjectId, setSubjectId] = useState<string>(defaultSubjectId || subjects[0]?.id || '');
  const [deckMode, setDeckMode] = useState<'existing' | 'new'>('existing');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [newDeckTitle, setNewDeckTitle] = useState<string>(defaultNewDeckTitle || '');

  useEffect(() => {
    if (!open) return;
    setDrafts(initialDrafts);
    const resolvedSubjId = defaultSubjectId || subjects[0]?.id || '';
    setSubjectId(resolvedSubjId);
    const matchingDeck = decks.find((d) => d.subjectId === resolvedSubjId) ?? decks[0];
    if (matchingDeck) {
      setDeckMode('existing');
      setSelectedDeckId(matchingDeck.id);
    } else {
      setDeckMode('new');
      setSelectedDeckId('');
    }
    const subjName = subjects.find((s) => s.id === resolvedSubjId)?.name ?? 'Estudos';
    setNewDeckTitle(defaultNewDeckTitle || `${subjName} · Revisão Ativa`);
  }, [open, initialDrafts, defaultSubjectId, defaultNewDeckTitle, subjects, decks]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const subjectDecks = decks.filter((d) => !subjectId || d.subjectId === subjectId);
  const selectedCount = drafts.filter(
    (d) => d.selected && d.front.trim().length > 0 && d.back.trim().length > 0
  ).length;

  const updateDraft = (id: string, patch: Partial<FlashcardDraftItem>) => {
    setDrafts((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddBlankDraft = () => {
    setDrafts((prev) => [
      ...prev,
      {
        id: `draft-custom-${Date.now().toString(36)}`,
        front: '',
        back: '',
        hint: '',
        sourceLabel: 'Manual',
        selected: true,
      },
    ]);
  };

  const handleConfirmSave = () => {
    const cardsToSave = drafts
      .filter((d) => d.selected && d.front.trim().length > 0 && d.back.trim().length > 0)
      .map((d) => ({
        front: d.front.trim(),
        back: d.back.trim(),
        hint: d.hint?.trim() || undefined,
      }));
    if (cardsToSave.length === 0) return;

    onSave({
      subjectId: subjectId || subjects[0]?.id || 'subj-geral',
      deckId: deckMode === 'existing' && selectedDeckId ? selectedDeckId : undefined,
      newDeckTitle:
        deckMode === 'new' || !selectedDeckId
          ? newDeckTitle.trim() || 'Revisão Ativa'
          : undefined,
      cards: cardsToSave,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flashcard-review-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="flashcard-review-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{title}</span>
            </h2>
            {subtitle && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar revisão de flashcards"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Deck & Subject Destination */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Matéria de destino
            </label>
            <select
              value={subjectId}
              onChange={(e) => {
                const nextSubjId = e.target.value;
                setSubjectId(nextSubjId);
                const match = decks.find((d) => d.subjectId === nextSubjId);
                if (match) {
                  setDeckMode('existing');
                  setSelectedDeckId(match.id);
                } else {
                  setDeckMode('new');
                  setSelectedDeckId('');
                  const sName = subjects.find((s) => s.id === nextSubjId)?.name ?? 'Estudos';
                  setNewDeckTitle(`${sName} · Revisão Ativa`);
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Baralho SM-2
            </label>
            <select
              value={deckMode === 'new' ? '__new__' : selectedDeckId}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setDeckMode('new');
                  setSelectedDeckId('');
                } else {
                  setDeckMode('existing');
                  setSelectedDeckId(e.target.value);
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              {subjectDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
              {subjectDecks.length === 0 &&
                decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              <option value="__new__">+ Criar novo baralho</option>
            </select>
          </div>

          {deckMode === 'new' ? (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Nome do novo baralho
              </label>
              <input
                type="text"
                value={newDeckTitle}
                onChange={(e) => setNewDeckTitle(e.target.value)}
                placeholder="Ex.: SC-200 · Erros de Simulado"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              />
            </div>
          ) : (
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleAddBlankDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Adicionar cartão</span>
              </button>
            </div>
          )}
        </div>

        {/* Editable Cards List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {drafts.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nenhum rascunho automático pôde ser extraído desta nota. Adicione conteúdo ou tópicos-guia ou crie um cartão manual abaixo.
              </p>
              <button
                type="button"
                onClick={handleAddBlankDraft}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Criar cartão manualmente</span>
              </button>
            </div>
          ) : (
            drafts.map((draft, idx) => (
              <div
                key={draft.id}
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  draft.selected
                    ? 'border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.selected}
                      onChange={(e) => updateDraft(draft.id, { selected: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>
                      Cartão {idx + 1} · {draft.sourceLabel}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => removeDraft(draft.id)}
                    aria-label={`Remover cartão ${idx + 1}`}
                    className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Frente (Pergunta / Gatilho)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.front}
                      onChange={(e) => updateDraft(draft.id, { front: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Verso (Resposta / Regra de Ouro)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.back}
                      onChange={(e) => updateDraft(draft.id, { back: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Dica opcional
                  </label>
                  <input
                    type="text"
                    value={draft.hint ?? ''}
                    onChange={(e) => updateDraft(draft.id, { hint: e.target.value })}
                    placeholder="Palavra-chave ou contraste para recordar"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            <strong>{selectedCount}</strong>{' '}
            {selectedCount === 1 ? 'cartão selecionado' : 'cartões selecionados'} para revisão SM-2 imediata
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={selectedCount === 0}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>
                Salvar {selectedCount} {selectedCount === 1 ? 'flashcard' : 'flashcards'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
