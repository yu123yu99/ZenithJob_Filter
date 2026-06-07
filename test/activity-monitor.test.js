"use strict";

const { describe, it, beforeEach, after } = require("node:test");
const assert = require("node:assert");
const monitor = require("../src/activity-monitor");
const timer = require("../src/timer");

describe("Activity Monitor", () => {
  let mockCtx;
  let notificationTriggered = false;
  let resumeSent = false;

  beforeEach(() => {
    notificationTriggered = false;
    resumeSent = false;

    mockCtx = {
      sendToRenderer(msg) {
        if (msg === "pomodoro-activity-resume") {
          resumeSent = true;
        }
      },
      showSystemNotification(title, text) {
        notificationTriggered = true;
      },
      translate(key) {
        return key;
      },
    };

    timer.resetAll();
    timer.updateConfig({
      workDurationMin: 25,
      shortBreakMin: 5,
    });

    monitor.destroy();
    monitor.isAway = false;
    monitor.enabled = true;
    monitor.idleTimeoutMs = 1000;
  });

  after(() => {
    monitor.destroy();
  });

  it("should initialize and respect configuration", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: false,
      activityIdleTimeoutMs: 5000,
      activityCheckIntervalMs: 2000,
    });
    assert.strictEqual(monitor.enabled, false);
    assert.strictEqual(monitor.idleTimeoutMs, 5000);
    assert.strictEqual(monitor.activityCheckIntervalMs, 2000);
    assert.strictEqual(monitor.isAway, false);
  });

  it("should not pause timer if active and within timeout", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: true,
      activityIdleTimeoutMs: 10000,
    });
    timer.start();
    
    monitor.checkActivity();
    assert.strictEqual(monitor.isAway, false);
    assert.strictEqual(timer.state, "focus");
    assert.strictEqual(notificationTriggered, false);
  });

  it("should pause timer and send notification on idle timeout", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: true,
      activityIdleTimeoutMs: 10,
    });
    timer.start();

    monitor.lastActivityAt = Date.now() - 50;

    monitor.checkActivity();
    assert.strictEqual(monitor.isAway, true);
    assert.strictEqual(timer.state, "paused");
    assert.strictEqual(notificationTriggered, true);
  });

  it("should automatically resume timer when activity is recorded after away", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: true,
      activityIdleTimeoutMs: 10,
    });
    timer.start();

    monitor.lastActivityAt = Date.now() - 50;
    monitor.checkActivity();
    assert.strictEqual(monitor.isAway, true);
    assert.strictEqual(timer.state, "paused");

    monitor.recordActivity();
    assert.strictEqual(monitor.isAway, false);
    assert.strictEqual(timer.state, "focus");
    assert.strictEqual(resumeSent, true);
  });

  it("should not trigger away if monitor is disabled", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: false,
      activityIdleTimeoutMs: 10,
    });
    timer.start();

    monitor.lastActivityAt = Date.now() - 50;
    monitor.checkActivity();
    assert.strictEqual(monitor.isAway, false);
    assert.strictEqual(timer.state, "focus");
  });

  it("should not trigger away if timer is not in focus state", () => {
    monitor.init(mockCtx, timer, {
      activityMonitorEnabled: true,
      activityIdleTimeoutMs: 10,
    });
    monitor.lastActivityAt = Date.now() - 50;
    monitor.checkActivity();
    assert.strictEqual(monitor.isAway, false);
    assert.strictEqual(timer.state, "idle");
  });
});
