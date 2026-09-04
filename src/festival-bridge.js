/**
 * festival-bridge.js — Adapter between festival-swap.js and theme-loader.
 *
 * Centralises the one place where today's date is folded into the resolved
 * variant id. The startup path in main.js calls resolveStartupVariant
 * once and uses the result to compute `_requestedVariantId`.
 *
 * Why a separate file: theme-loader is intentionally pure / synchronous
 * with no I/O beyond reading theme.json; festival-swap is a small pure
 * utility. The bridge keeps the date-dependent logic out of both modules
 * and makes it easy to test in isolation.
 */

const { pickVariant, activeFestivals } = require("./festival-swap");

/**
 * Decide which variant to load at startup for a given theme.
 *
 * @param {object} themeManifest — theme.json contents (must have variants? array)
 * @param {{
 *   enabled?: boolean,         // false → no festival swap, return fallback
 *   customFestivals?: Array,   // merged with festival-swap.DEFAULT_FESTIVALS
 *   fallbackVariant?: string,   // what to return when no festival wins
 *   activeFestivalOverride?: string,  // debugging override
 * }} prefs
 * @param {Date} [date]
 * @returns {{ variantId: string|null, festivalId: string|null, fallbackVariant: string|null }}
 */
function resolveStartupVariant(themeManifest, prefs = {}, date = new Date()) {
  const fallback = typeof prefs.fallbackVariant === "string"
    ? prefs.fallbackVariant
    : "default";
  if (prefs && prefs.enabled === false) {
    return { variantId: fallback, festivalId: null, fallbackVariant: fallback };
  }
  const pick = pickVariant(themeManifest, {
    enabled: true,
    customFestivals: prefs.customFestivals,
  }, date);
  if (!pick.variantId) {
    return {
      variantId: fallback,
      festivalId: pick.festivalId, // may still be set — UI can show placard
      fallbackVariant: fallback,
    };
  }
  return { ...pick, fallbackVariant: fallback };
}

/**
 * Quick test for "are we currently inside any festival window?". Used by
 * the Doctor panel to show a status chip without re-implementing the
 * picker.
 */
function currentFestivalId(prefs = {}, date = new Date()) {
  if (!prefs || prefs.enabled === false) return null;
  const list = activeFestivals(date, prefs.customFestivals || []);
  return list.length ? list[0].id : null;
}

module.exports = {
  resolveStartupVariant,
  currentFestivalId,
};
