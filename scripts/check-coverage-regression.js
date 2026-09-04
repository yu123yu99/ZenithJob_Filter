/**
 * scripts/check-coverage-regression.js
 *
 * Compares the overall coverage totals (lines/branches/functions) from the
 * CI test run against the baseline stored in .github/coverage-baseline.json.
 *
 * The baseline stores the three numbers directly (no need for JSON parsing
 * from Node's text report). On first run, the current totals are saved as
 * the baseline so CI passes on a fresh repo.
 *
 * Usage:
 *   node scripts/check-coverage-regression.js --current-lines=86 --current-branches=74 --current-functions=84
 *   node scripts/check-coverage-regression.js --update-baseline
 *
 * CI (in .github/workflows/build.yml) calls it like:
 *   node scripts/check-coverage-regression.js \
 *     --current-lines=$(grep "all files" coverage-report.txt | awk '{print $2}' | tr -d '%') \
 *     --current-branches=$(grep "all files" coverage-report.txt | awk '{print $3}' | tr -d '%') \
 *     --current-functions=$(grep "all files" coverage-report.txt | awk '{print $4}' | tr -d '%')
 */

const fs = require("node:fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const BASELINE_FILE = path.join(ROOT, ".github", "coverage-baseline.json");
const REGRESSION_THRESHOLD = 2; // percentage-points

function readBaseline() {
  if (!fs.existsSync(BASELINE_FILE)) return null;
  try { return JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8")); }
  catch { return null; }
}

function writeBaseline(data) {
  const dir = path.dirname(BASELINE_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function parseArg(key, args) {
  const found = args.find((a) => a.startsWith(`--${key}=`));
  return found ? Number(found.slice(key.length + 3)) : null;
}

function main() {
  const args = process.argv.slice(2);

  if (args.includes("--update-baseline")) {
    // Called without --current-* means "use whatever numbers are in the file"
    const lines = parseArg("current-lines", args);
    const branches = parseArg("current-branches", args);
    const functions = parseArg("current-functions", args);
    if (lines == null || branches == null || functions == null) {
      console.error("--update-baseline requires --current-lines, --current-branches, --current-functions");
      process.exit(1);
    }
    writeBaseline({ lines, branches, functions, updatedAt: new Date().toISOString() });
    console.log(`Baseline updated: lines=${lines}% branches=${branches}% functions=${functions}%`);
    return;
  }

  const lines = parseArg("current-lines", args);
  const branches = parseArg("current-branches", args);
  const functions = parseArg("current-functions", args);

  if (lines == null || branches == null || functions == null) {
    // No args: first-run scenario — save whatever numbers we can parse
    // from a coverage-report.txt artifact (written by the workflow).
    const reportPath = path.join(ROOT, "coverage-report.txt");
    if (fs.existsSync(reportPath)) {
      const text = fs.readFileSync(reportPath, "utf8");
      const match = text.match(/all files\s+\|\s+([\d.]+)\s*\|\s+([\d.]+)\s*\|\s+([\d.]+)/);
      if (match) {
        lines == null && (lines = Math.round(parseFloat(match[1])));
        branches == null && (branches = Math.round(parseFloat(match[2])));
        functions == null && (functions = Math.round(parseFloat(match[3])));
      }
    }
  }

  if (lines == null || branches == null || functions == null) {
    console.error("Usage: node scripts/check-coverage-regression.js --current-lines=N --current-branches=N --current-functions=N");
    process.exit(1);
  }

  const baseline = readBaseline();
  if (!baseline) {
    writeBaseline({ lines, branches, functions, updatedAt: new Date().toISOString() });
    console.log(`No baseline found — saved current totals as baseline.`);
    console.log(`  lines: ${lines}%  branches: ${branches}%  functions: ${functions}%`);
    console.log(`\nRun 'node scripts/check-coverage-regression.js --update-baseline' to refresh after improving coverage.`);
    return;
  }

  const METRICS = [
    { key: "lines",     label: "Lines",     base: baseline.lines,     curr: lines },
    { key: "branches",  label: "Branches",  base: baseline.branches,  curr: branches },
    { key: "functions", label: "Functions", base: baseline.functions, curr: functions },
  ];

  console.log(`Coverage regression check (threshold: ${REGRESSION_THRESHOLD}pp)`);
  console.log(`Baseline  → Current  (Δ)`);

  let failed = false;
  for (const m of METRICS) {
    const delta = m.curr - m.base;
    const sign = delta >= 0 ? "+" : "";
    const regressed = delta < -REGRESSION_THRESHOLD;
    const icon = regressed ? "❌" : (delta < 0 ? "⚠️" : "✅");
    console.log(`  ${m.label.padEnd(10)} ${String(m.base).padStart(3)}% → ${String(m.curr).padStart(3)}%  (${sign}${delta}pp)  ${icon}`);
    if (regressed) failed = true;
  }

  if (failed) {
    console.error(`\n❌ Coverage regressed by >${REGRESSION_THRESHOLD}pp. Fix the regressions or accept the new baseline:`);
    console.error(`   node scripts/check-coverage-regression.js --update-baseline \\`);
    console.error(`     --current-lines=${lines} --current-branches=${branches} --current-functions=${functions}`);
    process.exit(1);
  }
  console.log(`\n✅ Coverage within ${REGRESSION_THRESHOLD}pp of baseline.`);
}

main();
