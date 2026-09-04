"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  buildStateBindings,
  pickStateFile,
  hasOwnVisualFiles,
  resolveVisualBinding,
  countActiveSessionsByStates,
  selectTieredStateFile,
  getWorkingSvg,
  getJugglingSvg,
  getWinningSessionDisplayHint,
  getSvgOverride,
} = require("../src/state-visual-resolver");

// ── buildStateBindings ───────────────────────────────────────────────────────

describe("state-visual-resolver.buildStateBindings", () => {
  it("returns an empty object for a nullish theme", () => {
    assert.deepStrictEqual(buildStateBindings(null), {});
    assert.deepStrictEqual(buildStateBindings(undefined), {});
  });

  it("normalises _stateBindings into { files, fallbackTo } shape", () => {
    const out = buildStateBindings({
      _stateBindings: {
        working: { files: ["a.svg", "b.svg"], fallbackTo: "idle" },
        error: { files: "not-an-array", fallbackTo: "" },
      },
    });
    assert.deepStrictEqual(out.working.files, ["a.svg", "b.svg"]);
    assert.strictEqual(out.working.fallbackTo, "idle");
    assert.deepStrictEqual(out.error.files, []);
    assert.strictEqual(out.error.fallbackTo, null);
  });

  it("falls back to top-level theme.states when _stateBindings is missing", () => {
    const out = buildStateBindings({
      states: { working: ["w.svg"], thinking: ["t.svg"] },
    });
    assert.deepStrictEqual(out.working.files, ["w.svg"]);
    assert.strictEqual(out.working.fallbackTo, null);
    assert.deepStrictEqual(out.thinking.files, ["t.svg"]);
  });

  it("fills empty _stateBindings entries from theme.states", () => {
    const out = buildStateBindings({
      _stateBindings: { working: { files: [], fallbackTo: null } },
      states: { working: ["w.svg"] },
    });
    assert.deepStrictEqual(out.working.files, ["w.svg"]);
  });

  it("keeps existing _stateBindings files (theme.states only fills empty)", () => {
    const out = buildStateBindings({
      _stateBindings: { working: { files: ["explicit.svg"], fallbackTo: null } },
      states: { working: ["w.svg"] },
    });
    assert.deepStrictEqual(out.working.files, ["explicit.svg"]);
  });

  it("treats non-array theme.states entries as empty files", () => {
    const out = buildStateBindings({
      states: { working: "not-an-array" },
    });
    assert.deepStrictEqual(out.working.files, []);
  });

  it("overrides with miniMode.states last (no merge, just overwrite)", () => {
    const out = buildStateBindings({
      states: { working: ["full.svg"] },
      miniMode: { states: { working: ["mini.svg"] } },
    });
    assert.deepStrictEqual(out.working.files, ["mini.svg"]);
    assert.strictEqual(out.working.fallbackTo, null);
  });
});

// ── pickStateFile ────────────────────────────────────────────────────────────

describe("state-visual-resolver.pickStateFile", () => {
  it("returns null for empty / non-array input", () => {
    assert.strictEqual(pickStateFile([]), null);
    assert.strictEqual(pickStateFile(null), null);
    assert.strictEqual(pickStateFile(undefined), null);
  });

  it("returns the only element when length is 1 (deterministic via stub random)", () => {
    assert.strictEqual(pickStateFile(["only.svg"], () => 0.5), "only.svg");
  });

  it("uses Math.floor(random * length) for the index", () => {
    // random=0.99 with length 3 -> floor(2.97)=2 -> files[2]
    assert.strictEqual(pickStateFile(["a", "b", "c"], () => 0.99), "c");
    // random=0.0 -> floor(0) -> files[0]
    assert.strictEqual(pickStateFile(["a", "b", "c"], () => 0.0), "a");
    // random just under 0.5 -> floor(1.49)=1 -> files[1]
    assert.strictEqual(pickStateFile(["a", "b", "c"], () => 0.499), "b");
  });

  it("falls back to Math.random when randomFn is not a function", () => {
    const files = ["a", "b", "c"];
    const picked = pickStateFile(files, "not-a-fn");
    assert.ok(files.includes(picked));
  });
});

// ── hasOwnVisualFiles ────────────────────────────────────────────────────────

describe("state-visual-resolver.hasOwnVisualFiles", () => {
  it("returns true only when the state entry has a non-empty files array", () => {
    const bindings = {
      working: { files: ["a.svg"], fallbackTo: null },
      empty: { files: [], fallbackTo: null },
      mixed: { files: ["a", "b"], fallbackTo: "idle" },
    };
    assert.strictEqual(hasOwnVisualFiles(bindings, "working"), true);
    assert.strictEqual(hasOwnVisualFiles(bindings, "empty"), false);
    assert.strictEqual(hasOwnVisualFiles(bindings, "missing"), false);
    assert.strictEqual(hasOwnVisualFiles(bindings, "mixed"), true);
  });

  it("treats non-array files as no-files", () => {
    const bindings = { working: { files: "string-not-array", fallbackTo: null } };
    assert.strictEqual(hasOwnVisualFiles(bindings, "working"), false);
  });
});

