/**
 * state-throttle.js — Coalesce / debounce state machine transitions.
 *
 * The state machine receives dozens of events per second under load
 * (e.g. typing + clipboard bursts + tool-call edges). Without throttling,
 * the pet would "stutter" between frames and burn CPU on diffs.
 *
 * Two primitives:
 *   - Priority lock: error > notification > ... > sleeping. A higher
 *     priority event interrupts the lock window of a lower priority.
 *   - Throttle/leading/trailing: collate repeated events for the same
 *     state within ~120ms so the pet never animates more than 8 fps
 *     worth of transitions.
 *
 * Plug into state.js (already implements minimum display time per state)
 * by routing incoming events through these primitives.
 */

const DEFAULT_THROTTLE_MS = 120;

/**
 * Throttle the same logical state to one call per `intervalMs`.
 * If the trailing call option is set, fires once with the latest payload.
 */
function throttleEvents(handler, intervalMs = DEFAULT_THROTTLE_MS) {
  let lastFiredAt = 0;
  let timer = null;
  let pendingPayload = null;

  function invoke(payload) {
    lastFiredAt = Date.now();
    try { handler(payload); } finally {
      pendingPayload = null;
    }
  }

  return function throttled(payload) {
    const now = Date.now();
    const since = now - lastFiredAt;
    if (since >= intervalMs && timer == null) {
      invoke(payload);
      return;
    }
    pendingPayload = payload;
    if (timer == null) {
      const wait = Math.max(0, intervalMs - since);
      timer = setTimeout(() => {
        timer = null;
        if (pendingPayload != null) invoke(pendingPayload);
      }, wait);
    }
  };
}

/**
 * Debounce — only fire after the burst settles for `waitMs`.
 * Useful for "user stopped typing" signals and the late trailing call.
 */
function debounceEvents(handler, waitMs = DEFAULT_THROTTLE_MS) {
  let timer = null;
  let pending = null;
  return function debounced(payload) {
    pending = payload;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const last = pending;
      timer = null;
      pending = null;
      try { handler(last); } catch {}
    }, waitMs);
  };
}

/**
 * Numeric priority table — must mirror state-priority.js
 *   error (8), notification (7), sweeping (6), attention (5),
 *   carrying (4), working (3), thinking (2), idle (1), sleeping (0).
 * We redefine here so the throttle layer never imports state internals
 * (circular-import safe).
 */
const STATE_RANK = {
  error: 8, notification: 7, sweeping: 6, attention: 5,
  carrying: 4, working: 3, thinking: 2, idle: 1, sleeping: 0,
};

function rankOf(stateName) {
  return STATE_RANK[stateName] != null ? STATE_RANK[stateName] : 1;
}

/**
 * Wrap a state applier so that:
 *   - While a higher-priority state is locked, ignore lower-priority noise.
 *   - After `lockMs`, fall back to `pending` if it still has higher rank.
 *
 * stateApplier(newState) is the consumer — typically
 * state.js#applyTransition.
 */
function priorityGate(stateApplier, opts = {}) {
  const lockMs = opts.lockMs || 5000;
  const sleepLockMs = opts.sleepLockMs || 30000;
  let currentState = "idle";
  let lockExpiry = 0;
  let timer = null;

  function arm(state) {
    if (timer) clearTimeout(timer);
    if (state === "idle" || state === "sleeping") {
      // Don't keep timers alive for stable long-running states.
      timer = setTimeout(() => {
        currentState = "idle";
        lockExpiry = 0;
        timer = null;
      }, state === "idle" ? 0 : sleepLockMs);
    } else {
      timer = setTimeout(() => {
        lockExpiry = 0;
        timer = null;
      }, lockMs);
    }
    if (timer.unref) timer.unref();
  }

  return function gated(desired) {
    if (desired == null) return;
    // Accept either an object ({state: ...}) or a bare state name string.
    const wasString = typeof desired === "string";
    const name = wasString
      ? desired
      : (desired.state || (desired && desired.name));
    if (!name) return;
    const incomingRank = rankOf(name);
    const now = Date.now();
    const currentRank = rankOf(currentState);

    if (incomingRank >= currentRank || now > lockExpiry) {
      currentState = name;
      lockExpiry = now + lockMs;
      arm(name);
      // Preserve the original call signature: pass strings as strings so
      // existing applier consumers (e.g. state.js#applyTransition) can
      // accept either form.
      stateApplier(wasString ? name : desired);
      return true;
    }
    return false;
  };
}

module.exports = {
  throttleEvents,
  debounceEvents,
  priorityGate,
  rankOf,
  STATE_RANK,
  DEFAULT_THROTTLE_MS,
};
