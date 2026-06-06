"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const codexPetImporter = require("./codex-pet-importer");
const settingsThemeImporter = require("./settings-theme-importer");

const DEFAULT_REGISTRY_URL = "https://raw.githubusercontent.com/rullerzhou-afk/clawd-on-desk/main/themes/registry.json";

function getRegistryUrl() {
  return process.env.CLAWD_THEME_REGISTRY_URL || DEFAULT_REGISTRY_URL;
}

/**
 * Fetch the online theme registry.
 * Falls back to local registry.json if the network request fails or times out.
 * @returns {Promise<Array>}
 */
async function fetchRegistry() {
  const url = getRegistryUrl();
  try {
    const buffer = await codexPetImporter.downloadHttpsBuffer(url, {
      maxBytes: 1024 * 1024,
      timeoutMs: 5000,
    });
    const content = buffer.toString("utf8");
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.warn(`[theme-registry] Failed to fetch online registry from ${url}:`, err.message);
  }

  try {
    const localPath = path.join(__dirname, "..", "themes", "registry.json");
    if (fs.existsSync(localPath)) {
      const content = fs.readFileSync(localPath, "utf8");
      return JSON.parse(content);
    }
  } catch (err) {
    console.error("[theme-registry] Failed to read local theme registry fallback:", err.message);
  }

  return [];
}

/**
 * Download a theme from registry and install it to user themes.
 * @param {string} themeId
 * @param {string} downloadUrl
 * @param {object} dependencies
 * @returns {Promise<object>}
 */
async function downloadAndInstallTheme(themeId, downloadUrl, dependencies = {}) {
  const themeLoader = dependencies.themeLoader;
  if (!themeLoader) {
    throw new Error("themeLoader dependency is required");
  }
  const fsModule = dependencies.fs || fs;
  const pathModule = dependencies.path || path;

  const userThemesDir = themeLoader.ensureUserThemesDir();
  if (!userThemesDir) {
    throw new Error("User themes directory is unavailable");
  }

  const limitBytes = settingsThemeImporter.MAX_THEME_ZIP_BYTES || (80 * 1024 * 1024);

  let zipBuffer;
  try {
    zipBuffer = await codexPetImporter.downloadHttpsBuffer(downloadUrl, {
      maxBytes: limitBytes,
      timeoutMs: 60000,
      onProgress: typeof dependencies.onProgress === "function" ? dependencies.onProgress : undefined,
    });
  } catch (err) {
    console.error(`[theme-registry] Failed to download theme from ${downloadUrl}:`, err.message);
    return {
      status: "error",
      message: `Failed to download theme: ${err.message || String(err)}. Please check your network connection.`,
    };
  }

  const tmpDir = os.tmpdir();
  const tmpZipPath = pathModule.join(tmpDir, `clawd-theme-download-${themeId}-${process.pid}-${Date.now()}.zip`);

  try {
    fsModule.writeFileSync(tmpZipPath, zipBuffer);

    const result = settingsThemeImporter.importUserThemeZip(tmpZipPath, {
      fs: fsModule,
      path: pathModule,
      userThemesDir,
    });

    return result;
  } catch (err) {
    console.error(`[theme-registry] Failed to import theme ${themeId}:`, err.message);
    return {
      status: "error",
      message: `Failed to install theme: ${err.message || String(err)}`,
    };
  } finally {
    try {
      if (fsModule.existsSync(tmpZipPath)) {
        fsModule.unlinkSync(tmpZipPath);
      }
    } catch (err) {
      console.warn(`[theme-registry] Failed to delete temp zip at ${tmpZipPath}:`, err.message);
    }
  }
}

module.exports = {
  fetchRegistry,
  downloadAndInstallTheme,
};