// ── resolveVisualBinding ─────────────────────────────────────────────────────

describe("state-visual-resolver.resolveVisualBinding", () => {
  const bindings = {
    working: { files: ["working.svg"], fallbackTo: null },
    idle: { files: ["idle.svg"], fallbackTo: null },
    error: { files: [], fallbackTo: "working" },
    thinking: { files: ["thinking.svg"], fallbackTo: null },
  };

  it("returns a file directly when state has its own files", () => {
    assert.strictEqual(
      resolveVisualBinding("working", bindings),
      "working.svg"
    );
  });

  it("falls back to 'working' for hyperactive / coding / thoughtful aliases", () => {
    assert.strictEqual(
      resolveVisualBinding("hyperactive", bindings),
      "working.svg"
    );
    assert.strictEqual(
      resolveVisualBinding("coding", bindings),
      "working.svg"
    );
    assert.strictEqual(
      resolveVisualBinding("thoughtful", bindings),
      "thinking.svg"
    );
  });

  it("does not alias when the alias state has its own files", () => {
    const b = {
      ...bindings,
      hyperactive: { files: ["hyper.svg"], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("hyperactive", b),
      "hyper.svg"
    );
  });

  it("follows fallbackTo chain when state has no files and is in VISUAL_FALLBACK_STATES", () => {
    assert.strictEqual(
      resolveVisualBinding("error", bindings),
      "working.svg"
    );
  });

  it("stops at the first state with files in the chain", () => {
    const b = {
      sleeping: { files: [], fallbackTo: "dozing" },
      dozing: { files: ["dozing.svg"], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("sleeping", b),
      "dozing.svg"
    );
  });

  it("falls back to 'idle' when the chain has no files", () => {
    const b = {
      error: { files: [], fallbackTo: "attention" },
      attention: { files: [], fallbackTo: "working" },
      working: { files: [], fallbackTo: null },
      idle: { files: ["idle.svg"], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("error", b),
      "idle.svg"
    );
  });

  it("returns null when neither chain nor idle has files", () => {
    const b = { error: { files: [], fallbackTo: null } };
    assert.strictEqual(
      resolveVisualBinding("error", b),
      null
    );
  });

  it("breaks on a fallbackTo cycle", () => {
    const b = {
      sleeping: { files: [], fallbackTo: "dozing" },
      dozing: { files: [], fallbackTo: "sleeping" },
      idle: { files: ["idle.svg"], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("sleeping", b),
      "idle.svg"
    );
  });

  it("falls back to 'idle' even when the requested state is outside VISUAL_FALLBACK_STATES", () => {
    // The idle fallback runs after the chain loop regardless of why the
    // loop exited — so even if the state itself isn't in VISUAL_FALLBACK_STATES,
    // an idle entry in the bindings still wins.
    const b = {
      working: { files: [], fallbackTo: "idle" },
      idle: { files: ["idle.svg"], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("working", b),
      "idle.svg"
    );
  });

  it("returns null when idle also has no files and chain dead-ended", () => {
    const b = {
      working: { files: [], fallbackTo: "idle" },
      idle: { files: [], fallbackTo: null },
    };
    assert.strictEqual(
      resolveVisualBinding("working", b),
      null
    );
  });

  it("uses the injected pickStateFile from options", () => {
    assert.strictEqual(
      resolveVisualBinding("working", bindings, {
        pickStateFile: () => "custom-pick.svg",
      }),
      "custom-pick.svg"
    );
  });
});

// ── countActiveSessionsByStates ──────────────────────────────────────────────

describe("state-visual-resolver.countActiveSessionsByStates", () => {
  it("returns 0 for null/undefined inputs", () => {
    assert.strictEqual(countActiveSessionsByStates(null, new Set(["x"])), 0);
    assert.strictEqual(countActiveSessionsByStates(undefined, new Set(["x"])), 0);
  });

  it("counts non-headless sessions whose state is in the set", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false }],
      ["b", { state: "thinking", headless: false }],
      ["c", { state: "working", headless: true }],
      ["d", { state: "idle", headless: false }],
      ["e", { state: "juggling", headless: false }],
    ]);
    const states = new Set(["working", "thinking"]);
    assert.strictEqual(countActiveSessionsByStates(sessions, states), 2);
  });

  it("treats missing headless flag as non-headless", () => {
    const sessions = new Map([
      ["a", { state: "working" }],
    ]);
    assert.strictEqual(countActiveSessionsByStates(sessions, new Set(["working"])), 1);
  });

  it("ignores sessions whose state is not in the set", () => {
    const sessions = new Map([
      ["a", { state: "idle", headless: false }],
      ["b", { state: "sleeping", headless: false }],
    ]);
    assert.strictEqual(countActiveSessionsByStates(sessions, new Set(["working"])), 0);
  });
});

