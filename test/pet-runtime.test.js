"use strict";

const assert = require("node:assert");
const { describe, it } = require("node:test");
const { createPetRuntime } = require("../src/pet-runtime");

function cpu(idle, user) {
  return { times: { idle, user, sys: 0, nice: 0, irq: 0 } };
}

describe("pet runtime", () => {
  it("uses interval CPU samples, emits only on a high transition, and cleans up", () => {
    const speeches = [];
    const hints = { cpuHigh: false, networkBusy: false, clipboardBurst: false };
    const cpuSamples = [
      [cpu(900, 100)],
      [cpu(910, 190)],
      [cpu(920, 280)],
    ];
    let clipboardStopped = false;
    let unsubscribed = false;
    const clearedTimers = [];
    const intervals = [];

    const virtualPet = {
      initCalls: 0,
      updateCalls: 0,
      init() { this.initCalls++; },
      update() { this.updateCalls++; },
      getSystemHints: () => ({ ...hints }),
      injectSystemHint(type, active) { hints[type] = active; },
      getLogicalStateLines: () => "",
    };
    const settingsController = {
      getSnapshot: () => ({ virtualPetEnabled: true }),
      subscribeKey: () => () => { unsubscribed = true; },
    };
    const runtime = createPetRuntime({
      virtualPet,
      settingsController,
      state: {
        getCurrentState: () => "idle",
        resolveDisplayState: () => "idle",
        applyState() {},
        getSvgOverride() { return null; },
      },
      setState() {},
      sendToRenderer(channel, payload) {
        if (channel === "show-speech") speeches.push(payload);
      },
      sendToHitWin() {},
      translate: () => "CPU high",
      getClipboardText: () => "",
      isOnline: () => true,
      createClipboardWatcher: () => ({
        stop() { clipboardStopped = true; },
      }),
      readCpus: () => cpuSamples.shift(),
      random: () => 0,
      setIntervalFn: (fn, delay) => {
        intervals.push({ fn, delay });
        return `timer-${intervals.length}`;
      },
      clearIntervalFn: (id) => { clearedTimers.push(id); },
      config: {
        updateIntervalMs: 15000,
        cpuHighThreshold: 0.85,
        cpuHintTtlMs: 20000,
        networkHintTtlMs: 60000,
        clipboardBurstHintTtlMs: 15000,
        healthSampleIntervalMs: 5000,
        cpuConsecutiveHighLimit: 1,
      },
    });

    runtime.start();
    
    // Simulate tick runs
    const tickInterval = intervals.find((i) => i.delay === 15000);
    if (tickInterval) {
      tickInterval.fn();
      tickInterval.fn();
      tickInterval.fn();
    }
    
    // Simulate health runs
    const healthInterval = intervals.find((i) => i.delay === 5000);
    if (healthInterval) {
      healthInterval.fn();
      healthInterval.fn();
      healthInterval.fn();
    }

    runtime.stop();

    assert.strictEqual(virtualPet.initCalls, 1);
    assert.strictEqual(virtualPet.updateCalls, 3);
    assert.strictEqual(speeches.length, 1);
    assert.strictEqual(speeches[0].action, "cpuHigh");
    assert.ok(clearedTimers.includes("timer-1"));
    assert.ok(clearedTimers.includes("timer-2"));
    assert.strictEqual(clipboardStopped, true);
    assert.strictEqual(unsubscribed, true);
  });
});
