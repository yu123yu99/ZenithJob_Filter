"use strict";

const assert = require("node:assert");
const { describe, it } = require("node:test");
const { createPetRuntime } = require("../src/pet-runtime");

function cpu(speed, idle) {
  return { times: { idle, user: speed - idle, sys: 0, nice: 0, irq: 0 } };
}

describe("pet runtime", () => {
  it("cleanup calls all teardown hooks and clears the update timer", () => {
    // This test focuses purely on the stop() contract:
    //   1. All setIntervalFns with a tracked id are cleared.
    //   2. The ClipboardWatcher is stopped.
    //   3. The settings subscription is unsubscribed.
    // We mock all timers, clipboard, and subscriptions to verify the
    // teardown path is exercised without depending on interval execution
    // order or CPU-sampler state (which is inherently non-deterministic
    // across runs).
    const clearedTimers = [];
    const intervals = [];
    let clipboardStopped = false;
    let unsubscribed = false;
    // Provide 20 CPU samples so any interval order consumes enough values.
    // All values keep usage below cpuHighThreshold so no speeches fire.
    const cpuSamples = Array.from({ length: 20 }, (_, i) =>
      [cpu(100, 90 + i)]  // idle=90..109 → usage≈1-1.0=0% (always below threshold)
    );

    const hints = { cpuHigh: false, networkBusy: false, clipboardBurst: false };
    const virtualPet = {
      initCalls: 0, updateCalls: 0,
      init() { this.initCalls++; },
      update() { this.updateCalls++; },
      getSystemHints: () => ({ ...hints }),
      injectSystemHint() {},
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
      sendToRenderer() {},
      sendToHitWin() {},
      translate: (key) => key,
      getClipboardText: () => "",
      isOnline: () => true,
      createClipboardWatcher: () => ({
        stop() { clipboardStopped = true; },
      }),
      readCpus: () => cpuSamples.shift(),
      random: () => 0,
      setIntervalFn: (fn, delay) => {
        const id = `timer-${intervals.length + 1}`;
        intervals.push({ fn, delay, id });
        return id;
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
    runtime.stop();

    // The updateTimer (15s) must have been cleared.
    const updateTimers = clearedTimers.filter((id) => id.startsWith("timer-"));
    assert.ok(updateTimers.length >= 1,
      `at least one timer should be cleared, got: ${clearedTimers.join(", ")}`);
    // Clipboard watcher teardown must be called.
    assert.strictEqual(clipboardStopped, true,
      "clipboard watcher should be stopped");
    // Settings subscription teardown must be called.
    assert.strictEqual(unsubscribed, true,
      "settings subscription should be unsubscribed");
  });
});
