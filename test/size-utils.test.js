"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  getLaunchPixelSize,
  getLaunchSizingWorkArea,
  getProportionalBasePx,
  getProportionalPixelSize,
  getSavedPixelSize,
} = require("../src/size-utils");

// ── getProportionalBasePx ──────────────────────────────────────────────────

describe("size-utils.getProportionalBasePx", () => {
  it("returns the longer edge", () => {
    assert.strictEqual(getProportionalBasePx({ width: 1920, height: 1080 }), 1920);
    assert.strictEqual(getProportionalBasePx({ width: 800, height: 1200 }), 1200);
  });

  it("returns 0 for nullish / non-numeric workArea", () => {
    assert.strictEqual(getProportionalBasePx(null), 0);
    assert.strictEqual(getProportionalBasePx(undefined), 0);
    assert.strictEqual(getProportionalBasePx({}), 0);
  });

  it("returns 0 when both width and height are 0", () => {
    assert.strictEqual(getProportionalBasePx({ width: 0, height: 0 }), 0);
  });

  it("treats NaN / non-numeric width or height as 0", () => {
    assert.strictEqual(getProportionalBasePx({ width: NaN, height: 100 }), 100);
    assert.strictEqual(getProportionalBasePx({ width: 100, height: "abc" }), 100);
  });
});

// ── getProportionalPixelSize ────────────────────────────────────────────────

describe("size-utils.getProportionalPixelSize", () => {
  it("scales by ratio on a landscape display (no portrait boost)", () => {
    const wa = { width: 1920, height: 1080 };
    // base=1920, 10% -> 192
    const out = getProportionalPixelSize(10, wa);
    assert.deepStrictEqual(out, { width: 192, height: 192 });
  });

  it("applies portrait boost (1.6x) but caps at width * 0.6", () => {
    // Portrait: width=600, height=1200. base=1200, 10% -> 120.
    // Boost: 120 * 1.6 = 192.
    // Cap: 600 * 0.6 = 360 -> 192 < 360, so px = 192.
    const out = getProportionalPixelSize(10, { width: 600, height: 1200 });
    assert.deepStrictEqual(out, { width: 192, height: 192 });
  });

  it("caps portrait size at 60% of width", () => {
    // Portrait: width=200, height=2000. base=2000, 10% -> 200.
    // Boost: 200 * 1.6 = 320.
    // Cap: 200 * 0.6 = 120 -> px = 120 (clamped down to cap).
    const out = getProportionalPixelSize(10, { width: 200, height: 2000 });
    assert.deepStrictEqual(out, { width: 120, height: 120 });
  });

  it("does not apply portrait boost when height <= width", () => {
    const wa = { width: 1080, height: 1080 }; // square
    const out = getProportionalPixelSize(20, wa);
    // base=1080, 20% -> 216
    assert.deepStrictEqual(out, { width: 216, height: 216 });
  });

  it("skips portrait boost when width is 0", () => {
    const wa = { width: 0, height: 1080 };
    const out = getProportionalPixelSize(10, wa);
    // base=1080, 10% -> 108 (no boost because height>width but width=0)
    assert.deepStrictEqual(out, { width: 108, height: 108 });
  });

  it("falls back to ratio=10 when ratio is non-finite", () => {
    const out = getProportionalPixelSize(NaN, { width: 1000, height: 500 });
    // base=1000, 10% -> 100
    assert.deepStrictEqual(out, { width: 100, height: 100 });
    const out2 = getProportionalPixelSize(undefined, { width: 1000, height: 500 });
    assert.deepStrictEqual(out2, { width: 100, height: 100 });
    const out3 = getProportionalPixelSize(Infinity, { width: 1000, height: 500 });
    assert.deepStrictEqual(out3, { width: 100, height: 100 });
  });

  it("returns 0-sized output for nullish workArea", () => {
    const out = getProportionalPixelSize(10, null);
    assert.deepStrictEqual(out, { width: 0, height: 0 });
    const out2 = getProportionalPixelSize(10, undefined);
    assert.deepStrictEqual(out2, { width: 0, height: 0 });
  });

  it("rounds to integer pixels", () => {
    // 1920 * 7 / 100 = 134.4 -> 134
    const out = getProportionalPixelSize(7, { width: 1920, height: 1080 });
    assert.strictEqual(out.width, 134);
    assert.strictEqual(out.height, 134);
  });
});

// ── getSavedPixelSize ───────────────────────────────────────────────────────

describe("size-utils.getSavedPixelSize", () => {
  it("returns the saved dimensions when both are positive", () => {
    assert.deepStrictEqual(
      getSavedPixelSize({ savedPixelWidth: 100, savedPixelHeight: 80 }),
      { width: 100, height: 80 }
    );
  });

  it("rounds the dimensions", () => {
    assert.deepStrictEqual(
      getSavedPixelSize({ savedPixelWidth: 99.6, savedPixelHeight: 80.4 }),
      { width: 100, height: 80 }
    );
  });

  it("returns null when width or height is missing / non-positive / non-finite", () => {
    for (const w of [undefined, null, 0, -1, NaN, Infinity, "abc"]) {
      assert.strictEqual(
        getSavedPixelSize({ savedPixelWidth: w, savedPixelHeight: 100 }),
        null
      );
    }
    for (const h of [undefined, null, 0, -1, NaN, Infinity, "abc"]) {
      assert.strictEqual(
        getSavedPixelSize({ savedPixelWidth: 100, savedPixelHeight: h }),
        null
      );
    }
  });

  it("returns null when prefs is nullish", () => {
    assert.strictEqual(getSavedPixelSize(null), null);
    assert.strictEqual(getSavedPixelSize(undefined), null);
    assert.strictEqual(getSavedPixelSize({}), null);
  });
});

