"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CODEX_OFFICIAL_HOOK_SOURCE,
  MAX_CODEX_OFFICIAL_TURNS,
  CODEX_SESSION_ROLE_SUBAGENT,
  pruneCodexOfficialTurns,
  getCodexOfficialTurnKey,
  classifyCodexOfficialSession,
  resolveCodexOfficialHookState,
} = require("../src/server-codex-official-turns");

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

test("CODEX_OFFICIAL_HOOK_SOURCE is the string 'codex-official'", () => {
  assert.equal(CODEX_OFFICIAL_HOOK_SOURCE, "codex-official");
});

test("MAX_CODEX_OFFICIAL_TURNS is 200", () => {
  assert.equal(MAX_CODEX_OFFICIAL_TURNS, 200);
});

test("CODEX_SESSION_ROLE_SUBAGENT is the string 'subagent'", () => {
  assert.equal(CODEX_SESSION_ROLE_SUBAGENT, "subagent");
});

// ---------------------------------------------------------------------------
// pruneCodexOfficialTurns
// ---------------------------------------------------------------------------

test("pruneCodexOfficialTurns: null/undefined turns is a no-op", () => {
  assert.doesNotThrow(() => pruneCodexOfficialTurns(null));
  assert.doesNotThrow(() => pruneCodexOfficialTurns(undefined));
});

test("pruneCodexOfficialTurns: size <= max is a no-op", () => {
  const m = new Map();
  for (let i = 0; i < 5; i++) m.set(`k${i}`, i);
  pruneCodexOfficialTurns(m);
  assert.equal(m.size, 5);
  assert.equal(m.get("k0"), 0);
  assert.equal(m.get("k4"), 4);
});

test("pruneCodexOfficialTurns: size === max is a no-op", () => {
  const m = new Map();
  for (let i = 0; i < MAX_CODEX_OFFICIAL_TURNS; i++) m.set(`k${i}`, i);
  pruneCodexOfficialTurns(m);
  assert.equal(m.size, MAX_CODEX_OFFICIAL_TURNS);
});

test("pruneCodexOfficialTurns: overflow by 1 removes only the oldest key", () => {
  const m = new Map();
  for (let i = 0; i <= MAX_CODEX_OFFICIAL_TURNS; i++) m.set(`k${i}`, i);
  pruneCodexOfficialTurns(m);
  assert.equal(m.size, MAX_CODEX_OFFICIAL_TURNS);
  assert.equal(m.has("k0"), false);
  assert.equal(m.has("k1"), true);
  assert.equal(m.has(`k${MAX_CODEX_OFFICIAL_TURNS}`), true);
});

test("pruneCodexOfficialTurns: overflow trims in insertion order", () => {
  const m = new Map();
  for (let i = 0; i < MAX_CODEX_OFFICIAL_TURNS + 50; i++) m.set(`k${i}`, i);
  pruneCodexOfficialTurns(m);
  assert.equal(m.size, MAX_CODEX_OFFICIAL_TURNS);
  // First 50 entries (k0..k49) should be gone; the rest remain.
  for (let i = 0; i < 50; i++) {
    assert.equal(m.has(`k${i}`), false, `k${i} should be evicted`);
  }
  for (let i = 50; i < MAX_CODEX_OFFICIAL_TURNS + 50; i++) {
    assert.equal(m.has(`k${i}`), true, `k${i} should remain`);
  }
});

test("pruneCodexOfficialTurns: empty map is a no-op", () => {
  const m = new Map();
  pruneCodexOfficialTurns(m);
  assert.equal(m.size, 0);
});

// ---------------------------------------------------------------------------
// getCodexOfficialTurnKey
// ---------------------------------------------------------------------------

test("getCodexOfficialTurnKey: returns null when turnId is missing/empty", () => {
  assert.equal(getCodexOfficialTurnKey("s1", null), null);
  assert.equal(getCodexOfficialTurnKey("s1", undefined), null);
  assert.equal(getCodexOfficialTurnKey("s1", ""), null);
});

