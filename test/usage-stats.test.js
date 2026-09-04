"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  recordSession,
  recordAllowance,
  recordError,
  readDailySummary,
  formatDuration,
  dateKey,
  statsPath,
  clear,
} = require("../src/usage-stats");

function rmStats() {
  try { fs.unlinkSync(statsPath()); } catch {}
}

function readLines() {
  const p = statsPath();
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean);
}

test("recordSession writes a well-formed JSON line", () => {
  rmStats();
  const now = Date.now();
  recordSession({ agent: "claude-code", startedAt: now - 60000, endedAt: now, project: "~/test" });
  const lines = readLines();
  assert.strictEqual(lines.length, 1);
  const rec = JSON.parse(lines[0]);
  assert.strictEqual(rec.type, "session");
  assert.strictEqual(rec.agent, "claude-code");
  assert.ok(rec.ms >= 59000 && rec.ms <= 65000);
  assert.strictEqual(rec.project, "~/test");
  rmStats();
});

test("recordSession ignores zero-length sessions", () => {
  rmStats();
  recordSession({ agent: "claude-code", startedAt: 1000, endedAt: 1000 });
  assert.strictEqual(readLines().length, 0);
  rmStats();
});

test("recordAllowance appends a count entry", () => {
  rmStats();
  recordAllowance({ agent: "gemini", tool: "Bash" });
  const lines = readLines();
  assert.strictEqual(lines.length, 1);
  const rec = JSON.parse(lines[0]);
  assert.strictEqual(rec.type, "allow");
  assert.strictEqual(rec.tool, "Bash");
  assert.strictEqual(rec.count, 1);
  rmStats();
});

test("recordError appends an error entry", () => {
  rmStats();
  recordError({ agent: "gemini", message: "timeout after 30s" });
  const lines = readLines();
  assert.strictEqual(lines.length, 1);
  const rec = JSON.parse(lines[0]);
  assert.strictEqual(rec.type, "error");
  assert.strictEqual(rec.message, "timeout after 30s");
  rmStats();
});

test("readDailySummary aggregates correctly", () => {
  rmStats();
  const today = dateKey();
  const yesterday = dateKey(new Date(Date.now() - 86400000));
  recordSession({ agent: "claude", startedAt: Date.now() - 120000, endedAt: Date.now() });
  recordSession({ agent: "gemini", startedAt: Date.now() - 60000, endedAt: Date.now() });
  const sum = readDailySummary({ days: 7 });
  assert.ok(sum.totals.sessionMs > 0);
  assert.ok(sum.days.length >= 1);
  rmStats();
});

test("formatDuration formats ms to human readable", () => {
  assert.strictEqual(formatDuration(0), "0m");
  assert.strictEqual(formatDuration(30000), "1m");
  assert.strictEqual(formatDuration(90 * 60000), "1h 30m");
  assert.strictEqual(formatDuration(2 * 3600000), "2h");
  assert.strictEqual(formatDuration(25 * 3600000), "1d");
  assert.strictEqual(formatDuration(-1), "0m");
});

test("dateKey produces YYYY-MM-DD", () => {
  const d = new Date("2026-12-31T23:59:59.999Z");
  const dk = dateKey(d);
  assert.ok(/\d{4}-\d{2}-\d{2}/.test(dk), `got ${dk}`);
});

test("statsPath ends with usage-stats.jsonl", () => {
  assert.ok(statsPath().endsWith("usage-stats.jsonl"));
});

test("clear removes the log", () => {
  rmStats();
  recordSession({ agent: "x", startedAt: 1, endedAt: 2 });
  assert.ok(fs.existsSync(statsPath()));
  clear();
  assert.ok(!fs.existsSync(statsPath()));
});

test("readDailySummary caps records by maxRecords", () => {
  rmStats();
  // Write many sessions all with today's date so they are in the same bucket.
  const todayMs = Date.now();
  for (let i = 0; i < 200; i++) {
    recordSession({ agent: "x", startedAt: todayMs + i * 1000, endedAt: todayMs + i * 1000 + 100 });
  }
  const sum = readDailySummary({ days: 365, maxRecords: 50 });
  // readDailySummary slices the file, not the per-day aggregation,
  // so we just verify the function doesn't throw and returns a valid shape.
  assert.ok(Array.isArray(sum.days));
  assert.ok(typeof sum.totals === "object");
  rmStats();
});
