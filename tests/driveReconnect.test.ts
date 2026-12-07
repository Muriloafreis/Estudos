import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDriveReconnectController,
  DRIVE_RECONNECT_DELAY_MS,
  isPopupBlockedOrCancelledError,
  shouldScheduleDriveReconnect,
} from '../src/utils/driveReconnect';
import {
  isDriveRateLimitResponse,
  isDriveScopeOrTokenAuthError,
} from '../src/utils/googleDrive';

interface FakeTimerTask {
  id: number;
  runAt: number;
  intervalMs?: number;
  cb: () => void;
}

function createFakeClock() {
  let nowMs = 1_000_000;
  let nextId = 1;
  const timers = new Map<number, FakeTimerTask>();

  const setTimeoutFn = (cb: () => void, ms: number) => {
    const id = nextId++;
    timers.set(id, { id, runAt: nowMs + ms, cb });
    return id as unknown as ReturnType<typeof setTimeout>;
  };

  const clearTimeoutFn = (id: ReturnType<typeof setTimeout>) => {
    timers.delete(id as unknown as number);
  };

  const setIntervalFn = (cb: () => void, ms: number) => {
    const id = nextId++;
    timers.set(id, { id, runAt: nowMs + ms, intervalMs: ms, cb });
    return id as unknown as ReturnType<typeof setInterval>;
  };

  const clearIntervalFn = (id: ReturnType<typeof setInterval>) => {
    timers.delete(id as unknown as number);
  };

  const advanceBy = async (ms: number) => {
    const target = nowMs + ms;
    while (true) {
      let nextTask: FakeTimerTask | null = null;
      for (const task of timers.values()) {
        if (task.runAt <= target && (!nextTask || task.runAt < nextTask.runAt)) {
          nextTask = task;
        }
      }
      if (!nextTask) break;
      nowMs = nextTask.runAt;
      if (nextTask.intervalMs !== undefined) {
        nextTask.runAt += nextTask.intervalMs;
      } else {
        timers.delete(nextTask.id);
      }
      nextTask.cb();
      await Promise.resolve();
      await Promise.resolve();
    }
    nowMs = target;
  };

  return {
    nowFn: () => nowMs,
    setTimeoutFn,
    clearTimeoutFn,
    setIntervalFn,
    clearIntervalFn,
    advanceBy,
  };
}

test('DRIVE_RECONNECT_DELAY_MS é exatamente 5000ms (5 segundos)', () => {
  assert.equal(DRIVE_RECONNECT_DELAY_MS, 5000);
});

test('shouldScheduleDriveReconnect agenda apenas quando desconecta inesperadamente com sessão conhecida', () => {
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'needs_auth',
      explicitLogout: false,
      hasKnownSession: true,
    }),
    true
  );
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'error',
      explicitLogout: false,
      hasKnownSession: true,
    }),
    true
  );
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'needs_auth',
      explicitLogout: true,
      hasKnownSession: true,
    }),
    false
  );
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'needs_auth',
      explicitLogout: false,
      hasKnownSession: true,
      blockedByBrowser: true,
    }),
    false
  );
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'needs_auth',
      explicitLogout: false,
      hasKnownSession: false,
    }),
    false
  );
  assert.equal(
    shouldScheduleDriveReconnect({
      nextStatus: 'synced',
      explicitLogout: false,
      hasKnownSession: true,
    }),
    false
  );
});

test('isPopupBlockedOrCancelledError identifica bloqueio/cancelamento de popup do Firebase Auth', () => {
  assert.equal(isPopupBlockedOrCancelledError({ code: 'auth/popup-blocked' }), true);
  assert.equal(isPopupBlockedOrCancelledError({ code: 'auth/popup-closed-by-user' }), true);
  assert.equal(isPopupBlockedOrCancelledError(new Error('Login cancelado.')), true);
  assert.equal(isPopupBlockedOrCancelledError(new Error('Network timeout')), false);
});

