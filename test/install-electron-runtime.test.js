"use strict";

const assert = require("node:assert");
const path = require("node:path");
const test = require("node:test");

const installer = require("../scripts/install-electron-runtime");

test("installElectronRuntime removes the skip flag before invoking Electron's installer", () => {
  const calls = [];
  const result = installer.installElectronRuntime({
    env: {
      ELECTRON_SKIP_BINARY_DOWNLOAD: "1",
      ELECTRON_MIRROR: "https://example.invalid/",
    },
    execPath: "node",
    installScriptPath: path.join("node_modules", "electron", "install.js"),
    spawnSync(command, args, options) {
      calls.push({ command, args, options });
      return { status: 0 };
    },
    resolveElectronPath: () => path.join("node_modules", "electron", "dist", "electron"),
    existsSync: () => true,
  });

  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "node");
  assert.deepEqual(calls[0].args, [path.join("node_modules", "electron", "install.js")]);
  assert.equal(calls[0].options.env.ELECTRON_SKIP_BINARY_DOWNLOAD, undefined);
  assert.equal(calls[0].options.env.ELECTRON_MIRROR, "https://example.invalid/");
  assert.equal(calls[0].options.stdio, "inherit");
});

test("installElectronRuntime reports installer and binary verification failures", () => {
  assert.throws(
    () => installer.installElectronRuntime({
      spawnSync: () => ({ status: 7 }),
      resolveElectronPath: () => "unused",
      existsSync: () => true,
    }),
    /status 7/
  );

  assert.throws(
    () => installer.installElectronRuntime({
      spawnSync: () => ({ status: 0 }),
      resolveElectronPath: () => "/missing/electron",
      existsSync: () => false,
    }),
    /executable was not found/
  );
});
