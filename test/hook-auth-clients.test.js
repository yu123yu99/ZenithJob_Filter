"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function source(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("standalone hook authentication clients", () => {
  for (const relativePath of [
    "hooks/openclaw-plugin/index.js",
    "hooks/opencode-plugin/index.mjs",
    "hooks/pi-extension.ts",
  ]) {
    it(`${relativePath} reads the shared token and sends the auth header`, () => {
      const text = source(relativePath);
      assert.match(text, /hook-token/);
      assert.match(text, /x-clawd-hook-token/i);
    });
  }

  it("Hermes reads the shared token and sends the auth header", () => {
    const text = source("hooks/hermes-plugin/__init__.py");
    assert.match(text, /hook-token/);
    assert.match(text, /x-clawd-hook-token/i);
  });

  it("the CLI remote deploy path synchronizes the shared token", () => {
    const text = source("scripts/remote-deploy.sh");
    assert.match(text, /hook-token/);
    assert.match(text, /chmod 600/);
  });
});
