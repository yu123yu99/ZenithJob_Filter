"use strict";

const runtimeConfig = require("./runtime-config");

const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]+/g;

function normalizeSessionId(value, fallback = "default", options = {}) {
  const maxLength = options.maxLength || runtimeConfig.session.maxIdLength;
  const raw = value === null || value === undefined ? "" : String(value);
  const normalized = raw
    .replace(CONTROL_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  const safe = normalized || fallback;
  return safe.length > maxLength ? safe.slice(0, maxLength) : safe;
}

module.exports = { normalizeSessionId };
