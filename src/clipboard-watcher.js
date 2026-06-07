"use strict";

// src/clipboard-watcher.js
// 功能 B: 剪贴板监控
// 监控剪贴板变化，当用户复制代码时触发宠物"搬运"反应。

const runtimeConfig = require("./runtime-config");

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}

function looksLikeCode(text, codeThresholdChars) {
  if (!text || text.length < codeThresholdChars) return false;
  const codePatterns = [
    /[{}();]/g,
    /\bfunction\b|\bconst\b|\blet\b|\bvar\b|\bdef\b|\bclass\b/,
    /^\s{2,}/m,
    /=>/,
  ];
  const matches = codePatterns.filter((p) => p.test(text)).length;
  return matches >= 2;
}

function initClipboardWatcher(ctx) {
  const getClipboardText = ctx.getClipboardText;
  const onClipboardChange = ctx.onClipboardChange;
  const isEnabled = ctx.isEnabled || (() => true);
  const log = ctx.log || (() => {});
  const config = { ...runtimeConfig.clipboard, ...(ctx.config || {}) };

  if (typeof getClipboardText !== "function" || typeof onClipboardChange !== "function") {
    log("[ClipboardWatcher] Missing required ctx methods, skipping init");
    return { stop: () => {} };
  }

  let pollTimer = null;
  let lastHash = null;
  let debounceTimer = null;
  let changeTimestamps = [];

  function processChange(text) {
    const now = Date.now();

    changeTimestamps = changeTimestamps.filter((t) => now - t < config.burstWindowMs);
    changeTimestamps.push(now);

    const isBurst = changeTimestamps.length >= config.burstCount;
    const isCode = looksLikeCode(text, config.codeThresholdChars);
    const isBig = text.length >= config.codeThresholdChars;

    let eventType = "copy";
    if (isBurst) eventType = "burst";
    else if (isCode) eventType = "code";
    else if (isBig) eventType = "big";

    log(`[ClipboardWatcher] change detected type=${eventType} len=${text.length}`);
    onClipboardChange({ text, eventType, isCode, isBig, isBurst });
  }

  function poll() {
    if (!isEnabled()) return;
    let text = "";
    try {
      text = getClipboardText() || "";
    } catch {
      return;
    }
    const hash = hashString(text);
    if (hash === lastHash) return;
    lastHash = hash;

    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      processChange(text);
    }, config.debounceMs);
  }

  function start() {
    if (pollTimer) return;
    log("[ClipboardWatcher] starting poll");
    pollTimer = setInterval(poll, config.pollIntervalMs);
  }

  function stop() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    log("[ClipboardWatcher] stopped");
  }

  start();
  return { stop, poll };
}

module.exports = { initClipboardWatcher };
