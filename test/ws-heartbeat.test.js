"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  WsHeartbeat,
  withServerPong,
  PING_TEXT,
  PONG_TEXT,
} = require("../src/ws-heartbeat");

function makeFakeWs() {
  const msgs = [];
  let ready = 1; // OPEN
  return {
    _msgs: msgs,
    readyState: ready,
    send(str) { msgs.push(str); },
    ping() { msgs.push("__PING__"); },
    on(event, cb) { this["_on_" + event] = cb; },
    removeListener() {},
    _simulateOpen() { ready = 1; },
    _simulateClose() { ready = 3; this._on_close && this._on_close(); },
    _emit(type, data) { const cb = this["_on_" + type]; if (cb) cb(data); },
    _clear() { msgs.length = 0; },
  };
}

test("WsHeartbeat starts a ping loop on construction", () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws, intervalMs: 20, timeoutMs: 1000 });
  assert.ok(!hb._stopped);
  ws._clear();
  hb.start();
  return new Promise((resolve) => {
    setTimeout(() => {
      assert.ok(ws._msgs.some((m) => m === PING_TEXT || m === "__PING__" || m === "clawd-ping"),
        "expected at least one ping/pong round-trip");
      hb.stop();
      resolve();
    }, 60);
  });
});

test("WsHeartbeat sends PING_TEXT over ws.send", () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws, intervalMs: 9999, timeoutMs: 9999 });
  hb.start();
  assert.ok(ws._msgs.includes(PING_TEXT));
  hb.stop();
});

test("WsHeartbeat PONG_TEXT resets the deadline", () => {
  const ws = makeFakeWs();
  let timedOut = false;
  const hb = new WsHeartbeat({
    ws,
    intervalMs: 15,
    timeoutMs: 80,
    onTimeout() { timedOut = true; },
  });
  hb.start();
  // Send a pong immediately
  ws._emit("message", PONG_TEXT);
  return new Promise((resolve) => {
    setTimeout(() => {
      assert.strictEqual(timedOut, false, "should not time out after pong");
      hb.stop();
      resolve();
    }, 50);
  });
});

test("WsHeartbeat stop() is idempotent", () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws });
  hb.stop();
  hb.stop();
  assert.ok(true); // must not throw
});

test("WsHeartbeat stop() is called on ws close event", () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws, intervalMs: 9999 });
  assert.ok(!hb._stopped);
  ws._simulateClose();
  assert.ok(hb._stopped);
});

test("withServerPong replies with PONG_TEXT to PING_TEXT", () => {
  const ws = makeFakeWs();
  withServerPong(ws);
  ws._emit("message", PING_TEXT);
  assert.ok(ws._msgs.includes(PONG_TEXT));
});

test("withServerPong ignores unrelated messages", () => {
  const ws = makeFakeWs();
  withServerPong(ws);
  ws._emit("message", "hello world");
  ws._emit("message", "not a ping");
  assert.ok(!ws._msgs.includes(PONG_TEXT));
});

test("PING_TEXT and PONG_TEXT are distinct", () => {
  assert.notStrictEqual(PING_TEXT, PONG_TEXT);
  assert.strictEqual(typeof PING_TEXT, "string");
  assert.strictEqual(typeof PONG_TEXT, "string");
});

test("WsHeartbeat constructor throws without ws", () => {
  assert.throws(() => new WsHeartbeat({}), /ws is required/);
});

test("WsHeartbeat uses browser-style addEventListener when available", () => {
  const ws = makeFakeWs();
  delete ws.on;
  ws.addEventListener = function(type, cb) { this["_on_" + type] = cb; };
  const hb = new WsHeartbeat({ ws, intervalMs: 9999 });
  assert.ok(!hb._stopped);
  hb.stop();
});
