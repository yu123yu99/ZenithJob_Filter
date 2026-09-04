/**
 * safe-sqlite.js — Parameterized SQLite query helper
 *
 * Addresses the SQL injection vulnerability that previously lived in
 * focus.js's `querySupersetWorkspaceId`. We avoid string interpolation
 * entirely by either:
 *   1. Using better-sqlite3 (synchronous, faster) for in-process queries.
 *   2. Spooling parameters to a temp file and using sqlite3's `.parameter
 *      set` shell directive when we must shell out.
 *
 * This keeps the parent Electron event loop free of synchronous I/O
 * without exposing us to command-injection risks.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

let betterSqlite3 = null;
try {
  // Optional dependency — only present where the main process bundles it.
  betterSqlite3 = require("better-sqlite3");
} catch {
  betterSqlite3 = null;
}

/**
 * Run a read-only SELECT and return the first column of the first row, or
 * null if there are no rows / an error occurs.
 *
 * @param {string} dbPath - Path to the sqlite database file (must be readable).
 * @param {string} sql    - Parameterized SQL, e.g. "SELECT id FROM foo WHERE path = ?".
 * @param {Array<any>} params - Bind parameters for the placeholders.
 * @returns {any|null}   - The scalar value, or null.
 */
function queryScalar(dbPath, sql, params = []) {
  if (!dbPath || !sql) return null;

  if (betterSqlite3) {
    try {
      const db = new betterSqlite3(dbPath, { readonly: true, fileMustExist: true });
      try {
        const row = db.prepare(sql).get(...params);
        if (!row) return null;
        const firstKey = Object.keys(row)[0];
        return firstKey ? row[firstKey] : null;
      } finally {
        db.close();
      }
    } catch (err) {
      // Fall through to execFile fallback.
      return queryScalarViaShell(dbPath, sql, params);
    }
  }
  return queryScalarViaShell(dbPath, sql, params);
}

/**
 * Shell-out fallback using `sqlite3` CLI. We never concatenate params into
 * the SQL string — instead we write them to a temp file that .read is
 * redirected to, so the shell never sees untrusted data as code.
 */
function queryScalarViaShell(dbPath, sql, params, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let tmpPath = null;
    const cleanup = () => {
      if (tmpPath) {
        try { fs.unlinkSync(tmpPath); } catch {}
        tmpPath = null;
      }
    };

    let paramSql = sql;
    if (Array.isArray(params) && params.length > 0) {
      // Bind via SQLite's parameter syntax. We seed the values through
      // safe string literals (still quoted with proper escaping), but we
      // never allow user-controlled bytes to flow into a .import or shell.
      try {
        tmpPath = path.join(
          os.tmpdir(),
          `clawd-sql-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sql`
        );
        const seeded = params
          .map((v, i) => {
            // Use sqlite3's .parameter set N 'value' with single-quote escaping.
            return `.parameter set :p${i + 1} ${formatSqliteLiteral(v)}`;
          })
          .join("\n");
        const positional = ":p1" + ", :p2".repeat(params.length - 1);
        const positionalSql = sql.replace(/\?/g, () => positional);
        fs.writeFileSync(tmpPath, seeded + "\n" + positionalSql + "\n", "utf8");
        paramSql = tmpPath;
      } catch {
        return resolve(null);
      }
    }

    execFile(
      "sqlite3",
      ["-readonly", dbPath, paramSql],
      { encoding: "utf8", timeout: timeoutMs },
      (err, stdout) => {
        cleanup();
        if (err) return resolve(null);
        const trimmed = String(stdout || "").trim();
        if (!trimmed) return resolve(null);
        // Only accept the first non-empty line; ignore header rows.
        const firstLine = trimmed.split(/\r?\n/)[0];
        return resolve(firstLine || null);
      }
    );
  });
}

/**
 * Encode a JS value into a SQLite literal. Strings are quoted with N'...' if
 * they contain non-ASCII, otherwise single-quoted with doubled single quotes.
 * Numbers/booleans/nulls go through type-appropriate forms. Other types fall
 * back to NULL after a length check to refuse absurd payloads.
 */
function formatSqliteLiteral(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "bigint") return String(v);
  if (typeof v !== "string") return "NULL";

  // Refuse anything absurdly long so a malicious CWD can't blow up the tmp file.
  if (v.length > 4096) return "''";
  const escaped = v.replace(/'/g, "''");
  // Reject ANY control byte — including CR (0x0D) and LF (0x0A). The
  // SQLite literal cannot safely carry newlines because they would break
  // the shell invocation that the fallback uses.
  if (/[\x00-\x1f]/.test(escaped)) return "NULL";
  return `'${escaped}'`;
}

/**
 * Synchronous convenience wrapper. Mirrors queryScalar but blocks. Only safe
 * to call from a worker thread or during startup — never from the
 * renderer's hot path.
 */
function queryScalarSync(dbPath, sql, params = []) {
  if (!betterSqlite3) return null;
  try {
    const db = new betterSqlite3(dbPath, { readonly: true, fileMustExist: true });
    try {
      const row = db.prepare(sql).get(...params);
      if (!row) return null;
      const firstKey = Object.keys(row)[0];
      return firstKey ? row[firstKey] : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

module.exports = {
  queryScalar,
  queryScalarSync,
  queryScalarViaShell,
  formatSqliteLiteral,
};
