import { User } from 'firebase/auth';
import {
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderPlus,
  Link2,
  LogOut,
  Megaphone,
  NotebookPen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Subject } from '../types/study';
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
  ClassroomAnnouncement,
  ClassroomAuthError,
  ClassroomCourse,
  ClassroomCourseWork,
  ClassroomCourseWorkMaterial,
  ClassroomRosterMember,
  ClassroomStudentSubmission,
  ClassroomTopic,
  createCourseAnnouncement,
  createCourseTopic,
  createCourseWorkMaterial,
  deleteCourseAnnouncement,
  extractMaterialLinks,
  formatClassroomDueDateLabel,
  formatClassroomDueDateYmd,
  listClassroomCourses,
  listCourseAnnouncements,
  listCourseRoster,
  listCourseTopics,
  listCourseWork,
  listCourseWorkMaterials,
  listMySubmissions,
  reclaimStudentSubmission,
  turnInStudentSubmission,
} from '../utils/googleClassroom';
import { toSafeExternalUrl } from '../utils/urlSafety';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ClassroomViewProps {
  subjects: Subject[];
  onImportToNote: (
    subjectId: string,
    title: string,
    cues: string,
    content: string,
    summary: string
  ) => void;
  onCreateTask: (subjectId: string, title: string, dueDate?: string) => void;
  onStartFocus: (subjectId: string, label: string) => void;
  onSyncCoursesToSubjects: (courses: ClassroomCourse[]) => void;
}

type CourseTab = 'coursework' | 'materials' | 'announcements' | 'roster';

interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const WORK_TYPE_LABELS: Record<string, string> = {
  ASSIGNMENT: 'Atividade',
  SHORT_ANSWER_QUESTION: 'Pergunta curta',
  MULTIPLE_CHOICE_QUESTION: 'Múltipla escolha',
};

const SUBMISSION_STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  NEW: {
    label: 'Não iniciada',
    tone: 'text-slate-600 dark:text-slate-400',
  },
  CREATED: {
    label: 'Em andamento',
    tone: 'text-amber-700 dark:text-amber-400',
  },
  TURNED_IN: {
    label: 'Entregue',
    tone: 'text-emerald-700 dark:text-emerald-400',
  },
  RETURNED: {
    label: 'Devolvida',
    tone: 'text-blue-700 dark:text-blue-400',
  },
  RECLAIMED_BY_STUDENT: {
    label: 'Envio cancelado',
    tone: 'text-amber-700 dark:text-amber-400',
  },
};

