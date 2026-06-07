#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DEFAULT_DOWNLOAD_TIMEOUT_MS = 180000;
const DEFAULT_DOWNLOAD_RETRY_LIMIT = 2;

function getPlatformExecutable(platform) {
  switch (platform) {
    case "darwin":
    case "mas":
      return path.join("Electron.app", "Contents", "MacOS", "Electron");
    case "freebsd":
    case "linux":
    case "openbsd":
      return "electron";
    case "win32":
      return "electron.exe";
    default:
      throw new Error(`Electron builds are not available for platform: ${platform}`);
  }
}

function resolveElectronPackageRoot() {
  return path.dirname(require.resolve("electron/package.json"));
}

function readPositiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

async function prepareElectronModuleForTests(options = {}) {
  const platform = options.platform || process.platform;
  const packageRoot = options.packageRoot || resolveElectronPackageRoot();
  const fsImpl = options.fs || fs;
  const executableRelativePath = getPlatformExecutable(platform);
  await fsImpl.promises.writeFile(
    path.join(packageRoot, "path.txt"),
    executableRelativePath
  );
  return {
    ok: true,
    testStub: true,
    path: path.join(packageRoot, "dist", executableRelativePath),
  };
}

async function installElectronRuntime(options = {}) {
  const env = options.env || process.env;
  const platform = options.platform || env.npm_config_platform || os.platform();
  const arch = options.arch || env.npm_config_arch || os.arch();
  const packageRoot = options.packageRoot || resolveElectronPackageRoot();
  const packageInfo = options.packageInfo || require(path.join(packageRoot, "package.json"));
  const checksums = options.checksums || require(path.join(packageRoot, "checksums.json"));
  const fsImpl = options.fs || fs;
  const executableRelativePath = getPlatformExecutable(platform);
  const distPath = path.join(packageRoot, "dist");
  const executablePath = path.join(distPath, executableRelativePath);
  const pathFile = path.join(packageRoot, "path.txt");

  await fsImpl.promises.mkdir(distPath, { recursive: true });
  if (fsImpl.existsSync(executablePath)) {
    await fsImpl.promises.writeFile(pathFile, executableRelativePath);
    return { ok: true, existing: true, path: executablePath };
  }

  const downloadArtifact = options.downloadArtifact
    || require("@electron/get").downloadArtifact;
  const extract = options.extract || require("extract-zip");
  const archivePath = await downloadArtifact({
    version: packageInfo.version,
    artifactName: "electron",
    platform,
    arch,
    cacheRoot: env.electron_config_cache,
    checksums,
    downloadOptions: {
      timeout: {
        request: readPositiveInteger(
          env.CLAWD_ELECTRON_DOWNLOAD_TIMEOUT_MS,
          DEFAULT_DOWNLOAD_TIMEOUT_MS
        ),
      },
      retry: {
        limit: readPositiveInteger(
          env.CLAWD_ELECTRON_DOWNLOAD_RETRY_LIMIT,
          DEFAULT_DOWNLOAD_RETRY_LIMIT
        ),
      },
    },
  });

  await extract(archivePath, { dir: distPath });
  await fsImpl.promises.writeFile(pathFile, executableRelativePath);

  if (!fsImpl.existsSync(executablePath)) {
    throw new Error(`Electron executable was not found after installation: ${executablePath}`);
  }

  return { ok: true, existing: false, path: executablePath };
}

async function runInstallElectronCli(options = {}) {
  const argv = options.argv || process.argv.slice(2);
  const install = options.installElectronRuntime
    || (argv.includes("--test-stub")
      ? prepareElectronModuleForTests
      : installElectronRuntime);
  const setIntervalImpl = options.setInterval || setInterval;
  const clearIntervalImpl = options.clearInterval || clearInterval;
  const stdout = options.stdout || process.stdout;
  const stderr = options.stderr || process.stderr;
  const processRef = options.process || process;
  const keepAliveHandle = setIntervalImpl(() => {}, 1000);

  try {
    const result = await install();
    stdout.write(`Electron runtime ready: ${result.path}\n`);
    return result;
  } catch (error) {
    stderr.write(`${error.stack || error.message}\n`);
    processRef.exitCode = 1;
    return { ok: false, error };
  } finally {
    clearIntervalImpl(keepAliveHandle);
  }
}

if (require.main === module) {
  runInstallElectronCli();
}

module.exports = {
  DEFAULT_DOWNLOAD_RETRY_LIMIT,
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  getPlatformExecutable,
  installElectronRuntime,
  prepareElectronModuleForTests,
  readPositiveInteger,
  resolveElectronPackageRoot,
  runInstallElectronCli,
};
