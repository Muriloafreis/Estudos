export type NavSection = 'overview' | 'tutor' | 'simulado' | 'caderno' | 'materials' | 'classroom' | 'calendar' | 'references' | 'flashcards' | 'pomodoro' | 'notes' | 'planner' | 'gamification';

export type ReviewRating = 'hard' | 'good' | 'easy';

export type TaskPriority = 'low' | 'medium' | 'high';

export type TutorMode = 'socratic' | 'quiz' | 'explain';

export type Trf3TechnicianArea = 'admin' | 'ti';

export type TutorTargetMode = 'geral' | 'concurso' | 'certificacao';

export type ConcursoPreset = 'trf3_admin' | 'trf3_ti' | 'custom';

export type ErrorRootCause = 'conceito' | 'pegadinha' | 'confusao_servicos' | 'atencao';

export type GroundingStatus = 'verified' | 'unverified';

export interface TutorTargetConfig {
  mode: TutorTargetMode;
  concursoPreset: ConcursoPreset;
  customConcursoName: string;
  certificationName: string;
}

export interface Subject {
  id: string;
  name: string;
  color: string; // Hex accent used strictly in small indicators/bars
  updatedAt?: string;
}

export interface Flashcard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  hardCount?: number;
  reviewCount?: number;
  nextReviewAt: string; // ISO date string
  lastReviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Deck {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StudyNote {
  id: string;
  subjectId: string;
  title: string;
  cues: string; // Cornell cue column / key questions
  content: string; // Main study notes
  summary: string; // Synthesis at the bottom
  updatedAt: string;
  createdAt: string;
}

export interface StudyTask {
  id: string;
  subjectId: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  priority: TaskPriority;
  estimatedMinutes: number;
  completed: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface FocusSession {
  id: string;
  subjectId: string;
  taskId?: string;
  minutes: number;
  completedAt: string; // ISO string
  note?: string;
  updatedAt?: string;
}

export interface WeakPointRecord {
  id: string;
  subjectId: string;
  topic: string;
  evidence: string;
  actionPlan: string;
  severity: 'high' | 'medium' | 'resolved';
  rootCause?: ErrorRootCause;
  updatedAt: string;
}

export interface TutorSuggestedFlashcard {
  front: string;
  back: string;
  hint?: string;
}

export interface DistractorExplanation {
  optionIndex: number;
  reason: string;
}

export interface TopicMasteryRecord {
  id: string;
  certCode: string;
  subjectId: string;
  domain: string;
  subtopic: string;
  attempts: number;
  correctCount: number;
  wrongCount: number;
  doubtCount: number;
  consecutiveCorrect: number;
  gapWeight: number;
  mastered: boolean;
  rootCauseCounts?: Partial<Record<ErrorRootCause, number>>;
  lastQuestionSummary?: string;
  lastCompanyUsed?: string;
  lastAttemptAt: string;
  updatedAt: string;
}

export interface TutorGuidedQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  selectedOptionIndex?: number;
  domain?: string;
  subtopic?: string;
  focusType?: 'gap' | 'domain_review';
  focusLabel?: string;
  scenarioCompany?: string;
  correctReason?: string;
  distractorAnalysis?: DistractorExplanation[];
  goldenRule?: string;
  answeredWithDoubt?: boolean;
  savedTrapToStudy?: boolean;
  rootCause?: ErrorRootCause;
}

export interface TutorMessage {
  id: string;
  role: 'user' | 'tutor';
  text: string;
  timestamp: string;
  updatedAt?: string;
  suggestedFlashcard?: TutorSuggestedFlashcard;
  savedFlashcard?: boolean;
  guidedQuestion?: TutorGuidedQuestion;
  guidedQuestions?: TutorGuidedQuestion[];
  officialSources?: GroundSourceLink[];
  groundingStatus?: GroundingStatus;
  unverifiedWarning?: string;
}

export type ExplanationDepth = 'complete' | 'exam_review' | 'practical';

export interface DetailedExplanationSection {
  heading: string;
  explanation: string;
  practicalExample: string;
  keyTakeaway: string;
}

export interface DetailedExplanationResult {
  id: string;
  lessonNumber: number;
  subjectId: string;
  subjectName: string;
  topic: string;
  depth: ExplanationDepth;
  generatedAt: string;
  title: string;
  overview: string;
  sections: DetailedExplanationSection[];
  commonMistakes: string[];
  studyChecklist: string[];
  suggestedFlashcards: TutorSuggestedFlashcard[];
  officialSources?: GroundSourceLink[];
  groundingStatus?: GroundingStatus;
  unverifiedWarning?: string;
}

export type RevisionFocusMode = 'recall' | 'sprint' | 'quiz';

export interface RevisionConfusionPair {
  conceptA: string;
  conceptB: string;
  difference: string;
}

export interface RevisionRecallQuestion {
  question: string;
  expectedAnswer: string;
  tip: string;
}

export interface RevisionQuizItem {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  domain?: string;
  subtopic?: string;
  focusType?: 'gap' | 'domain_review';
  focusLabel?: string;
  scenarioCompany?: string;
  correctReason?: string;
  distractorAnalysis?: DistractorExplanation[];
  goldenRule?: string;
}

export interface DetailedRevisionResult {
  subjectId: string;
  subjectName: string;
  topic: string;
  focusMode: RevisionFocusMode;
  generatedAt: string;
  title: string;
  overview: string;
  keyPoints: string[];
  confusionPairs: RevisionConfusionPair[];
  recallQuestions: RevisionRecallQuestion[];
  quizItems: RevisionQuizItem[];
  suggestedFlashcards: TutorSuggestedFlashcard[];
  officialSources?: GroundSourceLink[];
  groundingStatus?: GroundingStatus;
  unverifiedWarning?: string;
}

export interface StudySettings {
  dailyGoalMinutes: number;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  soundEnabled: boolean;
  theme: 'light' | 'dark';
}

export interface GroundSourceLink {
  title: string;
  uri: string;
}

export interface CustomOfficialDocEntry {
  id: string;
  subjectId: string;
  title: string;
  url?: string;
  notes?: string;
  addedAt: string;
  updatedAt?: string;
}

export interface MaterialUpdateItem {
  id: string;
  baseSubjectId: string;
  baseSubjectName: string;
  title: string;
  whatChanged: string;
  publishedOrUpdatedInfo: string;
  sourceTitle: string;
  sourceUrl: string;
  cues: string;
  content: string;
  summary: string;
}

export interface RelatedReferenceItem {
  id: string;
  baseSubjectNames: string[];
  title: string;
  relationType: 'cites' | 'prerequisite_for' | 'standard_or_framework' | 'advanced_continuation';
  relationExplanation: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  suggestedColor: string;
  cues: string;
  content: string;
  tasks: Array<{
    title: string;
    estimatedMinutes: number;
    priority: TaskPriority;
  }>;
}

export interface ResearchResult {
  searchedAt: string;
  scopeLabel: string;
  overview: string;
  updates: MaterialUpdateItem[];
  relatedMaterials: RelatedReferenceItem[];
  groundingSources: GroundSourceLink[];
  usedFallback?: boolean;
  notice?: string;
}

export type ChalkboardOrigin = 'estudo' | 'revisao';

export interface ChalkboardSchemeGroup {
  title: string;
  points: string[];
}

export interface ChalkboardComparison {
  leftLabel: string;
  rightLabel: string;
  summary: string;
}

export interface ChalkboardEntry {
  id: string;
  subjectId: string;
  subjectName: string;
  orderNumber: number;
  origin: ChalkboardOrigin;
  sourceLabel: string;
  topic: string;
  title: string;
  objective: string;
  centralConcept: string;
  schemeGroups: ChalkboardSchemeGroup[];
  comparisons: ChalkboardComparison[];
  workedExample: string;
  threeLineSummary: string;
  memorizeItems: string[];
  officialSources?: GroundSourceLink[];
  copiedToPhysicalNotebook: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ChalkboardEntryDraft = Omit<
  ChalkboardEntry,
  'id' | 'orderNumber' | 'copiedToPhysicalNotebook' | 'createdAt'
> & {
  copiedToPhysicalNotebook?: boolean;
  createdAt?: string;
};

export interface InactivityAlertConfig {
  enabled: boolean; // Auto-agendamento preventivo no Google Calendar
  inactivityAlertsEnabled?: boolean; // Alerta de inatividade 24h no app (padrão true; desativável)
  emailOptIn?: boolean; // Opt-in explícito obrigatório para incluir envio/lembrete por e-mail
  nightShift12x36Enabled: boolean;
  shiftAnchorDate: string; // YYYY-MM-DD de um dia em que inicia plantão
  shiftStartHour: number; // padrão 19
  shiftEndHour: number; // padrão 7
  restStartHour?: number; // padrão 7 (início do descanso pós-plantão)
  restEndHour?: number; // padrão 14 (fim do descanso pós-plantão)
  energyStudyStartHour?: number; // padrão 8 (início da janela acordada)
  energyStudyEndHour?: number; // padrão 22 (fim da janela acordada)
  restDaysOfWeek?: number[]; // 0=Dom .. 6=Sáb configurados como descanso
  manualRestDates?: string[]; // YYYY-MM-DD marcados manualmente como descanso
  streakFreezeDates?: string[]; // YYYY-MM-DD protegidos por "congelar streak"
  streakFreezesAvailable?: number; // quantidade de escudos disponíveis (padrão 2)
  thresholdHours: number; // padrão 24 (> 1 dia)
  recipientEmail?: string;
  lastAlertSentAt?: string;
  lastAlertForActivityAt?: string;
  lastCalendarEventLink?: string;
}

export interface MockExamQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  domain: string;
  subtopic: string;
  scenarioCompany?: string;
  correctReason: string;
  distractorAnalysis: DistractorExplanation[];
  goldenRule?: string;
}

export interface MockExamAnswerRecord {
  questionIndex: number;
  selectedIndex: number;
  isCorrect: boolean;
  elapsedSeconds: number;
  rootCause?: ErrorRootCause;
  withDoubt?: boolean;
  savedFlashcard?: boolean;
}

export interface MockExamDomainBreakdown {
  domain: string;
  weightPct: number;
  total: number;
  correct: number;
  accuracyPct: number;
}

export interface MockExamAttempt {
  id: string;
  examCode: string;
  subjectId: string;
  subjectName: string;
  startedAt: string;
  completedAt: string;
  durationLimitSeconds: number;
  elapsedSeconds: number;
  totalQuestions: number;
  correctCount: number;
  scorePct: number;
  avgSecondsPerQuestion: number;
  groundingStatus?: GroundingStatus;
  unverifiedWarning?: string;
  officialSources?: GroundSourceLink[];
  usedFallback?: boolean;
  questions: MockExamQuestion[];
  answers: MockExamAnswerRecord[];
  domainBreakdown: MockExamDomainBreakdown[];
  rootCauseCounts?: Partial<Record<ErrorRootCause, number>>;
  recommendedNextTopics: string[];
  updatedAt?: string;
}

export interface StudyState {
  schemaVersion?: number;
  subjects: Subject[];
  decks: Deck[];
  cards: Flashcard[];
  notes: StudyNote[];
  tasks: StudyTask[];
  sessions: FocusSession[];
  weakPoints?: WeakPointRecord[];
  topicMastery?: TopicMasteryRecord[];
  tutorMessages?: TutorMessage[];
  chalkboardEntries?: ChalkboardEntry[];
  mockExamAttempts?: MockExamAttempt[];
  researchCache?: ResearchResult | null;
  customOfficialDocs?: CustomOfficialDocEntry[];
  inactivityConfig?: InactivityAlertConfig;
  settings: StudySettings;
  settingsUpdatedAt?: string;
  deletedRecords?: Record<string, string>;
}
