const { spawnSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const path = require("node:path");

const testDir = __dirname;
const files = readdirSync(testDir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => path.join(testDir, name));
const useCoverage = process.argv.includes("--coverage");

if (files.length === 0) {
  console.error("No test/*.test.js files found.");
  process.exit(1);
}

const nodeArgs = [];
if (useCoverage) {
  nodeArgs.push(
    "--experimental-test-coverage",
    "--test-coverage-lines=80",
    "--test-coverage-branches=65",
    "--test-coverage-functions=75"
  );
}
nodeArgs.push("--test", ...files);

const result = spawnSync(process.execPath, nodeArgs, {
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status == null ? 1 : result.status);