test('createDriveReconnectController tenta sincronizar exatamente após 5 segundos e coalesca desconexões', async () => {
  const clock = createFakeClock();
  const countdowns: Array<number | null> = [];
  let syncAttempts = 0;

  const controller = createDriveReconnectController({
    onAttemptSync: async () => {
      syncAttempts += 1;
      return 'synced';
    },
    onCountdownChange: (secs) => countdowns.push(secs),
    ...clock,
  });

  assert.equal(controller.notifyDisconnected(), true);
  // Chamadas repetidas durante a contagem não criam timers duplicados nem reiniciam os 5s
  assert.equal(controller.notifyDisconnected(), true);
  assert.equal(controller.getState().scheduled, true);

  await clock.advanceBy(4999);
  assert.equal(syncAttempts, 0);

  await clock.advanceBy(1);
  assert.equal(syncAttempts, 1);
  assert.equal(controller.getState().scheduled, false);
  assert.equal(countdowns[0], 5);
  assert.equal(countdowns[countdowns.length - 1], null);
  controller.cancel();
});

test('createDriveReconnectController cancela tentativa pendente se reconectar antes dos 5 segundos', async () => {
  const clock = createFakeClock();
  let syncAttempts = 0;

  const controller = createDriveReconnectController({
    onAttemptSync: async () => {
      syncAttempts += 1;
      return 'synced';
    },
    ...clock,
  });

  controller.notifyDisconnected();
  await clock.advanceBy(2500);
  controller.notifyConnected();
  assert.equal(controller.getState().scheduled, false);

  await clock.advanceBy(5000);
  assert.equal(syncAttempts, 0);
  controller.cancel();
});

test('createDriveReconnectController tenta novamente a cada 5s em falhas transitórias e para em bloqueio de popup', async () => {
  const clock = createFakeClock();
  let syncAttempts = 0;
  let blockedCalls = 0;

  const controller = createDriveReconnectController({
    maxConsecutiveFailures: 4,
    onAttemptSync: async () => {
      syncAttempts += 1;
      if (syncAttempts === 1) return 'retryable_error';
      return 'blocked_needs_user';
    },
    onBlockedNeedsUser: () => {
      blockedCalls += 1;
    },
    ...clock,
  });

  controller.notifyDisconnected();
  await clock.advanceBy(5000);
  assert.equal(syncAttempts, 1);
  assert.equal(controller.getState().consecutiveFailures, 1);
  assert.equal(controller.getState().scheduled, true);

  await clock.advanceBy(5000);
  assert.equal(syncAttempts, 2);
  assert.equal(blockedCalls, 1);
  assert.equal(controller.getState().blockedNeedsUser, true);
  assert.equal(controller.getState().scheduled, false);

  // Não reagenda automaticamente enquanto bloqueado, até resetar explicitamente
  assert.equal(controller.notifyDisconnected(), false);
  assert.equal(controller.notifyDisconnected({ resetFailureCounter: true }), true);
  controller.cancel();
});

test('isDriveScopeOrTokenAuthError não desconecta Drive em 403 de rate limit ou permissão de arquivo', () => {
  assert.equal(isDriveScopeOrTokenAuthError(401, '{"error":{"message":"Invalid Credentials"}}'), true);
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"status":"PERMISSION_DENIED","message":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}}'),
    true
  );
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"errors":[{"reason":"insufficientPermissions"}]}}'),
    true
  );

  // 403 por rate limit ou arquivo restrito NÃO deve invalidar o token da sessão do Drive
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}'),
    false
  );
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}'),
    false
  );
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"errors":[{"reason":"cannotDownloadFile"}]}}'),
    false
  );
  assert.equal(
    isDriveScopeOrTokenAuthError(403, '{"error":{"errors":[{"reason":"appNotAuthorizedToFile"}]}}'),
    false
  );
});

test('isDriveRateLimitResponse identifica 429 e 403 de cota/rate limit do Drive', () => {
  assert.equal(isDriveRateLimitResponse(429, ''), true);
  assert.equal(
    isDriveRateLimitResponse(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}'),
    true
  );
  assert.equal(
    isDriveRateLimitResponse(403, '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}'),
    true
  );
  assert.equal(isDriveRateLimitResponse(401, ''), false);
  assert.equal(
    isDriveRateLimitResponse(403, '{"error":{"errors":[{"reason":"cannotDownloadFile"}]}}'),
    false
  );
});
