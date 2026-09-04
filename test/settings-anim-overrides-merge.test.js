"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  DEFAULT_POSTER_CACHE_MAX,
  isValidAnimationPreviewPosterPayload,
  rememberAnimationPreviewPoster,
  mergePosterCacheIntoAnimationData,
  applyAnimationPosterPayload,
  getAssetPreviewUrl,
  getCardPreviewUrl,
} = require("../src/settings-anim-overrides-merge");

// ── Constants sanity ────────────────────────────────────────────────────────

describe("settings-anim-overrides-merge.DEFAULT_POSTER_CACHE_MAX", () => {
  it("is 192", () => {
    assert.strictEqual(DEFAULT_POSTER_CACHE_MAX, 192);
  });
});

// ── isValidAnimationPreviewPosterPayload ────────────────────────────────────

describe("settings-anim-overrides-merge.isValidAnimationPreviewPosterPayload", () => {
  const validPayload = {
    themeId: "theme-1",
    filename: "idle.svg",
    previewImageUrl: "https://example.com/preview.png",
    previewPosterCacheKey: "key-1",
  };

  it("accepts a fully-populated valid payload", () => {
    assert.strictEqual(isValidAnimationPreviewPosterPayload(validPayload), true);
  });

  it("rejects non-object / nullish / array input", () => {
    for (const v of [null, undefined, 0, 42, "string", true, []]) {
      assert.strictEqual(isValidAnimationPreviewPosterPayload(v), false, `value=${JSON.stringify(v)}`);
    }
  });

  it("rejects when any required field is missing", () => {
    for (const key of ["themeId", "filename", "previewImageUrl", "previewPosterCacheKey"]) {
      const { [key]: _omitted, ...rest } = validPayload;
      assert.strictEqual(
        isValidAnimationPreviewPosterPayload(rest),
        false,
        `missing ${key}`
      );
    }
  });

  it("rejects when any required field is non-string", () => {
    for (const key of ["themeId", "filename", "previewImageUrl", "previewPosterCacheKey"]) {
      assert.strictEqual(
        isValidAnimationPreviewPosterPayload({ ...validPayload, [key]: 42 }),
        false,
        `${key} non-string`
      );
    }
  });

  it("rejects when any required field is empty string", () => {
    for (const key of ["themeId", "filename", "previewImageUrl", "previewPosterCacheKey"]) {
      assert.strictEqual(
        isValidAnimationPreviewPosterPayload({ ...validPayload, [key]: "" }),
        false,
        `${key} empty`
      );
    }
  });
});

// ── rememberAnimationPreviewPoster ──────────────────────────────────────────

