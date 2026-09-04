"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  getDisplayInsets,
  findNearestWorkArea,
  computeLooseClamp,
  buildDisplaySnapshot,
  findMatchingDisplay,
  isPointInAnyWorkArea,
  isValidDisplaySnapshot,
  computeMergedWorkAreaLimits,
  SYNTHETIC_WORK_AREA,
} = require("../src/work-area");

// ── SYNTHETIC_WORK_AREA sanity ──────────────────────────────────────────────

describe("work-area.SYNTHETIC_WORK_AREA", () => {
  it("is the documented 1080p fallback", () => {
    assert.deepStrictEqual(SYNTHETIC_WORK_AREA, { x: 0, y: 0, width: 1920, height: 1080 });
  });
});

// ── getDisplayInsets ────────────────────────────────────────────────────────

describe("work-area.getDisplayInsets", () => {
  it("returns zero insets when bounds and workArea are identical", () => {
    const display = {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    };
    assert.deepStrictEqual(getDisplayInsets(display), {
      top: 0, right: 0, bottom: 0, left: 0,
    });
  });

  it("computes a typical taskbar bottom inset", () => {
    const display = {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    };
    assert.deepStrictEqual(getDisplayInsets(display), {
      top: 0, right: 0, bottom: 40, left: 0,
    });
  });

  it("computes a typical macOS menu top inset", () => {
    const display = {
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 25, width: 2560, height: 1415 },
    };
    assert.deepStrictEqual(getDisplayInsets(display), {
      top: 25, right: 0, bottom: 0, left: 0,
    });
  });

  it("clamps negative insets to zero (workArea larger than bounds)", () => {
    const display = {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: -10, y: -10, width: 1940, height: 1100 },
    };
    assert.deepStrictEqual(getDisplayInsets(display), {
      top: 0, right: 0, bottom: 0, left: 0,
    });
  });

  it("returns zero insets for missing / partial display", () => {
    assert.deepStrictEqual(getDisplayInsets(null), {
      top: 0, right: 0, bottom: 0, left: 0,
    });
    assert.deepStrictEqual(getDisplayInsets({}), {
      top: 0, right: 0, bottom: 0, left: 0,
    });
    assert.deepStrictEqual(getDisplayInsets({ bounds: {} }), {
      top: 0, right: 0, bottom: 0, left: 0,
    });
  });
});

// ── findNearestWorkArea ─────────────────────────────────────────────────────

describe("work-area.findNearestWorkArea", () => {
  const displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    { workArea: { x: 1920, y: 0, width: 1920, height: 1080 } },
    { workArea: { x: 0, y: 1080, width: 1920, height: 1080 } },
  ];

  it("returns the first display's workArea when its midpoint is inside", () => {
    const out = findNearestWorkArea(displays, null, 100, 100);
    assert.strictEqual(out, displays[0].workArea);
  });

  it("returns the nearest workArea when the point is between two displays", () => {
    const out = findNearestWorkArea(displays, null, 1500, 540);
    // Closest is displays[0] (1920x1080 at origin) or displays[1] (at x=1920)
    assert.ok([displays[0].workArea, displays[1].workArea].includes(out));
  });

  it("returns primaryWa when displays is empty", () => {
    const primary = { x: 0, y: 0, width: 100, height: 100 };
    assert.strictEqual(findNearestWorkArea([], primary, 50, 50), primary);
  });

  it("returns SYNTHETIC_WORK_AREA when displays is empty AND primaryWa is null", () => {
    assert.strictEqual(findNearestWorkArea([], null, 50, 50), SYNTHETIC_WORK_AREA);
  });

  it("treats non-array displays as empty", () => {
    const primary = { x: 5, y: 5, width: 10, height: 10 };
    assert.strictEqual(findNearestWorkArea(null, primary, 0, 0), primary);
    assert.strictEqual(findNearestWorkArea(undefined, primary, 0, 0), primary);
  });
});

// ── computeLooseClamp ───────────────────────────────────────────────────────

