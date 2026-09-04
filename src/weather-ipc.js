/**
 * weather-ipc.js — IPC handlers for the weather chip + Doctor panel
 * weather card.
 *
 * Kept separate from doctor-ipc.js so the two concerns stay isolated.
 * Both modules register against the same `ipcMain` reference in main.js
 * and live in the same main process.
 */

const weather = require("./weather");
const { captureSnapshot, describeCondition } = require("./weather-bridge");

/**
 * Register handlers on the given ipcMain. Both handlers are read-only —
 * the location cache is mutated through the settings flow which already
 * owns its own IPC.
 *
 * @param {Electron.IpcMain} ipcMain
 * @param {() => any} getSettingsSnapshot
 */
function registerWeatherIpc(ipcMain, getSettingsSnapshot) {
  ipcMain.handle("weather:get-snapshot", async () => {
    try {
      const snap = captureSnapshot({
        cachedLocation: weather.getCachedLocation(),
        timezone: (typeof getSettingsSnapshot === "function"
          ? getSettingsSnapshot()
          : null)?.timezone || "system",
      });
      snap.describe = describeCondition(snap.condition);
      return { ok: true, snapshot: snap };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });

  ipcMain.handle("weather:clear-location", async () => {
    try {
      const removed = weather.clearCachedLocation();
      return { ok: true, removed };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
}

module.exports = {
  registerWeatherIpc,
};