describe("settings-anim-overrides-merge.rememberAnimationPreviewPoster", () => {
  const validPayload = {
    themeId: "t1",
    filename: "idle.svg",
    previewImageUrl: "url",
    previewPosterCacheKey: "k1",
  };

  it("stores and returns true on success", () => {
    const cache = new Map();
    assert.strictEqual(rememberAnimationPreviewPoster(cache, validPayload), true);
    assert.strictEqual(cache.size, 1);
    assert.strictEqual(cache.get("k1").themeId, "t1");
    assert.strictEqual(cache.get("k1").previewImageUrl, "url");
  });

  it("returns false for non-Map cache", () => {
    for (const bad of [null, undefined, {}, new Set()]) {
      assert.strictEqual(rememberAnimationPreviewPoster(bad, validPayload), false);
    }
  });

  it("returns false for invalid payload", () => {
    const cache = new Map();
    assert.strictEqual(rememberAnimationPreviewPoster(cache, { themeId: "x" }), false);
    assert.strictEqual(cache.size, 0);
  });

  it("refreshes an existing entry (delete + set) to mark it as most recent", () => {
    const cache = new Map();
    rememberAnimationPreviewPoster(cache, { ...validPayload, previewPosterCacheKey: "a" });
    rememberAnimationPreviewPoster(cache, { ...validPayload, previewPosterCacheKey: "b" });
    rememberAnimationPreviewPoster(cache, { ...validPayload, previewPosterCacheKey: "a" }); // re-add
    assert.strictEqual(cache.size, 2);
    // 'a' should now be the most-recent (last in iteration order)
    assert.strictEqual([...cache.keys()].pop(), "a");
  });

  it("trims the cache to maxEntries (LRU-ish eviction)", () => {
    const cache = new Map();
    for (let i = 0; i < 5; i += 1) {
      rememberAnimationPreviewPoster(cache, {
        ...validPayload,
        previewPosterCacheKey: `k${i}`,
      });
    }
    rememberAnimationPreviewPoster(cache, {
      ...validPayload,
      previewPosterCacheKey: "k0",
    }, 3);
    // Before re-add: k0 k1 k2 k3 k4 (insertion order).
    // Re-add k0: it gets deleted and re-inserted at the end -> k1 k2 k3 k4 k0.
    // Trim to 3: oldest-first eviction removes k1, then k2 -> k3 k4 k0 remain.
    assert.strictEqual(cache.size, 3);
    assert.ok(!cache.has("k1"));
    assert.ok(!cache.has("k2"));
    assert.ok(cache.has("k3"));
    assert.ok(cache.has("k4"));
    assert.ok(cache.has("k0"));
  });

  it("uses DEFAULT_POSTER_CACHE_MAX when maxEntries is not provided", () => {
    const cache = new Map();
    for (let i = 0; i < DEFAULT_POSTER_CACHE_MAX + 5; i += 1) {
      rememberAnimationPreviewPoster(cache, {
        ...validPayload,
        previewPosterCacheKey: `k${i}`,
      });
    }
    assert.strictEqual(cache.size, DEFAULT_POSTER_CACHE_MAX);
  });
});

// ── mergePosterCacheIntoAnimationData ───────────────────────────────────────

describe("settings-anim-overrides-merge.mergePosterCacheIntoAnimationData", () => {
  const cache = new Map([
    ["asset-key", {
      themeId: "t1",
      filename: "idle.svg",
      previewImageUrl: "https://cached.png",
    }],
    ["card-key", {
      themeId: "t1",
      filename: "working.svg",
      previewImageUrl: "https://cached-working.png",
    }],
    ["wrong-theme", {
      themeId: "other",
      filename: "idle.svg",
      previewImageUrl: "https://wrong.png",
    }],
  ]);

  it("returns the data unchanged when themeId is missing", () => {
    const data = { assets: [{ name: "idle.svg", previewPosterCacheKey: "asset-key" }] };
    const out = mergePosterCacheIntoAnimationData(data, cache);
    // Function returns the original `data` reference unchanged.
    assert.strictEqual(out, data);
    assert.strictEqual(out.assets[0].previewImageUrl, undefined);
  });

  it("returns the data unchanged when cache is not a Map", () => {
    const data = {
      theme: { id: "t1" },
      assets: [{ name: "idle.svg", previewPosterCacheKey: "asset-key" }],
    };
    const out = mergePosterCacheIntoAnimationData(data, null);
    assert.strictEqual(out.assets[0].previewImageUrl, undefined);
  });

  it("patches asset.previewImageUrl when cache matches", () => {
    const data = {
      theme: { id: "t1" },
      assets: [{ name: "idle.svg", previewPosterCacheKey: "asset-key", previewPosterPending: true }],
    };
    mergePosterCacheIntoAnimationData(data, cache);
    assert.strictEqual(data.assets[0].previewImageUrl, "https://cached.png");
    assert.strictEqual(data.assets[0].previewPosterPending, false);
  });

  it("does not patch when cached entry's themeId mismatches", () => {
    const data = {
      theme: { id: "t1" },
      assets: [{ name: "idle.svg", previewPosterCacheKey: "wrong-theme", previewPosterPending: true }],
    };
    mergePosterCacheIntoAnimationData(data, cache);
    assert.strictEqual(data.assets[0].previewImageUrl, undefined);
    assert.strictEqual(data.assets[0].previewPosterPending, true);
  });

  it("patches sections[i].cards[j].currentFilePreviewUrl", () => {
    const data = {
      theme: { id: "t1" },
      sections: [
        {
          cards: [
            {
              currentFile: "working.svg",
              currentFilePreviewPosterCacheKey: "card-key",
              previewPosterPending: true,
            },
          ],
        },
      ],
    };
    mergePosterCacheIntoAnimationData(data, cache);
    assert.strictEqual(data.sections[0].cards[0].currentFilePreviewUrl, "https://cached-working.png");
    assert.strictEqual(data.sections[0].cards[0].previewPosterPending, false);
  });

  it("patches top-level cards array", () => {
    const data = {
      theme: { id: "t1" },
      cards: [
        {
          currentFile: "working.svg",
          currentFilePreviewPosterCacheKey: "card-key",
          previewPosterPending: true,
        },
      ],
    };
    mergePosterCacheIntoAnimationData(data, cache);
    assert.strictEqual(data.cards[0].currentFilePreviewUrl, "https://cached-working.png");
  });

  it("skips malformed entries defensively", () => {
    const data = {
      theme: { id: "t1" },
      assets: [null, { /* no name */ }, { name: "idle.svg" /* no key */ }],
      cards: [null, { /* no currentFile */ }],
    };
    assert.doesNotThrow(() => mergePosterCacheIntoAnimationData(data, cache));
  });
});

