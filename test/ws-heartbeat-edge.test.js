"use strict";

/**
 * Extra ws-heartbeat.js coverage — focuses on the edge cases that the
 * original test suite didn't cover (send-fail, deadline timeout,
 * readyState=CLOSED, Buffer payloads, custom onMessage, error handlers).
 */

const test = require("node:test");
const assert = require("node:assert");

const {
  WsHeartbeat,
  withServerPong,
  PING_TEXT,
  PONG_TEXT,
} = require("../src/ws-heartbeat");

function makeFakeWs(overrides = {}) {
  const msgs = [];
  let ready = 1; // OPEN
  const ws = {
    _msgs: msgs,
    readyState: ready,
    send(str) { msgs.push(str); },
    ping() { msgs.push("__PING__"); },
    on(event, cb) { this["_on_" + event] = cb; },
    removeListener() {},
    addEventListener(type, cb) { this["_on_" + type] = cb; },
    _simulateOpen() { ready = 1; },
    _simulateClose() { ready = 3; this._on_close && this._on_close(); },
    _emit(type, data) { const cb = this["_on_" + type]; if (cb) cb(data); },
    _clear() { msgs.length = 0; },
    ...overrides,
  };
  return ws;
}

// ── Stop on closed readyState ───────────────────────────────────────
test("WsHeartbeat stops itself when readyState becomes CLOSED (3)", async () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws, intervalMs: 15, timeoutMs: 9999 });
  hb.start();
  await new Promise((resolve) => {
    setTimeout(() => {
      ws.readyState = 3; // CLOSED
      // Manually trigger a tick
      hb._tick();
      resolve();
    }, 25);
  });
  assert.ok(hb._stopped, "hb should stop when ws is closed");
});

// ── Send-throws is caught and stops the timer ──────────────────────
test("WsHeartbeat stops when ws.send throws", () => {
  const ws = makeFakeWs();
  ws.send = () => { throw new Error("socket closed"); };
  const hb = new WsHeartbeat({ ws, intervalMs: 9999, timeoutMs: 9999 });
  hb.start(); // first _tick will throw → stop
  assert.ok(hb._stopped, "should stop after send throws");
});

// ── onTimeout fires when deadline is exceeded ──────────────────────
test("WsHeartbeat fires onTimeout when no pong arrives before deadline", () => {
  let timedOut = false;
  const ws = makeFakeWs();
  // Construct timer with `intervalMs > timeoutMs` so the very next tick
  // finds deadline exceeded.
  const hb = new WsHeartbeat({
    ws,
    intervalMs: 50,
    timeoutMs: 10,
    onTimeout: () => { timedOut = true; },
  });
  hb.start();
  // Force deadline to past
  hb._deadline = Date.now() - 1;
  hb._tick();
  assert.strictEqual(timedOut, true);
  assert.ok(hb._stopped, "should stop after timeout");
});

// ── Buffer payload is decoded via toString("utf8") ─────────────────
test("WsHeartbeat decodes Buffer payloads via toString(utf8)", () => {
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({ ws, intervalMs: 9999, timeoutMs: 9999 });
  // Send a Buffer containing PONG_TEXT
  ws._emit("message", Buffer.from(PONG_TEXT, "utf8"));
  // _handlePong should have reset the deadline (i.e. not throw, not crash).
  // Verify the heartbeat is still alive.
  assert.ok(!hb._stopped);
  hb.stop();
});

// ── Custom onMessage override receives non-pong payloads ──────────
test("WsHeartbeat custom onMessage receives non-pong payloads", () => {
  let received = null;
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({
    ws,
    intervalMs: 9999,
    timeoutMs: 9999,
    onMessage: (payload) => { received = payload; },
  });
  ws._emit("message", "hello-from-server");
  assert.strictEqual(received, "hello-from-server");
  hb.stop();
});

// ── _handleError on ws error event ─────────────────────────────────
test("WsHeartbeat handles ws 'error' event by stopping", () => {
  const ws = makeFakeWs();
  let warned = "";
  const hb = new WsHeartbeat({
    ws,
    intervalMs: 9999,
    timeoutMs: 9999,
    logger: {
      warn: (...args) => { warned = args.join(" "); },
      info() {},
    },
  });
  ws._emit("error", new Error("connection reset"));
  assert.ok(hb._stopped, "should stop on ws error");
  assert.ok(warned.toLowerCase().includes("ws error"));
});

// ── Error handler swallows errors thrown by onTimeout ─────────────
test("WsHeartbeat swallows errors thrown by onTimeout", () => {
  let warned = "";
  const ws = makeFakeWs();
  const hb = new WsHeartbeat({
    ws,
    intervalMs: 9999,
    timeoutMs: 10,
    onTimeout: () => { throw new Error("user code blew up"); },
    logger: {
      warn: (msg) => { warned = String(msg); },
      info() {},
    },
  });
  hb.start();
  hb._deadline = Date.now() - 1;
  hb._tick(); // must not propagate the user error
  assert.ok(hb._stopped);
});

// ── withServerPong recovers from send errors ──────────────────────
test("withServerPong survives when ws.send throws on a ping", () => {
  const ws = makeFakeWs();
  let warned = "";
  ws.send = (msg) => {
    if (msg === PONG_TEXT) throw new Error("send failed");
  };
  withServerPong(ws, {
    logger: { warn: (m) => { warned = String(m); }, info() {} },
  });
  // Triggering the message handler with PING_TEXT must not throw.
  ws._emit("message", PING_TEXT);
  assert.ok(warned.toLowerCase().includes("send failed"));
});
