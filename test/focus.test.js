"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const initFocus = require("../src/focus");

const mockCtx = {
  focusLog: () => {}
};
const focusObj = initFocus(mockCtx);
const focusTest = focusObj.__test;

test("normalizeFocusRequest handles various inputs", () => {
  const req1 = focusTest.normalizeFocusRequest({
    source_pid: 1234,
    cwd: "/path/to/project",
    editor: "code",
    pid_chain: [1234, 5678]
  });
  assert.strictEqual(req1.sourcePid, 1234);
  assert.strictEqual(req1.cwd, "/path/to/project");
  assert.strictEqual(req1.editor, "code");
  assert.deepStrictEqual(req1.pidChain, [1234, 5678]);

  const req2 = focusTest.normalizeFocusRequest(4321, "/another", "cursor", [4321]);
  assert.strictEqual(req2.sourcePid, 4321);
  assert.strictEqual(req2.cwd, "/another");
  assert.strictEqual(req2.editor, "cursor");
  assert.deepStrictEqual(req2.pidChain, [4321]);
});

test("normalizeGhosttyTerminalId sanitizes terminal IDs", () => {
  assert.strictEqual(focusTest.normalizeGhosttyTerminalId("id-123"), "id-123");
  assert.strictEqual(focusTest.normalizeGhosttyTerminalId("error-code"), null);
  assert.strictEqual(focusTest.normalizeGhosttyTerminalId("missing:1"), null);
});

test("summarizeCwd calculates hash and shortens path", () => {
  const summary = focusTest.summarizeCwd("D:/ZenithJob_Filter/src");
  assert.strictEqual(summary.tail, "...\\src");
  assert.strictEqual(summary.hash.length, 8);
});

test("buildWindowsTitleCandidates returns matching tags for agent", () => {
  const c1 = focusTest.buildWindowsTitleCandidates({ agentId: "claude-code" }, ["my-dir"]);
  assert.ok(c1.includes("Claude Code"));
  assert.ok(c1.includes("my-dir"));

  const c2 = focusTest.buildWindowsTitleCandidates({ agentId: "codex" }, []);
  assert.deepStrictEqual(c2, ["codex"]);
});

test("isPositiveFocusReason flags correct statuses", () => {
  assert.strictEqual(focusTest.isPositiveFocusReason("parent-direct"), true);
  assert.strictEqual(focusTest.isPositiveFocusReason("wt-title-match"), true);
  assert.strictEqual(focusTest.isPositiveFocusReason("random-error"), false);
});

test("confirmForeground validates matched hwnds", () => {
  const result = { reason: "parent-direct", targetHwnd: "98765", foregroundHwnd: "98765" };
  assert.strictEqual(focusTest.confirmForeground(result, { hwnd: "98765" }), true);

  const resultMismatch = { reason: "parent-direct", targetHwnd: "98765", foregroundHwnd: "11111" };
  assert.strictEqual(focusTest.confirmForeground(resultMismatch, { hwnd: "98765" }), false);
});
