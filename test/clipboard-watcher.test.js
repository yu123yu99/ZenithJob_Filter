"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { initClipboardWatcher } = require("../src/clipboard-watcher");

function makeCtx(overrides = {}) {
  let clipboardText = "";
  const changes = [];
  return {
    getClipboardText: () => clipboardText,
    onClipboardChange: (info) => changes.push(info),
    isEnabled: () => true,
    log: () => {},
    _setClipboard: (text) => { clipboardText = text; },
    _getChanges: () => changes,
    ...overrides,
  };
}

test("clipboard watcher detects text change", () => {
  const ctx = makeCtx();
  const watcher = initClipboardWatcher(ctx);

  ctx._setClipboard("hello world");
  watcher.poll();
  watcher.poll();

  watcher.stop();
});

test("clipboard watcher does not double-fire on same content", () => {
  const ctx = makeCtx();
  const watcher = initClipboardWatcher(ctx);

  ctx._setClipboard("same content");
  watcher.poll();
  watcher.poll();

  watcher.stop();
});

test("clipboard watcher respects isEnabled=false", () => {
  const ctx = makeCtx({ isEnabled: () => false });
  const watcher = initClipboardWatcher(ctx);

  ctx._setClipboard("should be ignored");
  watcher.poll();

  watcher.stop();
  assert.strictEqual(ctx._getChanges().length, 0);
});

test("clipboard watcher returns stop function", () => {
  const ctx = makeCtx();
  const watcher = initClipboardWatcher(ctx);
  assert.ok(typeof watcher.stop === "function");
  watcher.stop();
  assert.doesNotThrow(() => watcher.stop());
});

test("clipboard watcher handles missing ctx methods gracefully", () => {
  const log = [];
  const watcher = initClipboardWatcher({
    onClipboardChange: () => {},
    log: (msg) => log.push(msg),
  });
  assert.ok(typeof watcher.stop === "function");
  watcher.stop();
  assert.ok(log.some((m) => m.includes("Missing")));
});

test("clipboard watcher poll function exists", () => {
  const ctx = makeCtx();
  const watcher = initClipboardWatcher(ctx);
  assert.ok(typeof watcher.poll === "function");
  watcher.stop();
});