// ── applyAnimationPosterPayload ─────────────────────────────────────────────

describe("settings-anim-overrides-merge.applyAnimationPosterPayload", () => {
  const validPayload = {
    themeId: "t1",
    filename: "idle.svg",
    previewImageUrl: "https://new.png",
    previewPosterCacheKey: "key-1",
  };

  it("returns { valid:false } for invalid payload", () => {
    const runtime = {};
    const out = applyAnimationPosterPayload(runtime, { themeId: "x" });
    assert.deepStrictEqual(out, { valid: false, stored: false, applied: false });
  });

  it("warns via options.warn for invalid payload when provided", () => {
    const warnings = [];
    applyAnimationPosterPayload({}, { themeId: "x" }, { warn: (msg) => warnings.push(msg) });
    assert.strictEqual(warnings.length, 1);
  });

  it("stores in cache and creates one if missing", () => {
    const runtime = {};
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.valid, true);
    assert.strictEqual(out.stored, true);
    assert.strictEqual(out.applied, false);
    assert.ok(runtime.animationPreviewPosterCache instanceof Map);
    assert.strictEqual(runtime.animationPreviewPosterCache.size, 1);
  });

  it("returns applied=false when no animationOverridesData is set", () => {
    const runtime = {};
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, false);
  });

  it("returns applied=false when data themeId mismatches payload", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "other-theme" },
        assets: [{ name: "idle.svg", previewPosterCacheKey: "key-1" }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, false);
    assert.strictEqual(runtime.animationOverridesData.assets[0].previewImageUrl, undefined);
  });

  it("applies to matching asset when theme + name + cache key all match", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "t1" },
        assets: [{
          name: "idle.svg",
          previewPosterCacheKey: "key-1",
          previewImageUrl: undefined,
          previewPosterPending: true,
        }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, true);
    assert.strictEqual(runtime.animationOverridesData.assets[0].previewImageUrl, "https://new.png");
    assert.strictEqual(runtime.animationOverridesData.assets[0].previewPosterPending, false);
  });

  it("does not apply when asset cache key mismatches", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "t1" },
        assets: [{
          name: "idle.svg",
          previewPosterCacheKey: "different-key",
        }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, false);
  });

  it("applies to matching card inside sections", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "t1" },
        sections: [{
          cards: [{
            currentFile: "idle.svg",
            currentFilePreviewPosterCacheKey: "key-1",
            previewPosterPending: true,
          }],
        }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, true);
    assert.strictEqual(
      runtime.animationOverridesData.sections[0].cards[0].currentFilePreviewUrl,
      "https://new.png"
    );
  });

  it("applies to matching top-level card", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "t1" },
        cards: [{
          currentFile: "idle.svg",
          currentFilePreviewPosterCacheKey: "key-1",
          previewPosterPending: true,
        }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, true);
  });

  it("does not apply to sections/cards when key mismatches", () => {
    const runtime = {
      animationOverridesData: {
        theme: { id: "t1" },
        cards: [{
          currentFile: "idle.svg",
          currentFilePreviewPosterCacheKey: "other-key",
        }],
      },
    };
    const out = applyAnimationPosterPayload(runtime, validPayload);
    assert.strictEqual(out.applied, false);
  });

  it("honours options.maxEntries", () => {
    const runtime = {};
    applyAnimationPosterPayload(runtime, validPayload, { maxEntries: 1 });
    for (let i = 0; i < 5; i += 1) {
      applyAnimationPosterPayload(runtime, {
        ...validPayload,
        previewPosterCacheKey: `k${i}`,
      }, { maxEntries: 2 });
    }
    assert.strictEqual(runtime.animationPreviewPosterCache.size, 2);
  });

  it("ignores non-finite options.maxEntries and uses default", () => {
    const runtime = {};
    applyAnimationPosterPayload(runtime, validPayload, { maxEntries: NaN });
    assert.strictEqual(runtime.animationPreviewPosterCache.size, 1);
  });
});

