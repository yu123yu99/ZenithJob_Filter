"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  DEFAULT_FESTIVALS,
  activeFestivals,
  pickVariant,
  matchesRange,
} = require("../src/festival-swap");

test("matchesRange correctly identifies in-range dates", () => {
  assert.strictEqual(matchesRange(1, 30, { month: 1, day: 28 }, { month: 2, day: 6 }), true);
  assert.strictEqual(matchesRange(2, 3, { month: 1, day: 28 }, { month: 2, day: 6 }), true);
  assert.strictEqual(matchesRange(2, 7, { month: 1, day: 28 }, { month: 2, day: 6 }), false);
  assert.strictEqual(matchesRange(3, 1, { month: 1, day: 28 }, { month: 2, day: 6 }), false);
});

test("matchesRange handles year-wrapping ranges", () => {
  // Dec 30 → Jan 3
  assert.strictEqual(matchesRange(12, 31, { month: 12, day: 30 }, { month: 1, day: 3 }), true);
  assert.strictEqual(matchesRange(1, 2, { month: 12, day: 30 }, { month: 1, day: 3 }), true);
  assert.strictEqual(matchesRange(11, 15, { month: 12, day: 30 }, { month: 1, day: 3 }), false);
});

test("activeFestivals returns Halloween around Oct 31", () => {
  const d = new Date("2026-10-31T10:00:00");
  const found = activeFestivals(d);
  const ids = found.map((f) => f.id);
  assert.ok(ids.includes("halloween"), `expected halloween, got ${JSON.stringify(ids)}`);
});

test("activeFestivals returns Christmas around Dec 25", () => {
  const d = new Date("2026-12-25T10:00:00");
  const ids = activeFestivals(d).map((f) => f.id);
  assert.ok(ids.includes("xmas"), `expected xmas, got ${JSON.stringify(ids)}`);
});

test("activeFestivals returns New Year around Jan 1", () => {
  const d = new Date("2027-01-01T10:00:00");
  const ids = activeFestivals(d).map((f) => f.id);
  assert.ok(ids.includes("newyear"), `expected newyear, got ${JSON.stringify(ids)}`);
});

test("activeFestivals returns empty array on non-holiday", () => {
  const d = new Date("2026-04-15T10:00:00"); // ordinary spring day
  const found = activeFestivals(d);
  assert.deepStrictEqual(found, []);
});

test("activeFestivals respects priority ordering", () => {
  // Spring Festival and New Year can overlap (Dec 30 – Jan 3).
  const d = new Date("2027-01-01T10:00:00");
  const found = activeFestivals(d);
  if (found.length > 1) {
    assert.ok(found[0].priority >= found[1].priority,
      "first festival should have highest priority");
  }
});

test("pickVariant returns null when disabled", () => {
  const { variantId, festivalId } = pickVariant(
    { variants: [{ id: "lunar" }] },
    { enabled: false }
  );
  assert.strictEqual(variantId, null);
  assert.strictEqual(festivalId, null);
});

test("pickVariant returns null when no matching variant", () => {
  const { variantId, festivalId } = pickVariant(
    { variants: [{ id: "cozy" }] }, // no "lunar" or "spooky"
    { enabled: true }
  );
  assert.strictEqual(variantId, null);
  // festivalId is still populated because a holiday might be active.
  // today (2026-09-03) is not in any default festival range, so festivalId is null.
  assert.strictEqual(festivalId, null);
});

test("pickVariant returns matching variant when present", () => {
  const { variantId } = pickVariant(
    { variants: [{ id: "spooky", label: "Spooky" }] },
    { enabled: true },
    new Date("2026-10-31T10:00:00")
  );
  assert.strictEqual(variantId, "spooky");
});

test("pickVariant merges custom festivals with defaults", () => {
  const custom = [{
    id: "my-custom-day",
    label: "My Day",
    themeVariant: "lunar",
    start: { month: 6, day: 15 },
    end: { month: 6, day: 16 },
    priority: 6,
  }];
  const { variantId, festivalId } = pickVariant(
    { variants: [{ id: "lunar" }] },
    { enabled: true, customFestivals: custom },
    new Date("2026-06-15T10:00:00")
  );
  assert.strictEqual(variantId, "lunar");
  assert.strictEqual(festivalId, "my-custom-day");
});

test("DEFAULT_FESTIVALS has all expected holiday IDs", () => {
  const ids = new Set(DEFAULT_FESTIVALS.map((f) => f.id));
  assert.ok(ids.has("spring-festival"));
  assert.ok(ids.has("mid-autumn"));
  assert.ok(ids.has("halloween"));
  assert.ok(ids.has("xmas"));
  assert.ok(ids.has("newyear"));
});

test("activeFestivals handles null/undefined start/end", () => {
  assert.strictEqual(matchesRange(1, 1, null, { month: 1, day: 1 }), false);
  assert.strictEqual(matchesRange(1, 1, { month: 1, day: 1 }, null), false);
});
