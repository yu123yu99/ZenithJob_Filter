"use strict";

// Mock electron before loading modules
const Module = require("module");
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "electron") {
    return {
      BrowserWindow: {
        getAllWindows: () => []
      }
    };
  }
  return originalRequire.apply(this, arguments);
};

const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("events");
const initPomodoroManager = require("../src/pomodoro-manager");

// Mock PomodoroTimer
class MockPomodoroTimer extends EventEmitter {
  constructor() {
    super();
    this.state = "idle";
    this.remainingSeconds = 1500;
    this.completedCount = 0;
  }
  init(stateCtx, prefs) {}
  updateConfig(prefs) {}
  getStatus() {
    return {
      state: this.state,
      remainingSeconds: this.remainingSeconds,
      completedCount: this.completedCount,
    };
  }
}

// Mock ActivityMonitor
class MockActivityMonitor {
  init(stateCtx, timer, prefs) {}
  updateConfig(prefs) {}
}

test("Pomodoro Auto DND on focus state change", () => {
  const timer = new MockPomodoroTimer();
  const monitor = new MockActivityMonitor();
  
  let currentPrefs = {
    enabled: true,
    dndDuringFocus: true,
  };

  const subscribers = {};
  const mockSettingsController = {
    get: (key) => {
      if (key === "pomodoro") return currentPrefs;
      return {};
    },
    subscribeKey: (key, cb) => {
      subscribers[key] = cb;
    },
    getSnapshot: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {},
    })
  };

  const mockStateCtx = {
    doNotDisturb: false
  };

  let dndEnabledCalls = 0;
  let dndDisabledCalls = 0;
  let petPomodoroState = null;

  const mockCtx = {
    ipcMain: {
      handle: () => {}
    },
    pomodoroTimer: timer,
    pomodoroActivityMonitor: monitor,
    _stateCtx: mockStateCtx,
    _settingsController: mockSettingsController,
    translate: () => "",
    playSound: () => {},
    flashTaskbar: () => {},
    virtualPet: {
      setPomodoroState: (s) => {
        petPomodoroState = s;
      }
    },
    updateSession: () => {},
    sendToRenderer: () => {},
    sessions: new Map(),
    enableDoNotDisturb: () => {
      dndEnabledCalls++;
      mockStateCtx.doNotDisturb = true;
    },
    disableDoNotDisturb: () => {
      dndDisabledCalls++;
      mockStateCtx.doNotDisturb = false;
    }
  };

  // Initialize Pomodoro Manager
  initPomodoroManager(mockCtx);

  // 1. Transition to 'focus' - should trigger enableDoNotDisturb
  timer.state = "focus";
  timer.emit("state-change", "focus");
  assert.strictEqual(dndEnabledCalls, 1);
  assert.strictEqual(dndDisabledCalls, 0);
  assert.strictEqual(mockStateCtx.doNotDisturb, true);
  assert.strictEqual(petPomodoroState, "focus");

  // 2. Transition to 'shortBreak' - should trigger disableDoNotDisturb (since DND was auto enabled)
  timer.state = "shortBreak";
  timer.emit("state-change", "shortBreak");
  assert.strictEqual(dndEnabledCalls, 1);
  assert.strictEqual(dndDisabledCalls, 1);
  assert.strictEqual(mockStateCtx.doNotDisturb, false);
  assert.strictEqual(petPomodoroState, "shortBreak");

  // 3. User manually toggled DND first, then transitions to focus - should not re-trigger DND
  mockStateCtx.doNotDisturb = true;
  timer.state = "focus";
  timer.emit("state-change", "focus");
  assert.strictEqual(dndEnabledCalls, 1); // Remains 1, because stateCtx.doNotDisturb was already true

  // 4. Change setting mid-focus to disable dndDuringFocus - should restore DND immediately
  // Reset for test
  mockStateCtx.doNotDisturb = false;
  dndEnabledCalls = 0;
  dndDisabledCalls = 0;
  
  // Transition to focus (auto DND triggers)
  timer.state = "focus";
  timer.emit("state-change", "focus");
  assert.strictEqual(dndEnabledCalls, 1);
  assert.strictEqual(mockStateCtx.doNotDisturb, true);

  // Turn off dndDuringFocus via config change callback
  currentPrefs = {
    enabled: true,
    dndDuringFocus: false
  };
  if (subscribers["pomodoro"]) {
    subscribers["pomodoro"](currentPrefs);
  }
  assert.strictEqual(dndDisabledCalls, 1);
  assert.strictEqual(mockStateCtx.doNotDisturb, false);
});

