"use strict";

(function initSettingsTabFlowGuard(root) {
  let state = null;
  let readers = null;
  let helpers = null;
  let ops = null;
  let i18n = null;

  function t(key) {
    return helpers.t(key);
  }

  function getFlowGuard() {
    return (state.snapshot && state.snapshot.flowGuard) || {
      enabled: true,
      bossHotkey: "CommandOrControl+Alt+B",
      distractionProcesses: ["bili", "steam", "potplayer", "epicgames", "game"],
      distractionTitles: ["哔哩哔哩", "Bilibili", "视频", "爱奇艺", "淘宝", "抖音"],
      activeThresholdMs: 300000,
      exhaustedThresholdMs: 2700000,
      stretchDurationMs: 120000,
      pollIntervalMs: 2000,
      bossKeyIgnoreDurationMs: 3000,
      bossKeyDebounceMs: 1000,
    };
  }

  function updateFlowGuard(updatedFields) {
    if (!window.settingsAPI || typeof window.settingsAPI.update !== "function") {
      ops.showToast(t("toastSaveFailed") + "settings API unavailable", { error: true });
      return Promise.reject(new Error("API unavailable"));
    }
    const current = getFlowGuard();
    const next = { ...current, ...updatedFields };
    return window.settingsAPI.update("flowGuard", next).then((result) => {
      if (!result || result.status !== "ok") {
        const msg = (result && result.message) || "unknown error";
        ops.showToast(t("toastSaveFailed") + msg, { error: true });
        return false;
      }
      return true;
    }).catch((err) => {
      ops.showToast(t("toastSaveFailed") + (err && err.message), { error: true });
      return false;
    });
  }

  function render(parent) {
    const h1 = document.createElement("h1");
    h1.textContent = t("flowGuardTitle");
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("flowGuardSubtitle");
    parent.appendChild(subtitle);

    const flowGuardData = getFlowGuard();

    // 1. Core Settings Section
    const coreRows = [];
    
    // Enable Toggle
    const enableRow = document.createElement("div");
    enableRow.className = "row";
    enableRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardEnable"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardEnableDesc"))}</span>` +
      `</div>` +
      `<div class="row-control"><div class="switch" role="switch" tabindex="0"></div></div>`;
    const sw = enableRow.querySelector(".switch");
    helpers.setSwitchVisual(sw, flowGuardData.enabled);
    
    // Wire switch click
    const toggleEnabled = () => {
      const cur = getFlowGuard();
      const nextVal = !cur.enabled;
      sw.classList.add("pending");
      updateFlowGuard({ enabled: nextVal }).then((success) => {
        sw.classList.remove("pending");
        if (success) {
          helpers.setSwitchVisual(sw, nextVal);
          // Re-render whole panel to disable/enable other inputs
          ops.selectTab("flowGuard");
        } else {
          helpers.setSwitchVisual(sw, cur.enabled);
        }
      });
    };
    sw.addEventListener("click", toggleEnabled);
    sw.addEventListener("keydown", (ev) => {
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        toggleEnabled();
      }
    });
    coreRows.push(enableRow);

    // Boss Hotkey Input
    const hotkeyRow = document.createElement("div");
    hotkeyRow.className = "row";
    hotkeyRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardBossHotkey"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardBossHotkeyDesc"))}</span>` +
      `</div>` +
      `<div class="row-control">` +
        `<input type="text" class="session-cleanup-input hotkey-capture-input" style="width: 220px; text-align: center; font-family: monospace;" />` +
      `</div>`;
    const hotkeyInput = hotkeyRow.querySelector(".hotkey-capture-input");
    hotkeyInput.value = flowGuardData.bossHotkey;
    if (!flowGuardData.enabled) {
      hotkeyInput.disabled = true;
      hotkeyInput.style.opacity = "0.5";
    }

    // Keydown capture helper
    hotkeyInput.addEventListener("keydown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();

      if (ev.key === "Escape") {
        hotkeyInput.value = getFlowGuard().bossHotkey;
        hotkeyInput.blur();
        return;
      }

      if (ev.key === "Backspace" || ev.key === "Delete") {
        hotkeyInput.value = "";
        return;
      }

      const parts = [];
      // Electron accelerator style modifiers
      if (ev.ctrlKey) parts.push("Ctrl");
      if (ev.altKey) parts.push("Alt");
      if (ev.shiftKey) parts.push("Shift");
      if (ev.metaKey) parts.push("Cmd");

      const key = ev.key;
      if (!["Control", "Alt", "Shift", "Meta"].includes(key)) {
        let normalizedKey = key;
        if (key === " ") normalizedKey = "Space";
        else if (key.length === 1) normalizedKey = key.toUpperCase();
        else if (key === "ArrowUp") normalizedKey = "Up";
        else if (key === "ArrowDown") normalizedKey = "Down";
        else if (key === "ArrowLeft") normalizedKey = "Left";
        else if (key === "ArrowRight") normalizedKey = "Right";
        parts.push(normalizedKey);
      }

      hotkeyInput.value = parts.join("+");
    });

    hotkeyInput.addEventListener("blur", () => {
      const val = hotkeyInput.value.trim();
      const currentVal = getFlowGuard().bossHotkey;
      if (val === "") {
        // Unbind shortcut
        updateFlowGuard({ bossHotkey: "" }).then((success) => {
          if (!success) hotkeyInput.value = currentVal;
        });
      } else if (val !== currentVal) {
        updateFlowGuard({ bossHotkey: val }).then((success) => {
          if (!success) hotkeyInput.value = currentVal;
        });
      }
    });
    coreRows.push(hotkeyRow);

    parent.appendChild(helpers.buildSection(t("flowGuardSectionCore"), coreRows));

    // 2. Distractions Filtering Section
    const distractionRows = [];

    // Distraction Processes
    const procRow = document.createElement("div");
    procRow.className = "row";
    procRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardProcesses"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardProcessesDesc"))}</span>` +
      `</div>` +
      `<div class="row-control" style="flex: 1; justify-content: flex-end; margin-left: 20px;">` +
        `<input type="text" class="session-cleanup-input proc-list-input" style="width: 100%; max-width: 320px;" />` +
      `</div>`;
    const procInput = procRow.querySelector(".proc-list-input");
    procInput.value = flowGuardData.distractionProcesses.join(", ");
    if (!flowGuardData.enabled) {
      procInput.disabled = true;
      procInput.style.opacity = "0.5";
    }
    procInput.addEventListener("change", () => {
      const arr = procInput.value.split(",")
        .map(v => v.trim().toLowerCase())
        .filter(Boolean);
      updateFlowGuard({ distractionProcesses: arr }).then((success) => {
        if (!success) procInput.value = getFlowGuard().distractionProcesses.join(", ");
      });
    });
    distractionRows.push(procRow);

    // Distraction Titles
    const titleRow = document.createElement("div");
    titleRow.className = "row";
    titleRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardTitles"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardTitlesDesc"))}</span>` +
      `</div>` +
      `<div class="row-control" style="flex: 1; justify-content: flex-end; margin-left: 20px;">` +
        `<input type="text" class="session-cleanup-input title-list-input" style="width: 100%; max-width: 320px;" />` +
      `</div>`;
    const titleInput = titleRow.querySelector(".title-list-input");
    titleInput.value = flowGuardData.distractionTitles.join(", ");
    if (!flowGuardData.enabled) {
      titleInput.disabled = true;
      titleInput.style.opacity = "0.5";
    }
    titleInput.addEventListener("change", () => {
      const arr = titleInput.value.split(",")
        .map(v => v.trim())
        .filter(Boolean);
      updateFlowGuard({ distractionTitles: arr }).then((success) => {
        if (!success) titleInput.value = getFlowGuard().distractionTitles.join(", ");
      });
    });
    distractionRows.push(titleRow);

    parent.appendChild(helpers.buildSection(t("flowGuardSectionDistractions"), distractionRows));

    // 3. Sedentary Reminder Section
    const sedentaryRows = [];

    // Active Threshold (Grace Period)
    const activeThresholdRow = document.createElement("div");
    activeThresholdRow.className = "row";
    activeThresholdRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardActiveThreshold"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardActiveThresholdDesc"))}</span>` +
      `</div>` +
      `<div class="row-control session-cleanup-control">` +
        `<input type="text" class="session-cleanup-input active-threshold-input" inputmode="numeric" style="width: 80px; text-align: right;" />` +
        `<span class="session-cleanup-unit">${helpers.escapeHtml(t("unitMinutes"))}</span>` +
      `</div>`;
    const activeThresholdInput = activeThresholdRow.querySelector(".active-threshold-input");
    activeThresholdInput.value = String(Math.round(flowGuardData.activeThresholdMs / 60000));
    if (!flowGuardData.enabled) {
      activeThresholdInput.disabled = true;
      activeThresholdInput.style.opacity = "0.5";
    }
    activeThresholdInput.addEventListener("change", () => {
      const val = parseInt(activeThresholdInput.value.trim(), 10);
      if (Number.isInteger(val) && val >= 1) {
        updateFlowGuard({ activeThresholdMs: val * 60000 }).then((success) => {
          if (!success) activeThresholdInput.value = String(Math.round(getFlowGuard().activeThresholdMs / 60000));
        });
      } else {
        ops.showToast(t("toastSaveFailed") + "Must be >= 1", { error: true });
        activeThresholdInput.value = String(Math.round(getFlowGuard().activeThresholdMs / 60000));
      }
    });
    sedentaryRows.push(activeThresholdRow);

    // Exhausted Threshold (Sedentary Timer)
    const exhaustedThresholdRow = document.createElement("div");
    exhaustedThresholdRow.className = "row";
    exhaustedThresholdRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardExhaustedThreshold"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardExhaustedThresholdDesc"))}</span>` +
      `</div>` +
      `<div class="row-control session-cleanup-control">` +
        `<input type="text" class="session-cleanup-input exhausted-threshold-input" inputmode="numeric" style="width: 80px; text-align: right;" />` +
        `<span class="session-cleanup-unit">${helpers.escapeHtml(t("unitMinutes"))}</span>` +
      `</div>`;
    const exhaustedThresholdInput = exhaustedThresholdRow.querySelector(".exhausted-threshold-input");
    exhaustedThresholdInput.value = String(Math.round(flowGuardData.exhaustedThresholdMs / 60000));
    if (!flowGuardData.enabled) {
      exhaustedThresholdInput.disabled = true;
      exhaustedThresholdInput.style.opacity = "0.5";
    }
    exhaustedThresholdInput.addEventListener("change", () => {
      const val = parseInt(exhaustedThresholdInput.value.trim(), 10);
      if (Number.isInteger(val) && val >= 1) {
        updateFlowGuard({ exhaustedThresholdMs: val * 60000 }).then((success) => {
          if (!success) exhaustedThresholdInput.value = String(Math.round(getFlowGuard().exhaustedThresholdMs / 60000));
        });
      } else {
        ops.showToast(t("toastSaveFailed") + "Must be >= 1", { error: true });
        exhaustedThresholdInput.value = String(Math.round(getFlowGuard().exhaustedThresholdMs / 60000));
      }
    });
    sedentaryRows.push(exhaustedThresholdRow);

    // Stretch Duration
    const stretchDurationRow = document.createElement("div");
    stretchDurationRow.className = "row";
    stretchDurationRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("rowFlowGuardStretchDuration"))}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("rowFlowGuardStretchDurationDesc"))}</span>` +
      `</div>` +
      `<div class="row-control session-cleanup-control">` +
        `<input type="text" class="session-cleanup-input stretch-duration-input" inputmode="numeric" style="width: 80px; text-align: right;" />` +
        `<span class="session-cleanup-unit">${helpers.escapeHtml(t("unitSeconds"))}</span>` +
      `</div>`;
    const stretchDurationInput = stretchDurationRow.querySelector(".stretch-duration-input");
    stretchDurationInput.value = String(Math.round(flowGuardData.stretchDurationMs / 1000));
    if (!flowGuardData.enabled) {
      stretchDurationInput.disabled = true;
      stretchDurationInput.style.opacity = "0.5";
    }
    stretchDurationInput.addEventListener("change", () => {
      const val = parseInt(stretchDurationInput.value.trim(), 10);
      if (Number.isInteger(val) && val >= 10) {
        updateFlowGuard({ stretchDurationMs: val * 1000 }).then((success) => {
          if (!success) stretchDurationInput.value = String(Math.round(getFlowGuard().stretchDurationMs / 1000));
        });
      } else {
        ops.showToast(t("toastSaveFailed") + "Must be >= 10", { error: true });
        stretchDurationInput.value = String(Math.round(getFlowGuard().stretchDurationMs / 1000));
      }
    });
    sedentaryRows.push(stretchDurationRow);

    parent.appendChild(helpers.buildSection(t("flowGuardSectionSedentary"), sedentaryRows));

    // 4. Monitoring & Tuning Section
    const tuningRows = [];

    function buildTuningRow(labelKey, descKey, configKey, defaultVal, minVal) {
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML =
        `<div class="row-text">` +
          `<span class="row-label">${helpers.escapeHtml(t(labelKey) || labelKey)}</span>` +
          `<span class="row-desc">${helpers.escapeHtml(t(descKey) || "")}</span>` +
        `</div>` +
        `<div class="row-control session-cleanup-control">` +
          `<input type="text" class="session-cleanup-input tuning-input" inputmode="numeric" style="width: 80px; text-align: right;" />` +
          `<span class="session-cleanup-unit">${helpers.escapeHtml(t("unitMs") || t("unitMilliseconds") || "ms")}</span>` +
        `</div>`;
      const input = row.querySelector(".tuning-input");
      input.value = String(flowGuardData[configKey] !== undefined ? flowGuardData[configKey] : defaultVal);
      if (!flowGuardData.enabled) {
        input.disabled = true;
        input.style.opacity = "0.5";
      }
      input.addEventListener("change", () => {
        const val = parseInt(input.value.trim(), 10);
        if (Number.isInteger(val) && val >= minVal) {
          updateFlowGuard({ [configKey]: val }).then((success) => {
            if (!success) input.value = String(getFlowGuard()[configKey] !== undefined ? getFlowGuard()[configKey] : defaultVal);
          });
        } else {
          ops.showToast(t("toastSaveFailed") + `Must be >= ${minVal}`, { error: true });
          input.value = String(getFlowGuard()[configKey] !== undefined ? getFlowGuard()[configKey] : defaultVal);
        }
      });
      return row;
    }

    tuningRows.push(buildTuningRow(
      "rowFlowGuardPollIntervalMs", "rowFlowGuardPollIntervalMsDesc",
      "pollIntervalMs", 2000, 200
    ));
    tuningRows.push(buildTuningRow(
      "rowFlowGuardBossKeyIgnoreDurationMs", "rowFlowGuardBossKeyIgnoreDurationMsDesc",
      "bossKeyIgnoreDurationMs", 3000, 500
    ));
    tuningRows.push(buildTuningRow(
      "rowFlowGuardBossKeyDebounceMs", "rowFlowGuardBossKeyDebounceMsDesc",
      "bossKeyDebounceMs", 1000, 100
    ));

    parent.appendChild(helpers.buildSection(t("flowGuardSectionTuning") || "监控与防抖优化", tuningRows));
  }

  function init(core) {
    state = core.state;
    readers = core.readers;
    helpers = core.helpers;
    ops = core.ops;
    i18n = core.i18n;

    core.tabs.flowGuard = {
      render
    };
  }

  root.ClawdSettingsTabFlowGuard = { init };
})(globalThis);
