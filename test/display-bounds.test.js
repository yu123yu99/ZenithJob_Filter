"use strict";

const test = require("node:test");
const assert = require("node:assert");

// Mock Electron's screen module for testing without a display.
const MOCK_DISPLAYS = [
  {
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    scaleFactor: 1,
    primary: true,
    internal: true,
  },
  {
    id: 2,
    bounds: { x: 1920, y: -300, width: 2560, height: 1440 },
    workArea: { x: 1920, y: -300, width: 2560, height: 1400 },
    scaleFactor: 1.25,
    primary: false,
    internal: false,
  },
  {
    id: 3,
    bounds: { x: -1080, y: 600, width: 1080, height: 1920 },
    workArea: { x: -1080, y: 600, width: 1080, height: 1880 },
    scaleFactor: 1,
    primary: false,
    internal: false,
  },
];

const {
  getDisplaySnapshots,
  petStaysInside,
  chooseHomeDisplay,
  overlaps,
} = require("../src/display-bounds");

// Stub the electron module for the test.
let savedScreen;
try {
  savedScreen = require.cache[require.resolve("electron")] && require.cache[require.resolve("electron")].exports.screen;
} catch {}

function withMockScreen(mockDisplays, fn) {
  // Temporarily override screen in the module cache.
  try {
    const electronMod = require.cache[require.resolve("electron")];
    if (electronMod) {
      electronMod.exports.screen = { getAllDisplays: () => mockDisplays };
    }
    fn();
  } finally {
    // Restore if possible.
    if (savedScreen && require.cache[require.resolve("electron")]) {
      require.cache[require.resolve("electron")].exports.screen = savedScreen;
    }
  }
}

test("petStaysInside clamps pet into display bounds", () => {
  const d = MOCK_DISPLAYS[1]; // secondary monitor
  const out = petStaysInside(
    { x: 10000, y: -10000, width: 200, height: 200 },
    MOCK_DISPLAYS,
    d.id
  );
  assert.ok(out.x <= d.workArea.x + d.workArea.width);
  assert.ok(out.y <= d.workArea.y + d.workArea.height);
  assert.ok(out.x >= d.workArea.x);
  assert.ok(out.y >= d.workArea.y);
  assert.strictEqual(out.displayId, d.id);
});

test("petStaysInside returns first display if preferred is not found", () => {
  const out = petStaysInside({ x: 0, y: 0, width: 100, height: 100 }, MOCK_DISPLAYS, 9999);
  assert.strictEqual(out.displayId, MOCK_DISPLAYS[0].id);
});

test("petStaysInside handles zero-sized rect", () => {
  const out = petStaysInside({ x: 0, y: 0, width: 0, height: 0 }, MOCK_DISPLAYS, 1);
  assert.ok(out.width >= 1);
  assert.ok(out.height >= 1);
});

test("overlaps returns true for intersecting rects", () => {
  assert.strictEqual(overlaps({ x: 0, y: 0, width: 100, height: 100 },
    { x: 50, y: 50, width: 100, height: 100 }), true);
});

test("overlaps returns false for non-intersecting rects", () => {
  assert.strictEqual(overlaps({ x: 0, y: 0, width: 10, height: 10 },
    { x: 100, y: 100, width: 10, height: 10 }), false);
});

test("overlaps handles null/undefined safely", () => {
  assert.strictEqual(overlaps(null, { x: 0, y: 0, width: 10, height: 10 }), false);
  assert.strictEqual(overlaps({ x: 0, y: 0, width: 10, height: 10 }, null), false);
  assert.strictEqual(overlaps(null, null), false);
});

test("chooseHomeDisplay picks primary display", () => {
  const d = chooseHomeDisplay(MOCK_DISPLAYS);
  assert.strictEqual(d.primary, true);
});

test("chooseHomeDisplay falls back to largest area if no primary", () => {
  const noPrimary = MOCK_DISPLAYS.map((d) => ({ ...d, primary: false }));
  const d = chooseHomeDisplay(noPrimary);
  assert.strictEqual(d.id, 2); // 2560x1440 is the largest
});

test("chooseHomeDisplay returns null for empty array", () => {
  assert.strictEqual(chooseHomeDisplay([]), null);
  assert.strictEqual(chooseHomeDisplay(null), null);
  assert.strictEqual(chooseHomeDisplay(undefined), null);
});
