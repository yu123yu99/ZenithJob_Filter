"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  getCodexThreadId,
  getCodexThreadUrl,
  getFocusableLocalHudSessionIds,
  getSessionFocusTarget,
  isFocusableLocalHudSession,
} = require("../src/session-focus");

// Sample UUID used throughout the suite.
const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

// ── getCodexThreadId ────────────────────────────────────────────────────────

describe("session-focus.getCodexThreadId", () => {
  it("extracts the UUID when entry is a codex desktop thread", () => {
    const out = getCodexThreadId({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: `codex:${VALID_UUID}`,
    });
    assert.strictEqual(out, VALID_UUID);
  });

  it("returns null when agentId is not 'codex'", () => {
    assert.strictEqual(getCodexThreadId({
      agentId: "claude",
      codexOriginator: "Codex Desktop",
      id: `codex:${VALID_UUID}`,
    }), null);
  });

  it("returns null when originator is not 'codex desktop'", () => {
    assert.strictEqual(getCodexThreadId({
      agentId: "codex",
      codexOriginator: "codex-cli",
      id: `codex:${VALID_UUID}`,
    }), null);
  });

  it("falls back to entry.originator when codexOriginator is missing", () => {
    const out = getCodexThreadId({
      agentId: "codex",
      originator: "Codex Desktop",
      id: `codex:${VALID_UUID}`,
    });
    assert.strictEqual(out, VALID_UUID);
  });

  it("returns null when id does not match the codex:UUID pattern", () => {
    assert.strictEqual(getCodexThreadId({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: "not-a-thread-id",
    }), null);
    assert.strictEqual(getCodexThreadId({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: `codex:not-a-uuid`,
    }), null);
    assert.strictEqual(getCodexThreadId({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: VALID_UUID, // missing the codex: prefix
    }), null);
  });

  it("returns null for nullish / non-object entry", () => {
    for (const v of [null, undefined, 0, "string", true]) {
      assert.strictEqual(getCodexThreadId(v), null, `value=${JSON.stringify(v)}`);
    }
  });

  it("trims whitespace from the id field", () => {
    const out = getCodexThreadId({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: `  codex:${VALID_UUID}  `,
    });
    assert.strictEqual(out, VALID_UUID);
  });

  it("is case-insensitive on the originator", () => {
    const out = getCodexThreadId({
      agentId: "codex",
      codexOriginator: "CODEX DESKTOP",
      id: `codex:${VALID_UUID}`,
    });
    assert.strictEqual(out, VALID_UUID);
  });
});

// ── getCodexThreadUrl ───────────────────────────────────────────────────────

describe("session-focus.getCodexThreadUrl", () => {
  it("builds a codex://threads/{uuid} URL when the entry is a codex thread", () => {
    assert.strictEqual(
      getCodexThreadUrl({
        agentId: "codex",
        codexOriginator: "Codex Desktop",
        id: `codex:${VALID_UUID}`,
      }),
      `codex://threads/${VALID_UUID}`
    );
  });

  it("returns null for non-codex entries", () => {
    assert.strictEqual(getCodexThreadUrl({
      agentId: "claude",
      id: `codex:${VALID_UUID}`,
    }), null);
  });

  it("returns null when the id does not parse", () => {
    assert.strictEqual(getCodexThreadUrl({
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      id: "bad",
    }), null);
  });
});

// ── getSessionFocusTarget ───────────────────────────────────────────────────

describe("session-focus.getSessionFocusTarget", () => {
  it("returns canFocus=false for nullish / no-id entry", () => {
    for (const v of [null, undefined, {}, { id: undefined }, { id: "" }]) {
      assert.deepStrictEqual(getSessionFocusTarget(v), {
        canFocus: false, type: null, url: null,
      }, `entry=${JSON.stringify(v)}`);
    }
  });

  it("returns canFocus=false for hosted or webui sessions", () => {
    const remote = getSessionFocusTarget({ id: "x", host: "remote-host" });
    assert.deepStrictEqual(remote, { canFocus: false, type: null, url: null });
    const webui = getSessionFocusTarget({ id: "x", platform: "webui" });
    assert.deepStrictEqual(webui, { canFocus: false, type: null, url: null });
  });

  it("returns terminal target on win32 for a codex thread WITH sourcePid", () => {
    const out = getSessionFocusTarget(
      {
        id: `codex:${VALID_UUID}`,
        agentId: "codex",
        codexOriginator: "Codex Desktop",
        sourcePid: 1234,
      },
      { osPlatform: "win32" }
    );
    assert.deepStrictEqual(out, { canFocus: true, type: "terminal", url: null });
  });

  it("returns canFocus=false on win32 for a codex thread WITHOUT sourcePid", () => {
    const out = getSessionFocusTarget(
      {
        id: `codex:${VALID_UUID}`,
        agentId: "codex",
        codexOriginator: "Codex Desktop",
      },
      { osPlatform: "win32" }
    );
    assert.deepStrictEqual(out, { canFocus: false, type: null, url: null });
  });

  it("returns codex-thread target on non-win32 for a codex thread", () => {
    for (const platform of ["darwin", "linux", ""]) {
      const out = getSessionFocusTarget(
        {
          id: `codex:${VALID_UUID}`,
          agentId: "codex",
          codexOriginator: "Codex Desktop",
        },
        { osPlatform: platform }
      );
      assert.strictEqual(out.canFocus, true, `platform=${platform}`);
      assert.strictEqual(out.type, "codex-thread", `platform=${platform}`);
      assert.strictEqual(out.url, `codex://threads/${VALID_UUID}`);
    }
  });

  it("returns terminal target for non-codex session with sourcePid", () => {
    const out = getSessionFocusTarget({
      id: "abc",
      agentId: "claude",
      sourcePid: 999,
    });
    assert.deepStrictEqual(out, { canFocus: true, type: "terminal", url: null });
  });

  it("returns canFocus=false for session with no thread match and no sourcePid", () => {
    const out = getSessionFocusTarget({
      id: "abc",
      agentId: "claude",
    });
    assert.deepStrictEqual(out, { canFocus: false, type: null, url: null });
  });

  it("prefers focusHostPlatform over osPlatform when osPlatform is missing", () => {
    const out = getSessionFocusTarget(
      {
        id: `codex:${VALID_UUID}`,
        agentId: "codex",
        codexOriginator: "Codex Desktop",
        sourcePid: 1,
      },
      { focusHostPlatform: "WIN32" }
    );
    assert.strictEqual(out.canFocus, true);
    assert.strictEqual(out.type, "terminal");
  });

  it("treats options.platform case-insensitively", () => {
    const out = getSessionFocusTarget(
      {
        id: `codex:${VALID_UUID}`,
        agentId: "codex",
        codexOriginator: "Codex Desktop",
      },
      { osPlatform: "Darwin" }
    );
    assert.strictEqual(out.type, "codex-thread");
  });

  it("treats nullish / non-object options as empty platform", () => {
    // No osPlatform -> non-win32 path -> codex-thread
    const out = getSessionFocusTarget({
      id: `codex:${VALID_UUID}`,
      agentId: "codex",
      codexOriginator: "Codex Desktop",
    });
    assert.strictEqual(out.type, "codex-thread");
  });
});

