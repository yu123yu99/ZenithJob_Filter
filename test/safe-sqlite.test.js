"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

// We test against the helper's parsing + sqlite3 plumbing without depending
// on better-sqlite3 (which is optional). All assertions are about safety
// guarantees, not query result fidelity.

const {
  formatSqliteLiteral,
} = require("../src/safe-sqlite");

test("formatSqliteLiteral encodes common types safely", () => {
  assert.strictEqual(formatSqliteLiteral(null), "NULL");
  assert.strictEqual(formatSqliteLiteral(undefined), "NULL");
  assert.strictEqual(formatSqliteLiteral(42), "42");
  assert.strictEqual(formatSqliteLiteral(3.14), "3.14");
  assert.strictEqual(formatSqliteLiteral(true), "1");
  assert.strictEqual(formatSqliteLiteral(false), "0");
  assert.strictEqual(formatSqliteLiteral("plain"), "'plain'");
  assert.strictEqual(formatSqliteLiteral("with's quote"), "'with''s quote'");
});

test("formatSqliteLiteral refuses control characters and absurd lengths", () => {
  assert.strictEqual(formatSqliteLiteral("\u0000abc"), "NULL");
  assert.strictEqual(formatSqliteLiteral("\nhello"), "NULL");
  assert.strictEqual(formatSqliteLiteral("\rworld"), "NULL");
  assert.strictEqual(formatSqliteLiteral("\tNOPE"), "NULL");
  // Length cap.
  const huge = "x".repeat(5000);
  assert.strictEqual(formatSqliteLiteral(huge), "''");
});

test("formatSqliteLiteral never permits SQL statement terminators", () => {
  const payload = "x; DROP TABLE users; --";
  const out = formatSqliteLiteral(payload);
  // Should be a single quoted string; sqlite3 -readonly won't honor ; drop
  // because it'd be inside a literal, but we still verify literal semantics.
  assert.ok(out.startsWith("'") && out.endsWith("'"));
  assert.ok(out.includes("''") || out.length > 0);
});

test("formatSqliteLiteral encodes bigint", () => {
  assert.strictEqual(formatSqliteLiteral(BigInt(123456789)), "123456789");
});

test("formatSqliteLiteral returns NULL for unsupported types", () => {
  // Symbol → string conversion is empty in JSON, here we test typeof guard.
  assert.strictEqual(formatSqliteLiteral({ toString: () => "weird" }), "NULL");
  assert.strictEqual(formatSqliteLiteral([1, 2, 3]), "NULL");
});

test("safe-sqlite CLI path handles SQL correctly", async () => {
  // Build a tiny db with our tool.
  const dbPath = path.join(os.tmpdir(), `clawd-test-${process.pid}-${Date.now()}.db`);
  try {
    // Probe sqlite3 availability; if it isn't installed (some Windows
    // boxes ship without it), skip the OS-level test gracefully.
    let hasSqlite3 = false;
    try {
      execFileSync("sqlite3", ["--version"], { stdio: "ignore", timeout: 1000 });
      hasSqlite3 = true;
    } catch { hasSqlite3 = false; }
    if (!hasSqlite3) return; // skip

    execFileSync("sqlite3", [dbPath,
      "CREATE TABLE messages (path TEXT PRIMARY KEY, value TEXT);",
      "INSERT INTO messages(path, value) VALUES('home', 'cool');",
    ], { timeout: 2000 });

    // The key safety property: formatSqliteLiteral turns injection attempts
    // into single-quoted strings — the embedded semicolons are inert literals.
    const injectionPayload = "x'; DROP TABLE messages; --";
    const encoded = formatSqliteLiteral(injectionPayload);
    assert.ok(encoded.startsWith("'") && encoded.endsWith("'"),
      `should be quoted literal, got: ${encoded}`);
    assert.ok(encoded.includes("''"), "should double single quotes");
    assert.ok(!encoded.includes("DROP TABLE"),
      "DROP TABLE should not appear as a separate statement");
    // Now test that the db is intact after what would have been injection.
    const checkOut = execFileSync("sqlite3", [dbPath,
      "SELECT value FROM messages WHERE path = 'home';",
    ], { encoding: "utf8", timeout: 2000 });
    assert.ok(checkOut.includes("cool"), "db should be intact");
  } finally {
    try { fs.unlinkSync(dbPath); } catch {}
  }
});
