"use strict";

const TOOL_CACHE_DIRS = Object.freeze({
  theme: "theme-cache",
});

function getAppPath(app, name) {
  if (!app || typeof app.getPath !== "function") {
    throw new Error("Electron app.getPath is unavailable");
  }
  const value = app.getPath(name);
  if (typeof value !== "string" || !value) {
    throw new Error(`Electron app path "${name}" is unavailable`);
  }
  return value;
}

function resolveUserDataChild(path, app, childName) {
  const userDataDir = path.resolve(getAppPath(app, "userData"));
  const childPath = path.resolve(userDataDir, childName);
  const relative = path.relative(userDataDir, childPath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to resolve path outside userData: ${childName}`);
  }
  return { userDataDir, childPath };
}

function formatExportDate(nowMs) {
  const date = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  return date.toISOString().slice(0, 10);
}

function getDefaultExportPath({ app, path, now }) {
  let parentDir;
  try {
    parentDir = getAppPath(app, "documents");
  } catch {
    parentDir = getAppPath(app, "userData");
  }
  return path.join(parentDir, `clawd-settings-${formatExportDate(now())}.json`);
}

function buildSettingsExportPayload({ app, settingsController, now }) {
  return {
    type: "clawd-settings-export",
    exportedAt: new Date(now()).toISOString(),
    version: typeof app.getVersion === "function" ? app.getVersion() : "",
    settings: settingsController.getSnapshot(),
  };
}

async function exportSettingsSnapshot({ app, dialog, fs, path, settingsController, parent, now }) {
  let result;
  try {
    result = await dialog.showSaveDialog(parent || null, {
      title: "Export Clawd settings",
      defaultPath: getDefaultExportPath({ app, path, now }),
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
  } catch (err) {
    return { status: "error", message: `save dialog failed: ${err && err.message}` };
  }
  if (!result || result.canceled || !result.filePath) {
    return { status: "cancel" };
  }

  const payload = buildSettingsExportPayload({ app, settingsController, now });
  try {
    fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), "utf8");
  } catch (err) {
    return { status: "error", message: `export failed: ${err && err.message}` };
  }
  return { status: "ok", path: result.filePath };
}

async function openUserDataDir({ app, fs, shell }) {
  let userDataDir;
  try {
    userDataDir = getAppPath(app, "userData");
    fs.mkdirSync(userDataDir, { recursive: true });
  } catch (err) {
    return { status: "error", message: err && err.message };
  }
  try {
    const openResult = await shell.openPath(userDataDir);
    if (openResult) return { status: "error", message: openResult };
    return { status: "ok", path: userDataDir };
  } catch (err) {
    return { status: "error", message: (err && err.message) || String(err) };
  }
}

function clearThemeCache({ app, fs, path }) {
  let target;
  try {
    target = resolveUserDataChild(path, app, TOOL_CACHE_DIRS.theme).childPath;
  } catch (err) {
    return { status: "error", message: err && err.message };
  }

  const removed = fs.existsSync(target);
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch (err) {
    return { status: "error", message: `clear theme cache failed: ${err && err.message}` };
  }
  return { status: "ok", removed, path: target };
}

module.exports = {
  TOOL_CACHE_DIRS,
  clearThemeCache,
  exportSettingsSnapshot,
  openUserDataDir,
  __test: {
    buildSettingsExportPayload,
    formatExportDate,
    getDefaultExportPath,
    resolveUserDataChild,
  },
};