test("getCodexOfficialTurnKey: falsy turnId (0, false) returns null", () => {
  assert.equal(getCodexOfficialTurnKey("s1", 0), null);
  assert.equal(getCodexOfficialTurnKey("s1", false), null);
});

test("getCodexOfficialTurnKey: uses 'default' for missing sessionId", () => {
  assert.equal(getCodexOfficialTurnKey(null, "turn-1"), "default|turn-1");
  assert.equal(getCodexOfficialTurnKey(undefined, "turn-1"), "default|turn-1");
  assert.equal(getCodexOfficialTurnKey("", "turn-1"), "default|turn-1");
});

test("getCodexOfficialTurnKey: combines sessionId + '|' + turnId", () => {
  assert.equal(getCodexOfficialTurnKey("abc", "t-42"), "abc|t-42");
});

test("getCodexOfficialTurnKey: includes sessionId even when string contains '|'", () => {
  assert.equal(getCodexOfficialTurnKey("a|b", "t"), "a|b|t");
});

// ---------------------------------------------------------------------------
// classifyCodexOfficialSession
// ---------------------------------------------------------------------------

test("classifyCodexOfficialSession: missing classifier returns 'unknown'", () => {
  assert.equal(classifyCodexOfficialSession({ session_id: "s1" }, null), "unknown");
  assert.equal(classifyCodexOfficialSession({ session_id: "s1" }, undefined), "unknown");
});

test("classifyCodexOfficialSession: classifier without registerSession returns 'unknown'", () => {
  assert.equal(classifyCodexOfficialSession({ session_id: "s1" }, {}), "unknown");
  assert.equal(classifyCodexOfficialSession({ session_id: "s1" }, { registerSession: "not-fn" }), "unknown");
});

test("classifyCodexOfficialSession: missing session_id uses 'default'", () => {
  const calls = [];
  const classifier = {
    registerSession(sid, info) {
      calls.push({ sid, info });
      return "classified";
    },
  };
  assert.equal(classifyCodexOfficialSession({}, classifier), "classified");
  assert.equal(calls[0].sid, "default");
});

test("classifyCodexOfficialSession: forwards hookPayload and hookRole", () => {
  const calls = [];
  const classifier = {
    registerSession(sid, info) {
      calls.push({ sid, info });
      return "ok";
    },
  };
  const data = { session_id: "s1", codex_session_role: "subagent" };
  classifyCodexOfficialSession(data, classifier);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].sid, "s1");
  assert.deepEqual(calls[0].info.hookPayload, data);
  assert.equal(calls[0].info.hookRole, "subagent");
});

test("classifyCodexOfficialSession: classifier throwing returns 'unknown'", () => {
  const classifier = {
    registerSession() {
      throw new Error("boom");
    },
  };
  assert.equal(classifyCodexOfficialSession({ session_id: "s1" }, classifier), "unknown");
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — short-circuits for non-Codex events
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: non-object data returns requestedState unchanged", () => {
  const turns = new Map();
  assert.deepEqual(
    resolveCodexOfficialHookState(null, "working", turns),
    { state: "working", drop: false }
  );
  assert.deepEqual(
    resolveCodexOfficialHookState(undefined, "working", turns),
    { state: "working", drop: false }
  );
});

test("resolveCodexOfficialHookState: agent_id !== 'codex' returns requestedState unchanged", () => {
  const turns = new Map();
  assert.deepEqual(
    resolveCodexOfficialHookState(
      { agent_id: "claude", hook_source: CODEX_OFFICIAL_HOOK_SOURCE, event: "Stop" },
      "working",
      turns
    ),
    { state: "working", drop: false }
  );
});

test("resolveCodexOfficialHookState: hook_source !== 'codex-official' returns requestedState unchanged", () => {
  const turns = new Map();
  assert.deepEqual(
    resolveCodexOfficialHookState(
      { agent_id: "codex", hook_source: "other", event: "Stop" },
      "working",
      turns
    ),
    { state: "working", drop: false }
  );
});

