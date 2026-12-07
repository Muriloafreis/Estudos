const CLASSROOM_BASE = 'https://classroom.googleapis.com/v1';

export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  descriptionHeading?: string;
  description?: string;
  room?: string;
  ownerId?: string;
  creationTime?: string;
  updateTime?: string;
  enrollmentCode?: string;
  courseState?: 'ACTIVE' | 'ARCHIVED' | 'PROVISIONED' | 'DECLINED' | 'SUSPENDED';
  alternateLink?: string;
  teacherGroupEmail?: string;
  courseGroupEmail?: string;
}

export interface ClassroomDate {
  year?: number;
  month?: number;
  day?: number;
}

export interface ClassroomTimeOfDay {
  hours?: number;
  minutes?: number;
}

export interface ClassroomMaterial {
  driveFile?: {
    driveFile?: {
      id?: string;
      title?: string;
      alternateLink?: string;
      thumbnailUrl?: string;
    };
    shareMode?: string;
  };
  youtubeVideo?: {
    id?: string;
    title?: string;
    alternateLink?: string;
    thumbnailUrl?: string;
  };
  link?: {
    url?: string;
    title?: string;
    thumbnailUrl?: string;
  };
  form?: {
    formUrl?: string;
    responseUrl?: string;
    title?: string;
    thumbnailUrl?: string;
  };
}

export interface ClassroomCourseWork {
  courseId: string;
  id: string;
  title: string;
  description?: string;
  materials?: ClassroomMaterial[];
  state?: 'PUBLISHED' | 'DRAFT' | 'DELETED';
  alternateLink?: string;
  creationTime?: string;
  updateTime?: string;
  dueDate?: ClassroomDate;
  dueTime?: ClassroomTimeOfDay;
  maxPoints?: number;
  workType?: 'ASSIGNMENT' | 'SHORT_ANSWER_QUESTION' | 'MULTIPLE_CHOICE_QUESTION';
  topicId?: string;
}

export interface ClassroomCourseWorkMaterial {
  courseId: string;
  id: string;
  title: string;
  description?: string;
  materials?: ClassroomMaterial[];
  state?: 'PUBLISHED' | 'DRAFT' | 'DELETED';
  alternateLink?: string;
  creationTime?: string;
  updateTime?: string;
  topicId?: string;
}

export interface ClassroomAnnouncement {
  courseId: string;
  id: string;
  text: string;
  materials?: ClassroomMaterial[];
  state?: 'PUBLISHED' | 'DRAFT' | 'DELETED';
  alternateLink?: string;
  creationTime?: string;
  updateTime?: string;
  creatorUserId?: string;
}

export interface ClassroomTopic {
  courseId: string;
  topicId: string;
  name: string;
  updateTime?: string;
}

export interface ClassroomStudentSubmission {
  courseId: string;
  courseWorkId: string;
  id: string;
  userId?: string;
  state?: 'NEW' | 'CREATED' | 'TURNED_IN' | 'RETURNED' | 'RECLAIMED_BY_STUDENT';
  late?: boolean;
  assignedGrade?: number;
  draftGrade?: number;
  alternateLink?: string;
  updateTime?: string;
}

export interface ClassroomUserProfile {
  id: string;
  name?: {
    fullName?: string;
    givenName?: string;
    familyName?: string;
  };
  emailAddress?: string;
  photoUrl?: string;
}

export interface ClassroomRosterMember {
  courseId: string;
  userId: string;
  profile?: ClassroomUserProfile;
}

export class ClassroomAuthError extends Error {
  needsConsent: boolean;
  isTokenExpired: boolean;

  constructor(
    message = 'Sessão expirada ou sem permissão do Google Classroom. Conecte novamente.',
    needsConsent = false,
    isTokenExpired = false
  ) {
    super(message);
    this.name = 'ClassroomAuthError';
    this.needsConsent = needsConsent;
    this.isTokenExpired = isTokenExpired;
  }
}

