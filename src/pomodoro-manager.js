"use strict";

const { BrowserWindow } = require("electron");

function initPomodoroManager(ctx) {
  const {
    ipcMain,
    pomodoroTimer,
    pomodoroActivityMonitor,
    _stateCtx,
    _settingsController,
    translate,
    playSound,
    flashTaskbar,
    virtualPet,
    updateSession,
    sendToRenderer,
    sessions,
    enableDoNotDisturb,
    disableDoNotDisturb,
  } = ctx;

  let pomoAutoDndActive = false;
  let continuousFocusActiveSeconds = 0;

  const pomodoroPrefs = _settingsController.get("pomodoro") || {};
  pomodoroTimer.init(_stateCtx, pomodoroPrefs);
  pomodoroActivityMonitor.init(_stateCtx, pomodoroTimer, pomodoroPrefs);

  // 状态与 tick 广播
  const broadcastPomodoroStatus = () => {
    const status = pomodoroTimer.getStatus();
    for (const bw of BrowserWindow.getAllWindows()) {
      if (!bw.isDestroyed() && bw.webContents && !bw.webContents.isDestroyed()) {
        bw.webContents.send("pomodoro-status", status);
      }
    }
  };

  pomodoroTimer.on("state-change", (state) => {
    broadcastPomodoroStatus();
    if (state !== "focus") {
      continuousFocusActiveSeconds = 0;
    }

    const currentPomodoroPrefs = _settingsController.get("pomodoro") || {};
    if (currentPomodoroPrefs.enabled) {
      virtualPet.setPomodoroState(state);

      // ── 专注期间自动勿扰模式 (Auto DND during focus) ──
      if (currentPomodoroPrefs.dndDuringFocus) {
        if (state === "focus") {
          if (!_stateCtx.doNotDisturb) {
            if (typeof enableDoNotDisturb === "function") {
              enableDoNotDisturb();
              pomoAutoDndActive = true;
            }
          }
        } else {
          if (pomoAutoDndActive) {
            if (typeof disableDoNotDisturb === "function") {
              disableDoNotDisturb();
              pomoAutoDndActive = false;
            }
          }
        }
      } else {
        if (pomoAutoDndActive) {
          if (typeof disableDoNotDisturb === "function") {
            disableDoNotDisturb();
            pomoAutoDndActive = false;
          }
        }
      }

      if (state === "focus") {
        updateSession("pomodoro", "working", "PreToolUse", {
          agentId: "pomodoro",
          sessionTitle: translate("pomodoroSessionTitleFocus") || "专注中",
          preserveState: false,
          displayHint: "pomodoro-focus",
        });
      } else if (state === "shortBreak" || state === "longBreak") {
        const title = state === "shortBreak"
          ? (translate("pomodoroSessionTitleShortBreak") || "短休息")
          : (translate("pomodoroSessionTitleLongBreak") || "长休息");
        updateSession("pomodoro", "juggling", "PostToolUse", {
          agentId: "pomodoro",
          sessionTitle: title,
          preserveState: false,
          displayHint: "pomodoro-break",
        });

        const prefs = _settingsController.getSnapshot();
        if (prefs && prefs.virtualPetEnabled) {
          const lines = translate("petPomodoroBreakSpeech") || "呼，专注结束了！快休息一下，陪我玩玩吧~|辛苦了，喝杯水，摸摸我的头放松下？|休息时间到！我们一起发个呆吧。";
          const lineArr = lines.split("|").filter(Boolean);
          const line = lineArr[Math.floor(Math.random() * lineArr.length)];
          sendToRenderer("show-speech", { text: line, action: "attention" });
        }
      } else if (state === "paused") {
        updateSession("pomodoro", "idle", "stale-cleanup", {
          agentId: "pomodoro",
          preserveState: false,
        });
      } else if (state === "idle") {
        updateSession("pomodoro", "idle", "SessionEnd", {
          agentId: "pomodoro",
        });
      }
    }
  });

  pomodoroTimer.on("tick", (remainingSeconds) => {
    for (const bw of BrowserWindow.getAllWindows()) {
      if (!bw.isDestroyed() && bw.webContents && !bw.webContents.isDestroyed()) {
        bw.webContents.send("pomodoro-tick", remainingSeconds);
      }
    }

    const currentPrefs = _settingsController.getSnapshot() || {};
    const currentPomoPrefs = currentPrefs.pomodoro || {};
    const currentPetConfig = currentPrefs.virtualPetConfig || {};

    if (
      currentPomoPrefs.enabled &&
      currentPetConfig.sedentaryReminderEnabled &&
      pomodoroTimer.state === "focus" &&
      !pomodoroActivityMonitor.isAway
    ) {
      continuousFocusActiveSeconds++;
      const intervalSec = (currentPetConfig.sedentaryReminderIntervalMin || 60) * 60;
      if (continuousFocusActiveSeconds >= intervalSec) {
        continuousFocusActiveSeconds = 0;
        if (currentPrefs.virtualPetEnabled && virtualPet) {
          virtualPet.sendSedentaryWarning(currentPetConfig.sedentaryReminderIntervalMin || 60);
        }
      }
    }
  });

  pomodoroTimer.on("count-change", (count) => {
    for (const bw of BrowserWindow.getAllWindows()) {
      if (!bw.isDestroyed() && bw.webContents && !bw.webContents.isDestroyed()) {
        bw.webContents.send("pomodoro-count", count);
      }
    }
  });

  pomodoroTimer.on("period-complete", (completedState) => {
    const currentPomodoroPrefs = _settingsController.get("pomodoro") || {};
    if (currentPomodoroPrefs.enabled) {
      if (completedState === "focus") {
        playSound("complete");
        if (typeof flashTaskbar === "function") {
          flashTaskbar();
        }
        // 特殊庆祝状态
        updateSession("pomodoro", "attention", "Stop", {
          agentId: "pomodoro",
          preserveState: false,
        });

        const prefs = _settingsController.getSnapshot();
        if (prefs && prefs.virtualPetEnabled) {
          const config = prefs.virtualPetConfig || {};
          const offset = typeof config.pomodoroFocusFatigueOffset === "number" ? config.pomodoroFocusFatigueOffset : 20.0;
          virtualPet.addFatigue(offset);
        }

        // 累加今日番茄数
        const today = (() => {
          const d = new Date();
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, "0");
          const day = String(d.getDate()).padStart(2, "0");
          return `${year}-${month}-${day}`;
        })();
        const currentPomoHistory = { ...(_settingsController.get("pomodoroHistory") || {}) };
        currentPomoHistory[today] = (currentPomoHistory[today] || 0) + 1;
        _settingsController.applyUpdate("pomodoroHistory", currentPomoHistory);

        if (currentPomoHistory[today] === 4) {
          const mailbox = [...(_settingsController.get("mailbox") || [])];
          const hasPomoLetter = mailbox.some(m => m.type === "pomo_milestone" && m.date === today);
          if (!hasPomoLetter) {
            mailbox.push({
              id: `pomo_${today}_${Date.now()}`,
              date: today,
              title: translate("letterPomoMilestoneTitle") || "专注里程碑达成",
              content: translate("letterPomoMilestoneContent") || "今天你已经完成了 4 个番茄钟！真棒！",
              read: false,
              type: "pomo_milestone"
            });
            _settingsController.applyUpdate("mailbox", mailbox);
          }
        }

        // 累计番茄钟里程碑信件
        let totalPomos = 0;
        for (const count of Object.values(currentPomoHistory)) {
          totalPomos += (Number(count) || 0);
        }

        // Skin Unlock Enrollment
        const unlocked = new Set(_settingsController.get("unlockedVariants") || ["default"]);
        let changedUnlocked = false;
        if (totalPomos >= 10 && !unlocked.has("chill")) {
          unlocked.add("chill");
          changedUnlocked = true;
        }
        if (totalPomos >= 20 && !unlocked.has("party")) {
          unlocked.add("party");
          changedUnlocked = true;
        }
        if (changedUnlocked) {
          _settingsController.applyUpdate("unlockedVariants", Array.from(unlocked));
        }

        if (totalPomos === 10 || totalPomos === 20) {
          const mailbox = [...(_settingsController.get("mailbox") || [])];
          const letterId = `pet_pomo_milestone_${totalPomos}`;
          const hasLetter = mailbox.some(m => m.id === letterId);
          if (!hasLetter) {
            mailbox.push({
              id: letterId,
              date: today,
              title: translate(`letterPetPomoMilestoneTitle_${totalPomos}`) || `来自宠物的第 ${totalPomos} 次专注感谢信`,
              content: translate(`letterPetPomoMilestoneContent_${totalPomos}`) || `主人，你太棒了！我们已经累计一起专注了 ${totalPomos} 次！看到你这么努力，我也更有精神了。悄悄送你 20 点亲密度作为礼物哦，要一直加油呀！`,
              read: false,
              type: "pet_milestone"
            });
            _settingsController.applyUpdate("mailbox", mailbox);
            const prefs = _settingsController.getSnapshot();
            if (prefs && prefs.virtualPetEnabled) {
              const stats = virtualPet.getStats();
              stats.affection = Math.min(100, stats.affection + 20);
              stats.lastUpdateAt = Date.now();
              virtualPet.saveStats(stats);
            }
          }
        }

        const lines = translate("pomodoroFocusCompleteSpeech").split("|");
        const line = lines[Math.floor(Math.random() * lines.length)];
        sendToRenderer("show-speech", { text: line });
      } else {
        playSound("confirm");
        const lines = translate("pomodoroBreakCompleteSpeech").split("|");
        const line = lines[Math.floor(Math.random() * lines.length)];
        sendToRenderer("show-speech", { text: line });
      }
    }
  });

  // 订阅 pomodoro 设置变更
  _settingsController.subscribeKey("pomodoro", (value) => {
    if (value) {
      pomodoroTimer.updateConfig(value);
      pomodoroActivityMonitor.updateConfig(value);

      if (!value.enabled || !value.dndDuringFocus) {
        if (pomoAutoDndActive) {
          if (typeof disableDoNotDisturb === "function") {
            disableDoNotDisturb();
            pomoAutoDndActive = false;
          }
        }
      }

      if (!value.enabled) {
        if (sessions.has("pomodoro")) {
          updateSession("pomodoro", "idle", "SessionEnd", { agentId: "pomodoro" });
        }
      } else {
        const curTimerState = pomodoroTimer.state;
        if (curTimerState === "focus") {
          updateSession("pomodoro", "working", "PreToolUse", {
            agentId: "pomodoro",
            sessionTitle: translate("pomodoroSessionTitleFocus") || "专注中",
            displayHint: "pomodoro-focus",
          });
        } else if (curTimerState === "shortBreak" || curTimerState === "longBreak") {
          const title = curTimerState === "shortBreak"
            ? (translate("pomodoroSessionTitleShortBreak") || "短休息")
            : (translate("pomodoroSessionTitleLongBreak") || "长休息");
          updateSession("pomodoro", "juggling", "PostToolUse", {
            agentId: "pomodoro",
            sessionTitle: title,
            displayHint: "pomodoro-break",
          });
        }
      }
    }
  });

  // IPC 注册
  ipcMain.handle("pomodoro:start", () => {
    pomodoroTimer.start();
    return pomodoroTimer.getStatus();
  });
  ipcMain.handle("pomodoro:pause", () => {
    pomodoroTimer.pause();
    return pomodoroTimer.getStatus();
  });
  ipcMain.handle("pomodoro:skip", () => {
    pomodoroTimer.skip();
    return pomodoroTimer.getStatus();
  });
  ipcMain.handle("pomodoro:reset", () => {
    pomodoroTimer.reset();
    return pomodoroTimer.getStatus();
  });
  ipcMain.handle("pomodoro:reset-all", () => {
    pomodoroTimer.resetAll();
    return pomodoroTimer.getStatus();
  });
  ipcMain.handle("pomodoro:get-status", () => {
    return pomodoroTimer.getStatus();
  });
}

module.exports = initPomodoroManager;
