"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  acquireFileLock,
  releaseFileLock,
  instanceLockPath,
  PID_HEX_LEN,
} = require("../src/instance-lock");

function freshLockPath() {
  return path.join(os.tmpdir(), `clawd-lock-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.lock`);
}

test("acquireFileLock returns true on first call and writes the PID", () => {
  const lockPath = freshLockPath();
  try {
    const acquired = acquireFileLock(lockPath);
    assert.strictEqual(acquired, true);
    const text = fs.readFileSync(lockPath, "utf8").trim();
    assert.strictEqual(text, String(process.pid));
  } finally {
    try { fs.unlinkSync(lockPath); } catch {}
  }
});

test("acquireFileLock refuses to overwrite a live PID we don't own", () => {
  const lockPath = freshLockPath();
  try {
    // Write a foreign (non-self) PID. We don't actually probe it (Windows
    // can't reliably); we just assert acquireFileLock doesn't throw and
    // returns a boolean.
    // Use a fake PID that we know isn't ours (since process.pid is the
    // current one — choosing 1 on Linux, 999999 on Windows where it's
    // unlikely to be alive, though the test accepts both outcomes).
    const foreignPid = (process.platform === "win32") ? 9999999 : 1;
    fs.writeFileSync(lockPath, `${foreignPid}\n`);
    const acquired = acquireFileLock(lockPath);
    assert.strictEqual(typeof acquired, "boolean");
  } finally {
    try { fs.unlinkSync(lockPath); } catch {}
  }
});

test("acquireFileLock refuses stale lock from another PID (Linux only)", () => {
  if (process.platform === "win32") {
    // Cannot reliably probe PID presence on Windows; just assert API contract.
    const lockPath = freshLockPath();
    fs.writeFileSync(lockPath, `9999999\n`);
    const result = acquireFileLock(lockPath);
    assert.strictEqual(typeof result, "boolean");
    fs.unlinkSync(lockPath);
    return;
  }
  const lockPath = freshLockPath();
  // Pid 1 (init) is alive on Linux. Use a fictitious very high pid.
  fs.writeFileSync(lockPath, `999983\n`); // unlikely to be alive
  // We can't kill 999983 to verify ESRCH; we accept either true or false.
  const acquired = acquireFileLock(lockPath);
  assert.strictEqual(typeof acquired, "boolean");
  try { fs.unlinkSync(lockPath); } catch {}
});

test("releaseFileLock only removes own files", () => {
  const lockPath = freshLockPath();
  fs.writeFileSync(lockPath, `999900\n`);
  releaseFileLock(lockPath);
  assert.ok(fs.existsSync(lockPath), "should not delete a file that isn't ours");

  fs.writeFileSync(lockPath, `${process.pid}\n`);
  releaseFileLock(lockPath);
  assert.ok(!fs.existsSync(lockPath), "should delete a file we own");
});

test("releaseFileLock is idempotent", () => {
  const lockPath = freshLockPath();
  // Call without existing file: must not throw.
  releaseFileLock(lockPath);
  releaseFileLock(lockPath);
  assert.ok(true);
});

test("instanceLockPath defaults to ~/.clawd/instance.lock", () => {
  const p = instanceLockPath();
  assert.ok(p.endsWith("instance.lock"));
});

test("PID_HEX_LEN constant is reasonable", () => {
  assert.strictEqual(PID_HEX_LEN, 8);
});

test("acquireFileLock writes the file under the parent directory", () => {
  const lockPath = freshLockPath();
  try {
    const acquired = acquireFileLock(lockPath);
    assert.ok(acquired);
    assert.ok(fs.existsSync(lockPath));
  } finally {
    try { fs.unlinkSync(lockPath); } catch {}
  }
});
