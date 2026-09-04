/**
 * state-throttle-bridge.js — Adapter connecting state-priority.js and state-throttle.js.
 *
 * state-priority.js uses fractional ranks (e.g. dozing=3.5, working=3) so
 * transitions can be ranked smoothly.  state-throttle.js had its own integer
 * rank table; this bridge:
 *   1. Derives an integer rank table FROM state-priority.js at load time so
 *      the two never disagree on ordering.
 *   2. Provides `wrapStateApplier(applier, opts)` — the single helper
 *      downstream code should call to get a throttled, priority-gated state
 *      applier. No-op when `opts.enabled === false`.
 */

const statePriority = require("./state-priority");
const { priorityGate: buildPriorityGate } = require("./state-throttle");

/**
 * Convert fractional priorities (e.g. 3.5, 1.1) into sortable integers by
 * multiplying by 100. Higher integer = higher priority.
 */
function deriveStateRank(priorityMap) {
  const out = {};
  for (const [name, p] of Object.entries(priorityMap || {})) {
    if (typeof p === "number" && Number.isFinite(p)) {
      out[name] = Math.round(p * 100);
    }
  }
  return out;
}

const DERIVED_RANK = deriveStateRank(statePriority.STATE_PRIORITY);

/**
 * Wrap a state applier so it goes through a priority gate that uses the
 * derived rank table. The gate enforces:
 *   - higher-priority state interrupts lower-priority;
 *   - same/lower priority while lock is held: dropped;
 *   - after `lockMs` expires, the next state (any rank) goes through.
 */
function wrapStateApplier(applier, opts = {}) {
  if (!applier || typeof applier !== "function") {
    throw new Error("wrapStateApplier: applier must be a function");
  }
  if (opts.enabled === false) return applier;
  const rankTable = opts.rankTable || DERIVED_RANK;
  let lastApplied = "idle";
  let lastAppliedRank = rankTable[lastApplied] != null ? rankTable[lastApplied] : 0;
  let lockExpiry = 0;
  let timer = null;
  const lockMs = opts.lockMs != null ? opts.lockMs : 5000;
  const sleepLockMs = opts.sleepLockMs != null ? opts.sleepLockMs : 30000;

  function arm(name) {
    if (timer) clearTimeout(timer);
    if (name === "sleeping" || name === "idle") {
      timer = setTimeout(() => {
        lastApplied = "idle";
        lastAppliedRank = rankTable[lastApplied] || 0;
        lockExpiry = 0;
        timer = null;
      }, name === "idle" ? 0 : sleepLockMs);
    } else {
      timer = setTimeout(() => {
        lockExpiry = 0;
        timer = null;
      }, lockMs);
    }
    if (timer.unref) timer.unref();
  }

  return function bridged(desired) {
    if (desired == null) return false;
    const wasString = typeof desired === "string";
    const name = wasString
      ? desired
      : (desired.state || (desired && desired.name));
    if (!name) return false;
    const incomingRank = rankTable[name] != null ? rankTable[name] : 0;
    const now = Date.now();

    if (incomingRank >= lastAppliedRank || now > lockExpiry) {
      lastApplied = name;
      lastAppliedRank = incomingRank;
      lockExpiry = now + lockMs;
      arm(name);
      try {
        applier(wasString ? name : desired);
      } finally {
        // success
      }
      return true;
    }
    return false;
  };
}

module.exports = {
  DERIVED_RANK,
  deriveStateRank,
  wrapStateApplier,
};
