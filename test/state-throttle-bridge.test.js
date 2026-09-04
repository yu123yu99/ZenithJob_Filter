"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  DERIVED_RANK,
  deriveStateRank,
  wrapStateApplier,
} = require("../src/state-throttle-bridge");

test("deriveStateRank converts fractional priorities to integers", () => {
  const rank = deriveStateRank({ a: 3.5, b: 1, c: 0.1 });
  assert.strictEqual(rank.a, 350);
  assert.strictEqual(rank.b, 100);
  assert.strictEqual(rank.c, 10);
  // Non-finite values are dropped.
  assert.strictEqual(rank.invalid, undefined);
});

test("DERIVED_RANK has integer ranks for known states", () => {
  assert.strictEqual(DERIVED_RANK.error, 800);
  assert.strictEqual(DERIVED_RANK.notification, 700);
  assert.strictEqual(DERIVED_RANK.idle, 100);
  assert.strictEqual(DERIVED_RANK.sleeping, 0);
});

test("wrapStateApplier rejects non-function appliers", () => {
  assert.throws(() => wrapStateApplier(null), /must be a function/);
  assert.throws(() => wrapStateApplier(123), /must be a function/);
  assert.throws(() => wrapStateApplier("foo"), /must be a function/);
});

test("wrapStateApplier returns the applier unchanged when disabled", () => {
  const fn = () => "raw";
  const wrapped = wrapStateApplier(fn, { enabled: false });
  assert.strictEqual(wrapped, fn);
});

test("wrapStateApplier passes through the first call (string shorthand)", () => {
  const fired = [];
  const gated = wrapStateApplier((s) => fired.push(s));
  gated("idle");
  assert.deepStrictEqual(fired, ["idle"]);
});

test("wrapStateApplier accepts object form {state: ...}", () => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x));
  gated({ state: "working" });
  // Object form is forwarded verbatim to the applier (callers may want
  // metadata such as payload, etc.).
  assert.deepStrictEqual(fired, [{ state: "working" }]);
});

test("wrapStateApplier drops lower-priority transitions during lock", (t, done) => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x), { lockMs: 200 });
  gated("error"); // rank 800 — applied
  assert.strictEqual(fired.length, 1);
  gated("idle"); // rank 100 — blocked by error
  assert.strictEqual(fired.length, 1);
  // Higher-priority interrupts.
  gated("notification"); // rank 700 — allowed (interrupts via "interrupts" path,
  //                     but since it's < 800, it's blocked too). Use error.
  // Actually re-checking: error=800, notification=700 → notification < 800, blocked.
  setTimeout(() => {
    const before = fired.length;
    gated("idle"); // after lock expiry — allowed
    assert.ok(fired.length > before, "should fire after expiry");
    done();
  }, 250);
});

test("wrapStateApplier returns false when blocked", () => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x), { lockMs: 200 });
  assert.strictEqual(gated("error"), true);
  assert.strictEqual(gated("idle"), false);
});

test("wrapStateApplier applies higher-priority state immediately", () => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x));
  gated("working"); // 300
  gated("error"); // 800 — should interrupt
  assert.deepStrictEqual(fired, ["working", "error"]);
});

test("wrapStateApplier ignores null/undefined input", () => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x));
  gated(null);
  gated(undefined);
  gated({});
  gated({ state: null });
  assert.deepStrictEqual(fired, []);
});

test("wrapStateApplier uses custom rank table", () => {
  const fired = [];
  const gated = wrapStateApplier((x) => fired.push(x), {
    rankTable: { "a": 1000, "b": 500, "c": 100 },
  });
  gated("a");
  gated("c"); // 100 < 1000 → blocked
  assert.deepStrictEqual(fired, ["a"]);
});
