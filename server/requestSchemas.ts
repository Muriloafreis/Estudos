import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

const TutorTargetSchema = z
  .object({
    mode: z.enum(['geral', 'concurso', 'certificacao']).optional(),
    concursoPreset: z.enum(['trf3_admin', 'trf3_ti', 'custom']).optional(),
    customConcursoName: z.string().max(160).optional(),
    certificationName: z.string().max(160).optional(),
  })
  .optional();

const CustomOfficialDocSchema = z.object({
  id: z.string().max(120),
  subjectId: z.string().max(120),
  title: z.string().max(200),
  url: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
  addedAt: z.string().max(80).optional().default(''),
});

const NoteContextSchema = z.object({
  title: z.string().max(240).optional().default(''),
  cues: z.string().max(1500).optional().default(''),
  content: z.string().max(4000).optional().default(''),
  summary: z.string().max(1500).optional().default(''),
});

const CardContextSchema = z.object({
  front: z.string().max(1000).optional().default(''),
  back: z.string().max(2000).optional().default(''),
  hardCount: z.number().int().min(0).max(10000).optional(),
});

const WeakPointContextSchema = z.object({
  topic: z.string().max(240).optional().default(''),
  evidence: z.string().max(600).optional().default(''),
  severity: z.string().max(30).optional(),
});

const WeakPointFullSchema = z.object({
  id: z.string().max(120),
  subjectId: z.string().max(120),
  topic: z.string().max(240),
  evidence: z.string().max(800),
  actionPlan: z.string().max(800),
  severity: z.enum(['high', 'medium', 'resolved']),
  rootCause: z.enum(['conceito', 'pegadinha', 'confusao_servicos', 'atencao']).optional(),
  updatedAt: z.string().max(80),
});

const TopicMasterySchema = z.object({
  id: z.string().max(160),
  subjectId: z.string().max(120),
  certCode: z.string().max(80),
  domain: z.string().max(240),
  subtopic: z.string().max(240),
  attempts: z.number().int().min(0).max(100000),
  correctCount: z.number().int().min(0).max(100000),
  wrongCount: z.number().int().min(0).max(100000),
  doubtCount: z.number().int().min(0).max(100000),
  consecutiveCorrect: z.number().int().min(0).max(100000),
  mastered: z.boolean(),
  gapWeight: z.number().min(0).max(1000),
  rootCauseCounts: z.record(z.string(), z.number().min(0).max(100000)).optional(),
  lastQuestionSummary: z.string().max(300).optional(),
  lastCompany: z.string().max(140).optional(),
  lastCompanyUsed: z.string().max(140).optional(),
  lastSeenAt: z.string().max(80).optional(),
  lastAttemptAt: z.string().max(80).optional(),
  updatedAt: z.string().max(80).optional(),
});

export const JobIdParamSchema = z.object({
  jobId: z.string().uuid(),
});

export const AnalyzeDriveMaterialsBodySchema = z
  .object({
    folderName: z.string().trim().min(1).max(200).optional().default('estudos'),
    folders: z
      .array(
        z.object({
          name: z.string().max(240),
          folderPath: z.string().max(600),
          depth: z.number().int().min(0).max(20),
        })
      )
      .max(600)
      .optional()
      .default([]),
    files: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          name: z.string().max(300),
          mimeType: z.string().max(200),
          folderPath: z.string().max(600),
          size: z.string().max(40).optional(),
        })
      )
      .max(1500)
      .optional()
      .default([]),
  })
  .refine((b) => b.files.length > 0 || b.folders.length > 0, {
    message: 'Informe ao menos uma pasta ou arquivo do Google Drive para análise.',
  });

export const TutorOfficialDocsBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectName: z.string().max(200).optional().default(''),
  topic: z.string().max(300).optional().default(''),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  liveSearch: z.boolean().optional(),
  forceRefresh: z.boolean().optional(),
});

