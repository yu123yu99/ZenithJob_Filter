"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  normalizeDailyTasks,
  summarizeTasksForDate,
} = require("../src/dashboard-tasks");

test("normalizeDailyTasks keeps valid dated task lists and sanitizes task fields", () => {
  const normalized = normalizeDailyTasks({
    "2026-06-08": [
      {
        id: " task-1 ",
        text: " Ship the companion center ",
        completed: true,
        createdAt: 100,
        completedAt: 200,
        ignored: "drop",
      },
      { id: "", text: "missing id", completed: false },
      { id: "task-2", text: "   ", completed: false },
      {
        id: "task-3",
        text: "a".repeat(120),
        completed: false,
        createdAt: "bad",
        completedAt: -1,
      },
    ],
    "bad-date": [
      { id: "task-4", text: "ignored bad date", completed: false },
    ],
  });

  assert.deepStrictEqual(normalized, {
    "2026-06-08": [
      {
        id: "task-1",
        text: "Ship the companion center",
        completed: true,
        createdAt: 100,
        completedAt: 200,
      },
      {
        id: "task-3",
        text: "a".repeat(100),
        completed: false,
        createdAt: null,
        completedAt: null,
      },
    ],
  });
});

test("summarizeTasksForDate derives today plan progress", () => {
  const dailyTasks = normalizeDailyTasks({
    "2026-06-08": [
      { id: "task-1", text: "Write tests", completed: true },
      { id: "task-2", text: "Implement persistence", completed: false },
    ],
  });

  assert.deepStrictEqual(summarizeTasksForDate(dailyTasks, "2026-06-08"), {
    totalTasks: 2,
    completedTasks: 1,
    completionRate: 50,
  });
  assert.deepStrictEqual(summarizeTasksForDate(dailyTasks, "2026-06-09"), {
    totalTasks: 0,
    completedTasks: 0,
    completionRate: 0,
  });
});
