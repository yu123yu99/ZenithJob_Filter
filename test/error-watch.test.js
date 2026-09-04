"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  recordCrash,
  readAllCrashes,
  clearCrashes,
  crashLogPath,
  MAX_CRASH_ENTRIES,
  PREFIX,
} = require("../src/error-watch");

function rmrf(p) {
  try { fs.unlinkSync(p); } catch {}
}

function stashLogs() {
  const backup = crashLogPath();
  if (!fs.existsSync(backup)) return null;
  const tmp = backup + "." + Math.random().toString(36).slice(2);
  fs.copyFileSync(backup, tmp);
  return tmp;
}

function restoreLogs(backupPath) {
  if (!backupPath) return;
  try { fs.unlinkSync(crashLogPath()); } catch {}
  try { fs.copyFileSync(backupPath, crashLogPath()); } catch {}
  try { fs.unlinkSync(backupPath); } catch {}
}

function ensureTestCrashDir() {
  const dir = path.join(os.homedir(), ".clawd", "logs");
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  return dir;
}

test("recordCrash appends a JSON line to the log", () => {
  const backup = stashLogs();
  ensureTestCrashDir();
  try {
    clearCrashes();
    const err = new Error("boom from test");
    const rec = recordCrash(err, { stage: "unit-test" });
    assert.strictEqual(rec.message, "boom from test");
    assert.strictEqual(rec.context.stage, "unit-test");
    const text = fs.readFileSync(crashLogPath(), "utf8").trim();
    assert.ok(text.length > 0);
    const parsed = JSON.parse(text.split("\n").pop());
    assert.strictEqual(parsed.type, "Error");
    assert.strictEqual(parsed.message, "boom from test");
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("readAllCrashes returns most recent first", () => {
  const backup = stashLogs();
  try {
    clearCrashes();
    recordCrash(new Error("a"));
    recordCrash(new Error("b"));
    recordCrash(new Error("c"));
    const all = readAllCrashes();
    assert.strictEqual(all.length, 3);
    // Sorted by ts desc; equality with newest timestamp.
    assert.ok(all[0].timestamp >= all[1].timestamp);
    assert.ok(all[1].timestamp >= all[2].timestamp);
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("recordCrash truncates long stacks", () => {
  const backup = stashLogs();
  try {
    clearCrashes();
    const huge = "a".repeat(8000);
    const err = new Error(huge);
    const rec = recordCrash(err, {});
    assert.ok(rec.stack.length <= 4200);
    assert.ok(rec.message.length <= 4200);
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("recordCrash accepts non-Error inputs", () => {
  const backup = stashLogs();
  try {
    clearCrashes();
    recordCrash("string crash");
    recordCrash({ message: "object crash" });
    const all = readAllCrashes();
    assert.strictEqual(all.length, 2);
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("clearCrashes removes the log file", () => {
  const backup = stashLogs();
  ensureTestCrashDir();
  try {
    recordCrash(new Error("x"));
    assert.ok(fs.existsSync(crashLogPath()));
    clearCrashes();
    assert.ok(!fs.existsSync(crashLogPath()));
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("readAllCrashes handles a malformed log file gracefully", () => {
  const backup = stashLogs();
  try {
    clearCrashes();
    fs.writeFileSync(crashLogPath(), "not json\nnot json\n", "utf8");
    const all = readAllCrashes();
    assert.deepStrictEqual(all, []);
  } finally {
    clearCrashes();
    restoreLogs(backup);
  }
});

test("constants are stable", () => {
  assert.strictEqual(typeof MAX_CRASH_ENTRIES, "number");
  assert.ok(MAX_CRASH_ENTRIES > 0);
  assert.strictEqual(PREFIX, "clawd");
});
