/**
 * theme-lazy.js — On-demand theme loading.
 *
 * Pre-Clawd loaded every theme at startup even when only one was active,
 * wasting both disk and RAM (a complex theme can be several MB of SVG and
 * raster assets). This module keeps an LRU cache of loaded themes and
 *   - on first request, parses theme.json synchronously (fast, small),
 *     then schedules background asset streaming
 *   - emits a "ready" event with the paths once all assets are warmed,
 *     so renderer can swap mid-flight
 *
 * The LRU is bounded; eviction calls theme-runtime unload hooks so
 * cached SVGs are released from V8 when no longer in use.
 */

const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");

const DEFAULT_MAX_CONCURRENT = 4;

class ThemeLazyLoader extends EventEmitter {
  /**
   * @param {{
   *   registry: any,                 // theme-registry.js export
   *   loader: any,                   // theme-loader.js export
   *   maxConcurrent?: number,        // I/O concurrency limit
   *   maxCachedThemes?: number,      // LRU size cap
   * }} opts
   */
  constructor(opts) {
    super();
    if (!opts || !opts.registry || !opts.loader) {
      throw new Error("ThemeLazyLoader: registry and loader are required");
    }
    this.registry = opts.registry;
    this.loader = opts.loader;
    this.maxConcurrent = opts.maxConcurrent || DEFAULT_MAX_CONCURRENT;
    this.maxCachedThemes = opts.maxCachedThemes || 6;
    /** @type {Map<string, {manifest:any, assetsReady:boolean, lastUsed:number}>} */
    this.cache = new Map();
    /** @type {Set<string>} */
    this.inflight = new Set();
  }

  /**
   * Request a theme by id. Resolves to { manifest, assetsReady }.
   * Manifest is always returned synchronously; assetsReady is true when
   * all referenced SVGs and raster images have been read into memory.
   */
  async request(themeId) {
    if (typeof themeId !== "string" || !themeId) return null;
    const cached = this.cache.get(themeId);
    if (cached) {
      cached.lastUsed = Date.now();
      return cached;
    }

    const manifest = await this._readManifest(themeId);
    if (!manifest) return null;

    const entry = { manifest, assetsReady: false, lastUsed: Date.now() };
    this.cache.set(themeId, entry);
    this._evictIfNeeded();

    // Kick off background asset loading. Don't await.
    this._loadAssetsInBackground(themeId, manifest).then(() => {
      entry.assetsReady = true;
      this.emit("ready", { themeId });
    }).catch((err) => {
      this.emit("error", { themeId, error: err });
    });

    return entry;
  }

  /**
   * Drop a theme from the LRU. Calls the loader's unload hook if present.
   */
  release(themeId) {
    const entry = this.cache.get(themeId);
    if (!entry) return;
    this.cache.delete(themeId);
    try {
      if (this.loader && typeof this.loader.releaseAssets === "function") {
        this.loader.releaseAssets(themeId, entry.manifest);
      }
    } catch {}
  }

  list() {
    return Array.from(this.cache.entries()).map(([id, entry]) => ({
      id,
      assetsReady: entry.assetsReady,
      lastUsed: entry.lastUsed,
    }));
  }

  /** Internal: read theme.json without loading assets. */
  async _readManifest(themeId) {
    return new Promise((resolve) => {
      try {
        const found = this.registry.find(themeId) || this.registry.findByPath(themeId);
        if (!found) return resolve(null);
        const manifestPath = path.join(found, "theme.json");
        if (!fs.existsSync(manifestPath)) return resolve(null);
        const json = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        resolve({ id: themeId, rootDir: found, ...json });
      } catch {
        resolve(null);
      }
    });
  }

  /** Internal: stream assets into memory under the concurrency limit. */
  async _loadAssetsInBackground(themeId, manifest) {
    if (this.inflight.has(themeId)) return;
    this.inflight.add(themeId);
    try {
      const states = (manifest && manifest.states) || {};
      const list = Object.values(states)
        .map((entry) => entry && entry.path)
        .filter(Boolean);
      // Limit concurrency so a theme with 30 states doesn't fork-loop.
      const queue = list.slice();
      await Promise.all(
        Array.from({ length: Math.min(this.maxConcurrent, queue.length || 1) })
          .map(async () => {
            while (queue.length) {
              const rel = queue.shift();
              try {
                const abs = path.join(manifest.rootDir, rel);
                if (fs.existsSync(abs) && !this._alreadyLoaded(abs)) {
                  await this.loader.preloadAsset(themeId, abs);
                }
              } catch {}
            }
          })
      );
    } finally {
      this.inflight.delete(themeId);
    }
  }

  _alreadyLoaded(abs) {
    // Delegates to loader's idempotency check if available.
    try {
      if (this.loader && typeof this.loader.hasAssetLoaded === "function") {
        return this.loader.hasAssetLoaded(abs);
      }
    } catch {}
    return false;
  }

  _evictIfNeeded() {
    if (this.cache.size <= this.maxCachedThemes) return;
    const victims = Array.from(this.cache.entries())
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed)
      .slice(0, this.cache.size - this.maxCachedThemes);
    for (const [themeId] of victims) this.release(themeId);
  }
}

module.exports = { ThemeLazyLoader };
