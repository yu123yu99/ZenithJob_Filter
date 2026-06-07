"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");
const {
  escapeHtml,
  persistConnection,
  readConnectionHistory,
  stripPairingQuery,
} = require("../pwa/security");

const ROOT = path.join(__dirname, "..");

function createStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

describe("PWA security helpers", () => {
  it("escapes session ids before they are inserted into HTML attributes", () => {
    assert.strictEqual(
      escapeHtml('sid"><img src=x onerror=alert(1)>'),
      "sid&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"
    );
  });

  it("stores pairing tokens only in session storage", () => {
    const localStorage = createStorage();
    const sessionStorage = createStorage();

    persistConnection(
      { host: "192.168.1.2", port: 23334, token: "secret-token" },
      { localStorage, sessionStorage, maxHistory: 5, now: () => 123 }
    );

    const rawHistory = localStorage.getItem("clawd-history");
    assert.ok(rawHistory);
    assert.ok(!rawHistory.includes("secret-token"));
    assert.deepStrictEqual(
      readConnectionHistory({ localStorage, sessionStorage }),
      [{ host: "192.168.1.2", port: 23334, token: "secret-token", timestamp: 123 }]
    );
  });

  it("scrubs tokens left by older localStorage history entries", () => {
    const localStorage = createStorage();
    const sessionStorage = createStorage();
    localStorage.setItem("clawd-history", JSON.stringify([{
      host: "192.168.1.3",
      port: 23334,
      token: "legacy-secret",
      timestamp: 456,
    }]));

    assert.deepStrictEqual(
      readConnectionHistory({ localStorage, sessionStorage }),
      []
    );
    assert.ok(!localStorage.getItem("clawd-history").includes("legacy-secret"));
  });

  it("removes pairing credentials from the visible URL", () => {
    const calls = [];
    stripPairingQuery(
      { pathname: "/mobile/", hash: "#sessions" },
      { replaceState: (...args) => calls.push(args) }
    );

    assert.deepStrictEqual(calls, [[{}, "", "/mobile/#sessions"]]);
  });

  it("fails open when browser storage or history APIs are unavailable", () => {
    const unavailable = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
      removeItem() { throw new Error("blocked"); },
    };

    assert.doesNotThrow(() => {
      persistConnection(
        { host: "127.0.0.1", port: 23334, token: "token" },
        {
          localStorage: unavailable,
          sessionStorage: unavailable,
          maxHistory: 5,
        }
      );
    });
    assert.deepStrictEqual(
      readConnectionHistory({
        localStorage: unavailable,
        sessionStorage: unavailable,
      }),
      []
    );
    assert.doesNotThrow(() => {
      stripPairingQuery(
        { pathname: "/mobile/", hash: "" },
        { replaceState() { throw new Error("blocked"); } }
      );
    });
  });

  it("ships a restrictive CSP and loads the security helper before app.js", () => {
    const html = fs.readFileSync(path.join(ROOT, "pwa", "index.html"), "utf8");
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /object-src 'none'/);
    assert.ok(
      html.indexOf("/mobile/security.js") < html.indexOf("/mobile/app.js"),
      "security.js must load before app.js"
    );
  });
});
