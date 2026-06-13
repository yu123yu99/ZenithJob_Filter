"use strict";

(function initSettingsTabTools(root) {
  let helpers = null;
  let ops = null;

  function t(key) {
    return helpers.t(key);
  }

  function showToast(message, options) {
    if (ops && typeof ops.showToast === "function") {
      ops.showToast(message, options);
    }
  }

  function actionError(err) {
    const message = (err && err.message) || t("toolsActionFailed");
    showToast(message, { error: true, ttl: 6000 });
  }

  function setButtonBusy(button, busy, busyLabel, idleLabel) {
    if (!button) return;
    button.disabled = !!busy;
    button.textContent = busy ? busyLabel : idleLabel;
  }

  function requireSettingsApi(methodName) {
    if (!root.settingsAPI || typeof root.settingsAPI[methodName] !== "function") {
      throw new Error(t("toolsActionUnavailable"));
    }
    return root.settingsAPI[methodName];
  }

  function ensureOk(result, fallbackKey) {
    if (!result || result.status === "ok") return result || { status: "ok" };
    if (result.status === "cancel") return result;
    throw new Error((result && (result.message || result.reason)) || t(fallbackKey));
  }

  function formatCleanupSummary(result) {
    const summary = result && result.cleanup && result.cleanup.summary;
    if (!summary) return t("toolsIntegrationsRemoved");
    return t("toolsIntegrationsRemoved")
      .replace("{removed}", String(Number(summary.entriesRemoved || 0)))
      .replace("{affected}", String(Number(summary.agentsAffected || 0)))
      .replace("{failed}", String(Number(summary.failed || 0)));
  }

  async function runDoctor(core, button) {
    const idleLabel = t("toolsRunDoctor");
    setButtonBusy(button, true, t("doctorRerun"), idleLabel);
    try {
      if (!root.ClawdSettingsDoctorModal || typeof root.ClawdSettingsDoctorModal.open !== "function") {
        throw new Error(t("toolsActionUnavailable"));
      }
      await root.ClawdSettingsDoctorModal.open(core);
      showToast(t("toolsDoctorOpened"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("doctorRerun"), idleLabel);
    }
  }

  async function copyDiagnostics(button) {
    const idleLabel = t("toolsCopyDiagnostics");
    setButtonBusy(button, true, t("doctorCopyReport"), idleLabel);
    try {
      if (!root.doctor || typeof root.doctor.getReport !== "function") {
        throw new Error(t("toolsActionUnavailable"));
      }
      const clipboard = root.navigator && root.navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error(t("toolsActionUnavailable"));
      }
      const report = await root.doctor.getReport();
      await clipboard.writeText(report || "");
      showToast(t("toolsDiagnosticsCopied"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("doctorCopyReport"), idleLabel);
    }
  }

  async function openDebugLog(button) {
    const idleLabel = t("toolsOpenDebugLog");
    setButtonBusy(button, true, t("doctorOpenLog"), idleLabel);
    try {
      if (!root.doctor || typeof root.doctor.openClawdLog !== "function") {
        throw new Error(t("toolsActionUnavailable"));
      }
      const result = await root.doctor.openClawdLog();
      if (!result || result.status !== "ok") {
        throw new Error((result && (result.message || result.reason)) || t("doctorOpenLogFailed"));
      }
      showToast(t("doctorOpenLogOpened"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("doctorOpenLog"), idleLabel);
    }
  }

  async function exportSettings(button) {
    const idleLabel = t("toolsExportSettings");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      const result = ensureOk(await requireSettingsApi("exportSettings")(), "toolsActionFailed");
      if (result.status !== "cancel") showToast(t("toolsSettingsExported"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  async function openUserData(button) {
    const idleLabel = t("toolsOpenUserData");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      ensureOk(await requireSettingsApi("openUserDataDir")(), "toolsActionFailed");
      showToast(t("toolsUserDataOpened"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  async function clearThemeCache(button) {
    if (typeof root.confirm === "function" && !root.confirm(t("toolsClearThemeCacheConfirm"))) return;
    const idleLabel = t("toolsClearThemeCache");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      ensureOk(await requireSettingsApi("clearThemeCache")(), "toolsActionFailed");
      showToast(t("toolsThemeCacheCleared"));
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  async function removeIntegrations(button) {
    if (typeof root.confirm === "function" && !root.confirm(t("toolsRemoveIntegrationsConfirm"))) return;
    const idleLabel = t("toolsRemoveIntegrations");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      if (!root.settingsAPI || typeof root.settingsAPI.command !== "function") {
        throw new Error(t("toolsActionUnavailable"));
      }
      const result = ensureOk(await root.settingsAPI.command("cleanupIntegrations"), "toolsActionFailed");
      showToast(formatCleanupSummary(result), { ttl: 7000 });
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  function createActionCard(core, { titleKey, descKey, buttonKey, accent = false, onClick }) {
    const card = document.createElement("div");
    card.className = "tools-action-card";

    const copy = document.createElement("div");
    copy.className = "tools-action-copy";
    const title = document.createElement("div");
    title.className = "tools-action-title";
    title.textContent = t(titleKey);
    const desc = document.createElement("div");
    desc.className = "tools-action-desc";
    desc.textContent = t(descKey);
    copy.appendChild(title);
    copy.appendChild(desc);

    const button = document.createElement("button");
    button.type = "button";
    button.className = accent ? "soft-btn accent" : "soft-btn";
    button.textContent = t(buttonKey);
    button.addEventListener("click", () => {
      void onClick(core, button);
    });

    card.appendChild(copy);
    card.appendChild(button);
    return card;
  }

  function render(parent, core) {
    helpers = core.helpers;
    ops = core.ops;

    const h1 = document.createElement("h1");
    h1.textContent = t("toolsTitle");
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("toolsSubtitle");
    parent.appendChild(subtitle);

    const section = document.createElement("section");
    section.className = "section tools-section";
    const sectionTitle = document.createElement("div");
    sectionTitle.className = "section-title";
    sectionTitle.textContent = t("toolsDoctorSection");
    section.appendChild(sectionTitle);

    const grid = document.createElement("div");
    grid.className = "tools-action-grid";
    grid.appendChild(createActionCard(core, {
      titleKey: "toolsRunDoctor",
      descKey: "toolsRunDoctorDesc",
      buttonKey: "toolsRunDoctor",
      accent: true,
      onClick: runDoctor,
    }));
    grid.appendChild(createActionCard(core, {
      titleKey: "toolsCopyDiagnostics",
      descKey: "toolsCopyDiagnosticsDesc",
      buttonKey: "toolsCopyDiagnostics",
      onClick: (_core, button) => copyDiagnostics(button),
    }));
    grid.appendChild(createActionCard(core, {
      titleKey: "toolsOpenDebugLog",
      descKey: "toolsOpenDebugLogDesc",
      buttonKey: "toolsOpenDebugLog",
      onClick: (_core, button) => openDebugLog(button),
    }));

    section.appendChild(grid);
    parent.appendChild(section);

    const maintenance = document.createElement("section");
    maintenance.className = "section tools-section";
    const maintenanceTitle = document.createElement("div");
    maintenanceTitle.className = "section-title";
    maintenanceTitle.textContent = t("toolsMaintenanceSection");
    maintenance.appendChild(maintenanceTitle);

    const maintenanceGrid = document.createElement("div");
    maintenanceGrid.className = "tools-action-grid";
    maintenanceGrid.appendChild(createActionCard(core, {
      titleKey: "toolsExportSettings",
      descKey: "toolsExportSettingsDesc",
      buttonKey: "toolsExportSettings",
      onClick: (_core, button) => exportSettings(button),
    }));
    maintenanceGrid.appendChild(createActionCard(core, {
      titleKey: "toolsOpenUserData",
      descKey: "toolsOpenUserDataDesc",
      buttonKey: "toolsOpenUserData",
      onClick: (_core, button) => openUserData(button),
    }));
    maintenanceGrid.appendChild(createActionCard(core, {
      titleKey: "toolsClearThemeCache",
      descKey: "toolsClearThemeCacheDesc",
      buttonKey: "toolsClearThemeCache",
      onClick: (_core, button) => clearThemeCache(button),
    }));
    maintenanceGrid.appendChild(createActionCard(core, {
      titleKey: "toolsRemoveIntegrations",
      descKey: "toolsRemoveIntegrationsDesc",
      buttonKey: "toolsRemoveIntegrations",
      onClick: (_core, button) => removeIntegrations(button),
    }));

    maintenance.appendChild(maintenanceGrid);
    parent.appendChild(maintenance);

    // IDE & AI Tools Integrations Section
    const integrationSection = document.createElement("section");
    integrationSection.className = "section tools-section";
    const integrationTitle = document.createElement("div");
    integrationTitle.className = "section-title";
    integrationTitle.textContent = t("toolsIntegrationSectionTitle") || "IDE & AI 插件集成";
    integrationSection.appendChild(integrationTitle);

    const integrationDesc = document.createElement("p");
    integrationDesc.className = "subtitle";
    integrationDesc.style.margin = "4px 0 16px 0";
    integrationDesc.style.fontSize = "0.9em";
    integrationDesc.style.opacity = "0.8";
    integrationDesc.textContent = t("toolsIntegrationSectionDesc") || "管理并诊断 AI 助手的连接状态。一键安装或卸载 Clawd 挂钩程序。";
    integrationSection.appendChild(integrationDesc);

    integrationSection.appendChild(buildIntegrationGrid(core));

    const btnRow = document.createElement("div");
    btnRow.className = "theme-action-buttons";
    btnRow.style.marginTop = "16px";
    btnRow.style.gap = "12px";

    const installBtn = document.createElement("button");
    installBtn.type = "button";
    installBtn.className = "soft-btn accent";
    installBtn.textContent = t("toolsIntegrationInstallBtn") || "一键安装挂钩";
    installBtn.addEventListener("click", () => handleInstallIntegration(core, installBtn));

    const uninstallBtn = document.createElement("button");
    uninstallBtn.type = "button";
    uninstallBtn.className = "soft-btn";
    uninstallBtn.textContent = t("toolsIntegrationUninstallBtn") || "一键卸载挂钩";
    uninstallBtn.addEventListener("click", () => handleUninstallIntegration(core, uninstallBtn));

    btnRow.appendChild(installBtn);
    btnRow.appendChild(uninstallBtn);
    integrationSection.appendChild(btnRow);

    parent.appendChild(integrationSection);

    if (integrationsList.length === 0 && !refreshing) {
      const setT = typeof setTimeout !== "undefined" ? setTimeout : (typeof window !== "undefined" ? window.setTimeout : null);
      if (setT) {
        setT(() => {
          if (integrationsList.length === 0 && !refreshing) {
            void refreshIntegrationsStatus(core);
          }
        }, 150);
      }
    }
  }

  let integrationsList = [];
  let refreshing = false;

  async function refreshIntegrationsStatus(core) {
    if (refreshing) return;
    refreshing = true;
    if (window.settingsAPI && typeof window.settingsAPI.command === "function") {
      try {
        const res = await window.settingsAPI.command("getIntegrationsStatus");
        if (res && res.status === "ok") {
          integrationsList = res.details || [];
        }
      } catch (err) {
        console.error("Failed to fetch integrations status:", err);
      }
    }
    refreshing = false;
    if (core.state.activeTab === "tools") {
      core.ops.requestRender({ content: true });
    }
  }

  function buildIntegrationGrid(core) {
    const grid = document.createElement("div");
    grid.className = "tools-action-grid";
    grid.style.marginBottom = "16px";

    if (refreshing && integrationsList.length === 0) {
      const loading = document.createElement("div");
      loading.className = "placeholder-desc";
      loading.textContent = t("toolsIntegrationStatusRefreshing") || "正在诊断各连接状态...";
      grid.appendChild(loading);
      return grid;
    }

    for (const agent of integrationsList) {
      const card = document.createElement("div");
      card.className = "tools-action-card";
      
      const copy = document.createElement("div");
      copy.className = "tools-action-copy";
      
      const title = document.createElement("div");
      title.className = "tools-action-title";
      title.textContent = agent.displayName || agent.id;
      
      const desc = document.createElement("div");
      desc.className = "tools-action-desc";
      desc.textContent = agent.message || agent.reason || "";
      
      copy.appendChild(title);
      copy.appendChild(desc);

      const statusBadge = document.createElement("span");
      statusBadge.style.display = "inline-block";
      statusBadge.style.padding = "4px 8px";
      statusBadge.style.borderRadius = "12px";
      statusBadge.style.fontSize = "0.8em";
      statusBadge.style.fontWeight = "bold";

      if (agent.status === "ok") {
        statusBadge.textContent = t("toolsIntegrationConnected") || "已连接";
        statusBadge.style.background = "rgba(40, 167, 69, 0.2)";
        statusBadge.style.color = "#28a745";
      } else {
        statusBadge.textContent = t("toolsIntegrationNotConnected") || "未连接";
        statusBadge.style.background = "rgba(220, 53, 69, 0.2)";
        statusBadge.style.color = "#dc3545";
      }

      card.appendChild(copy);
      card.appendChild(statusBadge);
      grid.appendChild(card);
    }

    return grid;
  }

  async function handleInstallIntegration(core, button) {
    setButtonBusy(button, true, t("toolsWorking") || "正在执行...", t("toolsIntegrationInstallBtn") || "一键安装挂钩");
    try {
      const res = await window.settingsAPI.command("installIntegration");
      if (res && res.status === "ok") {
        showToast(res.message || "挂钩安装成功！");
      } else {
        throw new Error((res && res.message) || "安装失败");
      }
      await refreshIntegrationsStatus(core);
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking") || "正在执行...", t("toolsIntegrationInstallBtn") || "一键安装挂钩");
    }
  }

  async function handleUninstallIntegration(core, button) {
    if (typeof root.confirm === "function" && !root.confirm("确定要卸载所有挂钩程序吗？这会断开所有 IDE 插件的连接。")) return;
    setButtonBusy(button, true, t("toolsWorking") || "正在执行...", t("toolsIntegrationUninstallBtn") || "一键卸载挂钩");
    try {
      const res = await window.settingsAPI.command("uninstallIntegration");
      if (res && res.status === "ok") {
        showToast(res.message || "挂钩卸载成功！");
      } else {
        throw new Error((res && res.message) || "卸载失败");
      }
      await refreshIntegrationsStatus(core);
    } catch (err) {
      actionError(err);
    } finally {
      setButtonBusy(button, false, t("toolsWorking") || "正在执行...", t("toolsIntegrationUninstallBtn") || "一键卸载挂钩");
    }
  }

  function init(core) {
    core.tabs["tools"] = { render };
  }

  root.ClawdSettingsTabTools = { init };
})(globalThis);
