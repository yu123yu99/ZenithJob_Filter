"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  buildCodexMonitorUpdateOptions,
  isCodexMonitorPermissionEvent,
} = require("../src/codex-monitor-callback");

describe("codex-monitor-callback.isCodexMonitorPermissionEvent", () => {
  it("matches the literal codex-permission state", () => {
    assert.strictEqual(isCodexMonitorPermissionEvent("codex-permission"), true);
  });

  it("rejects any other state value", () => {
    for (const v of [
      "codex",
      "permission",
      "Codex-Permission",
      "codex-permissions",
      "codex_permission",
      "",
      undefined,
      null,
      0,
      {},
      [],
    ]) {
      assert.strictEqual(isCodexMonitorPermissionEvent(v), false, `value=${JSON.stringify(v)}`);
    }
  });
});

describe("codex-monitor-callback.buildCodexMonitorUpdateOptions", () => {
  it("returns the baseline fields with a non-object extra", () => {
    for (const bad of [null, undefined, "string", 42, true, [], () => {}]) {
      const out = buildCodexMonitorUpdateOptions(bad);
      assert.deepStrictEqual(out, {
        cwd: undefined,
        agentId: "codex",
        sessionTitle: undefined,
      });
    }
  });

  it("passes through the baseline fields when present", () => {
    const out = buildCodexMonitorUpdateOptions({
      cwd: "/tmp/repo",
      sessionTitle: "fixing tests",
    });
    assert.strictEqual(out.cwd, "/tmp/repo");
    assert.strictEqual(out.agentId, "codex");
    assert.strictEqual(out.sessionTitle, "fixing tests");
  });

  it("forwards optional metadata fields only when the key is present", () => {
    const out = buildCodexMonitorUpdateOptions({
      cwd: "/r",
      sessionTitle: "t",
      sourcePid: 100,
      agentPid: 200,
      pidChain: [1, 2, 3],
      codexOriginator: "codex-cli/1.2.3",
      codexSource: "monitor",
    });
    assert.strictEqual(out.sourcePid, 100);
    assert.strictEqual(out.agentPid, 200);
    assert.deepStrictEqual(out.pidChain, [1, 2, 3]);
    assert.strictEqual(out.codexOriginator, "codex-cli/1.2.3");
    assert.strictEqual(out.codexSource, "monitor");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "headless"), false);
  });

  it("omits optional fields when missing from extra (no undefined leakage)", () => {
    const out = buildCodexMonitorUpdateOptions({ cwd: "/r", sessionTitle: "t" });
    for (const key of ["sourcePid", "agentPid", "pidChain", "codexOriginator", "codexSource", "headless"]) {
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(out, key),
        false,
        `${key} should not be present`
      );
    }
  });

  it("treats falsy-but-present values as 'present' and forwards them", () => {
    const out = buildCodexMonitorUpdateOptions({
      cwd: "/r",
      sessionTitle: "t",
      sourcePid: 0,
      agentPid: null,
      pidChain: [],
      codexOriginator: "",
      codexSource: "",
    });
    assert.strictEqual(out.sourcePid, 0);
    assert.strictEqual(out.agentPid, null);
    assert.deepStrictEqual(out.pidChain, []);
    assert.strictEqual(out.codexOriginator, "");
    assert.strictEqual(out.codexSource, "");
  });

  it("does not include headless unless options.includeHeadless is true", () => {
    const base = { cwd: "/r", sessionTitle: "t", headless: true };
    const defaultOpts = buildCodexMonitorUpdateOptions(base);
    const explicitFalse = buildCodexMonitorUpdateOptions(base, { includeHeadless: false });
    for (const out of [defaultOpts, explicitFalse]) {
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(out, "headless"),
        false,
        "headless must be omitted when not requested"
      );
    }
  });

  it("includes headless=true only when input is strictly === true", () => {
    const truthy = buildCodexMonitorUpdateOptions(
      { cwd: "/r", sessionTitle: "t", headless: true },
      { includeHeadless: true }
    );
    assert.strictEqual(truthy.headless, true);

    for (const headlessLike of ["true", 1, 2, {}, []]) {
      const out = buildCodexMonitorUpdateOptions(
        { cwd: "/r", sessionTitle: "t", headless: headlessLike },
        { includeHeadless: true }
      );
      assert.strictEqual(out.headless, false);
    }
  });

  it("sets headless=false for non-object input when includeHeadless is true", () => {
    // The implementation always assigns out.headless when includeHeadless
    // is true (the value is computed from input.headless === true, which
    // is false when the key is missing).
    const out = buildCodexMonitorUpdateOptions(undefined, { includeHeadless: true });
    assert.strictEqual(out.headless, false);
  });
});
