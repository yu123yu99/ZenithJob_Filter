"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  HOOK_EVENT_RING_SIZE_PER_AGENT,
  createSingleRequestHookEventRecorder,
  recordHookEventInBuffer,
  getRecentHookEventsFromBuffer,
} = require("../src/server-hook-events");
const { DEFAULT_HOOK_AGENT_ID } = require("../src/server-agent-id");

// ── Constants ───────────────────────────────────────────────────────────────

describe("server-hook-events.HOOK_EVENT_RING_SIZE_PER_AGENT", () => {
  it("is documented as 50", () => {
    assert.strictEqual(HOOK_EVENT_RING_SIZE_PER_AGENT, 50);
  });
});

// ── recordHookEventInBuffer ─────────────────────────────────────────────────

describe("server-hook-events.recordHookEventInBuffer", () => {
  it("returns null when buffer is missing", () => {
    const out = recordHookEventInBuffer(null, { agent_id: "x" }, "state", "accepted");
    assert.strictEqual(out, null);
  });

  it("returns null for invalid route or outcome", () => {
    const buf = new Map();
    for (const route of ["", "unknown", null, undefined, 42]) {
      assert.strictEqual(
        recordHookEventInBuffer(buf, { agent_id: "x" }, route, "accepted"),
        null
      );
    }
    for (const outcome of ["", "unknown", "bogus", null]) {
      assert.strictEqual(
        recordHookEventInBuffer(buf, { agent_id: "x" }, "state", outcome),
        null
      );
    }
  });

  it("records an accepted state event under the agent id from data.agent_id", () => {
    const buf = new Map();
    const event = recordHookEventInBuffer(
      buf,
      { agent_id: "codex", event: "Working" },
      "state",
      "accepted"
    );
    assert.strictEqual(typeof event.timestamp, "number");
    assert.strictEqual(event.agentId, "codex");
    assert.strictEqual(event.eventType, "Working");
    assert.strictEqual(event.route, "state");
    assert.strictEqual(event.outcome, "accepted");
    assert.strictEqual(buf.get("codex").length, 1);
  });

  it("uses eventType 'PermissionRequest' for permission route regardless of data.event", () => {
    const buf = new Map();
    const event = recordHookEventInBuffer(
      buf,
      { agent_id: "codex", event: "Anything" },
      "permission",
      "accepted"
    );
    assert.strictEqual(event.eventType, "PermissionRequest");
    assert.strictEqual(event.route, "permission");
  });

  it("uses null eventType when state route has no string event field", () => {
    const buf = new Map();
    const event = recordHookEventInBuffer(
      buf,
      { agent_id: "codex" },
      "state",
      "accepted"
    );
    assert.strictEqual(event.eventType, null);
  });

  it("falls back to DEFAULT_HOOK_AGENT_ID when agent_id and hook_source are missing", () => {
    const buf = new Map();
    const event = recordHookEventInBuffer(buf, {}, "state", "accepted");
    assert.strictEqual(event.agentId, DEFAULT_HOOK_AGENT_ID);
  });

  it("honours options.now for the timestamp", () => {
    const buf = new Map();
    const event = recordHookEventInBuffer(
      buf,
      { agent_id: "codex", event: "Working" },
      "state",
      "accepted",
      { now: () => 12345 }
    );
    assert.strictEqual(event.timestamp, 12345);
  });

  it("trims the ring buffer to options.ringSize when over capacity", () => {
    const buf = new Map();
    const ringSize = 3;
    for (let i = 0; i < 10; i += 1) {
      recordHookEventInBuffer(
        buf,
        { agent_id: "codex", event: "Working" },
        "state",
        "accepted",
        { now: () => i, ringSize }
      );
    }
    const list = buf.get("codex");
    assert.strictEqual(list.length, ringSize);
    assert.strictEqual(list[0].timestamp, 7);
    assert.strictEqual(list[list.length - 1].timestamp, 9);
  });

  it("ignores non-positive or non-integer ringSize and falls back to HOOK_EVENT_RING_SIZE_PER_AGENT", () => {
    // Each call writes one event because ringSize is invalid -> default cap.
    const buf = new Map();
    for (const ringSize of [0, -1, 1.5, NaN, "string", null, undefined]) {
      recordHookEventInBuffer(
        buf,
        { agent_id: "codex", event: "Working" },
        "state",
        "accepted",
        { now: () => 1, ringSize }
      );
    }
    // 7 calls (one per ringSize value), all accepted via fallback cap.
    assert.strictEqual(buf.get("codex").length, 7);
  });

  it("appends events in order per agent", () => {
    const buf = new Map();
    for (let i = 0; i < 5; i += 1) {
      recordHookEventInBuffer(
        buf,
        { agent_id: "codex", event: "Working" },
        "state",
        "accepted",
        { now: () => i }
      );
    }
    const list = buf.get("codex");
    assert.deepStrictEqual(list.map((e) => e.timestamp), [0, 1, 2, 3, 4]);
  });

  it("isolates buffers per agent", () => {
    const buf = new Map();
    recordHookEventInBuffer(buf, { agent_id: "codex", event: "A" }, "state", "accepted");
    recordHookEventInBuffer(buf, { agent_id: "openclaw", event: "B" }, "state", "accepted");
    assert.strictEqual(buf.get("codex").length, 1);
    assert.strictEqual(buf.get("openclaw").length, 1);
    assert.strictEqual(buf.get("codex")[0].eventType, "A");
    assert.strictEqual(buf.get("openclaw")[0].eventType, "B");
  });

  it("returns null when an exception is thrown (defensive try/catch)", () => {
    // Force a failure by passing a non-Map buffer-like that throws on .get
    const evilBuffer = {
      get: () => { throw new Error("boom"); },
      set: () => { throw new Error("boom"); },
    };
    const out = recordHookEventInBuffer(evilBuffer, { agent_id: "x" }, "state", "accepted");
    assert.strictEqual(out, null);
  });
});