export const TutorDiagnoseBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjects: z
    .array(z.object({ id: z.string().max(120), name: z.string().max(200) }))
    .max(80)
    .optional()
    .default([]),
  cards: z
    .array(
      z.object({
        subjectId: z.string().max(120),
        front: z.string().max(600),
        back: z.string().max(1000),
        intervalDays: z.number().min(0).max(36500),
        easeFactor: z.number().min(1).max(5),
        hardCount: z.number().int().min(0).max(10000).optional(),
        reviewCount: z.number().int().min(0).max(10000).optional(),
        isDue: z.boolean(),
      })
    )
    .max(120)
    .optional()
    .default([]),
  notes: z
    .array(
      z.object({
        subjectId: z.string().max(120),
        title: z.string().max(240),
        cues: z.string().max(1000),
        summary: z.string().max(1000),
      })
    )
    .max(60)
    .optional()
    .default([]),
  tasks: z
    .array(
      z.object({
        subjectId: z.string().max(120),
        title: z.string().max(300),
        completed: z.boolean(),
        dueDate: z.string().max(80),
      })
    )
    .max(120)
    .optional()
    .default([]),
  sessions: z
    .array(
      z.object({
        subjectId: z.string().max(120),
        minutes: z.number().min(0).max(1440),
      })
    )
    .max(500)
    .optional()
    .default([]),
  topicMastery: z.array(TopicMasterySchema).max(200).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const TutorChatBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  mode: z.enum(['socratic', 'quiz', 'explain']).optional().default('socratic'),
  subjectId: z.string().max(120).optional().default(''),
  subjectName: z.string().max(200).optional().default('Estudos Gerais'),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  weakCardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  weakPointsFull: z.array(WeakPointFullSchema).max(100).optional(),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(z.string().max(120)).max(20).optional().default([]),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'tutor']),
        text: z.string().max(8000),
      })
    )
    .max(24)
    .optional()
    .default([]),
  userMessage: z.string().trim().min(1, 'Digite uma mensagem ou resposta para o professor.').max(4000),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const TutorExplainBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectId: z.string().max(120).optional().default(''),
  subjectName: z.string().max(200).optional().default('Estudos Gerais'),
  topic: z.string().max(300).optional().default(''),
  depth: z.enum(['complete', 'exam_review', 'practical']).optional().default('complete'),
  lessonNumber: z.number().int().min(1).max(500).optional(),
  forceRefresh: z.boolean().optional(),
  previousLessons: z
    .array(
      z.object({
        lessonNumber: z.number().int().min(1).max(500),
        title: z.string().max(240),
        topic: z.string().max(240),
      })
    )
    .max(30)
    .optional()
    .default([]),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  cardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const TutorReviewSessionBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectId: z.string().max(120).optional().default(''),
  subjectName: z.string().max(200).optional().default('Estudos Gerais'),
  topic: z.string().max(300).optional().default(''),
  focusMode: z.enum(['recall', 'sprint', 'quiz']).optional().default('recall'),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  cardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(z.string().max(120)).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const TutorMockExamBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  examCode: z.string().max(60).optional().default(''),
  subjectId: z.string().max(120).optional().default(''),
  subjectName: z.string().max(200).optional().default('Simulado de Certificação'),
  questionCount: z.number().int().min(4).max(20).optional().default(8),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(z.string().max(120)).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const CadernoGenerateBoardBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectId: z.string().max(120).optional().default(''),
  subjectName: z.string().max(200).optional().default('Estudos Gerais'),
  origin: z.enum(['estudo', 'revisao']).optional().default('estudo'),
  topic: z.string().max(300).optional().default(''),
  previousTitles: z.array(z.string().max(240)).max(30).optional().default([]),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  cardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const ResearchMaterialsBodySchema = z.object({
  subjects: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        name: z.string().min(1).max(200),
        color: z.string().max(40).optional().default('#1D4ED8'),
        sourceFiles: z.array(z.string().max(240)).max(20).optional().default([]),
        noteSummaries: z.array(z.string().max(1000)).max(10).optional().default([]),
        cardTopics: z.array(z.string().max(300)).max(20).optional().default([]),
      })
    )
    .min(1, 'Nenhuma matéria carregada para pesquisar atualizações e referências.')
    .max(40),
  customFocus: z.string().max(300).optional(),
});

export function validateRequestBody<T>(schema: z.ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        error: firstIssue?.message || 'Dados da requisição inválidos.',
        issues: parsed.error.issues.slice(0, 5).map((issue) => ({
          path: issue.path.join('.') || 'body',
          message: issue.message,
        })),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}
