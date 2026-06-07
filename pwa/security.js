(function(root, factory) {
  "use strict";

  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ClawdPwaSecurity = api;
})(typeof window !== "undefined" ? window : globalThis, function() {
  "use strict";

  var HISTORY_KEY = "clawd-history";
  var TOKEN_PREFIX = "clawd-session-token:";

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function connectionKey(host, port) {
    return TOKEN_PREFIX + String(host) + ":" + String(port);
  }

  function readStoredHistory(localStorage) {
    try {
      var raw = localStorage.getItem(HISTORY_KEY) || "[]";
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var sanitized = parsed.map(function(item) {
        return {
          host: item && item.host,
          port: item && item.port,
          timestamp: item && item.timestamp,
        };
      });
      var cleanJson = JSON.stringify(sanitized);
      if (cleanJson !== raw) {
        try {
          localStorage.setItem(HISTORY_KEY, cleanJson);
        } catch {
          // Sanitized in-memory history is still usable when storage is blocked.
        }
      }
      return sanitized;
    } catch {
      return [];
    }
  }

  function persistConnection(config, options) {
    var localStorage = options.localStorage;
    var sessionStorage = options.sessionStorage;
    var maxHistory = options.maxHistory;
    var now = options.now || Date.now;
    var history = readStoredHistory(localStorage);
    var entry = {
      host: String(config.host),
      port: Number(config.port),
      timestamp: now(),
    };
    var filtered = history.filter(function(item) {
      return item.host !== entry.host || Number(item.port) !== entry.port;
    });

    try {
      sessionStorage.setItem(connectionKey(entry.host, entry.port), String(config.token));
    } catch {
      // Session storage is optional; the active connection remains usable.
    }
    filtered.unshift(entry);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(filtered.slice(0, maxHistory)));
    } catch {
      // Persistence failure must not prevent pairing.
    }
  }

  function readConnectionHistory(options) {
    var history = readStoredHistory(options.localStorage);
    var sessionStorage = options.sessionStorage;
    var out = [];
    for (var i = 0; i < history.length; i++) {
      var item = history[i];
      if (!item || typeof item.host !== "string") continue;
      var port = Number(item.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
      var token = "";
      try {
        token = sessionStorage.getItem(connectionKey(item.host, port));
      } catch {
        return [];
      }
      if (!token) continue;
      out.push({
        host: item.host,
        port: port,
        token: token,
        timestamp: Number(item.timestamp) || 0,
      });
    }
    return out;
  }

  function deleteConnectionHistory(index, options) {
    var history = readStoredHistory(options.localStorage);
    var removed = history.splice(index, 1)[0];
    try {
      options.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore unavailable persistent storage.
    }
    if (removed) {
      try {
        options.sessionStorage.removeItem(connectionKey(removed.host, removed.port));
      } catch {
        // Ignore unavailable session storage.
      }
    }
  }

  function stripPairingQuery(location, history) {
    if (!history || typeof history.replaceState !== "function") return;
    try {
      history.replaceState({}, "", (location.pathname || "/") + (location.hash || ""));
    } catch {
      // URL cleanup should never prevent the app from starting.
    }
  }

  return {
    escapeHtml: escapeHtml,
    persistConnection: persistConnection,
    readConnectionHistory: readConnectionHistory,
    deleteConnectionHistory: deleteConnectionHistory,
    stripPairingQuery: stripPairingQuery,
  };
});
