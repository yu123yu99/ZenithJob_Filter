"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  buildLatestLocalCodexProcessIds,
  getLocalCodexProcessKey,
  isSupersededLocalCodexProcessSession,
} = require("../src/state-session-dedupe");

function session(overrides = {}) {
  return {
    state: "working",
    updatedAt: 1000,
    headless: false,
    ...overrides,
  };
}

describe("state-session-dedupe.getLocalCodexProcessKey", () => {
  it("returns null when agent is not codex", () => {
    assert.strictEqual(
      getLocalCodexProcessKey(session({ agentId: "claude", agentPid: 42 })),
      null
    );
    assert.strictEqual(getLocalCodexProcessKey(session()), null);
    assert.strictEqual(getLocalCodexProcessKey(null), null);
  });

  it("returns null when the codex session is remote (has a host)", () => {
    assert.strictEqual(
      getLocalCodexProcessKey(
        session({ agentId: "codex", agentPid: 42, host: "remote-box" })
      ),
      null
    );
  });

  it("returns null when the codex session is headless", () => {
    assert.strictEqual(
      getLocalCodexProcessKey(
        session({ agentId: "codex", agentPid: 42, headless: true })
      ),
      null
    );
  });

  it("returns null for codex sessions without a finite positive agentPid", () => {
    for (const bad of [undefined, null, 0, -7, NaN, "abc", Infinity, -Infinity]) {
      assert.strictEqual(
        getLocalCodexProcessKey(
          session({ agentId: "codex", agentPid: bad })
        ),
        null,
        `agentPid=${JSON.stringify(bad)} should yield null`
      );
    }
    // string "42" coerces to finite positive via Number() and is accepted
    assert.strictEqual(
      getLocalCodexProcessKey(session({ agentId: "codex", agentPid: "42" })),
      "codex-agent:42"
    );
  });

  it("returns the canonical local key for a real local codex session", () => {
    assert.strictEqual(
      getLocalCodexProcessKey(
        session({ agentId: "codex", agentPid: 4242 })
      ),
      "codex-agent:4242"
    );
  });

  it("floors fractional agentPid values before keying", () => {
    assert.strictEqual(
      getLocalCodexProcessKey(
        session({ agentId: "codex", agentPid: 42.9 })
      ),
      "codex-agent:42"
    );
  });
});

