import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

/**
 * Accepts strings up to a generous security ceiling (preventing oversized DoS payloads)
 * and clamps them to `maxChars` so legitimate Drive paths, flashcards, notes, and
 * weak-point descriptions never fail with 400 "Too big: expected string to have <=240/600 characters".
 */
function clampedString(maxChars: number, hardCeiling = Math.max(maxChars * 8, 8000)) {
  return z
    .string()
    .max(hardCeiling)
    .transform((value) => (value.length > maxChars ? value.slice(0, maxChars) : value));
}

function clampedNonEmptyString(maxChars: number, hardCeiling = Math.max(maxChars * 8, 8000)) {
  return z
    .string()
    .trim()
    .min(1)
    .max(hardCeiling)
    .transform((value) => (value.length > maxChars ? value.slice(0, maxChars) : value));
}

const TutorTargetSchema = z
  .object({
    mode: z.enum(['geral', 'concurso', 'certificacao']).optional(),
    concursoPreset: z.enum(['trf3_admin', 'trf3_ti', 'custom']).optional(),
    customConcursoName: clampedString(300, 4000).optional(),
    certificationName: clampedString(300, 4000).optional(),
  })
  .optional();

const CustomOfficialDocSchema = z.object({
  id: clampedString(160, 1000),
  subjectId: clampedString(160, 1000),
  title: clampedString(400, 4000),
  url: clampedString(1000, 4000).optional(),
  notes: clampedString(4000, 16000).optional(),
  addedAt: clampedString(120, 1000).optional().default(''),
});

export const DriveQuestionRefItemSchema = z.object({
  id: clampedString(160, 1000),
  domain: clampedString(600, 8000).optional().default(''),
  subtopic: clampedString(600, 8000).optional().default(''),
  stem: clampedNonEmptyString(3000, 16000),
  correctConcept: clampedString(1600, 12000).optional().default(''),
  distractors: z.array(clampedString(800, 8000)).max(8).optional().default([]),
  explanationHint: clampedString(1600, 12000).optional(),
});

export const DriveQuestionRefContextSchema = z
  .object({
    examCode: clampedNonEmptyString(80, 500),
    fileName: clampedNonEmptyString(500, 4000),
    folderPath: clampedString(1600, 8000).optional().default('Security Brain'),
    webViewLink: clampedString(1200, 4000).optional(),
    styleNotes: clampedString(2400, 12000).optional().default(''),
    totalExtracted: z.number().int().min(0).max(500).optional().default(0),
    items: z.array(DriveQuestionRefItemSchema).max(15).optional().default([]),
  })
  .optional();

export const ExtractDriveQuestionRefBodySchema = z.object({
  examCode: clampedNonEmptyString(80, 500).optional().default('SC-200'),
  file: z.object({
    id: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{8,160}$/, 'ID de arquivo do Google Drive inválido.'),
    name: clampedNonEmptyString(500, 4000),
    mimeType: clampedNonEmptyString(300, 1000),
    folderPath: clampedString(1600, 8000).optional().default('Security Brain'),
    size: clampedString(80, 500).optional(),
    webViewLink: clampedString(1200, 4000).optional(),
    modifiedTime: clampedString(120, 500).optional(),
  }),
});

const NoteContextSchema = z.object({
  title: clampedString(600, 8000).optional().default(''),
  cues: clampedString(3000, 16000).optional().default(''),
  content: clampedString(8000, 32000).optional().default(''),
  summary: clampedString(3000, 16000).optional().default(''),
});

const CardContextSchema = z.object({
  front: clampedString(2000, 16000).optional().default(''),
  back: clampedString(4000, 24000).optional().default(''),
  hardCount: z.number().int().min(0).max(10000).optional(),
});

const WeakPointContextSchema = z.object({
  topic: clampedString(600, 8000).optional().default(''),
  evidence: clampedString(1600, 16000).optional().default(''),
  severity: clampedString(40, 200).optional(),
});

