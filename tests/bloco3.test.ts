import test from 'node:test';
import assert from 'node:assert/strict';

import { safeReadJsonResponse } from '../src/utils/safeJsonFetch.ts';
import {
  buildPreventiveCalendarReminderInput,
  computeGamification,
  computeInactivityStatus,
  getDefaultInactivityConfig,
  getShiftStateAt,
} from '../src/utils/gamification.ts';
import { StudyState } from '../src/types/study.ts';

function createBaseState(sessionTimestamps: string[]): StudyState {
  return {
    schemaVersion: 1,
    subjects: [
      {
        id: 'subj-sc200',
        name: 'Microsoft SC-200',
        color: '#1D4ED8',
      },
    ],
    decks: [],
    cards: [],
    notes: [],
    tasks: [],
    sessions: sessionTimestamps.map((ts, idx) => ({
      id: `sess-${idx}`,
      subjectId: 'subj-sc200',
      minutes: 25,
      completedAt: ts,
    })),
    weakPoints: [],
    topicMastery: [],
    tutorMessages: [],
    chalkboardEntries: [],
    settings: {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      dailyGoalMinutes: 60,
      soundEnabled: false,
      theme: 'dark',
    },
  };
}

test('safeReadJsonResponse: trata HTML <!doctype> e 502/504 sem erro Unexpected token <', async () => {
  const htmlRes = new Response('<!doctype html><html><body>502 Bad Gateway</body></html>', {
    status: 502,
    headers: { 'content-type': 'text/html' },
  });

  await assert.rejects(
    () => safeReadJsonResponse(htmlRes, 'Erro fallback'),
    (err: Error) =>
      !err.message.includes("Unexpected token '<'") &&
      err.message.includes('HTTP 502')
  );

  const spaFallbackRes = new Response('<!DOCTYPE html><html><head></head><body></body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });

  await assert.rejects(
    () => safeReadJsonResponse(spaFallbackRes, 'Erro fallback'),
    (err: Error) => err.message.includes('página HTML inesperada')
  );

  const okJson = new Response(JSON.stringify({ ok: true, count: 3 }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsed = await safeReadJsonResponse<{ ok: boolean; count: number }>(okJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.count, 3);
});

test('gamification 12x36: preserva sequência através de 1 dia único de plantão e marca shiftProtected', () => {
  const now = new Date(2026, 10, 29, 15, 0, 0); // 2026-11-29 15:00 local
  const config = {
    ...getDefaultInactivityConfig(),
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-11-28',
  };

  // Estudou em 27/11 e 29/11 (pulou 28/11 por plantão 12x36)
  const state = createBaseState([
    new Date(2026, 10, 27, 16, 0, 0).toISOString(),
    new Date(2026, 10, 29, 14, 30, 0).toISOString(),
  ]);

  const summary = computeGamification(state, now, config);
  assert.equal(summary.currentStreak, 2);
  assert.equal(summary.bestStreak, 2);
  assert.equal(summary.shiftStreakPreserved, true);

  const nov28 = summary.last14Days.find((d) => d.ymd === '2026-11-28');
  assert.equal(nov28?.active, false);
  assert.equal(nov28?.shiftProtected, true);
});

test('gamification 12x36: mantém sequência viva quando anteontem foi ativo e ontem foi plantão, mas quebra após 2 dias seguidos sem estudo', () => {
  const now = new Date(2026, 10, 29, 15, 0, 0); // 2026-11-29
  const config = {
    ...getDefaultInactivityConfig(),
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-11-28',
  };

  // Caso 1: estudou anteontem (27/11), ontem (28/11) foi plantão, hoje (29/11) ainda em aberto
  const openDayState = createBaseState([
    new Date(2026, 10, 26, 16, 0, 0).toISOString(),
    new Date(2026, 10, 27, 16, 0, 0).toISOString(),
  ]);
  const openSummary = computeGamification(openDayState, now, config);
  assert.equal(openSummary.currentStreak, 2);
  assert.equal(openSummary.shiftStreakPreserved, true);

  // Caso 2: 2 dias consecutivos sem estudo entre 25/11 e 28/11 (pulou 26/11 e 27/11) -> quebra!
  const brokenState = createBaseState([
    new Date(2026, 10, 24, 16, 0, 0).toISOString(),
    new Date(2026, 10, 25, 16, 0, 0).toISOString(),
    new Date(2026, 10, 28, 16, 0, 0).toISOString(),
  ]);
  const brokenSummary = computeGamification(brokenState, now, config);
  assert.equal(brokenSummary.currentStreak, 1);
  assert.equal(brokenSummary.bestStreak, 2);

  // Caso 3: com 12x36 desativado, 1 dia sem estudo já quebra a sequência
  const disabledSummary = computeGamification(openDayState, now, {
    ...config,
    nightShift12x36Enabled: false,
  });
  assert.equal(disabledSummary.currentStreak, 0);
});

test('calendar preventive reminder: respeita plantão/descanso e só envia e-mail com opt-in explícito', () => {
  const duringShiftNow = new Date(2026, 10, 29, 21, 0, 0); // 2026-11-29 21:00 (durante plantão)
  const offShiftNow = new Date(2026, 10, 30, 16, 0, 0); // 2026-11-30 16:00 (janela real de energia)
  const config = {
    ...getDefaultInactivityConfig(),
    enabled: true,
    inactivityAlertsEnabled: true,
    nightShift12x36Enabled: true,
    shiftAnchorDate: '2026-11-29',
    thresholdHours: 24,
  };

  // Última atividade há > 24h -> em risco, mas suprimido durante o plantão
  const state = createBaseState([new Date(2026, 10, 28, 15, 0, 0).toISOString()]);
  const shiftStatus = computeInactivityStatus(state, config, duringShiftNow);

  assert.equal(shiftStatus.isAtRisk, true);
  assert.equal(shiftStatus.onNightShiftNow, true);
  assert.equal(shiftStatus.suppressionReason, 'on_shift');
  assert.equal(shiftStatus.shouldTriggerAutoAlert, false);

  // Fora do plantão e descanso -> pode alertar, mas SEM e-mail quando emailOptIn é false (padrão)
  const offShiftStatus = computeInactivityStatus(state, config, offShiftNow);
  assert.equal(offShiftStatus.isAtRisk, true);
  assert.equal(offShiftStatus.shouldTriggerAutoAlert, true);

  const popupOnlyEvent = buildPreventiveCalendarReminderInput(offShiftStatus, config);
  const slotStart = new Date(popupOnlyEvent.startDateTime!);
  const slotShift = getShiftStateAt(slotStart, config);

  assert.equal(slotShift.onShift, false);
  assert.equal(slotShift.justEndedShiftRecently, false);
  assert.ok(Array.isArray(popupOnlyEvent.reminderOverrides));
  assert.equal(popupOnlyEvent.reminderOverrides?.length, 1);
  assert.equal(popupOnlyEvent.reminderOverrides?.[0].method, 'popup');

  // Com opt-in explícito -> inclui lembrete por e-mail
  const optInEvent = buildPreventiveCalendarReminderInput(offShiftStatus, {
    ...config,
    emailOptIn: true,
  });
  assert.equal(optInEvent.reminderOverrides?.length, 2);
  assert.equal(optInEvent.reminderOverrides?.[0].method, 'popup');
  assert.equal(optInEvent.reminderOverrides?.[1].method, 'email');
});
