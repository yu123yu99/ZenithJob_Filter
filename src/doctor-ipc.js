const os = require("os");
const path = require("path");
const { runDoctorChecks } = require("./doctor");
const { formatDiagnosticReport, redactDoctorResult } = require("./doctor-report");
const { createConnectionTestDeduper, runConnectionTest } = require("./doctor-hook-activity");
const { openClawdLog } = require("./doctor-logs");
const {
  readAllCrashes,
  clearCrashes,
  crashLogPath,
} = require("./error-watch");
const usageStats = require("./usage-stats");

function getDoctorRedactionOptions(app) {
  const appRoots = [path.resolve(path.join(__dirname, ".."))];
  try {
    const appPath = app.getAppPath();
    if (appPath) appRoots.push(path.resolve(appPath));
  } catch {}
  return { appRoots };
}

function normalizeDoctorObjectPayload(payload) {
  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
}

function normalizeDoctorConnectionTestPayload(payload) {
  return normalizeDoctorObjectPayload(payload);
}

function normalizeDoctorOpenLogPayload(payload) {
  const safePayload = normalizeDoctorObjectPayload(payload);
  return typeof safePayload.name === "string" ? { name: safePayload.name } : {};
}

function createDoctorRunChecksDeduper(runChecks, options = {}) {
  const onResult = typeof options.onResult === "function" ? options.onResult : null;
  let pending = null;
  return function runDedupedDoctorChecks() {
    // Single-flight: concurrent IPC calls share the first run's result.
    if (pending) return pending;
    try {
      pending = Promise.resolve(runChecks())
        .then((result) => {
          if (onResult) onResult(result);
          return result;
        })
        .finally(() => {
          pending = null;
        });
    } catch (err) {
      pending = Promise.reject(err)
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}

function registerDoctorIpc({
  ipcMain,
  app,
  shell,
  server,
  getPrefsSnapshot,
  getDoNotDisturb,
  getLocale,
}) {
  let lastDoctorResult = null;
  let lastDoctorConnectionTest = null;

  const runDedupedDoctorConnectionTest = createConnectionTestDeduper(
    (payload) => runConnectionTest({
      server,
      durationMs: payload && payload.durationMs,
      homeDir: os.homedir(),
    }),
    {
      onResult: (result) => {
        lastDoctorConnectionTest = result;
      },
    }
  );

  function buildDoctorResult() {
    lastDoctorResult = runDoctorChecks({
      server,
      prefs: getPrefsSnapshot(),
      doNotDisturb: getDoNotDisturb(),
    });
    return lastDoctorResult;
  }

  function buildDoctorReportResult() {
    const result = lastDoctorResult || buildDoctorResult();
    if (!lastDoctorConnectionTest) return result;
    return {
      ...result,
      connectionTest: lastDoctorConnectionTest,
    };
  }

  const runDedupedDoctorChecks = createDoctorRunChecksDeduper(buildDoctorResult);

  ipcMain.handle("doctor:run-checks", async () => (
    redactDoctorResult(await runDedupedDoctorChecks(), getDoctorRedactionOptions(app))
  ));

  ipcMain.handle("doctor:test-connection", async (_event, payload) => {
    const result = await runDedupedDoctorConnectionTest(normalizeDoctorConnectionTestPayload(payload));
    return redactDoctorResult(result, getDoctorRedactionOptions(app));
  });

  ipcMain.handle("doctor:open-clawd-log", async (_event, payload) => {
    const safePayload = normalizeDoctorOpenLogPayload(payload);
    return openClawdLog({
      requested: safePayload.name,
      homeDir: os.homedir(),
      userDataDir: app.getPath("userData"),
      shell,
    });
  });

  ipcMain.handle("doctor:get-report", () => {
    const result = buildDoctorReportResult();
    return formatDiagnosticReport(result, {
      version: app.getVersion(),
      platform: process.platform,
      release: os.release(),
      locale: getLocale(),
      ...getDoctorRedactionOptions(app),
    });
  });

  // ── Crash telemetry (error-watch.js) ──────────────────────────────
  // Surfaces the structured crash-reports.jsonl to the Doctor panel so the
  // user can inspect recent uncaught exceptions. readAllCrashes() returns
  // a fresh copy — the renderer never sees the underlying file path.
  ipcMain.handle("doctor:get-crashes", (_event, payload) => {
    const safePayload = payload && typeof payload === "object" ? payload : {};
    const limit = Number.isFinite(safePayload.limit)
      ? Math.max(1, Math.min(200, Number(safePayload.limit)))
      : 50;
    const crashes = readAllCrashes().slice(0, limit);
    return {
      count: crashes.length,
      path: crashLogPath(),
      crashes,
    };
  });

  // Clears the local crash log only — does not touch the user's settings.
  // The renderer confirms before calling this in the Doctor UI.
  ipcMain.handle("doctor:clear-crashes", () => {
    try {
      clearCrashes();
      return { ok: true, path: crashLogPath() };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });

  // ── AI usage statistics (usage-stats.js) ───────────────────────────
  // Returns per-day and weekly aggregates from ~/.clawd/usage-stats.jsonl.
  // `days` controls the window of the daily summary (default 7).
  ipcMain.handle("doctor:get-usage", (_event, payload) => {
    const safePayload = payload && typeof payload === "object" ? payload : {};
    const days = Number.isFinite(safePayload.days)
      ? Math.max(1, Math.min(365, Number(safePayload.days)))
      : 7;
    const daily = usageStats.readDailySummary({ days });
    return {
      days,
      path: usageStats.statsPath(),
      summary: daily,
    };
  });

  // The Doctor panel exposes a single "Clear all stats" button (with a
  // confirmation dialog in the renderer). The action wipes the JSONL file
  // — non-destructive to settings/preferences.
  ipcMain.handle("doctor:clear-usage", () => {
    try { usageStats.clear(); return { ok: true }; }
    catch (err) { return { ok: false, error: (err && err.message) || String(err) }; }
  });
}

module.exports = {
  registerDoctorIpc,
  __test: {
    createDoctorRunChecksDeduper,
    normalizeDoctorConnectionTestPayload,
    normalizeDoctorOpenLogPayload,
  },
};
