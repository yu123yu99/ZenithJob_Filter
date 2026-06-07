"use strict";

const os = require("node:os");

function captureCpuTimes(cpus) {
  if (!Array.isArray(cpus) || cpus.length === 0) return null;
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    if (!cpu || !cpu.times || typeof cpu.times !== "object") continue;
    const values = Object.values(cpu.times).filter(Number.isFinite);
    if (values.length === 0 || !Number.isFinite(cpu.times.idle)) continue;
    idle += cpu.times.idle;
    total += values.reduce((sum, value) => sum + value, 0);
  }
  return total > 0 ? { idle, total } : null;
}

function calculateCpuUsage(previous, current) {
  if (!previous || !current) return null;
  const totalDelta = current.total - previous.total;
  const idleDelta = current.idle - previous.idle;
  if (!Number.isFinite(totalDelta) || !Number.isFinite(idleDelta) || totalDelta <= 0) {
    return null;
  }
  const usage = 1 - idleDelta / totalDelta;
  if (!Number.isFinite(usage)) return null;
  return Math.min(1, Math.max(0, usage));
}

function createCpuUsageSampler(options = {}) {
  const readCpus = options.readCpus || os.cpus;
  let previous = null;

  return {
    sample() {
      const current = captureCpuTimes(readCpus());
      const usage = calculateCpuUsage(previous, current);
      previous = current;
      return usage;
    },
    reset() {
      previous = null;
    },
  };
}

module.exports = {
  captureCpuTimes,
  calculateCpuUsage,
  createCpuUsageSampler,
};
