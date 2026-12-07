import type { StudyState, WeakPointRecord } from '../types/study';
import { isCardDue } from './sm2';

export type TodayActionKind =
  | 'onboarding_drive'
  | 'due_reviews'
  | 'weak_point'
  | 'pending_task'
  | 'daily_goal'
  | 'mock_exam';

export interface TodayPrimaryAction {
  kind: TodayActionKind;
  kicker: string;
  headline: string;
  description: string;
  ctaLabel: string;
  subjectId?: string;
  taskId?: string;
  weakPointId?: string;
  weakPointTopic?: string;
  dueCount: number;
  todayMinutes: number;
  goalMinutes: number;
  remainingGoalMinutes: number;
  goalProgressPct: number;
}

export function getLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeTodayPrimaryAction(
  state: StudyState,
  now: Date = new Date()
): TodayPrimaryAction {
  const todayYmd = getLocalYmd(now);
  const dueCards = state.cards.filter((c) => isCardDue(c, now));
  const pendingTasks = state.tasks
    .filter((t) => !t.completed)
    .sort((a, b) => {
      const aOverdue = a.dueDate < todayYmd ? 0 : a.dueDate === todayYmd ? 1 : 2;
      const bOverdue = b.dueDate < todayYmd ? 0 : b.dueDate === todayYmd ? 1 : 2;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      const prioRank = { high: 0, medium: 1, low: 2 };
      if (prioRank[a.priority] !== prioRank[b.priority]) {
        return prioRank[a.priority] - prioRank[b.priority];
      }
      return a.dueDate.localeCompare(b.dueDate);
    });

  const activeWeakPoints: WeakPointRecord[] = (state.weakPoints ?? [])
    .filter((w) => w.severity !== 'resolved')
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const todayMinutes = state.sessions
    .filter((s) => getLocalYmd(new Date(s.completedAt)) === todayYmd)
    .reduce((acc, s) => acc + s.minutes, 0);

  const goalMinutes = Math.max(1, state.settings.dailyGoalMinutes || 90);
  const remainingGoalMinutes = Math.max(0, goalMinutes - todayMinutes);
  const goalProgressPct = Math.min(100, Math.round((todayMinutes / goalMinutes) * 100));

  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));

  if (state.subjects.length === 0) {
    return {
      kind: 'onboarding_drive',
      kicker: 'Primeiro passo recomendado',
      headline: 'Conecte sua pasta de estudos no Google Drive para montar suas matérias.',
      description:
        'Seus materiais alimentam automaticamente as matérias, anotações Cornell, cartões SM-2 e o Professor Particular.',
      ctaLabel: 'Conectar Google Drive',
      dueCount: 0,
      todayMinutes,
      goalMinutes,
      remainingGoalMinutes,
      goalProgressPct,
    };
  }

  if (dueCards.length > 0) {
    return {
      kind: 'due_reviews',
      kicker: 'Ação principal de hoje · Revisão espaçada',
      headline: `Revise ${dueCards.length} ${dueCards.length === 1 ? 'cartão vencido' : 'cartões vencidos'} antes de avançar.`,
      description:
        'Consolidar cartões vencidos mantém a curva de retenção alta antes de abrir novos conteúdos.',
      ctaLabel: `Revisar agora (${dueCards.length})`,
      dueCount: dueCards.length,
      todayMinutes,
      goalMinutes,
      remainingGoalMinutes,
      goalProgressPct,
    };
  }

  if (activeWeakPoints.length > 0) {
    const topWeak = activeWeakPoints[0];
    const subjName = subjectMap.get(topWeak.subjectId)?.name ?? 'sua matéria';
    return {
      kind: 'weak_point',
      kicker: `Ação principal de hoje · Ponto fraco (${topWeak.severity === 'high' ? 'alta prioridade' : 'em reforço'})`,
      headline: `Pratique "${topWeak.topic}" em ${subjName}.`,
      description:
        topWeak.actionPlan || topWeak.evidence || 'Reforce este ponto com questões guiadas no Professor Particular.',
      ctaLabel: 'Praticar com Professor',
      subjectId: topWeak.subjectId,
      weakPointId: topWeak.id,
      weakPointTopic: topWeak.topic,
      dueCount: 0,
      todayMinutes,
      goalMinutes,
      remainingGoalMinutes,
      goalProgressPct,
    };
  }

  if (pendingTasks.length > 0) {
    const topTask = pendingTasks[0];
    const subjName = subjectMap.get(topTask.subjectId)?.name ?? 'Estudos';
    const isOverdue = topTask.dueDate < todayYmd;
    return {
      kind: 'pending_task',
      kicker: isOverdue ? 'Ação principal de hoje · Tarefa atrasada' : 'Ação principal de hoje · Planejamento',
      headline: `Foque em "${topTask.title}" (${subjName}).`,
      description: `Bloco estimado de ${topTask.estimatedMinutes} min · faltam ${remainingGoalMinutes} min para sua meta diária de ${goalMinutes} min.`,
      ctaLabel: `Iniciar foco (${topTask.estimatedMinutes}m)`,
      subjectId: topTask.subjectId,
      taskId: topTask.id,
      dueCount: 0,
      todayMinutes,
      goalMinutes,
      remainingGoalMinutes,
      goalProgressPct,
    };
  }

  if (remainingGoalMinutes > 0) {
    return {
      kind: 'daily_goal',
      kicker: 'Ação principal de hoje · Meta diária',
      headline: `Complete os ${remainingGoalMinutes} min restantes da meta de ${goalMinutes} min.`,
      description:
        'Você já fechou suas revisões vencidas e tarefas pendentes. Um bloco de foco consolida o dia.',
      ctaLabel: 'Iniciar bloco de foco',
      subjectId: state.subjects[0]?.id,
      dueCount: 0,
      todayMinutes,
      goalMinutes,
      remainingGoalMinutes,
      goalProgressPct,
    };
  }

  return {
    kind: 'mock_exam',
    kicker: 'Meta diária batida · Próximo desafio',
    headline: 'Revisões em dia e meta concluída: teste-se em um simulado cronometrado.',
    description:
      'Pratique questões situacionais cronometradas para medir tempo por questão e domínio por tópico.',
    ctaLabel: 'Abrir Simulados',
    dueCount: 0,
    todayMinutes,
    goalMinutes,
    remainingGoalMinutes: 0,
    goalProgressPct: 100,
  };
}
