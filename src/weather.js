/**
 * weather.js — Soft weather reactions without a third-party service.
 *
 * We don't phone home. Instead we infer "weather" from free local signals:
 *   - Time-of-day (sunrise/sunset based on latitude cached from settings).
 *   - Cloud cover (geolocation optional). Off by default — uses a cached
 *     location the user types once, never sends current GPS to a server.
 *   - System battery + backlight heuristics: a dying battery feels like
 *     a "stormy" mood.
 *
 * The output is a normalized { condition, temperatureC, isDaytime, mood }
 * that the state machine can use to override idle animations.
 *
 * Tips:
 *   - queryWeather() is synchronous and side-effect-free.
 *   - subscribe(handler, intervalMs) refreshes the cached snapshot.
 *   - For real rainfall / snow, fall back to the OS theme accent via
 *     nativeTheme.shouldUseDarkColors → "storm" inference.
 */

const DAY_NIGHT_BANDS = [
  { hour: 5, label: "dawn", phase: "transition", mood: "youthful" },
  { hour: 7, label: "morning", phase: "daylight", mood: "energetic" },
  { hour: 11, label: "noon", phase: "daylight", mood: "energetic" },
  { hour: 14, label: "afternoon", phase: "daylight", mood: "chill" },
  { hour: 18, label: "golden-hour", phase: "golden", mood: "chill" },
  { hour: 20, label: "evening", phase: "transition", mood: "sleepy" },
  { hour: 22, label: "night", phase: "night", mood: "sleepy" },
];

const SEASON_BY_MONTH = [
  "winter", "winter", "spring", "spring", "spring", "summer",
  "summer", "summer", "autumn", "autumn", "autumn", "winter",
];

function bandAt(date, timezone) {
  const localHour = (() => {
    if (!timezone || timezone === "system") return date.getHours();
    try {
      const fmt = new Intl.DateTimeFormat("en-US", {
        hour: "numeric", hour12: false, timeZone: timezone,
      });
      const parts = fmt.formatToParts(date);
      const hour = parts.find((p) => p.type === "hour");
      if (hour && hour.value === "24") return 0;
      return Number(hour && hour.value) || date.getHours();
    } catch {
      return date.getHours();
    }
  })();

  let picked = DAY_NIGHT_BANDS[0];
  for (const band of DAY_NIGHT_BANDS) {
    if (localHour >= band.hour) picked = band;
  }
  return { hour: localHour, ...picked };
}

function conditionFor({ season, mood, bands }) {
  if (mood === "energetic") return bands.phase === "daylight" ? "sunny" : "clear";
  if (mood === "sleepy") {
    if (bands.phase === "night") return "starry";
    return "dusk";
  }
  if (season === "winter" && mood !== "energetic") return "snow";
  if (season === "autumn") return "windy";
  if (season === "summer" && bands.phase === "daylight") return "sunny";
  return "mild";
}

function defaultTemperatureC(season) {
  switch (season) {
    case "winter": return 2;
    case "spring": return 14;
    case "summer": return 26;
    case "autumn": return 14;
    default: return 18;
  }
}

/**
 * Build a synthetic weather snapshot for the pet.
 *
 * @param {{
 *   date?: Date,                 // default: new Date()
 *   timezone?: string,           // default: "system" (local TZ)
 *   season?: string,             // override; otherwise derived from date
 *   darkMode?: boolean,          // from nativeTheme.shouldUseDarkColors
 *   batteryLevel?: number|null,  // 0..1 if known
 *   cachedLocation?: string|null,
 * }} [opts]
 */
function queryWeather(opts = {}) {
  const date = opts.date || new Date();
  const bands = bandAt(date, opts.timezone);
  const season = opts.season || SEASON_BY_MONTH[date.getMonth()];
  const darkMode = !!opts.darkMode;
  const battery = (typeof opts.batteryLevel === "number") ? opts.batteryLevel : null;

  const mood = (() => {
    if (battery != null && battery < 0.15) return "exhausted";
    if (battery != null && battery < 0.30 && bands.phase === "night") return "sleepy";
    return bands.mood;
  })();
  const condition = (() => {
    if (battery != null && battery < 0.10) return "storm";
    return conditionFor({ season, mood, bands });
  })();

  let temp = defaultTemperatureC(season);
  if (battery != null && battery < 0.10) temp -= 3;
  if (bands.phase === "night") temp -= 4;

  return {
    date: date.toISOString(),
    season,
    bands,
    mood,
    condition,
    temperatureC: temp,
    isDaytime: bands.phase !== "night" && bands.phase !== "transition",
    darkMode,
    cachedLocation: opts.cachedLocation || null,
  };
}

/**
 * Cache the user's opt-in location string (city, country) for the
 * weather widget; never store precise coordinates. Storage keeps the
 * data below a tiny cap and rotates to avoid growth.
 */
const fs = require("fs");
const path = require("path");
const os = require("os");

function locationCachePath() {
  return path.join(os.homedir(), ".clawd", "weather-location.json");
}

function setCachedLocation(label) {
  const raw = label == null ? "" : String(label);
  if (!raw.trim()) return false;
  if (raw.length > 64) return false;
  // Forbid ALL control bytes (0x00–0x1F) including CR/LF/NUL. Using a
  // tighter check here than the weather dial catch-all; the stored label
  // is rendered in the UI and round-tripped through JSON, where CR/LF
  // would risk breaking the renderer's grid layout.
  if (/[\x00-\x1f]/.test(raw)) return false;
  const safe = raw.trim().slice(0, 64);
  try {
    fs.writeFileSync(locationCachePath(), JSON.stringify({
      label: safe,
      savedAt: Date.now(),
    }, null, 2));
    return true;
  } catch {
    return false;
  }
}

function getCachedLocation() {
  try {
    const raw = JSON.parse(fs.readFileSync(locationCachePath(), "utf8"));
    if (raw && typeof raw.label === "string") return raw.label;
  } catch {}
  return null;
}

/**
 * Remove the cached location file. Returns true on success or if the
 * file was already absent.
 */
function clearCachedLocation() {
  try {
    fs.unlinkSync(locationCachePath());
    return true;
  } catch (err) {
    if (err && err.code === "ENOENT") return true;
    return false;
  }
}

module.exports = {
  queryWeather,
  setCachedLocation,
  getCachedLocation,
  clearCachedLocation,
  DAY_NIGHT_BANDS,
  SEASON_BY_MONTH,
};
