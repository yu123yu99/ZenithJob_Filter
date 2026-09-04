"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { ThemeLazyLoader } = require("../src/theme-lazy");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "clawd-lazy-"));
}

function mkdirTheme(id, name) {
  const dir = tmpDir();
  const themeDir = path.join(dir, id);
  fs.mkdirSync(themeDir, { recursive: true });
  fs.writeFileSync(path.join(themeDir, "theme.json"), JSON.stringify({
    name: name || id,
    states: { idle: { path: "idle.svg" } },
  }), "utf8");
  fs.mkdirSync(path.join(themeDir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(themeDir, "assets", "idle.svg"), "<svg/>", "utf8");
  // Map the registry to this temp dir via findByPath fallback.
  return { themeRoot: dir, themeDir };
}

function makeFakeRegistry(rootsById) {
  // rootsById: Map<themeId, themeRoot> or single string (shared root).
  const map = typeof rootsById === "string"
    ? { _: rootsById }
    : Object.assign({}, rootsById);
  return {
    find(id) {
      // The actual theme dir is rootDir / <id>.
      if (typeof rootsById === "string") {
        return path.join(rootsById, id);
      }
      return map[id] ? path.join(map[id], id) : null;
    },
    findByPath(p) { return p; },
  };
}

function makeFakeLoader() {
  const loaded = new Set();
  let preloaded = 0;
  return {
    loader: {
      preloadAsset(_id, abs) {
        if (!loaded.has(abs)) { loaded.add(abs); preloaded++; }
      },
      hasAssetLoaded(abs) { return loaded.has(abs); },
      releaseAssets() { loaded.clear(); },
      _counts() { return { preloaded, loaded: loaded.size }; },
    },
    _loaded: loaded,
  };
}

test("request() returns manifest synchronously, marks assetsReady=false until loaded", async () => {
  const { themeRoot, themeDir } = mkdirTheme("alpha");
  const fake = makeFakeLoader();
  const lazy = new ThemeLazyLoader({
    registry: makeFakeRegistry(themeRoot),
    loader: fake.loader,
    maxCachedThemes: 4,
  });
  try {
    const got = await lazy.request("alpha");
    assert.ok(got, "expected a manifest");
    assert.strictEqual(got.assetsReady, false);
    // Wait for the loader to finish.
    await new Promise((resolve) => {
      if (got.assetsReady) return resolve();
      lazy.once("ready", resolve);
      setTimeout(resolve, 1000); // hard timeout
    });
    assert.strictEqual(got.assetsReady, true);
  } finally {
    fs.rmSync(themeRoot, { recursive: true, force: true });
  }
});

test("second request() does not re-load the same theme", async () => {
  const { themeRoot } = mkdirTheme("beta");
  const fake = makeFakeLoader();
  const lazy = new ThemeLazyLoader({
    registry: makeFakeRegistry(themeRoot),
    loader: fake.loader,
  });
  try {
    await lazy.request("beta");
    await new Promise((r) => setTimeout(r, 100));
    const c1 = fake.loader._counts();
    await lazy.request("beta"); // same theme, no new preload
    const c2 = fake.loader._counts();
    assert.strictEqual(c1.preloaded, c2.preloaded);
  } finally {
    fs.rmSync(themeRoot, { recursive: true, force: true });
  }
});

test("release() removes from cache and stops tracking assets", async () => {
  const { themeRoot } = mkdirTheme("gamma");
  const fake = makeFakeLoader();
  const lazy = new ThemeLazyLoader({
    registry: makeFakeRegistry(themeRoot),
    loader: fake.loader,
  });
  try {
    const e = await lazy.request("gamma");
    assert.ok(e);
    lazy.release("gamma");
    assert.deepStrictEqual(lazy.list().map((x) => x.id), []);
  } finally {
    fs.rmSync(themeRoot, { recursive: true, force: true });
  }
});

test("LRU eviction drops oldest theme once cap is reached", async () => {
  const a = mkdirTheme("evict-a");
  const b = mkdirTheme("evict-b");
  const c = mkdirTheme("evict-c");
  // Each mkdirTheme creates its own parent dir. The registry's find(id) now
  // returns parentDir + id. We pass a map so each id maps to its own parent.
  const registry = {
    find(id) {
      if (id === "evict-a") return a.themeDir;
      if (id === "evict-b") return b.themeDir;
      if (id === "evict-c") return c.themeDir;
      return null;
    },
    findByPath(p) { return p; },
  };
  const fake = makeFakeLoader();
  const lazy = new ThemeLazyLoader({
    registry, loader: fake.loader, maxCachedThemes: 2,
  });
  try {
    const e1 = await lazy.request("evict-a");
    e1.lastUsed = 1000;
    const e2 = await lazy.request("evict-b");
    e2.lastUsed = 2000;
    await lazy.request("evict-c"); // evict-a should be evicted (oldest)
    const ids = lazy.list().map((x) => x.id).sort();
    assert.deepStrictEqual(ids, ["evict-b", "evict-c"]);
  } finally {
    fs.rmSync(a.themeRoot, { recursive: true, force: true });
    fs.rmSync(b.themeRoot, { recursive: true, force: true });
    fs.rmSync(c.themeRoot, { recursive: true, force: true });
  }
});

test("missing theme returns null", async () => {
  const fake = makeFakeLoader();
  const registry = { find() { return null; }, findByPath() { return null; } };
  const lazy = new ThemeLazyLoader({ registry, loader: fake.loader });
  try {
    const out = await lazy.request("non-existent");
    assert.strictEqual(out, null);
  } finally {
  }
});

test("constructor rejects missing registry or loader", () => {
  assert.throws(() => new ThemeLazyLoader({}), /registry and loader/);
  assert.throws(() => new ThemeLazyLoader({ registry: {} }), /registry and loader/);
});
