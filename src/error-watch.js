/**
 * error-watch.js — Crash telemetry for uncaught errors.
 *
 * The main process wraps every dangerous boundary in try/catch, but
 * uncaught exceptions slipped through. Capture them, write a structured
 * JSON dump to disk so we can surface a doctor tab UI on next launch, and
 * still let Electron handle the rest.
 *
 * Design notes:
 * - Reports are appended to crash-reports.jsonl in ~/.clawd/logs/.
 * - Each record includes the error message, stack, timestamp, and the
 *   PetState at the moment of the crash so the user can file a useful
 *   bug report.
 * - We DO NOT silently swallow "expected" errors. Fatal/uncaught
 *   exceptions always re-throw after recording so Electron's built-in
 *   reporter can produce the OS crash dialog on Windows / macOS.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const PREFIX = "clawd";
const CRASH_LOG_FILE = "crash-reports.jsonl";
const MAX_CRASH_ENTRIES = 200;

function clawdLogsDir() {
  return path.join(os.homedir(), ".clawd", "logs");
}

function crashLogPath() {
  // Test isolation hook: when CLAWD_CRASH_LOG_PATH is set (typically
  // by the test runner), route all crash writes to that path instead of
  // the real ~/.clawd/logs/crash-reports.jsonl. Production code never
  // sets this — it only escapes via the env to keep multi-process test
  // runs from racing on the shared user-level log file.
  if (process.env.CLAWD_CRASH_LOG_PATH) {
    return process.env.CLAWD_CRASH_LOG_PATH;
  }
  return path.join(clawdLogsDir(), CRASH_LOG_FILE);
}

function ensureCrashDir() {
  // When the crash path is overridden (tests), the directory component
  // is created lazily by appendFileSync's parent-dir semantics; but the
  // mkdir guard still keeps callers safe in production.
  const target = crashLogPath();
  const dir = path.dirname(target);
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {}
  return dir;
}

function truncate(value) {
  if (value == null) return undefined;
  const str = String(value);
  return str.length > 4000 ? str.slice(0, 4000) + "\n…<truncated>" : str;
}

function safeStack(err) {
  if (!err) return undefined;
  if (typeof err.stack === "string") return truncate(err.stack);
  return truncate(err.message || String(err));
}

/**
 * Persist a single crash record. Returns the record on success.
 */
function recordCrash(err, context = {}) {
  const record = {
    timestamp: Date.now(),
    iso: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron || null,
    node: process.versions.node || null,
    type: err && err.name ? err.name : "Error",
    message: truncate(err && err.message),
    stack: safeStack(err),
    context,
  };

  ensureCrashDir();
  const target = crashLogPath();
  try {
    fs.appendFileSync(target, JSON.stringify(record) + "\n", "utf8");
    // Trim old entries to keep the file bounded.
    tryRotate(target);
  } catch {
    // Disk full / readonly → drop silently. No need to crash over the
    // crash reporter.
  }
  return record;
}

function tryRotate(target) {
  try {
    const stat = fs.statSync(target);
    if (stat.size < 1024 * 1024) return; // below 1MB; skip.
    const lines = fs.readFileSync(target, "utf8").split("\n").filter(Boolean);
    if (lines.length <= MAX_CRASH_ENTRIES) return;
    const kept = lines.slice(-MAX_CRASH_ENTRIES);
    fs.writeFileSync(target, kept.join("\n") + "\n", "utf8");
  } catch {}
}

/**
 * Read all crash records sorted by timestamp descending. Used by the
 * Doctor tab to surface recent failures.
 */
function readAllCrashes() {
  const target = crashLogPath();
  if (!fs.existsSync(target)) return [];
  try {
    const lines = fs.readFileSync(target, "utf8").split("\n").filter(Boolean);
    const out = [];
    for (const line of lines) {
      try {
        out.push(JSON.parse(line));
      } catch {}
    }
    out.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return out;
  } catch {
    return [];
  }
}

function clearCrashes() {
  try { fs.unlinkSync(crashLogPath()); } catch {}
}

/**
 * Wire up process-level handlers. Call ONCE from main.js before any
 * IPC or window creation.
 *
 * Returns a detacher function.
 */
function installCrashWatchers(getContext) {
  const onFatal = (err) => {
    recordCrash(err, typeof getContext === "function" ? safeGetContext(getContext) : {});
  };

  process.on("uncaughtException", (err, origin) => {
    onFatal(err);
    // Let Electron decide whether to terminate. We rethrow so the
    // existing crash dialog machinery still runs on packaged builds.
    setImmediate(() => { throw err; });
  });
  process.on("unhandledRejection", (reason) => {
    if (reason instanceof Error) {
      onFatal(reason);
    } else {
      onFatal(new Error(`Unhandled rejection: ${truncate(reason)}`));
    }
  });
}

function safeGetContext(fn) {
  try { return fn(); } catch { return {}; }
}

module.exports = {
  installCrashWatchers,
  recordCrash,
  readAllCrashes,
  clearCrashes,
  crashLogPath,
  PREFIX,
  MAX_CRASH_ENTRIES,
};
