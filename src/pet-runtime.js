"use strict";

const os = require("node:os");
const runtimeConfig = require("./runtime-config");
const { initClipboardWatcher } = require("./clipboard-watcher");
const { createCpuUsageSampler } = require("./system-health-monitor");

const REACTIVE_STATES = new Set(["idle", "hungry", "exhausted"]);

function pickLine(value, fallback, random) {
  const source = typeof value === "string" && value ? value : fallback;
  const lines = String(source || "").split("|").filter(Boolean);
  if (lines.length === 0) return "";
  return lines[Math.floor(random() * lines.length)];
}

function createPetRuntime(options) {
  const virtualPet = options.virtualPet;
  const settingsController = options.settingsController;
  const state = options.state;
  const setState = options.setState;
  const sendToRenderer = options.sendToRenderer;
  const sendToHitWin = options.sendToHitWin;
  const translate = options.translate;
  const getClipboardText = options.getClipboardText;
  const isOnline = options.isOnline;
  const playSound = options.playSound;
  const log = options.log || (() => {});
  const createClipboardWatcher = options.createClipboardWatcher || initClipboardWatcher;
  const setIntervalFn = options.setIntervalFn || setInterval;
  const clearIntervalFn = options.clearIntervalFn || clearInterval;
  const random = options.random || Math.random;
  const config = options.config || runtimeConfig.pet;
  const cpuSampler = createCpuUsageSampler({
    readCpus: options.readCpus || os.cpus,
  });

  let updateTimer = null;
  let healthTimer = null;
  let clipboardWatcher = null;
  let unsubscribeVirtualPetConfig = null;
  let consecutiveCpuHighCount = 0;

  function showCpuHighSpeech() {
    const prefs = settingsController.getSnapshot();
    if (!prefs || !prefs.virtualPetEnabled) return;
    if (!REACTIVE_STATES.has(state.getCurrentState())) return;
    const line = pickLine(
      translate("petCpuHighLines"),
      "CPU在咆哮…好热！|电脑要起飞啦！|感觉脑袋在飞速旋转！|我的天，什么程序这么卡？",
      random
    );
    if (line) {
      sendToRenderer("show-speech", {
        text: line,
        action: "cpuHigh",
        isWarning: true,
      });
    }
  }

  function showMemoryLowSpeech() {
    const prefs = settingsController.getSnapshot();
    if (!prefs || !prefs.virtualPetEnabled) return;
    if (!REACTIVE_STATES.has(state.getCurrentState())) return;
    const line = pickLine(
      translate("petMemoryLowLines"),
      "内存要爆啦！快关掉一些浏览器标签页！|脑容量不足！我的内存快被吃光了喵…|系统内存吃紧，快救救孩子！",
      random
    );
    if (line) {
      sendToRenderer("show-speech", {
        text: line,
        action: "exhausted",
        isWarning: true,
      });
    }
  }

  function updateSystemHints() {
    try {
      const cpuUsage = cpuSampler.sample();
      if (cpuUsage !== null) {
        const isCpuHigh = cpuUsage > config.cpuHighThreshold;
        if (isCpuHigh) {
          consecutiveCpuHighCount++;
        } else {
          consecutiveCpuHighCount = 0;
        }

        const previousHints = virtualPet.getSystemHints();
        const shouldTriggerCpuHigh = consecutiveCpuHighCount >= (config.cpuConsecutiveHighLimit || 2);
        virtualPet.injectSystemHint("cpuHigh", shouldTriggerCpuHigh, config.cpuHintTtlMs);
        if (shouldTriggerCpuHigh && !previousHints.cpuHigh) {
          showCpuHighSpeech();
        }
      }
    } catch {}

    try {
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMemRatio = 1 - freeMem / totalMem;
      const isMemoryLow = usedMemRatio > (config.memoryHighThreshold || 0.90) || freeMem < (1.5 * 1024 * 1024 * 1024);

      const previousHints = virtualPet.getSystemHints();
      virtualPet.injectSystemHint("memoryLow", isMemoryLow, config.memoryHintTtlMs || 20000);
      if (isMemoryLow && !previousHints.memoryLow) {
        showMemoryLowSpeech();
      }
    } catch {}

    try {
      virtualPet.injectSystemHint(
        "networkBusy",
        !isOnline(),
        config.networkHintTtlMs
      );
    } catch {}
  }

  function updateLogicalState() {
    const current = state.getCurrentState();
    const resolved = state.resolveDisplayState();
    if (!REACTIVE_STATES.has(current) || resolved === current) return;

    state.applyState(resolved, state.getSvgOverride(resolved));
    const prefs = settingsController.getSnapshot();
    if (!prefs || !prefs.virtualPetEnabled) return;
    if (resolved !== "hungry" && resolved !== "exhausted") return;

    const fallback = resolved === "hungry"
      ? "好饿呀…|肚子饿了，喂我吧！|我需要补充能量~"
      : "累了，休息一下吧…|太疲惫了，眼睛好酸|需要充一下电！";
    const line = pickLine(virtualPet.getLogicalStateLines(resolved), fallback, random);
    if (line) {
      sendToRenderer("show-speech", {
        text: line,
        action: resolved,
        isWarning: true,
      });
    }
  }

  function tick() {
    virtualPet.update();
    updateLogicalState();
  }

  function handleClipboardChange({ eventType, isCode, isBig }) {
    try {
      if (eventType === "burst") {
        virtualPet.injectSystemHint(
          "clipboardBurst",
          true,
          config.clipboardBurstHintTtlMs
        );
      }
      if (!REACTIVE_STATES.has(state.getCurrentState()) || (!isCode && !isBig)) return;
      setState("carrying");
      const line = pickLine(
        translate("clipboardCarryLines"),
        "我帮你搬运了！|复制成功，上路！|代码到手了！",
        random
      );
      if (line) sendToRenderer("show-speech", { text: line, action: "carry" });
    } catch (err) {
      log(`[ClipboardWatcher] onClipboardChange error: ${err && err.message}`);
    }
  }

  function start() {
    if (updateTimer) return;
    virtualPet.init({
      getPrefs: () => settingsController.getSnapshot(),
      settingsController,
      sendToRenderer,
      translate,
      playSound,
    });

    unsubscribeVirtualPetConfig = settingsController.subscribeKey(
      "virtualPetConfig",
      (value) => {
        sendToHitWin("hit-state-sync", { virtualPetConfig: value || {} });
      }
    );

    clipboardWatcher = createClipboardWatcher({
      getClipboardText,
      isEnabled: () => {
        const prefs = settingsController.getSnapshot();
        return !!(prefs && prefs.virtualPetEnabled);
      },
      onClipboardChange: handleClipboardChange,
      log,
    });
    updateTimer = setIntervalFn(tick, config.updateIntervalMs);
    healthTimer = setIntervalFn(updateSystemHints, config.healthSampleIntervalMs || 5000);
  }

  function stop() {
    if (updateTimer) {
      clearIntervalFn(updateTimer);
      updateTimer = null;
    }
    if (healthTimer) {
      clearIntervalFn(healthTimer);
      healthTimer = null;
    }
    if (clipboardWatcher) {
      clipboardWatcher.stop();
      clipboardWatcher = null;
    }
    if (typeof unsubscribeVirtualPetConfig === "function") {
      unsubscribeVirtualPetConfig();
      unsubscribeVirtualPetConfig = null;
    }
    cpuSampler.reset();
    consecutiveCpuHighCount = 0;
  }

  return { start, stop, tick };
}

module.exports = { createPetRuntime };
