export const DRIVE_RECONNECT_DELAY_MS = 5000;
export const DEFAULT_MAX_AUTO_RECONNECT_RETRIES = 6;

export type DriveReconnectAttemptOutcome =
  | 'synced'
  | 'retryable_error'
  | 'blocked_needs_user';

export interface DriveReconnectScheduleCheck {
  nextStatus: string;
  explicitLogout: boolean;
  hasKnownSession: boolean;
  blockedByBrowser?: boolean;
}

/**
 * Returns true whenever Drive entered a disconnected state unexpectedly
 * (expired token / 401 needs_auth / transient error) while a user session was active.
 */
export function shouldScheduleDriveReconnect(params: DriveReconnectScheduleCheck): boolean {
  if (params.explicitLogout || params.blockedByBrowser) return false;
  if (!params.hasKnownSession) return false;
  return params.nextStatus === 'needs_auth' || params.nextStatus === 'error';
}

export function isPopupBlockedOrCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase();
  const message = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code.includes('popup-blocked') ||
    code.includes('popup-closed-by-user') ||
    code.includes('cancelled-popup-request') ||
    message.includes('popup') ||
    message.includes('login cancelado')
  );
}

export interface DriveReconnectControllerOptions {
  delayMs?: number;
  maxConsecutiveFailures?: number;
  onAttemptSync: () => Promise<DriveReconnectAttemptOutcome>;
  onCountdownChange?: (secondsRemaining: number | null) => void;
  onBlockedNeedsUser?: () => void;
  setTimeoutFn?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  setIntervalFn?: (cb: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void;
  nowFn?: () => number;
}

export interface DriveReconnectController {
  notifyDisconnected: (options?: { resetFailureCounter?: boolean }) => boolean;
  notifyConnected: () => void;
  cancel: () => void;
  getState: () => {
    scheduled: boolean;
    attempting: boolean;
    consecutiveFailures: number;
    blockedNeedsUser: boolean;
  };
}

/**
 * Schedules a Drive reconnect + sync attempt `delayMs` (default 5000ms) after disconnection.
 * Coalesces rapid disconnect signals so the 5-second countdown isn't repeatedly pushed back,
 * stops background popup attempts if browser blocks popups, and resets immediately on reconnect.
 */
export function createDriveReconnectController(
  options: DriveReconnectControllerOptions
): DriveReconnectController {
  const delayMs = options.delayMs ?? DRIVE_RECONNECT_DELAY_MS;
  const maxConsecutiveFailures =
    options.maxConsecutiveFailures ?? DEFAULT_MAX_AUTO_RECONNECT_RETRIES;
  const setTimer = options.setTimeoutFn ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimeoutFn ?? ((id) => clearTimeout(id));
  const setTickInterval = options.setIntervalFn ?? ((cb, ms) => setInterval(cb, ms));
  const clearTickInterval = options.clearIntervalFn ?? ((id) => clearInterval(id));
  const nowFn = options.nowFn ?? (() => Date.now());

  let timerId: ReturnType<typeof setTimeout> | null = null;
  let countdownId: ReturnType<typeof setInterval> | null = null;
  let targetRunAtMs = 0;
  let attempting = false;
  let disposed = false;
  let consecutiveFailures = 0;
  let blockedNeedsUser = false;

  const stopTimers = () => {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
    if (countdownId !== null) {
      clearTickInterval(countdownId);
      countdownId = null;
    }
    targetRunAtMs = 0;
    options.onCountdownChange?.(null);
  };

  const runAttempt = async () => {
    stopTimers();
    if (disposed || attempting || blockedNeedsUser) return;
    attempting = true;

    let outcome: DriveReconnectAttemptOutcome = 'retryable_error';
    try {
      outcome = await options.onAttemptSync();
    } catch (err) {
      outcome = isPopupBlockedOrCancelledError(err) ? 'blocked_needs_user' : 'retryable_error';
    } finally {
      attempting = false;
    }

    if (disposed) return;

    if (outcome === 'synced') {
      consecutiveFailures = 0;
      blockedNeedsUser = false;
      options.onCountdownChange?.(null);
      return;
    }

    if (outcome === 'blocked_needs_user') {
      blockedNeedsUser = true;
      options.onCountdownChange?.(null);
      options.onBlockedNeedsUser?.();
      return;
    }

    consecutiveFailures += 1;
    if (consecutiveFailures < maxConsecutiveFailures) {
      schedule();
    } else {
      options.onCountdownChange?.(null);
    }
  };

  const schedule = () => {
    if (disposed || attempting || blockedNeedsUser) return;
    if (timerId !== null) {
      // Keep the active 5-second countdown instead of pushing it back
      return;
    }
    if (consecutiveFailures >= maxConsecutiveFailures) {
      return;
    }

    targetRunAtMs = nowFn() + delayMs;
    options.onCountdownChange?.(Math.max(1, Math.ceil(delayMs / 1000)));

    countdownId = setTickInterval(() => {
      if (disposed || targetRunAtMs <= 0) return;
      const remaining = Math.max(0, Math.ceil((targetRunAtMs - nowFn()) / 1000));
      options.onCountdownChange?.(remaining > 0 ? remaining : null);
    }, 1000);

    timerId = setTimer(() => {
      void runAttempt();
    }, delayMs);
  };

  return {
    notifyDisconnected(disconnectOpts) {
      if (disposed) return false;
      if (disconnectOpts?.resetFailureCounter) {
        consecutiveFailures = 0;
        blockedNeedsUser = false;
      }
      if (blockedNeedsUser || attempting || timerId !== null || consecutiveFailures >= maxConsecutiveFailures) {
        return timerId !== null;
      }
      schedule();
      return true;
    },
    notifyConnected() {
      consecutiveFailures = 0;
      blockedNeedsUser = false;
      stopTimers();
    },
    cancel() {
      disposed = true;
      stopTimers();
    },
    getState() {
      return {
        scheduled: timerId !== null,
        attempting,
        consecutiveFailures,
        blockedNeedsUser,
      };
    },
  };
}
