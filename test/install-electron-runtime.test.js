"use strict";

const assert = require("node:assert");
const path = require("node:path");
const test = require("node:test");

const installer = require("../scripts/install-electron-runtime");

test("installElectronRuntime downloads and registers Electron even when npm skipped it", async () => {
  const calls = {
    download: [],
    extract: [],
    mkdir: [],
    write: [],
  };
  let executableExists = false;
  const packageRoot = path.join("repo", "node_modules", "electron");
  const executablePath = path.join(packageRoot, "dist", "electron");

  const result = await installer.installElectronRuntime({
    env: {
      ELECTRON_SKIP_BINARY_DOWNLOAD: "1",
      ELECTRON_MIRROR: "https://example.invalid/",
    },
    platform: "linux",
    arch: "x64",
    packageRoot,
    packageInfo: { version: "41.0.2" },
    checksums: { "electron-v41.0.2-linux-x64.zip": "sha256" },
    downloadArtifact: async (options) => {
      calls.download.push(options);
      return path.join("cache", "electron.zip");
    },
    extract: async (archive, options) => {
      calls.extract.push({ archive, options });
      executableExists = true;
    },
    fs: {
      existsSync(filePath) {
        return filePath === executablePath && executableExists;
      },
      promises: {
        mkdir: async (...args) => calls.mkdir.push(args),
        writeFile: async (...args) => calls.write.push(args),
      },
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.path, executablePath);
  assert.equal(calls.download.length, 1);
  assert.deepEqual(calls.download[0], {
    version: "41.0.2",
    artifactName: "electron",
    platform: "linux",
    arch: "x64",
    cacheRoot: undefined,
    checksums: { "electron-v41.0.2-linux-x64.zip": "sha256" },
    downloadOptions: {
      timeout: { request: installer.DEFAULT_DOWNLOAD_TIMEOUT_MS },
      retry: { limit: installer.DEFAULT_DOWNLOAD_RETRY_LIMIT },
    },
  });
  assert.deepEqual(calls.extract, [{
    archive: path.join("cache", "electron.zip"),
    options: { dir: path.join(packageRoot, "dist") },
  }]);
  assert.deepEqual(calls.write, [[path.join(packageRoot, "path.txt"), "electron"]]);
});

test("installElectronRuntime reports download and binary verification failures", async () => {
  await assert.rejects(
    () => installer.installElectronRuntime({
      platform: "linux",
      arch: "x64",
      packageRoot: "/repo/node_modules/electron",
      packageInfo: { version: "41.0.2" },
      checksums: {},
      downloadArtifact: async () => {
        throw new Error("offline");
      },
      extract: async () => {},
      fs: {
        existsSync: () => false,
        promises: {
          mkdir: async () => {},
          writeFile: async () => {},
        },
      },
    }),
    /offline/
  );

  await assert.rejects(
    () => installer.installElectronRuntime({
      platform: "linux",
      arch: "x64",
      packageRoot: "/repo/node_modules/electron",
      packageInfo: { version: "41.0.2" },
      checksums: {},
      downloadArtifact: async () => "/cache/electron.zip",
      extract: async () => {},
      fs: {
        existsSync: () => false,
        promises: {
          mkdir: async () => {},
          writeFile: async () => {},
        },
      },
    }),
    /executable was not found/
  );
});

test("prepareElectronModuleForTests makes require('electron') loadable without a binary", async () => {
  const writes = [];
  const result = await installer.prepareElectronModuleForTests({
    platform: "linux",
    packageRoot: "/repo/node_modules/electron",
    fs: {
      promises: {
        writeFile: async (...args) => writes.push(args),
      },
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.testStub, true);
  assert.deepEqual(writes, [[
    path.join("/repo/node_modules/electron", "path.txt"),
    "electron",
  ]]);
});

test("runInstallElectronCli keeps Node alive until installation settles", async () => {
  const writes = [];
  const cleared = [];
  let resolveInstall;
  const installPromise = new Promise((resolve) => {
    resolveInstall = resolve;
  });

  const completion = installer.runInstallElectronCli({
    argv: [],
    installElectronRuntime: () => installPromise,
    setInterval: () => 42,
    clearInterval: (handle) => cleared.push(handle),
    stdout: { write: (text) => writes.push(["stdout", text]) },
    stderr: { write: (text) => writes.push(["stderr", text]) },
    process: { exitCode: 0 },
  });

  assert.deepEqual(cleared, []);
  resolveInstall({ ok: true, path: "/runtime/electron" });
  await completion;

  assert.deepEqual(cleared, [42]);
  assert.deepEqual(writes, [["stdout", "Electron runtime ready: /runtime/electron\n"]]);
});
