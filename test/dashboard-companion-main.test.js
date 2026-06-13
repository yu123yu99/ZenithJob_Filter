"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  buildCompanionSnapshot,
} = require("../src/dashboard-companion-main");

test("buildCompanionSnapshot summarizes pet, focus rhythm, mood, mailbox, and theme", () => {
  const snapshot = buildCompanionSnapshot({
    now: () => new Date("2026-06-08T10:30:00Z"),
    getSettingsSnapshot: () => ({
      virtualPetEnabled: true,
      virtualPetStats: {
        affection: 72.6,
        energy: 58.2,
        hunger: 18.4,
        fatigue: 41.7,
      },
      mailbox: [
        { id: "read-letter", read: true },
        { id: "unread-letter", read: false },
      ],
      moodHistory: {
        "2026-06-08": { mood: "happy", note: "quietly building" },
      },
      pomodoroHistory: {
        "2026-06-08": 3,
      },
      dailyTasks: {
        "2026-06-08": [
          { id: "task-1", text: "Write tests", completed: true },
          { id: "task-2", text: "Implement persistence", completed: false },
        ],
      },
      theme: "cloudling",
      themeVariant: {
        cloudling: "dusk",
      },
    }),
    getPomodoroStatus: () => ({
      state: "focus",
      remainingSeconds: 1420,
      completedCount: 5,
    }),
    getActiveTheme: () => ({
      _id: "cloudling",
      _variantId: "dusk",
      name: "Cloudling",
    }),
    getThemeInfo: () => ({
      managedCodexPet: false,
    }),
  });

  assert.deepStrictEqual(snapshot, {
    status: "ok",
    generatedAt: "2026-06-08T10:30:00.000Z",
    pet: {
      enabled: true,
      affection: 73,
      energy: 58,
      hunger: 18,
      fatigue: 42,
      mood: "happy",
      unreadLetters: 1,
      totalLetters: 2,
    },
    rhythm: {
      state: "focus",
      remainingSeconds: 1420,
      completedCount: 5,
      todayCount: 3,
      todayMood: "happy",
      hasTodayNote: true,
    },
    plan: {
      totalTasks: 2,
      completedTasks: 1,
      completionRate: 50,
    },
    appearance: {
      themeId: "cloudling",
      themeName: "Cloudling",
      variantId: "dusk",
      managedCodexPet: false,
    },
  });
});

test("buildCompanionSnapshot returns safe defaults when dependencies are missing", () => {
  const snapshot = buildCompanionSnapshot({
    now: () => new Date("2026-06-08T00:00:00Z"),
  });

  assert.strictEqual(snapshot.status, "ok");
  assert.deepStrictEqual(snapshot.pet, {
    enabled: false,
    affection: 0,
    energy: 0,
    hunger: 0,
    fatigue: 0,
    mood: "idle",
    unreadLetters: 0,
    totalLetters: 0,
  });
  assert.deepStrictEqual(snapshot.rhythm, {
    state: "idle",
    remainingSeconds: 0,
    completedCount: 0,
    todayCount: 0,
    todayMood: null,
    hasTodayNote: false,
  });
  assert.deepStrictEqual(snapshot.plan, {
    totalTasks: 0,
    completedTasks: 0,
    completionRate: 0,
  });
  assert.deepStrictEqual(snapshot.appearance, {
    themeId: "clawd",
    themeName: "Clawd",
    variantId: "default",
    managedCodexPet: false,
  });
});
