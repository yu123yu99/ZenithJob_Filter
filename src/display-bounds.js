/**
 * display-bounds.js — Multi-display geometry helpers.
 *
 * Electron's `screen` API gives us absolute coordinates that span all
 * displays. The pet must stay inside a "visible" work area even when
 * monitors are rearranged (sleep/wake, dock connect).
 *
 * Functions:
 *   - getDisplaySnapshots(): {id, bounds, workArea, scaleFactor, primary}
 *   - petStaysInside(rect, targetDisplayId): clamp + sanity-check the
 *     pet to the chosen display.
 *   - chooseHomeDisplay(displays): heuristic for first launch when the
 *     user hasn't picked a preference — primary, then largest.
 *
 * Designed to coexist with the existing work-area.js helpers; this
 * module focuses on cross-display placement, not edge-of-taskbar detection.
 */

const { screen } = require("electron");

function getDisplaySnapshots() {
  if (!screen || typeof screen.getAllDisplays !== "function") return [];
  return screen.getAllDisplays().map((d) => ({
    id: d.id,
    bounds: { ...d.bounds },
    workArea: { ...d.workArea },
    scaleFactor: d.scaleFactor || 1,
    primary: !!d.primary,
    internal: !!d.internal,
    label: d.label || null,
  }));
}

/**
 * Clamp a window rectangle so that it stays entirely inside the
 * configured display. Falls back to the display that overlaps the most
 * if the preferred display is missing.
 */
function petStaysInside(rect, displays, preferredId) {
  if (!displays || !displays.length) return rect;
  const target = displays.find((d) => d.id === preferredId)
    || displays.find((d) => overlaps(d.workArea, rect))
    || displays[0];
  if (!target) return rect;

  const wa = target.workArea || target.bounds;
  const width = Math.max(1, Math.min(rect.width || 0, wa.width));
  const height = Math.max(1, Math.min(rect.height || 0, wa.height));
  const maxX = wa.x + Math.max(0, wa.width - width);
  const maxY = wa.y + Math.max(0, wa.height - height);
  return {
    x: clamp(rect.x, wa.x, maxX),
    y: clamp(rect.y, wa.y, maxY),
    width, height,
    displayId: target.id,
  };
}

function overlaps(area, rect) {
  if (!area || !rect) return false;
  const ax1 = area.x, ay1 = area.y;
  const ax2 = area.x + area.width;
  const ay2 = area.y + area.height;
  const bx1 = rect.x, by1 = rect.y;
  const bx2 = rect.x + rect.width;
  const by2 = rect.y + rect.height;
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

function clamp(v, min, max) {
  if (min > max) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Choose a display for first launch:
 *   1. The primary display, if present.
 *   2. Otherwise, the one with the largest area.
 */
function chooseHomeDisplay(displays) {
  if (!displays || !displays.length) return null;
  const primary = displays.find((d) => d.primary);
  if (primary) return primary;
  return displays.reduce((a, b) => areaOf(a.bounds) >= areaOf(b.bounds) ? a : b);
}

function areaOf(b) { return (b.width || 0) * (b.height || 0); }

/**
 * Watch for display-changed / metric-changed events and rebroadcast.
 * Listeners receive (eventName, displays).
 */
function watchDisplays(handler) {
  if (!screen) return () => {};
  const events = ["display-added", "display-removed", "display-metrics-changed"];
  const listener = () => handler(events, getDisplaySnapshots());
  events.forEach((e) => screen.on(e, listener));
  return () => {
    events.forEach((e) => screen.removeListener(e, listener));
  };
}

module.exports = {
  getDisplaySnapshots,
  petStaysInside,
  chooseHomeDisplay,
  watchDisplays,
  overlaps,
};
