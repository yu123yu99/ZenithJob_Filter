"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const auth = require("../hooks/hook-auth");

const tempDirs = [];
const TOKEN = "a".repeat(64);

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function makeTokenPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clawd-hook-auth-"));
  tempDirs.push(dir);
  return path.join(dir, ".clawd", "hook-token");
}

describe("hook authentication", () => {
  it("creates one stable owner-only token", () => {
    const tokenPath = makeTokenPath();
    const generated = auth.ensureHookAuthToken({
      tokenPath,
      randomBytes: () => Buffer.from("ab".repeat(32), "hex"),
    });

    assert.strictEqual(generated, "ab".repeat(32));
    assert.strictEqual(auth.readHookAuthToken(tokenPath), generated);
    assert.strictEqual(auth.ensureHookAuthToken({ tokenPath }), generated);
    if (process.platform !== "win32") {
      assert.strictEqual(fs.statSync(tokenPath).mode & 0o777, 0o600);
    }
  });

  it("accepts the request header and managed URL query token", () => {
    assert.strictEqual(auth.isHookRequestAuthorized({
      headers: { "x-clawd-hook-token": TOKEN },
      url: "/state",
    }, TOKEN), true);
    assert.strictEqual(auth.isHookRequestAuthorized({
      headers: {},
      url: `/permission?clawd_token=${TOKEN}`,
    }, TOKEN), true);
  });

  it("rejects missing, malformed, duplicated, and incorrect credentials", () => {
    assert.strictEqual(auth.isHookRequestAuthorized({ headers: {}, url: "/state" }, TOKEN), false);
    assert.strictEqual(auth.isHookRequestAuthorized({
      headers: { "x-clawd-hook-token": "short" },
      url: "/state",
    }, TOKEN), false);
    assert.strictEqual(auth.isHookRequestAuthorized({
      headers: {},
      url: `/permission?clawd_token=${TOKEN}&clawd_token=${TOKEN}`,
    }, TOKEN), false);
    assert.strictEqual(auth.isHookRequestAuthorized({
      headers: { "x-clawd-hook-token": "b".repeat(64) },
      url: "/state",
    }, TOKEN), false);
  });
});
