"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const themeRegistry = require("../src/theme-registry");
const codexPetImporter = require("../src/codex-pet-importer");
const settingsThemeImporter = require("../src/settings-theme-importer");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "clawd-theme-registry-test-"));
}

test("themeRegistry.fetchRegistry falls back to local registry.json on network error", async () => {
  const originalDownload = codexPetImporter.downloadHttpsBuffer;
  codexPetImporter.downloadHttpsBuffer = async () => {
    throw new Error("Network timeout simulation");
  };

  try {
    const registry = await themeRegistry.fetchRegistry();
    assert.ok(Array.isArray(registry));
    assert.ok(registry.length > 0);
    const calico = registry.find((t) => t.id === "calico-online");
    assert.ok(calico);
    assert.strictEqual(calico.name, "Calico (Online Registry)");
  } finally {
    codexPetImporter.downloadHttpsBuffer = originalDownload;
  }
});

test("themeRegistry.fetchRegistry successfully parses registry on network success", async () => {
  const originalDownload = codexPetImporter.downloadHttpsBuffer;
  const mockRegistry = [
    { id: "online-only-theme", name: "Online Only" }
  ];
  codexPetImporter.downloadHttpsBuffer = async () => {
    return Buffer.from(JSON.stringify(mockRegistry), "utf8");
  };

  try {
    const registry = await themeRegistry.fetchRegistry();
    assert.deepStrictEqual(registry, mockRegistry);
  } finally {
    codexPetImporter.downloadHttpsBuffer = originalDownload;
  }
});

test("themeRegistry.downloadAndInstallTheme downloads, writes temp file and calls importer", async () => {
  const root = makeTempDir();
  const originalDownload = codexPetImporter.downloadHttpsBuffer;
  const originalImport = settingsThemeImporter.importUserThemeZip;

  const mockZipContent = Buffer.from("mock zip bytes");
  codexPetImporter.downloadHttpsBuffer = async (url) => {
    assert.strictEqual(url, "https://example.com/theme.zip");
    return mockZipContent;
  };

  let importCalledWith = null;
  settingsThemeImporter.importUserThemeZip = (zipPath, opts) => {
    importCalledWith = { zipPath, opts };
    return { status: "ok", themeId: "test-theme" };
  };

  const themeLoader = {
    ensureUserThemesDir: () => path.join(root, "user-themes"),
  };

  try {
    const result = await themeRegistry.downloadAndInstallTheme("test-theme", "https://example.com/theme.zip", {
      themeLoader,
      fs,
      path,
    });

    assert.deepStrictEqual(result, { status: "ok", themeId: "test-theme" });
    assert.ok(importCalledWith);
    assert.ok(importCalledWith.zipPath.includes("clawd-theme-download-test-theme-"));
    assert.ok(importCalledWith.zipPath.endsWith(".zip"));
    assert.strictEqual(importCalledWith.opts.userThemesDir, path.join(root, "user-themes"));
    assert.strictEqual(fs.existsSync(importCalledWith.zipPath), false);
  } finally {
    codexPetImporter.downloadHttpsBuffer = originalDownload;
    settingsThemeImporter.importUserThemeZip = originalImport;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
