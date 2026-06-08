"use strict";

function numberOrZero(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function nullableString(value) {
  if (value === null || value === undefined) return null;
  const text = String(value);
  return text ? text : null;
}

function readSessionSnapshot(getSessionSnapshot) {
  if (typeof getSessionSnapshot !== "function") {
    return { sessions: [], orderedIds: [] };
  }
  const snapshot = getSessionSnapshot();
  if (!snapshot || typeof snapshot !== "object") {
    return { sessions: [], orderedIds: [] };
  }
  return {
    ...snapshot,
    sessions: Array.isArray(snapshot.sessions) ? snapshot.sessions : [],
    orderedIds: Array.isArray(snapshot.orderedIds) ? snapshot.orderedIds : [],
  };
}

function orderedSessions(snapshot) {
  const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
  const byId = new Map(sessions.map((entry) => [String(entry && entry.id), entry]));
  const ordered = [];
  for (const id of snapshot.orderedIds || []) {
    const entry = byId.get(String(id));
    if (entry) ordered.push(entry);
  }
  for (const entry of sessions) {
    if (!entry || ordered.includes(entry)) continue;
    ordered.push(entry);
  }
  return ordered;
}

function sanitizeLastEvent(lastEvent) {
  if (!lastEvent || typeof lastEvent !== "object") return null;
  return {
    rawEvent: typeof lastEvent.rawEvent === "string" ? lastEvent.rawEvent : null,
    labelKey: typeof lastEvent.labelKey === "string" ? lastEvent.labelKey : null,
    at: numberOrZero(lastEvent.at),
  };
}

function sanitizeSessionEntry(entry) {
  return {
    id: String(entry && entry.id ? entry.id : ""),
    agentId: entry && entry.agentId ? String(entry.agentId) : null,
    displayTitle: entry && entry.displayTitle ? String(entry.displayTitle) : "",
    state: entry && entry.state ? String(entry.state) : "idle",
    badge: entry && entry.badge ? String(entry.badge) : "idle",
    cwd: entry && entry.cwd ? String(entry.cwd) : "",
    updatedAt: numberOrZero(entry && entry.updatedAt),
    canFocus: !!(entry && entry.canFocus === true),
    headless: !!(entry && entry.headless),
    requiresCompletionAck: !!(entry && entry.requiresCompletionAck === true),
    lastEvent: sanitizeLastEvent(entry && entry.lastEvent),
  };
}

function isRunningSession(entry) {
  if (!entry) return false;
  if (entry.badge === "running") return true;
  return entry.state !== "idle" && entry.state !== "sleeping";
}

function summarizeSessions(entries) {
  const summary = {
    total: entries.length,
    running: 0,
    done: 0,
    interrupted: 0,
    idle: 0,
    headless: 0,
    requiresCompletionAck: 0,
  };
  for (const entry of entries) {
    if (isRunningSession(entry)) summary.running++;
    else if (entry.badge === "done") summary.done++;
    else if (entry.badge === "interrupted") summary.interrupted++;
    else summary.idle++;
    if (entry.headless) summary.headless++;
    if (entry.requiresCompletionAck) summary.requiresCompletionAck++;
  }
  return summary;
}

function readPendingPermissions(getPendingPermissions) {
  if (typeof getPendingPermissions !== "function") return [];
  const pending = getPendingPermissions();
  return Array.isArray(pending) ? pending : [];
}

function permissionKind(entry) {
  if (entry && entry.isHardwareBuddyTest) return "hardwareBuddyTest";
  if (entry && entry.isElicitation) return "elicitation";
  if (entry && (entry.isCodexNotify || entry.isKimiNotify)) return "passive";
  if (entry && entry.toolName === "ExitPlanMode") return "passive";
  return "actionable";
}

function normalizePermissionDescriptor(payload) {
  const input = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  return {
    action: input.action === "deny" ? "deny" : (input.action === "allow" ? "allow" : null),
    sessionId: input.sessionId ? String(input.sessionId) : "",
    agentId: nullableString(input.agentId),
    toolName: nullableString(input.toolName),
    createdAt: numberOrZero(input.createdAt),
    kind: input.kind ? String(input.kind) : "",
  };
}

function permissionMatchesDescriptor(entry, descriptor) {
  if (!entry || !descriptor || !descriptor.sessionId) return false;
  return String(entry.sessionId || "") === descriptor.sessionId
    && nullableString(entry.agentId) === descriptor.agentId
    && nullableString(entry.toolName) === descriptor.toolName
    && numberOrZero(entry.createdAt) === descriptor.createdAt;
}

function sanitizePermissionEntry(entry) {
  return {
    sessionId: entry && entry.sessionId ? String(entry.sessionId) : "",
    agentId: entry && entry.agentId ? String(entry.agentId) : null,
    toolName: entry && entry.toolName ? String(entry.toolName) : null,
    createdAt: numberOrZero(entry && entry.createdAt),
    kind: permissionKind(entry),
  };
}

function resolveSettingsPendingPermission(options = {}, payload) {
  const descriptor = normalizePermissionDescriptor(payload);
  if (!descriptor.action) {
    return {
      status: "error",
      code: "invalid_action",
      message: "Pending approval action must be allow or deny",
    };
  }
  if (!descriptor.sessionId) {
    return {
      status: "error",
      code: "invalid_descriptor",
      message: "Pending approval descriptor must include a sessionId",
    };
  }
  if (typeof options.resolvePermissionEntry !== "function") {
    return {
      status: "error",
      code: "unavailable",
      message: "Pending approval resolution is unavailable",
    };
  }
  const entries = readPendingPermissions(options.getPendingPermissions);
  const entry = entries.find((candidate) => permissionMatchesDescriptor(candidate, descriptor));
  if (!entry) {
    return {
      status: "missing",
      code: "not_found",
      message: "Pending approval was not found",
    };
  }
  if (permissionKind(entry) !== "actionable" || descriptor.kind !== "actionable") {
    return {
      status: "error",
      code: "not_actionable",
      message: "Only actionable pending approvals can be resolved from Settings",
    };
  }
  options.resolvePermissionEntry(entry, descriptor.action, descriptor.action === "deny" ? "Denied from Settings Activity" : undefined);
  return {
    status: "ok",
    action: descriptor.action,
    sessionId: descriptor.sessionId,
    agentId: descriptor.agentId,
    toolName: descriptor.toolName,
  };
}

function summarizePermissions(entries) {
  const summary = {
    total: entries.length,
    actionable: 0,
    passive: 0,
    hardwareBuddyTest: 0,
    elicitation: 0,
  };
  for (const entry of entries) {
    if (entry.kind === "actionable") summary.actionable++;
    else if (entry.kind === "hardwareBuddyTest") summary.hardwareBuddyTest++;
    else if (entry.kind === "elicitation") summary.elicitation++;
    else summary.passive++;
  }
  return summary;
}

function buildSettingsActivitySnapshot(options = {}) {
  const sessionSnapshot = readSessionSnapshot(options.getSessionSnapshot);
  const sessionEntries = orderedSessions(sessionSnapshot).map(sanitizeSessionEntry);
  const permissionEntries = readPendingPermissions(options.getPendingPermissions).map(sanitizePermissionEntry);
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  return {
    status: "ok",
    generatedAt: numberOrZero(now()),
    sessions: {
      summary: summarizeSessions(sessionEntries),
      entries: sessionEntries,
    },
    pendingPermissions: {
      summary: summarizePermissions(permissionEntries),
      entries: permissionEntries,
    },
  };
}

module.exports = {
  buildSettingsActivitySnapshot,
  resolveSettingsPendingPermission,
  __test: {
    normalizePermissionDescriptor,
    permissionKind,
    permissionMatchesDescriptor,
    resolveSettingsPendingPermission,
    sanitizePermissionEntry,
    sanitizeSessionEntry,
    summarizePermissions,
    summarizeSessions,
  },
};