// ── getRecentHookEventsFromBuffer ───────────────────────────────────────────

describe("server-hook-events.getRecentHookEventsFromBuffer", () => {
  function seedBuffer() {
    const buf = new Map();
    recordHookEventInBuffer(buf, { agent_id: "codex", event: "A" }, "state", "accepted", { now: () => 1 });
    recordHookEventInBuffer(buf, { agent_id: "codex", event: "B" }, "state", "dropped-by-dnd", { now: () => 2 });
    recordHookEventInBuffer(buf, { agent_id: "openclaw", event: "C" }, "permission", "accepted", { now: () => 3 });
    return buf;
  }

  it("returns empty list when buffer is nullish", () => {
    assert.deepStrictEqual(getRecentHookEventsFromBuffer(null), []);
    assert.deepStrictEqual(getRecentHookEventsFromBuffer(undefined), []);
  });

  it("returns shallow copies of events sorted by timestamp ascending", () => {
    const buf = seedBuffer();
    const out = getRecentHookEventsFromBuffer(buf);
    assert.strictEqual(out.length, 3);
    assert.deepStrictEqual(out.map((e) => e.timestamp), [1, 2, 3]);
    // each map() entry is a fresh object, distinct from the buffer's storage
    assert.notStrictEqual(out[0], buf.get("codex")[0]);
    assert.notStrictEqual(out[1], buf.get("codex")[1]);
  });

  it("filters events older than options.since", () => {
    const out = getRecentHookEventsFromBuffer(seedBuffer(), { since: 2 });
    assert.strictEqual(out.length, 2);
    assert.deepStrictEqual(out.map((e) => e.timestamp), [2, 3]);
  });

  it("filters by options.agentId when provided", () => {
    const out = getRecentHookEventsFromBuffer(seedBuffer(), { agentId: "codex" });
    assert.strictEqual(out.length, 2);
    assert.ok(out.every((e) => e.agentId === "codex"));
  });

  it("combines agentId + since filters", () => {
    const out = getRecentHookEventsFromBuffer(seedBuffer(), {
      agentId: "codex",
      since: 2,
    });
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].timestamp, 2);
  });

  it("ignores invalid agentId types and falls back to all agents", () => {
    for (const bad of [42, null, undefined, {}, []]) {
      const out = getRecentHookEventsFromBuffer(seedBuffer(), { agentId: bad });
      assert.strictEqual(out.length, 3, `agentId=${JSON.stringify(bad)}`);
    }
  });

  it("ignores non-numeric since values", () => {
    for (const bad of [NaN, Infinity, -Infinity, "string", null]) {
      const out = getRecentHookEventsFromBuffer(seedBuffer(), { since: bad });
      assert.strictEqual(out.length, 3, `since=${JSON.stringify(bad)}`);
    }
  });

  it("treats non-array agent slots as empty (defensive)", () => {
    const buf = new Map();
    buf.set("codex", "not-an-array");
    buf.set("openclaw", null);
    const out = getRecentHookEventsFromBuffer(buf);
    assert.deepStrictEqual(out, []);
  });
});