export function ClassroomView({
  subjects,
  onImportToNote,
  onCreateTask,
  onStartFocus,
  onSyncCoursesToSubjects,
}: ClassroomViewProps) {
  const initialAuth = getCachedAuthSnapshot();
  const [needsAuth, setNeedsAuth] = useState(!initialAuth);
  const [needsScopeConsent, setNeedsScopeConsent] = useState(false);
  const [hasLiveToken, setHasLiveToken] = useState(Boolean(initialAuth));
  const [user, setUser] = useState<User | null>(initialAuth?.user ?? null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CourseTab>('coursework');

  const [courseWork, setCourseWork] = useState<ClassroomCourseWork[]>([]);
  const [courseMaterials, setCourseMaterials] = useState<ClassroomCourseWorkMaterial[]>([]);
  const [announcements, setAnnouncements] = useState<ClassroomAnnouncement[]>([]);
  const [topics, setTopics] = useState<ClassroomTopic[]>([]);
  const [submissionsByWorkId, setSubmissionsByWorkId] = useState<
    Record<string, ClassroomStudentSubmission>
  >({});
  const [teachers, setTeachers] = useState<ClassroomRosterMember[]>([]);
  const [students, setStudents] = useState<ClassroomRosterMember[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const [targetSubjectId, setTargetSubjectId] = useState(subjects[0]?.id ?? '');

  // Mutating forms (all require explicit confirmation modal before API execution)
  const [newAnnouncementText, setNewAnnouncementText] = useState('');
  const [newTopicName, setNewTopicName] = useState('');
  const [showNewMaterialForm, setShowNewMaterialForm] = useState(false);
  const [newMaterialTitle, setNewMaterialTitle] = useState('');
  const [newMaterialDescription, setNewMaterialDescription] = useState('');
  const [newMaterialLink, setNewMaterialLink] = useState('');
  const [newMaterialTopicId, setNewMaterialTopicId] = useState('');

  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!subjects.some((s) => s.id === targetSubjectId)) {
      setTargetSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, targetSubjectId]);

  const loadCourseDetails = useCallback(
    async (courseId: string, explicitToken?: string) => {
      const token = explicitToken ?? (await getAccessToken());
      if (!token) {
        setHasLiveToken(false);
        return;
      }

      setLoadingDetails(true);
      setDetailsError(null);
      try {
        const [
          workList,
          materialList,
          announcementList,
          topicList,
          submissionList,
          roster,
        ] = await Promise.all([
          listCourseWork(token, courseId).catch((err) => {
            if (err instanceof ClassroomAuthError) throw err;
            return [] as ClassroomCourseWork[];
          }),
          listCourseWorkMaterials(token, courseId).catch((err) => {
            if (err instanceof ClassroomAuthError) throw err;
            return [] as ClassroomCourseWorkMaterial[];
          }),
          listCourseAnnouncements(token, courseId).catch((err) => {
            if (err instanceof ClassroomAuthError) throw err;
            return [] as ClassroomAnnouncement[];
          }),
          listCourseTopics(token, courseId).catch((err) => {
            if (err instanceof ClassroomAuthError) throw err;
            return [] as ClassroomTopic[];
          }),
          listMySubmissions(token, courseId),
          listCourseRoster(token, courseId),
        ]);

        setCourseWork(workList);
        setCourseMaterials(materialList);
        setAnnouncements(announcementList);
        setTopics(topicList);
        const subMap: Record<string, ClassroomStudentSubmission> = {};
        for (const sub of submissionList) {
          if (sub.courseWorkId) subMap[sub.courseWorkId] = sub;
        }
        setSubmissionsByWorkId(subMap);
        setTeachers(roster.teachers);
        setStudents(roster.students);
      } catch (err) {
        if (err instanceof ClassroomAuthError) {
          if (err.isTokenExpired) {
            clearCachedToken();
            setHasLiveToken(false);
          }
          setNeedsAuth(true);
          setNeedsScopeConsent(err.needsConsent);
          setAuthError(err.message);
        } else {
          setDetailsError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar os detalhes desta turma.'
          );
        }
      } finally {
        setLoadingDetails(false);
      }
    },
    []
  );

  const loadCourses = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken ?? (await getAccessToken());
      if (!token) {
        setHasLiveToken(false);
        return;
      }

      setLoadingCourses(true);
      setCoursesError(null);
      try {
        const list = await listClassroomCourses(token);
        setCourses(list);
        setHasLiveToken(true);
        setNeedsAuth(false);
        setNeedsScopeConsent(false);
        const firstActive =
          list.find((c) => c.courseState === 'ACTIVE') ?? list[0] ?? null;
        if (firstActive) {
          setSelectedCourseId((prev) =>
            prev && list.some((c) => c.id === prev) ? prev : firstActive.id
          );
        } else {
          setSelectedCourseId(null);
        }
      } catch (err) {
        if (err instanceof ClassroomAuthError) {
          if (err.isTokenExpired) {
            clearCachedToken();
            setHasLiveToken(false);
          }
          setNeedsAuth(true);
          setNeedsScopeConsent(err.needsConsent);
          setAuthError(err.message);
        } else {
          setCoursesError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar suas turmas no Google Classroom.'
          );
        }
      } finally {
        setLoadingCourses(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setHasLiveToken(true);
        setNeedsAuth(false);
        void loadCourses(token);
      },
      (signedInUser) => {
        setUser(signedInUser);
        setHasLiveToken(false);
        setNeedsAuth(true);
      }
    );

    const unsubscribeToken = subscribeTokenChange((token, currentUser) => {
      setUser(currentUser);
      if (token) {
        setHasLiveToken(true);
        setNeedsAuth(false);
        void loadCourses(token);
      } else {
        setHasLiveToken(false);
        setNeedsAuth(true);
      }
    });

    return () => {
      unsubscribe();
      unsubscribeToken();
    };
  }, [loadCourses]);

  useEffect(() => {
    if (selectedCourseId && hasLiveToken && !needsAuth) {
      void loadCourseDetails(selectedCourseId);
    }
  }, [selectedCourseId, hasLiveToken, needsAuth, loadCourseDetails]);

  const obtainLiveToken = useCallback(async (): Promise<string | null> => {
    const existing = await getAccessToken();
    if (existing) {
      setHasLiveToken(true);
      return existing;
    }

    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await ensureAccessTokenInteractive();
      if (res) {
        setUser(res.user);
        setHasLiveToken(true);
        setNeedsAuth(false);
        return res.accessToken;
      }
      return null;
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível renovar a sessão do Google Classroom.'
      );
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const handleLogin = async (forceAccountSwitch = false, forceConsent = false) => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn({
        forceAccountSwitch,
        forceConsent: forceConsent || needsScopeConsent,
      });
      if (res) {
        setUser(res.user);
        setHasLiveToken(true);
        setNeedsAuth(false);
        setNeedsScopeConsent(false);
        await loadCourses(res.accessToken);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao Google Classroom. Tente novamente.'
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
    setNeedsScopeConsent(false);
    setCourses([]);
    setSelectedCourseId(null);
  };

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (courseFilter === 'ACTIVE' && c.courseState && c.courseState !== 'ACTIVE') {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.section ?? '').toLowerCase().includes(q) ||
        (c.room ?? '').toLowerCase().includes(q)
      );
    });
  }, [courses, courseFilter, searchQuery]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  const topicNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of topics) map.set(t.topicId, t.name);
    return map;
  }, [topics]);

  // Match a subject in workspace by course name if present, otherwise fallback to targetSubjectId
  const resolveSubjectIdForCourse = (course: ClassroomCourse | null) => {
    if (course) {
      const matched = subjects.find(
        (s) => s.name.trim().toLowerCase() === course.name.trim().toLowerCase()
      );
      if (matched) return matched.id;
    }
    return targetSubjectId || subjects[0]?.id || '';
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirmation) return;
    setIsMutating(true);
    setActionNotice(null);
    try {
      await pendingConfirmation.onConfirm();
      setPendingConfirmation(null);
    } catch (err) {
      if (err instanceof ClassroomAuthError) {
        if (err.isTokenExpired) {
          clearCachedToken();
          setHasLiveToken(false);
        }
        setNeedsAuth(true);
        setNeedsScopeConsent(err.needsConsent);
        setAuthError(err.message);
        setPendingConfirmation(null);
      } else {
        setDetailsError(
          err instanceof Error
            ? err.message
            : 'Não foi possível concluir a ação no Google Classroom.'
        );
        setPendingConfirmation(null);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestCreateAnnouncement = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newAnnouncementText.trim()) return;
    const textToPost = newAnnouncementText.trim();
    const course = selectedCourse;

    setPendingConfirmation({
      title: 'Publicar aviso no Google Classroom?',
      description: `Este aviso ficará visível para a turma "${course.name}": "${textToPost.slice(0, 160)}${textToPost.length > 160 ? '...' : ''}"`,
      confirmLabel: 'Publicar aviso',
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await createCourseAnnouncement(token, course.id, textToPost);
        setNewAnnouncementText('');
        setActionNotice(`Aviso publicado na turma "${course.name}".`);
        await loadCourseDetails(course.id, token);
      },
    });
  };

  const handleRequestDeleteAnnouncement = (announcement: ClassroomAnnouncement) => {
    if (!selectedCourse) return;
    const course = selectedCourse;
    setPendingConfirmation({
      title: 'Excluir aviso do Google Classroom?',
      description: `Tem certeza que deseja excluir permanentemente este aviso da turma "${course.name}"? Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir aviso',
      destructive: true,
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await deleteCourseAnnouncement(token, course.id, announcement.id);
        setActionNotice('Aviso removido do Google Classroom.');
        await loadCourseDetails(course.id, token);
      },
    });
  };

  const handleRequestCreateTopic = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newTopicName.trim()) return;
    const topicName = newTopicName.trim();
    const course = selectedCourse;

    setPendingConfirmation({
      title: 'Criar tópico no Google Classroom?',
      description: `Deseja criar o tópico "${topicName}" na turma "${course.name}"?`,
      confirmLabel: 'Criar tópico',
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await createCourseTopic(token, course.id, topicName);
        setNewTopicName('');
        setActionNotice(`Tópico "${topicName}" criado em "${course.name}".`);
        await loadCourseDetails(course.id, token);
      },
    });
  };

  const handleRequestCreateMaterial = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newMaterialTitle.trim()) return;
    const course = selectedCourse;
    const payload = {
      title: newMaterialTitle.trim(),
      description: newMaterialDescription.trim(),
      linkUrl: newMaterialLink.trim(),
      topicId: newMaterialTopicId || undefined,
    };

    setPendingConfirmation({
      title: 'Publicar material no Google Classroom?',
      description: `O material "${payload.title}" será publicado na turma "${course.name}"${payload.linkUrl ? ` com o link ${payload.linkUrl}` : ''}.`,
      confirmLabel: 'Publicar material',
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await createCourseWorkMaterial(token, course.id, payload);
        setNewMaterialTitle('');
        setNewMaterialDescription('');
        setNewMaterialLink('');
        setNewMaterialTopicId('');
        setShowNewMaterialForm(false);
        setActionNotice(`Material "${payload.title}" publicado em "${course.name}".`);
        await loadCourseDetails(course.id, token);
      },
    });
  };

  const handleRequestTurnIn = (
    work: ClassroomCourseWork,
    submission: ClassroomStudentSubmission
  ) => {
    if (!selectedCourse) return;
    const course = selectedCourse;
    setPendingConfirmation({
      title: 'Entregar atividade no Google Classroom?',
      description: `Confirmar a entrega da atividade "${work.title}" na turma "${course.name}"?`,
      confirmLabel: 'Entregar atividade',
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await turnInStudentSubmission(token, course.id, work.id, submission.id);
        setActionNotice(`Atividade "${work.title}" marcada como entregue.`);
        await loadCourseDetails(course.id, token);
      },
    });
  };

  const handleRequestReclaim = (
    work: ClassroomCourseWork,
    submission: ClassroomStudentSubmission
  ) => {
    if (!selectedCourse) return;
    const course = selectedCourse;
    setPendingConfirmation({
      title: 'Cancelar entrega da atividade?',
      description: `Deseja cancelar o envio de "${work.title}" na turma "${course.name}" para editar novamente?`,
      confirmLabel: 'Cancelar entrega',
      destructive: true,
      onConfirm: async () => {
        const token = await obtainLiveToken();
        if (!token) return;
        await reclaimStudentSubmission(token, course.id, work.id, submission.id);
        setActionNotice(`Envio de "${work.title}" cancelado.`);
        await loadCourseDetails(course.id, token);
      },
    });
  };

  if (needsAuth) {
    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 space-y-6">
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
            {needsScopeConsent
              ? 'Autorizar acesso ao Google Classroom'
              : user
                ? `Continuar com sua conta Google (${user.email})`
                : 'Conecte o Google Classroom ao seu Caderno'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {needsScopeConsent
              ? 'Sua conta já estava conectada apenas ao Drive. Clique abaixo para aprovar as permissões do Google Classroom e visualizar suas turmas, atividades, materiais e avisos.'
              : 'Acesse suas turmas do Google Classroom, transforme atividades em tarefas do Planejamento, importe avisos ou materiais para Anotações e inicie sessões de foco direto de cada atividade.'}
          </p>
        </div>

        <div className="pt-2 flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <GoogleSignInButton
              onClick={() => void handleLogin(false, true)}
              loading={isLoggingIn}
              label={needsScopeConsent ? 'Autorizar Google Classroom' : 'Sign in with Google'}
            />
            {user && (
              <button
                type="button"
                onClick={() => void handleLogin(true, true)}
                disabled={isLoggingIn}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Usar outra conta Google
              </button>
            )}
          </div>
          {authError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{authError}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Connection Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Conectado ao Google Classroom ·{' '}
            <span className="font-mono tabular-nums">{courses.length}</span>{' '}
            {courses.length === 1 ? 'turma' : 'turmas'}
          </div>
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
            {user?.displayName ? `${user.displayName} (${user.email})` : user?.email}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {courses.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onSyncCoursesToSubjects(
                  courses.filter((c) => !c.courseState || c.courseState === 'ACTIVE')
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Criar matérias das turmas</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadCourses()}
            disabled={loadingCourses}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingCourses ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogin(true, true)}
            disabled={isLoggingIn}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Trocar conta
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Desconectar</span>
          </button>
        </div>
      </section>

      {coursesError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-4 text-sm text-red-700 dark:text-red-300">
          {coursesError}
        </div>
      )}

      {actionNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Main Split: Courses List + Selected Course Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Courses */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Suas turmas
            </h2>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCourseFilter('ACTIVE')}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  courseFilter === 'ACTIVE'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Ativas
              </button>
              <button
                type="button"
                onClick={() => setCourseFilter('ALL')}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  courseFilter === 'ALL'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Todas
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar turmas..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {loadingCourses ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredCourses.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Nenhuma turma encontrada neste filtro.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {filteredCourses.map((course) => {
                const isSelected = selectedCourse?.id === course.id;
                return (
                  <li key={course.id} className="py-1 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setSelectedCourseId(course.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors space-y-1 ${
                        isSelected
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {course.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {course.section && <span className="truncate">{course.section}</span>}
                        {course.section && course.room && <span aria-hidden="true">·</span>}
                        {course.room && <span className="truncate">Sala {course.room}</span>}
                        {course.courseState && course.courseState !== 'ACTIVE' && (
                          <>
                            {(course.section || course.room) && <span aria-hidden="true">·</span>}
                            <span>{course.courseState === 'ARCHIVED' ? 'Arquivada' : course.courseState}</span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Right Column: Course Workspace */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          {!selectedCourse ? (
            <div className="py-16 text-center space-y-2">
              <BookOpen className="h-8 w-8 text-slate-400 mx-auto" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Selecione uma turma do Google Classroom
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Veja atividades com prazo, materiais postados, avisos do mural e envie tarefas diretamente para o seu Planejamento ou Anotações.
              </p>
            </div>
          ) : (
            <>
              {/* Course Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedCourse.section || 'Google Classroom'}
                    {selectedCourse.room ? ` · Sala ${selectedCourse.room}` : ''}
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {selectedCourse.name}
                  </h2>
                  {selectedCourse.descriptionHeading && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {selectedCourse.descriptionHeading}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {subjects.length > 0 && (
                    <select
                      value={resolveSubjectIdForCourse(selectedCourse)}
                      onChange={(e) => setTargetSubjectId(e.target.value)}
                      aria-label="Matéria de destino no Caderno"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {(() => {
                    const safeCourseLink = toSafeExternalUrl(selectedCourse.alternateLink);
                    if (!safeCourseLink) return null;
                    return (
                      <a
                        href={safeCourseLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Abrir no Classroom</span>
                      </a>
                    );
                  })()}
                </div>
              </div>

              {/* Course Sub-Navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('coursework')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeTab === 'coursework'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span>Atividades</span>
                    <span className="font-mono tabular-nums opacity-75">({courseWork.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('materials')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeTab === 'materials'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Materiais</span>
                    <span className="font-mono tabular-nums opacity-75">
                      ({courseMaterials.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('announcements')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeTab === 'announcements'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>Mural</span>
                    <span className="font-mono tabular-nums opacity-75">
                      ({announcements.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('roster')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeTab === 'roster'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>Tópicos e Turma</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loadingDetails}
                  onClick={() => void loadCourseDetails(selectedCourse.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDetails ? 'animate-spin' : ''}`} />
                  <span>Recarregar turma</span>
                </button>
              </div>

              {detailsError && (
                <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg p-3.5 text-xs sm:text-sm text-red-700 dark:text-red-300">
                  {detailsError}
                </div>
              )}

              {loadingDetails ? (
                <div className="space-y-3 py-4">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <>
                  {/* Tab 1: CourseWork (Assignments) */}
                  {activeTab === 'coursework' && (
                    <div className="space-y-3">
                      {courseWork.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                          Nenhuma atividade publicada nesta turma.
                        </p>
                      ) : (
                        courseWork.map((work) => {
                          const dueLabel = formatClassroomDueDateLabel(work.dueDate, work.dueTime);
                          const dueYmd = formatClassroomDueDateYmd(work.dueDate);
                          const submission = submissionsByWorkId[work.id];
                          const subStatus = submission?.state
                            ? SUBMISSION_STATUS_LABELS[submission.state]
                            : null;
                          const links = extractMaterialLinks(work.materials);
                          const topicName = work.topicId
                            ? topicNameMap.get(work.topicId)
                            : undefined;
                          const destSubjectId = resolveSubjectIdForCourse(selectedCourse);

                          return (
                            <article
                              key={work.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    <span>
                                      {WORK_TYPE_LABELS[work.workType ?? 'ASSIGNMENT'] ?? 'Atividade'}
                                    </span>
                                    {topicName && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{topicName}</span>
                                      </>
                                    )}
                                    {dueLabel && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          Entrega: {dueLabel}
                                        </span>
                                      </>
                                    )}
                                    {typeof work.maxPoints === 'number' && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          {work.maxPoints} pts
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                                    {work.title}
                                  </h3>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {subStatus && (
                                    <span className={`text-xs font-medium ${subStatus.tone}`}>
                                      {subStatus.label}
                                      {submission?.assignedGrade !== undefined && (
                                        <span className="font-mono tabular-nums">
                                          {' '}
                                          ({submission.assignedGrade}/{work.maxPoints ?? '—'})
                                        </span>
                                      )}
                                    </span>
                                  )}
                                  {(() => {
                                    const safeWorkLink = toSafeExternalUrl(work.alternateLink);
                                    if (!safeWorkLink) return null;
                                    return (
                                      <a
                                        href={safeWorkLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                                        aria-label={`Abrir ${work.title} no Google Classroom`}
                                        title="Abrir no Google Classroom"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                    );
                                  })()}
                                </div>
                              </div>

                              {work.description && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed">
                                  {work.description}
                                </p>
                              )}

                              {links.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {links.map((item, idx) => {
                                    const safeItemUrl = toSafeExternalUrl(item.url);
                                    if (!safeItemUrl) return null;
                                    return (
                                      <a
                                        key={`${work.id}-mat-${idx}`}
                                        href={safeItemUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-md hover:underline max-w-full"
                                      >
                                        <Link2 className="h-3 w-3 shrink-0" />
                                        <span className="truncate">{item.title}</span>
                                      </a>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onCreateTask(
                                      destSubjectId,
                                      `${selectedCourse.name}: ${work.title}`,
                                      dueYmd ?? undefined
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5" />
                                  <span>Adicionar ao Planejamento</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onStartFocus(destSubjectId, `${selectedCourse.name} — ${work.title}`)
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  <span>Estudar com Pomodoro</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onImportToNote(
                                      destSubjectId,
                                      work.title,
                                      [
                                        `Turma: ${selectedCourse.name}`,
                                        dueLabel ? `Prazo: ${dueLabel}` : '',
                                        topicName ? `Tópico: ${topicName}` : '',
                                      ]
                                        .filter(Boolean)
                                        .join('\n'),
                                      [
                                        work.description || '(Sem descrição)',
                                        links.length > 0
                                          ? `\nAnexos:\n${links.map((l) => `- ${l.title}: ${l.url}`).join('\n')}`
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join('\n'),
                                      `Atividade importada do Google Classroom (${selectedCourse.name}).`
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <NotebookPen className="h-3.5 w-3.5" />
                                  <span>Salvar em Anotações</span>
                                </button>

                                {submission &&
                                  (submission.state === 'CREATED' ||
                                    submission.state === 'NEW' ||
                                    submission.state === 'RECLAIMED_BY_STUDENT') && (
                                    <button
                                      type="button"
                                      onClick={() => handleRequestTurnIn(work, submission)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                                    >
                                      <Send className="h-3.5 w-3.5" />
                                      <span>Entregar atividade</span>
                                    </button>
                                  )}

                                {submission && submission.state === 'TURNED_IN' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestReclaim(work, submission)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    <Undo2 className="h-3.5 w-3.5" />
                                    <span>Cancelar envio</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Tab 2: CourseWorkMaterials */}
                  {activeTab === 'materials' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Materiais de referência postados nesta turma.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowNewMaterialForm((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/50 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{showNewMaterialForm ? 'Fechar formulário' : 'Novo material'}</span>
                        </button>
                      </div>

                      {showNewMaterialForm && (
                        <form
                          onSubmit={handleRequestCreateMaterial}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              required
                              value={newMaterialTitle}
                              onChange={(e) => setNewMaterialTitle(e.target.value)}
                              placeholder="Título do material"
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                            />
                            <select
                              value={newMaterialTopicId}
                              onChange={(e) => setNewMaterialTopicId(e.target.value)}
                              aria-label="Tópico opcional"
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                            >
                              <option value="">Sem tópico</option>
                              {topics.map((t) => (
                                <option key={t.topicId} value={t.topicId}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="url"
                            value={newMaterialLink}
                            onChange={(e) => setNewMaterialLink(e.target.value)}
                            placeholder="Link externo opcional (https://...)"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <textarea
                            rows={2}
                            value={newMaterialDescription}
                            onChange={(e) => setNewMaterialDescription(e.target.value)}
                            placeholder="Descrição opcional..."
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                            >
                              Publicar no Classroom
                            </button>
                          </div>
                        </form>
                      )}

                      {courseMaterials.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                          Nenhum material de apoio cadastrado nesta turma.
                        </p>
                      ) : (
                        courseMaterials.map((mat) => {
                          const links = extractMaterialLinks(mat.materials);
                          const topicName = mat.topicId
                            ? topicNameMap.get(mat.topicId)
                            : undefined;
                          const destSubjectId = resolveSubjectIdForCourse(selectedCourse);

                          return (
                            <article
                              key={mat.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    <span>Material</span>
                                    {topicName && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{topicName}</span>
                                      </>
                                    )}
                                    {mat.updateTime && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          {new Date(mat.updateTime).toLocaleDateString('pt-BR')}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                                    {mat.title}
                                  </h3>
                                </div>
                                {(() => {
                                  const safeMatLink = toSafeExternalUrl(mat.alternateLink);
                                  if (!safeMatLink) return null;
                                  return (
                                    <a
                                      href={safeMatLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                                      aria-label={`Abrir ${mat.title} no Classroom`}
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  );
                                })()}
                              </div>

                              {mat.description && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed">
                                  {mat.description}
                                </p>
                              )}

                              {links.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {links.map((item, idx) => {
                                    const safeItemUrl = toSafeExternalUrl(item.url);
                                    if (!safeItemUrl) return null;
                                    return (
                                      <a
                                        key={`${mat.id}-link-${idx}`}
                                        href={safeItemUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-md hover:underline max-w-full"
                                      >
                                        <Link2 className="h-3 w-3 shrink-0" />
                                        <span className="truncate">{item.title}</span>
                                      </a>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onImportToNote(
                                      destSubjectId,
                                      mat.title,
                                      [
                                        `Turma: ${selectedCourse.name}`,
                                        topicName ? `Tópico: ${topicName}` : '',
                                      ]
                                        .filter(Boolean)
                                        .join('\n'),
                                      [
                                        mat.description || '(Material sem texto descritivo)',
                                        links.length > 0
                                          ? `\nLinks:\n${links.map((l) => `- ${l.title}: ${l.url}`).join('\n')}`
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join('\n'),
                                      `Material importado do Google Classroom (${selectedCourse.name}).`
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <NotebookPen className="h-3.5 w-3.5" />
                                  <span>Importar para Anotações</span>
                                </button>
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Tab 3: Announcements */}
                  {activeTab === 'announcements' && (
                    <div className="space-y-4">
                      <form
                        onSubmit={handleRequestCreateAnnouncement}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                      >
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Publicar aviso no mural de {selectedCourse.name}
                        </label>
                        <textarea
                          rows={2}
                          value={newAnnouncementText}
                          onChange={(e) => setNewAnnouncementText(e.target.value)}
                          placeholder="Escreva um aviso para a turma..."
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={!newAnnouncementText.trim()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Publicar aviso</span>
                          </button>
                        </div>
                      </form>

                      {announcements.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                          Nenhum aviso publicado no mural desta turma.
                        </p>
                      ) : (
                        announcements.map((ann) => {
                          const links = extractMaterialLinks(ann.materials);
                          const destSubjectId = resolveSubjectIdForCourse(selectedCourse);

                          return (
                            <article
                              key={ann.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {ann.updateTime
                                    ? new Date(ann.updateTime).toLocaleString('pt-BR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : 'Aviso'}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onImportToNote(
                                        destSubjectId,
                                        `Aviso: ${selectedCourse.name}`,
                                        `Mural do Google Classroom`,
                                        ann.text,
                                        `Aviso salvo do mural de ${selectedCourse.name}.`
                                      )
                                    }
                                    className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
                                  >
                                    Salvar nota
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteAnnouncement(ann)}
                                    aria-label="Excluir aviso do Google Classroom"
                                    title="Excluir aviso"
                                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                                {ann.text}
                              </p>

                              {links.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {links.map((item, idx) => {
                                    const safeItemUrl = toSafeExternalUrl(item.url);
                                    if (!safeItemUrl) return null;
                                    return (
                                      <a
                                        key={`${ann.id}-link-${idx}`}
                                        href={safeItemUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-md hover:underline"
                                      >
                                        <Link2 className="h-3 w-3 shrink-0" />
                                        <span className="truncate">{item.title}</span>
                                      </a>
                                    );
                                  })}
                                </div>
                              )}
                            </article>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Tab 4: Topics & Roster */}
                  {activeTab === 'roster' && (
                    <div className="space-y-6">
                      {/* Topics */}
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Tópicos da turma ({topics.length})
                          </h3>
                          <form onSubmit={handleRequestCreateTopic} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={newTopicName}
                              onChange={(e) => setNewTopicName(e.target.value)}
                              placeholder="Novo tópico..."
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="submit"
                              disabled={!newTopicName.trim()}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Criar</span>
                            </button>
                          </form>
                        </div>

                        {topics.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Nenhum tópico cadastrado nesta turma.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {topics.map((t) => (
                              <div
                                key={t.topicId}
                                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                              >
                                {t.name}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Teachers & Students */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
                        <div className="space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Professores ({teachers.length})
                          </h3>
                          {teachers.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Lista de professores indisponível.
                            </p>
                          ) : (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                              {teachers.map((t) => (
                                <li key={t.userId} className="py-2 flex items-center gap-2.5">
                                  <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                                    {(t.profile?.name?.fullName ?? 'P').slice(0, 1).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                      {t.profile?.name?.fullName ?? 'Professor'}
                                    </div>
                                    {t.profile?.emailAddress && (
                                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        {t.profile.emailAddress}
                                      </div>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Alunos ({students.length})
                          </h3>
                          {students.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Lista de alunos restrita ou vazia nesta turma.
                            </p>
                          ) : (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                              {students.map((st) => (
                                <li key={st.userId} className="py-2 flex items-center gap-2.5">
                                  <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                                    {(st.profile?.name?.fullName ?? 'A').slice(0, 1).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                      {st.profile?.name?.fullName ?? 'Aluno'}
                                    </div>
                                    {st.profile?.emailAddress && (
                                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        {st.profile.emailAddress}
                                      </div>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </div>

      {/* Explicit Confirmation Modal for all mutating/destructive Classroom API operations */}
      {pendingConfirmation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="classroom-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3
                id="classroom-confirm-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {pendingConfirmation.title}
              </h3>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingConfirmation(null)}
                aria-label="Fechar confirmação"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {pendingConfirmation.description}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingConfirmation(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap ${
                  pendingConfirmation.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {isMutating ? 'Executando...' : pendingConfirmation.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
