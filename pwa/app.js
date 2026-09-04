(function() {
  "use strict";

  // === Constants ===

  var STATE_CONFIG = {
    error:        { icon: "error",        color: "#ef4444", priority: 0, label: "错误" },
    attention:    { icon: "attention",    color: "#b45309", priority: 1, label: "需要关注" },
    memoryLow:    { icon: "attention",    color: "#f97316", priority: 1, label: "内存吃紧" },
    working:      { icon: "working",      color: "#22c55e", priority: 2, label: "工作中" },
    juggling:     { icon: "juggling",     color: "#22c55e", priority: 2, label: "多任务" },
    thinking:     { icon: "thinking",     color: "#3b82f6", priority: 3, label: "思考中" },
    notification: { icon: "notification", color: "#d97757", priority: 4, label: "通知" },
    sweeping:     { icon: "sweeping",     color: "#71717a", priority: 5, label: "清理中" },
    carrying:     { icon: "carrying",     color: "#71717a", priority: 5, label: "搬运中" },
    idle:         { icon: "idle",         color: "#71717a", priority: 6, label: "空闲" },
    sleeping:     { icon: "sleeping",     color: "#a1a1aa", priority: 7, label: "休眠" },
  };

  var CONNECTION_STATES = {
    connected:    { dot: "connected", text: "已连接", color: "#22c55e" },
    connecting:   { dot: "connecting", text: "连接中...", color: "#b45309" },
    reconnecting: { dot: "reconnecting", text: "重连中...", color: "#ef4444" },
    disconnected: { dot: "", text: "", color: "#52525b" },
    auth_failed:  { dot: "", text: "认证失败", color: "#ef4444" },
  };

  var EVENT_LABELS_CN = {
    UserPromptSubmit: "用户输入", PreToolUse: "工具启动", PostToolUse: "工具完成",
    PostToolUseFailure: "工具失败", Stop: "已完成", SessionStart: "会话开始",
    SessionEnd: "会话结束", PermissionRequest: "需要权限", Notification: "通知",
    SubagentStart: "子代理启动", SubagentStop: "子代理停止",
    gameCoin: "掷硬币游戏", gameCoinFlip: "投掷硬币...", gameCoinWin: "掷硬币：正面 (赢)",
    gameCoinLose: "掷硬币：反面 (输)", gameCoinEdge: "掷硬币：立起来了！(彩蛋)",
    gamePaddle: "打砖块游戏", gamePaddleRoll: "弹球飞了出去...", gamePaddlePerfect: "打砖块：完美通关！",
    gamePaddleWin: "打砖块：胜利！", gamePaddleLose: "打砖块：失败！", gamePaddleSuck: "打砖块：大失败！",
    petMemoryLowLines: "内存占用过高告警",
  };


  var MAX_HISTORY = 5;
  var MAX_LOG_LINES = 200;
  var _logBuffer = [];
  var security = window.ClawdPwaSecurity;

  // === Utilities ===

  function esc(str) {
    return security.escapeHtml(str);
  }

  function icon(name) {
    return (typeof ICONS !== "undefined" && ICONS[name]) || "";
  }

  function shortPath(p) {
    if (!p) return "";
    var parts = p.split(/[/\\]/);
    return parts.length > 3 ? ".../" + parts.slice(-2).join("/") : p;
  }

  function formatAgo(ts) {
    if (!ts) return "";
    var sec = Math.floor((Date.now() - ts) / 1000);
    if (sec < 5) return "刚刚";
    if (sec < 60) return sec + "秒前";
    if (sec < 3600) return Math.floor(sec / 60) + "分钟前";
    return Math.floor(sec / 3600) + "小时前";
  }

  function eventLabel(eventName) {
    return EVENT_LABELS_CN[eventName] || (typeof EVENT_LABELS !== "undefined" && EVENT_LABELS[eventName]) || eventName || "";
  }

  var EVENT_ICONS = {
    UserPromptSubmit: "💬", PreToolUse: "⚙️", PostToolUse: "✅",
    PostToolUseFailure: "❌", Stop: "🏁", StopFailure: "❌",
    SessionStart: "▶️", SessionEnd: "⏹️",
    PermissionRequest: "🔒", Notification: "🔔",
    SubagentStart: "🔀", SubagentStop: "🔀",
    AfterAgent: "✅", ApiError: "❌",
    Elicitation: "❓", WorktreeCreate: "🌿",
    gameCoin: "🪙", gameCoinFlip: "🪙", gameCoinWin: "🪙",
    gameCoinLose: "🪙", gameCoinEdge: "🪙",
    gamePaddle: "🧱", gamePaddleRoll: "🧱", gamePaddlePerfect: "🧱",
    gamePaddleWin: "🧱", gamePaddleLose: "🧱", gamePaddleSuck: "🧱",
    petMemoryLowLines: "⚠️",
  };

  function eventIcon(eventName) {
    return EVENT_ICONS[eventName] || "●";
  }

  function log(msg) {
    var now = new Date();
    var ts = [now.getHours(), now.getMinutes(), now.getSeconds()]
      .map(function(n) { return String(n).padStart(2, "0"); }).join(":");
    var line = "[" + ts + "] " + msg;
    _logBuffer.push(line);
    if (_logBuffer.length > MAX_LOG_LINES) _logBuffer.shift();
    var el = document.getElementById("settings-log-content");
    if (el) {
      var div = document.createElement("div");
      div.textContent = line;
      el.appendChild(div);
      el.scrollTop = el.scrollHeight;
    }
  }

  function showToast(message, type, persist) {
    type = type || "info";
    var container = document.getElementById("toast-container");
    var toast = document.createElement("div");
    toast.className = "toast " + type + (persist ? " toast-persist" : "");
    toast.textContent = message;
    if (persist) {
      var close = document.createElement("span");
      close.className = "toast-close";
      close.textContent = "✕";
      close.onclick = function() { toast.remove(); };
      toast.appendChild(close);
    }
    container.appendChild(toast);
    if (!persist) {
      setTimeout(function() {
        toast.style.opacity = "0";
        toast.style.transition = "opacity 0.3s";
        setTimeout(function() { toast.remove(); }, 300);
      }, 3000);
    }
  }

  // === NotificationManager ===

  class NotificationManager {
    constructor() { this.permission = "default"; this.lastStates = new Map(); }

    requestPermission() {
      if (!("Notification" in window)) return;
      if (Notification.permission === "granted") { this.permission = "granted"; return; }
      if (Notification.permission !== "denied") {
        var self = this;
        Notification.requestPermission().then(function(p) { self.permission = p; });
      }
    }

    onStateChange(sessionId, data) {
      if (this.permission !== "granted" || document.visibilityState === "visible") return;
      var prev = this.lastStates.get(sessionId);
      this.lastStates.set(sessionId, data.state);
      var s = data.state;
      var config = STATE_CONFIG[s];
      if (!config) return;
      var label = data.title || data.agentId || "Agent";
      if (s === "error" || s === "attention") {
        this._notify(config.label, label + " - " + config.label, s);
      } else if ((prev === "working" || prev === "thinking") && s === "idle") {
        this._notify("任务完成", label + " 已完成任务", "idle");
      }
    }

    _notify(title, body, tag) {
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then(function(reg) {
            reg.showNotification(title, { body: body, tag: "clawd-" + (tag || "default"), icon: "/mobile/icons/icon-256.png" });
          });
        } else {
          new Notification(title, { body: body, tag: "clawd-" + (tag || "default") });
        }
      } catch {}
    }
  }

  // === ConnectionManager ===

  // Heartbeat: ping the desktop every 25s; expect a pong within 60s, else
  // treat the link as half-open and reconnect. The desktop-side `ws.Server`
  // answers application-level ping frames with `clawd-pong`. Lower-level
  // ws pings can be stripped by some proxies, so we add a redundant
  // application-layer check.
  var HEARTBEAT_TEXT = {
    ping: "clawd-ping",
    pong: "clawd-pong",
  };
  var HEARTBEAT_INTERVAL_MS = 25000;
  var HEARTBEAT_TIMEOUT_MS = 60000;

  class ConnectionManager {
    constructor() {
      this.ws = null; this.config = null;
      this.reconnectDelay = 1000; this.maxReconnectDelay = 30000;
      this.reconnectTimer = null; this.state = "disconnected";
      this.retryCount = 0;
      this.onStateChange = null; this.onMessage = null; this.onDisconnected = null;
      this._hiddenAt = 0;
      this._heartbeatTimer = null;
      this._heartbeatDeadline = 0;
      this._bindVisibility();
    }

    _startHeartbeat() {
      this._stopHeartbeat();
      this._heartbeatDeadline = Date.now() + HEARTBEAT_TIMEOUT_MS;
      this._heartbeatTimer = setInterval(function () {
        if (!self || !self.ws || self.ws.readyState !== WebSocket.OPEN) return;
        try { self.ws.send(HEARTBEAT_TEXT.ping); } catch {}
        if (Date.now() > self._heartbeatDeadline) {
          log("Heartbeat timeout — closing socket to force reconnect");
          try { self.ws.close(); } catch {}
        }
      }, HEARTBEAT_INTERVAL_MS);
    }

    _stopHeartbeat() {
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
    }

    _noteHeartbeat() { this._heartbeatDeadline = Date.now() + HEARTBEAT_TIMEOUT_MS; }

    connect(config) {
      this.config = config;
      this.retryCount = 0;
      this.reconnectDelay = 1000;
      clearTimeout(this.reconnectTimer);
      this._saveToHistory(config);
      this._doConnect();
    }

    _doConnect() {
      if (!this.config) return;
      // Tear down old socket — clear callbacks first to prevent stale events
      var old = this.ws;
      if (old) {
        old.onopen = old.onmessage = old.onclose = old.onerror = null;
        try { old.close(); } catch {}
      }
      var url = "ws://" + this.config.host + ":" + this.config.port + "/ws?token=" + this.config.token;
      this._setState("connecting");
      log("Connecting to " + this.config.host + ":" + this.config.port + "...");
      var socket;
      try { socket = new WebSocket(url); } catch (err) { log("WS create failed: " + err.message); this._scheduleReconnect(); return; }
      this.ws = socket;
      var self = this;
      var connected = false;
      socket.onopen = function() {
        if (socket !== self.ws) return; // stale socket — ignore
        connected = true; self.retryCount = 0; self.reconnectDelay = 1000;
        self._setState("connected"); log("Connected"); showToast("已连接到桌面端", "success");
        // Dismiss any persistent toasts (e.g. retry hint)
        var persisted = document.querySelectorAll(".toast-persist");
        for (var i = 0; i < persisted.length; i++) { persisted[i].remove(); }
        self._startHeartbeat();
      };
      socket.onmessage = function(event) {
        if (socket !== self.ws) return;
        var raw = (event && event.data) != null ? String(event.data) : "";
        if (raw === HEARTBEAT_TEXT.pong) { self._noteHeartbeat(); return; }
        try { var msg = JSON.parse(raw); if (self.onMessage) self.onMessage(msg); } catch {}
      };
      socket.onclose = function(event) {
        if (socket !== self.ws) return; // stale socket — ignore
        self._stopHeartbeat();
        if (event.code === 1008) { self._setState("auth_failed"); log("Auth failed"); showToast("Token 已过期，请重新连接", "error"); return; }
        if (connected) log("Disconnected (code: " + event.code + ")");
        if (self.onDisconnected) self.onDisconnected();
        self._scheduleReconnect();
      };
      socket.onerror = function() {};
    }

    send(data) { if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof data === "string" ? data : JSON.stringify(data)); }

    _scheduleReconnect() {
      if (!this.config) return;
      this.retryCount++;
      this._setState("reconnecting");
      // After several retries, give actionable feedback (don't stop — just inform)
      if (this.retryCount === 5) {
        showToast("仍在重连…请检查地址、端口或桌面端是否已开启", "info", true);
      }
      var self = this;
      this.reconnectTimer = setTimeout(function() { self.reconnectDelay = Math.min(self.reconnectDelay * 2, self.maxReconnectDelay); self._doConnect(); }, this.reconnectDelay);
    }

    _setState(state) { this.state = state; if (this.onStateChange) this.onStateChange(state); }

    _saveToHistory(config) {
      security.persistConnection(config, {
        localStorage: localStorage,
        sessionStorage: sessionStorage,
        maxHistory: MAX_HISTORY,
      });
    }

    getHistory() {
      return security.readConnectionHistory({
        localStorage: localStorage,
        sessionStorage: sessionStorage,
      });
    }
    deleteHistory(index) {
      security.deleteConnectionHistory(index, {
        localStorage: localStorage,
        sessionStorage: sessionStorage,
      });
    }

    _bindVisibility() {
      var self = this;
      document.addEventListener("visibilitychange", function() {
        if (document.visibilityState !== "visible") {
          self._hiddenAt = Date.now();
          return;
        }
        if (!self.config) return;
        var hiddenFor = self._hiddenAt ? Date.now() - self._hiddenAt : 0;
        // Short tab switch: trust OPEN. Background > 30s: force reconnect (zombie guard)
        if (hiddenFor < 30000 && self.ws && self.ws.readyState === WebSocket.OPEN) return;
        log("Page visible after " + Math.round(hiddenFor / 1000) + "s, reconnecting...");
        self.retryCount = 0;
        self.reconnectDelay = 1000;
        clearTimeout(self.reconnectTimer);
        self._doConnect();
      });
    }
  }

  // === SessionRenderer ===

  class SessionRenderer {
    constructor(container) { this.container = container; this.sessions = new Map(); this.staleTimer = null; this.expandedSet = new Set(); this._startTimerUpdater(); }

    updateFromSnapshot(sessions) {
      this.sessions.clear();
      for (var sid in sessions) { if (sessions.hasOwnProperty(sid)) this.sessions.set(sid, sessions[sid]); }
      this.render();
    }

    updateState(sessionId, data) {
      var existing = this.sessions.get(sessionId) || {};
      var merged = {}; for (var k in existing) { if (existing.hasOwnProperty(k)) merged[k] = existing[k]; }
      for (var k2 in data) { if (data.hasOwnProperty(k2)) merged[k2] = data[k2]; }
      this.sessions.set(sessionId, merged);
      this.render();
    }

    removeSession(sessionId) { this.sessions.delete(sessionId); this.expandedSet.delete(sessionId); this.render(); }

    toggleExpand(sid) {
      var isExpanded = this.expandedSet.has(sid);
      if (isExpanded) {
        this.expandedSet.delete(sid);
      } else {
        this.expandedSet.add(sid);
      }
      
      // 就地切换 DOM 类名，以获得最平滑的双向动画
      var cardEl = document.getElementById("session-card-" + sid);
      if (cardEl) {
        var eh = cardEl.querySelector(".event-history");
        var chevron = cardEl.querySelector(".footer-chevron");
        if (eh) {
          if (isExpanded) {
            eh.classList.remove("show");
          } else {
            eh.classList.add("show");
          }
        }
        if (chevron) {
          chevron.innerHTML = isExpanded ? icon("expand") : icon("collapse");
        }
      }
    }

    render() {
      var self = this;
      var entries = [];
      this.sessions.forEach(function(v, k) { entries.push([k, v]); });
      entries.sort(function(a, b) {
        var pa = (STATE_CONFIG[a[1].state] || STATE_CONFIG.idle).priority;
        var pb = (STATE_CONFIG[b[1].state] || STATE_CONFIG.idle).priority;
        return pa - pb;
      });

      if (entries.length === 0) {
        this.container.innerHTML = '<div class="empty-state"><div class="empty-icon">' + icon("paw") + '</div>' +
          '<div class="empty-text">连接桌面端开始监控</div>' +
          '<div class="empty-hint">前往设置页配置连接</div></div>';
        return;
      }

      var labelEl = this.container.querySelector(".section-label");
      if (!labelEl) {
        this.container.innerHTML = '<div class="section-label">活跃会话 &middot; ' + entries.length + '</div>' +
          '<div id="session-cards-wrapper" style="display:flex; flex-direction:column; gap:12px;"></div>';
      } else {
        labelEl.innerHTML = '活跃会话 &middot; ' + entries.length;
      }

      var wrapper = this.container.querySelector("#session-cards-wrapper");
      if (!wrapper) return;

      // 收集现有卡片，以便后续进行增量对比
      var existingCards = {};
      var cardNodes = wrapper.querySelectorAll(".session-card");
      cardNodes.forEach(function(node) {
        var sid = node.getAttribute("data-sid");
        if (sid) existingCards[sid] = node;
      });

      for (var i = 0; i < entries.length; i++) {
        var sid = entries[i][0];
        var s = entries[i][1];
        var cardEl = existingCards[sid];
        var stateKey = s.state || "idle";

        if (!cardEl) {
          cardEl = document.createElement("div");
          cardEl.id = "session-card-" + sid;
          cardEl.className = "session-card state-" + esc(stateKey) + " new-card";
          cardEl.setAttribute("data-sid", sid);
          cardEl.innerHTML = self._renderCardInner(sid, s);

          var footer = cardEl.querySelector(".card-footer");
          if (footer) {
            footer.addEventListener("click", function() {
              self.toggleExpand(this.getAttribute("data-sid"));
            });
          }

          (function(el) {
            setTimeout(function() {
              if (el) el.classList.remove("new-card");
            }, 600);
          })(cardEl);
        } else {
          cardEl.className = "session-card state-" + esc(stateKey);
          cardEl.innerHTML = self._renderCardInner(sid, s);

          var footer = cardEl.querySelector(".card-footer");
          if (footer) {
            footer.addEventListener("click", function() {
              self.toggleExpand(this.getAttribute("data-sid"));
            });
          }
          delete existingCards[sid];
        }

        if (wrapper.children[i] !== cardEl) {
          wrapper.insertBefore(cardEl, wrapper.children[i] || null);
        }
      }

      // 渐出并移除已经过时的会话卡片
      for (var sidToRemove in existingCards) {
        if (existingCards.hasOwnProperty(sidToRemove)) {
          var elToRemove = existingCards[sidToRemove];
          elToRemove.style.transform = "scale(0.95) translateY(-10px)";
          elToRemove.style.opacity = "0";
          elToRemove.style.transition = "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)";
          (function(el) {
            setTimeout(function() { if (el && el.parentNode) el.parentNode.removeChild(el); }, 300);
          })(elToRemove);
        }
      }
    }

    _renderCard(sid, s) {
      var stateKey = s.state || "idle";
      return '<div class="session-card state-' + esc(stateKey) + '" id="session-card-' + esc(sid) + '" data-sid="' + esc(sid) + '">' +
        this._renderCardInner(sid, s) + '</div>';
    }

    _renderCardInner(sid, s) {
      var config = STATE_CONFIG[s.state] || STATE_CONFIG.idle;
      var isExpanded = this.expandedSet.has(sid);
      var events = s.recentEvents || [];
      var stateKey = s.state || "idle";
      var agentLabel = (s.agentId || "agent").toUpperCase();
      var sessionTitle = s.title || "";
      var html = '';
      html += '<div class="card-header"><div class="card-agent"><div class="agent-dot"></div>';
      html += '<span class="agent-name">' + esc(agentLabel) + '</span></div>';
      html += '<span class="state-badge ' + esc(stateKey) + '">' + config.label + '</span></div>';
      if (sessionTitle) html += '<div class="card-title">' + esc(sessionTitle) + '</div>';
      html += '<div class="card-meta">';
      if (s.basename) { html += '<span class="meta-item mono">' + icon("folder") + '<span>' + esc(s.basename) + '</span></span>'; }
      if (s.updatedAt) { html += '<span class="meta-sep">&middot;</span><span class="meta-item meta-time" data-ts="' + s.updatedAt + '">' + formatAgo(s.updatedAt) + '</span>'; }
      html += '</div>';
      html += '<div class="card-divider"></div>';
      html += '<div class="card-footer" data-sid="' + esc(sid) + '"><div class="footer-events">' + icon("activity") + '<span>最近事件</span>';
      if (events.length) html += '<span class="event-count">' + events.length + '</span>';
      html += '</div><span class="footer-chevron">' + (isExpanded ? icon("collapse") : icon("expand")) + '</span></div>';
      if (events.length) html += this._renderEvents(events, isExpanded, false);
      return html;
    }

    _renderEvents(events, expanded, animate) {
      var showClass = expanded ? ' show' : '';
      var html = '<div class="event-history' + showClass + '"><div class="event-timeline">';
      for (var i = 0; i < events.length; i++) {
        var ev = events[i]; var c = STATE_CONFIG[ev.state] || STATE_CONFIG.idle;
        html += '<div class="event-row"><div class="event-dot" style="background:' + c.color + '"></div>';
        html += '<div class="event-line" style="background:' + c.color + '"></div>';
        html += '<span class="event-icon">' + eventIcon(ev.event) + '</span>';
        html += '<span class="event-label">' + esc(eventLabel(ev.event)) + '</span>';
        html += '<span class="event-time"' + (ev.at ? ' data-ts="' + ev.at + '"' : '') + '>' + formatAgo(ev.at) + '</span></div>';
      }
      return html + '</div></div>';
    }

    _startTimerUpdater() {
      var self = this;
      setInterval(function() {
        if (document.visibilityState !== 'visible') return;
        var els = self.container.querySelectorAll('.event-time[data-ts], .meta-time[data-ts]');
        for (var i = 0; i < els.length; i++) {
          var ts = parseInt(els[i].getAttribute('data-ts'), 10);
          if (!isNaN(ts)) els[i].textContent = formatAgo(ts);
        }
      }, 1000);
    }

    startStaleCleanup() {
      var self = this;
      this.staleTimer = setInterval(function() {
        var changed = false;
        self.sessions.forEach(function(s, sid) {
          if (s.state === "sleeping") { self.sessions.delete(sid); changed = true; }
        });
        if (changed) self.render();
      }, 15000);
    }
  }

  // === SettingsRenderer ===

  class SettingsRenderer {
    constructor(container) { this.container = container; }

    render(connection) {
      var html = '';

      // Connection status
      html += '<div class="settings-section">';
      html += '<div class="settings-section-title">连接</div>';
      var st = connection.state;
      var stCfg = CONNECTION_STATES[st] || CONNECTION_STATES.disconnected;
      html += '<div class="conn-status">';
      html += '<span class="conn-status-dot ' + stCfg.dot + '"></span>';
      html += '<span class="conn-status-text">' + stCfg.text + '</span>';
      if (connection.config) html += '<span class="conn-status-addr">' + esc(connection.config.host) + ':' + connection.config.port + '</span>';
      html += '</div>';
      html += '</div>';

      // Log section (collapsed by default)
      html += '<div class="log-section">';
      html += '<button class="log-toggle" id="btn-toggle-log">日志 (' + _logBuffer.length + ')</button>';
      html += '<div class="log-body" id="settings-log-content"></div>';
      html += '</div>';

      this.container.innerHTML = html;

      // Render buffered log lines
      var logEl = document.getElementById("settings-log-content");
      if (logEl) {
        for (var li = 0; li < _logBuffer.length; li++) {
          var div = document.createElement("div");
          div.textContent = _logBuffer[li];
          logEl.appendChild(div);
        }
      }

      // Bind log toggle
      var logToggle = document.getElementById("btn-toggle-log");
      var logBody = document.getElementById("settings-log-content");
      if (logToggle && logBody) {
        logToggle.addEventListener("click", function() {
          logToggle.classList.toggle("open");
          logBody.classList.toggle("open");
          if (logBody.classList.contains("open")) logBody.scrollTop = logBody.scrollHeight;
        });
      }
    }
  }

  // === App ===

  class App {
    constructor() {
      this.connection = new ConnectionManager();
      this.renderer = new SessionRenderer(document.getElementById("session-list"));
      this.settingsRenderer = new SettingsRenderer(document.getElementById("settings-content"));
      this.notifier = new NotificationManager();
      this.activeTab = "sessions";

      window._clawdApp = this;

      this._bindNav();
      this._bindConnection();
      this._bindPetActions();
      this.renderer.startStaleCleanup();

      if ("serviceWorker" in navigator) navigator.serviceWorker.register("/mobile/sw.js").catch(function() {});
      this._autoConnect();
    }

    _autoConnect() {
      var params = new URLSearchParams(window.location.search);
      var urlHost = params.get("host");
      var urlPort = params.get("port");
      var urlToken = params.get("token");
      if (urlHost && urlPort && urlToken) {
        security.stripPairingQuery(window.location, window.history);
        this.connection.connect({ host: urlHost, port: parseInt(urlPort, 10), token: urlToken });
        return;
      }
      var history = this.connection.getHistory();
      if (history.length > 0) { this.connection.connect(history[0]); return; }
      // M1: no auto-connect without token. User must open via clawd:// URL (from Settings page)
      // or manually enter host/port/token in the connection history.
    }

    _bindNav() {
      var self = this;
      document.querySelectorAll(".nav-tab").forEach(function(tab) {
        tab.addEventListener("click", function() { self._switchTab(this.getAttribute("data-tab")); });
      });
    }

    _switchTab(tabId) {
      this.activeTab = tabId;
      document.querySelectorAll(".nav-tab").forEach(function(t) {
        t.classList.toggle("active", t.getAttribute("data-tab") === tabId);
      });
      document.getElementById("page-sessions").classList.toggle("hidden", tabId !== "sessions");
      document.getElementById("page-pet").classList.toggle("hidden", tabId !== "pet");
      document.getElementById("page-settings").classList.toggle("hidden", tabId !== "settings");
      if (tabId === "settings") {
        this._renderSettings();
      }
    }

    _renderSettings() {
      this.settingsRenderer.render(this.connection);
    }

    _bindConnection() {
      var self = this;
      this.connection.onStateChange = function(state) {
        self._updateConnectionStatus(state);
        if (state === "connected") self.notifier.requestPermission();
        if (self.activeTab === "settings") self._renderSettings();
      };
      this.connection.onMessage = function(msg) {
        if (msg.type === "snapshot") { self.renderer.updateFromSnapshot(msg.sessions || {}); log("Snapshot: " + Object.keys(msg.sessions || {}).length + " sessions"); }
        else if (msg.type === "state") { self.renderer.updateState(msg.sessionId, msg.data); self.notifier.onStateChange(msg.sessionId, msg.data); }
        else if (msg.type === "session_deleted") { self.renderer.removeSession(msg.sessionId); }
        else if (msg.type === "tool_output") { var sid = msg.sessionId; var session = self.renderer.sessions.get(sid); if (session) { session.lastOutput = { toolName: msg.data.toolName, output: (msg.data.output || "").substring(0, 200), at: msg.timestamp || Date.now() }; self.renderer.render(); } }
        else if (msg.type === "pet_stats") { self._updatePetStats(msg.pet); }
      };
    }

    _updateConnectionStatus(state) {
      var config = CONNECTION_STATES[state] || CONNECTION_STATES.disconnected;
      var dot = document.getElementById("connection-dot");
      var text = document.getElementById("connection-text");
      dot.className = "connection-dot " + config.dot;
      text.textContent = state === "disconnected" ? "" : config.text;
      text.className = "connection-text" + (state === "connected" ? " connected" : "");
    }

    _bindPetActions() {
      var self = this;
      var actions = ["feed", "pet", "game-coin", "game-dice", "game-rps", "game-paddle"];
      actions.forEach(function(act) {
        var btn = document.getElementById("btn-" + act);
        if (btn) {
          btn.addEventListener("click", function() {
            var actionName = act;
            if (act === "game-coin") actionName = "coin";
            else if (act === "game-dice") actionName = "dice";
            else if (act === "game-rps") actionName = "rps";
            else if (act === "game-paddle") actionName = "paddle";
            
            self.connection.send({
              type: "interact",
              action: actionName
            });
            
            var labels = {
              feed: "投喂了美味的食物 🍖",
              pet: "摸了摸它，好舒服 👋",
              "game-coin": "抛起了幸运硬币 🪙",
              "game-dice": "摇晃着骰子杯 🎲",
              "game-rps": "准备出拳！ ✊",
              "game-paddle": "准备打砖块！ 🧱"
            };
            showToast(labels[act] || "发出互动请求", "success");
          });
        }
      });
    }

    _updatePetStats(pet) {
      if (!pet) return;
      var hungerPercent = Math.max(0, Math.min(100, Math.round(100 - pet.hunger)));
      var valHunger = document.getElementById("val-hunger");
      var barHunger = document.getElementById("bar-hunger");
      if (valHunger) valHunger.textContent = hungerPercent + "%";
      if (barHunger) barHunger.style.width = hungerPercent + "%";

      var valAffection = document.getElementById("val-affection");
      var barAffection = document.getElementById("bar-affection");
      var affectionPercent = Math.max(0, Math.min(100, Math.round(pet.affection)));
      if (valAffection) valAffection.textContent = affectionPercent + "%";
      if (barAffection) barAffection.style.width = affectionPercent + "%";

      var valFatigue = document.getElementById("val-fatigue");
      var barFatigue = document.getElementById("bar-fatigue");
      var energyPercent = Math.max(0, Math.min(100, Math.round(100 - pet.fatigue)));
      if (valFatigue) valFatigue.textContent = energyPercent + "%";
      if (barFatigue) barFatigue.style.width = energyPercent + "%";

      var badge = document.getElementById("pet-state-badge");
      var glow = document.getElementById("pet-glow");
      if (badge) {
        var stateMap = {
          idle: "空闲中",
          thinking: "思考中",
          working: "工作中",
          sleeping: "熟睡中",
          dozing: "打盹中",
          hungry: "肚子饿",
          exhausted: "累瘫了"
        };
        var label = stateMap[pet.logicalState] || pet.logicalState || "空闲中";
        badge.textContent = label;
        badge.className = "pet-badge " + pet.logicalState;
      }
      if (glow) {
        glow.className = "pet-status-glow glow-" + pet.logicalState;
      }
    }

  }

  // === Init ===
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function() { new App(); });
  else new App();
})();