// ── isFocusableLocalHudSession ──────────────────────────────────────────────

describe("session-focus.isFocusableLocalHudSession", () => {
  const baseEntry = {
    id: "abc",
    agentId: "claude",
    sourcePid: 1234,
    state: "working",
  };

  it("returns true for a focusable, non-headless, non-sleeping, local session", () => {
    assert.strictEqual(isFocusableLocalHudSession(baseEntry), true);
  });

  it("returns false when entry is nullish", () => {
    for (const v of [null, undefined, 0, "string"]) {
      assert.strictEqual(isFocusableLocalHudSession(v), false);
    }
  });

  it("returns false when the entry is not focusable (no sourcePid / no thread)", () => {
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      sourcePid: undefined,
    }), false);
  });

  it("returns false when entry.headless is true", () => {
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      headless: true,
    }), false);
  });

  it("treats missing headless flag as non-headless", () => {
    // No headless field => undefined => !undefined => true
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      headless: undefined,
    }), true);
  });

  it("returns false when entry.state is 'sleeping'", () => {
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      state: "sleeping",
    }), false);
  });

  it("returns false when entry.hiddenFromHud is true", () => {
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      hiddenFromHud: true,
    }), false);
  });

  it("returns false when entry.host is set (remote)", () => {
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      host: "remote",
    }), false);
  });

  it("uses the platform override to short-circuit hosted / webui sessions", () => {
    // host present => getSessionFocusTarget already returns canFocus=false
    assert.strictEqual(isFocusableLocalHudSession({
      ...baseEntry,
      host: "remote",
    }), false);
  });
});

// ── getFocusableLocalHudSessionIds ──────────────────────────────────────────

describe("session-focus.getFocusableLocalHudSessionIds", () => {
  it("returns [] for nullish / empty snapshot", () => {
    assert.deepStrictEqual(getFocusableLocalHudSessionIds(null), []);
    assert.deepStrictEqual(getFocusableLocalHudSessionIds(undefined), []);
    assert.deepStrictEqual(getFocusableLocalHudSessionIds({}), []);
  });

  it("returns [] when snapshot.sessions is not an array", () => {
    assert.deepStrictEqual(getFocusableLocalHudSessionIds({ sessions: null }), []);
    assert.deepStrictEqual(getFocusableLocalHudSessionIds({ sessions: "abc" }), []);
    assert.deepStrictEqual(getFocusableLocalHudSessionIds({ sessions: {} }), []);
  });

  it("returns the ids of focusable sessions in input order", () => {
    const out = getFocusableLocalHudSessionIds({
      sessions: [
        { id: "a", agentId: "claude", sourcePid: 1, state: "working" },
        { id: "b", agentId: "claude", sourcePid: 2, state: "sleeping" }, // skipped
        { id: "c", agentId: "claude", sourcePid: 3, state: "idle", headless: true }, // skipped
        { id: "d", agentId: "claude", sourcePid: 4, state: "working", hiddenFromHud: true }, // skipped
        { id: "e", agentId: "claude", sourcePid: 5, state: "thinking" },
      ],
    });
    assert.deepStrictEqual(out, ["a", "e"]);
  });

  it("returns [] when no session is focusable", () => {
    const out = getFocusableLocalHudSessionIds({
      sessions: [
        { id: "x", agentId: "claude", state: "sleeping" },
        { id: "y", agentId: "claude", state: "working", headless: true },
      ],
    });
    assert.deepStrictEqual(out, []);
  });

  it("passes options through to isFocusableLocalHudSession", () => {
    const codexThread = {
      id: `codex:${VALID_UUID}`,
      agentId: "codex",
      codexOriginator: "Codex Desktop",
      state: "working",
    };
    const outDarwin = getFocusableLocalHudSessionIds(
      { sessions: [codexThread] },
      { osPlatform: "darwin" }
    );
    assert.deepStrictEqual(outDarwin, [codexThread.id]);

    const outWin = getFocusableLocalHudSessionIds(
      { sessions: [codexThread] },
      { osPlatform: "win32" }
    );
    // codex thread on win32 requires sourcePid, which is missing -> not focusable
    assert.deepStrictEqual(outWin, []);
  });
});