test("resolveCodexOfficialHookState: no turns map and event 'Stop' returns idle", () => {
  assert.deepEqual(
    resolveCodexOfficialHookState(
      { agent_id: "codex", hook_source: CODEX_OFFICIAL_HOOK_SOURCE, event: "Stop" },
      "working",
      null
    ),
    { state: "idle", drop: false }
  );
});

test("resolveCodexOfficialHookState: unknown event returns requestedState unchanged", () => {
  const turns = new Map();
  assert.deepEqual(
    resolveCodexOfficialHookState(
      { agent_id: "codex", hook_source: CODEX_OFFICIAL_HOOK_SOURCE, event: "SomethingWeird" },
      "thinking",
      turns
    ),
    { state: "thinking", drop: false }
  );
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — Stop with stop_hook_active drops event
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: Stop + stop_hook_active deletes turn and drops", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: true });
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      stop_hook_active: true,
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(out.state, "working");
  assert.equal(out.drop, true);
  assert.equal(turns.has("s1|t1"), false);
});

test("resolveCodexOfficialHookState: Stop + stop_hook_active with no turnKey returns drop=true", () => {
  const turns = new Map();
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      stop_hook_active: true,
      // no session_id, no turn_id
    },
    "working",
    turns
  );
  assert.equal(out.state, "working");
  assert.equal(out.drop, true);
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — UserPromptSubmit / PreToolUse / PostToolUse
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: UserPromptSubmit registers new turn and prunes", () => {
  const turns = new Map();
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      session_id: "s1",
      turn_id: "t1",
    },
    "thinking",
    turns
  );
  assert.equal(out.state, "thinking");
  assert.equal(out.drop, false);
  assert.deepEqual(turns.get("s1|t1"), { sessionId: "s1", hadToolUse: false });
});

test("resolveCodexOfficialHookState: UserPromptSubmit uses 'default' sessionId when missing", () => {
  const turns = new Map();
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      turn_id: "t1",
    },
    "thinking",
    turns
  );
  assert.deepEqual(turns.get("default|t1"), { sessionId: "default", hadToolUse: false });
});

test("resolveCodexOfficialHookState: PreToolUse sets hadToolUse=true on existing turn", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: false });
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "PreToolUse",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  const entry = turns.get("s1|t1");
  assert.equal(entry.sessionId, "s1");
  assert.equal(entry.hadToolUse, true);
});

test("resolveCodexOfficialHookState: PreToolUse without prior entry creates a new one", () => {
  const turns = new Map();
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "PreToolUse",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.deepEqual(turns.get("s1|t1"), { sessionId: "s1", hadToolUse: true });
});

test("resolveCodexOfficialHookState: PostToolUse updates sessionId and sets hadToolUse=true", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "OLD_SESSION", hadToolUse: false });
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "PostToolUse",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  const entry = turns.get("s1|t1");
  assert.equal(entry.sessionId, "s1");
  assert.equal(entry.hadToolUse, true);
});

test("resolveCodexOfficialHookState: PreToolUse triggers prune when overflow", () => {
  const turns = new Map();
  for (let i = 0; i < MAX_CODEX_OFFICIAL_TURNS; i++) {
    turns.set(`old${i}`, { sessionId: `old${i}`, hadToolUse: false });
  }
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "PreToolUse",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(turns.size, MAX_CODEX_OFFICIAL_TURNS);
  assert.equal(turns.has("old0"), false);
  assert.equal(turns.has("s1|t1"), true);
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — Stop without stop_hook_active
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: Stop without stop_hook_active and hadToolUse=true -> attention", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: true });
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(out.state, "attention");
  assert.equal(out.drop, false);
  assert.equal(turns.has("s1|t1"), false);
});

test("resolveCodexOfficialHookState: Stop without stop_hook_active and hadToolUse=false -> idle", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: false });
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(out.state, "idle");
  assert.equal(out.drop, false);
});

