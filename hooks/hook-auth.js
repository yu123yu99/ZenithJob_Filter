"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const HOOK_AUTH_HEADER = "x-clawd-hook-token";
const HOOK_AUTH_QUERY_PARAM = "clawd_token";
const HOOK_AUTH_TOKEN_PATH = path.join(os.homedir(), ".clawd", "hook-token");
const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

function normalizeHookAuthToken(value) {
  if (typeof value !== "string") return null;
  const token = value.trim();
  return TOKEN_PATTERN.test(token) ? token.toLowerCase() : null;
}

function readHookAuthToken(tokenPath = HOOK_AUTH_TOKEN_PATH, options = {}) {
  const fsImpl = options.fs || fs;
  try {
    return normalizeHookAuthToken(fsImpl.readFileSync(tokenPath, "utf8"));
  } catch {
    return null;
  }
}

function ensureHookAuthToken(options = {}) {
  const tokenPath = options.tokenPath || HOOK_AUTH_TOKEN_PATH;
  const fsImpl = options.fs || fs;
  const randomBytes = options.randomBytes || crypto.randomBytes;
  const existing = readHookAuthToken(tokenPath, { fs: fsImpl });
  if (existing) {
    try { fsImpl.chmodSync(tokenPath, 0o600); } catch {}
    return existing;
  }

  const token = normalizeHookAuthToken(randomBytes(32).toString("hex"));
  if (!token) return null;

  try {
    fsImpl.mkdirSync(path.dirname(tokenPath), { recursive: true, mode: 0o700 });
    fsImpl.writeFileSync(tokenPath, `${token}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    try { fsImpl.chmodSync(tokenPath, 0o600); } catch {}
    return token;
  } catch (err) {
    if (err && err.code === "EEXIST") {
      return readHookAuthToken(tokenPath, { fs: fsImpl });
    }
    return null;
  }
}

function readRequestHeader(req, name) {
  const value = req && req.headers && req.headers[name];
  if (Array.isArray(value)) return value.length === 1 ? value[0] : null;
  return typeof value === "string" ? value : null;
}

function readRequestQueryToken(req) {
  try {
    const parsed = new URL((req && req.url) || "/", "http://127.0.0.1");
    const values = parsed.searchParams.getAll(HOOK_AUTH_QUERY_PARAM);
    return values.length === 1 ? values[0] : null;
  } catch {
    return null;
  }
}

function isHookRequestAuthorized(req, expectedToken) {
  const expected = normalizeHookAuthToken(expectedToken);
  if (!expected) return false;

  const credentials = [
    readRequestHeader(req, HOOK_AUTH_HEADER),
    readRequestQueryToken(req),
  ].filter((value) => value != null);
  if (credentials.length !== 1) return false;

  const supplied = normalizeHookAuthToken(credentials[0]);
  if (!supplied) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(expected, "hex"));
}

function buildHookAuthHeaders(authToken) {
  const token = normalizeHookAuthToken(authToken);
  return token ? { [HOOK_AUTH_HEADER]: token } : {};
}

module.exports = {
  HOOK_AUTH_HEADER,
  HOOK_AUTH_QUERY_PARAM,
  HOOK_AUTH_TOKEN_PATH,
  buildHookAuthHeaders,
  ensureHookAuthToken,
  isHookRequestAuthorized,
  normalizeHookAuthToken,
  readHookAuthToken,
};
