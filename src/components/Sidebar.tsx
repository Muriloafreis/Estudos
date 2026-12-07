import { BookOpen, Calendar, CalendarCheck2, ClipboardCheck, Clock, FileText, FolderOpen, Globe, GraduationCap, LayoutDashboard, Moon, PenTool, School, Settings, Sun, Trophy, X } from 'lucide-react';
import { NavSection, Subject } from '../types/study';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  dueCardsCount: number;
  pendingTasksCount: number;
  activeWeakPointsCount: number;
  uncopiedCadernoCount: number;
  mockExamsCount?: number;
  userLevel: number;
  subjects: Subject[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activePomodoroRunning: boolean;
  pomodoroTimeText: string;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  dueCardsCount,
  pendingTasksCount,
  activeWeakPointsCount,
  uncopiedCadernoCount,
  mockExamsCount = 0,
  userLevel,
  subjects,
  theme,
  onToggleTheme,
  onOpenSettings,
  mobileOpen,
  onCloseMobile,
  activePomodoroRunning,
  pomodoroTimeText,
}: SidebarProps) {
  const navItems: {
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number | string;
  }[] = [
    { id: 'overview', label: 'Hoje', icon: LayoutDashboard },
    { id: 'tutor', label: 'Professor Particular', icon: GraduationCap, count: activeWeakPointsCount > 0 ? activeWeakPointsCount : undefined },
    { id: 'simulado', label: 'Simulados', icon: ClipboardCheck, count: mockExamsCount > 0 ? mockExamsCount : undefined },
    { id: 'caderno', label: 'Caderno', icon: PenTool, count: uncopiedCadernoCount > 0 ? uncopiedCadernoCount : undefined },
    { id: 'materials', label: 'Materiais (Drive)', icon: FolderOpen },
    { id: 'classroom', label: 'Google Classroom', icon: School },
    { id: 'calendar', label: 'Google Calendar', icon: Calendar },
    { id: 'references', label: 'Referências Web', icon: Globe },
    { id: 'flashcards', label: 'Flashcards', icon: BookOpen, count: dueCardsCount > 0 ? dueCardsCount : undefined },
    {
      id: 'pomodoro',
      label: 'Timer de Foco',
      icon: Clock,
      count: activePomodoroRunning ? pomodoroTimeText : undefined,
    },
    { id: 'notes', label: 'Anotações', icon: FileText },
    { id: 'planner', label: 'Planejamento', icon: CalendarCheck2, count: pendingTasksCount > 0 ? pendingTasksCount : undefined },
    { id: 'gamification', label: 'Gamificação', icon: Trophy, count: `Nv. ${userLevel}` },
  ];

  const handleNavClick = (id: NavSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 px-4 py-5">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
          >
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Caderno
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu"
            className="lg:hidden p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Navegação principal" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      item.id === 'pomodoro'
                        ? 'text-blue-700 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="px-3 mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">
            Matérias ({subjects.length})
          </div>
          <ul className="space-y-1.5 px-3">
            {subjects.map((subj) => (
              <li key={subj.id} className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 py-0.5">
                <span
                  className="h-2 w-2 rounded-sm shrink-0"
                  style={{ backgroundColor: subj.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{subj.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1">
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span>{theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Configurações</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