test("resolveCodexOfficialHookState: Stop without stop_hook_active and missing turn -> idle", () => {
  const turns = new Map();
  // turn key was never registered
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(out.state, "idle");
  assert.equal(out.drop, false);
});

test("resolveCodexOfficialHookState: Stop on subagent session forces idle + headless", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: true });
  const classifier = {
    registerSession() {
      return CODEX_SESSION_ROLE_SUBAGENT;
    },
  };
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "attention",
    turns,
    classifier
  );
  assert.equal(out.state, "idle");
  assert.equal(out.drop, false);
  assert.equal(out.headless, true);
});

test("resolveCodexOfficialHookState: Stop on subagent deletes the turn", () => {
  const turns = new Map();
  turns.set("s1|t1", { sessionId: "s1", hadToolUse: true });
  const classifier = {
    registerSession() {
      return CODEX_SESSION_ROLE_SUBAGENT;
    },
  };
  resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "attention",
    turns,
    classifier
  );
  assert.equal(turns.has("s1|t1"), false);
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — headless propagation on non-Stop events
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: UserPromptSubmit on subagent adds headless: true to result", () => {
  const turns = new Map();
  const classifier = {
    registerSession() {
      return CODEX_SESSION_ROLE_SUBAGENT;
    },
  };
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      session_id: "s1",
      turn_id: "t1",
    },
    "thinking",
    turns,
    classifier
  );
  assert.equal(out.headless, true);
  assert.equal(out.state, "thinking");
  assert.equal(out.drop, false);
});

test("resolveCodexOfficialHookState: UserPromptSubmit on non-subagent does NOT add headless", () => {
  const turns = new Map();
  const classifier = {
    registerSession() {
      return "main";
    },
  };
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      session_id: "s1",
      turn_id: "t1",
    },
    "thinking",
    turns,
    classifier
  );
  assert.equal(out.headless, undefined);
});

test("resolveCodexOfficialHookState: unknown event on subagent still adds headless", () => {
  const turns = new Map();
  const classifier = {
    registerSession() {
      return CODEX_SESSION_ROLE_SUBAGENT;
    },
  };
  const out = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "SomethingWeird",
      session_id: "s1",
      turn_id: "t1",
    },
    "thinking",
    turns,
    classifier
  );
  assert.equal(out.headless, true);
  assert.equal(out.state, "thinking");
});

// ---------------------------------------------------------------------------
// resolveCodexOfficialHookState — integration / sanity
// ---------------------------------------------------------------------------

test("resolveCodexOfficialHookState: full turn lifecycle (PromptSubmit -> PreToolUse -> Stop)", () => {
  const turns = new Map();
  const r1 = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      session_id: "s1",
      turn_id: "t1",
    },
    "thinking",
    turns
  );
  assert.equal(r1.state, "thinking");
  assert.equal(turns.get("s1|t1").hadToolUse, false);

  const r2 = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "PreToolUse",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(r2.state, "working");
  assert.equal(turns.get("s1|t1").hadToolUse, true);

  const r3 = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      turn_id: "t1",
    },
    "working",
    turns
  );
  assert.equal(r3.state, "attention");
  assert.equal(turns.has("s1|t1"), false);
});

test("resolveCodexOfficialHookState: missing turn_id means no turn tracking", () => {
  const turns = new Map();
  // No turn_id → turnKey is null → all turn logic skipped; events fall through.
  const r1 = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "UserPromptSubmit",
      session_id: "s1",
      // no turn_id
    },
    "thinking",
    turns
  );
  assert.equal(r1.state, "thinking");
  assert.equal(turns.size, 0);

  const r2 = resolveCodexOfficialHookState(
    {
      agent_id: "codex",
      hook_source: CODEX_OFFICIAL_HOOK_SOURCE,
      event: "Stop",
      session_id: "s1",
      // no turn_id
    },
    "thinking",
    turns
  );
  // No turnKey -> else branch -> event === 'Stop' -> idle
  assert.equal(r2.state, "idle");
});
