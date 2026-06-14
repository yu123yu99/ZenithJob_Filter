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
      {
        id: "snack-fish",
        nameKey: "snackFishName",
        descKey: "snackFishDesc",
        price: 10,
        icon: "🐟",
        themeClass: "snack-theme-fish",
        badges: [
          { text: "🍗 -35", class: "badge-hunger-fancy" },
          { text: "❤️ +2", class: "badge-affection-fancy" }
        ]
      },
      {
        id: "snack-drink",
        nameKey: "snackDrinkName",
        descKey: "snackDrinkDesc",
        price: 25,
        icon: "⚡",
        themeClass: "snack-theme-drink",
        badges: [
          { text: "⚡ -30", class: "badge-fatigue-fancy" },
          { text: "🍗 -10", class: "badge-hunger-fancy" },
          { text: "❤️ +5", class: "badge-affection-fancy" }
        ]
      },
      {
        id: "snack-catnip",
        nameKey: "snackCatnipName",
        descKey: "snackCatnipDesc",
        price: 50,
        icon: "🌿",
        themeClass: "snack-theme-catnip",
        badges: [
          { text: "❤️ +30", class: "badge-affection-fancy" },
          { text: "⚡ -15", class: "badge-fatigue-fancy" }
        ]
      },
    ];

    const grid = document.createElement("div");
    grid.className = "snack-grid-fancy";

    for (const snack of list) {
      const card = document.createElement("div");
      card.className = "snack-fancy-card";

      // Header
      const header = document.createElement("div");
      header.className = "snack-header-fancy";

      const avatar = document.createElement("div");
      avatar.className = `snack-avatar-wrapper-fancy ${snack.themeClass}`;
      avatar.textContent = snack.icon;

      const meta = document.createElement("div");
      meta.className = "snack-meta-fancy";

      const title = document.createElement("div");
      title.className = "snack-title-fancy";
      title.textContent = t(snack.nameKey);

      const price = document.createElement("div");
      price.className = "snack-price-tag-fancy";
      price.innerHTML = `${snack.price} <span>🪙</span>`;

      meta.appendChild(title);
      meta.appendChild(price);
      header.appendChild(avatar);
      header.appendChild(meta);

      // Body
      const body = document.createElement("div");
      body.className = "tools-action-copy";

      const desc = document.createElement("div");
      desc.className = "snack-desc-fancy";
      desc.textContent = t(snack.descKey);

      const badgesWrapper = document.createElement("div");
      badgesWrapper.className = "snack-effects-badges-fancy";

      for (const badge of snack.badges) {
        const bSpan = document.createElement("span");
        bSpan.className = `snack-effect-badge-fancy ${badge.class}`;
        bSpan.textContent = badge.text;
        badgesWrapper.appendChild(bSpan);
      }

      body.appendChild(desc);
      body.appendChild(badgesWrapper);

      // Buy Button
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "snack-footer-btn-fancy";
      btn.textContent = t("snackBuyStoreBtn") || "购买存入背包";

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
              const msg = (t("toastSnackBoughtStore") || "成功购买了{name}！已放入背包。")
                .replace("{name}", snackNames[snack.id]);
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

      card.appendChild(header);
      card.appendChild(body);
      card.appendChild(btn);
      grid.appendChild(card);
    }

    return grid;
  }

  function buildSnackInventorySection(prefs) {
    const inventory = (prefs.stats && prefs.stats.inventory) || {
      "snack-fish": 0,
      "snack-drink": 0,
      "snack-catnip": 0,
    };
    const list = [
      {
        id: "snack-fish",
        nameKey: "snackFishName",
        descKey: "snackFishDesc",
        icon: "🐟",
        themeClass: "snack-theme-fish",
        badges: [
          { text: "🍗 -35", class: "badge-hunger-fancy" },
          { text: "❤️ +2", class: "badge-affection-fancy" }
        ]
      },
      {
        id: "snack-drink",
        nameKey: "snackDrinkName",
        descKey: "snackDrinkDesc",
        icon: "⚡",
        themeClass: "snack-theme-drink",
        badges: [
          { text: "⚡ -30", class: "badge-fatigue-fancy" },
          { text: "🍗 -10", class: "badge-hunger-fancy" },
          { text: "❤️ +5", class: "badge-affection-fancy" }
        ]
      },
      {
        id: "snack-catnip",
        nameKey: "snackCatnipName",
        descKey: "snackCatnipDesc",
        icon: "🌿",
        themeClass: "snack-theme-catnip",
        badges: [
          { text: "❤️ +30", class: "badge-affection-fancy" },
          { text: "⚡ -15", class: "badge-fatigue-fancy" }
        ]
      },
    ];

    const container = document.createElement("div");

    let isEmpty = true;
    for (const snack of list) {
      const count = inventory[snack.id] || 0;
      if (count > 0) {
        isEmpty = false;
        break;
      }
    }

    if (isEmpty) {
      const emptyState = document.createElement("div");
      emptyState.className = "inventory-empty-state-fancy";
      emptyState.innerHTML =
        `<div class="inventory-empty-icon-fancy">🎒</div>` +
        `<div>${helpers.escapeHtml(t("snackEmptyInventory") || "背包空空如也，快去上面商店买点吃的吧！")}</div>`;
      container.appendChild(emptyState);
      return container;
    }

    const grid = document.createElement("div");
    grid.className = "snack-grid-fancy";

    for (const snack of list) {
      const count = inventory[snack.id] || 0;
      if (count <= 0) continue;

      const card = document.createElement("div");
      card.className = "snack-fancy-card";

      // Count badge
      const countBadge = document.createElement("div");
      countBadge.className = "snack-count-badge-fancy";
      countBadge.textContent = `x${count}`;
      card.appendChild(countBadge);

      // Header
      const header = document.createElement("div");
      header.className = "snack-header-fancy";

      const avatar = document.createElement("div");
      avatar.className = `snack-avatar-wrapper-fancy ${snack.themeClass}`;
      avatar.textContent = snack.icon;

      const meta = document.createElement("div");
      meta.className = "snack-meta-fancy";

      const title = document.createElement("div");
      title.className = "snack-title-fancy";
      title.textContent = t(snack.nameKey);

      meta.appendChild(title);
      header.appendChild(avatar);
      header.appendChild(meta);

      // Body
      const body = document.createElement("div");
      body.className = "tools-action-copy";

      const desc = document.createElement("div");
      desc.className = "snack-desc-fancy";
      desc.textContent = t(snack.descKey);

      const badgesWrapper = document.createElement("div");
      badgesWrapper.className = "snack-effects-badges-fancy";

      for (const badge of snack.badges) {
        const bSpan = document.createElement("span");
        bSpan.className = `snack-effect-badge-fancy ${badge.class}`;
        bSpan.textContent = badge.text;
        badgesWrapper.appendChild(bSpan);
      }

      body.appendChild(desc);
      body.appendChild(badgesWrapper);

      // Buttons split group
      const btnGroup = document.createElement("div");
      btnGroup.className = "snack-btn-split-fancy";

      const useBtn = document.createElement("button");
      useBtn.type = "button";
      useBtn.className = "snack-footer-btn-fancy";
      useBtn.textContent = t("snackUseBtn") || "食用";

      useBtn.addEventListener("click", () => {
        useBtn.disabled = true;
        window.settingsAPI.command("useSnack", { snackId: snack.id })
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
              const msg = (t("toastSnackUsed") || "成功使用了{name}！{effect}")
                .replace("{name}", snackNames[snack.id])
                .replace("{effect}", snackEffects[snack.id]);
              ops.showToast(msg);
              ops.requestRender({ content: true });
            } else {
              ops.showToast((res && res.message) || "使用失败", { error: true });
              useBtn.disabled = false;
            }
          })
          .catch((err) => {
            ops.showToast((err && err.message) || "使用失败", { error: true });
            useBtn.disabled = false;
          });
      });

      const sellBtn = document.createElement("button");
      sellBtn.type = "button";
      sellBtn.className = "snack-footer-btn-fancy snack-btn-secondary-fancy";
      const refunds = { "snack-fish": 5, "snack-drink": 12, "snack-catnip": 25 };
      sellBtn.textContent = `${t("snackSellBtn") || "出售"} (+${refunds[snack.id]} 🪙)`;

      sellBtn.addEventListener("click", () => {
        sellBtn.disabled = true;
        window.settingsAPI.command("sellSnack", { snackId: snack.id })
          .then((res) => {
            if (res && res.status === "ok") {
              const snackNames = {
                "snack-fish": t("snackFishName") || "小鱼干",
                "snack-drink": t("snackDrinkName") || "能量饮料",
                "snack-catnip": t("snackCatnipName") || "猫草",
              };
              const msg = (t("toastSnackSold") || "成功出售了{name}！获得了 {refund} 金币。")
                .replace("{name}", snackNames[snack.id])
                .replace("{refund}", String(refunds[snack.id]));
              ops.showToast(msg);
              ops.requestRender({ content: true });
            } else {
              ops.showToast((res && res.message) || "出售失败", { error: true });
              sellBtn.disabled = false;
            }
          })
          .catch((err) => {
            ops.showToast((err && err.message) || "出售失败", { error: true });
            sellBtn.disabled = false;
          });
      });

      btnGroup.appendChild(useBtn);
      btnGroup.appendChild(sellBtn);

      card.appendChild(header);
      card.appendChild(body);
      card.appendChild(btnGroup);
      grid.appendChild(card);
    }

    container.appendChild(grid);
    return container;
  }

  function buildWishPoolSection(prefs) {
    const coins = (prefs.stats && prefs.stats.coins) || 0;

    const card = document.createElement("div");
    card.className = "wishpool-card-fancy";

    const left = document.createElement("div");
    left.className = "wishpool-left";

    const title = document.createElement("div");
    title.className = "wishpool-title";
    title.innerHTML = `<span>🎰</span> <span>${helpers.escapeHtml(t("wishPoolTitle") || "幸运许愿池")}</span>`;

    const desc = document.createElement("div");
    desc.className = "wishpool-desc";
    desc.textContent = t("wishPoolDesc") || "向桌宠的许愿池投入 10 🪙，它会跳入池中为你摸鱼捞宝，随机获得各种零食、大笔金币或超稀有至尊黄金特效！";

    left.appendChild(title);
    left.appendChild(desc);

    const right = document.createElement("div");
    right.className = "wishpool-right";

    const slot = document.createElement("div");
    slot.className = "wish-slot-machine";

    const slotInner = document.createElement("div");
    slotInner.className = "wish-slot-inner";
    slotInner.textContent = "🎰";
    slot.appendChild(slotInner);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "snack-footer-btn-fancy";
    btn.style.background = "linear-gradient(to right, #a855f7, #ec4899)";
    btn.textContent = `${t("wishPoolBtn") || "投入 10 🪙 许愿"}`;

    if (coins < 10) {
      btn.disabled = true;
      btn.title = t("toastSnackNoCoins")
        ? t("toastSnackNoCoins").replace("{price}", "10").replace("{coins}", String(coins))
        : `金币不足！需要 10 金币，当前仅有 ${coins} 金币。`;
    }

    let isSpinning = false;
    btn.addEventListener("click", () => {
      if (isSpinning) return;
      isSpinning = true;
      btn.disabled = true;

      slot.classList.add("spinning");
      slotInner.classList.add("spin-anim");

      window.settingsAPI.command("luckyDraw")
        .then((res) => {
          if (res && res.status === "ok") {
            const rewardEmoji = {
              "snack-fish": "🐟",
              "snack-drink": "⚡",
              "snack-catnip": "🌿",
              "coins": "🪙",
              "gold-effect": "✨"
            };

            const targetEmoji = rewardEmoji[res.type] || "🎁";

            setTimeout(() => {
              slotInner.classList.remove("spin-anim");
              slotInner.style.transform = "scale(0)";

              setTimeout(() => {
                slotInner.textContent = targetEmoji;
                slotInner.style.transform = "scale(1.3)";
                slotInner.style.transition = "transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275)";
                slot.classList.remove("spinning");

                const rewardMessage = (t("toastLuckyDrawSuccess") || "你听见‘噗通’一声！桌宠为你捞回了：{reward}！")
                  .replace("{reward}", res.rewardName);
                ops.showToast(rewardMessage);

                setTimeout(() => {
                  isSpinning = false;
                  ops.requestRender({ content: true });
                }, 800);
              }, 150);
            }, 1000);
          } else {
            ops.showToast((res && res.message) || "许愿失败", { error: true });
            slot.classList.remove("spinning");
            slotInner.classList.remove("spin-anim");
            isSpinning = false;
            btn.disabled = false;
          }
        })
        .catch((err) => {
          ops.showToast((err && err.message) || "许愿失败", { error: true });
          slot.classList.remove("spinning");
          slotInner.classList.remove("spin-anim");
          isSpinning = false;
          btn.disabled = false;
        });
    });

    right.appendChild(slot);
    right.appendChild(btn);

    card.appendChild(left);
    card.appendChild(right);

    return card;
  }

  function render(parent) {
    // 注入专属的零食商店与背包高级卡片样式
    if (!document.getElementById("snack-shop-style-tag")) {
      const style = document.createElement("style");
      style.id = "snack-shop-style-tag";
      style.textContent = `
        .snack-gold-wallet {
          background: linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%);
          border: 1px solid rgba(245, 158, 11, 0.25);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
          border-radius: 16px;
          padding: 16px 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
          transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
          position: relative;
          overflow: hidden;
        }
        .snack-gold-wallet::before {
          content: '';
          position: absolute;
          top: -50%;
          left: -50%;
          width: 200%;
          height: 200%;
          background: radial-gradient(circle, rgba(245, 158, 11, 0.08) 0%, transparent 70%);
          pointer-events: none;
        }
        .snack-gold-wallet:hover {
          border-color: rgba(245, 158, 11, 0.45);
          box-shadow: 0 6px 24px rgba(245, 158, 11, 0.12);
        }
        .wallet-label-fancy {
          font-size: 14px;
          color: var(--text-secondary, #9ca3af);
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 600;
        }
        .wallet-amount-wrapper-fancy {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .wallet-amount-fancy {
          font-size: 28px;
          font-weight: 800;
          color: #fbbf24;
          font-family: 'Outfit', 'Inter', sans-serif;
          text-shadow: 0 2px 10px rgba(245, 158, 11, 0.35);
        }
        .wallet-icon-fancy {
          font-size: 26px;
          animation: coin-float-tab 3s ease-in-out infinite;
          display: inline-block;
        }
        @keyframes coin-float-tab {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(-4px) rotate(12deg); }
        }
        .snack-grid-fancy {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
          gap: 16px;
          margin-bottom: 20px;
        }
        .snack-fancy-card {
          background: color-mix(in srgb, var(--panel-bg) 96%, var(--bg));
          border: 1px solid var(--row-border, rgba(255, 255, 255, 0.08));
          border-radius: 16px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 12px;
          position: relative;
          overflow: hidden;
          transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02);
        }
        .snack-fancy-card:hover {
          transform: translateY(-4px);
          border-color: var(--accent, #6366f1);
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
        }
        .snack-header-fancy {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .snack-avatar-wrapper-fancy {
          width: 46px;
          height: 46px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 24px;
          transition: transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.1);
        }
        .snack-fancy-card:hover .snack-avatar-wrapper-fancy {
          transform: scale(1.12) rotate(6deg);
        }
        .snack-theme-fish { background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.2); }
        .snack-theme-drink { background: rgba(168, 85, 247, 0.12); border: 1px solid rgba(168, 85, 247, 0.2); }
        .snack-theme-catnip { background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.2); }

        .snack-meta-fancy {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .snack-title-fancy {
          font-weight: 700;
          font-size: 15px;
          color: var(--text-primary);
        }
        .snack-price-tag-fancy {
          font-size: 12px;
          color: #fbbf24;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 3px;
        }
        .snack-desc-fancy {
          font-size: 12px;
          color: var(--text-secondary);
          line-height: 1.4;
          min-height: 34px;
        }
        .snack-effects-badges-fancy {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 2px;
        }
        .snack-effect-badge-fancy {
          font-size: 11px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 20px;
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .badge-hunger-fancy { background: rgba(239, 68, 68, 0.12); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); }
        .badge-fatigue-fancy { background: rgba(99, 102, 241, 0.12); color: #6366f1; border: 1px solid rgba(99, 102, 241, 0.2); }
        .badge-affection-fancy { background: rgba(236, 72, 153, 0.12); color: #ec4899; border: 1px solid rgba(236, 72, 153, 0.2); }

        .snack-footer-btn-fancy {
          background: linear-gradient(to right, var(--accent, #6366f1), color-mix(in srgb, var(--accent) 80%, #000));
          color: #fff;
          border: none;
          border-radius: 10px;
          padding: 8px 16px;
          font-weight: 700;
          font-size: 13px;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          width: 100%;
        }
        .snack-footer-btn-fancy:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
        }
        .snack-footer-btn-fancy:active:not(:disabled) {
          transform: translateY(1px);
        }
        .snack-footer-btn-fancy:disabled {
          background: var(--row-border, #e5e7eb) !important;
          color: var(--text-tertiary, #9ca3af) !important;
          cursor: not-allowed;
          opacity: 0.65;
          box-shadow: none !important;
          transform: none !important;
        }
        .snack-count-badge-fancy {
          position: absolute;
          top: 10px;
          right: 10px;
          background: #ef4444;
          color: #fff;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 10px;
          min-width: 16px;
          text-align: center;
          box-shadow: 0 2px 6px rgba(239, 68, 68, 0.35);
          z-index: 2;
        }
        .inventory-empty-state-fancy {
          padding: 36px 20px;
          text-align: center;
          background: color-mix(in srgb, var(--panel-bg) 50%, transparent);
          border: 2px dashed var(--row-border, #e5e7eb);
          border-radius: 16px;
          color: var(--text-secondary);
          font-size: 13px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
        }
        .inventory-empty-icon-fancy {
          font-size: 36px;
          animation: empty-bounce-tab 2s ease-in-out infinite;
        }
        @keyframes empty-bounce-tab {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        .snack-btn-split-fancy {
          display: flex;
          gap: 8px;
          width: 100%;
        }
        .snack-btn-split-fancy button {
          flex: 1;
        }
        .snack-btn-secondary-fancy {
          background: transparent !important;
          border: 1px solid var(--row-border) !important;
          color: var(--text-primary) !important;
          box-shadow: none !important;
        }
        .snack-btn-secondary-fancy:hover:not(:disabled) {
          background: color-mix(in srgb, var(--text-primary) 8%, transparent) !important;
          border-color: var(--text-secondary) !important;
        }
        .wishpool-card-fancy {
          background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%);
          border: 1px solid rgba(168, 85, 247, 0.25);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
          border-radius: 16px;
          padding: 18px 22px;
          display: flex;
          gap: 20px;
          align-items: center;
          margin-bottom: 20px;
          transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
          position: relative;
          overflow: hidden;
        }
        .wishpool-card-fancy:hover {
          border-color: rgba(168, 85, 247, 0.45);
          box-shadow: 0 8px 28px rgba(168, 85, 247, 0.15);
        }
        .wishpool-left {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .wishpool-title {
          font-weight: 700;
          font-size: 16px;
          color: var(--text-primary);
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .wishpool-desc {
          font-size: 12px;
          color: var(--text-secondary);
          line-height: 1.45;
        }
        .wishpool-right {
          width: 180px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        }
        .wish-slot-machine {
          width: 100%;
          height: 70px;
          background: #0b0f19;
          border: 2px dashed rgba(168, 85, 247, 0.4);
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 36px;
          font-family: 'Outfit', 'Inter', sans-serif;
          position: relative;
          overflow: hidden;
          transition: border-color 0.3s ease;
        }
        .wish-slot-machine.spinning {
          border-color: #ec4899;
          animation: slot-pulse 0.5s ease-in-out infinite alternate;
        }
        @keyframes slot-pulse {
          0% { box-shadow: 0 0 4px rgba(236, 72, 153, 0.2); }
          100% { box-shadow: 0 0 12px rgba(236, 72, 153, 0.6); }
        }
        .wish-slot-inner {
          display: flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.1s ease;
        }
        .wish-slot-inner.spin-anim {
          animation: spin-wheel 0.15s linear infinite;
        }
        @keyframes spin-wheel {
          0% { transform: translateY(-30px); opacity: 0.3; }
          50% { transform: translateY(30px); opacity: 0.3; }
          100% { transform: translateY(-30px); opacity: 0.3; }
        }
      `;
      document.head.appendChild(style);
    }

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
      shopTitle.textContent = `🛒 ${t("snackShopTitle") || "零食商店"}`;

      const walletCard = document.createElement("div");
      walletCard.className = "snack-gold-wallet";
      walletCard.innerHTML =
        `<div class="wallet-label-fancy">` +
          `<span>👛</span>` +
          `<span>${helpers.escapeHtml(t("virtualPetSectionStats") || "宠物状态")} / ${helpers.escapeHtml(t("coinsLabel") || "我的金币")}</span>` +
        `</div>` +
        `<div class="wallet-amount-wrapper-fancy">` +
          `<span class="wallet-amount-fancy">${prefs.stats.coins || 0}</span>` +
          `<span class="wallet-icon-fancy">🪙</span>` +
        `</div>`;

      const shopSection = document.createElement("section");
      shopSection.className = "section";
      shopSection.appendChild(shopTitle);
      shopSection.appendChild(walletCard);
      shopSection.appendChild(buildSnackShopSection(prefs));

      parent.appendChild(shopSection);

      // 🎰 幸运许愿池 Section
      const wishSection = document.createElement("section");
      wishSection.className = "section";
      wishSection.appendChild(buildWishPoolSection(prefs));
      parent.appendChild(wishSection);

      // 🎒 我的背包 Section
      const invTitle = document.createElement("div");
      invTitle.className = "section-title";
      invTitle.style.marginTop = "20px";
      invTitle.textContent = `🎒 ${t("snackInventoryTitle") || "我的背包"}`;

      const invSection = document.createElement("section");
      invSection.className = "section";
      invSection.appendChild(invTitle);
      invSection.appendChild(buildSnackInventorySection(prefs));

      parent.appendChild(invSection);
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