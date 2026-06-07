"use strict";

const { globalShortcut } = require("electron");

function initFlowGuard(ctx) {
  let pollTimer = null;
  let isWatchingActive = false;
  let lastDistractionHwnd = null;
  let lastBossKeyTriggeredAt = 0;
 
  function startPoll() {
    if (pollTimer) return;
    const prefs = ctx.getPrefs();
    const flowGuardConf = (prefs && prefs.flowGuard) || {};
    const interval = flowGuardConf.pollIntervalMs !== undefined ? flowGuardConf.pollIntervalMs : 2000;
    if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] startPoll() initiated with interval ${interval}ms`);
    pollTimer = setInterval(async () => {
      const currentPrefs = ctx.getPrefs();
      const currentConf = (currentPrefs && currentPrefs.flowGuard) || {};
      const ignoreDuration = currentConf.bossKeyIgnoreDurationMs !== undefined ? currentConf.bossKeyIgnoreDurationMs : 3000;
      if (Date.now() - lastBossKeyTriggeredAt < ignoreDuration) {
        return;
      }
      if (typeof ctx.queryForegroundWindow !== "function") return;
      try {
        const prefs = ctx.getPrefs();
        if (!prefs || !prefs.enabled) {
          if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] flowGuard disabled or prefs missing, stopping poll");
          stopPoll();
          return;
        }
 
        const fg = await ctx.queryForegroundWindow();
        if (!fg) {
          if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] Polled foreground window is null");
          return;
        }
        if (fg.error) {
          if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Polled foreground window error: ${fg.error}`);
          return;
        }
 
        if (typeof ctx.setLastForegroundWindow === "function") {
          ctx.setLastForegroundWindow(fg);
        }
 
        const proc = String(fg.processName || "").toLowerCase();
        const title = String(fg.title || "");
 
        const isDistractionProc = prefs.distractionProcesses.some((p) =>
          proc.includes(p.toLowerCase())
        );
        const isDistractionTitle = prefs.distractionTitles.some((t) =>
          title.toLowerCase().includes(t.toLowerCase())
        );
 
        if (typeof ctx.focusLog === "function") {
          ctx.focusLog(`[FlowGuard] Polled: proc="${proc}" title="${title}" hwnd="${fg.hwnd}" isDistractionProc=${isDistractionProc} isDistractionTitle=${isDistractionTitle}`);
        }
 
        const isPomodoroFocus = typeof ctx.getPomodoroState === "function" && ctx.getPomodoroState() === "focus";

        if (isDistractionProc || isDistractionTitle) {
          lastDistractionHwnd = fg.hwnd || null;
          const targetState = isPomodoroFocus ? "warning" : "watching";
          
          if (!isWatchingActive || ctx.getCurrentState() !== targetState) {
            const oldWatchingActive = isWatchingActive;
            isWatchingActive = true;
            if (typeof ctx.focusLog === "function") {
              ctx.focusLog(`[FlowGuard] Distraction active. TargetState=${targetState}, CurrentState=${ctx.getCurrentState()}`);
            }
            ctx.setState(targetState);
            if (targetState === "warning" && typeof ctx.playSound === "function") {
              ctx.playSound("warning");
            }
            if (!oldWatchingActive || (isPomodoroFocus && ctx.getCurrentState() !== "warning")) {
              if (isPomodoroFocus && typeof ctx.translate === "function" && typeof ctx.sendToRenderer === "function") {
                const speechStr = ctx.translate("pomodoroDistractionWarningSpeech") || "";
                const lines = speechStr.split("|").filter(Boolean);
                if (lines.length > 0) {
                  const line = lines[Math.floor(Math.random() * lines.length)];
                  ctx.sendToRenderer("show-speech", { text: line, isWarning: true });
                }
              }
            }
          }
        } else {
          if (isWatchingActive) {
            isWatchingActive = false;
            const curState = ctx.getCurrentState();
            if (curState === "watching" || curState === "warning") {
              if (isPomodoroFocus) {
                if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Distraction cleared during Pomodoro Focus. Resetting state to working`);
                ctx.setState("working");
                if (typeof ctx.playSound === "function") {
                  ctx.playSound("powerup");
                }
                if (typeof ctx.translate === "function" && typeof ctx.sendToRenderer === "function") {
                  const speechStr = ctx.translate("pomodoroDistractionClearedSpeech") || "";
                  const lines = speechStr.split("|").filter(Boolean);
                  if (lines.length > 0) {
                    const line = lines[Math.floor(Math.random() * lines.length)];
                    ctx.sendToRenderer("show-speech", { text: line, isEncourage: true });
                  }
                }
              } else {
                if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Distraction cleared. Resetting state to idle`);
                ctx.setState("idle");
              }
            }
          }
        }
      } catch (err) {
        if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] startPoll callback threw: ${err.message}`);
      }
    }, interval);
  }
 
  function stopPoll() {
    if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] stopPoll() called");
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    isWatchingActive = false;
  }
 
  function triggerBossProtection() {
    const now = Date.now();
    const prefs = ctx.getPrefs();
    const flowGuardConf = (prefs && prefs.flowGuard) || {};
    const debounceMs = flowGuardConf.bossKeyDebounceMs !== undefined ? flowGuardConf.bossKeyDebounceMs : 1000;
    if (now - lastBossKeyTriggeredAt < debounceMs) {
      if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] triggerBossProtection throttled (too frequent)");
      return;
    }
    lastBossKeyTriggeredAt = now;
    if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] triggerBossProtection() called");
    if (typeof ctx.queryForegroundWindow !== "function") return;
    if (isWatchingActive) {
      isWatchingActive = false;
      const curState = ctx.getCurrentState();
      if (curState === "watching" || curState === "warning") {
        const isPomodoroFocus = typeof ctx.getPomodoroState === "function" && ctx.getPomodoroState() === "focus";
        const nextState = isPomodoroFocus ? "working" : "idle";
        if (typeof ctx.focusLog === "function") {
          ctx.focusLog(`[FlowGuard] triggerBossProtection resetting state to ${nextState}`);
        }
        ctx.setState(nextState);
      }
    }
 
    try {
      if (typeof ctx.triggerBossProtection === "function") {
        ctx.triggerBossProtection(lastDistractionHwnd);
      }
    } catch (err) {
      if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] triggerBossProtection call error: ${err.message}`);
    }
  }

  function registerShortcut() {
    const prefs = ctx.getPrefs();
    if (!prefs || !prefs.enabled || !prefs.bossHotkey) {
      if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] registerShortcut skip: enabled=${prefs && prefs.enabled} hotkey=${prefs && prefs.bossHotkey}`);
      return;
    }
    try {
      globalShortcut.unregister(prefs.bossHotkey);
      const success = globalShortcut.register(prefs.bossHotkey, () => {
        if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Hotkey ${prefs.bossHotkey} pressed!`);
        triggerBossProtection();
      });
      if (success) {
        if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Hotkey ${prefs.bossHotkey} registered successfully`);
      } else {
        if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Hotkey ${prefs.bossHotkey} registration failed (conflict)`);
        const title = ctx.translate("flowGuardNotificationTitle") || "Flow Guard";
        const message = ctx.translate("flowGuardShortcutConflict").replace("{shortcut}", prefs.bossHotkey) || `Shortcut conflict: ${prefs.bossHotkey}`;
        if (typeof ctx.showSystemNotification === "function") {
          ctx.showSystemNotification(title, message);
        }
        try {
          const { dialog } = require("electron");
          dialog.showErrorBox(title, message);
        } catch {}
      }
    } catch (err) {
      if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Hotkey ${prefs.bossHotkey} registration error: ${err.message}`);
      const title = ctx.translate("flowGuardNotificationTitle") || "Flow Guard";
      const message = ctx.translate("flowGuardShortcutInvalid").replace("{shortcut}", prefs.bossHotkey) || `Invalid shortcut: ${prefs.bossHotkey}`;
      if (typeof ctx.showSystemNotification === "function") {
        ctx.showSystemNotification(title, message);
      }
      try {
        const { dialog } = require("electron");
        dialog.showErrorBox(title, message);
      } catch {}
    }
  }

  function unregisterShortcut() {
    const prefs = ctx.getPrefs();
    if (prefs && prefs.bossHotkey) {
      try {
        globalShortcut.unregister(prefs.bossHotkey);
      } catch {}
    }
  }

  function start() {
    if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] start() called");
    const prefs = ctx.getPrefs();
    if (!prefs || !prefs.enabled) {
      if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] start() aborted: disabled or prefs empty");
      return;
    }
    startPoll();
    registerShortcut();
  }

  function stop() {
    stopPoll();
    unregisterShortcut();
  }

  function syncSettings() {
    stop();
    start();
  }

  return {
    start,
    stop,
    syncSettings,
    triggerBossProtection,
  };
}

module.exports = initFlowGuard;
