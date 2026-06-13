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
        starveThreshold: 95,
        starveAffectionDecayRate: 0.1,
        eyeExerciseFatigueReduction: 3,
        eyeExerciseAffectionMultiplier: 0.5,
        feedHungerReduction: 30,
        sadLetterAffectionThreshold: 10,
        sadLetterTriggerDurationMs: 1800000,
        lateNightActiveThresholdMs: 300000,
        gameWinAffectionReward: 5,
        gameWinFatigueReduction: 3,
        gameLoseAffectionReward: 2,
        gameLoseFatigueIncrease: 1,
        gameTieAffectionReward: 3,
      },
      stats: (s && s.virtualPetStats) || {
        hunger: 20,
        fatigue: 0,
        affection: 50,
        coins: 0,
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

  function buildSnackShopSection(prefs) {
    const coins = (prefs.stats && prefs.stats.coins) || 0;
    const list = [
      { id: "snack-fish", nameKey: "snackFishName", descKey: "snackFishDesc", price: 10, icon: "🐟" },
      { id: "snack-drink", nameKey: "snackDrinkName", descKey: "snackDrinkDesc", price: 25, icon: "⚡" },
      { id: "snack-catnip", nameKey: "snackCatnipName", descKey: "snackCatnipDesc", price: 50, icon: "🌿" },
    ];

    const grid = document.createElement("div");
    grid.className = "tools-action-grid";

    for (const snack of list) {
      const card = document.createElement("div");
      card.className = "tools-action-card";
      card.style.minHeight = "auto";
      card.style.padding = "12px";

      const copy = document.createElement("div");
      copy.className = "tools-action-copy";

      const title = document.createElement("div");
      title.className = "tools-action-title";
      title.style.display = "flex";
      title.style.alignItems = "center";
      title.style.gap = "6px";
      title.innerHTML = `<span>${snack.icon}</span> <span>${helpers.escapeHtml(t(snack.nameKey))}</span>`;

      const desc = document.createElement("div");
      desc.className = "tools-action-desc";
      desc.style.fontSize = "0.85em";
      desc.style.lineHeight = "1.35";
      desc.textContent = t(snack.descKey);

      copy.appendChild(title);
      copy.appendChild(desc);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "soft-btn accent";
      btn.style.marginTop = "8px";
      btn.style.width = "100%";
      btn.textContent = `${t("snackBuyBtn") || "购买并食用"} (${snack.price} 🪙)`;

      if (coins < snack.price) {
        btn.disabled = true;
        btn.title = (t("toastSnackNoCoins") || "金币不足！")
          .replace("{price}", String(snack.price))
          .replace("{coins}", String(coins));
      }

      btn.addEventListener("click", () => {
        btn.disabled = true;
        window.settingsAPI.command("buySnack", { snackId: snack.id })
          .then((res) => {
            if (res && res.status === "ok") {
              const snackNames = {
                "snack-fish": t("snackFishName") || "小鱼干",
                "snack-drink": t("snackDrinkName") || "能量饮料",
                "snack-catnip": t("snackCatnipName") || "猫草",
              };
              const snackEffects = {
                "snack-fish": t("effectFish") || "饥饿度 -35, 亲密度 +2",
                "snack-drink": t("effectDrink") || "疲劳度 -30, 饥饿度 -10, 亲密度 +5",
                "snack-catnip": t("effectCatnip") || "亲密度 +30, 疲劳度 -15",
              };
              const msg = (t("toastSnackBought") || "成功购买并食用了{name}！{effect}")
                .replace("{name}", snackNames[snack.id])
                .replace("{effect}", snackEffects[snack.id]);
              ops.showToast(msg);
              ops.requestRender({ content: true });
            } else {
              ops.showToast((res && res.message) || "购买失败", { error: true });
              btn.disabled = false;
            }
          })
          .catch((err) => {
            ops.showToast((err && err.message) || "购买失败", { error: true });
            btn.disabled = false;
          });
      });

      card.appendChild(copy);
      card.appendChild(btn);
      grid.appendChild(card);
    }

    return grid;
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

      // 🛒 零食商店 Section
      const shopTitle = document.createElement("div");
      shopTitle.className = "section-title";
      shopTitle.style.marginTop = "20px";
      shopTitle.textContent = `${t("snackShopTitle") || "零食商店"} (${t("virtualPetSectionStats") || "宠物状态"}: ${prefs.stats.coins || 0} 🪙)`;

      const shopSection = document.createElement("section");
      shopSection.className = "section";
      shopSection.appendChild(shopTitle);
      shopSection.appendChild(buildSnackShopSection(prefs));

      parent.appendChild(shopSection);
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

      // ── Section 5: 互动与惩罚微调 ──
      const tuningRows = [];
      tuningRows.push(buildRateRow(
        "virtualPetFeedHungerReduction", "virtualPetFeedHungerReductionDesc",
        "feedHungerReduction", 30, "unitPoints"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetEyeExerciseFatigueReduction", "virtualPetEyeExerciseFatigueReductionDesc",
        "eyeExerciseFatigueReduction", 3, "unitPoints"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetEyeExerciseAffectionMultiplier", "virtualPetEyeExerciseAffectionMultiplierDesc",
        "eyeExerciseAffectionMultiplier", 0.5, "unitMultiplier"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetStarveThreshold", "virtualPetStarveThresholdDesc",
        "starveThreshold", 95, "unitPoints"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetStarveAffectionDecayRate", "virtualPetStarveAffectionDecayRateDesc",
        "starveAffectionDecayRate", 0.1, "unitPerMin"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetSadLetterAffectionThreshold", "virtualPetSadLetterAffectionThresholdDesc",
        "sadLetterAffectionThreshold", 10, "unitPoints"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetSadLetterTriggerDurationMs", "virtualPetSadLetterTriggerDurationMsDesc",
        "sadLetterTriggerDurationMs", 1800000, "unitMs"
      ));
      tuningRows.push(buildRateRow(
        "virtualPetLateNightActiveThresholdMs", "virtualPetLateNightActiveThresholdMsDesc",
        "lateNightActiveThresholdMs", 300000, "unitMs"
      ));
      parent.appendChild(helpers.buildSection(t("virtualPetSectionTuning") || "互动与惩罚微调", tuningRows));

      // ── Section 6: 小游戏数值设定 ──
      const gameRows = [];
      gameRows.push(buildRateRow(
        "virtualPetGameWinAffectionReward", "virtualPetGameWinAffectionRewardDesc",
        "gameWinAffectionReward", 5, "unitPoints"
      ));
      gameRows.push(buildRateRow(
        "virtualPetGameWinFatigueReduction", "virtualPetGameWinFatigueReductionDesc",
        "gameWinFatigueReduction", 3, "unitPoints"
      ));
      gameRows.push(buildRateRow(
        "virtualPetGameLoseAffectionReward", "virtualPetGameLoseAffectionRewardDesc",
        "gameLoseAffectionReward", 2, "unitPoints"
      ));
      gameRows.push(buildRateRow(
        "virtualPetGameLoseFatigueIncrease", "virtualPetGameLoseFatigueIncreaseDesc",
        "gameLoseFatigueIncrease", 1, "unitPoints"
      ));
      gameRows.push(buildRateRow(
        "virtualPetGameTieAffectionReward", "virtualPetGameTieAffectionRewardDesc",
        "gameTieAffectionReward", 3, "unitPoints"
      ));
      parent.appendChild(helpers.buildSection(t("virtualPetSectionGames") || "小游戏数值设定", gameRows));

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