// ── selectTieredStateFile ────────────────────────────────────────────────────

describe("state-visual-resolver.selectTieredStateFile", () => {
  it("returns the FIRST tier whose minSessions threshold is met (first-match wins)", () => {
    // Implementation picks the first tier where count >= minSessions;
    // it does NOT pick the highest matching tier.
    const tiers = [
      { minSessions: 2, file: "t1.svg" },
      { minSessions: 5, file: "t2.svg" },
      { minSessions: 10, file: "t3.svg" },
    ];
    assert.strictEqual(selectTieredStateFile(tiers, 1, "fb.svg"), "fb.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 2, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 4, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 5, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 10, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 99, "fb.svg"), "t1.svg");
  });

  it("documents the expected caller convention: order tiers most-specific-first", () => {
    // The first-match-wins behaviour means callers must order tiers
    // with the lowest minSessions first (most inclusive) for the tier
    // list to act as an escalating priority queue. With tiers ordered
    // 1/5/10, count=5 hits tier[0] (5 >= 1) and never reaches tier[1].
    const tiers = [
      { minSessions: 1, file: "t1.svg" },
      { minSessions: 5, file: "t2.svg" },
      { minSessions: 10, file: "t3.svg" },
    ];
    assert.strictEqual(selectTieredStateFile(tiers, 1, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 4, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 5, "fb.svg"), "t1.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 10, "fb.svg"), "t1.svg");
  });

  it("reaches later tiers when earlier ones do not match", () => {
    // First tier doesn't match -> later tiers get a chance.
    const tiers = [
      { minSessions: 10, file: "t1.svg" },
      { minSessions: 5, file: "t2.svg" },
      { minSessions: 1, file: "t3.svg" },
    ];
    assert.strictEqual(selectTieredStateFile(tiers, 0, "fb.svg"), "fb.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 1, "fb.svg"), "t3.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 5, "fb.svg"), "t2.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 9, "fb.svg"), "t2.svg");
    assert.strictEqual(selectTieredStateFile(tiers, 10, "fb.svg"), "t1.svg");
  });
});

// ── getWorkingSvg / getJugglingSvg ───────────────────────────────────────────

describe("state-visual-resolver.getWorkingSvg", () => {
  it("returns the first working SVG when no session is active", () => {
    const stateSvgs = {
      working: ["default-working.svg", "alt.svg"],
      juggling: ["juggling.svg"],
    };
    assert.strictEqual(
      getWorkingSvg({ sessions: new Map(), stateSvgs }),
      "default-working.svg"
    );
  });

  it("uses the first matching tier when there are active sessions", () => {
    const stateSvgs = { working: ["default.svg"], juggling: ["j.svg"] };
    const theme = {
      workingTiers: [
        { minSessions: 2, file: "tier-2.svg" },
        { minSessions: 5, file: "tier-5.svg" },
      ],
    };
    const sessions = new Map([
      ["a", { state: "working", headless: false }],
      ["b", { state: "thinking", headless: false }],
      ["c", { state: "juggling", headless: false }],
    ]);
    assert.strictEqual(
      getWorkingSvg({ sessions, stateSvgs, theme }),
      "tier-2.svg"
    );
  });
});

describe("state-visual-resolver.getJugglingSvg", () => {
  it("returns the juggling tier file when active juggling sessions hit the threshold", () => {
    const stateSvgs = { juggling: ["default-juggling.svg"] };
    const theme = {
      jugglingTiers: [{ minSessions: 2, file: "many-juggling.svg" }],
    };
    const sessions = new Map([
      ["a", { state: "juggling", headless: false }],
      ["b", { state: "juggling", headless: false }],
    ]);
    assert.strictEqual(
      getJugglingSvg({ sessions, stateSvgs, theme }),
      "many-juggling.svg"
    );
  });

  it("falls back to stateSvgs.juggling[0] when below threshold", () => {
    const stateSvgs = { juggling: ["default-juggling.svg"] };
    const theme = {
      jugglingTiers: [{ minSessions: 5, file: "many-juggling.svg" }],
    };
    const sessions = new Map([
      ["a", { state: "juggling", headless: false }],
    ]);
    assert.strictEqual(
      getJugglingSvg({ sessions, stateSvgs, theme }),
      "default-juggling.svg"
    );
  });
});

// ── getWinningSessionDisplayHint ─────────────────────────────────────────────

describe("state-visual-resolver.getWinningSessionDisplayHint", () => {
  it("returns null for empty / nullish sessions", () => {
    assert.strictEqual(
      getWinningSessionDisplayHint(null, "working", { foo: "bar.svg" }),
      null
    );
    assert.strictEqual(
      getWinningSessionDisplayHint(new Map(), "working", { foo: "bar.svg" }),
      null
    );
  });

  it("returns null when the winning session has no displayHint", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false, updatedAt: 100 }],
    ]);
    assert.strictEqual(
      getWinningSessionDisplayHint(sessions, "working", { foo: "bar.svg" }),
      null
    );
  });

  it("maps the winning session's displayHint through displayHintMap", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false, updatedAt: 100, displayHint: "focus" }],
      ["b", { state: "working", headless: true, updatedAt: 200, displayHint: "should-ignore" }],
    ]);
    assert.strictEqual(
      getWinningSessionDisplayHint(sessions, "working", { focus: "focus.svg" }),
      "focus.svg"
    );
  });

  it("ignores sessions whose state does not match the target", () => {
    const sessions = new Map([
      ["a", { state: "thinking", headless: false, updatedAt: 100, displayHint: "focus" }],
    ]);
    assert.strictEqual(
      getWinningSessionDisplayHint(sessions, "working", { focus: "focus.svg" }),
      null
    );
  });

  it("uses the most recently updated matching session", () => {
    const sessions = new Map([
      ["old", { state: "working", headless: false, updatedAt: 100, displayHint: "old-hint" }],
      ["new", { state: "working", headless: false, updatedAt: 200, displayHint: "new-hint" }],
    ]);
    assert.strictEqual(
      getWinningSessionDisplayHint(sessions, "working", {
        "old-hint": "old.svg",
        "new-hint": "new.svg",
      }),
      "new.svg"
    );
  });

  it("returns null when displayHint is not present in displayHintMap", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false, updatedAt: 100, displayHint: "unknown" }],
    ]);
    assert.strictEqual(
      getWinningSessionDisplayHint(sessions, "working", { focus: "focus.svg" }),
      null
    );
  });
});