async function classroomFetch(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(`${CLASSROOM_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new ClassroomAuthError('Sessão Google expirada. Conecte novamente.', false, true);
  }

  if (res.status === 403) {
    const errBody = await res.text().catch(() => '');
    const lower = errBody.toLowerCase();
    if (
      lower.includes('insufficient') ||
      lower.includes('scope') ||
      lower.includes('access_token_scope_insufficient')
    ) {
      throw new ClassroomAuthError(
        'Sua conta ainda não autorizou as permissões do Google Classroom. Clique em conectar para liberar o acesso.',
        true,
        false
      );
    }
    throw new Error(
      `Permissão negada pelo Google Classroom para esta ação (${res.status}).`
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let parsedMessage = '';
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      parsedMessage = parsed?.error?.message ?? '';
    } catch {
      parsedMessage = errText;
    }
    throw new Error(
      parsedMessage
        ? `Google Classroom (${res.status}): ${parsedMessage}`
        : `Erro ao acessar o Google Classroom (${res.status}).`
    );
  }

  return res;
}

export async function listClassroomCourses(
  accessToken: string
): Promise<ClassroomCourse[]> {
  const allCourses: ClassroomCourse[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 4; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await classroomFetch(
      `/courses?pageSize=50${tokenParam}`,
      accessToken
    );
    const data = (await res.json()) as {
      courses?: ClassroomCourse[];
      nextPageToken?: string;
    };
    if (Array.isArray(data.courses)) {
      allCourses.push(...data.courses);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return allCourses;
}

export async function listCourseWork(
  accessToken: string,
  courseId: string
): Promise<ClassroomCourseWork[]> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/courseWork?pageSize=50&orderBy=dueDate desc`,
    accessToken
  );
  const data = (await res.json()) as { courseWork?: ClassroomCourseWork[] };
  return Array.isArray(data.courseWork) ? data.courseWork : [];
}

export async function listCourseWorkMaterials(
  accessToken: string,
  courseId: string
): Promise<ClassroomCourseWorkMaterial[]> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/courseWorkMaterials?pageSize=50`,
    accessToken
  );
  const data = (await res.json()) as {
    courseWorkMaterial?: ClassroomCourseWorkMaterial[];
  };
  return Array.isArray(data.courseWorkMaterial) ? data.courseWorkMaterial : [];
}

export async function listCourseAnnouncements(
  accessToken: string,
  courseId: string
): Promise<ClassroomAnnouncement[]> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/announcements?pageSize=30`,
    accessToken
  );
  const data = (await res.json()) as {
    announcements?: ClassroomAnnouncement[];
  };
  return Array.isArray(data.announcements) ? data.announcements : [];
}

export async function listCourseTopics(
  accessToken: string,
  courseId: string
): Promise<ClassroomTopic[]> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/topics?pageSize=50`,
    accessToken
  );
  const data = (await res.json()) as { topic?: ClassroomTopic[] };
  return Array.isArray(data.topic) ? data.topic : [];
}

export async function listMySubmissions(
  accessToken: string,
  courseId: string
): Promise<ClassroomStudentSubmission[]> {
  try {
    const res = await classroomFetch(
      `/courses/${encodeURIComponent(courseId)}/courseWork/-/studentSubmissions?userId=me&pageSize=100`,
      accessToken
    );
    const data = (await res.json()) as {
      studentSubmissions?: ClassroomStudentSubmission[];
    };
    return Array.isArray(data.studentSubmissions) ? data.studentSubmissions : [];
  } catch (err) {
    if (err instanceof ClassroomAuthError) throw err;
    return [];
  }
}

export async function listCourseRoster(
  accessToken: string,
  courseId: string
): Promise<{
  teachers: ClassroomRosterMember[];
  students: ClassroomRosterMember[];
}> {
  const [teachersRes, studentsRes] = await Promise.allSettled([
    classroomFetch(
      `/courses/${encodeURIComponent(courseId)}/teachers?pageSize=30`,
      accessToken
    ).then((r) => r.json() as Promise<{ teachers?: ClassroomRosterMember[] }>),
    classroomFetch(
      `/courses/${encodeURIComponent(courseId)}/students?pageSize=50`,
      accessToken
    ).then((r) => r.json() as Promise<{ students?: ClassroomRosterMember[] }>),
  ]);

  if (
    teachersRes.status === 'rejected' &&
    teachersRes.reason instanceof ClassroomAuthError
  ) {
    throw teachersRes.reason;
  }
  if (
    studentsRes.status === 'rejected' &&
    studentsRes.reason instanceof ClassroomAuthError
  ) {
    throw studentsRes.reason;
  }

  return {
    teachers:
      teachersRes.status === 'fulfilled' && Array.isArray(teachersRes.value.teachers)
        ? teachersRes.value.teachers
        : [],
    students:
      studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value.students)
        ? studentsRes.value.students
        : [],
  };
}

export async function createCourseAnnouncement(
  accessToken: string,
  courseId: string,
  text: string
): Promise<ClassroomAnnouncement> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/announcements`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        text: text.trim(),
        state: 'PUBLISHED',
      }),
    }
  );
  return (await res.json()) as ClassroomAnnouncement;
}

