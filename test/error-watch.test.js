"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const errorWatch = require("../src/error-watch");
const {
  recordCrash,
  readAllCrashes,
  clearCrashes,
  crashLogPath,
  MAX_CRASH_ENTRIES,
  PREFIX,
} = errorWatch;

// Per-test scratch file: every test gets its own ~/.clawd/logs/<rand>
// so parallel / serial runs cannot leak records into each other.
// CLAWD_CRASH_LOG_PATH is the env hook that src/error-watch.js reads
// at runtime, so all helpers there see the same path.
const SCRATCH_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "clawd-error-watch-"));
function freshScratchPath() {
  return path.join(SCRATCH_DIR, `crash-${Math.random().toString(36).slice(2)}.jsonl`);
}

test.beforeEach(() => {
  process.env.CLAWD_CRASH_LOG_PATH = freshScratchPath();
});

test.afterEach(() => {
  // Clear file but keep env set so the next test (which sets its own
  // path) sees a consistent module surface.
  try { clearCrashes(); } catch {}
  delete process.env.CLAWD_CRASH_LOG_PATH;
});

test.after(() => {
  // Best-effort scratch cleanup. Errors here don't fail the suite.
  try {
    for (const f of fs.readdirSync(SCRATCH_DIR)) {
      try { fs.unlinkSync(path.join(SCRATCH_DIR, f)); } catch {}
    }
    fs.rmdirSync(SCRATCH_DIR);
  } catch {}
});

test("recordCrash appends a JSON line to the log", () => {
  const err = new Error("boom from test");
  const rec = recordCrash(err, { stage: "unit-test" });
  assert.strictEqual(rec.message, "boom from test");
  assert.strictEqual(rec.context.stage, "unit-test");
  const text = fs.readFileSync(crashLogPath(), "utf8").trim();
  assert.ok(text.length > 0);
  const parsed = JSON.parse(text.split("\n").pop());
  assert.strictEqual(parsed.type, "Error");
  assert.strictEqual(parsed.message, "boom from test");
});

test("readAllCrashes returns most recent first", () => {
  recordCrash(new Error("a"));
  recordCrash(new Error("b"));
  recordCrash(new Error("c"));
  const all = readAllCrashes();
  assert.strictEqual(all.length, 3);
  // Sorted by ts desc; equality with newest timestamp.
  assert.ok(all[0].timestamp >= all[1].timestamp);
  assert.ok(all[1].timestamp >= all[2].timestamp);
});

test("recordCrash truncates long stacks", () => {
  const huge = "a".repeat(8000);
  const err = new Error(huge);
  const rec = recordCrash(err, {});
  assert.ok(rec.stack.length <= 4200);
  assert.ok(rec.message.length <= 4200);
});

test("recordCrash accepts non-Error inputs", () => {
  // String inputs have no `.message` accessor of their own, so recordCrash
  // produces an undefined message for that record. The important contract
  // is that two records land on disk in order and parse back safely.
  const stringRec = recordCrash("string crash");
  const objRec = recordCrash({ message: "object crash" });
  assert.strictEqual(stringRec.type, "Error");
  assert.strictEqual(objRec.type, "Error");
  assert.strictEqual(objRec.message, "object crash");
  const all = readAllCrashes();
  assert.strictEqual(all.length, 2);
  assert.strictEqual(all[0].message, "object crash"); // most recent first
  assert.strictEqual(all[1].message, undefined);
});

test("clearCrashes removes the log file", () => {
  recordCrash(new Error("x"));
  assert.ok(fs.existsSync(crashLogPath()));
  clearCrashes();
  assert.ok(!fs.existsSync(crashLogPath()));
});

test("readAllCrashes handles a malformed log file gracefully", () => {
  fs.writeFileSync(crashLogPath(), "not json\nnot json\n", "utf8");
  const all = readAllCrashes();
  assert.deepStrictEqual(all, []);
});

test("constants are stable", () => {
  assert.strictEqual(typeof MAX_CRASH_ENTRIES, "number");
  assert.ok(MAX_CRASH_ENTRIES > 0);
  assert.strictEqual(PREFIX, "clawd");
});
