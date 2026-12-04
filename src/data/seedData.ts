import { StudyState } from '../types/study';

export function createSeedState(): StudyState {
  return {
    schemaVersion: 1,
    subjects: [],
    decks: [],
    cards: [],
    notes: [],
    tasks: [],
    sessions: [],
    weakPoints: [],
    topicMastery: [],
    tutorMessages: [],
    customOfficialDocs: [],
    settings: {
      dailyGoalMinutes: 90,
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      soundEnabled: true,
      theme: 'light',
    },
  };
}
