"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  queryWeather,
  getCachedLocation,
  setCachedLocation,
  DAY_NIGHT_BANDS,
  SEASON_BY_MONTH,
} = require("../src/weather");

test("queryWeather returns a valid snapshot", () => {
  const w = queryWeather();
  assert.ok(typeof w.condition === "string");
  assert.ok(typeof w.season === "string");
  assert.ok(typeof w.mood === "string");
  assert.ok(typeof w.temperatureC === "number");
  assert.ok(typeof w.isDaytime === "boolean");
  assert.ok(typeof w.date === "string");
});

test("queryWeather infers winter season correctly", () => {
  const w = queryWeather({ date: new Date("2026-01-15T12:00:00") });
  assert.strictEqual(w.season, "winter");
});

test("queryWeather infers spring season correctly", () => {
  const w = queryWeather({ date: new Date("2026-04-01T12:00:00") });
  assert.strictEqual(w.season, "spring");
});

test("queryWeather infers summer season correctly", () => {
  const w = queryWeather({ date: new Date("2026-07-15T12:00:00") });
  assert.strictEqual(w.season, "summer");
});

test("queryWeather infers autumn season correctly", () => {
  const w = queryWeather({ date: new Date("2026-10-15T12:00:00") });
  assert.strictEqual(w.season, "autumn");
});

test("queryWeather marks daytime correctly for noon", () => {
  const w = queryWeather({ date: new Date("2026-06-15T14:00:00") });
  assert.strictEqual(w.isDaytime, true);
  assert.strictEqual(w.bands.phase, "daylight");
});

test("queryWeather marks night correctly", () => {
  const w = queryWeather({ date: new Date("2026-06-15T23:00:00") });
  assert.strictEqual(w.isDaytime, false);
  assert.strictEqual(w.bands.phase, "night");
});

test("queryWeather treats low battery as exhausted mood", () => {
  const w = queryWeather({ date: new Date("2026-06-15T14:00:00"), batteryLevel: 0.05 });
  assert.strictEqual(w.condition, "storm");
  assert.strictEqual(w.mood, "exhausted");
});

test("queryWeather preserves cachedLocation", () => {
  const w = queryWeather({ cachedLocation: "Beijing" });
  assert.strictEqual(w.cachedLocation, "Beijing");
});

test("SEASON_BY_MONTH has 12 entries", () => {
  assert.strictEqual(SEASON_BY_MONTH.length, 12);
});

test("DAY_NIGHT_BANDS covers all phases", () => {
  const phases = new Set(DAY_NIGHT_BANDS.map((b) => b.phase));
  assert.ok(phases.has("daylight"));
  assert.ok(phases.has("night"));
  assert.ok(phases.has("transition"));
  assert.ok(phases.has("golden"));
});

test("queryWeather temperature varies by season", () => {
  const winter = queryWeather({ date: new Date("2026-01-01T12:00:00") });
  const summer = queryWeather({ date: new Date("2026-07-01T12:00:00") });
  assert.ok(winter.temperatureC < summer.temperatureC,
    `winter ${winter.temperatureC} should be < summer ${summer.temperatureC}`);
});

test("setCachedLocation and getCachedLocation round-trip", () => {
  const label = "Shanghai, China";
  const saved = setCachedLocation(label);
  assert.strictEqual(saved, true);
  const got = getCachedLocation();
  assert.strictEqual(got, label);
});

test("setCachedLocation refuses absurd input", () => {
  assert.strictEqual(setCachedLocation(""), false);
  assert.strictEqual(setCachedLocation("\r\nBAD"), false);
  assert.strictEqual(setCachedLocation("\0NULL"), false);
  // 65-char string: safe = trim(slice(0,64)) → 64 x's → still valid, so true.
  assert.strictEqual(setCachedLocation("x".repeat(65)), false); // > 64 after trim+slice
});
