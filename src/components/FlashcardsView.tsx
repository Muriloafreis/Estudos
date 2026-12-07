import { ArrowLeft, CheckCircle2, Edit2, Eye, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Deck, Flashcard, ReviewRating, Subject } from '../types/study';
import { isCardDue, previewIntervalLabel } from '../utils/sm2';

interface FlashcardsViewProps {
  subjects: Subject[];
  decks: Deck[];
  cards: Flashcard[];
  initialReviewDeckId?: string | null;
  onClearInitialReview?: () => void;
  onAddDeck: (subjectId: string, title: string, description: string) => Deck;
  onDeleteDeck: (deckId: string) => void;
  onAddCard: (deckId: string, front: string, back: string, hint?: string) => void;
  onUpdateCard: (cardId: string, front: string, back: string, hint?: string) => void;
  onDeleteCard: (cardId: string) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
}

export function FlashcardsView({
  subjects,
  decks,
  cards,
  initialReviewDeckId,
  onClearInitialReview,
  onAddDeck,
  onDeleteDeck,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onReviewCard,
}: FlashcardsViewProps) {
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('all');
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);

  // Study session state
  const [studyQueue, setStudyQueue] = useState<Flashcard[]>([]);
  const [isStudying, setIsStudying] = useState(false);
  const [showBack, setShowBack] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);

  // New deck form
  const [showNewDeckForm, setShowNewDeckForm] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckDesc, setNewDeckDesc] = useState('');
  const [newDeckSubject, setNewDeckSubject] = useState(subjects[0]?.id ?? '');

  // Card editor form
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [cardHint, setCardHint] = useState('');

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const now = new Date();

  const startStudySession = (deckId?: string | null, practiceAll = false) => {
    const pool = deckId ? cards.filter((c) => c.deckId === deckId) : cards;
    const due = pool.filter((c) => isCardDue(c, new Date()));
    const queue = due.length > 0 && !practiceAll ? due : pool;

    if (queue.length === 0) return;
    setStudyQueue(queue);
    setReviewedCount(0);
    setShowBack(false);
    setIsStudying(true);
  };

  useEffect(() => {
    if (initialReviewDeckId !== undefined && initialReviewDeckId !== null) {
      if (initialReviewDeckId === 'ALL_DUE') {
        startStudySession(null, false);
      } else {
        setActiveDeckId(initialReviewDeckId);
        startStudySession(initialReviewDeckId, false);
      }
      onClearInitialReview?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReviewDeckId]);

  const currentStudyCard = studyQueue[0];

  const handleAnswer = (rating: ReviewRating) => {
    if (!currentStudyCard) return;
    onReviewCard(currentStudyCard.id, rating);
    setReviewedCount((prev) => prev + 1);
    setShowBack(false);

    if (rating === 'hard' && studyQueue.length > 1) {
      // Re-queue hard cards to the end of this session for reinforcement
      setStudyQueue((prev) => [...prev.slice(1), prev[0]]);
    } else {
      setStudyQueue((prev) => prev.slice(1));
    }
  };

  // Keyboard shortcuts during study session
  useEffect(() => {
    if (!isStudying || !currentStudyCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setShowBack((prev) => !prev);
      } else if (showBack && e.key === '1') {
        handleAnswer('hard');
      } else if (showBack && e.key === '2') {
        handleAnswer('good');
      } else if (showBack && e.key === '3') {
        handleAnswer('easy');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudying, currentStudyCard, showBack]);

  const handleCreateDeck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeckTitle.trim()) return;
    const subjId = newDeckSubject || subjects[0]?.id;
    if (!subjId) return;
    const created = onAddDeck(subjId, newDeckTitle, newDeckDesc);
    setNewDeckTitle('');
    setNewDeckDesc('');
    setShowNewDeckForm(false);
    setActiveDeckId(created.id);
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeckId || !cardFront.trim() || !cardBack.trim()) return;
    if (editingCardId) {
      onUpdateCard(editingCardId, cardFront, cardBack, cardHint);
      setEditingCardId(null);
    } else {
      onAddCard(activeDeckId, cardFront, cardBack, cardHint);
    }
    setCardFront('');
    setCardBack('');
    setCardHint('');
  };

  const startEditCard = (card: Flashcard) => {
    setEditingCardId(card.id);
    setCardFront(card.front);
    setCardBack(card.back);
    setCardHint(card.hint ?? '');
  };

  // Active Study Mode View
  if (isStudying) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setIsStudying(false)}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Encerrar sessão</span>
          </button>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Restantes: {studyQueue.length} · Revisados: {reviewedCount}
          </div>
        </div>

        {!currentStudyCard ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Sessão concluída
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Você revisou {reviewedCount} {reviewedCount === 1 ? 'cartão' : 'cartões'}. Os próximos intervalos foram agendados automaticamente.
            </p>
            <button
              type="button"
              onClick={() => setIsStudying(false)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              Voltar aos baralhos
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 min-h-[300px] flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {decks.find((d) => d.id === currentStudyCard.deckId)?.title ?? 'Baralho'}
                </span>
                <span>{showBack ? 'Verso' : 'Frente'}</span>
              </div>

              <div className="my-8 space-y-5">
                <p className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {currentStudyCard.front}
                </p>

                {!showBack && currentStudyCard.hint && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Dica: {currentStudyCard.hint}
                  </p>
                )}

                {showBack && (
                  <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-base sm:text-lg text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {currentStudyCard.back}
                    </p>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400">
                {showBack ? 'Avalie sua lembrança usando os botões ou teclas 1, 2, 3' : 'Pressione Espaço para revelar a resposta'}
              </div>
            </div>

            {!showBack ? (
              <button
                type="button"
                onClick={() => setShowBack(true)}
                className="w-full py-3.5 px-6 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors inline-flex items-center justify-center gap-2"
              >
                <Eye className="h-4 w-4" />
                <span>Mostrar resposta</span>
              </button>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => handleAnswer('hard')}
                  className="py-3 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-red-300 dark:hover:border-red-800 rounded-xl text-left transition-colors"
                >
                  <div className="text-sm font-semibold text-red-600 dark:text-red-400">1 · Difícil</div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    {previewIntervalLabel(currentStudyCard, 'hard')}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleAnswer('good')}
                  className="py-3 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 rounded-xl text-left transition-colors"
                >
                  <div className="text-sm font-semibold text-blue-600 dark:text-blue-400">2 · Bom</div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    {previewIntervalLabel(currentStudyCard, 'good')}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleAnswer('easy')}
                  className="py-3 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700 rounded-xl text-left transition-colors"
                >
                  <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">3 · Fácil</div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    {previewIntervalLabel(currentStudyCard, 'easy')}
                  </div>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Deck Details & Cards Management
  if (activeDeckId) {
    const deck = decks.find((d) => d.id === activeDeckId);
    if (!deck) {
      setActiveDeckId(null);
      return null;
    }
    const deckCards = cards.filter((c) => c.deckId === deck.id);
    const dueCount = deckCards.filter((c) => isCardDue(c, now)).length;
    const subj = subjectMap.get(deck.subjectId);

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setActiveDeckId(null);
                setEditingCardId(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Todos os baralhos</span>
            </button>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {deck.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {subj?.name ?? 'Geral'} · {deckCards.length} cartões · {dueCount} para revisar hoje
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={deckCards.length === 0}
              onClick={() => startStudySession(deck.id, dueCount === 0)}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              {dueCount > 0 ? `Revisar (${dueCount})` : 'Praticar baralho'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form to add/edit card */}
          <form
            onSubmit={handleSaveCard}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingCardId ? 'Editar cartão' : 'Novo cartão'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Frente (Pergunta ou conceito)
              </label>
              <textarea
                required
                rows={3}
                value={cardFront}
                onChange={(e) => setCardFront(e.target.value)}
                placeholder="Ex: Qual é a função da enzima helicase?"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Verso (Resposta)
              </label>
              <textarea
                required
                rows={3}
                value={cardBack}
                onChange={(e) => setCardBack(e.target.value)}
                placeholder="Ex: Desenrolar a dupla hélice do DNA quebrando pontes de hidrogênio."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Dica opcional
              </label>
              <input
                type="text"
                value={cardHint}
                onChange={(e) => setCardHint(e.target.value)}
                placeholder="Ex: Atua na forquilha de replicação"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                {editingCardId ? 'Salvar alterações' : 'Adicionar cartão'}
              </button>
              {editingCardId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCardId(null);
                    setCardFront('');
                    setCardBack('');
                    setCardHint('');
                  }}
                  className="px-3 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          {/* Cards list */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Cartões do baralho ({deckCards.length})
            </h3>
            {deckCards.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                Este baralho ainda não possui cartões. Adicione o primeiro ao lado.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {deckCards.map((card) => {
                  const due = isCardDue(card, now);
                  return (
                    <li key={card.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                          <span className={due ? 'text-blue-600 dark:text-blue-400 font-medium' : ''}>
                            {due ? 'Pronto para revisar' : `Próxima em ${card.intervalDays}d`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{card.repetitions} revisões</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {card.front}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          {card.back}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditCard(card)}
                          aria-label="Editar cartão"
                          className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCard(card.id)}
                          aria-label="Excluir cartão"
                          className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Main Decks Overview
  const filteredDecks =
    selectedSubjectFilter === 'all'
      ? decks
      : decks.filter((d) => d.subjectId === selectedSubjectFilter);

  const totalDueAll = cards.filter((c) => isCardDue(c, now)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSelectedSubjectFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedSubjectFilter === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Todas as matérias
          </button>
          {subjects.map((subj) => (
            <button
              key={subj.id}
              type="button"
              onClick={() => setSelectedSubjectFilter(subj.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedSubjectFilter === subj.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {subj.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalDueAll > 0 && (
            <button
              type="button"
              onClick={() => startStudySession(null, false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Revisar pendentes ({totalDueAll})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNewDeckForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Novo baralho</span>
          </button>
        </div>
      </div>

      {showNewDeckForm && (
        <form
          onSubmit={handleCreateDeck}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Matéria
            </label>
            <select
              value={newDeckSubject}
              onChange={(e) => setNewDeckSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Nome do baralho
            </label>
            <input
              type="text"
              required
              value={newDeckTitle}
              onChange={(e) => setNewDeckTitle(e.target.value)}
              placeholder="Ex: Termodinâmica Básica"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Descrição curta
            </label>
            <input
              type="text"
              value={newDeckDesc}
              onChange={(e) => setNewDeckDesc(e.target.value)}
              placeholder="Leis, entropia e ciclos"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              Criar baralho
            </button>
            <button
              type="button"
              onClick={() => setShowNewDeckForm(false)}
              className="px-3 py-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {filteredDecks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Nenhum baralho encontrado nesta seleção. Crie um baralho para começar sua revisão espaçada.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDecks.map((deck) => {
            const deckCards = cards.filter((c) => c.deckId === deck.id);
            const dueCount = deckCards.filter((c) => isCardDue(c, now)).length;
            const subj = subjectMap.get(deck.subjectId);
            return (
              <div
                key={deck.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
                      <span className="truncate">{subj?.name ?? 'Geral'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums shrink-0">{deckCards.length} cartões</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteDeck(deck.id)}
                      aria-label={`Excluir baralho ${deck.title}`}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {deck.title}
                  </h3>
                  {deck.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {deck.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <span
                    className={`text-xs font-medium tabular-nums ${
                      dueCount > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {dueCount > 0 ? `${dueCount} para revisar` : 'Em dia'}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveDeckId(deck.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Editar cartões
                    </button>
                    <button
                      type="button"
                      disabled={deckCards.length === 0}
                      onClick={() => startStudySession(deck.id, dueCount === 0)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                    >
                      {dueCount > 0 ? 'Revisar' : 'Praticar'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
