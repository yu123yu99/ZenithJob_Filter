"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  SESSION_STALE_MS,
  WORKING_STALE_MS,
  DETACHED_IDLE_STALE_MS,
  CODEX_LOCAL_WORKING_STALE_FLOOR_MS,
  isWorkingLikeState,
  isLocalCodexWorkingLikeSession,
  getStaleSessionDecision,
} = require("../src/state-stale-cleanup");

// ── Constants sanity ────────────────────────────────────────────────────────

describe("state-stale-cleanup constants", () => {
  it("exposes the documented default thresholds (10min / 5min / 30s / 20min floor)", () => {
    assert.strictEqual(SESSION_STALE_MS, 600000);            // 10 min
    assert.strictEqual(WORKING_STALE_MS, 300000);            // 5 min
    assert.strictEqual(DETACHED_IDLE_STALE_MS, 30000);       // 30 s
    assert.strictEqual(CODEX_LOCAL_WORKING_STALE_FLOOR_MS, 20 * 60 * 1000); // 20 min
  });
});

// ── isWorkingLikeState ──────────────────────────────────────────────────────

describe("state-stale-cleanup.isWorkingLikeState", () => {
  it("matches working / juggling / thinking", () => {
    assert.strictEqual(isWorkingLikeState("working"), true);
    assert.strictEqual(isWorkingLikeState("juggling"), true);
    assert.strictEqual(isWorkingLikeState("thinking"), true);
  });

  it("rejects other states and non-string input", () => {
    for (const v of ["idle", "error", "notification", "carrying", "sleeping", "", null, undefined, 0, {}]) {
      assert.strictEqual(isWorkingLikeState(v), false, `value=${JSON.stringify(v)}`);
    }
  });
});

// ── isLocalCodexWorkingLikeSession ──────────────────────────────────────────

describe("state-stale-cleanup.isLocalCodexWorkingLikeSession", () => {
  it("returns true only when session is codex + no host + working-like state", () => {
    assert.strictEqual(
      isLocalCodexWorkingLikeSession({ agentId: "codex", state: "working" }),
      true
    );
    assert.strictEqual(
      isLocalCodexWorkingLikeSession({ agentId: "codex", state: "juggling" }),
      true
    );
  });

  it("rejects remote codex sessions (host present)", () => {
    assert.strictEqual(
      isLocalCodexWorkingLikeSession({ agentId: "codex", host: "remote", state: "working" }),
      false
    );
  });

  it("rejects non-working-like states", () => {
    assert.strictEqual(
      isLocalCodexWorkingLikeSession({ agentId: "codex", state: "idle" }),
      false
    );
  });

  it("rejects non-codex agents", () => {
    assert.strictEqual(
      isLocalCodexWorkingLikeSession({ agentId: "claude", state: "working" }),
      false
    );
  });

  it("rejects nullish / non-object input", () => {
    for (const v of [null, undefined, 0, "string", true]) {
      assert.strictEqual(isLocalCodexWorkingLikeSession(v), false, `value=${JSON.stringify(v)}`);
    }
  });
});

// ── getStaleSessionDecision — helpers ───────────────────────────────────────

function makeSession(overrides = {}) {
  return {
    agentId: "codex",
    agentPid: 1000,
    sourcePid: 2000,
    pidReachable: true,
    state: "idle",
    updatedAt: 0,
    ackedAt: 0,
    host: null,
    ...overrides,
  };
}

// Stubs that never trigger detached-clear unless overridden.
const defaultBadge = () => "active";
const defaultAutoClear = () => false;
const aliveProcess = () => true;

// ── getStaleSessionDecision — decision matrix ───────────────────────────────

