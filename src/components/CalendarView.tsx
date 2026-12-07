import { User } from 'firebase/auth';
import {
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Edit3,
  ExternalLink,
  FolderPlus,
  LogOut,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { StudyTask, Subject } from '../types/study';
import {
  clearCachedToken,
  ensureAccessTokenInteractive,
  getAccessToken,
  getCachedAuthSnapshot,
  googleSignIn,
  initAuth,
  logoutGoogle,
  subscribeTokenChange,
} from '../utils/googleAuth';
import {
  addDaysYmd,
  CalendarAuthError,
  CalendarEvent,
  CalendarListEntry,
  createCalendarEvent,
  createSecondaryCalendar,
  deleteCalendarEvent,
  formatEventTimeRange,
  FreeBusyPeriod,
  getEventYmd,
  listCalendarEvents,
  listUserCalendars,
  queryFreeBusy,
  updateCalendarEvent,
} from '../utils/googleCalendar';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface CalendarSchedulePrefill {
  title: string;
  subjectId?: string;
  date?: string;
  durationMinutes?: number;
  description?: string;
}

interface CalendarViewProps {
  subjects: Subject[];
  tasks: StudyTask[];
  prefillDraft?: CalendarSchedulePrefill | null;
  onConsumePrefill?: () => void;
  onCreateTask: (subjectId: string, title: string, dueDate?: string) => void;
  onStartFocus: (subjectId: string, label: string) => void;
}

interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const DURATION_OPTIONS = [25, 45, 60, 90, 120];

function getTodayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildIsoRange(dateYmd: string, startTime: string, durationMinutes: number) {
  const [hh, mm] = startTime.split(':').map((part) => parseInt(part, 10) || 0);
  const start = new Date(`${dateYmd}T00:00:00`);
  start.setHours(hh, mm, 0, 0);
  const end = new Date(start.getTime() + Math.max(10, durationMinutes) * 60 * 1000);
  return {
    startDateTime: start.toISOString(),
    endDateTime: end.toISOString(),
  };
}

function formatDayHeading(ymd: string, todayYmd: string): string {
  if (!ymd) return 'Sem data';
  if (ymd === todayYmd) return 'Hoje';
  if (ymd === addDaysYmd(todayYmd, 1)) return 'Amanhã';
  const d = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
}

export function CalendarView({
  subjects,
  tasks,
  prefillDraft,
  onConsumePrefill,
  onCreateTask,
  onStartFocus,
}: CalendarViewProps) {
  const initialAuth = getCachedAuthSnapshot();
  const [needsAuth, setNeedsAuth] = useState(!initialAuth);
  const [needsScopeConsent, setNeedsScopeConsent] = useState(false);
  const [hasLiveToken, setHasLiveToken] = useState(Boolean(initialAuth));
  const [user, setUser] = useState<User | null>(initialAuth?.user ?? null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [calendars, setCalendars] = useState<CalendarListEntry[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('primary');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [busyToday, setBusyToday] = useState<FreeBusyPeriod[]>([]);
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const [targetSubjectId, setTargetSubjectId] = useState(subjects[0]?.id ?? '');
  const [eventSummary, setEventSummary] = useState('');
  const [eventDate, setEventDate] = useState(getTodayYmd);
  const [eventTime, setEventTime] = useState('19:00');
  const [eventDuration, setEventDuration] = useState(50);
  const [eventAllDay, setEventAllDay] = useState(false);
  const [eventDescription, setEventDescription] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState(15);

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editSummary, setEditSummary] = useState('');
  const [editDate, setEditDate] = useState(getTodayYmd);
  const [editTime, setEditTime] = useState('19:00');
  const [editDuration, setEditDuration] = useState(50);
  const [editAllDay, setEditAllDay] = useState(false);
  const [editDescription, setEditDescription] = useState('');

  const [showNewCalendarForm, setShowNewCalendarForm] = useState(false);
  const [newCalendarName, setNewCalendarName] = useState('Caderno · Cronograma de Estudos');
  const [newCalendarDescription, setNewCalendarDescription] = useState(
    'Blocos de estudo, revisões e metas sincronizadas pelo workspace Caderno.'
  );

  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [addedEventTaskIds, setAddedEventTaskIds] = useState<Set<string>>(() => new Set());

  const todayYmd = getTodayYmd();

  useEffect(() => {
    if (!subjects.some((s) => s.id === targetSubjectId)) {
      setTargetSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, targetSubjectId]);

  useEffect(() => {
    if (!prefillDraft) return;
    setEventSummary(prefillDraft.title);
    if (prefillDraft.subjectId && subjects.some((s) => s.id === prefillDraft.subjectId)) {
      setTargetSubjectId(prefillDraft.subjectId);
    }
    if (prefillDraft.date) {
      setEventDate(prefillDraft.date);
    }
    if (prefillDraft.durationMinutes && prefillDraft.durationMinutes >= 10) {
      setEventDuration(prefillDraft.durationMinutes);
    }
    if (prefillDraft.description !== undefined) {
      setEventDescription(prefillDraft.description);
    }
    setEventAllDay(false);
    onConsumePrefill?.();
  }, [prefillDraft, subjects, onConsumePrefill]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const selectedCalendar = useMemo(
    () => calendars.find((c) => c.id === selectedCalendarId) ?? calendars[0] ?? null,
    [calendars, selectedCalendarId]
  );

  const loadCalendarData = useCallback(
    async (explicitToken?: string, overrideCalendarId?: string) => {
      const token = explicitToken ?? (await getAccessToken());
      if (!token) {
        setHasLiveToken(false);
        return;
      }

      setLoadingEvents(true);
      setEventsError(null);

      try {
        const list = await listUserCalendars(token);
        setCalendars(list);

        const preferredId = overrideCalendarId || selectedCalendarId;
        const resolvedCal =
          list.find((c) => c.id === preferredId) ??
          list.find((c) => c.primary) ??
          list[0];
        const activeId = resolvedCal?.id ?? 'primary';
        if (activeId !== selectedCalendarId) {
          setSelectedCalendarId(activeId);
        }

        const startDate = new Date();
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(startDate.getTime() + rangeDays * 24 * 60 * 60 * 1000);
        const todayEnd = new Date(startDate.getTime() + 24 * 60 * 60 * 1000);

        const [eventsList, freeBusyMap] = await Promise.all([
          listCalendarEvents(token, activeId, {
            timeMin: startDate.toISOString(),
            timeMax: endDate.toISOString(),
          }),
          queryFreeBusy(
            token,
            [activeId],
            startDate.toISOString(),
            todayEnd.toISOString()
          ).catch(() => ({} as Record<string, FreeBusyPeriod[]>)),
        ]);

        setEvents(eventsList);
        setBusyToday(freeBusyMap[activeId] ?? []);
        setHasLiveToken(true);
        setNeedsAuth(false);
        setNeedsScopeConsent(false);
        setAuthError(null);
      } catch (err) {
        if (err instanceof CalendarAuthError) {
          if (err.isTokenExpired) {
            clearCachedToken();
            setHasLiveToken(false);
          }
          setNeedsAuth(true);
          setNeedsScopeConsent(err.needsConsent);
          setAuthError(err.message);
        } else {
          setEventsError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar os eventos do Google Calendar.'
          );
        }
      } finally {
        setLoadingEvents(false);
      }
    },
    [rangeDays, selectedCalendarId]
  );

  useEffect(() => {
    const unsubAuth = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setHasLiveToken(true);
        setNeedsAuth(false);
        void loadCalendarData(token);
      },
      (persistedUser) => {
        setUser(persistedUser);
        setHasLiveToken(false);
        setNeedsAuth(true);
      }
    );

    const unsubToken = subscribeTokenChange((token, currentUser) => {
      setUser(currentUser);
      if (token) {
        setHasLiveToken(true);
        setNeedsAuth(false);
        void loadCalendarData(token);
      } else {
        setHasLiveToken(false);
        setNeedsAuth(true);
      }
    });

    void getAccessToken().then((token) => {
      if (token) {
        setHasLiveToken(true);
        setNeedsAuth(false);
        void loadCalendarData(token);
      }
    });

    return () => {
      unsubAuth();
      unsubToken();
    };
  }, [loadCalendarData]);

  const handleLogin = async (options?: { forceConsent?: boolean; forceAccountSwitch?: boolean }) => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(options);
      if (result) {
        setUser(result.user);
        setHasLiveToken(true);
        setNeedsAuth(false);
        setNeedsScopeConsent(false);
        await loadCalendarData(result.accessToken);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Não foi possível conectar ao Google Calendar.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutGoogle();
    setUser(null);
    setHasLiveToken(false);
    setNeedsAuth(true);
    setCalendars([]);
    setEvents([]);
    setBusyToday([]);
  };

  const runConfirmedMutation = async (action: () => Promise<void>) => {
    setIsMutating(true);
    setEventsError(null);
    setActionNotice(null);
    try {
      await action();
      setPendingConfirmation(null);
    } catch (err) {
      if (err instanceof CalendarAuthError) {
        if (err.isTokenExpired) {
          clearCachedToken();
          setHasLiveToken(false);
        }
        setNeedsAuth(true);
        setNeedsScopeConsent(err.needsConsent);
        setAuthError(err.message);
      } else {
        setEventsError(
          err instanceof Error ? err.message : 'Erro ao atualizar o Google Calendar.'
        );
      }
      setPendingConfirmation(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateEventSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = eventSummary.trim();
    if (!cleanTitle) return;

    const targetCalName = selectedCalendar?.summary || 'Calendário principal';
    const subj = subjectMap.get(targetSubjectId);
    const fullSummary =
      subj && !cleanTitle.toLowerCase().includes(subj.name.toLowerCase())
        ? `${cleanTitle} (${subj.name})`
        : cleanTitle;
    const whenText = eventAllDay
      ? `${eventDate} (Dia inteiro)`
      : `${eventDate} às ${eventTime} (${eventDuration} min)`;

    setPendingConfirmation({
      title: 'Criar evento no Google Calendar',
      description: `Adicionar "${fullSummary}" em "${targetCalName}" para ${whenText}?`,
      confirmLabel: 'Confirmar agendamento',
      onConfirm: async () => {
        const authRes = await ensureAccessTokenInteractive();
        if (!authRes) throw new CalendarAuthError();

        const payload = eventAllDay
          ? {
              summary: fullSummary,
              description: eventDescription,
              startDate: eventDate,
              endDate: addDaysYmd(eventDate, 1),
              reminderMinutes,
            }
          : {
              summary: fullSummary,
              description: eventDescription,
              ...buildIsoRange(eventDate, eventTime, eventDuration),
              reminderMinutes,
            };

        await createCalendarEvent(authRes.accessToken, selectedCalendarId, payload);
        setEventSummary('');
        setEventDescription('');
        setActionNotice(`Evento "${fullSummary}" agendado no Google Calendar.`);
        await loadCalendarData(authRes.accessToken, selectedCalendarId);
      },
    });
  };

  const startEditingEvent = (ev: CalendarEvent) => {
    setEditingEventId(ev.id);
    setEditSummary(ev.summary || '');
    setEditDescription(ev.description || '');
    if (ev.start.date) {
      setEditAllDay(true);
      setEditDate(ev.start.date);
      setEditTime('19:00');
      setEditDuration(60);
    } else if (ev.start.dateTime) {
      setEditAllDay(false);
      const start = new Date(ev.start.dateTime);
      const end = ev.end.dateTime ? new Date(ev.end.dateTime) : null;
      setEditDate(getEventYmd(ev) || todayYmd);
      setEditTime(
        `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
      );
      if (end && !Number.isNaN(end.getTime())) {
        const diffMins = Math.round((end.getTime() - start.getTime()) / 60000);
        setEditDuration(diffMins >= 10 ? diffMins : 60);
      } else {
        setEditDuration(60);
      }
    }
  };

  const handleSaveEditedEvent = (ev: CalendarEvent) => {
    const cleanTitle = editSummary.trim();
    if (!cleanTitle) return;
    const targetCalName = selectedCalendar?.summary || 'Calendário principal';
    const whenText = editAllDay
      ? `${editDate} (Dia inteiro)`
      : `${editDate} às ${editTime} (${editDuration} min)`;

    setPendingConfirmation({
      title: 'Atualizar evento no Google Calendar',
      description: `Salvar alterações em "${cleanTitle}" no calendário "${targetCalName}" (${whenText})?`,
      confirmLabel: 'Confirmar atualização',
      onConfirm: async () => {
        const authRes = await ensureAccessTokenInteractive();
        if (!authRes) throw new CalendarAuthError();

        const patch = editAllDay
          ? {
              summary: cleanTitle,
              description: editDescription,
              startDate: editDate,
              endDate: addDaysYmd(editDate, 1),
            }
          : {
              summary: cleanTitle,
              description: editDescription,
              ...buildIsoRange(editDate, editTime, editDuration),
            };

        await updateCalendarEvent(authRes.accessToken, selectedCalendarId, ev.id, patch);
        setEditingEventId(null);
        setActionNotice(`Evento "${cleanTitle}" atualizado no Google Calendar.`);
        await loadCalendarData(authRes.accessToken, selectedCalendarId);
      },
    });
  };

  const handleDeleteEvent = (ev: CalendarEvent) => {
    const title = ev.summary || '(Sem título)';
    const targetCalName = selectedCalendar?.summary || 'Calendário principal';

    setPendingConfirmation({
      title: 'Excluir evento do Google Calendar',
      description: `Tem certeza que deseja excluir permanentemente "${title}" (${formatEventTimeRange(ev)}) de "${targetCalName}"?`,
      confirmLabel: 'Excluir evento',
      destructive: true,
      onConfirm: async () => {
        const authRes = await ensureAccessTokenInteractive();
        if (!authRes) throw new CalendarAuthError();

        await deleteCalendarEvent(authRes.accessToken, selectedCalendarId, ev.id);
        setActionNotice(`Evento "${title}" excluído do Google Calendar.`);
        await loadCalendarData(authRes.accessToken, selectedCalendarId);
      },
    });
  };

  const handleCreateCalendarSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newCalendarName.trim();
    if (!cleanName) return;

    setPendingConfirmation({
      title: 'Criar calendário secundário no Google Calendar',
      description: `Criar o novo calendário "${cleanName}" na sua conta Google?`,
      confirmLabel: 'Confirmar criação',
      onConfirm: async () => {
        const authRes = await ensureAccessTokenInteractive();
        if (!authRes) throw new CalendarAuthError();

        const created = await createSecondaryCalendar(
          authRes.accessToken,
          cleanName,
          newCalendarDescription
        );
        setShowNewCalendarForm(false);
        setSelectedCalendarId(created.id);
        setActionNotice(`Calendário "${created.summary}" criado e selecionado.`);
        await loadCalendarData(authRes.accessToken, created.id);
      },
    });
  };

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter((ev) =>
      `${ev.summary ?? ''} ${ev.description ?? ''} ${ev.location ?? ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [events, searchQuery]);

  const groupedEvents = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const ymd = getEventYmd(ev) || 'sem-data';
      const arr = map.get(ymd) ?? [];
      arr.push(ev);
      map.set(ymd, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredEvents]);

  const pendingTasks = useMemo(
    () => tasks.filter((t) => !t.completed).slice(0, 6),
    [tasks]
  );

  const canWriteSelectedCalendar =
    !selectedCalendar?.accessRole ||
    selectedCalendar.accessRole === 'owner' ||
    selectedCalendar.accessRole === 'writer';

  if (needsAuth || !hasLiveToken) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 max-w-xl mx-auto text-center space-y-5">
        <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900 flex items-center justify-center mx-auto">
          <Calendar className="h-6 w-6 text-blue-600 dark:text-blue-400" />
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {needsScopeConsent
              ? 'Autorizar acesso ao Google Calendar'
              : user
                ? 'Reconectar sessão do Google Calendar'
                : 'Conectar Google Calendar'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {needsScopeConsent
              ? 'Sua conta Google está conectada, mas ainda precisa conceder permissão para ler e agendar eventos no Google Calendar.'
              : user
                ? `Sessão encontrada (${user.email}). Clique abaixo para carregar sua agenda e sincronizar blocos de estudo.`
                : 'Conecte sua conta Google para visualizar seus compromissos, verificar horários livres e agendar blocos de estudo e revisões diretamente no Google Calendar.'}
          </p>
        </div>

        {authError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {authError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <GoogleSignInButton
            onClick={() =>
              handleLogin(needsScopeConsent ? { forceConsent: true } : undefined)
            }
            loading={isLoggingIn}
            label={
              needsScopeConsent
                ? 'Autorizar Google Calendar'
                : user
                  ? 'Continuar com Google'
                  : 'Sign in with Google'
            }
          />

          {user && (
            <button
              type="button"
              onClick={() => handleLogin({ forceAccountSwitch: true })}
              disabled={isLoggingIn}
              className="px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
            >
              Trocar conta Google
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <label
              htmlFor="calendar-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0"
            >
              Agenda:
            </label>
            <select
              id="calendar-select"
              value={selectedCalendarId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedCalendarId(nextId);
                void loadCalendarData(undefined, nextId);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[260px]"
            >
              {calendars.length === 0 && <option value="primary">Agenda principal</option>}
              {calendars.map((cal) => (
                <option key={cal.id} value={cal.id}>
                  {cal.summary}
                  {cal.primary ? ' (Principal)' : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowNewCalendarForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Novo calendário de estudos</span>
          </button>

          {user?.email && (
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors tabular-nums whitespace-nowrap ${
                  rangeDays === days
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {days} dias
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loadingEvents}
            onClick={() => void loadCalendarData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </section>

      {showNewCalendarForm && (
        <form
          onSubmit={handleCreateCalendarSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Criar calendário dedicado no Google Calendar
            </h3>
            <button
              type="button"
              onClick={() => setShowNewCalendarForm(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={newCalendarName}
              onChange={(e) => setNewCalendarName(e.target.value)}
              placeholder="Nome do calendário..."
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={newCalendarDescription}
              onChange={(e) => setNewCalendarDescription(e.target.value)}
              placeholder="Descrição opcional..."
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Criar calendário</span>
            </button>
          </div>
        </form>
      )}

      {actionNotice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {eventsError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {eventsError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Schedule Study Block + Quick Import from Planner */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleCreateEventSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Agendar bloco de estudo
              </h3>
              {!canWriteSelectedCalendar && (
                <span className="text-xs text-amber-600 dark:text-amber-400">
                  Somente leitura
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Título do evento
              </label>
              <input
                type="text"
                required
                value={eventSummary}
                onChange={(e) => setEventSummary(e.target.value)}
                placeholder="Ex: Praticar KQL + Sentinel ou Simulado SC-200"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Matéria vinculada
              </label>
              <select
                value={targetSubjectId}
                onChange={(e) => setTargetSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">Sem vínculo específico</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Data
                </label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              {!eventAllDay && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Horário de início
                  </label>
                  <input
                    type="time"
                    required
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={eventAllDay}
                  onChange={(e) => setEventAllDay(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                />
                <span>Evento de dia inteiro (ex: data de prova)</span>
              </label>
            </div>

            {!eventAllDay && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Duração do bloco
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setEventDuration(mins)}
                      className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors ${
                        eventDuration === mins
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Lembrete (popup)
                </label>
                <select
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={10}>10 minutos antes</option>
                  <option value={15}>15 minutos antes</option>
                  <option value={30}>30 minutos antes</option>
                  <option value={60}>1 hora antes</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Notas / Pauta
                </label>
                <input
                  type="text"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Tópicos para revisar..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!canWriteSelectedCalendar || !eventSummary.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="h-4 w-4" />
              <span>Agendar no Google Calendar</span>
            </button>
          </form>

          {/* Today's Free/Busy Availability */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Horários ocupados hoje
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {busyToday.length} {busyToday.length === 1 ? 'bloco' : 'blocos'}
              </span>
            </div>
            {busyToday.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum bloqueio registrado hoje nesta agenda. Dia livre para estudar.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {busyToday.map((period, idx) => {
                  const s = new Date(period.start);
                  const e = new Date(period.end);
                  return (
                    <li
                      key={`${period.start}-${idx}`}
                      className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300"
                    >
                      <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>
                        {s.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} –{' '}
                        {e.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Quick-schedule Pending Planner Tasks */}
          {pendingTasks.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Puxar meta do Planejamento
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Clique em uma tarefa pendente para preencher o agendamento acima.
                </p>
              </div>
              <ul className="space-y-2">
                {pendingTasks.map((task) => {
                  const subj = subjectMap.get(task.subjectId);
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setEventSummary(task.title);
                          setTargetSubjectId(task.subjectId);
                          setEventDate(task.dueDate || todayYmd);
                          setEventDuration(Math.max(15, task.estimatedMinutes || 30));
                          setEventAllDay(false);
                        }}
                        className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-blue-400 dark:hover:border-blue-600 px-3 py-2 transition-colors"
                      >
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {task.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="truncate">{subj?.name ?? 'Geral'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{task.estimatedMinutes}m</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        {/* Right Column: Upcoming Events List */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Próximos eventos ({filteredEvents.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedCalendar?.summary || 'Agenda principal'} · próximos {rangeDays} dias
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar eventos..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {loadingEvents && events.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Carregando eventos do Google Calendar...
            </div>
          ) : groupedEvents.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Calendar className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Nenhum evento encontrado nos próximos {rangeDays} dias
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Use o formulário ao lado para agendar um bloco de foco ou revisão.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedEvents.map(([ymd, dayEvents]) => (
                <div key={ymd} className="space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {formatDayHeading(ymd, todayYmd)}
                    </h4>
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {ymd}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {dayEvents.map((ev) => {
                      const isEditing = editingEventId === ev.id;
                      const taskCreated = addedEventTaskIds.has(ev.id);
                      const fallbackSubjId = targetSubjectId || subjects[0]?.id || '';

                      return (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <input
                                type="text"
                                value={editSummary}
                                onChange={(e) => setEditSummary(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                              />
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                <input
                                  type="date"
                                  value={editDate}
                                  onChange={(e) => setEditDate(e.target.value)}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                                />
                                {!editAllDay && (
                                  <>
                                    <input
                                      type="time"
                                      value={editTime}
                                      onChange={(e) => setEditTime(e.target.value)}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                                    />
                                    <input
                                      type="number"
                                      min={10}
                                      max={480}
                                      step={5}
                                      value={editDuration}
                                      onChange={(e) =>
                                        setEditDuration(Math.max(10, Number(e.target.value) || 30))
                                      }
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                                    />
                                  </>
                                )}
                              </div>
                              <textarea
                                rows={2}
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder="Descrição..."
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 resize-none"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedEvent(ev)}
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
                                >
                                  Salvar alterações
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingEventId(null)}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {ev.summary || '(Evento sem título)'}
                                  </h5>
                                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-blue-700 dark:text-blue-400 font-medium">
                                      <Clock className="h-3.5 w-3.5 shrink-0" />
                                      <span>{formatEventTimeRange(ev)}</span>
                                    </span>
                                    {ev.location && (
                                      <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">{ev.location}</span>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {(() => {
                                    const safeHangout = toSafeExternalUrl(ev.hangoutLink);
                                    if (!safeHangout) return null;
                                    return (
                                      <a
                                        href={safeHangout}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                                      >
                                        <Video className="h-3 w-3" />
                                        <span>Meet</span>
                                      </a>
                                    );
                                  })()}
                                  {(() => {
                                    const safeHtml = toSafeExternalUrl(ev.htmlLink);
                                    if (!safeHtml) return null;
                                    return (
                                      <a
                                        href={safeHtml}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Abrir no Google Calendar"
                                        className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-md"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                    );
                                  })()}
                                </div>
                              </div>

                              {ev.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap line-clamp-3">
                                  {ev.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onStartFocus(fallbackSubjId, ev.summary || 'Sessão do Calendar')
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                                  >
                                    <Play className="h-3 w-3" />
                                    <span>Iniciar Foco</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={taskCreated}
                                    onClick={() => {
                                      onCreateTask(
                                        fallbackSubjId,
                                        ev.summary || 'Evento de estudo',
                                        ymd !== 'sem-data' ? ymd : undefined
                                      );
                                      setAddedEventTaskIds((prev) => new Set(prev).add(ev.id));
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                                      taskCreated
                                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    {taskCreated ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        <span>No planejamento</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="h-3 w-3" />
                                        <span>Criar tarefa</span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {canWriteSelectedCalendar && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditingEvent(ev)}
                                      aria-label="Editar evento"
                                      className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-md"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEvent(ev)}
                                      aria-label="Excluir evento"
                                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Explicit Confirmation Modal for all Calendar Mutations */}
      {pendingConfirmation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => !isMutating && setPendingConfirmation(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-lg"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {pendingConfirmation.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {pendingConfirmation.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingConfirmation(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void runConfirmedMutation(pendingConfirmation.onConfirm)}
                className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap ${
                  pendingConfirmation.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {isMutating ? 'Processando...' : pendingConfirmation.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
