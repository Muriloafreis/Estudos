import { BookOpen, ExternalLink, FileText, FolderKanban, Globe, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { StudyState } from '../types/study';
import { readDriveQuestionRefs } from '../utils/driveQuestionRefStorage';
import {
  searchWorkspaceGlobal,
  type GlobalSearchCategory,
  type GlobalSearchResultItem,
} from '../utils/globalSearch';
import { readCustomOfficialDocs } from '../utils/officialDocsStorage';
import { toSafeExternalUrl } from '../utils/urlSafety';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  state: StudyState;
  onSelectSubject: (subjectId: string) => void;
  onSelectNote: (noteId: string) => void;
  onSelectDeck: (deckId: string) => void;
  onOpenReferences: () => void;
}

const CATEGORIES: Array<{ id: GlobalSearchCategory; label: string }> = [
  { id: 'all', label: 'Tudo' },
  { id: 'subjects', label: 'Matérias' },
  { id: 'notes', label: 'Anotações' },
  { id: 'flashcards', label: 'Flashcards' },
  { id: 'references', label: 'Referências' },
];

export function GlobalSearchModal({
  open,
  onClose,
  state,
  onSelectSubject,
  onSelectNote,
  onSelectDeck,
  onOpenReferences,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GlobalSearchCategory>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const customOfficialDocs = useMemo(() => (open ? readCustomOfficialDocs() : []), [open]);
  const driveQuestionRefs = useMemo(() => (open ? readDriveQuestionRefs() : []), [open]);

  const results = useMemo(
    () =>
      searchWorkspaceGlobal(
        {
          state,
          customOfficialDocs,
          driveQuestionRefs,
        },
        query,
        category,
        40
      ),
    [state, customOfficialDocs, driveQuestionRefs, query, category]
  );

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category]);

  useEffect(() => {
    if (!open) return;
    const onWindowKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onWindowKey);
    return () => window.removeEventListener('keydown', onWindowKey);
  }, [open, onClose]);

  if (!open) return null;

  const activateResult = (item: GlobalSearchResultItem) => {
    if (item.kind === 'subjects' && item.subjectId) {
      onSelectSubject(item.subjectId);
      onClose();
      return;
    }
    if (item.kind === 'notes' && item.noteId) {
      onSelectNote(item.noteId);
      onClose();
      return;
    }
    if (item.kind === 'flashcards' && item.deckId) {
      onSelectDeck(item.deckId);
      onClose();
      return;
    }
    onOpenReferences();
    onClose();
  };

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter') {
      const selected = results[activeIndex];
      if (selected) {
        e.preventDefault();
        activateResult(selected);
      }
    }
  };

  const renderKindIcon = (kind: GlobalSearchResultItem['kind']) => {
    if (kind === 'subjects') return <FolderKanban className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />;
    if (kind === 'notes') return <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />;
    if (kind === 'flashcards') return <BookOpen className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />;
    return <Globe className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" aria-hidden="true" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:pt-16 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-search-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <Search className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <h2 id="global-search-title" className="sr-only">
              Busca global no workspace de estudos
            </h2>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Buscar matérias, anotações Cornell, flashcards ou referências (ex.: KQL, Sentinel, SC-200)..."
              aria-label="Buscar matérias, anotações, flashcards e referências"
              className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca global"
            className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Category filter bar */}
        <div
          role="tablist"
          aria-label="Filtrar resultados por tipo"
          className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center gap-1.5"
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
          <span className="ml-auto text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {results.length} {results.length === 1 ? 'resultado' : 'resultados'}
          </span>
        </div>

        {/* Results list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {results.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Nenhum item encontrado para &ldquo;{query.trim()}&rdquo;.
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Tente buscar por nome de matéria, termo de anotação Cornell, pergunta de flashcard ou código de certificação.
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === activeIndex;
              const safeUrl = item.externalUrl ? toSafeExternalUrl(item.externalUrl) : null;
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex items-start justify-between gap-3 px-4 py-3 transition-colors ${
                    isSelected
                      ? 'bg-blue-50/80 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => activateResult(item)}
                    className="flex-1 min-w-0 text-left flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
                  >
                    <span className="mt-0.5">{renderKindIcon(item.kind)}</span>
                    <span className="min-w-0 flex-1 block">
                      <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                        {item.subtitle}
                      </span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                      {item.snippet && (
                        <span className="block text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {item.snippet}
                        </span>
                      )}
                    </span>
                  </button>

                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Abrir fonte externa de ${item.title}`}
                      className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>Use ↑ ↓ para navegar, Enter para abrir e Esc para fechar.</span>
          <span className="font-mono">Atalho: Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
