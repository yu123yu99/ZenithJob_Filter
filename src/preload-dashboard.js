"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const snapshotListeners = new Set();
const langListeners = new Set();

ipcRenderer.on("dashboard:session-snapshot", (_event, snapshot) => {
  for (const cb of snapshotListeners) {
    try { cb(snapshot); } catch (err) { console.warn("dashboard snapshot listener threw:", err); }
  }
});

ipcRenderer.on("dashboard:lang-change", (_event, payload) => {
  for (const cb of langListeners) {
    try { cb(payload); } catch (err) { console.warn("dashboard lang listener threw:", err); }
  }
});

contextBridge.exposeInMainWorld("dashboardAPI", {
  getSnapshot: () => ipcRenderer.invoke("dashboard:get-snapshot"),
  getI18n: () => ipcRenderer.invoke("dashboard:get-i18n"),
  focusSession: (sessionId) => ipcRenderer.send("dashboard:focus-session", sessionId),
  hideSession: (sessionId) => ipcRenderer.invoke("dashboard:hide-session", sessionId),
  setSessionAlias: (payload) => ipcRenderer.invoke("dashboard:set-session-alias", payload),
  ackCompletion: (sessionId) => ipcRenderer.invoke("session:ack-completion", sessionId),
  onSessionSnapshot: (cb) => {
    if (typeof cb !== "function") return () => {};
    snapshotListeners.add(cb);
    return () => snapshotListeners.delete(cb);
  },
  onLangChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    langListeners.add(cb);
    return () => langListeners.delete(cb);
  },
  pomodoroStart: () => ipcRenderer.invoke("pomodoro:start"),
  pomodoroPause: () => ipcRenderer.invoke("pomodoro:pause"),
  pomodoroSkip: () => ipcRenderer.invoke("pomodoro:skip"),
  pomodoroReset: () => ipcRenderer.invoke("pomodoro:reset"),
  pomodoroResetAll: () => ipcRenderer.invoke("pomodoro:reset-all"),
  pomodoroGetStatus: () => ipcRenderer.invoke("pomodoro:get-status"),
  onPomodoroStatus: (cb) => {
    const wrapper = (_event, status) => cb(status);
    ipcRenderer.on("pomodoro-status", wrapper);
    return () => ipcRenderer.removeListener("pomodoro-status", wrapper);
  },
  onPomodoroTick: (cb) => {
    const wrapper = (_event, remainingSeconds) => cb(remainingSeconds);
    ipcRenderer.on("pomodoro-tick", wrapper);
    return () => ipcRenderer.removeListener("pomodoro-tick", wrapper);
  },
  onPomodoroCount: (cb) => {
    const wrapper = (_event, count) => cb(count);
    ipcRenderer.on("pomodoro-count", wrapper);
    return () => ipcRenderer.removeListener("pomodoro-count", wrapper);
  },
  pet: () => ipcRenderer.send("dashboard:pet"),
  feed: () => ipcRenderer.send("dashboard:feed"),
  getMoodHistory: () => ipcRenderer.invoke("dashboard:get-mood-history"),
  getPomodoroHistory: () => ipcRenderer.invoke("dashboard:get-pomo-history"),
  getCompanionSnapshot: () => ipcRenderer.invoke("dashboard:get-companion-snapshot"),
  getTasks: () => ipcRenderer.invoke("dashboard:get-tasks"),
  saveTasks: (payload) => ipcRenderer.invoke("dashboard:save-tasks", payload),
  submitMood: (mood) => ipcRenderer.invoke("dashboard:submit-mood", mood),
  getMailbox: () => ipcRenderer.invoke("dashboard:get-mailbox"),
  markMailboxRead: (id) => ipcRenderer.invoke("dashboard:mark-mailbox-read", id),
});
