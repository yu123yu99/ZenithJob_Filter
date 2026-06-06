"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const SRC_DIR = path.join(__dirname, "..", "src");
const { SUPPORTED_LANGS } = require("../src/i18n");

// ── settings-tab-flow-guard.js script integrity ──

test("settings-tab-flow-guard.js loads in a sandbox via the same IIFE pattern as siblings", () => {
  const code = fs.readFileSync(path.join(SRC_DIR, "settings-tab-flow-guard.js"), "utf8");
  // IIFE registration check — must call ClawdSettingsTabFlowGuard = { init }.
  assert.match(code, /root\.ClawdSettingsTabFlowGuard\s*=\s*\{\s*init\s*\}/);
  // Must register itself in core.tabs["flowGuard"].
  assert.match(code, /core\.tabs\.flowGuard\s*=\s*\{\s*render\s*\}/);
});

test("settings-tab-flow-guard.js is registered in settings.html before settings-renderer.js", () => {
  const html = fs.readFileSync(path.join(SRC_DIR, "settings.html"), "utf8");
  const tabIdx = html.indexOf('settings-tab-flow-guard.js');
  const rendererIdx = html.indexOf('settings-renderer.js');
  assert.ok(tabIdx > 0, "settings-tab-flow-guard.js must appear in settings.html");
  assert.ok(rendererIdx > tabIdx, "settings-renderer.js must come after settings-tab-flow-guard.js");
});

test("settings-renderer.js SIDEBAR_TABS includes flowGuard entry", () => {
  const code = fs.readFileSync(path.join(SRC_DIR, "settings-renderer.js"), "utf8");
  assert.match(code, /id:\s*"flowGuard"/);
  assert.match(code, /labelKey:\s*"sidebarFlowGuard"/);
});

// ── i18n: all language packs include the new keys ──

test("settings-i18n.js: all language packs include flowGuard keys", () => {
  const code = fs.readFileSync(path.join(SRC_DIR, "settings-i18n.js"), "utf8");
  const REQUIRED_KEYS = [
    "sidebarFlowGuard",
    "flowGuardTitle",
    "flowGuardSubtitle",
    "flowGuardSectionCore",
    "rowFlowGuardEnable",
    "rowFlowGuardEnableDesc",
    "rowFlowGuardBossHotkey",
    "rowFlowGuardBossHotkeyDesc",
    "flowGuardSectionDistractions",
    "rowFlowGuardProcesses",
    "rowFlowGuardProcessesDesc",
    "rowFlowGuardTitles",
    "rowFlowGuardTitlesDesc",
    "flowGuardSectionSedentary",
    "rowFlowGuardActiveThreshold",
    "rowFlowGuardActiveThresholdDesc",
    "rowFlowGuardExhaustedThreshold",
    "rowFlowGuardExhaustedThresholdDesc",
    "rowFlowGuardStretchDuration",
    "rowFlowGuardStretchDurationDesc",
  ];
  // Each key should appear at least once per language pack.
  for (const key of REQUIRED_KEYS) {
    const matches = code.match(new RegExp(`\\b${key}\\b`, "g")) || [];
    assert.ok(
      matches.length >= SUPPORTED_LANGS.length,
      `key ${key} should appear ≥${SUPPORTED_LANGS.length} times (${SUPPORTED_LANGS.length} langs); found ${matches.length}`
    );
  }
});

// ── Smoke: the tab module exports a render that doesn't blow up at top-level eval ──

test("settings-tab-flow-guard.js can be evaluated without DOM (no top-level DOM access)", () => {
  const code = fs.readFileSync(path.join(SRC_DIR, "settings-tab-flow-guard.js"), "utf8");
  const sandbox = { globalThis: undefined };
  sandbox.globalThis = sandbox;
  // eslint-disable-next-line no-new-func
  const fn = new Function("globalThis", "crypto", "window", code);
  fn(sandbox.globalThis, undefined, undefined);
  assert.ok(sandbox.globalThis.ClawdSettingsTabFlowGuard, "tab module must register on globalThis");
  assert.equal(typeof sandbox.globalThis.ClawdSettingsTabFlowGuard.init, "function");
});
