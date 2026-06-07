"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, describe, it } = require("node:test");
const { atomicWriteFileSync } = require("../src/atomic-write-file");

const tempDirs = [];

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clawd-atomic-write-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("atomicWriteFileSync", () => {
  it("replaces the destination and leaves no temporary file behind", () => {
    const dir = makeTempDir();
    const target = path.join(dir, "prefs.json");
    fs.writeFileSync(target, "old", "utf8");

    atomicWriteFileSync(target, "new", { encoding: "utf8", mode: 0o600 });

    assert.strictEqual(fs.readFileSync(target, "utf8"), "new");
    assert.deepStrictEqual(
      fs.readdirSync(dir).filter((name) => name.includes(".tmp")),
      []
    );
  });

  it("preserves the old destination when the final rename fails", () => {
    const dir = makeTempDir();
    const target = path.join(dir, "prefs.json");
    fs.writeFileSync(target, "old", "utf8");

    const fsApi = {
      ...fs,
      renameSync() {
        const err = new Error("rename failed");
        err.code = "EACCES";
        throw err;
      },
    };

    assert.throws(
      () => atomicWriteFileSync(target, "new", { fsApi, encoding: "utf8" }),
      /rename failed/
    );
    assert.strictEqual(fs.readFileSync(target, "utf8"), "old");
    assert.deepStrictEqual(
      fs.readdirSync(dir).filter((name) => name.includes(".tmp")),
      []
    );
  });
});
