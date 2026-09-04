/**
 * ws-heartbeat.js — Outbound heartbeat scheduler for WebSocket clients.
 *
 * Used by both the desktop-side server (to detect dead mobile clients)
 * and the PWA client (to detect dead server connections). The protocol
 * is RFC 6455 pings via the `ws` library, with an application-level
 * "ping"/"pong" frame as a fallback for environments where low-level
 * pings aren't reliably delivered (some proxies strip them).
 *
 *   const hb = new WsHeartbeat({ ws, intervalMs: 30000, timeoutMs: 60000 });
 *   hb.start();
 *
 * `onTimeout` fires once when the peer fails to respond in `timeoutMs`.
 */

const PING_TEXT = "clawd-ping";
const PONG_TEXT = "clawd-pong";

class WsHeartbeat {
  /**
   * @param {{
   *   ws: import("ws").WebSocket | { send: Function, readyState?: number, on: Function },
   *   intervalMs?: number,
   *   timeoutMs?: number,
   *   onTimeout?: Function,
   *   onMessage?: Function,    // override default "pong" listener
   *   logger?: { warn: Function, info: Function },
   * }} opts
   */
  constructor(opts) {
    if (!opts || !opts.ws) throw new Error("WsHeartbeat: ws is required");
    this.ws = opts.ws;
    this.intervalMs = opts.intervalMs || 30000;
    this.timeoutMs = opts.timeoutMs || 60000;
    this.onTimeout = opts.onTimeout || (() => {});
    this.onMessage = opts.onMessage;
    this.logger = opts.logger || console;
    this._timer = null;
    this._deadline = 0;
    this._stopped = false;
    this._onPong = this._handlePong.bind(this);
    this._onErrorMessage = this._handleError.bind(this);

    if (typeof this.ws.on === "function") {
      // ws library: ws.on("message", cb)
      this._prevListeners = {};
      this.ws.on("message", (data) => this._onRaw(data));
      this.ws.on("error", this._onErrorMessage);
      this.ws.on("close", () => this.stop());
    } else if (typeof this.ws.addEventListener === "function") {
      // browser WebSocket: addEventListener('message', cb)
      this.ws.addEventListener("message", (e) => this._onRaw(e && e.data));
      this.ws.addEventListener("close", () => this.stop());
    }
  }

  start() {
    if (this._timer) return;
    this._stopped = false;
    this._deadline = Date.now() + this.timeoutMs;
    this._timer = setInterval(() => this._tick(), this.intervalMs);
    if (this._timer.unref) this._timer.unref();
    this._tick();
  }

  stop() {
    if (this._stopped) return;
    this._stopped = true;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    try {
      this.ws && typeof this.ws.removeListener === "function" && this.ws.removeListener("error", this._onErrorMessage);
    } catch {}
  }

  _tick() {
    if (!this.ws) return;
    const open = (typeof this.ws.readyState === "number")
      ? this.ws.readyState === 1 /* OPEN */
      : true;
    if (!open) {
      this.stop();
      return;
    }
    try {
      if (typeof this.ws.ping === "function") {
        this.ws.ping();
      }
    } catch {}
    try {
      this.ws.send(PING_TEXT);
    } catch (err) {
      this.logger.warn && this.logger.warn("WsHeartbeat: send failed", err && err.message);
      this.stop();
      return;
    }
    if (Date.now() > this._deadline) {
      this.logger.warn && this.logger.warn("WsHeartbeat: peer timeout");
      try { this.onTimeout(); } catch {}
      this.stop();
    }
  }

  _onRaw(payload) {
    if (payload == null) return;
    const str = (typeof payload === "string") ? payload : (() => {
      try { return payload.toString("utf8"); } catch { return ""; }
    })();
    if (str === PONG_TEXT || str === "pong") {
      this._handlePong();
      return;
    }
    if (this.onMessage) {
      try { this.onMessage(payload); } catch {}
    }
  }

  _handlePong() {
    this._deadline = Date.now() + this.timeoutMs;
  }

  _handleError(err) {
    this.logger.warn && this.logger.warn("WsHeartbeat: ws error", err && (err.message || err));
    this.stop();
  }
}

/**
 * Server-side handshake — reply to client pings with pongs. Use when
 * wiring up `ws.Server.on('connection', ws => …)`.
 */
function withServerPong(ws, opts = {}) {
  const logger = opts.logger || console;
  ws.on("message", (raw) => {
    const str = raw && raw.toString ? raw.toString() : "";
    if (str === PING_TEXT) {
      try { ws.send(PONG_TEXT); } catch (err) {
        logger.warn && logger.warn("withServerPong: send failed", err && err.message);
      }
    }
  });
  return ws;
}

module.exports = {
  WsHeartbeat,
  withServerPong,
  PING_TEXT,
  PONG_TEXT,
};
