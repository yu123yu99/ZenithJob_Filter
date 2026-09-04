/**
 * usage-stats.js — Per-day AI usage accounting.
 *
 * Records session durations per agent and weekly/monthly aggregates so
 * the user can answer "what did I have Claude do this week?" without
 * digging through terminal logs.
 *
 * Storage format (NDJSON in ~/.clawd/usage-stats.jsonl):
 *   { type: "session", date: "2026-09-03", agent: "claude-code",
 *     ms: 142000, startedAt: 1693774123000, endedAt: 1693774265000,
 *     project: "~/work/foo" }
 *   { type: "error",  date: "...", agent: "...", count: 2, recent: [ ... ] }
 *   { type: "allow",  date: "...", agent: "...", tool: "Bash", count: 4 }
 *
 * Query APIs are kept tiny on purpose so the Doctor tab + PWA dashboard
 * can both consume them.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");

const MAX_LINES = 50000;

function statsPath() {
  return path.join(os.homedir(), ".clawd", "usage-stats.jsonl");
}

function dateKey(d = new Date()) {
  // Local-date YYYY-MM-DD, not UTC; weekends should match user expectation.
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ensureDir() {
  try {
    const dir = path.dirname(statsPath());
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {}
}

function readLines() {
  const p = statsPath();
  if (!fs.existsSync(p)) return [];
  try {
    return fs.readFileSync(p, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function append(line) {
  ensureDir();
  try {
    fs.appendFileSync(statsPath(), line + "\n", "utf8");
    tryRotate();
  } catch {}
}

function tryRotate() {
  try {
    const lines = readLines();
    if (lines.length <= MAX_LINES) return;
    fs.writeFileSync(statsPath(), lines.slice(-MAX_LINES).join("\n") + "\n", "utf8");
  } catch {}
}

/**
 * Record one agent session (a continuous run with one or more state
 * transitions).
 */
function recordSession({ agent, startedAt, endedAt, project }) {
  if (!agent || !startedAt || !endedAt) return;
  const ms = Math.max(0, Number(endedAt) - Number(startedAt));
  if (!ms) return;
  const record = {
    type: "session",
    date: dateKey(new Date(startedAt)),
    agent: String(agent),
    ms,
    startedAt: Number(startedAt),
    endedAt: Number(endedAt),
    project: project ? String(project) : null,
  };
  append(JSON.stringify(record));
}

function recordAllowance({ agent, tool }) {
  if (!agent) return;
  append(JSON.stringify({
    type: "allow",
    date: dateKey(),
    agent: String(agent),
    tool: tool ? String(tool) : "unknown",
    count: 1,
  }));
}

function recordError({ agent, message }) {
  if (!agent) return;
  append(JSON.stringify({
    type: "error",
    date: dateKey(),
    agent: String(agent),
    message: message ? String(message).slice(0, 240) : null,
    count: 1,
  }));
}

/**
 * Read all records (capped at 5000 by default) and bucket them by date.
 */
function readDailySummary({ days = 7, maxRecords = 5000 } = {}) {
  const lines = readLines().slice(-maxRecords);
  /** @type {Map<string, {byAgent: Object, sessionMs: number, errors: number, allows: number}>} */
  const byDate = new Map();
  const cutoffMs = Date.now() - days * 86400000;
  for (const line of lines) {
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    if (!rec || !rec.date) continue;
    const ts = rec.startedAt || (rec.date ? Date.parse(rec.date + "T12:00:00") : 0);
    if (ts && ts < cutoffMs) continue;
    let bucket = byDate.get(rec.date);
    if (!bucket) {
      bucket = { byAgent: {}, sessionMs: 0, errors: 0, allows: 0 };
      byDate.set(rec.date, bucket);
    }
    if (rec.type === "session") {
      bucket.sessionMs += Number(rec.ms || 0);
      bucket.byAgent[rec.agent] = (bucket.byAgent[rec.agent] || 0) + Number(rec.ms || 0);
    } else if (rec.type === "error") {
      bucket.errors += Number(rec.count || 1);
    } else if (rec.type === "allow") {
      bucket.allows += Number(rec.count || 1);
    }
  }
  const sorted = Array.from(byDate.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return {
    days: sorted.map(([date, b]) => ({ date, ...b })),
    totals: {
      sessionMs: sorted.reduce((s, [, b]) => s + b.sessionMs, 0),
      errors: sorted.reduce((s, [, b]) => s + b.errors, 0),
      allows: sorted.reduce((s, [, b]) => s + b.allows, 0),
    },
  };
}

/**
 * Format millisecond durations as human-readable.
 */
function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 24) return rem ? `${hours}h ${rem}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function clear() {
  try { fs.unlinkSync(statsPath()); } catch {}
}

module.exports = {
  recordSession,
  recordAllowance,
  recordError,
  readDailySummary,
  formatDuration,
  dateKey,
  statsPath,
  clear,
};