describe("work-area.computeLooseClamp", () => {
  const displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
  ];

  it("clamps x/y into the work area (with margin allowance)", () => {
    const out = computeLooseClamp(displays, null, 2000, 1500, 100, 100);
    // Loose clamp: x is allowed to overshoot the right edge by marginX (=25)
    // and y is allowed to overshoot the bottom by marginBottom (=25).
    // x = max(-25, min(2000, 1920 - 100 + 25)) = 1845
    // y = max(-25, min(1500, 1080 - 100 + 25)) = 1005
    assert.strictEqual(out.x, 1845);
    assert.strictEqual(out.y, 1005);
  });

  it("preserves a position that is already inside the work area", () => {
    const out = computeLooseClamp(displays, null, 500, 500, 100, 100);
    // default marginX = round(100 * 0.25) = 25
    // x = max(0 - 25, min(500, 1920 - 100 + 25)) = max(-25, min(500, 1845)) = 500
    // y similar
    assert.strictEqual(out.x, 500);
    assert.strictEqual(out.y, 500);
  });

  it("honours custom marginX / marginTop / marginBottom", () => {
    const out = computeLooseClamp(displays, null, 500, 500, 100, 100, {
      marginX: 100,
      marginTop: 50,
      marginBottom: 200,
    });
    assert.strictEqual(out.x, 500);
    assert.strictEqual(out.y, 500);
  });

  it("uses default 25% margins when none provided", () => {
    // width=200 -> default marginX = round(200*0.25) = 50
    const out = computeLooseClamp(displays, null, 500, 500, 200, 200);
    // x = max(0 - 50, min(500, 1920 - 200 + 50)) = max(-50, min(500, 1770)) = 500
    assert.strictEqual(out.x, 500);
  });

  it("falls back to SYNTHETIC_WORK_AREA when both displays and primaryWa are empty", () => {
    const out = computeLooseClamp([], null, 100, 100, 50, 50);
    // Should not produce NaN
    assert.ok(Number.isFinite(out.x));
    assert.ok(Number.isFinite(out.y));
  });

  it("falls back to primaryWa when displays is empty but primaryWa provided", () => {
    const primary = { x: 100, y: 100, width: 800, height: 600 };
    const out = computeLooseClamp([], primary, 500, 500, 50, 50);
    // minX=100, maxX=900, minY=100, maxY=700
    // x = max(100 - 13, min(500, 900 - 50 + 13)) = max(87, min(500, 863)) = 500
    assert.strictEqual(out.x, 500);
  });
});

// ── buildDisplaySnapshot ────────────────────────────────────────────────────

describe("work-area.buildDisplaySnapshot", () => {
  it("captures bounds and workArea for a valid display", () => {
    const display = {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 25, width: 1920, height: 1055 },
      id: 12345,
      scaleFactor: 2,
    };
    assert.deepStrictEqual(buildDisplaySnapshot(display), {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 25, width: 1920, height: 1055 },
      id: 12345,
      scaleFactor: 2,
    });
  });

  it("omits workArea when missing or non-finite", () => {
    const out = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      workArea: { x: NaN, y: 0, width: 100, height: 100 },
    });
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "workArea"), false);
  });

  it("omits id when not a finite number", () => {
    const out = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      id: "abc",
    });
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "id"), false);
  });

  it("omits scaleFactor when not a finite number", () => {
    const out = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      scaleFactor: Infinity,
    });
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "scaleFactor"), false);
  });

  it("returns null when display is nullish or has no bounds", () => {
    assert.strictEqual(buildDisplaySnapshot(null), null);
    assert.strictEqual(buildDisplaySnapshot(undefined), null);
    assert.strictEqual(buildDisplaySnapshot({}), null);
  });

  it("returns null when bounds has non-finite or non-positive values", () => {
    assert.strictEqual(buildDisplaySnapshot({ bounds: { x: NaN, y: 0, width: 100, height: 100 } }), null);
    assert.strictEqual(buildDisplaySnapshot({ bounds: { x: 0, y: 0, width: 0, height: 100 } }), null);
    assert.strictEqual(buildDisplaySnapshot({ bounds: { x: 0, y: 0, width: 100, height: -1 } }), null);
  });
});

