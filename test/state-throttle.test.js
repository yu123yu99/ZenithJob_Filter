"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  throttleEvents,
  debounceEvents,
  priorityGate,
  rankOf,
  STATE_RANK,
  DEFAULT_THROTTLE_MS,
} = require("../src/state-throttle");

test("throttleEvents fires immediately on first call", (t, done) => {
  let count = 0;
  const throttled = throttleEvents((x) => { count++; }, 80);
  throttled("first");
  setTimeout(() => {
    // first call fired immediately.
    assert.ok(count >= 1);
    done();
  }, 10);
});

test("throttleEvents groups bursts and fires once per interval", (t, done) => {
  let last = null;
  const throttled = throttleEvents((x) => { last = x; }, 80);
  for (let i = 0; i < 20; i++) throttled(i);
  setTimeout(() => {
    assert.strictEqual(last, 19); // last value survives
    done();
  }, 150);
});

test("debounceEvents only fires after silence", (t, done) => {
  let count = 0;
  const debounced = debounceEvents((x) => { count++; }, 40);
  debounced(1); debounced(2); debounced(3);
  setTimeout(() => {
    // fired once after the burst settled
    assert.strictEqual(count, 1);
    done();
  }, 80);
});

test("debounceEvents does not fire if called again within window", (t, done) => {
  let count = 0;
  const debounced = debounceEvents((x) => { count++; }, 60);
  debounced(1);
  setTimeout(() => { debounced(2); }, 30);
  setTimeout(() => { debounced(3); }, 55);
  setTimeout(() => {
    assert.strictEqual(count, 1); // only the final settle fires
    done();
  }, 130);
});

test("priorityGate lets higher priority interrupt lower", () => {
  const fired = [];
  const applier = (x) => fired.push(x);
  const gate = priorityGate(applier, { lockMs: 200 });

  gate("thinking"); // rank 2
  const blocked = gate("sleeping"); // rank 0 — blocked
  assert.strictEqual(blocked, false);
  const allowed = gate("error"); // rank 8 — wins
  assert.strictEqual(allowed, true);
  assert.deepStrictEqual(fired, ["thinking", "error"]);
});

test("priorityGate lets equal-or-higher through after expiry", (t, done) => {
  const applier = (x) => {};
  const gate = priorityGate(applier, { lockMs: 50 });
  gate("working"); // rank 3
  const blocked = gate("idle"); // rank 1 — blocked
  assert.strictEqual(blocked, false);
  setTimeout(() => {
    const after = gate("idle"); // expired — allowed
    assert.strictEqual(after, true);
    done();
  }, 70);
});

test("rankOf returns correct numeric priorities", () => {
  assert.ok(rankOf("error") > rankOf("notification"));
  assert.ok(rankOf("notification") > rankOf("sweeping"));
  assert.ok(rankOf("sweeping") > rankOf("idle"));
  assert.ok(rankOf("sleeping") < rankOf("thinking"));
  assert.strictEqual(rankOf("banana"), 1); // default
});

test("STATE_RANK is a stable map", () => {
  assert.strictEqual(STATE_RANK.error, 8);
  assert.strictEqual(STATE_RANK.sleeping, 0);
  assert.ok(Object.keys(STATE_RANK).length >= 8);
});

test("DEFAULT_THROTTLE_MS is a reasonable number", () => {
  assert.strictEqual(typeof DEFAULT_THROTTLE_MS, "number");
  assert.ok(DEFAULT_THROTTLE_MS >= 50 && DEFAULT_THROTTLE_MS <= 500);
});

test("priorityGate object shorthand — string state name", () => {
  const fired = [];
  const gate = priorityGate((x) => fired.push(x));
  gate("working");
  gate("idle");
  // idle (rank 1) blocked by working (rank 3)
  assert.deepStrictEqual(fired, ["working"]);
});