// ── getSvgOverride ───────────────────────────────────────────────────────────

describe("state-visual-resolver.getSvgOverride", () => {
  const stateSvgs = {
    working: ["working.svg"],
    juggling: ["juggling.svg"],
    thinking: ["thinking.svg"],
  };

  it("returns updateVisualSvgOverride when state matches updateVisualState", () => {
    assert.strictEqual(
      getSvgOverride("working", {
        updateVisualState: "working",
        updateVisualSvgOverride: "update.svg",
        stateSvgs,
      }),
      "update.svg"
    );
  });

  it("does NOT apply update override when state differs from updateVisualState", () => {
    assert.strictEqual(
      getSvgOverride("idle", {
        updateVisualState: "working",
        updateVisualSvgOverride: "update.svg",
        idleFollowSvg: "idle.svg",
        stateSvgs,
      }),
      "idle.svg"
    );
  });

  it("returns idleFollowSvg for the idle state", () => {
    assert.strictEqual(
      getSvgOverride("idle", { idleFollowSvg: "idle.svg" }),
      "idle.svg"
    );
  });

  it("returns working display hint when one matches", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false, updatedAt: 100, displayHint: "focus" }],
    ]);
    assert.strictEqual(
      getSvgOverride("working", {
        sessions,
        displayHintMap: { focus: "focus.svg" },
        stateSvgs,
      }),
      "focus.svg"
    );
  });

  it("returns the working tier when no display hint matches", () => {
    const sessions = new Map([
      ["a", { state: "working", headless: false }],
      ["b", { state: "working", headless: false }],
    ]);
    assert.strictEqual(
      getSvgOverride("working", {
        sessions,
        stateSvgs,
        theme: { workingTiers: [{ minSessions: 2, file: "tier-2.svg" }] },
      }),
      "tier-2.svg"
    );
  });

  it("returns juggling tier when juggling has enough active sessions", () => {
    const sessions = new Map([
      ["a", { state: "juggling", headless: false }],
      ["b", { state: "juggling", headless: false }],
    ]);
    assert.strictEqual(
      getSvgOverride("juggling", {
        sessions,
        stateSvgs,
        theme: { jugglingTiers: [{ minSessions: 2, file: "many-juggling.svg" }] },
      }),
      "many-juggling.svg"
    );
  });

  it("returns thinking SVG by default (no display hint path)", () => {
    assert.strictEqual(
      getSvgOverride("thinking", { sessions: new Map(), stateSvgs }),
      "thinking.svg"
    );
  });

  it("returns null for unrelated states", () => {
    assert.strictEqual(
      getSvgOverride("error", { sessions: new Map(), stateSvgs }),
      null
    );
  });
});