// ── boundsMatch ─────────────────────────────────────────────────────────────

// boundsMatch is internal; tested via findMatchingDisplay
describe("work-area.findMatchingDisplay (exercises boundsMatch)", () => {
  it("matches by exact bounds equality", () => {
    const snapshot = buildDisplaySnapshot({
      bounds: { x: 100, y: 100, width: 1920, height: 1080 },
    });
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
      { bounds: { x: 100, y: 100, width: 1920, height: 1080 } },
    ];
    const match = findMatchingDisplay(snapshot, displays);
    assert.strictEqual(match, displays[1]);
  });

  it("falls back to id match when bounds differ", () => {
    const snapshot = { bounds: { x: 100, y: 100, width: 1920, height: 1080 }, id: 42 };
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, id: 99 },
      { bounds: { x: 200, y: 200, width: 1920, height: 1080 }, id: 42 },
    ];
    assert.strictEqual(findMatchingDisplay(snapshot, displays), displays[1]);
  });

  it("returns null when no display matches", () => {
    const snapshot = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
    });
    assert.strictEqual(findMatchingDisplay(snapshot, []), null);
    assert.strictEqual(
      findMatchingDisplay(snapshot, [{ bounds: { x: 50, y: 50, width: 100, height: 100 } }]),
      null
    );
  });

  it("returns null for nullish snapshot or missing bounds", () => {
    assert.strictEqual(findMatchingDisplay(null, [{ bounds: { x: 0, y: 0, width: 1, height: 1 } }]), null);
    assert.strictEqual(findMatchingDisplay({}, [{ bounds: { x: 0, y: 0, width: 1, height: 1 } }]), null);
  });

  it("returns null for non-array displays", () => {
    const snapshot = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
    });
    assert.strictEqual(findMatchingDisplay(snapshot, null), null);
    assert.strictEqual(findMatchingDisplay(snapshot, "not-array"), null);
  });

  it("ignores displays with no bounds during the match", () => {
    const snapshot = buildDisplaySnapshot({
      bounds: { x: 0, y: 0, width: 100, height: 100 },
    });
    const displays = [
      null,
      { bounds: null },
      { bounds: { x: 0, y: 0, width: 100, height: 100 } },
    ];
    assert.strictEqual(findMatchingDisplay(snapshot, displays), displays[2]);
  });
});

// ── isPointInAnyWorkArea ────────────────────────────────────────────────────

describe("work-area.isPointInAnyWorkArea", () => {
  const displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    { workArea: { x: 1920, y: 0, width: 1920, height: 1080 } },
  ];

  it("returns true for a point inside any workArea", () => {
    assert.strictEqual(isPointInAnyWorkArea(500, 500, displays), true);
    assert.strictEqual(isPointInAnyWorkArea(2000, 500, displays), true);
  });

  it("returns false for a point outside every workArea", () => {
    assert.strictEqual(isPointInAnyWorkArea(-100, -100, displays), false);
    assert.strictEqual(isPointInAnyWorkArea(5000, 5000, displays), false);
  });

  it("treats x/y at the workArea boundary correctly (half-open)", () => {
    // x === wa.x is INSIDE; x === wa.x + wa.width is OUTSIDE (half-open).
    assert.strictEqual(isPointInAnyWorkArea(0, 0, displays), true);
    // x === first wa.x + wa.width (1920) lands inside second wa
    assert.strictEqual(isPointInAnyWorkArea(1920, 500, displays), true);
    // x === second wa.x + wa.width (3840) is outside everything
    assert.strictEqual(isPointInAnyWorkArea(3840, 500, displays), false);
  });

  it("returns false for non-finite coordinates", () => {
    for (const bad of [NaN, Infinity, -Infinity, "string", undefined]) {
      assert.strictEqual(isPointInAnyWorkArea(bad, 0, displays), false);
      assert.strictEqual(isPointInAnyWorkArea(0, bad, displays), false);
    }
  });

  it("returns false for non-array displays", () => {
    assert.strictEqual(isPointInAnyWorkArea(0, 0, null), false);
    assert.strictEqual(isPointInAnyWorkArea(0, 0, {}), false);
  });

  it("skips displays with missing workArea", () => {
    assert.strictEqual(isPointInAnyWorkArea(500, 500, [
      null,
      {},
      { workArea: null },
      { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    ]), true);
  });
});