export async function deleteCourseAnnouncement(
  accessToken: string,
  courseId: string,
  announcementId: string
): Promise<void> {
  await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/announcements/${encodeURIComponent(announcementId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function createCourseTopic(
  accessToken: string,
  courseId: string,
  name: string
): Promise<ClassroomTopic> {
  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/topics`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ name: name.trim() }),
    }
  );
  return (await res.json()) as ClassroomTopic;
}

export async function createCourseWorkMaterial(
  accessToken: string,
  courseId: string,
  payload: { title: string; description?: string; linkUrl?: string; topicId?: string }
): Promise<ClassroomCourseWorkMaterial> {
  const body: Record<string, unknown> = {
    title: payload.title.trim(),
    state: 'PUBLISHED',
  };
  if (payload.description?.trim()) {
    body.description = payload.description.trim();
  }
  if (payload.topicId) {
    body.topicId = payload.topicId;
  }
  if (payload.linkUrl?.trim()) {
    body.materials = [
      {
        link: {
          url: payload.linkUrl.trim(),
        },
      },
    ];
  }

  const res = await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/courseWorkMaterials`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return (await res.json()) as ClassroomCourseWorkMaterial;
}

export async function turnInStudentSubmission(
  accessToken: string,
  courseId: string,
  courseWorkId: string,
  submissionId: string
): Promise<void> {
  await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(courseWorkId)}/studentSubmissions/${encodeURIComponent(submissionId)}:turnIn`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );
}

export async function reclaimStudentSubmission(
  accessToken: string,
  courseId: string,
  courseWorkId: string,
  submissionId: string
): Promise<void> {
  await classroomFetch(
    `/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(courseWorkId)}/studentSubmissions/${encodeURIComponent(submissionId)}:reclaim`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );
}

export function formatClassroomDueDateYmd(dueDate?: ClassroomDate): string | null {
  if (!dueDate?.year || !dueDate?.month || !dueDate?.day) return null;
  const y = String(dueDate.year).padStart(4, '0');
  const m = String(dueDate.month).padStart(2, '0');
  const d = String(dueDate.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatClassroomDueDateLabel(
  dueDate?: ClassroomDate,
  dueTime?: ClassroomTimeOfDay
): string | null {
  if (!dueDate?.year || !dueDate?.month || !dueDate?.day) return null;
  const datePart = `${String(dueDate.day).padStart(2, '0')}/${String(dueDate.month).padStart(2, '0')}/${dueDate.year}`;
  if (typeof dueTime?.hours === 'number') {
    const hh = String(dueTime.hours).padStart(2, '0');
    const mm = String(dueTime.minutes ?? 0).padStart(2, '0');
    return `${datePart} às ${hh}:${mm}`;
  }
  return datePart;
}

export function extractMaterialLinks(materials?: ClassroomMaterial[]): Array<{
  kind: 'drive' | 'youtube' | 'link' | 'form';
  title: string;
  url: string;
}> {
  if (!Array.isArray(materials)) return [];
  const results: Array<{ kind: 'drive' | 'youtube' | 'link' | 'form'; title: string; url: string }> = [];

  for (const m of materials) {
    if (m.driveFile?.driveFile?.alternateLink) {
      results.push({
        kind: 'drive',
        title: m.driveFile.driveFile.title || 'Arquivo do Drive',
        url: m.driveFile.driveFile.alternateLink,
      });
    } else if (m.youtubeVideo?.alternateLink) {
      results.push({
        kind: 'youtube',
        title: m.youtubeVideo.title || 'Vídeo do YouTube',
        url: m.youtubeVideo.alternateLink,
      });
    } else if (m.link?.url) {
      results.push({
        kind: 'link',
        title: m.link.title || m.link.url,
        url: m.link.url,
      });
    } else if (m.form?.formUrl) {
      results.push({
        kind: 'form',
        title: m.form.title || 'Formulário Google',
        url: m.form.formUrl,
      });
    }
  }

  return results;
}