// ── getAssetPreviewUrl ──────────────────────────────────────────────────────

describe("settings-anim-overrides-merge.getAssetPreviewUrl", () => {
  it("returns previewImageUrl when present", () => {
    assert.strictEqual(
      getAssetPreviewUrl({ previewImageUrl: "https://x.png", fileUrl: "https://x.svg" }),
      "https://x.png"
    );
  });

  it("returns fileUrl when no previewImageUrl and no needsScriptedPreviewPoster", () => {
    assert.strictEqual(
      getAssetPreviewUrl({ fileUrl: "https://x.svg" }),
      "https://x.svg"
    );
  });

  it("returns null when needsScriptedPreviewPoster is true and no previewImageUrl", () => {
    assert.strictEqual(
      getAssetPreviewUrl({ needsScriptedPreviewPoster: true, fileUrl: "https://x.svg" }),
      null
    );
  });

  it("returns null for nullish / non-object input", () => {
    for (const v of [null, undefined, 0, "string"]) {
      assert.strictEqual(getAssetPreviewUrl(v), null);
    }
  });

  it("returns null when no urls and no flag", () => {
    assert.strictEqual(getAssetPreviewUrl({}), null);
  });
});

// ── getCardPreviewUrl ───────────────────────────────────────────────────────

describe("settings-anim-overrides-merge.getCardPreviewUrl", () => {
  it("returns currentFilePreviewUrl when present", () => {
    assert.strictEqual(
      getCardPreviewUrl({
        currentFilePreviewUrl: "https://x.png",
        currentFileUrl: "https://x.svg",
      }),
      "https://x.png"
    );
  });

  it("returns currentFileUrl when no previewPosterPending and no needsScriptedPreviewPoster", () => {
    assert.strictEqual(
      getCardPreviewUrl({ currentFileUrl: "https://x.svg" }),
      "https://x.svg"
    );
  });

  it("returns null when previewPosterPending is true", () => {
    assert.strictEqual(
      getCardPreviewUrl({ currentFileUrl: "https://x.svg", previewPosterPending: true }),
      null
    );
  });

  it("returns null when needsScriptedPreviewPoster is true", () => {
    assert.strictEqual(
      getCardPreviewUrl({ currentFileUrl: "https://x.svg", needsScriptedPreviewPoster: true }),
      null
    );
  });

  it("returns null for nullish input", () => {
    for (const v of [null, undefined, 0]) {
      assert.strictEqual(getCardPreviewUrl(v), null);
    }
  });

  it("returns null when no urls and no flag", () => {
    assert.strictEqual(getCardPreviewUrl({}), null);
  });
});
