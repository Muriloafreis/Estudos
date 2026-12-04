import { z } from 'zod';

export const DistractorExplanationSchema = z.object({
  optionIndex: z.number().int().min(0).max(3),
  reason: z.string().trim().min(1),
});

export const SituationalQuestionSchema = z
  .object({
    question: z.string().trim().min(12),
    options: z.array(z.string().trim().min(1)).length(4),
    correctIndex: z.number().int().min(0).max(3),
    explanation: z.string().trim().min(1).optional().default(''),
    domain: z.string().trim().optional(),
    subtopic: z.string().trim().optional(),
    focusType: z.enum(['gap', 'domain_review']).optional(),
    focusLabel: z.string().trim().optional(),
    scenarioCompany: z.string().trim().optional(),
    correctReason: z.string().trim().min(1).optional(),
    distractorAnalysis: z.array(DistractorExplanationSchema).optional(),
    goldenRule: z.string().trim().optional(),
  })
  .refine(
    (q) => Boolean((q.correctReason && q.correctReason.length > 0) || q.explanation.length > 0),
    { message: 'Questão deve conter justificativa (correctReason ou explanation).' }
  );

export const TutorSuggestedFlashcardSchema = z.object({
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
  hint: z.string().trim().optional(),
});

export const TutorChatResponseSchema = z.object({
  reply: z.string().trim().min(1),
  detectedWeakPoint: z
    .object({
      topic: z.string().trim().optional(),
      evidence: z.string().trim().optional(),
      actionPlan: z.string().trim().optional(),
      severity: z.string().trim().optional(),
    })
    .optional(),
  resolvedTopic: z.string().trim().optional(),
  suggestedFlashcard: TutorSuggestedFlashcardSchema.optional(),
  guidedQuestion: SituationalQuestionSchema.optional(),
  guidedQuestions: z.array(SituationalQuestionSchema).min(1).max(6).optional(),
});

export const DiagnoseResponseSchema = z.object({
  tutorOpeningMessage: z.string().trim().min(1),
  weakPoints: z
    .array(
      z.object({
        subjectId: z.string().trim().optional().default(''),
        topic: z.string().trim().min(1),
        evidence: z.string().trim().min(1),
        actionPlan: z.string().trim().min(1),
        severity: z.enum(['high', 'medium']).catch('medium'),
      })
    )
    .max(8)
    .default([]),
});

export const DetailedExplanationResponseSchema = z.object({
  title: z.string().trim().min(1),
  overview: z.string().trim().min(1),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1),
        explanation: z.string().trim().min(1),
        practicalExample: z.string().trim().optional().default(''),
        keyTakeaway: z.string().trim().optional().default(''),
      })
    )
    .min(1),
  commonMistakes: z.array(z.string().trim().min(1)).default([]),
  studyChecklist: z.array(z.string().trim().min(1)).default([]),
  suggestedFlashcards: z.array(TutorSuggestedFlashcardSchema).default([]),
});

export const DetailedRevisionResponseSchema = z.object({
  title: z.string().trim().min(1),
  overview: z.string().trim().min(1),
  keyPoints: z.array(z.string().trim().min(1)).min(1),
  confusionPairs: z
    .array(
      z.object({
        conceptA: z.string().trim().min(1),
        conceptB: z.string().trim().min(1),
        difference: z.string().trim().min(1),
      })
    )
    .default([]),
  recallQuestions: z
    .array(
      z.object({
        question: z.string().trim().min(1),
        expectedAnswer: z.string().trim().min(1),
        tip: z.string().trim().optional().default(''),
      })
    )
    .default([]),
  quizItems: z.array(SituationalQuestionSchema).default([]),
  suggestedFlashcards: z.array(TutorSuggestedFlashcardSchema).default([]),
});

export const ChalkboardBoardResponseSchema = z.object({
  title: z.string().trim().min(1),
  objective: z.string().trim().min(1),
  centralConcept: z.string().trim().min(1),
  schemeGroups: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        points: z.array(z.string().trim().min(1)).min(1),
      })
    )
    .min(1),
  comparisons: z
    .array(
      z.object({
        leftLabel: z.string().trim().min(1),
        rightLabel: z.string().trim().min(1),
        summary: z.string().trim().min(1),
      })
    )
    .default([]),
  workedExample: z.string().trim().optional().default(''),
  threeLineSummary: z.string().trim().min(1),
  memorizeItems: z.array(z.string().trim().min(1)).default([]),
});

export const MockExamResponseSchema = z.object({
  questions: z.array(SituationalQuestionSchema).min(1).max(20),
});

