"use strict";

const { globalShortcut } = require("electron");

function initFlowGuard(ctx) {
  let pollTimer = null;
  let isWatchingActive = false;
  let lastDistractionHwnd = null;
  let lastBossKeyTriggeredAt = 0;
 
  function startPoll() {
    if (pollTimer) return;
    const interval = 2000;
    if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] startPoll() initiated");
    pollTimer = setInterval(async () => {
      if (Date.now() - lastBossKeyTriggeredAt < 3000) {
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
 
        if (isDistractionProc || isDistractionTitle) {
          lastDistractionHwnd = fg.hwnd || null;
          if (!isWatchingActive) {
            isWatchingActive = true;
            if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Distraction detected! Setting state to watching`);
            ctx.setState("watching");
          }
        } else {
          if (isWatchingActive) {
            isWatchingActive = false;
            if (ctx.getCurrentState() === "watching") {
              if (typeof ctx.focusLog === "function") ctx.focusLog(`[FlowGuard] Distraction cleared. Resetting state to idle`);
              ctx.setState("idle");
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
    if (now - lastBossKeyTriggeredAt < 1000) {
      if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] triggerBossProtection throttled (too frequent)");
      return;
    }
    lastBossKeyTriggeredAt = now;
    if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] triggerBossProtection() called");
    if (typeof ctx.queryForegroundWindow !== "function") return;
    if (isWatchingActive) {
      isWatchingActive = false;
      if (ctx.getCurrentState() === "watching") {
        if (typeof ctx.focusLog === "function") ctx.focusLog("[FlowGuard] triggerBossProtection resetting watching to idle");
        ctx.setState("idle");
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