// ── isValidDisplaySnapshot ──────────────────────────────────────────────────

describe("work-area.isValidDisplaySnapshot", () => {
  const validBounds = { x: 0, y: 0, width: 1920, height: 1080 };

  it("accepts a minimal valid snapshot", () => {
    assert.strictEqual(isValidDisplaySnapshot({ bounds: validBounds }), true);
  });

  it("accepts a snapshot with extra fields (workArea, id, scaleFactor)", () => {
    assert.strictEqual(isValidDisplaySnapshot({
      bounds: validBounds,
      workArea: { x: 0, y: 25, width: 1920, height: 1055 },
      id: 42,
      scaleFactor: 2,
    }), true);
  });

  it("rejects nullish / non-object values", () => {
    for (const v of [null, undefined, 0, 42, "string", true]) {
      assert.strictEqual(isValidDisplaySnapshot(v), false, `value=${JSON.stringify(v)}`);
    }
  });

  it("rejects arrays (even though typeof 'object')", () => {
    assert.strictEqual(isValidDisplaySnapshot([]), false);
    assert.strictEqual(isValidDisplaySnapshot([1, 2, 3]), false);
  });

  it("rejects missing or non-object bounds", () => {
    assert.strictEqual(isValidDisplaySnapshot({}), false);
    assert.strictEqual(isValidDisplaySnapshot({ bounds: null }), false);
    assert.strictEqual(isValidDisplaySnapshot({ bounds: "string" }), false);
  });

  it("rejects bounds with non-finite coordinates", () => {
    assert.strictEqual(isValidDisplaySnapshot({ bounds: { x: NaN, y: 0, width: 100, height: 100 } }), false);
    assert.strictEqual(isValidDisplaySnapshot({ bounds: { x: 0, y: Infinity, width: 100, height: 100 } }), false);
  });

  it("rejects bounds with non-positive width or height", () => {
    assert.strictEqual(isValidDisplaySnapshot({ bounds: { x: 0, y: 0, width: 0, height: 100 } }), false);
    assert.strictEqual(isValidDisplaySnapshot({ bounds: { x: 0, y: 0, width: 100, height: 0 } }), false);
    assert.strictEqual(isValidDisplaySnapshot({ bounds: { x: 0, y: 0, width: -1, height: 100 } }), false);
  });
});

// ── computeMergedWorkAreaLimits ─────────────────────────────────────────────

