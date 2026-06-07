"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const SKIP_DIRS = new Set([
  ".git",
  ".codegraph",
  "coverage",
  "dist",
  "node_modules",
]);

function collectJavaScriptFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJavaScriptFiles(fullPath, out);
    } else if (entry.isFile() && /\.(?:js|mjs)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

function checkFile(filePath) {
  return new Promise((resolve) => {
    const source = fs.readFileSync(filePath, "utf8");
    const isEsm = filePath.endsWith(".mjs") || /^\s*(?:import|export)\s/m.test(source);
    const args = isEsm
      ? ["--input-type=module", "--check"]
      : ["--check", filePath];
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: [isEsm ? "pipe" : "ignore", "ignore", "pipe"],
    });
    if (isEsm) child.stdin.end(source);
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (err) => resolve({ filePath, error: err.message }));
    child.on("close", (code) => {
      resolve(code === 0 ? null : { filePath, error: stderr.trim() || `exit ${code}` });
    });
  });
}

async function main() {
  const files = collectJavaScriptFiles(ROOT).sort();
  const failures = [];
  let nextIndex = 0;
  const workerCount = Math.min(8, Math.max(1, os.cpus().length), files.length);

  async function worker() {
    while (nextIndex < files.length) {
      const filePath = files[nextIndex++];
      const failure = await checkFile(filePath);
      if (failure) failures.push(failure);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, worker));
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`Syntax error: ${path.relative(ROOT, failure.filePath)}`);
      console.error(failure.error);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`Syntax check passed for ${files.length} JavaScript files.`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
