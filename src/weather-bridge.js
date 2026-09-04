/**
 * weather-bridge.js — Periodic weather snapshot → renderer.
 *
 * The renderer has no need to know how queryWeather() works. The bridge:
 *   1. Provides a tick function that calls queryWeather() with the
 *      user's cached location and the user's timezone preference.
 *   2. Pushes a normalized snapshot to the renderer via IPC channel
 *      "weather:snapshot" (already plumbed through preload).
 *   3. Runs on a setInterval (default 30 minutes) + once on startup.
 *
 * This file is intentionally tiny — all weather inference lives in
 * weather.js; all IPC plumbing lives in main.js. We only orchestrate
 * the calls so the renderer's bubble can stay in sync without anyone
 * needing to re-derive the snapshot downstream.
 */

const weather = require("./weather");

const DEFAULT_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Capture one snapshot. Pure — never throws.
 * @param {{cachedLocation?: string|null, timezone?: string, date?: Date}} opts
 * @returns {{condition:string, temperatureC:number, isDaytime:boolean,
 *   mood:string, season:string, cachedLocation:string|null,
 *   darkMode:boolean, label:string, capturedAt:number}}
 */
function captureSnapshot(opts = {}) {
  const snap = weather.queryWeather({
    date: opts.date,
    timezone: opts.timezone,
    cachedLocation: opts.cachedLocation,
  });
  return {
    condition: snap.condition,
    temperatureC: snap.temperatureC,
    isDaytime: snap.isDaytime,
    mood: snap.mood,
    season: snap.season,
    darkMode: !!snap.darkMode,
    cachedLocation: snap.cachedLocation || null,
    label: typeof snap.bands === "object" && snap.bands && snap.bands.label
      ? snap.bands.label
      : "anytime",
    capturedAt: Date.now(),
  };
}

/**
 * Build a small "weather labels" map so the renderer can show a
 * human-readable emoji + word without knowing the condition strings.
 * @param {string} condition
 * @returns {{emoji: string, word: string}}
 */
function describeCondition(condition) {
  const table = {
    sunny:    { emoji: "☀️", word: "晴朗" },
    clear:    { emoji: "🌕", word: "晴夜" },
    mild:     { emoji: "🌤️", word: "舒适" },
    starry:   { emoji: "🌌", word: "星空" },
    dusk:     { emoji: "🌆", word: "黄昏" },
    snow:     { emoji: "❄️", word: "雪" },
    windy:    { emoji: "🍃", word: "起风" },
    storm:    { emoji: "⛈️", word: "暴风雨" },
    cloudy:   { emoji: "☁️", word: "多云" },
  };
  return table[condition] || { emoji: "🌡️", word: "未知" };
}

/**
 * Start a periodic push to the renderer. Returns a stop() function.
 * @param {{push: (snapshot)=>void, getOpts: ()=>{cachedLocation?:string|null, timezone?:string}, intervalMs?:number}} ctx
 */
function startWeatherTicker(ctx) {
  const interval = ctx.intervalMs || DEFAULT_INTERVAL_MS;
  let stopped = false;
  let timer = null;
  function tick() {
    if (stopped || typeof ctx.push !== "function") return;
    try {
      const opts = ctx.getOpts ? ctx.getOpts() || {} : {};
      const snap = captureSnapshot(opts);
      snap.describe = describeCondition(snap.condition);
      ctx.push(snap);
    } catch {
      // fail soft
    }
  }
  // First tick is delayed 5s so the renderer has time to subscribe.
  timer = setTimeout(function loop() {
    tick();
    if (!stopped) timer = setTimeout(loop, interval);
  }, 5000);
  if (timer.unref) timer.unref();
  return function stop() {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };
}

module.exports = {
  captureSnapshot,
  describeCondition,
  startWeatherTicker,
  DEFAULT_INTERVAL_MS,
};
