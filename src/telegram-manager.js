"use strict";

const { EventEmitter } = require("events");

// Require Telegram-specific modules originally loaded in main.js
const { createTelegramApprovalSidecar } = require("./telegram-approval-sidecar");
const telegramApprovalSettings = require("./telegram-approval-settings");
const {
  buildTelegramApprovalStatus,
  isNativeTelegramApprovalSelected,
  buildTelegramStatusDiagnostic,
  formatTelegramStatusDiagnostic,
} = require("./telegram-approval-runtime-status");
const { createTelegramMigrationController } = require("./telegram-migration-controller");

function initTelegramManager(ctx) {
  const {
    app,
    BrowserWindow,
    shell,
    fs,
    path,
    clipboard,
    net,
    ipcMain,
    _settingsController,
    getHookServerPort,
    pendingPermissions,
    focusDashboardSession,
    resolvePermissionEntry,
    addPendingPermission,
    removePendingPermission,
    permLog,
    _state,
    lang,
    translate,
    playSound,
    sessionLog,
  } = ctx;

  let telegramApprovalSidecar = null;
  let telegramNativeRunner = null;
  let telegramCompanion = null;
  let telegramDirectSend = null;
  let suppressTelegramApprovalSidecarSync = 0;
  let telegramApprovalConfigSignature = "";
  let telegramApprovalTokenRevision = 0;
  let telegramApprovalSyncPromise = Promise.resolve();
  let _telegramMigrationController = null;

  function getTelegramApprovalClient() {
    const controller = _telegramMigrationController;
    if (controller && typeof controller.getSnapshot === "function") {
      const snap = controller.getSnapshot() || {};
      if (isNativeTelegramApprovalSelected(snap)) {
        if (snap.state === "NATIVE_ACTIVE"
          && telegramNativeRunner
          && typeof telegramNativeRunner.isPolling === "function"
          && telegramNativeRunner.isPolling()
          && typeof telegramNativeRunner.requestApproval === "function") {
          return telegramNativeRunner;
        }
        return null;
      }
    }
    if (!telegramApprovalSidecar || typeof telegramApprovalSidecar.getClient !== "function") return null;
    return telegramApprovalSidecar.getClient();
  }

  // R1a companion notifications are native-only: the legacy sidecar has no
  // sendNotification surface, so legacy users silently lack completion pings
  // (Settings copy must say so — tracked for a follow-up UI pass). Unlike
  // getTelegramApprovalClient this never falls back to the sidecar.
  function getTelegramCompanionClient() {
    const controller = _telegramMigrationController;
    if (controller && typeof controller.getSnapshot === "function") {
      const snap = controller.getSnapshot() || {};
      if (snap.state === "NATIVE_ACTIVE"
        && telegramNativeRunner
        && typeof telegramNativeRunner.sendNotification === "function") {
        return telegramNativeRunner;
      }
    }
    return null;
  }

  function telegramApprovalLog(level, message, meta = {}) {
    const parts = [`telegram approval ${level}: ${message}`];
    if (meta && meta.text) parts.push(String(meta.text).trim());
    if (meta && meta.error) parts.push(String(meta.error).trim());
    for (const key of ["errorClass", "errorCode", "delayMs", "id", "sessionId", "messageId", "status", "reason", "fallbackReason"]) {
      const value = meta && meta[key];
      if (value !== undefined && value !== null && value !== "") {
        parts.push(`${key}=${String(value).trim()}`);
      }
    }
    permLog(parts.filter(Boolean).join(" | "));
  }

  function getTelegramApprovalPrefs() {
    return telegramApprovalSettings.normalizeTelegramApproval(_settingsController.get("tgApproval"));
  }

  function getTelegramMigrationPrefs() {
    const raw = _settingsController.get("tgMigration");
    return raw && typeof raw === "object" ? raw : {};
  }

  function readTelegramMigrationPrefsForController() {
    const raw = { ...getTelegramMigrationPrefs() };
    if (typeof raw.legacyEnabled !== "boolean") {
      raw.legacyEnabled = getTelegramApprovalPrefs().enabled === true;
    }
    return raw;
  }

  function hasCompleteTelegramApprovalConfig(config, tokenInfo) {
    return !!(
      tokenInfo && tokenInfo.tokenStored === true
      && config && config.allowedTgUserId
      && config.targetSessionKey
    );
  }

  function isTelegramLegacySidecarSyncAllowed() {
    const migration = getTelegramMigrationPrefs();
    if (migration.transport === "native" || migration.transport === "off") return false;
    const controller = _telegramMigrationController;
    if (controller && typeof controller.getSnapshot === "function") {
      const snap = controller.getSnapshot() || {};
      if (snap.state === "NATIVE_ACTIVE" || snap.state === "TESTING_NATIVE") return false;
      if (snap.transport === "native" || snap.transport === "off") return false;
    }
    return true;
  }

  async function applySettingsUpdateOrThrow(key, value, label) {
    const result = await Promise.resolve(_settingsController.applyUpdate(key, value));
    if (!result || result.status !== "ok") {
      throw new Error((result && result.message) || `${label || key} update failed`);
    }
    return result;
  }

  async function setTelegramApprovalEnabledForMigration(enabled) {
    const current = getTelegramApprovalPrefs();
    if (current.enabled === enabled) return;
    suppressTelegramApprovalSidecarSync += 1;
    try {
      await applySettingsUpdateOrThrow("tgApproval", { ...current, enabled }, "tgApproval");
    } finally {
      suppressTelegramApprovalSidecarSync = Math.max(0, suppressTelegramApprovalSidecarSync - 1);
    }
  }

  async function persistTelegramMigrationPatch(patch) {
    const cur = getTelegramMigrationPrefs();
    await applySettingsUpdateOrThrow("tgMigration", { ...cur, ...patch }, "tgMigration");
    if (patch && patch.transport === "legacy") {
      await setTelegramApprovalEnabledForMigration(true);
    } else if (patch && (patch.transport === "native" || patch.transport === "off")) {
      await setTelegramApprovalEnabledForMigration(false);
    }
  }

  // Canonical paths only — no env-var override. The Settings "Save token" button,
  // the sidecar's bridge TOML, and tokenStatus all share this single location so
  // a malicious or accidental CLAWD_TG_BOT_TOKEN_FILE / CLAWD_BRIDGE_CONFIG can't
  // redirect the writer to an attacker-controlled path or split the writer/reader
  // view of where the token lives.
  function getTelegramApprovalPaths() {
    const userDataDir = app.getPath("userData");
    return {
      userDataDir,
      configPath: telegramApprovalSettings.defaultBridgeConfigPath(userDataDir),
      tokenEnvFilePath: telegramApprovalSettings.defaultTokenEnvFilePath(userDataDir),
    };
  }

  function getTelegramApprovalTokenStatus() {
    const paths = getTelegramApprovalPaths();
    return telegramApprovalSettings.tokenStatus({
      fs,
      filePath: paths.tokenEnvFilePath,
    });
  }

  function getTelegramApprovalTokenInfo() {
    const paths = getTelegramApprovalPaths();
    const status = telegramApprovalSettings.tokenStatus({
      fs,
      filePath: paths.tokenEnvFilePath,
    });
    if (!status.tokenStored) return { configured: false, masked: "" };
    return {
      configured: true,
      masked: telegramApprovalSettings.readMaskedBotToken({
        fs,
        filePath: paths.tokenEnvFilePath,
      }),
    };
  }

  function buildTelegramApprovalSignature(config, paths, tokenStatus) {
    return JSON.stringify({
      enabled: config.enabled === true,
      allowedTgUserId: config.allowedTgUserId,
      targetSessionKey: config.targetSessionKey,
      configPath: paths.configPath,
      tokenEnvFilePath: paths.tokenEnvFilePath,
      tokenStored: tokenStatus.tokenStored === true,
      tokenFileMtimeMs: tokenStatus.tokenFileMtimeMs || 0,
      tokenRevision: telegramApprovalTokenRevision,
    });
  }

  function getTelegramApprovalStatus() {
    const config = getTelegramApprovalPrefs();
    const token = getTelegramApprovalTokenStatus();
    const sidecarStatus = telegramApprovalSidecar && typeof telegramApprovalSidecar.getStatus === "function"
      ? telegramApprovalSidecar.getStatus()
      : { status: "stopped" };
    const migrationSnapshot = _telegramMigrationController && typeof _telegramMigrationController.getSnapshot === "function"
      ? _telegramMigrationController.getSnapshot()
      : null;
    const nativePolling = telegramNativeRunner
      && typeof telegramNativeRunner.isPolling === "function"
      && telegramNativeRunner.isPolling();
    return buildTelegramApprovalStatus({
      config,
      token,
      sidecarStatus,
      migrationSnapshot,
      nativePolling,
    });
  }

  function getPendingTelegramApprovalCount() {
    return pendingPermissions.filter((entry) =>
      entry
      && !entry.isCodexNotify
      && !entry.isKimiNotify
      && !entry.isHardwareBuddyTest
    ).length;
  }

  function getTelegramNativeRunnerStatus() {
    if (telegramNativeRunner && typeof telegramNativeRunner.getStatus === "function") {
      try { return telegramNativeRunner.getStatus(); } catch {}
    }
    return {
      polling: !!(telegramNativeRunner
        && typeof telegramNativeRunner.isPolling === "function"
        && telegramNativeRunner.isPolling()),
      pendingApprovalCount: telegramNativeRunner && telegramNativeRunner._pendingApprovals
        ? telegramNativeRunner._pendingApprovals.size
        : 0,
      lastError: null,
    };
  }

  function buildTelegramStatusCommandText(options = {}) {
    const config = getTelegramApprovalPrefs();
    const token = getTelegramApprovalTokenStatus();
    const sidecarStatus = telegramApprovalSidecar && typeof telegramApprovalSidecar.getStatus === "function"
      ? telegramApprovalSidecar.getStatus()
      : { status: "stopped" };
    const migrationSnapshot = _telegramMigrationController && typeof _telegramMigrationController.getSnapshot === "function"
      ? _telegramMigrationController.getSnapshot()
      : null;
    const nativeRunnerStatus = getTelegramNativeRunnerStatus();
    const nativePolling = nativeRunnerStatus && nativeRunnerStatus.polling === true;
    const approvalStatus = buildTelegramApprovalStatus({
      config,
      token,
      sidecarStatus,
      migrationSnapshot,
      nativePolling,
    });
    const sessionSnapshot = _state && typeof _state.buildSessionSnapshot === "function"
      ? _state.buildSessionSnapshot()
      : null;
    const diagnostic = buildTelegramStatusDiagnostic({
      config,
      token,
      approvalStatus,
      migrationSnapshot,
      nativeRunnerStatus,
      nativePolling,
      pendingApprovalCount: getPendingTelegramApprovalCount(),
      sessionSnapshot,
      now: Date.now(),
      all: options && options.all === true,
    });
    return formatTelegramStatusDiagnostic(diagnostic, {
      all: options && options.all === true,
      lang: _settingsController.get("lang") || lang || "en",
    });
  }

  function handleTelegramNativeCommand({ command, args } = {}) {
    if (command !== "status") return null;
    return buildTelegramStatusCommandText({ all: true });
  }

  function writeTelegramApprovalToken(token) {
    const paths = getTelegramApprovalPaths();
    const result = telegramApprovalSettings.writeTokenEnvFile({
      fs,
      path,
      filePath: paths.tokenEnvFilePath,
      token,
      platform: process.platform,
    });
    if (result && result.status === "ok") {
      telegramApprovalTokenRevision += 1;
      queueTelegramApprovalSidecarSync("token");
    }
    return result;
  }

  function isTelegramTokenFileRequiredByNative() {
    const migration = getTelegramMigrationPrefs();
    if (migration.transport === "native") return true;
    const controller = _telegramMigrationController;
    if (!controller || typeof controller.getSnapshot !== "function") return false;
    const snap = controller.getSnapshot() || {};
    const owner = snap.ownerSnapshot || {};
    return snap.state === "NATIVE_ACTIVE"
      || snap.state === "TESTING_NATIVE"
      || owner.nativePolling === true;
  }

  async function deleteTelegramApprovalTokenFile() {
    if (isTelegramTokenFileRequiredByNative()) {
      return {
        status: "error",
        code: "TOKEN_FILE_IN_USE",
        message: "Native Telegram currently uses the shared token file. Keep it until native token storage is split.",
      };
    }
    const paths = getTelegramApprovalPaths();
    if (telegramApprovalSidecar) {
      await stopTelegramApprovalSidecar();
    }
    try {
      fs.unlinkSync(paths.tokenEnvFilePath);
      telegramApprovalTokenRevision += 1;
      queueTelegramApprovalSidecarSync("token-delete");
      return { status: "ok", deleted: true };
    } catch (err) {
      if (err && err.code === "ENOENT") {
        return { status: "ok", deleted: false, noop: true };
      }
      return {
        status: "error",
        code: err && err.code ? err.code : "DELETE_FAILED",
        message: `Telegram token file delete failed: ${err && err.message ? err.message : err}`,
      };
    }
  }

  async function startTelegramApprovalSidecar() {
    const config = getTelegramApprovalPrefs();
    const paths = getTelegramApprovalPaths();
    const token = getTelegramApprovalTokenStatus();
    const ready = telegramApprovalSettings.readiness(config, token);
    if (!ready.ready) {
      if (ready.reason !== "disabled") {
        telegramApprovalLog("info", ready.reason || "not configured", {
          error: ready.message || "",
        });
      }
      return false;
    }
    const configWrite = telegramApprovalSettings.writeBridgeConfigFile({
      fs,
      path,
      filePath: paths.configPath,
      config,
    });
    if (!configWrite || configWrite.status !== "ok") {
      telegramApprovalLog("warn", "config write failed", {
        error: configWrite && configWrite.message,
      });
      return false;
    }
    const signature = buildTelegramApprovalSignature(config, paths, token);
    if (telegramApprovalSidecar && telegramApprovalConfigSignature === signature) {
      const sidecar = telegramApprovalSidecar;
      if (typeof sidecar.isRunning !== "function" || !sidecar.isRunning()) {
        try {
          await sidecar.start();
          if (telegramApprovalSidecar === sidecar) telegramApprovalLog("info", "running");
        } catch (err) {
          telegramApprovalLog("warn", "start failed", {
            error: err && err.message ? err.message : String(err),
          });
          return false;
        }
      }
      return telegramApprovalSidecar === sidecar;
    }
    if (telegramApprovalSidecar) await stopTelegramApprovalSidecar();
    telegramApprovalSidecar = createTelegramApprovalSidecar({
      baseEnv: process.env,
      env: process.env,
      userDataDir: paths.userDataDir,
      resourcesPath: process.resourcesPath,
      isPackaged: app.isPackaged,
      configPath: paths.configPath,
      tokenEnvFilePath: paths.tokenEnvFilePath,
      redactionSecrets: telegramApprovalSettings.redactionSecretsForTelegramApproval(config),
      log: telegramApprovalLog,
    });
    telegramApprovalConfigSignature = signature;
    const sidecar = telegramApprovalSidecar;
    try {
      await sidecar.start();
      if (telegramApprovalSidecar === sidecar) {
        telegramApprovalLog("info", "running");
        return true;
      }
    } catch (err) {
      telegramApprovalLog("warn", "start failed", {
        error: err && err.message ? err.message : String(err),
      });
    }
    return false;
  }

  async function initTelegramMigrationController() {
    if (_telegramMigrationController) return _telegramMigrationController;
    const paths = getTelegramApprovalPaths();

    const sidecarHandle = {
      isRunning: () => !!(telegramApprovalSidecar && telegramApprovalSidecar.isRunning && telegramApprovalSidecar.isRunning()),
      start: async () => {
        await setTelegramApprovalEnabledForMigration(true);
        const started = await startTelegramApprovalSidecar();
        if (!started) {
          const err = new Error("Telegram approval sidecar did not start");
          err.code = "SIDECAR_START_FAILED";
          throw err;
        }
        return true;
      },
      stop: () => stopTelegramApprovalSidecar(),
    };

    const { envFileTokenStore } = require("./telegram-token-store");
    const {
      createClipboardFallbackDeliveryAdapter,
      createTelegramDirectSend,
      createWindowsPasteOnlyDeliveryAdapter,
    } = require("./telegram-direct-send");
    const { createTelegramNativeRunner } = require("./telegram-native-runner");
    const tokenStore = envFileTokenStore({ filePath: paths.tokenEnvFilePath });
    telegramDirectSend = createTelegramDirectSend({
      getSessionSnapshot: () => _state && typeof _state.buildSessionSnapshot === "function"
        ? _state.buildSessionSnapshot()
        : { sessions: [] },
      getPendingPermissions: () => pendingPermissions,
      focusSession: (sessionId, options) => focusDashboardSession(sessionId, options),
      deliveryAdapter: createWindowsPasteOnlyDeliveryAdapter({
        clipboard,
        restoreClipboardOnSuccess: true,
      }),
      fallbackAdapter: createClipboardFallbackDeliveryAdapter({ clipboard }),
      isEnabled: () => {
        const snap = _telegramMigrationController && typeof _telegramMigrationController.getSnapshot === "function"
          ? _telegramMigrationController.getSnapshot()
          : null;
        return !!(snap && snap.state === "NATIVE_ACTIVE"
          && getTelegramApprovalPrefs().r3DirectSendEnabled === true);
      },
      osPlatform: process.platform,
      log: telegramApprovalLog,
    });
    const nativeRunner = createTelegramNativeRunner({
      tokenStore,
      transport: makeFetchTransport({ tokenStore }),
      getDispatch: () => _telegramMigrationController && _telegramMigrationController.dispatch,
      getChatId: () => {
        const cfg = getTelegramApprovalPrefs();
        const key = cfg && cfg.targetSessionKey;
        const m = typeof key === "string" ? key.match(/^telegram:(-?\d+)/) : null;
        return m ? m[1] : "";
      },
      getAllowedUserId: () => {
        const cfg = getTelegramApprovalPrefs();
        return (cfg && cfg.allowedTgUserId) || "";
      },
      isCommandEnabled: () => {
        const snap = _telegramMigrationController && typeof _telegramMigrationController.getSnapshot === "function"
          ? _telegramMigrationController.getSnapshot()
          : null;
        return !!(snap && snap.state === "NATIVE_ACTIVE");
      },
      onCommand: (payload) => handleTelegramNativeCommand(payload),
      isTextMessageEnabled: () => {
        const snap = _telegramMigrationController && typeof _telegramMigrationController.getSnapshot === "function"
          ? _telegramMigrationController.getSnapshot()
          : null;
        return !!(snap && snap.state === "NATIVE_ACTIVE"
          && getTelegramApprovalPrefs().r3DirectSendEnabled === true);
      },
      onTextMessage: (payload) => telegramDirectSend && telegramDirectSend.handleTextMessage(payload),
      log: telegramApprovalLog,
    });
    telegramNativeRunner = nativeRunner;

    const { createTelegramCompanion } = require("./telegram-companion");
    telegramCompanion = createTelegramCompanion({
      getClient: () => getTelegramCompanionClient(),
      getLang: () => _settingsController.get("lang") || lang || "en",
      getCompletionOutputMode: () => getTelegramApprovalPrefs().completionOutputMode || "off",
      getNotifyOnComplete: () => getTelegramApprovalPrefs().notifyOnComplete === true,
      isEnabled: () => !!getTelegramCompanionClient(),
      onNotificationSent: ({ entry, messageId }) => {
        if (telegramDirectSend && typeof telegramDirectSend.registerCompletionNotification === "function") {
          telegramDirectSend.registerCompletionNotification({
            messageId,
            sessionId: entry && entry.id,
          });
        }
      },
      log: telegramApprovalLog,
    });

    _telegramMigrationController = createTelegramMigrationController({
      sidecar: sidecarHandle,
      native: nativeRunner,
      readPrefs: () => readTelegramMigrationPrefsForController(),
      writePrefs: (patch) => persistTelegramMigrationPatch(patch),
      readFiles: () => {
        const cfg = getTelegramApprovalPrefs();
        const tokenInfo = getTelegramApprovalTokenStatus();
        const hasTokenFile = !!(tokenInfo && tokenInfo.tokenStored);
        const configComplete = hasCompleteTelegramApprovalConfig(cfg, tokenInfo);
        return {
          hasLegacyEnvFile: hasTokenFile,
          legacyConfigComplete: configComplete,
          nativeConfigComplete: configComplete,
        };
      },
      log: telegramApprovalLog,
    });

    await _telegramMigrationController.init();
    return _telegramMigrationController;
  }

  function makeFetchTransport({ tokenStore }) {
    return async ({ method, payload, signal }) => {
      const token = await tokenStore.getToken();
      if (!token) {
        return { ok: false, status: null, error_code: "TOKEN_MISSING", description: "no token" };
      }
      const url = `https://api.telegram.org/bot${token}/${method}`;
      let res;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload || {}),
          signal,
        });
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
        throw Object.assign(new Error(err && err.message ? err.message : String(err)), {
          code: (err && (err.code || (err.cause && err.cause.code))) || undefined,
          causeCode: err && err.cause && err.cause.code,
        });
      }
      const status = res.status;
      let body;
      try { body = await res.json(); } catch { body = null; }
      if (!body) return { ok: false, status, error_code: status, description: res.statusText || "" };
      if (body.ok) return { ok: true, result: body.result };
      return {
        ok: false,
        status,
        error_code: body.error_code || status,
        description: body.description || "",
        parameters: body.parameters || {},
      };
    };
  }

  function stopTelegramApprovalSidecar() {
    const sidecar = telegramApprovalSidecar;
    telegramApprovalSidecar = null;
    telegramApprovalConfigSignature = "";
    if (!sidecar || typeof sidecar.stop !== "function") return Promise.resolve();
    return sidecar.stop().catch((err) => telegramApprovalLog("warn", "stop failed", {
      error: err && err.message ? err.message : String(err),
    }));
  }

  async function syncTelegramApprovalSidecar(reason = "settings") {
    if (!isTelegramLegacySidecarSyncAllowed()) {
      if (telegramApprovalSidecar) await stopTelegramApprovalSidecar();
      telegramApprovalLog("debug", `sync ${reason} skipped by migration transport`);
      return false;
    }
    const config = getTelegramApprovalPrefs();
    const paths = getTelegramApprovalPaths();
    const token = getTelegramApprovalTokenStatus();
    const ready = telegramApprovalSettings.readiness(config, token);
    if (!ready.ready) {
      if (telegramApprovalSidecar) await stopTelegramApprovalSidecar();
      return false;
    }
    const nextSignature = buildTelegramApprovalSignature(config, paths, token);
    if (telegramApprovalSidecar && telegramApprovalConfigSignature !== nextSignature) {
      await stopTelegramApprovalSidecar();
    }
    const started = await startTelegramApprovalSidecar();
    if (started) telegramApprovalLog("debug", `sync ${reason}`);
    return started;
  }

  function queueTelegramApprovalSidecarSync(reason) {
    telegramApprovalSyncPromise = telegramApprovalSyncPromise
      .catch(() => {})
      .then(() => syncTelegramApprovalSidecar(reason));
    return telegramApprovalSyncPromise;
  }

  function telegramApprovalUnavailableMessage(status) {
    if (status && status.message) return status.message;
    if (status && status.reason === "disabled") return "Telegram approval is disabled";
    if (status && status.reason === "missing-token") return "Telegram bot token is not configured";
    if (status && status.reason === "invalid-config") return "Telegram approval config is incomplete";
    if (status && status.reason === "native-inactive") return "Native Telegram approval is not active";
    if (status && status.reason === "native-testing") return "Native Telegram approval test is already in progress";
    if (status && status.transport === "native") return "Native Telegram approval is not active";
    return "Telegram approval sidecar is not running";
  }

  async function sendTelegramApprovalTest() {
    const beforeStatus = getTelegramApprovalStatus();
    if (beforeStatus.configured !== true) {
      return { status: "error", message: telegramApprovalUnavailableMessage(beforeStatus) };
    }
    if (!(beforeStatus && beforeStatus.transport === "native")) {
      await queueTelegramApprovalSidecarSync("test");
    }
    const client = getTelegramApprovalClient();
    if (!client || typeof client.requestApproval !== "function") {
      return { status: "error", message: telegramApprovalUnavailableMessage(getTelegramApprovalStatus()) };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60 * 1000);
    try {
      const decision = await client.requestApproval({
        title: "Clawd Telegram approval test",
        detail: "This is a settings test message. It is not attached to any agent permission request.",
      }, { signal: controller.signal });
      if (decision === "allow" || decision === "deny") {
        return { status: "ok", decision };
      }
      if (decision && (decision.action === "allow" || decision.action === "deny")) {
        return { status: "ok", decision: decision.action };
      }
      return { status: "error", message: "Telegram test did not receive a button response" };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getTelegramApprovalClient,
    getTelegramCompanionClient,
    telegramApprovalLog,
    getTelegramApprovalPrefs,
    getTelegramMigrationPrefs,
    getTelegramApprovalTokenStatus,
    getTelegramApprovalTokenInfo,
    getTelegramApprovalStatus,
    getPendingTelegramApprovalCount,
    getTelegramNativeRunnerStatus,
    buildTelegramStatusCommandText,
    handleTelegramNativeCommand,
    writeTelegramApprovalToken,
    deleteTelegramApprovalTokenFile,
    startTelegramApprovalSidecar,
    initTelegramMigrationController,
    stopTelegramApprovalSidecar,
    syncTelegramApprovalSidecar,
    queueTelegramApprovalSidecarSync,
    sendTelegramApprovalTest,
    getTelegramMigrationController: () => _telegramMigrationController,
    getTelegramCompanion: () => telegramCompanion,
    onSnapshot: (snapshot) => {
      if (telegramCompanion) {
        try { telegramCompanion.onSnapshot(snapshot); } catch {}
      }
    }
  };
}

module.exports = initTelegramManager;
