#!/usr/bin/env node
"use strict";

const childProcess = require("node:child_process");
const fs = require("node:fs");

function resolveInstallScriptPath() {
  return require.resolve("electron/install.js");
}

function resolveElectronPath() {
  return require("electron");
}

function installElectronRuntime(options = {}) {
  const env = { ...(options.env || process.env) };
  delete env.ELECTRON_SKIP_BINARY_DOWNLOAD;

  const execPath = options.execPath || process.execPath;
  const installScriptPath = options.installScriptPath || resolveInstallScriptPath();
  const spawnSync = options.spawnSync || childProcess.spawnSync;
  const result = spawnSync(execPath, [installScriptPath], {
    env,
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Electron installer exited with status ${String(result.status)}`);
  }

  let electronPath;
  try {
    electronPath = (options.resolveElectronPath || resolveElectronPath)();
  } catch (error) {
    throw new Error(`Electron runtime verification failed: ${error.message}`, { cause: error });
  }

  const existsSync = options.existsSync || fs.existsSync;
  if (!electronPath || !existsSync(electronPath)) {
    throw new Error(`Electron executable was not found after installation: ${String(electronPath)}`);
  }

  return { ok: true, path: electronPath };
}

if (require.main === module) {
  try {
    const result = installElectronRuntime();
    process.stdout.write(`Electron runtime ready: ${result.path}\n`);
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  installElectronRuntime,
  resolveElectronPath,
  resolveInstallScriptPath,
};