describe("state-session-dedupe.buildLatestLocalCodexProcessIds", () => {
  it("returns an empty Set for falsy or non-iterable inputs", () => {
    assert.strictEqual(buildLatestLocalCodexProcessIds(null).size, 0);
    assert.strictEqual(buildLatestLocalCodexProcessIds(undefined).size, 0);
    assert.strictEqual(buildLatestLocalCodexProcessIds({}).size, 0);
    assert.strictEqual(buildLatestLocalCodexProcessIds(42).size, 0);
  });

  it("returns an empty Set when no session qualifies as a local codex process", () => {
    const sessions = new Map([
      ["plain", session({ agentId: "claude", agentPid: 1 })],
      ["remote", session({ agentId: "codex", agentPid: 1, host: "r" })],
      ["headless", session({ agentId: "codex", agentPid: 2, headless: true })],
      ["nopid", session({ agentId: "codex", agentPid: null })],
    ]);
    assert.strictEqual(buildLatestLocalCodexProcessIds(sessions).size, 0);
  });

  it("keeps only the most recently updated id per codex agent process", () => {
    const sessions = new Map([
      [
        "codex:old",
        session({
          agentId: "codex",
          agentPid: 4242,
          updatedAt: 1000,
        }),
      ],
      [
        "codex:new",
        session({
          agentId: "codex",
          agentPid: 4242,
          updatedAt: 2000,
        }),
      ],
    ]);
    const ids = buildLatestLocalCodexProcessIds(sessions);
    assert.deepStrictEqual([...ids], ["codex:new"]);
  });

  it("keeps multiple ids across distinct codex agent processes", () => {
    const sessions = new Map([
      ["codex:a", session({ agentId: "codex", agentPid: 1111, updatedAt: 1000 })],
      ["codex:b", session({ agentId: "codex", agentPid: 2222, updatedAt: 1000 })],
      ["claude:c", session({ agentId: "claude", agentPid: 3333, updatedAt: 1000 })],
    ]);
    const ids = buildLatestLocalCodexProcessIds(sessions);
    assert.strictEqual(ids.size, 2);
    assert.strictEqual(ids.has("codex:a"), true);
    assert.strictEqual(ids.has("codex:b"), true);
    assert.strictEqual(ids.has("claude:c"), false);
  });

  it("breaks updatedAt ties by lexicographic id ordering (larger wins)", () => {
    const sessions = new Map([
      ["codex:z", session({ agentId: "codex", agentPid: 1, updatedAt: 5000 })],
      ["codex:a", session({ agentId: "codex", agentPid: 1, updatedAt: 5000 })],
      ["codex:m", session({ agentId: "codex", agentPid: 1, updatedAt: 5000 })],
    ]);
    const ids = buildLatestLocalCodexProcessIds(sessions);
    assert.deepStrictEqual([...ids], ["codex:z"]);
  });

  it("isolates dedupe windows per process — same updatedAt across pids stays distinct", () => {
    const sessions = new Map([
      ["codex:1", session({ agentId: "codex", agentPid: 1, updatedAt: 5000 })],
      ["codex:2", session({ agentId: "codex", agentPid: 2, updatedAt: 5000 })],
    ]);
    const ids = buildLatestLocalCodexProcessIds(sessions);
    assert.strictEqual(ids.size, 2);
  });

  it("treats sessions without updatedAt as updated at 0", () => {
    const sessions = new Map([
      // default helper has updatedAt=1000 — explicitly zero it out for this case
      ["codex:nope", { ...session({ agentId: "codex", agentPid: 1 }), updatedAt: 0 }],
      ["codex:later", session({ agentId: "codex", agentPid: 1, updatedAt: 1 })],
    ]);
    const ids = buildLatestLocalCodexProcessIds(sessions);
    assert.deepStrictEqual([...ids], ["codex:later"]);
  });
});

describe("state-session-dedupe.isSupersededLocalCodexProcessSession", () => {
  it("returns false when the session is not a local codex process", () => {
    const latest = new Set(["x"]);
    assert.strictEqual(
      isSupersededLocalCodexProcessSession("x", session({ agentId: "claude" }), latest),
      false
    );
    assert.strictEqual(
      isSupersededLocalCodexProcessSession(
        "x",
        session({ agentId: "codex", host: "remote" }),
        latest
      ),
      false
    );
    assert.strictEqual(
      isSupersededLocalCodexProcessSession(
        "x",
        session({ agentId: "codex", headless: true }),
        latest
      ),
      false
    );
  });

  it("returns false when latestIds is missing or not a Set", () => {
    const real = session({ agentId: "codex", agentPid: 7 });
    assert.strictEqual(isSupersededLocalCodexProcessSession("x", real, null), false);
    assert.strictEqual(isSupersededLocalCodexProcessSession("x", real, undefined), false);
    assert.strictEqual(isSupersededLocalCodexProcessSession("x", real, []), false);
    assert.strictEqual(isSupersededLocalCodexProcessSession("x", real, new Map()), false);
  });

  it("returns true only when the id is a local codex process missing from latest", () => {
    const real = session({ agentId: "codex", agentPid: 7 });
    const latest = new Set(["codex:new"]);
    assert.strictEqual(isSupersededLocalCodexProcessSession("codex:old", real, latest), true);
    assert.strictEqual(isSupersededLocalCodexProcessSession("codex:new", real, latest), false);
  });

  it("treats sessions as superseded when latestIds is an empty Set", () => {
    // Empty Set behaves like "no local codex sessions are live" — every
    // matching local session is then considered superseded by definition.
    const real = session({ agentId: "codex", agentPid: 7 });
    assert.strictEqual(isSupersededLocalCodexProcessSession("anything", real, new Set()), true);
  });
});
