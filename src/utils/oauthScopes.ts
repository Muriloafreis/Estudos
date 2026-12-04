export type OAuthFeatureGroup = 'drive' | 'calendar' | 'classroom';

export interface OAuthScopeDescriptor {
  scope: string;
  group: OAuthFeatureGroup;
  justification: string;
}

export const OAUTH_SCOPE_DESCRIPTORS: readonly OAuthScopeDescriptor[] = [
  // Google Drive (leitura da pasta "estudos" + backup exclusivo do app)
  {
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    group: 'drive',
    justification:
      'Listar pastas e ler/exportar materiais de estudo existentes na pasta selecionada do Drive.',
  },
  {
    scope: 'https://www.googleapis.com/auth/drive.file',
    group: 'drive',
    justification:
      'Criar e atualizar exclusivamente o arquivo caderno-estudos-backup.json gerenciado pelo app.',
  },

  // Google Calendar (agenda de estudos e lembretes preventivos 12x36)
  {
    scope: 'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    group: 'calendar',
    justification: 'Listar os calendários disponíveis do usuário.',
  },
  {
    scope: 'https://www.googleapis.com/auth/calendar.calendars',
    group: 'calendar',
    justification: 'Criar um calendário secundário dedicado aos blocos de estudo.',
  },
  {
    scope: 'https://www.googleapis.com/auth/calendar.events',
    group: 'calendar',
    justification:
      'Listar, criar, atualizar e remover eventos de estudo e lembretes preventivos.',
  },
  {
    scope: 'https://www.googleapis.com/auth/calendar.freebusy',
    group: 'calendar',
    justification: 'Consultar horários livres/ocupados para sugerir janelas de estudo.',
  },

  // Google Classroom (somente turmas, atividades próprias e interações usadas na UI)
  {
    scope: 'https://www.googleapis.com/auth/classroom.courses.readonly',
    group: 'classroom',
    justification: 'Listar as turmas ativas do usuário em modo somente leitura.',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.coursework.me',
    group: 'classroom',
    justification:
      'Listar atividades e consultar, entregar ou reabrir as próprias submissões (userId=me).',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.courseworkmaterials',
    group: 'classroom',
    justification: 'Ler e publicar materiais de aula vinculados às turmas.',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.announcements',
    group: 'classroom',
    justification: 'Ler, publicar e excluir avisos nas turmas do Classroom.',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.topics',
    group: 'classroom',
    justification: 'Listar e criar tópicos de organização nas turmas.',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.rosters.readonly',
    group: 'classroom',
    justification: 'Listar professores e participantes da turma em modo somente leitura.',
  },
  {
    scope: 'https://www.googleapis.com/auth/classroom.profile.emails',
    group: 'classroom',
    justification: 'Exibir o e-mail dos participantes listados na aba do Classroom.',
  },
] as const;

export const DRIVE_SCOPES = OAUTH_SCOPE_DESCRIPTORS.filter((d) => d.group === 'drive').map(
  (d) => d.scope
);

export const CALENDAR_SCOPES = OAUTH_SCOPE_DESCRIPTORS.filter((d) => d.group === 'calendar').map(
  (d) => d.scope
);

export const CLASSROOM_SCOPES = OAUTH_SCOPE_DESCRIPTORS.filter((d) => d.group === 'classroom').map(
  (d) => d.scope
);

export const MINIMAL_OAUTH_SCOPES: readonly string[] = OAUTH_SCOPE_DESCRIPTORS.map(
  (d) => d.scope
);

/**
 * Escopos excessivos ou não utilizados que NÃO devem ser solicitados pelo app.
 */
export const DISALLOWED_EXCESS_SCOPES: readonly string[] = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
  'https://www.googleapis.com/auth/classroom.addons.student',
  'https://www.googleapis.com/auth/classroom.addons.teacher',
  'https://www.googleapis.com/auth/classroom.courses',
  'https://www.googleapis.com/auth/classroom.coursework.students',
  'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
  'https://www.googleapis.com/auth/classroom.guardianlinks.me.readonly',
  'https://www.googleapis.com/auth/classroom.guardianlinks.students',
  'https://www.googleapis.com/auth/classroom.guardianlinks.students.readonly',
  'https://www.googleapis.com/auth/classroom.profile.photos',
  'https://www.googleapis.com/auth/classroom.push-notifications',
  'https://www.googleapis.com/auth/classroom.rosters',
  'https://www.googleapis.com/auth/classroom.student-submissions.students.readonly',
];

export function getScopesForFeatures(
  groups: readonly OAuthFeatureGroup[] = ['drive', 'calendar', 'classroom']
): string[] {
  const allowed = new Set<OAuthFeatureGroup>(groups);
  return Array.from(
    new Set(
      OAUTH_SCOPE_DESCRIPTORS.filter((d) => allowed.has(d.group)).map((d) => d.scope)
    )
  );
}