const WeakPointFullSchema = z.object({
  id: clampedString(160, 1000),
  subjectId: clampedString(160, 1000),
  topic: clampedString(600, 8000),
  evidence: clampedString(1600, 16000),
  actionPlan: clampedString(1600, 16000),
  severity: z.enum(['high', 'medium', 'resolved']),
  rootCause: z.enum(['conceito', 'pegadinha', 'confusao_servicos', 'atencao']).optional(),
  updatedAt: clampedString(120, 500),
});

const TopicMasterySchema = z.object({
  id: clampedString(200, 1000),
  subjectId: clampedString(160, 1000),
  certCode: clampedString(120, 500),
  domain: clampedString(600, 8000),
  subtopic: clampedString(600, 8000),
  attempts: z.number().int().min(0).max(100000),
  correctCount: z.number().int().min(0).max(100000),
  wrongCount: z.number().int().min(0).max(100000),
  doubtCount: z.number().int().min(0).max(100000),
  consecutiveCorrect: z.number().int().min(0).max(100000),
  mastered: z.boolean(),
  gapWeight: z.number().min(0).max(1000),
  rootCauseCounts: z.record(z.string(), z.number().min(0).max(100000)).optional(),
  lastQuestionSummary: clampedString(800, 8000).optional(),
  lastCompany: clampedString(240, 2000).optional(),
  lastCompanyUsed: clampedString(240, 2000).optional(),
  lastSeenAt: clampedString(120, 500).optional(),
  lastAttemptAt: clampedString(120, 500).optional(),
  updatedAt: clampedString(120, 500).optional(),
});

export const JobIdParamSchema = z.object({
  jobId: z.string().uuid(),
});

export const AnalyzeDriveMaterialsBodySchema = z
  .object({
    folderName: clampedNonEmptyString(400, 4000).optional().default('estudos'),
    folders: z
      .array(
        z.object({
          name: clampedString(600, 4000),
          folderPath: clampedString(1600, 8000),
          depth: z.number().int().min(0).max(20),
        })
      )
      .max(600)
      .optional()
      .default([]),
    files: z
      .array(
        z.object({
          id: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9_-]{8,160}$/, 'ID de arquivo do Google Drive inválido.'),
          name: clampedString(600, 4000),
          mimeType: clampedString(300, 1000),
          folderPath: clampedString(1600, 8000),
          size: clampedString(80, 500).optional(),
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
  subjectName: clampedString(400, 4000).optional().default(''),
  topic: clampedString(600, 8000).optional().default(''),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  liveSearch: z.boolean().optional(),
  forceRefresh: z.boolean().optional(),
});

export const TutorDiagnoseBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjects: z
    .array(z.object({ id: clampedString(160, 1000), name: clampedString(400, 4000) }))
    .max(80)
    .optional()
    .default([]),
  cards: z
    .array(
      z.object({
        subjectId: clampedString(160, 1000),
        front: clampedString(2000, 16000),
        back: clampedString(3000, 24000),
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
        subjectId: clampedString(160, 1000),
        title: clampedString(600, 8000),
        cues: clampedString(2000, 16000),
        summary: clampedString(2000, 16000),
      })
    )
    .max(60)
    .optional()
    .default([]),
  tasks: z
    .array(
      z.object({
        subjectId: clampedString(160, 1000),
        title: clampedString(600, 8000),
        completed: z.boolean(),
        dueDate: clampedString(120, 500),
      })
    )
    .max(120)
    .optional()
    .default([]),
  sessions: z
    .array(
      z.object({
        subjectId: clampedString(160, 1000),
        minutes: z.number().min(0).max(1440),
      })
    )
    .max(500)
    .optional()
    .default([]),
  topicMastery: z.array(TopicMasterySchema).max(200).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  driveQuestionReference: DriveQuestionRefContextSchema,
});

