"use strict";

const assert = require("node:assert");
const { describe, it } = require("node:test");
const {
  captureCpuTimes,
  calculateCpuUsage,
  createCpuUsageSampler,
} = require("../src/system-health-monitor");

function cpu(idle, user, sys = 0, nice = 0, irq = 0) {
  return { times: { idle, user, sys, nice, irq } };
}

describe("system health CPU sampling", () => {
  it("calculates usage from the interval delta instead of lifetime totals", () => {
    const previous = captureCpuTimes([cpu(900, 100)]);
    const current = captureCpuTimes([cpu(910, 190)]);

    assert.strictEqual(calculateCpuUsage(previous, current), 0.9);
  });

  it("returns null for the first sample and then reports interval usage", () => {
    const samples = [
      [cpu(900, 100)],
      [cpu(950, 150)],
      [cpu(960, 240)],
    ];
    const sampler = createCpuUsageSampler({
      readCpus: () => samples.shift(),
    });

    assert.strictEqual(sampler.sample(), null);
    assert.strictEqual(sampler.sample(), 0.5);
    assert.strictEqual(sampler.sample(), 0.9);
  });

  it("rejects empty or non-increasing samples", () => {
    assert.strictEqual(captureCpuTimes([]), null);
    assert.strictEqual(calculateCpuUsage(
      { idle: 10, total: 20 },
      { idle: 10, total: 20 }
    ), null);
  });
});
