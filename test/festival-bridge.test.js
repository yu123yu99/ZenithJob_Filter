"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");

const SRC_DIR = path.join(__dirname, "..", "src");

// ── festival-bridge.js ──────────────────────────────────────────────
const { resolveStartupVariant, currentFestivalId } = require("../src/festival-bridge");

test("resolveStartupVariant returns fallback when disabled", () => {
  const manifest = { variants: [{ id: "lunar" }, { id: "spooky" }] };
  const result = resolveStartupVariant(manifest, {
    enabled: false,
    fallbackVariant: "chill",
  }, new Date(2026, 0, 1));
  assert.strictEqual(result.variantId, "chill");
  assert.strictEqual(result.festivalId, null);
});

test("resolveStartupVariant picks the festival variant on matching date", () => {
  const manifest = { variants: [{ id: "lunar" }, { id: "spooky" }, { id: "cozy" }] };
  // Feb 15 — lantern festival
  const result = resolveStartupVariant(manifest, {
    enabled: true,
    fallbackVariant: "default",
  }, new Date(2026, 1, 15));
  assert.strictEqual(result.variantId, "lunar");
  assert.strictEqual(result.festivalId, "lantern");
});

test("resolveStartupVariant falls back when theme has no matching variant", () => {
  const manifest = { variants: [{ id: "cozy" }] }; // no "lunar"
  const result = resolveStartupVariant(manifest, {
    enabled: true,
    fallbackVariant: "default",
  }, new Date(2026, 1, 15)); // lantern day
  assert.strictEqual(result.variantId, "default");
  // festivalId is still set so the UI can show a placard.
  assert.strictEqual(result.festivalId, "lantern");
});

test("resolveStartupVariant prefers highest-priority festival", () => {
  // Spring festival priority 5 > Lantern priority 3.
  // Feb 1 is inside both (spring 1/28-2/6, lantern 2/14-2/16). But the
  // spring festival window is wider on Feb 1.
  const manifest = { variants: [{ id: "lunar" }, { id: "cozy" }] };
  const result = resolveStartupVariant(manifest, {
    enabled: true,
    fallbackVariant: "default",
  }, new Date(2026, 1, 1));
  assert.strictEqual(result.festivalId, "spring-festival");
});

test("currentFestivalId returns null outside any window", () => {
  const id = currentFestivalId({ enabled: true }, new Date(2026, 6, 4)); // July 4
  assert.strictEqual(id, null);
});

test("currentFestivalId respects user disabled pref", () => {
  const id = currentFestivalId({ enabled: false }, new Date(2026, 11, 25));
  assert.strictEqual(id, null);
});

// ── theme-loader.js exposes resolveFestivalVariant ──────────────────
test("theme-loader exposes resolveFestivalVariant", () => {
  const themeLoader = require(path.join(SRC_DIR, "theme-loader.js"));
  assert.strictEqual(typeof themeLoader.resolveFestivalVariant, "function");
  const result = themeLoader.resolveFestivalVariant(
    { variants: [{ id: "lunar" }] },
    { enabled: true, fallbackVariant: "default" },
    new Date(2026, 1, 15),
  );
  assert.strictEqual(result.variantId, "lunar");
});

// ── prefs schema registers the new fields ───────────────────────────
test("prefs.js schema registers festivalAutoSwap + customFestivals", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "prefs.js"), "utf8");
  assert.ok(src.includes("festivalAutoSwap"), "prefs.js should define festivalAutoSwap");
  assert.ok(src.includes("customFestivals"), "prefs.js should define customFestivals");
});

test("settings-actions validates the new fields", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "settings-actions.js"), "utf8");
  assert.ok(src.includes("festivalAutoSwap: requireBoolean"), "settings-actions should validate festivalAutoSwap");
  assert.ok(src.includes("customFestivals"), "settings-actions should validate customFestivals");
});

test("settings-i18n has labels for both languages", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "settings-i18n.js"), "utf8");
  // English
  assert.ok(src.includes('rowFestivalAutoSwap: "Auto-switch theme for festivals"'));
  // Chinese simplified
  assert.ok(src.includes('rowFestivalAutoSwap: "节日自动切换主题"'));
  // Chinese traditional
  assert.ok(src.includes('rowFestivalAutoSwap: "節日自動切換主題"'));
});

test("main.js wires festival variant into startup flow", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "main.js"), "utf8");
  assert.ok(src.includes("resolveFestivalVariant"), "main.js should call themeLoader.resolveFestivalVariant");
  assert.ok(src.includes("festivalAutoSwap"), "main.js should read festivalAutoSwap pref");
});

test("settings-tab-general registers the new switch row", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "settings-tab-general.js"), "utf8");
  assert.ok(src.includes('key: "festivalAutoSwap"'), "General tab should add the festivalAutoSwap switch row");
});