export const TutorChatBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  mode: z.enum(['socratic', 'quiz', 'explain']).optional().default('socratic'),
  subjectId: clampedString(160, 1000).optional().default(''),
  subjectName: clampedString(400, 4000).optional().default('Estudos Gerais'),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  weakCardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  weakPointsFull: z.array(WeakPointFullSchema).max(100).optional(),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(clampedString(240, 2000)).max(20).optional().default([]),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'tutor']),
        text: clampedString(12000, 32000),
      })
    )
    .max(24)
    .optional()
    .default([]),
  userMessage: z.string().trim().min(1, 'Digite uma mensagem ou resposta para o professor.').max(8000),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  driveQuestionReference: DriveQuestionRefContextSchema,
});

export const TutorExplainBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectId: clampedString(160, 1000).optional().default(''),
  subjectName: clampedString(400, 4000).optional().default('Estudos Gerais'),
  topic: clampedString(600, 8000).optional().default(''),
  depth: z.enum(['complete', 'exam_review', 'practical']).optional().default('complete'),
  lessonNumber: z.number().int().min(1).max(500).optional(),
  forceRefresh: z.boolean().optional(),
  previousLessons: z
    .array(
      z.object({
        lessonNumber: z.number().int().min(1).max(500),
        title: clampedString(600, 8000),
        topic: clampedString(600, 8000),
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
  subjectId: clampedString(160, 1000).optional().default(''),
  subjectName: clampedString(400, 4000).optional().default('Estudos Gerais'),
  topic: clampedString(600, 8000).optional().default(''),
  focusMode: z.enum(['recall', 'sprint', 'quiz']).optional().default('recall'),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  cardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(clampedString(240, 2000)).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  driveQuestionReference: DriveQuestionRefContextSchema,
});

export const TutorMockExamBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  examCode: clampedString(80, 500).optional().default(''),
  subjectId: clampedString(160, 1000).optional().default(''),
  subjectName: clampedString(400, 4000).optional().default('Simulado de Certificação'),
  questionCount: z.number().int().min(4).max(20).optional().default(8),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  topicMasteryContext: z.array(TopicMasterySchema).max(200).optional().default([]),
  recentCompanies: z.array(clampedString(240, 2000)).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
  driveQuestionReference: DriveQuestionRefContextSchema,
});

export const CadernoGenerateBoardBodySchema = z.object({
  trf3Area: z.enum(['admin', 'ti']).optional(),
  tutorTarget: TutorTargetSchema,
  subjectId: clampedString(160, 1000).optional().default(''),
  subjectName: clampedString(400, 4000).optional().default('Estudos Gerais'),
  origin: z.enum(['estudo', 'revisao']).optional().default('estudo'),
  topic: clampedString(600, 8000).optional().default(''),
  previousTitles: z.array(clampedString(600, 8000)).max(30).optional().default([]),
  notesContext: z.array(NoteContextSchema).max(10).optional().default([]),
  cardsContext: z.array(CardContextSchema).max(20).optional().default([]),
  weakPointsContext: z.array(WeakPointContextSchema).max(20).optional().default([]),
  customOfficialDocs: z.array(CustomOfficialDocSchema).max(10).optional(),
});

export const ResearchMaterialsBodySchema = z.object({
  subjects: z
    .array(
      z.object({
        id: clampedNonEmptyString(160, 1000),
        name: clampedNonEmptyString(400, 4000),
        color: clampedString(40, 200).optional().default('#1D4ED8'),
        sourceFiles: z.array(clampedString(600, 4000)).max(20).optional().default([]),
        noteSummaries: z.array(clampedString(2000, 16000)).max(10).optional().default([]),
        cardTopics: z.array(clampedString(600, 4000)).max(20).optional().default([]),
      })
    )
    .min(1, 'Nenhuma matéria carregada para pesquisar atualizações e referências.')
    .max(40),
  customFocus: clampedString(600, 4000).optional(),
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
