#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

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
  });

  await extract(archivePath, { dir: distPath });
  await fsImpl.promises.writeFile(pathFile, executableRelativePath);

  if (!fsImpl.existsSync(executablePath)) {
    throw new Error(`Electron executable was not found after installation: ${executablePath}`);
  }

  return { ok: true, existing: false, path: executablePath };
}

if (require.main === module) {
  installElectronRuntime()
    .then((result) => {
      process.stdout.write(`Electron runtime ready: ${result.path}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${error.stack || error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  getPlatformExecutable,
  installElectronRuntime,
  resolveElectronPackageRoot,
};
