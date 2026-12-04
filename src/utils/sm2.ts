import { Flashcard, ReviewRating } from '../types/study';

export function isCardDue(card: Flashcard, now: Date = new Date()): boolean {
  return new Date(card.nextReviewAt).getTime() <= now.getTime();
}

export function calculateNextReview(card: Flashcard, rating: ReviewRating, now: Date = new Date()): Flashcard {
  let { intervalDays, easeFactor, repetitions } = card;

  if (rating === 'hard') {
    repetitions = 0;
    intervalDays = 0; // Review again soon (next session / 10 min)
    easeFactor = Math.max(1.3, easeFactor - 0.2);
  } else if (rating === 'good') {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.round(intervalDays * easeFactor);
    }
    repetitions += 1;
  } else if (rating === 'easy') {
    if (repetitions === 0) {
      intervalDays = 3;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(intervalDays * easeFactor * 1.3);
    }
    repetitions += 1;
    easeFactor = Math.min(2.8, easeFactor + 0.15);
  }

  const nextDate = new Date(now);
  if (intervalDays === 0) {
    nextDate.setMinutes(nextDate.getMinutes() + 10);
  } else {
    nextDate.setDate(nextDate.getDate() + intervalDays);
    nextDate.setHours(6, 0, 0, 0);
  }

  return {
    ...card,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    repetitions,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: nextDate.toISOString(),
  };
}

export function previewIntervalLabel(card: Flashcard, rating: ReviewRating): string {
  const simulated = calculateNextReview(card, rating);
  if (simulated.intervalDays === 0) return '10 min';
  if (simulated.intervalDays === 1) return '1 dia';
  return `${simulated.intervalDays} dias`;
}
