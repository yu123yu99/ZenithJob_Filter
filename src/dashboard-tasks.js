"use strict";

const TASK_TEXT_MAX_LENGTH = 100;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isDateKey(value) {
  return typeof value === "string" && DATE_KEY_RE.test(value);
}

function getDateKey(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeTimestamp(value) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function normalizeTask(task) {
  if (!isObject(task)) return null;
  const id = typeof task.id === "string" || typeof task.id === "number"
    ? String(task.id).trim()
    : "";
  const text = typeof task.text === "string"
    ? task.text.trim().slice(0, TASK_TEXT_MAX_LENGTH)
    : "";
  if (!id || !text) return null;
  return {
    id,
    text,
    completed: task.completed === true,
    createdAt: normalizeTimestamp(task.createdAt),
    completedAt: normalizeTimestamp(task.completedAt),
  };
}

function normalizeTaskList(value) {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeTask).filter(Boolean);
}

function normalizeDailyTasks(value) {
  if (!isObject(value)) return {};
  const out = {};
  for (const [date, tasks] of Object.entries(value)) {
    if (!isDateKey(date)) continue;
    const normalizedTasks = normalizeTaskList(tasks);
    if (normalizedTasks.length) out[date] = normalizedTasks;
  }
  return out;
}

function summarizeTasksForDate(dailyTasks, date) {
  const tasks = isObject(dailyTasks) && Array.isArray(dailyTasks[date])
    ? dailyTasks[date]
    : [];
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((task) => task && task.completed === true).length;
  return {
    totalTasks,
    completedTasks,
    completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
  };
}

module.exports = {
  TASK_TEXT_MAX_LENGTH,
  isDateKey,
  getDateKey,
  normalizeDailyTasks,
  normalizeTaskList,
  summarizeTasksForDate,
};
