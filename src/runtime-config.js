"use strict";

function readNumber(envName, fallback, options = {}) {
  const raw = process.env[envName];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  if (options.integer && !Number.isInteger(value)) return fallback;
  if (options.min !== undefined && value < options.min) return fallback;
  if (options.max !== undefined && value > options.max) return fallback;
  return value;
}

const config = {
  session: {
    maxIdLength: readNumber("CLAWD_SESSION_ID_MAX_LENGTH", 256, {
      integer: true,
      min: 32,
      max: 1024,
    }),
  },
  pet: {
    updateIntervalMs: readNumber("CLAWD_PET_UPDATE_INTERVAL_MS", 15000, {
      integer: true,
      min: 1000,
    }),
    cpuHighThreshold: readNumber("CLAWD_CPU_HIGH_THRESHOLD", 0.85, {
      min: 0,
      max: 1,
    }),
    cpuHintTtlMs: readNumber("CLAWD_CPU_HINT_TTL_MS", 20000, {
      integer: true,
      min: 0,
    }),
    networkHintTtlMs: readNumber("CLAWD_NETWORK_HINT_TTL_MS", 60000, {
      integer: true,
      min: 0,
    }),
    clipboardBurstHintTtlMs: readNumber("CLAWD_CLIPBOARD_BURST_HINT_TTL_MS", 15000, {
      integer: true,
      min: 0,
    }),
    healthSampleIntervalMs: readNumber("CLAWD_HEALTH_SAMPLE_INTERVAL_MS", 5000, {
      integer: true,
      min: 1000,
    }),
    cpuConsecutiveHighLimit: readNumber("CLAWD_CPU_CONSECUTIVE_HIGH_LIMIT", 2, {
      integer: true,
      min: 1,
    }),
    memoryHighThreshold: readNumber("CLAWD_MEMORY_HIGH_THRESHOLD", 0.90, {
      min: 0,
      max: 1,
    }),
    memoryHintTtlMs: readNumber("CLAWD_MEMORY_HINT_TTL_MS", 20000, {
      integer: true,
      min: 0,
    }),
    aiSpeechProbability: readNumber("CLAWD_AI_SPEECH_PROBABILITY", 0.4, {
      min: 0,
      max: 1,
    }),
    aiToolSpeechProbability: readNumber("CLAWD_AI_TOOL_SPEECH_PROBABILITY", 0.4, {
      min: 0,
      max: 1,
    }),
  },
  clipboard: {
    pollIntervalMs: readNumber("CLAWD_CLIPBOARD_POLL_INTERVAL_MS", 2000, {
      integer: true,
      min: 100,
    }),
    debounceMs: readNumber("CLAWD_CLIPBOARD_DEBOUNCE_MS", 500, {
      integer: true,
      min: 0,
    }),
    codeThresholdChars: readNumber("CLAWD_CLIPBOARD_CODE_THRESHOLD_CHARS", 80, {
      integer: true,
      min: 1,
    }),
    burstCount: readNumber("CLAWD_CLIPBOARD_BURST_COUNT", 3, {
      integer: true,
      min: 2,
    }),
    burstWindowMs: readNumber("CLAWD_CLIPBOARD_BURST_WINDOW_MS", 10000, {
      integer: true,
      min: 100,
    }),
  },
  mobilePreview: {
    defaultPort: readNumber("CLAWD_MOBILE_PREVIEW_PORT", 23334, {
      integer: true,
      min: 1,
      max: 65535,
    }),
    portRange: readNumber("CLAWD_MOBILE_PREVIEW_PORT_RANGE", 5, {
      integer: true,
      min: 1,
      max: 100,
    }),
    heartbeatMs: readNumber("CLAWD_MOBILE_HEARTBEAT_MS", 30000, {
      integer: true,
      min: 1000,
    }),
    clientTimeoutMs: readNumber("CLAWD_MOBILE_CLIENT_TIMEOUT_MS", 90000, {
      integer: true,
      min: 1000,
    }),
    rateWindowMs: readNumber("CLAWD_MOBILE_RATE_WINDOW_MS", 60000, {
      integer: true,
      min: 1000,
    }),
    rateMax: readNumber("CLAWD_MOBILE_RATE_MAX", 60, {
      integer: true,
      min: 1,
    }),
    maxClients: readNumber("CLAWD_MOBILE_MAX_CLIENTS", 10, {
      integer: true,
      min: 1,
    }),
  },
};

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

module.exports = deepFreeze(config);
