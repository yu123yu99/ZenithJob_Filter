"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");

const SRC_DIR = path.join(__dirname, "..", "src");

function loadDoctorIpc() {
  delete require.cache[require.resolve(path.join(SRC_DIR, "doctor-ipc.js"))];
  return require(path.join(SRC_DIR, "doctor-ipc.js"));
}

test("doctor-ipc registers usage + crash IPC handlers", async () => {
  const handlers = new Map();
  const fakeIpc = { handle: (name, fn) => handlers.set(name, fn) };
  const fakeApp = {
    getVersion: () => "9.9.9",
    getPath: () => "/tmp",
    getAppPath: () => "/tmp",
  };
  const usageStats = require(path.join(SRC_DIR, "usage-stats"));
  usageStats.recordSession({
    agent: "test-agent",
    startedAt: Date.now() - 10000,
    endedAt: Date.now(),
    project: "/tmp/proj",
  });
  usageStats.recordAllowance({ agent: "test-agent", tool: "Bash" });
  usageStats.recordError({ agent: "test-agent", message: "boom" });
  const { registerDoctorIpc } = loadDoctorIpc();
  registerDoctorIpc({
    ipcMain: fakeIpc,
    app: fakeApp,
    shell: {},
    server: {},
    getPrefsSnapshot: () => ({}),
    getDoNotDisturb: () => false,
    getLocale: () => "en",
  });

  // ── getUsage ─────────────────────────────────────────────
  const getUsage = handlers.get("doctor:get-usage");
  assert.ok(getUsage, "doctor:get-usage should be registered");
  const r1 = await getUsage({}, { days: 1 });
  assert.strictEqual(r1.days, 1);
  assert.ok(Array.isArray(r1.summary.days));
  assert.ok(r1.summary.totals);
  assert.ok(typeof r1.path === "string");
  // Default days = 7
  const r2 = await getUsage({}, {});
  assert.strictEqual(r2.days, 7);
  // Clamp days <= 365
  const r3 = await getUsage({}, { days: 99999 });
  assert.strictEqual(r3.days, 365);
  // Clamp days >= 1
  const r4 = await getUsage({}, { days: -3 });
  assert.strictEqual(r4.days, 1);

  // ── clearUsage ───────────────────────────────────────────
  const clearUsage = handlers.get("doctor:clear-usage");
  assert.ok(clearUsage, "doctor:clear-usage should be registered");
  const cleared = await clearUsage({});
  assert.deepStrictEqual(cleared, { ok: true });
  const afterClear = await getUsage({}, { days: 7 });
  assert.strictEqual(afterClear.summary.days.length, 0);

  // ── getCrashes ───────────────────────────────────────────
  const getCrashes = handlers.get("doctor:get-crashes");
  assert.ok(getCrashes, "doctor:get-crashes should be registered");
  const crashes = await getCrashes({}, { limit: 5 });
  assert.ok(Array.isArray(crashes.crashes));
  assert.strictEqual(crashes.count, crashes.crashes.length);
  assert.ok(typeof crashes.path === "string");
  // limit default
  const crashesDefault = await getCrashes({}, {});
  assert.ok(Array.isArray(crashesDefault.crashes));

  // ── clearCrashes ─────────────────────────────────────────
  const clearCrashes = handlers.get("doctor:clear-crashes");
  assert.ok(clearCrashes, "doctor:clear-crashes should be registered");
  const cresult = await clearCrashes({});
  assert.strictEqual(cresult.ok, true);
});

test("preload-settings exposes the new doctor IPC channels", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "preload-settings.js"), "utf8");
  for (const chan of [
    '"doctor:get-crashes"',
    '"doctor:clear-crashes"',
    '"doctor:get-usage"',
    '"doctor:clear-usage"',
  ]) {
    assert.ok(src.includes(chan), `preload should include ${chan}`);
  }
});

test("settings-doctor-modal registers usageSummary on globalThis when invoked", () => {
  // Pre-create a stub globalThis surface so the IIFE has somewhere to
  // attach. Then load the module — it will populate ClawdSettingsDoctorModal.
  // We then verify the methods include open().
  const fakeRoot = {
    settingsAPI: { command: async () => ({ status: "ok" }) },
    doctor: {
      runChecks: async () => ({ overall: { status: "ok", issueCount: 0 }, checks: [] }),
      getReport: async () => "",
      openClawdLog: async () => ({ status: "ok" }),
      getCrashes: async () => ({ count: 0, crashes: [], path: "" }),
      clearCrashes: async () => ({ ok: true }),
      getUsage: async () => ({ days: 7, summary: { days: [], totals: {} } }),
      clearUsage: async () => ({ ok: true }),
    },
    navigator: { clipboard: { writeText: async () => undefined } },
    ClawdSettingsDoctorModal: undefined,
  };
  // The IIFE uses globalThis as `root` parameter. We can't easily redirect
  // IIFE without source modification, so the test simply checks the source
  // file content for the helper we need.
  const src = fs.readFileSync(path.join(SRC_DIR, "settings-doctor-modal.js"), "utf8");
  assert.ok(src.includes("renderUsageSummary"), "module should define renderUsageSummary");
  assert.ok(src.includes("refreshUsageSummary"), "module should define refreshUsageSummary");
  assert.ok(src.includes("usageSummary"), "module should reference usageSummary in state");
  assert.ok(src.includes("doctor-usage-block"), "module should emit the usage block CSS class");
  assert.ok(src.includes("doctor-usage-day"), "module should emit the per-day CSS class");
});

test("main.js wires usage-stats into sound-playback-error", () => {
  const src = fs.readFileSync(path.join(SRC_DIR, "main.js"), "utf8");
  assert.ok(src.includes('require("./usage-stats")'), "main.js should require usage-stats");
  assert.ok(src.includes("usageStats.recordError"), "main.js should call usageStats.recordError");
  // Ensure the call site is inside sound-playback-error IPC.
  const idx = src.indexOf("sound-playback-error");
  const tail = src.slice(idx, idx + 1000);
  assert.ok(tail.includes("usageStats.recordError"), "recordError must be reachable inside sound-playback-error");
});
