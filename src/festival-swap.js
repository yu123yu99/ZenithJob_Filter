/**
 * festival-swap.js — Optional holiday theme autoloader.
 *
 * Themes declare optional "variants" in theme.json; for special days
 * (Spring Festival, Mid-Autumn, Halloween, etc.) we can opt-in to swap
 * the bundled variant for the day. The user can disable this in settings
 * (`prefs.autoThemeVariants = false`); it never fires silently.
 *
 *   festivals: [
 *     { id: "spring-festival", themeVariant: "lunar",
 *       start: { month: 1, day: 28 }, end: { month: 2, day: 6 },
 *       priority: 5 },
 *     ...
 *   ]
 *
 * Picking the active variant is purely deterministic (date + priority);
 * no network calls.
 */

// Holiday table — month and day are 1-based, inclusive ranges.
// "lunar" rows are intentionally placeholder; users configure real
// lunar-table mappings in their prefs (out of scope for v1).
const DEFAULT_FESTIVALS = [
  {
    id: "spring-festival",
    label: "Spring Festival",
    themeVariant: "lunar",
    start: { month: 1, day: 28 },
    end: { month: 2, day: 6 },
    priority: 5,
  },
  {
    id: "lantern",
    label: "Lantern Festival",
    themeVariant: "lunar",
    start: { month: 2, day: 14 },
    end: { month: 2, day: 16 },
    priority: 3,
  },
  {
    id: "mid-autumn",
    label: "Mid-Autumn Festival",
    themeVariant: "lunar",
    start: { month: 9, day: 14 },
    end: { month: 9, day: 18 },
    priority: 4,
  },
  {
    id: "halloween",
    label: "Halloween",
    themeVariant: "spooky",
    start: { month: 10, day: 28 },
    end: { month: 11, day: 1 },
    priority: 3,
  },
  {
    id: "xmas",
    label: "Christmas",
    themeVariant: "cozy",
    start: { month: 12, day: 22 },
    end: { month: 12, day: 27 },
    priority: 4,
  },
  {
    id: "newyear",
    label: "New Year",
    themeVariant: "party",
    start: { month: 12, day: 30 },
    end: { month: 1, day: 3 },
    priority: 4,
  },
];

function matchesRange(month, day, start, end) {
  if (!start || !end) return false;
  const value = month * 100 + day;
  const lo = start.month * 100 + start.day;
  const hi = end.month * 100 + end.day;
  if (lo <= hi) return value >= lo && value <= hi;
  // Wraps across year boundary (e.g. Dec 30 → Jan 3).
  return value >= lo || value <= hi;
}

function activeFestivals(date = new Date(), customTable = []) {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const matched = [];
  for (const f of [...DEFAULT_FESTIVALS, ...customTable]) {
    if (matchesRange(month, day, f.start, f.end)) matched.push(f);
  }
  matched.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  return matched;
}

/**
 * Choose the variant to apply.
 *
 * @param {{variants?: Array<{id:string, label:string}>}} themeManifest
 * @param {{enabled?: boolean, customFestivals?: Array}} prefs
 * @param {Date} [date]
 * @returns {{ variantId: string|null, festivalId: string|null }}
 */
function pickVariant(themeManifest, prefs = {}, date = new Date()) {
  if (!themeManifest || !prefs || prefs.enabled === false) {
    return { variantId: null, festivalId: null };
  }
  const festivals = activeFestivals(date, prefs.customFestivals || []);
  if (!festivals.length) return { variantId: null, festivalId: null };

  const variants = (themeManifest && themeManifest.variants) || [];
  for (const f of festivals) {
    if (variants.some((v) => v && v.id === f.themeVariant)) {
      return { variantId: f.themeVariant, festivalId: f.id };
    }
  }
  // Highest-priority holiday still wins even if the bundled theme
  // doesn't have a matching variant; the renderer can show a placard.
  return { variantId: null, festivalId: festivals[0].id };
}

module.exports = {
  DEFAULT_FESTIVALS,
  activeFestivals,
  pickVariant,
  matchesRange,
};