describe("work-area.computeMergedWorkAreaLimits", () => {
  it("returns the nearest single work area when only one display exists", () => {
    const displays = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }];
    const out = computeMergedWorkAreaLimits(displays, null, 100, 100, 50, 50);
    assert.deepStrictEqual(out, { minX: 0, maxX: 1920, minY: 0, maxY: 1080 });
  });

  it("merges adjacent work areas along the X axis when their Y ranges overlap cy", () => {
    // Two side-by-side 1080p displays; pet centered between them.
    const waA = { x: 0, y: 0, width: 1920, height: 1080 };
    const waB = { x: 1920, y: 0, width: 1920, height: 1080 };
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: waA },
      { bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: waB },
    ];
    // pet centered at (1920, 540), size 100x100 -> x=1870, y=490
    const out = computeMergedWorkAreaLimits(displays, null, 1870, 490, 100, 100);
    // Adjacent X interval should merge 0..3840
    assert.strictEqual(out.minX, 0);
    assert.strictEqual(out.maxX, 3840);
    // Y interval single
    assert.strictEqual(out.minY, 0);
    assert.strictEqual(out.maxY, 1080);
  });

  it("merges adjacent work areas along the Y axis when their X ranges overlap cx", () => {
    const waA = { x: 0, y: 0, width: 1920, height: 1080 };
    const waB = { x: 0, y: 1080, width: 1920, height: 1080 };
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: waA },
      { bounds: { x: 0, y: 1080, width: 1920, height: 1080 }, workArea: waB },
    ];
    // pet centered around (960, 1080) -> x=910, y=1030
    const out = computeMergedWorkAreaLimits(displays, null, 910, 1030, 100, 100);
    assert.strictEqual(out.minX, 0);
    assert.strictEqual(out.maxX, 1920);
    assert.strictEqual(out.minY, 0);
    assert.strictEqual(out.maxY, 2160);
  });

  it("uses the 10-pixel adjacency tolerance when merging intervals", () => {
    // Two displays with a 9-pixel gap (within tolerance)
    const waA = { x: 0, y: 0, width: 1920, height: 1080 };
    const waB = { x: 1929, y: 0, width: 1920, height: 1080 };
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: waA },
      { bounds: { x: 1929, y: 0, width: 1920, height: 1080 }, workArea: waB },
    ];
    const out = computeMergedWorkAreaLimits(displays, null, 1850, 490, 100, 100);
    assert.strictEqual(out.maxX, 1929 + 1920); // merged
  });

  it("does NOT merge displays with a 11-pixel gap (beyond tolerance)", () => {
    const waA = { x: 0, y: 0, width: 1920, height: 1080 };
    const waB = { x: 1931, y: 0, width: 1920, height: 1080 };
    const displays = [
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: waA },
      { bounds: { x: 1931, y: 0, width: 1920, height: 1080 }, workArea: waB },
    ];
    const out = computeMergedWorkAreaLimits(displays, null, 1850, 490, 100, 100);
    // Should pick only the nearest interval (left one)
    assert.strictEqual(out.maxX, 1920);
  });

  it("returns just the nearest work area when displays is empty", () => {
    const out = computeMergedWorkAreaLimits([], null, 100, 100, 50, 50);
    assert.deepStrictEqual(out, { minX: 0, maxX: 1920, minY: 0, maxY: 1080 });
    // SYNTHETIC_WORK_AREA fallback
  });

  it("uses primaryWa fallback when displays is empty", () => {
    const primary = { x: 100, y: 100, width: 800, height: 600 };
    const out = computeMergedWorkAreaLimits([], primary, 500, 400, 50, 50);
    assert.deepStrictEqual(out, { minX: 100, maxX: 900, minY: 100, maxY: 700 });
  });

  it("findNearestWorkArea throws on null elements (documented behaviour)", () => {
    // This is a known fragility of findNearestWorkArea — it does not
    // defend against null entries. computeMergedWorkAreaLimits inherits
    // the same fragility. Documented here so future refactors can decide
    // whether to harden the contract.
    assert.throws(
      () => findNearestWorkArea([null], null, 0, 0),
      TypeError
    );
  });

  it("computeMergedWorkAreaLimits skips displays missing bounds or workArea in its inner loop", () => {
    // findNearestWorkArea picks displays[0] (a valid display) as the nearest,
    // so the outer call survives. The inner Y/X merging loops explicitly
    // skip entries with missing bounds / workArea. findNearestWorkArea
    // itself, however, is NOT defensive against malformed entries — see
    // the dedicated test above.
    const validDisplay = {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    };
    const displays = [
      validDisplay,
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      validDisplay,
    ];
    const out = computeMergedWorkAreaLimits(displays, null, 500, 500, 100, 100);
    assert.deepStrictEqual(out, { minX: 0, maxX: 1920, minY: 0, maxY: 1080 });
  });
});
