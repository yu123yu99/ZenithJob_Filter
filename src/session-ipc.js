"use strict";

function requiredDependency(value, name) {
  if (!value) throw new Error(`registerSessionIpc requires ${name}`);
  return value;
}

function registerSessionIpc(options = {}) {
  const ipcMain = requiredDependency(options.ipcMain, "ipcMain");
  const getSessionSnapshot = requiredDependency(options.getSessionSnapshot, "getSessionSnapshot");
  const getI18n = requiredDependency(options.getI18n, "getI18n");
  const focusSession = requiredDependency(options.focusSession, "focusSession");
  const hideSession = requiredDependency(options.hideSession, "hideSession");
  const setSessionAlias = requiredDependency(options.setSessionAlias, "setSessionAlias");
  const showDashboard = requiredDependency(options.showDashboard, "showDashboard");
  const setSessionHudPinned = requiredDependency(options.setSessionHudPinned, "setSessionHudPinned");
  const ackSessionCompletion = requiredDependency(options.ackSessionCompletion, "ackSessionCompletion");
  const disposers = [];

  function handle(channel, listener) {
    ipcMain.handle(channel, listener);
    disposers.push(() => ipcMain.removeHandler(channel));
  }

  function on(channel, listener) {
    ipcMain.on(channel, listener);
    disposers.push(() => ipcMain.removeListener(channel, listener));
  }

  handle("dashboard:get-snapshot", () => getSessionSnapshot());
  handle("dashboard:get-i18n", () => getI18n());
  handle("dashboard:get-mailbox", () => {
    if (typeof options.getMailbox === "function") return options.getMailbox();
    return [];
  });
  handle("dashboard:mark-mailbox-read", (_event, id) => {
    if (typeof options.markMailboxRead === "function") return options.markMailboxRead(id);
    return [];
  });
  on("dashboard:focus-session", (_event, sessionId) =>
    focusSession(sessionId, { requestSource: "dashboard" })
  );
  handle("dashboard:hide-session", (_event, sessionId) => hideSession(sessionId));
  handle("dashboard:set-session-alias", (_event, payload) => setSessionAlias(payload));

  on("dashboard:pet", () => {
    if (typeof options.handlePetAction === "function") options.handlePetAction("pet");
  });
  on("dashboard:feed", () => {
    if (typeof options.handlePetAction === "function") options.handlePetAction("feed");
  });
  handle("dashboard:get-mood-history", () => {
    if (typeof options.getMoodHistory === "function") return options.getMoodHistory();
    return {};
  });
  handle("dashboard:get-pomo-history", () => {
    if (typeof options.getPomodoroHistory === "function") return options.getPomodoroHistory();
    return {};
  });
  handle("dashboard:get-companion-snapshot", () => {
    if (typeof options.getCompanionSnapshot === "function") return options.getCompanionSnapshot();
    return { status: "ok" };
  });
  handle("dashboard:get-tasks", () => {
    if (typeof options.getTasks === "function") return options.getTasks();
    return { status: "ok", tasks: [] };
  });
  handle("dashboard:save-tasks", (_event, payload) => {
    if (typeof options.saveTasks === "function") return options.saveTasks(payload);
    return { status: "error", message: "saveTasks not provided" };
  });
  handle("dashboard:submit-mood", (_event, mood) => {
    if (typeof options.submitMood === "function") return options.submitMood(mood);
    return { status: "error", message: "submitMood not provided" };
  });

  handle("session-hud:get-i18n", () => getI18n());
  on("session-hud:focus-session", (_event, sessionId) =>
    focusSession(sessionId, { requestSource: "hud" })
  );
  on("session-hud:open-dashboard", () => showDashboard({ source: "hud" }));
  on("session-hud:set-pinned", (_event, value) => setSessionHudPinned(!!value));

  on("settings:open-dashboard", () => showDashboard({ source: "settings" }));
  on("show-dashboard", () => showDashboard());

  // Both HUD and Dashboard call into this — invoke/handle (not send) so the
  // click handlers can re-enable the Mark-read button if the ack failed.
  handle("session:ack-completion", (_event, sessionId) => {
    if (typeof sessionId !== "string" || !sessionId) {
      return { status: "error", message: "session:ack-completion requires a sessionId string" };
    }
    try {
      const acked = ackSessionCompletion(sessionId);
      if (!acked) return { status: "noop", reason: "not-pending-or-missing" };
      return { status: "ok" };
    } catch (err) {
      return { status: "error", message: err && err.message };
    }
  });

  return {
    dispose() {
      while (disposers.length) {
        const dispose = disposers.pop();
        dispose();
      }
    },
  };
}

module.exports = {
  registerSessionIpc,
};
