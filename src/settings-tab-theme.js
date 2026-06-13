"use strict";

(function initSettingsTabTheme(root) {
  const PREVIEW_TARGET_CONTENT_RATIO = 0.55;

  let state = null;
  let runtime = null;
  let helpers = null;
  let ops = null;
  let readers = null;

  function t(key) {
    return helpers.t(key);
  }

  function render(parent) {
    const h1 = document.createElement("h1");
    h1.textContent = t("themeTitle");
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("themeSubtitle");
    parent.appendChild(subtitle);
    parent.appendChild(buildThemeActions());

    if (runtime.registryThemes === null) {
      ops.fetchRegistryThemes().then(() => {
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
    }

    if (runtime.themeList === null) {
      const loading = document.createElement("div");
      loading.className = "placeholder-desc";
      parent.appendChild(loading);
      ops.fetchThemes().then(() => {
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
      return;
    }

    if (runtime.themeList.length === 0) {
      const empty = document.createElement("div");
      empty.className = "placeholder";
      empty.innerHTML = `<div class="placeholder-desc">${helpers.escapeHtml(t("themeEmpty"))}</div>`;
      parent.appendChild(empty);
      return;
    }

    for (const section of getThemeSections(runtime.themeList)) {
      const sectionEl = document.createElement("section");
      sectionEl.className = "theme-section";
      sectionEl.setAttribute("aria-labelledby", `theme-section-${section.id}`);

      const title = document.createElement("h2");
      title.id = `theme-section-${section.id}`;
      title.className = "theme-section-title";
      title.textContent = section.title;
      sectionEl.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "theme-grid";
      for (const theme of section.themes) {
        grid.appendChild(buildThemeCard(theme));
      }
      sectionEl.appendChild(grid);
      parent.appendChild(sectionEl);
    }

    // Special Effects Section
    const effectsSection = document.createElement("section");
    effectsSection.className = "theme-section";

    const effectsTitle = document.createElement("h2");
    effectsTitle.className = "theme-section-title";
    effectsTitle.textContent = t("goldAuraTitle") || "至尊黄金特效 (Gold Aura)";
    effectsSection.appendChild(effectsTitle);

    const effectsGrid = document.createElement("div");
    effectsGrid.className = "theme-grid";
    effectsGrid.appendChild(buildGoldAuraCard());
    effectsSection.appendChild(effectsGrid);

    parent.appendChild(effectsSection);

    if (runtime.registryThemes && runtime.registryThemes.length > 0) {
      const sectionEl = document.createElement("section");
      sectionEl.className = "theme-section theme-registry-section";

      const title = document.createElement("h2");
      title.className = "theme-section-title";
      title.textContent = t("themeGroupRegistry");
      sectionEl.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "theme-grid";
      for (const theme of runtime.registryThemes) {
        grid.appendChild(buildRegistryThemeCard(theme));
      }
      sectionEl.appendChild(grid);
      parent.appendChild(sectionEl);
    }
  }

  function buildGoldAuraCard() {
    const snapshot = state.snapshot || {};
    const unlockedThemes = snapshot.unlockedThemes || [];
    const coins = (snapshot.virtualPetStats && snapshot.virtualPetStats.coins) || 0;
    const isUnlocked = unlockedThemes.includes("gold-effect");
    const isEnabled = !!snapshot.enableGoldAura;

    const card = document.createElement("div");
    card.className = "theme-card-effect gold-aura-card";
    card.setAttribute("role", "checkbox");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-checked", isEnabled ? "true" : "false");
    if (isEnabled) card.classList.add("active");

    const thumb = document.createElement("div");
    thumb.className = "theme-thumb gold-aura-thumb";
    thumb.innerHTML = `
      <div class="gold-aura-preview-glow" style="
        width: 100%;
        height: 100%;
        background: radial-gradient(circle, rgba(255,215,0,0.6) 0%, rgba(255,215,0,0) 70%);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 32px;
        filter: drop-shadow(0 0 8px rgba(255,215,0,0.8));
      ">🪙</div>
    `;
    card.appendChild(thumb);

    const name = document.createElement("div");
    name.className = "theme-card-name";
    const nameText = document.createElement("span");
    nameText.className = "theme-card-name-text";
    nameText.textContent = t("goldAuraTitle") || "至尊黄金特效 (Gold Aura)";
    name.appendChild(nameText);
    
    const badge = document.createElement("span");
    badge.className = "theme-card-badge accent";
    badge.textContent = isUnlocked ? (t("goldAuraUnlockedBadge") || "已解锁") : (t("goldAuraLockedBadge") || "未解锁");
    name.appendChild(badge);
    card.appendChild(name);

    const desc = document.createElement("div");
    desc.className = "theme-card-desc";
    desc.style.fontSize = "0.8em";
    desc.style.opacity = "0.7";
    desc.style.margin = "4px 8px";
    desc.style.lineHeight = "1.3";
    desc.textContent = t("goldAuraDesc") || "售价 100 金币。启用后为桌宠添加璀璨金色外发光及下落金币雨粒子特效。";
    card.appendChild(desc);

    const footer = document.createElement("div");
    footer.className = "theme-card-footer";

    const indicator = document.createElement("span");
    indicator.className = "theme-card-check";
    indicator.textContent = isEnabled ? t("themeActiveIndicator") : "";
    footer.appendChild(indicator);

    if (!isUnlocked) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "soft-btn accent theme-download-btn";
      btn.textContent = `${t("goldAuraUnlockBtn") || "解锁 (100 金币)"}`;
      btn.title = `需要 100 金币，当前有 ${coins} 金币`;
      if (coins < 100) {
        btn.disabled = true;
        btn.title = `金币不足！需要 100 金币，当前仅有 ${coins} 金币。`;
      }
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        window.settingsAPI.command("unlockTheme", { themeId: "gold-effect" })
          .then((res) => {
            if (res && res.status === "ok") {
              ops.showToast(t("toastGoldAuraUnlocked") || "解锁至尊黄金特效成功！");
              ops.requestRender({ content: true });
            } else {
              ops.showToast((res && res.message) || "解锁失败", { error: true });
            }
          });
      });
      footer.appendChild(btn);
    } else {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "soft-btn theme-download-btn";
      btn.textContent = isEnabled ? (t("goldAuraDisableBtn") || "停用") : (t("goldAuraEnableBtn") || "启用");
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        window.settingsAPI.update("enableGoldAura", !isEnabled)
          .then(() => {
            ops.requestRender({ content: true });
          });
      });
      footer.appendChild(btn);
    }

    card.appendChild(footer);
    return card;
  }

  function getThemeSections(themes) {
    const groups = {
      builtin: [],
      importedCodexPets: [],
      user: [],
    };
    for (const theme of themes || []) {
      if (theme && theme.builtin) groups.builtin.push(theme);
      else if (theme && theme.managedCodexPet) groups.importedCodexPets.push(theme);
      else groups.user.push(theme);
    }
    return [
      { id: "builtin", title: t("themeGroupBuiltIn"), themes: groups.builtin },
      { id: "imported-codex-pets", title: t("themeGroupImportedCodexPets"), themes: groups.importedCodexPets },
      { id: "user", title: t("themeGroupUserThemes"), themes: groups.user },
    ].filter((section) => section.themes.length > 0);
  }

  function isNewerVersion(onlineVer, localVer) {
    if (!onlineVer || !localVer) return false;
    const clean = (v) => String(v).replace(/^v/i, "").split(".").map(Number);
    const o = clean(onlineVer);
    const l = clean(localVer);
    for (let i = 0; i < Math.max(o.length, l.length); i++) {
      const oNum = o[i] || 0;
      const lNum = l[i] || 0;
      if (oNum > lNum) return true;
      if (oNum < lNum) return false;
    }
    return false;
  }

  function localizeField(value) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    if (typeof value === "object") {
      const lang = readers.getLang();
      if (value[lang]) return value[lang];
      if (value.en) return value.en;
      if (value.zh) return value.zh;
      const firstKey = Object.keys(value)[0];
      if (firstKey) return value[firstKey];
    }
    return "";
  }

  function applyThemePreviewScale(el, contentRatio) {
    if (!Number.isFinite(contentRatio) || contentRatio <= 0) return;
    if (contentRatio <= PREVIEW_TARGET_CONTENT_RATIO) return;
    const scale = PREVIEW_TARGET_CONTENT_RATIO / contentRatio;
    const pct = `${(scale * 100).toFixed(2)}%`;
    el.style.maxWidth = pct;
    el.style.maxHeight = pct;
  }

  function applyThemePreviewOffset(el, offsetPct) {
    if (!offsetPct) return;
    const { x, y } = offsetPct;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
    el.style.transform = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`;
  }

  function getCodexPetPreviewAtlasUrl(theme) {
    return theme
      && theme.codexPet
      && typeof theme.codexPet.previewAtlasUrl === "string"
      && theme.codexPet.previewAtlasUrl;
  }

  function buildCodexPetAtlasPreview(theme) {
    const frame = document.createElement("span");
    frame.className = "theme-thumb-atlas-frame";
    applyThemePreviewScale(frame, theme.previewContentRatio);
    applyThemePreviewOffset(frame, theme.previewContentOffsetPct);

    const img = document.createElement("img");
    img.src = getCodexPetPreviewAtlasUrl(theme);
    img.alt = "";
    img.draggable = false;
    frame.appendChild(img);
    return frame;
  }

  function buildThemePreviewMedia(theme) {
    if (theme.managedCodexPet && getCodexPetPreviewAtlasUrl(theme)) {
      return buildCodexPetAtlasPreview(theme);
    }
    const img = document.createElement("img");
    img.src = theme.previewFileUrl;
    img.alt = "";
    img.draggable = false;
    applyThemePreviewScale(img, theme.previewContentRatio);
    applyThemePreviewOffset(img, theme.previewContentOffsetPct);
    return img;
  }

  function getThemeCapabilityBadgeLabels(theme) {
    const caps = theme && theme.capabilities;
    if (!caps || typeof caps !== "object") return [];
    const badges = [];
    if (caps.idleMode === "tracked") badges.push(t("themeCapabilityTracked"));
    else if (caps.idleMode === "animated") badges.push(t("themeCapabilityAnimated"));
    else if (caps.idleMode === "static") badges.push(t("themeCapabilityStatic"));
    if (caps.miniMode) badges.push(t("themeCapabilityMini"));
    if (caps.sleepMode === "direct") badges.push(t("themeCapabilityDirectSleep"));
    if (caps.reactions === false) badges.push(t("themeCapabilityNoReactions"));
    return badges;
  }

  function buildThemeActions() {
    const row = document.createElement("div");
    row.className = "theme-actions";

    const codexGroup = buildThemeActionGroup(t("themeActionGroupCodexPets"));
    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "soft-btn";
    importBtn.textContent = t("themeImportPetZip");
    importBtn.disabled = !!runtime.codexPetZipImportPending
      || !window.settingsAPI
      || typeof window.settingsAPI.importCodexPetZip !== "function";
    if (runtime.codexPetZipImportPending) importBtn.classList.add("pending");
    importBtn.addEventListener("click", handleImportCodexPetZip);
    codexGroup.buttons.appendChild(importBtn);

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "soft-btn";
    refreshBtn.textContent = t("themeRefreshImportedPets");
    refreshBtn.disabled = !!runtime.codexPetsRefreshPending
      || !window.settingsAPI
      || typeof window.settingsAPI.refreshCodexPets !== "function";
    if (runtime.codexPetsRefreshPending) refreshBtn.classList.add("pending");
    refreshBtn.addEventListener("click", handleRefreshCodexPets);
    codexGroup.buttons.appendChild(refreshBtn);
    row.appendChild(codexGroup.group);

    const userThemeGroup = buildThemeActionGroup(t("themeActionGroupUserThemes"));
    const importThemeBtn = document.createElement("button");
    importThemeBtn.type = "button";
    importThemeBtn.className = "soft-btn";
    importThemeBtn.textContent = t("themeImportUserThemeZip");
    importThemeBtn.title = t("themeImportUserThemeZipHint");
    importThemeBtn.disabled = !!runtime.userThemeZipImportPending
      || !window.settingsAPI
      || typeof window.settingsAPI.importUserThemeZip !== "function";
    if (runtime.userThemeZipImportPending) importThemeBtn.classList.add("pending");
    importThemeBtn.addEventListener("click", handleImportUserThemeZip);
    userThemeGroup.buttons.appendChild(importThemeBtn);

    const userThemeFolderBtn = document.createElement("button");
    userThemeFolderBtn.type = "button";
    userThemeFolderBtn.className = "soft-btn";
    userThemeFolderBtn.textContent = t("themeOpenUserThemesFolder");
    userThemeFolderBtn.disabled = !window.settingsAPI
      || typeof window.settingsAPI.openUserThemesDir !== "function";
    userThemeFolderBtn.addEventListener("click", handleOpenUserThemesFolder);
    userThemeGroup.buttons.appendChild(userThemeFolderBtn);

    const refreshThemesBtn = document.createElement("button");
    refreshThemesBtn.type = "button";
    refreshThemesBtn.className = "soft-btn";
    refreshThemesBtn.textContent = t("themeRefreshThemes");
    refreshThemesBtn.disabled = !window.settingsAPI
      || typeof window.settingsAPI.listThemes !== "function";
    refreshThemesBtn.addEventListener("click", handleRefreshThemes);
    userThemeGroup.buttons.appendChild(refreshThemesBtn);
    row.appendChild(userThemeGroup.group);

    return row;
  }

  function buildThemeActionGroup(title) {
    const group = document.createElement("div");
    group.className = "theme-action-group";
    const label = document.createElement("div");
    label.className = "theme-action-label";
    label.textContent = title;
    group.appendChild(label);
    const buttons = document.createElement("div");
    buttons.className = "theme-action-buttons";
    group.appendChild(buttons);
    return { group, buttons };
  }

  function stopThemeCardButtonKeydown(ev) {
    ev.stopPropagation();
  }

  function buildThemeCard(theme) {
    const card = document.createElement("div");
    card.className = "theme-card";
    card.setAttribute("role", "radio");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-checked", theme.active ? "true" : "false");
    if (theme.active) card.classList.add("active");

    const thumb = document.createElement("div");
    thumb.className = "theme-thumb";
    if (theme.previewFileUrl || getCodexPetPreviewAtlasUrl(theme)) {
      thumb.appendChild(buildThemePreviewMedia(theme));
    } else {
      const glyph = document.createElement("span");
      glyph.className = "theme-thumb-empty";
      glyph.textContent = t("themeThumbMissing");
      thumb.appendChild(glyph);
    }
    card.appendChild(thumb);

    const name = document.createElement("div");
    name.className = "theme-card-name";
    const nameText = document.createElement("span");
    nameText.className = "theme-card-name-text";
    nameText.textContent = localizeField(theme.name) || theme.id;
    name.appendChild(nameText);
    if (theme.builtin) {
      const badge = document.createElement("span");
      badge.className = "theme-card-badge";
      badge.textContent = t("themeBadgeBuiltin");
      name.appendChild(badge);
    }
    if (theme.managedCodexPet) {
      const badge = document.createElement("span");
      badge.className = "theme-card-badge accent";
      badge.textContent = t("themeBadgeCodexPet");
      name.appendChild(badge);
    }
    card.appendChild(name);

    const capLabels = getThemeCapabilityBadgeLabels(theme);
    if (capLabels.length) {
      const caps = document.createElement("div");
      caps.className = "theme-card-capabilities";
      for (const label of capLabels) {
        const badge = document.createElement("span");
        badge.className = "theme-card-badge";
        badge.textContent = label;
        caps.appendChild(badge);
      }
      card.appendChild(caps);
    }

    const canDelete = !theme.builtin && !theme.active && !theme.managedCodexPet;
    const canRemoveCodexPet = !!theme.managedCodexPet;
    const footer = document.createElement("div");
    footer.className = "theme-card-footer";
    const indicator = document.createElement("span");
    indicator.className = "theme-card-check";
    indicator.textContent = theme.active ? t("themeActiveIndicator") : "";
    if (!theme.active) indicator.setAttribute("aria-hidden", "true");
    footer.appendChild(indicator);
    if (canDelete) {
      const btn = document.createElement("button");
      btn.className = "theme-delete-btn";
      btn.type = "button";
      btn.textContent = "\u{1F5D1}";
      btn.title = t("themeDeleteLabel");
      btn.setAttribute("aria-label", t("themeDeleteLabel"));
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handleDeleteTheme(theme);
      });
      btn.addEventListener("keydown", stopThemeCardButtonKeydown);
      footer.appendChild(btn);
    }
    if (canRemoveCodexPet) {
      const btn = document.createElement("button");
      btn.className = "theme-uninstall-btn";
      btn.type = "button";
      btn.textContent = t("themeUninstallPetLabel");
      btn.title = t("themeUninstallPetLabel");
      btn.setAttribute("aria-label", t("themeUninstallPetLabel"));
      btn.disabled = runtime.codexPetRemovalPendingThemeId === theme.id;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handleRemoveCodexPet(theme);
      });
      btn.addEventListener("keydown", stopThemeCardButtonKeydown);
      footer.appendChild(btn);
    }
    card.appendChild(footer);

    if (!theme.active) {
      helpers.attachActivation(card, () => window.settingsAPI.command("setThemeSelection", { themeId: theme.id }));
    }
    return card;
  }

  function formatCodexPetsRefreshOk(result) {
    const summary = (result && result.summary) || {};
    const formatter = t("toastCodexPetsRefreshOk");
    if (typeof formatter === "function") {
      return formatter(
        summary.imported || 0,
        summary.updated || 0,
        summary.unchanged || 0,
        summary.removed || 0,
        summary.invalid || 0,
        !!(result && result.switchedToFallback)
      );
    }
    return String(formatter);
  }

  function formatCodexPetsRefreshFailed(message) {
    const formatter = t("toastCodexPetsRefreshFailed");
    if (typeof formatter === "function") return formatter(message || "unknown error");
    return String(formatter) + (message || "unknown error");
  }

  function handleRefreshCodexPets() {
    if (!window.settingsAPI || typeof window.settingsAPI.refreshCodexPets !== "function") return;
    runtime.codexPetsRefreshPending = true;
    if (state.activeTab === "theme") ops.requestRender({ content: true });
    window.settingsAPI.refreshCodexPets()
      .then((result) => {
        if (!result || result.status !== "ok") {
          ops.showToast(formatCodexPetsRefreshFailed(result && result.message), { error: true });
          return null;
        }
        ops.showToast(formatCodexPetsRefreshOk(result));
        return ops.fetchThemes().then(() => {
          if (state.activeTab === "theme") ops.requestRender({ content: true });
        });
      })
      .catch((err) => {
        ops.showToast(formatCodexPetsRefreshFailed(err && err.message), { error: true });
      })
      .finally(() => {
        runtime.codexPetsRefreshPending = false;
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
  }

  function handleOpenUserThemesFolder() {
    if (!window.settingsAPI || typeof window.settingsAPI.openUserThemesDir !== "function") return;
    window.settingsAPI.openUserThemesDir()
      .then((result) => {
        if (!result || result.status !== "ok") {
          ops.showToast(t("toastUserThemesFolderFailed") + ((result && result.message) || "unknown error"), { error: true });
        }
      })
      .catch((err) => {
        ops.showToast(t("toastUserThemesFolderFailed") + (err && err.message), { error: true });
      });
  }

  function handleRefreshThemes() {
    ops.fetchThemes().then(() => {
      if (state.activeTab === "theme") ops.requestRender({ content: true });
    });
  }

  function formatUserThemeZipImportOk(result) {
    const formatter = t("toastUserThemeZipImportOk");
    const name = localizeField(result && result.name) || (result && result.themeId) || "theme";
    if (typeof formatter === "function") return formatter(name);
    return String(formatter);
  }

  function formatUserThemeZipImportFailed(message) {
    const formatter = t("toastUserThemeZipImportFailed");
    if (typeof formatter === "function") return formatter(message || "unknown error");
    return String(formatter) + (message || "unknown error");
  }

  function handleImportUserThemeZip() {
    if (!window.settingsAPI || typeof window.settingsAPI.importUserThemeZip !== "function") return;
    runtime.userThemeZipImportPending = true;
    if (state.activeTab === "theme") ops.requestRender({ content: true });
    window.settingsAPI.importUserThemeZip()
      .then((result) => {
        if (!result || result.status === "cancel") return null;
        if (result.status !== "ok") {
          ops.showToast(formatUserThemeZipImportFailed(result && result.message), { error: true });
          return null;
        }
        ops.showToast(formatUserThemeZipImportOk(result));
        return ops.fetchThemes().then(() => {
          if (state.activeTab === "theme") ops.requestRender({ content: true });
        });
      })
      .catch((err) => {
        ops.showToast(formatUserThemeZipImportFailed(err && err.message), { error: true });
      })
      .finally(() => {
        runtime.userThemeZipImportPending = false;
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
  }

  function formatCodexPetZipImportOk(result) {
    const imported = result && result.imported;
    const name = imported && (imported.displayName || imported.id);
    const formatter = t("toastCodexPetZipImportOk");
    if (typeof formatter === "function") return formatter(name || "Codex Pet");
    return String(formatter);
  }

  function formatCodexPetZipImportFailed(message) {
    const formatter = t("toastCodexPetZipImportFailed");
    if (typeof formatter === "function") return formatter(message || "unknown error");
    return String(formatter) + (message || "unknown error");
  }

  function handleImportCodexPetZip() {
    if (!window.settingsAPI || typeof window.settingsAPI.importCodexPetZip !== "function") return;
    runtime.codexPetZipImportPending = true;
    if (state.activeTab === "theme") ops.requestRender({ content: true });
    window.settingsAPI.importCodexPetZip()
      .then((result) => {
        if (!result || result.status === "cancel") return null;
        if (result.status !== "ok") {
          ops.showToast(formatCodexPetZipImportFailed(result && result.message), { error: true });
          return null;
        }
        ops.showToast(formatCodexPetZipImportOk(result));
        return ops.fetchThemes().then(() => {
          if (state.activeTab === "theme") ops.requestRender({ content: true });
        });
      })
      .catch((err) => {
        ops.showToast(formatCodexPetZipImportFailed(err && err.message), { error: true });
      })
      .finally(() => {
        runtime.codexPetZipImportPending = false;
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
  }

  function formatCodexPetRemoveOk(result) {
    const removed = result && result.removed;
    const name = removed && (removed.displayName || removed.id);
    const formatter = t("toastCodexPetRemoveOk");
    if (typeof formatter === "function") return formatter(name || "Codex Pet", !!(result && result.switchedToFallback));
    return String(formatter);
  }

  function formatCodexPetRemoveFailed(message) {
    const formatter = t("toastCodexPetRemoveFailed");
    if (typeof formatter === "function") return formatter(message || "unknown error");
    return String(formatter) + (message || "unknown error");
  }

  function handleRemoveCodexPet(theme) {
    if (!window.settingsAPI || typeof window.settingsAPI.removeCodexPet !== "function") return;
    runtime.codexPetRemovalPendingThemeId = theme.id;
    if (state.activeTab === "theme") ops.requestRender({ content: true });
    window.settingsAPI.removeCodexPet(theme.id)
      .then((result) => {
        if (!result || result.status === "cancel") return null;
        if (result.status !== "ok") {
          ops.showToast(formatCodexPetRemoveFailed(result && result.message), { error: true });
          return null;
        }
        ops.showToast(formatCodexPetRemoveOk(result));
        return ops.fetchThemes().then(() => {
          if (state.activeTab === "theme") ops.requestRender({ content: true });
        });
      })
      .catch((err) => {
        ops.showToast(formatCodexPetRemoveFailed(err && err.message), { error: true });
      })
      .finally(() => {
        runtime.codexPetRemovalPendingThemeId = null;
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
  }

  function handleDeleteTheme(theme) {
    if (!window.settingsAPI) return;
    window.settingsAPI
      .confirmRemoveTheme(theme.id)
      .then((res) => {
        if (!res || !res.confirmed) return null;
        return window.settingsAPI.command("removeTheme", theme.id);
      })
      .then((result) => {
        if (result == null) return;
        if (result.status !== "ok") {
          const msg = (result && result.message) || "unknown error";
          ops.showToast(t("toastThemeDeleteFailed") + msg, { error: true });
          return;
        }
        ops.showToast(t("toastThemeDeleted"));
        ops.fetchThemes().then(() => {
          if (state.activeTab === "theme") ops.requestRender({ content: true });
        });
      })
      .catch((err) => {
        ops.showToast(t("toastThemeDeleteFailed") + (err && err.message), { error: true });
      });
  }

  function buildRegistryThemeCard(theme) {
    const card = document.createElement("div");
    card.className = "theme-card theme-registry-card";
    card.setAttribute("role", "radio");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-checked", theme.active ? "true" : "false");
    if (theme.active) card.classList.add("active");

    const thumb = document.createElement("div");
    thumb.className = "theme-thumb";
    if (theme.previewUrl) {
      const img = document.createElement("img");
      img.src = theme.previewUrl;
      img.alt = "";
      img.draggable = false;
      thumb.appendChild(img);
    } else {
      const glyph = document.createElement("span");
      glyph.className = "theme-thumb-empty";
      glyph.textContent = t("themeThumbMissing");
      thumb.appendChild(glyph);
    }
    card.appendChild(thumb);

    const name = document.createElement("div");
    name.className = "theme-card-name";
    const nameText = document.createElement("span");
    nameText.className = "theme-card-name-text";
    nameText.textContent = localizeField(theme.name) || theme.id;
    name.appendChild(nameText);

    if (theme.author) {
      const authorSpan = document.createElement("span");
      authorSpan.className = "theme-card-author";
      authorSpan.style.fontSize = "0.75em";
      authorSpan.style.opacity = "0.6";
      authorSpan.style.marginLeft = "6px";
      authorSpan.textContent = `by ${theme.author}`;
      name.appendChild(authorSpan);
    }
    card.appendChild(name);

    const capLabels = getThemeCapabilityBadgeLabels(theme);
    if (capLabels.length) {
      const caps = document.createElement("div");
      caps.className = "theme-card-capabilities";
      for (const label of capLabels) {
        const badge = document.createElement("span");
        badge.className = "theme-card-badge";
        badge.textContent = label;
        caps.appendChild(badge);
      }
      card.appendChild(caps);
    }

    if (theme.description) {
      const desc = document.createElement("div");
      desc.className = "theme-card-desc";
      desc.style.fontSize = "0.8em";
      desc.style.opacity = "0.7";
      desc.style.margin = "4px 8px";
      desc.style.lineHeight = "1.3";
      desc.textContent = localizeField(theme.description);
      card.appendChild(desc);
    }

    const footer = document.createElement("div");
    footer.className = "theme-card-footer";

    const indicator = document.createElement("span");
    indicator.className = "theme-card-check";
    indicator.textContent = theme.active ? t("themeActiveIndicator") : "";
    if (!theme.active) indicator.setAttribute("aria-hidden", "true");
    footer.appendChild(indicator);

    const isPending = runtime.themeDownloadPendingId === theme.id;
    const localTheme = (runtime.themeList || []).find((t) => t.id === theme.id);
    const needsUpdate = localTheme && isNewerVersion(theme.version, localTheme.version);

    if (theme.installed && !needsUpdate) {
      const badge = document.createElement("span");
      badge.className = "theme-card-badge accent";
      badge.textContent = t("themeInstalledBadge");
      badge.style.marginRight = "auto";
      footer.appendChild(badge);

      if (!theme.active) {
        helpers.attachActivation(card, () => window.settingsAPI.command("setThemeSelection", { themeId: theme.id }));
      }
    } else {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "soft-btn accent theme-download-btn";
      if (isPending) btn.classList.add("pending");
      btn.textContent = isPending
        ? t("themeDownloading")
        : (needsUpdate ? (t("themeDownloadUpdateBtn") || "Update Theme") : t("themeDownloadBtn"));
      btn.disabled = !!runtime.themeDownloadPendingId;

      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handleDownloadTheme(theme, needsUpdate);
      });
      btn.addEventListener("keydown", stopThemeCardButtonKeydown);
      footer.appendChild(btn);

      if (isPending) {
        const progressContainer = document.createElement("div");
        progressContainer.className = "theme-download-progress-container";
        progressContainer.style.width = "100%";
        progressContainer.style.height = "4px";
        progressContainer.style.background = "var(--surface-alt)";
        progressContainer.style.borderRadius = "2px";
        progressContainer.style.marginTop = "8px";
        progressContainer.style.overflow = "hidden";
        progressContainer.style.position = "relative";

        const progressInner = document.createElement("div");
        progressInner.id = `theme-progress-inner-${theme.id}`;
        progressInner.style.height = "100%";
        progressInner.style.background = "var(--accent)";

        const currentPercent = (runtime.themeDownloadProgress && runtime.themeDownloadProgress[theme.id]) || 0;
        progressInner.style.width = `${currentPercent}%`;
        progressInner.style.transition = "width 0.2s ease";

        progressContainer.appendChild(progressInner);

        const progressText = document.createElement("span");
        progressText.id = `theme-progress-text-${theme.id}`;
        progressText.style.fontSize = "10px";
        progressText.style.color = "var(--muted)";
        progressText.style.marginLeft = "8px";
        progressText.textContent = `${currentPercent}%`;

        footer.appendChild(progressContainer);
        footer.appendChild(progressText);
        footer.style.flexWrap = "wrap";
        footer.style.gap = "4px";
      }
    }

    card.appendChild(footer);
    return card;
  }

  function handleDownloadTheme(theme, isUpdate = false) {
    if (!window.settingsAPI || typeof window.settingsAPI.downloadRegistryTheme !== "function") return;
    runtime.themeDownloadPendingId = theme.id;
    if (!runtime.themeDownloadProgress) runtime.themeDownloadProgress = {};
    runtime.themeDownloadProgress[theme.id] = 0;
    if (state.activeTab === "theme") ops.requestRender({ content: true });

    window.settingsAPI.downloadRegistryTheme({ themeId: theme.id, downloadUrl: theme.downloadUrl })
      .then((result) => {
        if (!result || result.status !== "ok") {
          ops.showToast(t("toastUserThemeZipImportFailed") + ((result && result.message) || "unknown error"), { error: true });
          return null;
        }

        const successMsg = isUpdate
          ? (t("themeUpdateSuccess") || "Theme updated successfully!")
          : (t("toastThemeDownloaded") || "Theme downloaded and installed!");
        ops.showToast(successMsg);

        return window.settingsAPI.command("setThemeSelection", { themeId: theme.id })
          .then(() => Promise.all([ops.fetchThemes(), ops.fetchRegistryThemes()]))
          .then(() => {
            if (state.activeTab === "theme") ops.requestRender({ content: true });
          });
      })
      .catch((err) => {
        ops.showToast(t("toastUserThemeZipImportFailed") + (err && err.message), { error: true });
      })
      .finally(() => {
        runtime.themeDownloadPendingId = null;
        if (state.activeTab === "theme") ops.requestRender({ content: true });
      });
  }

  function init(core) {
    state = core.state;
    runtime = core.runtime;
    helpers = core.helpers;
    ops = core.ops;
    readers = core.readers;
    core.tabs.theme = {
      render,
    };

    if (window.settingsAPI && typeof window.settingsAPI.onThemeDownloadProgress === "function") {
      window.settingsAPI.onThemeDownloadProgress(({ themeId, percent }) => {
        if (!runtime.themeDownloadProgress) {
          runtime.themeDownloadProgress = {};
        }
        runtime.themeDownloadProgress[themeId] = percent;

        const progressEl = document.getElementById(`theme-progress-inner-${themeId}`);
        const progressText = document.getElementById(`theme-progress-text-${themeId}`);
        if (progressEl) {
          progressEl.style.width = `${percent}%`;
        }
        if (progressText) {
          progressText.textContent = `${percent}%`;
        }
      });
    }
  }

  root.ClawdSettingsTabTheme = { init };
})(globalThis);