// ── createSingleRequestHookEventRecorder ────────────────────────────────────

describe("server-hook-events.createSingleRequestHookEventRecorder", () => {
  it("returns a recorder with four shorthand methods", () => {
    const recorder = createSingleRequestHookEventRecorder(() => {}, {}, "state");
    assert.strictEqual(typeof recorder.record, "function");
    assert.strictEqual(typeof recorder.accepted, "function");
    assert.strictEqual(typeof recorder.droppedByDisabled, "function");
    assert.strictEqual(typeof recorder.droppedByDnd, "function");
    assert.strictEqual(typeof recorder.acceptedUnlessDnd, "function");
  });

  it("records exactly once even when shorthand methods are called many times", () => {
    let calls = 0;
    const recorder = createSingleRequestHookEventRecorder(() => calls++,
      { agent_id: "codex", event: "Working" }, "state");
    recorder.accepted();
    recorder.droppedByDnd();
    recorder.droppedByDisabled();
    recorder.accepted();
    assert.strictEqual(calls, 1);
  });

  it("passes data, route, and outcome to recordFn", () => {
    const seen = [];
    const recorder = createSingleRequestHookEventRecorder(
      (data, route, outcome) => seen.push({ data, route, outcome }),
      { agent_id: "codex", event: "Working" },
      "state"
    );
    recorder.accepted();
    assert.deepStrictEqual(seen, [
      { data: { agent_id: "codex", event: "Working" }, route: "state", outcome: "accepted" },
    ]);
  });

  it("uses the default route when shorthand is called without one", () => {
    let captured;
    const recorder = createSingleRequestHookEventRecorder(
      (_d, r) => { captured = r; },
      {},
      "permission"
    );
    recorder.accepted();
    assert.strictEqual(captured, "permission");
  });

  it("accepts an explicit route override on each shorthand call", () => {
    const seen = [];
    const recorder = createSingleRequestHookEventRecorder(
      (_d, r, o) => seen.push([r, o]),
      {},
      "state"
    );
    recorder.accepted("permission");
    assert.deepStrictEqual(seen, [["permission", "accepted"]]);
  });

  it("returns null and does NOT consume the single-flight slot on invalid route/outcome", () => {
    let calls = 0;
    const recorder = createSingleRequestHookEventRecorder(() => calls++,
      { agent_id: "codex" }, "state");

    // Invalid outcome
    assert.strictEqual(recorder.record("state", "bogus"), null);
    // Invalid route
    assert.strictEqual(recorder.record("bogus-route", "accepted"), null);

    // A valid subsequent call should still succeed.
    recorder.accepted();
    assert.strictEqual(calls, 1);
  });

  it("returns null when recordFn is not a function", () => {
    const recorder = createSingleRequestHookEventRecorder(null, {}, "state");
    assert.strictEqual(recorder.accepted(), null);
    assert.strictEqual(recorder.droppedByDnd(), null);
    assert.strictEqual(recorder.droppedByDisabled(), null);
    assert.strictEqual(recorder.acceptedUnlessDnd(true), null);
    assert.strictEqual(recorder.acceptedUnlessDnd(false), null);
  });

  it("acceptedUnlessDnd picks the right outcome based on the boolean", () => {
    // Single-flight means each recorder records exactly once; cover both
    // branches across two recorders.
    const seen1 = [];
    const seen2 = [];
    const rec1 = createSingleRequestHookEventRecorder(
      (_d, _r, o) => seen1.push(o),
      {},
      "state"
    );
    const rec2 = createSingleRequestHookEventRecorder(
      (_d, _r, o) => seen2.push(o),
      {},
      "state"
    );
    rec1.acceptedUnlessDnd(true);
    rec2.acceptedUnlessDnd(false);
    assert.deepStrictEqual(seen1, ["dropped-by-dnd"]);
    assert.deepStrictEqual(seen2, ["accepted"]);
  });

  it("acceptedUnlessDnd with true still consumes the single-flight slot", () => {
    let calls = 0;
    const rec = createSingleRequestHookEventRecorder(() => calls++,
      {}, "state");
    rec.acceptedUnlessDnd(true);
    rec.acceptedUnlessDnd(false); // already consumed -> no-op
    assert.strictEqual(calls, 1);
  });

  it("does not record anything when neither shorthand nor record are called", () => {
    let calls = 0;
    createSingleRequestHookEventRecorder(() => calls++, {}, "state");
    assert.strictEqual(calls, 0);
  });
});