test("ActivityMonitor break activeness warning", () => {
  const monitor = require("../src/activity-monitor");
  const timer = new MockPomodoroTimer();
  
  let speechSent = null;
  const mockCtx = {
    translate: (k) => k === "pomodoroBreakActiveWarningSpeech" ? "REST_ALERT" : "",
    sendToRenderer: (channel, data) => {
      if (channel === "show-speech") speechSent = data;
    }
  };

  monitor.init(mockCtx, timer, {
    activityMonitorEnabled: true,
    activityIdleTimeoutMs: 300000
  });

  // 1. In focus state, record activity should not increment count
  timer.state = "focus";
  monitor.recordActivity();
  assert.strictEqual(monitor._breakActivityCount, 0);

  // 2. In break state, record activity should increment count
  timer.state = "shortBreak";
  
  // Since we rate-limit warning at 30 seconds and count increments at 2-second spacing:
  monitor._lastBreakWarningAt = 0;
  monitor._breakActivityCount = 0;
  monitor._lastBreakActivityAt = 0;
  
  // First trigger
  monitor.recordActivity();
  assert.strictEqual(monitor._breakActivityCount, 1);
  assert.ok(speechSent === null);

  // Subsequent trigger (less than 2s elapsed, should not increment)
  monitor.recordActivity();
  assert.strictEqual(monitor._breakActivityCount, 1);

  // Fake time elapsed by modifying _lastBreakActivityAt
  monitor._lastBreakActivityAt = Date.now() - 3000;
  monitor.recordActivity();
  assert.strictEqual(monitor._breakActivityCount, 2);

  // Trigger 3 more times with time intervals fake-advanced
  monitor._lastBreakActivityAt = Date.now() - 3000;
  monitor.recordActivity();
  monitor._lastBreakActivityAt = Date.now() - 3000;
  monitor.recordActivity();
  monitor._lastBreakActivityAt = Date.now() - 3000;
  
  speechSent = null;
  monitor.recordActivity(); // 5th trigger

  assert.strictEqual(monitor._breakActivityCount, 0); // resets
  assert.ok(speechSent !== null);
  assert.strictEqual(speechSent.text, "REST_ALERT");
  assert.strictEqual(speechSent.action, "annoyed");

  // Clean up monitor
  monitor.destroy();
});

test("Pomodoro Sedentary Inactivity Warning on focus tick", () => {
  const timer = new MockPomodoroTimer();
  const monitor = new MockActivityMonitor();
  
  let sedentaryIntervalMin = 2; // 2 minutes (120 seconds)
  let currentPrefs = {
    enabled: true,
    dndDuringFocus: false,
  };

  let sedentaryWarningSentMin = null;
  const mockVirtualPet = {
    setPomodoroState: () => {},
    sendSedentaryWarning: (min) => {
      sedentaryWarningSentMin = min;
    }
  };

  const mockSettingsController = {
    get: (key) => {
      if (key === "pomodoro") return currentPrefs;
      return {};
    },
    subscribeKey: () => {},
    getSnapshot: () => ({
      virtualPetEnabled: true,
      pomodoro: currentPrefs,
      virtualPetConfig: {
        sedentaryReminderEnabled: true,
        sedentaryReminderIntervalMin: sedentaryIntervalMin,
      }
    })
  };

  const mockCtx = {
    ipcMain: {
      handle: () => {}
    },
    pomodoroTimer: timer,
    pomodoroActivityMonitor: monitor,
    _stateCtx: { doNotDisturb: false },
    _settingsController: mockSettingsController,
    translate: () => "",
    playSound: () => {},
    flashTaskbar: () => {},
    virtualPet: mockVirtualPet,
    updateSession: () => {},
    sendToRenderer: () => {},
    sessions: new Map(),
  };

  initPomodoroManager(mockCtx);

  // 1. In focus state and user is not away, ticks should accumulate time
  timer.state = "focus";
  monitor.isAway = false;

  // Tick 119 times - should not trigger warning
  for (let i = 0; i < 119; i++) {
    timer.emit("tick", 1500 - i);
  }
  assert.strictEqual(sedentaryWarningSentMin, null);

  // Tick the 120th time - should trigger warning
  timer.emit("tick", 1380);
  assert.strictEqual(sedentaryWarningSentMin, 2);

  // 2. Transition to non-focus state (e.g. shortBreak) should reset the count
  sedentaryWarningSentMin = null;
  timer.state = "shortBreak";
  timer.emit("state-change", "shortBreak");

  // Tick 120 times in break - should not trigger warning
  for (let i = 0; i < 120; i++) {
    timer.emit("tick", 300 - i);
  }
  assert.strictEqual(sedentaryWarningSentMin, null);

  // 3. Back to focus, tick 60 times, then user is away, tick 60 times - should not trigger
  timer.state = "focus";
  timer.emit("state-change", "focus");
  
  for (let i = 0; i < 60; i++) {
    timer.emit("tick", 1500 - i);
  }
  
  // Set away
  monitor.isAway = true;
  for (let i = 0; i < 60; i++) {
    timer.emit("tick", 1440 - i);
  }
  assert.strictEqual(sedentaryWarningSentMin, null);
});