describe("state-stale-cleanup.getStaleSessionDecision", () => {
  // ── agent-exit (highest priority) ──────────────────────────────────────
  it("returns agent-exit when pidReachable + agentPid set + process is dead", () => {
    const out = getStaleSessionDecision(
      makeSession({ agentPid: 999 }),
      { now: 1_000_000, isProcessAlive: () => false }
    );
    assert.deepStrictEqual(out, { action: "delete", reason: "agent-exit" });
  });

  it("agent-exit wins even when age is well within thresholds", () => {
    const out = getStaleSessionDecision(
      makeSession({ agentPid: 999, updatedAt: 999_999 }),
      { now: 1_000_000, isProcessAlive: () => false }
    );
    assert.strictEqual(out.reason, "agent-exit");
  });

  // ── detached-ended / snapshot refresh ───────────────────────────────────
  it("returns detached-ended when autoClearDetached + age > DETACHED_IDLE_STALE_MS", () => {
    const now = 1_000_000;
    const updatedAt = now - DETACHED_IDLE_STALE_MS - 100;
    const session = makeSession({ updatedAt });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: () => "ended",
      shouldAutoClearDetachedSession: () => true,
    });
    assert.strictEqual(out.action, "delete");
    assert.strictEqual(out.reason, "detached-ended");
    assert.strictEqual(out.badge, "ended");
  });

  it("returns snapshotRefreshNeeded when autoClearDetached but age is below threshold", () => {
    const now = 1_000_000;
    const session = makeSession({ updatedAt: now - 100 });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: () => "ended",
      shouldAutoClearDetachedSession: () => true,
    });
    assert.deepStrictEqual(out, { action: null, snapshotRefreshNeeded: true });
  });

  // ── session-timeout branch ──────────────────────────────────────────────
  it("returns idle/session-timeout when stale + state not idle + pid reachable (non-codex)", () => {
    const now = 1_000_000;
    // Use a non-codex agent so the Codex floor does NOT raise the thresholds.
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      sourcePid: 2000,
      state: "working",
      updatedAt: now - SESSION_STALE_MS - 100,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "idle");
    assert.strictEqual(out.reason, "session-timeout");
    assert.strictEqual(out.updateTimestamp, false);
  });

  it("returns delete/source-exit when sourcePid is dead at session-timeout", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - SESSION_STALE_MS - 100,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: () => false,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "delete");
    assert.strictEqual(out.reason, "source-exit");
  });

  it("returns delete/unreachable at session-timeout when pidReachable is false", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - SESSION_STALE_MS - 100,
      pidReachable: false,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "delete");
    assert.strictEqual(out.reason, "unreachable");
  });

  it("returns delete/no-source at session-timeout when no sourcePid", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      sourcePid: undefined,
      state: "working",
      updatedAt: now - SESSION_STALE_MS - 100,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "delete");
    assert.strictEqual(out.reason, "no-source");
  });

  // ── sessionStaleMs === 0 disables the idle cutoff ───────────────────────
  it("does NOT return session-timeout when sessionStaleMs is 0 (forever)", () => {
    const now = 1_000_000;
    // Use a NON-working-like state so the working-timeout branch also
    // doesn't fire. sessionStaleMs=0 disables the idle cutoff only —
    // the working-timeout UX guard still applies for stuck sessions.
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "idle",
      updatedAt: now - 999_999_999,
      sourcePid: undefined,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { sessionStaleMs: 0 },
    });
    assert.strictEqual(out.action, null);
  });

  it("working-timeout still fires even when sessionStaleMs=0 (it's a UX guard)", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - WORKING_STALE_MS - 100,
      sourcePid: undefined,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { sessionStaleMs: 0 },
    });
    assert.strictEqual(out.action, "idle");
    assert.strictEqual(out.reason, "working-timeout");
  });

  // ── working-timeout branch ──────────────────────────────────────────────
  it("returns idle/working-timeout when working-like state ages past WORKING_STALE_MS (non-codex)", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - WORKING_STALE_MS - 100,
      sourcePid: undefined, // avoid source-exit path
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "idle");
    assert.strictEqual(out.reason, "working-timeout");
    assert.strictEqual(out.updateTimestamp, true);
  });

  it("returns delete/working-source-exit when sourcePid is dead during working-timeout (non-codex)", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - WORKING_STALE_MS - 100,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: () => false,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "delete");
    assert.strictEqual(out.reason, "working-source-exit");
  });

  it("does NOT mark idle for non-working-like states within working-timeout (non-codex)", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "idle",
      updatedAt: now - WORKING_STALE_MS - 100,
      sourcePid: undefined,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, null);
  });

  // ── within thresholds ───────────────────────────────────────────────────
  it("returns null when within all thresholds (non-codex)", () => {
    const now = 1_000_000;
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - 1000,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, null);
  });

  // ── Codex local working floor ───────────────────────────────────────────
  it("raises workingStaleMs and sessionStaleMs to the Codex floor for local Codex sessions", () => {
    const now = 1_000_000;
    // Past WORKING_STALE_MS but past the Codex floor too -- still no idle
    const session = makeSession({
      agentId: "codex",
      state: "working",
      updatedAt: now - WORKING_STALE_MS - 100,
      sourcePid: undefined,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, null);
  });

  it("respects a custom codexLocalWorkingStaleFloorMs that EXCEEDS WORKING_STALE_MS", () => {
    const now = 1_000_000;
    // Floor=600s > WORKING_STALE_MS=300s. Math.max picks the larger one
    // for BOTH workingStaleMs and sessionStaleMs, so the session-timeout
    // branch always wins once the floor is exceeded.
    const session = makeSession({
      agentId: "codex",
      state: "working",
      sourcePid: 2000,
      updatedAt: now - 450_000,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { codexLocalWorkingStaleFloorMs: 600_000 },
    });
    // Floor=10min, age=7.5min -> still within floor -> no idle
    assert.strictEqual(out.action, null);

    // Now bump age past the floor (10min). session-timeout wins over working-timeout
    // because Math.max was applied to both.
    const oldSession = makeSession({
      agentId: "codex",
      state: "working",
      sourcePid: 2000,
      updatedAt: now - 700_000,
    });
    const out2 = getStaleSessionDecision(oldSession, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { codexLocalWorkingStaleFloorMs: 600_000 },
    });
    assert.strictEqual(out2.action, "idle");
    assert.strictEqual(out2.reason, "session-timeout");
  });

  it("working-timeout still fires for non-codex sessions between WORKING_STALE_MS and SESSION_STALE_MS", () => {
    const now = 1_000_000;
    // age=6min > WORKING_STALE_MS=5min but < SESSION_STALE_MS=10min.
    // Non-codex so the Codex floor doesn't apply.
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      sourcePid: 2000,
      updatedAt: now - 360_000,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, "idle");
    assert.strictEqual(out.reason, "working-timeout");
  });

  it("ignores invalid custom floor values (NaN, 0, negative, non-finite)", () => {
    const now = 1_000_000;
    for (const floor of [NaN, 0, -1, Infinity, "string"]) {
      const session = makeSession({
        agentId: "codex",
        state: "working",
        updatedAt: now - WORKING_STALE_MS - 100,
        sourcePid: undefined,
      });
      const out = getStaleSessionDecision(session, {
        now,
        isProcessAlive: aliveProcess,
        deriveSessionBadge: defaultBadge,
        shouldAutoClearDetachedSession: defaultAutoClear,
        staleConfig: { codexLocalWorkingStaleFloorMs: floor },
      });
      // Invalid floor -> default CODEX_LOCAL_WORKING_STALE_FLOOR_MS used,
      // age=5min+100 < 20min floor, so no idle.
      assert.strictEqual(out.action, null, `floor=${JSON.stringify(floor)}`);
    }
  });

  // ── reference timestamp ─────────────────────────────────────────────────
  it("uses max(updatedAt, ackedAt) as the reference timestamp", () => {
    const now = 1_000_000;
    // updatedAt ancient but ackedAt fresh -> should be within thresholds
    const session = makeSession({
      state: "working",
      updatedAt: 1,
      ackedAt: now - 100,
      sourcePid: undefined,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
    });
    assert.strictEqual(out.action, null);
  });

  // ── staleConfig override ────────────────────────────────────────────────
  it("honours custom sessionStaleMs / workingStaleMs", () => {
    const now = 1_000_000;
    // Provide a sourcePid so the session-timeout path can return idle.
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      sourcePid: 2000,
      state: "working",
      updatedAt: now - 5000,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { sessionStaleMs: 1000, workingStaleMs: 1000 },
    });
    assert.strictEqual(out.action, "idle");
    assert.strictEqual(out.reason, "session-timeout");
  });

  it("ignores invalid (non-finite) custom stale config and uses defaults", () => {
    const now = 1_000_000;
    // Age=1s, well within default WORKING_STALE_MS=5min and SESSION_STALE_MS=10min.
    const session = makeSession({
      agentId: "claude",
      agentPid: undefined,
      state: "working",
      updatedAt: now - 1000,
    });
    const out = getStaleSessionDecision(session, {
      now,
      isProcessAlive: aliveProcess,
      deriveSessionBadge: defaultBadge,
      shouldAutoClearDetachedSession: defaultAutoClear,
      staleConfig: { sessionStaleMs: NaN, workingStaleMs: Infinity },
    });
    assert.strictEqual(out.action, null);
  });
});
