"use strict";

// src/settings-tab-virtual-pet.js
// 虚拟宠物设置面板

(function initSettingsTabVirtualPet(root) {
  let state = null;
  let helpers = null;
  let ops = null;

  function t(key) {
    return helpers.t(key);
  }

  function getVirtualPetPrefs() {
    const s = state.snapshot;
    return {
      enabled: !!(s && s.virtualPetEnabled),
      config: (s && s.virtualPetConfig) || {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
        affectionDecayRate: 0.01,
        pomodoroFocusFatigueOffset: 20.0,
      },
      stats: (s && s.virtualPetStats) || {
        hunger: 20,
        fatigue: 0,
        affection: 50,
        lastUpdateAt: Date.now(),
      },
    };
  }

  function updatePref(key, value) {
    if (!window.settingsAPI || typeof window.settingsAPI.update !== "function") {
      ops.showToast(t("toastSaveFailed") + "settings API unavailable", { error: true });
      return Promise.reject(new Error("API unavailable"));
    }
    return window.settingsAPI.update(key, value).then((result) => {
      if (!result || result.status !== "ok") {
        ops.showToast(t("toastSaveFailed") + ((result && result.message) || "unknown error"), { error: true });
        return false;
      }
      return true;
    }).catch((err) => {
      ops.showToast(t("toastSaveFailed") + (err && err.message), { error: true });
      return false;
    });
  }

  function updateConfig(updatedFields) {
    const current = getVirtualPetPrefs().config;
    return updatePref("virtualPetConfig", { ...current, ...updatedFields });
  }

  function buildStatBar(label, value, max, color) {
    const pct = Math.round((value / max) * 100);
    const div = document.createElement("div");
    div.className = "row";
    div.style.flexDirection = "column";
    div.style.alignItems = "stretch";
    div.style.gap = "4px";
    div.innerHTML =
      `<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary,#888);">` +
        `<span>${helpers.escapeHtml(label)}</span>` +
        `<span>${pct}%</span>` +
      `</div>` +
      `<div style="height:6px;border-radius:4px;background:var(--border,#e5e7eb);overflow:hidden;">` +
        `<div style="height:100%;width:${pct}%;background:${color};border-radius:4px;transition:width 0.4s ease;"></div>` +
      `</div>`;
    return div;
  }

  function render(parent) {
    const h1 = document.createElement("h1");
    h1.textContent = t("virtualPetTitle") || "🐾 虚拟宠物";
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("virtualPetSubtitle") || "桌宠拥有自己的状态：会饿、会累，也需要你的陪伴。";
    parent.appendChild(subtitle);

    const prefs = getVirtualPetPrefs();

    // ── Section 1: 核心开关 ──
    const coreRows = [];

    const enableRow = document.createElement("div");
    enableRow.className = "row";
    enableRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("virtualPetEnable") || "启用虚拟宠物系统")}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("virtualPetEnableDesc") || "开启后宠物会有饥饿度、疲劳度，并在状态变化时弹出提示。")}</span>` +
      `</div>` +
      `<div class="row-control"><div class="switch" role="switch" tabindex="0"></div></div>`;
    const sw = enableRow.querySelector(".switch");
    helpers.setSwitchVisual(sw, prefs.enabled);
    const toggleEnabled = () => {
      const cur = getVirtualPetPrefs();
      const nextVal = !cur.enabled;
      sw.classList.add("pending");
      updatePref("virtualPetEnabled", nextVal).then((success) => {
        sw.classList.remove("pending");
        if (success) {
          helpers.setSwitchVisual(sw, nextVal);
          ops.selectTab("virtualPet");
        } else {
          helpers.setSwitchVisual(sw, cur.enabled);
        }
      });
    };
    sw.addEventListener("click", toggleEnabled);
    sw.addEventListener("keydown", (ev) => {
      if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); toggleEnabled(); }
    });
    coreRows.push(enableRow);

    // 剪贴板监控说明（只读提示）
    const clipRow = document.createElement("div");
    clipRow.className = "row";
    clipRow.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label">${helpers.escapeHtml(t("virtualPetClipboard") || "Clipboard Monitoring")}</span>` +
        `<span class="row-desc">${helpers.escapeHtml(t("virtualPetClipboardDesc") || "When you copy large code blocks, the pet plays a carrying animation.")}</span>` +
      `</div>` +
      `<div class="row-control"><span style="font-size:12px;color:var(--text-secondary,#888);">${prefs.enabled ? "✅ 已启用" : "⏸ 已暂停"}</span></div>`;
    coreRows.push(clipRow);

    parent.appendChild(helpers.buildSection(t("virtualPetSectionCore") || "基础设置", coreRows));

    // ── Section 2: 宠物当前状态 ──
    if (prefs.enabled) {
      const statsRows = [];
      const { hunger, fatigue, affection } = prefs.stats;

      statsRows.push(buildStatBar(
        t("virtualPetHunger") || "饥饿度",
        hunger, 100,
        hunger > 80 ? "#ef4444" : hunger > 50 ? "#f59e0b" : "#10b981"
      ));
      statsRows.push(buildStatBar(
        t("virtualPetFatigue") || "疲劳度",
        fatigue, 100,
        fatigue > 80 ? "#ef4444" : fatigue > 50 ? "#f59e0b" : "#6366f1"
      ));
      statsRows.push(buildStatBar(
        t("virtualPetAffection") || "亲密度",
        affection, 100,
        "#ec4899"
      ));

      parent.appendChild(helpers.buildSection(t("virtualPetSectionStats") || "宠物状态", statsRows));
    }

    // ── Section 3: 速率调整 ──
    if (prefs.enabled) {
      const rateRows = [];

      function buildRateRow(labelKey, descKey, configKey, defaultVal, unitKey) {
        const row = document.createElement("div");
        row.className = "row";
        row.innerHTML =
          `<div class="row-text">` +
            `<span class="row-label">${helpers.escapeHtml(t(labelKey) || labelKey)}</span>` +
            `<span class="row-desc">${helpers.escapeHtml(t(descKey) || "")}</span>` +
          `</div>` +
          `<div class="row-control session-cleanup-control">` +
            `<input type="text" class="session-cleanup-input rate-input" inputmode="decimal" style="width:80px;text-align:right;" value="${prefs.config[configKey] || defaultVal}" />` +
            `<span class="session-cleanup-unit">${helpers.escapeHtml(t(unitKey) || "/min")}</span>` +
          `</div>`;
        const input = row.querySelector(".rate-input");
        input.addEventListener("change", () => {
          const val = parseFloat(input.value.trim());
          if (Number.isFinite(val) && val >= 0) {
            updateConfig({ [configKey]: val }).then((success) => {
              if (!success) input.value = String(prefs.config[configKey] || defaultVal);
            });
          } else {
            input.value = String(prefs.config[configKey] || defaultVal);
          }
        });
        return row;
      }

      rateRows.push(buildRateRow(
        "virtualPetHungerRate", "virtualPetHungerRateDesc",
        "hungerDecayRate", 0.5, "unitPerMin"
      ));
      rateRows.push(buildRateRow(
        "virtualPetFatigueRate", "virtualPetFatigueRateDesc",
        "fatigueIncreaseRate", 1.0, "unitPerMin"
      ));
      rateRows.push(buildRateRow(
        "virtualPetFatigueRecovery", "virtualPetFatigueRecoveryDesc",
        "fatigueDecayRate", 2.0, "unitPerMin"
      ));
      rateRows.push(buildRateRow(
        "virtualPetAffectionDecay", "virtualPetAffectionDecayDesc",
        "affectionDecayRate", 0.01, "unitPerMin"
      ));
      rateRows.push(buildRateRow(
        "virtualPetPomodoroFocusFatigue", "virtualPetPomodoroFocusFatigueDesc",
        "pomodoroFocusFatigueOffset", 20.0, "unitPoints"
      ));

      parent.appendChild(helpers.buildSection(t("virtualPetSectionRates") || "速率配置", rateRows));

      // ── Section 4: 自定义台词 ──
      const speechRows = [];

      function buildTextareaRow(labelKey, descKey, configKey, defaultVal) {
        const row = document.createElement("div");
        row.className = "row";
        row.style.flexDirection = "column";
        row.style.alignItems = "stretch";
        row.style.gap = "6px";
        row.innerHTML =
          `<div class="row-text">` +
            `<span class="row-label">${helpers.escapeHtml(t(labelKey) || labelKey)}</span>` +
            `<span class="row-desc">${helpers.escapeHtml(t(descKey) || "")}</span>` +
          `</div>` +
          `<div style="display:flex;width:100%;">` +
            `<textarea class="custom-speech-textarea" style="width:100%;min-height:60px;padding:8px;border-radius:4px;border:1px solid var(--border,#e5e7eb);background:var(--bg-input,transparent);color:var(--text,inherit);font-family:inherit;font-size:13px;resize:vertical;" placeholder="${helpers.escapeHtml(t("customSpeechPlaceholder") || "多条台词请使用 | 分隔")}">` +
              `${helpers.escapeHtml(prefs.config[configKey] || defaultVal)}` +
            `</textarea>` +
          `</div>`;
        const textarea = row.querySelector(".custom-speech-textarea");
        textarea.addEventListener("change", () => {
          const val = textarea.value;
          updateConfig({ [configKey]: val });
        });
        return row;
      }

      speechRows.push(buildTextareaRow(
        "labelCustomPetLines", "descCustomPetLines",
        "customPetLines", ""
      ));
      speechRows.push(buildTextareaRow(
        "labelCustomFeedLines", "descCustomFeedLines",
        "customFeedLines", ""
      ));
      speechRows.push(buildTextareaRow(
        "labelCustomLowAffectionLines", "descCustomLowAffectionLines",
        "customLowAffectionLines", ""
      ));
      speechRows.push(buildTextareaRow(
        "labelCustomLateNightLines", "descCustomLateNightLines",
        "customLateNightLines", ""
      ));
      speechRows.push(buildTextareaRow(
        "labelCustomHungryLines", "descCustomHungryLines",
        "customHungryLines", ""
      ));
      speechRows.push(buildTextareaRow(
        "labelCustomExhaustedLines", "descCustomExhaustedLines",
        "customExhaustedLines", ""
      ));

      parent.appendChild(helpers.buildSection(t("virtualPetSectionCustomSpeech") || "自定义台词", speechRows));
    }
  }

  function init(core) {
    state = core.state;
    helpers = core.helpers;
    ops = core.ops;

    core.tabs.virtualPet = { render };
  }

  root.ClawdSettingsTabVirtualPet = { init };
})(globalThis);