/**
 * test/run-tests.js — entry point for `npm test` / `npm run test:coverage`.
 *
 * Supports three output modes:
 *   1. Default (no flags)          → stdio, exit code only
 *   2. --coverage                 → stdio + per-file coverage table
 *   3. --coverage --json-out FILE → same as above but also writes
 *      coverage/coverage-final.json (Node 20+ format) so downstream
 *      scripts (e.g. scripts/check-coverage-regression.js) can diff
 *      against a baseline.
 *
 * Coverage thresholds are only per-file guards (pass/fail gates);
 * overall total thresholds are enforced by check-coverage-regression.js.
 */

const { spawn } = require("node:child_process");
const { readdirSync, writeFileSync, mkdirSync, existsSync } = require("node:fs");
const path = require("path");

const testDir = __dirname;
const files = readdirSync(testDir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => path.join(testDir, name));

const useCoverage = process.argv.includes("--coverage");
const jsonOutArg = process.argv.find(
  (a) => a.startsWith("--json-out=")
);
const jsonOutPath = jsonOutArg
  ? path.resolve(jsonOutArg.slice("--json-out=".length))
  : null;

if (files.length === 0) {
  console.error("No test/*.test.js files found.");
  process.exit(1);
}

const nodeArgs = [];
if (useCoverage) {
  // Write JSON report so CI can diff against baseline.
  // --test-coverage-lines / --test-coverage-branches / --test-coverage-functions
  // are only per-file gates; overall totals are checked separately.
  nodeArgs.push(
    "--experimental-test-coverage",
    "--test-coverage-lines=80",
    "--test-coverage-branches=65",
    "--test-coverage-functions=75"
  );
  if (jsonOutPath) {
    nodeArgs.push("--test-coverage-report-type=json");
  }
}
nodeArgs.push("--test", ...files);

const child = spawn(process.execPath, nodeArgs, {
  stdio: ["ignore", "pipe", "pipe"],
});

let stdout = "";
let stderr = "";
child.stdout.on("data", (chunk) => {
  const txt = chunk.toString();
  stdout += txt;
  process.stdout.write(txt);
});
child.stderr.on("data", (chunk) => {
  const txt = chunk.toString();
  stderr += txt;
  process.stderr.write(txt);
});
child.on("close", (code) => {
  if (jsonOutPath) {
    try {
      const dir = path.dirname(jsonOutPath);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(jsonOutPath, stdout, "utf8");
    } catch {}
  }
  process.exitCode = code == null ? 1 : code;
});
