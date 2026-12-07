import { safeReadJsonResponse } from './safeJsonFetch';

export class CalendarAuthError extends Error {
  needsConsent: boolean;
  isTokenExpired: boolean;

  constructor(
    message = 'Sessão expirada ou sem permissão do Google Calendar.',
    needsConsent = false,
    isTokenExpired = false
  ) {
    super(message);
    this.name = 'CalendarAuthError';
    this.needsConsent = needsConsent;
    this.isTokenExpired = isTokenExpired;
  }
}

export interface CalendarListEntry {
  id: string;
  summary: string;
  description?: string;
  timeZone?: string;
  primary?: boolean;
  backgroundColor?: string;
  foregroundColor?: string;
  accessRole?: 'freeBusyReader' | 'reader' | 'writer' | 'owner' | string;
}

export interface CalendarEventDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface CalendarEventAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
}

export interface CalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  status?: string;
  start: CalendarEventDateTime;
  end: CalendarEventDateTime;
  attendees?: CalendarEventAttendee[];
  creator?: { email?: string; displayName?: string };
}

export interface CreateCalendarEventInput {
  summary: string;
  description?: string;
  location?: string;
  startDateTime?: string;
  endDateTime?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  reminderMinutes?: number;
  reminderOverrides?: Array<{ method: 'popup' | 'email'; minutes: number }>;
}

export interface FreeBusyPeriod {
  start: string;
  end: string;
}

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

async function calendarFetch<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new CalendarAuthError('Token do Google expirado. Entre novamente.', false, true);
  }

  if (res.status === 403) {
    const errText = await res.clone().text().catch(() => '');
    const needsConsent =
      errText.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
      errText.includes('insufficientPermissions') ||
      errText.includes('Insufficient Permission');
    throw new CalendarAuthError(
      needsConsent
        ? 'Sua conta Google precisa conceder permissão para o Google Calendar.'
        : 'Acesso negado ao Google Calendar.',
      needsConsent,
      false
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let parsedMsg = '';
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      parsedMsg = parsed.error?.message ?? '';
    } catch {
      parsedMsg = '';
    }
    throw new Error(parsedMsg || `Erro na API do Google Calendar (${res.status}).`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return safeReadJsonResponse<T>(
    res,
    'Não foi possível ler a resposta do Google Calendar.'
  );
}

export async function listUserCalendars(
  accessToken: string
): Promise<CalendarListEntry[]> {
  const data = await calendarFetch<{ items?: CalendarListEntry[] }>(
    accessToken,
    '/users/me/calendarList?minAccessRole=reader'
  );
  const items = Array.isArray(data.items) ? data.items : [];
  return items.sort((a, b) => {
    if (a.primary && !b.primary) return -1;
    if (!a.primary && b.primary) return 1;
    return (a.summary || '').localeCompare(b.summary || '', 'pt-BR');
  });
}

export async function listCalendarEvents(
  accessToken: string,
  calendarId: string,
  options: {
    timeMin: string;
    timeMax: string;
    q?: string;
    maxResults?: number;
  }
): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: options.timeMin,
    timeMax: options.timeMax,
    maxResults: String(options.maxResults ?? 120),
  });
  if (options.q?.trim()) {
    params.set('q', options.q.trim());
  }

  const data = await calendarFetch<{ items?: CalendarEvent[] }>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`
  );
  return Array.isArray(data.items)
    ? data.items.filter((ev) => ev.status !== 'cancelled')
    : [];
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  input: CreateCalendarEventInput
): Promise<CalendarEvent> {
  const tz =
    input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const body: Record<string, unknown> = {
    summary: input.summary.trim(),
  };
  if (input.description?.trim()) {
    body.description = input.description.trim();
  }
  if (input.location?.trim()) {
    body.location = input.location.trim();
  }

  if (input.startDate && input.endDate) {
    body.start = { date: input.startDate };
    body.end = { date: input.endDate };
  } else if (input.startDateTime && input.endDateTime) {
    body.start = { dateTime: input.startDateTime, timeZone: tz };
    body.end = { dateTime: input.endDateTime, timeZone: tz };
  } else {
    throw new Error('Defina data e horário válidos para o evento.');
  }

  if (Array.isArray(input.reminderOverrides) && input.reminderOverrides.length > 0) {
    body.reminders = {
      useDefault: false,
      overrides: input.reminderOverrides
        .filter((o) => Number.isFinite(o.minutes) && o.minutes >= 0)
        .slice(0, 5),
    };
  } else if (typeof input.reminderMinutes === 'number' && input.reminderMinutes >= 0) {
    body.reminders = {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: input.reminderMinutes }],
    };
  }

  return calendarFetch<CalendarEvent>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  input: Partial<CreateCalendarEventInput>
): Promise<CalendarEvent> {
  const tz =
    input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const body: Record<string, unknown> = {};
  if (typeof input.summary === 'string') body.summary = input.summary.trim();
  if (typeof input.description === 'string') body.description = input.description.trim();
  if (typeof input.location === 'string') body.location = input.location.trim();

  if (input.startDate && input.endDate) {
    body.start = { date: input.startDate };
    body.end = { date: input.endDate };
  } else if (input.startDateTime && input.endDateTime) {
    body.start = { dateTime: input.startDateTime, timeZone: tz };
    body.end = { dateTime: input.endDateTime, timeZone: tz };
  }

  return calendarFetch<CalendarEvent>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  await calendarFetch<void>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
    }
  );
}

export async function createSecondaryCalendar(
  accessToken: string,
  summary: string,
  description?: string
): Promise<CalendarListEntry> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  return calendarFetch<CalendarListEntry>(accessToken, '/calendars', {
    method: 'POST',
    body: JSON.stringify({
      summary: summary.trim(),
      description: description?.trim() || undefined,
      timeZone,
    }),
  });
}

export async function queryFreeBusy(
  accessToken: string,
  calendarIds: string[],
  timeMin: string,
  timeMax: string
): Promise<Record<string, FreeBusyPeriod[]>> {
  const data = await calendarFetch<{
    calendars?: Record<string, { busy?: FreeBusyPeriod[] }>;
  }>(accessToken, '/freeBusy', {
    method: 'POST',
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: calendarIds.map((id) => ({ id })),
    }),
  });

  const result: Record<string, FreeBusyPeriod[]> = {};
  if (data.calendars) {
    for (const [id, info] of Object.entries(data.calendars)) {
      result[id] = Array.isArray(info?.busy) ? info.busy : [];
    }
  }
  return result;
}

export function getEventYmd(event: CalendarEvent): string {
  if (event.start.date) return event.start.date;
  if (event.start.dateTime) {
    const d = new Date(event.start.dateTime);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return '';
}

export function formatEventTimeRange(event: CalendarEvent): string {
  if (event.start.date) {
    return 'Dia inteiro';
  }
  if (!event.start.dateTime) return '';
  const start = new Date(event.start.dateTime);
  const end = event.end.dateTime ? new Date(event.end.dateTime) : null;
  if (Number.isNaN(start.getTime())) return '';

  const fmt = (d: Date) =>
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  if (end && !Number.isNaN(end.getTime())) {
    return `${fmt(start)} – ${fmt(end)}`;
  }
  return fmt(start);
}

export function addDaysYmd(baseYmd: string, days: number): string {
  const d = new Date(`${baseYmd}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