// ── getLaunchPixelSize ──────────────────────────────────────────────────────

describe("size-utils.getLaunchPixelSize", () => {
  const fallback = { width: 96, height: 96 };

  it("returns the fallback size when prefs is nullish", () => {
    assert.strictEqual(getLaunchPixelSize(null, fallback), fallback);
    assert.strictEqual(getLaunchPixelSize(undefined, fallback), fallback);
  });

  it("returns the fallback when fallbackSize is missing", () => {
    assert.strictEqual(getLaunchPixelSize({ keepSizeAcrossDisplays: true, size: "P:50" }, null), null);
  });

  it("returns the fallback when keepSizeAcrossDisplays is false", () => {
    const out = getLaunchPixelSize({
      keepSizeAcrossDisplays: false,
      size: "P:50",
      savedPixelWidth: 50,
      savedPixelHeight: 50,
    }, fallback);
    assert.strictEqual(out, fallback);
  });

  it("returns the fallback when size does not start with 'P:'", () => {
    const out = getLaunchPixelSize({
      keepSizeAcrossDisplays: true,
      size: "M:50",
      savedPixelWidth: 50,
      savedPixelHeight: 50,
    }, fallback);
    assert.strictEqual(out, fallback);
  });

  it("returns the fallback when size is missing or non-string", () => {
    for (const size of [undefined, null, 42, [], {}]) {
      const out = getLaunchPixelSize({
        keepSizeAcrossDisplays: true,
        size,
        savedPixelWidth: 50,
        savedPixelHeight: 50,
      }, fallback);
      assert.strictEqual(out, fallback, `size=${JSON.stringify(size)}`);
    }
  });

  it("returns the saved pixel size when all conditions are met", () => {
    const out = getLaunchPixelSize({
      keepSizeAcrossDisplays: true,
      size: "P:50",
      savedPixelWidth: 128,
      savedPixelHeight: 96,
    }, fallback);
    assert.deepStrictEqual(out, { width: 128, height: 96 });
  });

  it("falls back to fallbackSize when saved pixel dimensions are invalid", () => {
    const out = getLaunchPixelSize({
      keepSizeAcrossDisplays: true,
      size: "P:50",
      savedPixelWidth: 0,
      savedPixelHeight: 0,
    }, fallback);
    assert.strictEqual(out, fallback);
  });
});

// ── getLaunchSizingWorkArea ─────────────────────────────────────────────────

describe("size-utils.getLaunchSizingWorkArea", () => {
  it("returns fallback when prefs is nullish or findNearestWorkArea is not a function", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    assert.strictEqual(getLaunchSizingWorkArea(null, fallback, () => null), fallback);
    assert.strictEqual(getLaunchSizingWorkArea(undefined, fallback, () => null), fallback);
    assert.strictEqual(
      getLaunchSizingWorkArea({ positionSaved: true, x: 100, y: 100 }, fallback, null),
      fallback
    );
  });

  it("uses the saved position when positionSaved=true and coords are finite", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    const nearest = { x: 100, y: 100, width: 1920, height: 1080 };
    const find = (x, y) => { assert.strictEqual(x, 101); assert.strictEqual(y, 101); return nearest; };
    const out = getLaunchSizingWorkArea({ positionSaved: true, x: 100, y: 100 }, fallback, find);
    assert.strictEqual(out, nearest);
  });

  it("falls back to preMiniX/preMiniY when positionSaved is false but miniMode is true", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    const nearest = { x: 500, y: 500, width: 1920, height: 1080 };
    const out = getLaunchSizingWorkArea(
      { positionSaved: false, miniMode: true, preMiniX: 200, preMiniY: 200 },
      fallback,
      (x, y) => { assert.strictEqual(x, 201); return nearest; }
    );
    assert.strictEqual(out, nearest);
  });

  it("prefers positionSaved over miniMode when both are set", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    const find = (x) => {
      if (x === 11) return { tag: "saved" };
      if (x === 201) return { tag: "mini" };
      return null;
    };
    const out = getLaunchSizingWorkArea({
      positionSaved: true, x: 10, y: 10,
      miniMode: true, preMiniX: 200, preMiniY: 200,
    }, fallback, find);
    assert.deepStrictEqual(out, { tag: "saved" });
  });

  it("skips candidates with non-finite coordinates and tries the next", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    const nearest = { tag: "found" };
    const out = getLaunchSizingWorkArea({
      positionSaved: true, x: NaN, y: 10,
      miniMode: true, preMiniX: 50, preMiniY: 50,
    }, fallback, (x) => (x === 51 ? nearest : null));
    assert.strictEqual(out, nearest);
  });

  it("returns null from findNearestWorkArea and falls back to fallbackWorkArea", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    const out = getLaunchSizingWorkArea(
      { positionSaved: true, x: 100, y: 100 },
      fallback,
      () => null
    );
    assert.strictEqual(out, fallback);
  });

  it("returns fallback when no candidate is usable (no positionSaved, no miniMode)", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    let findCalled = false;
    const out = getLaunchSizingWorkArea(
      { positionSaved: false, miniMode: false },
      fallback,
      () => { findCalled = true; return null; }
    );
    assert.strictEqual(out, fallback);
    assert.strictEqual(findCalled, false);
  });

  it("skips miniMode candidate when miniMode is false", () => {
    const fallback = { x: 0, y: 0, width: 800, height: 600 };
    let findCalled = false;
    const out = getLaunchSizingWorkArea(
      { positionSaved: false, miniMode: false, preMiniX: 50, preMiniY: 50 },
      fallback,
      () => { findCalled = true; return null; }
    );
    assert.strictEqual(out, fallback);
    assert.strictEqual(findCalled, false);
  });
});
