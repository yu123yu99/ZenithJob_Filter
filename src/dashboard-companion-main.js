"use strict";

const { summarizeTasksForDate } = require("./dashboard-tasks");

function isObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function asFiniteNumber(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function percent(value, fallback = 0) {
  const rounded = Math.round(asFiniteNumber(value, fallback));
  return Math.max(0, Math.min(100, rounded));
}

function dateKeyFromNow(now) {
  const date = now instanceof Date ? now : new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isoFromNow(now) {
  const date = now instanceof Date ? now : new Date(now);
  return Number.isFinite(date.getTime()) ? date.toISOString() : new Date(0).toISOString();
}

function readTodayMood(moodHistory, todayKey) {
  const today = isObject(moodHistory) ? moodHistory[todayKey] : null;
  if (typeof today === "string") {
    return { mood: today || null, hasNote: false };
  }
  if (!isObject(today)) {
    return { mood: null, hasNote: false };
  }
  return {
    mood: typeof today.mood === "string" && today.mood ? today.mood : null,
    hasNote: typeof today.note === "string" && today.note.trim().length > 0,
  };
}

function readMailbox(settings) {
  const mailbox = Array.isArray(settings.mailbox) ? settings.mailbox : [];
  const unreadLetters = mailbox.filter((item) => item && item.read !== true).length;
  return {
    unreadLetters,
    totalLetters: mailbox.length,
  };
}

function readPet(settings, todayMood) {
  const enabled = !!settings.virtualPetEnabled;
  const stats = isObject(settings.virtualPetStats) ? settings.virtualPetStats : {};
  const hunger = percent(stats.hunger);
  const fatigue = percent(stats.fatigue);
  const explicitEnergy = Number.isFinite(stats.energy) ? stats.energy : null;
  const derivedEnergy = enabled ? Math.max(0, 100 - Math.max(hunger, fatigue)) : 0;
  const mailbox = readMailbox(settings);

  return {
    enabled,
    affection: enabled ? percent(stats.affection) : 0,
    energy: enabled ? percent(explicitEnergy == null ? derivedEnergy : explicitEnergy) : 0,
    hunger: enabled ? hunger : 0,
    fatigue: enabled ? fatigue : 0,
    mood: todayMood || (enabled ? "steady" : "idle"),
    unreadLetters: mailbox.unreadLetters,
    totalLetters: mailbox.totalLetters,
  };
}

function readRhythm(settings, pomodoroStatus, todayKey, todayMood) {
  const status = isObject(pomodoroStatus) ? pomodoroStatus : {};
  const pomodoroHistory = isObject(settings.pomodoroHistory) ? settings.pomodoroHistory : {};
  return {
    state: typeof status.state === "string" && status.state ? status.state : "idle",
    remainingSeconds: Math.max(0, Math.floor(asFiniteNumber(status.remainingSeconds))),
    completedCount: Math.max(0, Math.floor(asFiniteNumber(status.completedCount))),
    todayCount: Math.max(0, Math.floor(asFiniteNumber(pomodoroHistory[todayKey]))),
    todayMood: todayMood || null,
    hasTodayNote: false,
  };
}

function themeNameFromId(themeId) {
  if (!themeId) return "Clawd";
  return themeId
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || themeId;
}

function readAppearance(settings, activeTheme, getThemeInfo) {
  const theme = isObject(activeTheme) ? activeTheme : {};
  const themeId = (typeof theme._id === "string" && theme._id)
    || (typeof settings.theme === "string" && settings.theme)
    || "clawd";
  const variantMap = isObject(settings.themeVariant) ? settings.themeVariant : {};
  const variantId = (typeof theme._variantId === "string" && theme._variantId)
    || (typeof variantMap[themeId] === "string" && variantMap[themeId])
    || "default";
  const themeInfo = typeof getThemeInfo === "function" ? getThemeInfo(themeId) : null;

  return {
    themeId,
    themeName: (typeof theme.name === "string" && theme.name)
      || (typeof theme.displayName === "string" && theme.displayName)
      || themeNameFromId(themeId),
    variantId,
    managedCodexPet: !!(themeInfo && themeInfo.managedCodexPet),
  };
}

function buildCompanionSnapshot(options = {}) {
  const nowProvider = typeof options.now === "function" ? options.now : () => new Date();
  const now = nowProvider();
  const todayKey = dateKeyFromNow(now);
  const settings = typeof options.getSettingsSnapshot === "function"
    ? options.getSettingsSnapshot() || {}
    : {};
  const pomodoroStatus = typeof options.getPomodoroStatus === "function"
    ? options.getPomodoroStatus() || {}
    : {};
  const activeTheme = typeof options.getActiveTheme === "function"
    ? options.getActiveTheme()
    : null;
  const todayMood = readTodayMood(settings.moodHistory, todayKey);
  const rhythm = readRhythm(settings, pomodoroStatus, todayKey, todayMood.mood);
  rhythm.hasTodayNote = todayMood.hasNote;

  return {
    status: "ok",
    generatedAt: isoFromNow(now),
    pet: readPet(settings, todayMood.mood),
    rhythm,
    plan: summarizeTasksForDate(settings.dailyTasks, todayKey),
    appearance: readAppearance(settings, activeTheme, options.getThemeInfo),
  };
}

module.exports = {
  buildCompanionSnapshot,
};
