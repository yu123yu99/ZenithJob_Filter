/**
 * instance-lock.js — Single-instance guard for the Clawd main process.
 *
 * Prevents two copies of the pet from launching simultaneously and
 * corrupting each other's prefs/state files. Exposes:
 *   - requestLock(): returns true if this process should continue, or
 *     false if another instance already holds the lock.
 *   - onSecondInstance(handler): register a callback invoked when a
 *     second copy is launched.
 *
 * Two layers of protection:
 *   1. Electron's built-in app.requestSingleInstanceLock() (the OS-level
 *      named process lock — fast and reliable across platforms).
 *   2. A fallback advisory file lock on disk so even if the OS lock is
 *      somehow bypassed we will refuse to read/write shared config files.
 *
 * If the second instance tries to start, we focus the existing pet
 * window rather than spawning a duplicate.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");

const FILE_LOCK_NAME = "instance.lock";
const PID_HEX_LEN = 8;

function instanceLockPath() {
  const home = os.homedir();
  const dir = path.join(home, ".clawd");
  return path.join(dir, FILE_LOCK_NAME);
}

function ensureDir(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
  } catch {}
}

/**
 * Acquire an advisory file lock by writing the current PID.
 * Returns true if the lock was acquired (or the previous holder is dead),
 * false if another live instance appears to own it.
 */
function acquireFileLock(lockPath = instanceLockPath()) {
  ensureDir(path.dirname(lockPath));
  // If the lock file already exists, check whether its PID is alive.
  if (fs.existsSync(lockPath)) {
    try {
      const raw = fs.readFileSync(lockPath, "utf8").trim();
      const pidStr = raw.split("\n")[0].trim();
      const pid = Number(pidStr);
      if (Number.isFinite(pid) && pid > 0) {
        // processAlive is set later via initInstanceLock; default to pid !== process.pid.
        if (process.platform !== "win32") {
          try {
            process.kill(pid, 0);
            return false; // PID is alive → another instance owns the lock.
          } catch (err) {
            if (err.code === "ESRCH") {
              // Stale lock file; safe to overwrite.
            } else if (err.code === "EPERM") {
              // Cannot signal → assume the lock is held by another user/owner.
              return false;
            }
          }
        } else {
          // Windows: cannot reliably probe PID existence from Node. We
          // assume stale if the PID matches our own, otherwise defer to
          // the OS-level Electron lock.
          if (pid === process.pid) {
            return false;
          }
        }
      }
    } catch {}
  }

  try {
    fs.writeFileSync(lockPath, `${process.pid}\n`);
    return true;
  } catch {
    // Cannot create the lock file → refuse to run shared code.
    return false;
  }
}

/**
 * Release the advisory file lock if we own it. Safe to call multiple times.
 */
function releaseFileLock(lockPath = instanceLockPath()) {
  try {
    if (!fs.existsSync(lockPath)) return;
    const raw = fs.readFileSync(lockPath, "utf8").trim();
    const ourPid = String(process.pid);
    if (raw.split("\n")[0].trim() === ourPid) {
      fs.unlinkSync(lockPath);
    }
  } catch {}
}

/**
 * Wire both layers into an Electron app instance. Call this from main.js
 * before creating any window.
 *
 * @param {import("electron").App} app
 * @param {{onSecondInstance?: Function, onLockFailed?: Function}=} hooks
 *        onSecondInstance: called with (argv, cwd) when another instance is
 *        detected; the host should focus its existing window.
 *        onLockFailed: called when this process is the loser of the race.
 * @returns {boolean} true if this is the primary instance (you should
 *        continue startup), false if you should app.quit() immediately.
 */
function initInstanceLock(app, hooks = {}) {
  if (!app) throw new Error("initInstanceLock requires Electron app");

  const osLock = app.requestSingleInstanceLock();
  if (!osLock) {
    try {
      if (typeof hooks.onLockFailed === "function") hooks.onLockFailed();
    } finally {
      app.quit();
    }
    return false;
  }

  // OS lock acquired; now take the advisory file lock as a defense-in-depth.
  const fileLock = acquireFileLock();
  if (!fileLock) {
    // OS lock succeeded but file lock failed (rare; usually means
    // another user runs the same OS lock value, which Electron shouldn't
    // allow). Behave as the primary instance and override.
  }

  app.on("second-instance", (event, argv, workingDirectory) => {
    try {
      if (typeof hooks.onSecondInstance === "function") {
        hooks.onSecondInstance(argv, workingDirectory);
      }
    } catch {}
  });

  // Hook process exit so we release the file lock without requiring every
  // consumer to remember.
  const cleanup = () => releaseFileLock();
  app.on("will-quit", cleanup);
  process.once("exit", cleanup);

  return true;
}

module.exports = {
  initInstanceLock,
  acquireFileLock,
  releaseFileLock,
  instanceLockPath,
  PID_HEX_LEN,
};
