"use strict";

const { describe, it, beforeEach, after } = require("node:test");
const assert = require("node:assert");
const timer = require("../src/timer");

describe("Pomodoro Timer", () => {
  beforeEach(() => {
    timer.resetAll();
    timer.updateConfig({
      workDurationMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      longBreakInterval: 4,
      autoStartWork: false,
      autoStartBreak: false,
      soundEnabled: true,
    });
  });

  after(() => {
    timer.destroy();
  });

  it("should have correct initial status", () => {
    const status = timer.getStatus();
    assert.strictEqual(status.state, "idle");
    assert.strictEqual(status.remainingSeconds, 25 * 60);
    assert.strictEqual(status.completedCount, 0);
  });

  it("should update config correctly", () => {
    timer.updateConfig({
      workDurationMin: 30,
      shortBreakMin: 10,
    });
    const status = timer.getStatus();
    assert.strictEqual(timer.workDurationMin, 30);
    assert.strictEqual(timer.shortBreakMin, 10);
    assert.strictEqual(status.remainingSeconds, 30 * 60);
  });

  it("should start focusing from idle", () => {
    let stateChanged = null;
    timer.once("state-change", (s) => {
      stateChanged = s;
    });

    timer.start();
    const status = timer.getStatus();
    assert.strictEqual(status.state, "focus");
    assert.strictEqual(stateChanged, "focus");
  });

  it("should tick correctly in focus state", () => {
    timer.start();
    const startSeconds = timer.remainingSeconds;
    
    let tickValue = null;
    timer.once("tick", (s) => {
      tickValue = s;
    });

    timer.tick();
    assert.strictEqual(timer.remainingSeconds, startSeconds - 1);
    assert.strictEqual(tickValue, startSeconds - 1);
  });

  it("should pause and resume", () => {
    timer.start();
    timer.pause();
    assert.strictEqual(timer.state, "paused");
    assert.strictEqual(timer.previousState, "focus");

    timer.start();
    assert.strictEqual(timer.state, "focus");
  });

  it("should skip currently running period", () => {
    timer.start();
    timer.skip();
    assert.strictEqual(timer.state, "paused");
    assert.strictEqual(timer.previousState, "shortBreak");
    assert.strictEqual(timer.remainingSeconds, 5 * 60);
  });

  it("should transition to longBreak after specified interval", () => {
    timer.completedCount = 3;
    timer.start();
    timer.remainingSeconds = 1;
    
    let periodCompleted = null;
    timer.once("period-complete", (s) => {
      periodCompleted = s;
    });

    timer.tick();
    assert.strictEqual(periodCompleted, "focus");
    assert.strictEqual(timer.completedCount, 4);
    assert.strictEqual(timer.previousState, "longBreak");
    assert.strictEqual(timer.remainingSeconds, 15 * 60);
  });

  it("should automatically start next break if configured", () => {
    timer.updateConfig({ autoStartBreak: true });
    timer.start();
    timer.remainingSeconds = 1;
    timer.tick();

    assert.strictEqual(timer.state, "shortBreak");
    assert.ok(timer.timerInterval !== null);
  });

  it("should reset timer to current period start", () => {
    timer.start();
    timer.remainingSeconds = 500;
    timer.reset();
    assert.strictEqual(timer.remainingSeconds, 25 * 60);
    assert.strictEqual(timer.state, "focus");
  });

  it("should destroy timer clean interval", () => {
    timer.start();
    assert.ok(timer.timerInterval !== null);
    timer.destroy();
    assert.ok(timer.timerInterval === null);
  });
});
