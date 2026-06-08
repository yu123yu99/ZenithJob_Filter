"use strict";

(function initSettingsTabActivity(root) {
  let helpers = null;
  let ops = null;
  let lastSnapshot = null;
  let currentMount = null;
  let filterRefs = null;
  let filters = null;
  let selectedSessionId = null;

  function t(key) {
    return helpers.t(key);
  }

  function showToast(message, options) {
    if (ops && typeof ops.showToast === "function") {
      ops.showToast(message, options);
    }
  }

  function requireSettingsApi(methodName) {
    if (!root.settingsAPI || typeof root.settingsAPI[methodName] !== "function") {
      throw new Error(t("activityActionUnavailable"));
    }
    return root.settingsAPI[methodName];
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function replace(template, values) {
    let text = String(template || "");
    for (const key of Object.keys(values)) {
      text = text.replace(`{${key}}`, String(values[key]));
    }
    return text;
  }

  function formatTime(value) {
    const n = number(value);
    if (!n) return "-";
    try {
      return new Date(n).toLocaleString();
    } catch {
      return "-";
    }
  }

  function setButtonBusy(button, busy, busyLabel, idleLabel) {
    if (!button) return;
    button.disabled = !!busy;
    button.textContent = busy ? busyLabel : idleLabel;
  }

  function clear(parent) {
    if (parent) parent.innerHTML = "";
  }

  function resetFilters() {
    filters = {
      query: "",
      agent: "",
      status: "all",
      grouped: false,
    };
  }

  function normalizeText(value) {
    return String(value || "").trim().toLowerCase();
  }

  function sessionMatchesStatus(entry) {
    const status = filters && filters.status ? filters.status : "all";
    if (status === "all") return true;
    if (status === "pending") return false;
    if (status === "running") return entry.badge === "running" || (entry.state !== "idle" && entry.state !== "sleeping");
    if (status === "done") return entry.badge === "done";
    if (status === "interrupted") return entry.badge === "interrupted";
    if (status === "idle") {
      if (entry.badge === "done" || entry.badge === "interrupted" || entry.badge === "running") return false;
      return entry.badge === "idle" || entry.state === "idle" || entry.state === "sleeping";
    }
    return true;
  }

  function permissionMatchesStatus() {
    const status = filters && filters.status ? filters.status : "all";
    return status === "all" || status === "pending";
  }

  function entryMatchesAgent(entry) {
    if (!filters || !filters.agent) return true;
    return String(entry && entry.agentId || "") === filters.agent;
  }

  function matchesQuery(values) {
    const query = normalizeText(filters && filters.query);
    if (!query) return true;
    return values.some((value) => normalizeText(value).includes(query));
  }

  function filterSessionEntries(entries) {
    return entries.filter((entry) =>
      entryMatchesAgent(entry)
      && sessionMatchesStatus(entry)
      && matchesQuery([
        entry.id,
        entry.agentId,
        entry.displayTitle,
        entry.state,
        entry.badge,
        entry.cwd,
        entry.lastEvent && entry.lastEvent.rawEvent,
      ])
    );
  }

  function filterPermissionEntries(entries) {
    return entries.filter((entry) =>
      entryMatchesAgent(entry)
      && permissionMatchesStatus(entry)
      && matchesQuery([
        entry.sessionId,
        entry.agentId,
        entry.toolName,
        entry.kind,
      ])
    );
  }

  function createToolbarButton(labelKey, onClick, className) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className || "soft-btn";
    button.textContent = t(labelKey);
    button.addEventListener("click", () => {
      void onClick(button);
    });
    return button;
  }

  function createOption(value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
  }

  function renderSelectLabel(labelKey, select) {
    const label = document.createElement("label");
    label.className = "activity-filter-label";
    const text = document.createElement("span");
    text.textContent = t(labelKey);
    label.appendChild(text);
    label.appendChild(select);
    return label;
  }

  function getSessionTitle(entry) {
    return (entry && (entry.displayTitle || entry.id)) || "-";
  }

  function getSessionEntries(snapshot) {
    return snapshot && snapshot.sessions && Array.isArray(snapshot.sessions.entries)
      ? snapshot.sessions.entries
      : [];
  }

  function getPermissionEntries(snapshot) {
    return snapshot && snapshot.pendingPermissions && Array.isArray(snapshot.pendingPermissions.entries)
      ? snapshot.pendingPermissions.entries
      : [];
  }

  function rerenderCurrentSnapshot() {
    if (lastSnapshot && currentMount) renderActivitySnapshot(currentMount, lastSnapshot);
  }

  function createFilterControls() {
    const wrap = document.createElement("div");
    wrap.className = "activity-filter-bar";

    const search = document.createElement("input");
    search.type = "search";
    search.className = "activity-filter-search";
    search.placeholder = t("activitySearchPlaceholder");
    search.value = filters.query;
    search.addEventListener("input", () => {
      filters.query = search.value || "";
      rerenderCurrentSnapshot();
    });
    wrap.appendChild(search);

    const agentSelect = document.createElement("select");
    agentSelect.className = "activity-filter-agent-select";
    agentSelect.addEventListener("change", () => {
      filters.agent = agentSelect.value || "";
      rerenderCurrentSnapshot();
    });
    wrap.appendChild(renderSelectLabel("activityFilterAgent", agentSelect));

    const statusSelect = document.createElement("select");
    statusSelect.className = "activity-filter-status-select";
    for (const option of [
      ["all", "activityFilterAllStatuses"],
      ["running", "activityFilterRunning"],
      ["done", "activityFilterDone"],
      ["interrupted", "activityFilterInterrupted"],
      ["idle", "activityFilterIdle"],
      ["pending", "activityFilterPending"],
    ]) {
      statusSelect.appendChild(createOption(option[0], t(option[1])));
    }
    statusSelect.value = filters.status;
    statusSelect.addEventListener("change", () => {
      filters.status = statusSelect.value || "all";
      rerenderCurrentSnapshot();
    });
    wrap.appendChild(renderSelectLabel("activityFilterStatus", statusSelect));

    const groupLabel = document.createElement("label");
    groupLabel.className = "activity-filter-check";
    const groupToggle = document.createElement("input");
    groupToggle.type = "checkbox";
    groupToggle.className = "activity-filter-group-checkbox";
    groupToggle.checked = !!filters.grouped;
    groupToggle.addEventListener("change", () => {
      filters.grouped = groupToggle.checked === true;
      rerenderCurrentSnapshot();
    });
    const groupText = document.createElement("span");
    groupText.textContent = t("activityFilterGrouped");
    groupLabel.appendChild(groupToggle);
    groupLabel.appendChild(groupText);
    wrap.appendChild(groupLabel);

    filterRefs = {
      search,
      agentSelect,
      statusSelect,
      groupToggle,
    };
    return wrap;
  }

  function collectAgentIds(snapshot) {
    const ids = new Set();
    const sessions = snapshot && snapshot.sessions && Array.isArray(snapshot.sessions.entries)
      ? snapshot.sessions.entries
      : [];
    const pending = snapshot && snapshot.pendingPermissions && Array.isArray(snapshot.pendingPermissions.entries)
      ? snapshot.pendingPermissions.entries
      : [];
    for (const entry of [...sessions, ...pending]) {
      if (entry && entry.agentId) ids.add(String(entry.agentId));
    }
    return [...ids].sort((a, b) => a.localeCompare(b));
  }

  function updateAgentFilterOptions(snapshot) {
    if (!filterRefs || !filterRefs.agentSelect) return;
    const select = filterRefs.agentSelect;
    const current = filters.agent;
    select.innerHTML = "";
    select.appendChild(createOption("", t("activityFilterAllAgents")));
    for (const agentId of collectAgentIds(snapshot)) {
      select.appendChild(createOption(agentId, agentId));
    }
    select.value = collectAgentIds(snapshot).includes(current) ? current : "";
    filters.agent = select.value || "";
  }

  function createSummaryCard(labelKey, value, detail) {
    const card = document.createElement("div");
    card.className = "activity-summary-card";
    const label = document.createElement("div");
    label.className = "activity-summary-label";
    label.textContent = t(labelKey);
    const count = document.createElement("div");
    count.className = "activity-summary-value";
    count.textContent = String(number(value));
    card.appendChild(label);
    card.appendChild(count);
    if (detail) {
      const hint = document.createElement("div");
      hint.className = "activity-summary-detail";
      hint.textContent = detail;
      card.appendChild(hint);
    }
    return card;
  }

  function createMeta(labelKey, value) {
    const item = document.createElement("div");
    item.className = "activity-meta";
    const label = document.createElement("span");
    label.className = "activity-meta-label";
    label.textContent = t(labelKey);
    const text = document.createElement("span");
    text.className = "activity-meta-value";
    text.textContent = value || "-";
    item.appendChild(label);
    item.appendChild(text);
    return item;
  }

  function ensureActionOk(result, fallbackKey) {
    if (!result || result.status === "ok" || result.status === "noop") {
      return result || { status: "ok" };
    }
    throw new Error((result && (result.message || result.reason)) || t(fallbackKey));
  }

  async function runSessionAction(button, idleLabel, action, successKey) {
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      await action();
      showToast(t(successKey));
      if (currentMount) {
        const result = await requireSettingsApi("getActivitySnapshot")();
        if (result && result.status === "ok") renderActivitySnapshot(currentMount, result);
      }
    } catch (err) {
      showToast((err && err.message) || t("activityLoadFailed"), { error: true, ttl: 6000 });
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  function createSessionActionButton(labelKey, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "soft-btn activity-card-btn";
    button.textContent = t(labelKey);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      void onClick(button);
    });
    return button;
  }

  function buildPermissionDescriptor(entry, action) {
    return {
      action,
      sessionId: entry && entry.sessionId ? String(entry.sessionId) : "",
      agentId: entry && entry.agentId ? String(entry.agentId) : null,
      toolName: entry && entry.toolName ? String(entry.toolName) : null,
      createdAt: number(entry && entry.createdAt),
      kind: entry && entry.kind ? String(entry.kind) : "",
    };
  }

  async function runPermissionAction(button, entry, action, successKey) {
    const idleLabel = button ? button.textContent : "";
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      ensureActionOk(
        await requireSettingsApi("resolvePendingPermission")(buildPermissionDescriptor(entry, action)),
        "activityLoadFailed"
      );
      showToast(t(successKey));
      if (currentMount) {
        const result = await requireSettingsApi("getActivitySnapshot")();
        if (result && result.status === "ok") renderActivitySnapshot(currentMount, result);
      }
    } catch (err) {
      showToast((err && err.message) || t("activityLoadFailed"), { error: true, ttl: 6000 });
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  function createPermissionActionButton(labelKey, entry, action, successKey) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `soft-btn activity-card-btn activity-permission-${action}`;
    button.textContent = t(labelKey);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      void runPermissionAction(button, entry, action, successKey);
    });
    return button;
  }

  function renderPermissionActions(parent, entry) {
    if (!entry || entry.kind !== "actionable") return;
    const actions = document.createElement("div");
    actions.className = "activity-card-actions activity-permission-actions";
    actions.appendChild(createPermissionActionButton("activityAllowApproval", entry, "allow", "activityApprovalAllowed"));
    actions.appendChild(createPermissionActionButton("activityDenyApproval", entry, "deny", "activityApprovalDenied"));
    parent.appendChild(actions);
  }

  function renderSessionActions(card, entry) {
    if (!entry || !entry.id) return;
    const actions = document.createElement("div");
    actions.className = "activity-card-actions";
    if (entry.canFocus) {
      actions.appendChild(createSessionActionButton("activityFocusSession", (button) =>
        runSessionAction(button, t("activityFocusSession"), async () => {
          await requireSettingsApi("focusSession")(entry.id);
        }, "activitySessionFocused")
      ));
    }
    if (entry.requiresCompletionAck) {
      actions.appendChild(createSessionActionButton("activityMarkRead", (button) =>
        runSessionAction(button, t("activityMarkRead"), async () => {
          ensureActionOk(await requireSettingsApi("ackCompletion")(entry.id), "activityLoadFailed");
        }, "activityCompletionAcked")
      ));
    }
    actions.appendChild(createSessionActionButton("activityHideSession", (button) =>
      runSessionAction(button, t("activityHideSession"), async () => {
        ensureActionOk(await requireSettingsApi("hideSession")(entry.id), "activityLoadFailed");
      }, "activitySessionHidden")
    ));
    if (actions.children.length) card.appendChild(actions);
  }

  function selectSessionDetails(entry) {
    if (!entry || !entry.id) return;
    selectedSessionId = entry.id;
    rerenderCurrentSnapshot();
  }

  function renderSessionCard(entry) {
    const card = document.createElement("div");
    card.className = "activity-session-card";
    if (entry && entry.id) {
      card.classList.add("activity-card-clickable");
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `${t("activityDetailsOpenHint")}: ${getSessionTitle(entry)}`);
      card.addEventListener("click", () => selectSessionDetails(entry));
      card.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        selectSessionDetails(entry);
      });
    }
    const header = document.createElement("div");
    header.className = "activity-card-header";
    const title = document.createElement("div");
    title.className = "activity-card-title";
    title.textContent = entry.displayTitle || entry.id || "-";
    const badge = document.createElement("div");
    badge.className = `activity-badge activity-badge-${entry.badge || "idle"}`;
    badge.textContent = entry.badge || "idle";
    header.appendChild(title);
    header.appendChild(badge);
    card.appendChild(header);

    const meta = document.createElement("div");
    meta.className = "activity-meta-grid";
    meta.appendChild(createMeta("activityAgent", entry.agentId || "-"));
    meta.appendChild(createMeta("activityState", entry.state || "-"));
    meta.appendChild(createMeta("activityBadge", entry.badge || "-"));
    meta.appendChild(createMeta("activityLastEvent", entry.lastEvent && entry.lastEvent.rawEvent));
    if (entry.cwd) meta.appendChild(createMeta("activityCwd", entry.cwd));
    card.appendChild(meta);
    renderSessionActions(card, entry);
    return card;
  }

  function renderDetailsTimeline(parent, entry) {
    const timeline = document.createElement("div");
    timeline.className = "activity-details-timeline";
    timeline.appendChild(createMeta("activityLastEvent", entry.lastEvent && entry.lastEvent.rawEvent));
    timeline.appendChild(createMeta("activityUpdatedAt", formatTime(entry.updatedAt)));
    parent.appendChild(timeline);
  }

  function renderRelatedPermission(parent, entry) {
    const item = document.createElement("div");
    item.className = "activity-details-permission";
    const title = document.createElement("div");
    title.className = "activity-card-title";
    title.textContent = entry.toolName || entry.kind || "-";
    item.appendChild(title);
    const meta = document.createElement("div");
    meta.className = "activity-meta-grid";
    meta.appendChild(createMeta("activityAgent", entry.agentId || "-"));
    meta.appendChild(createMeta("activityTool", entry.toolName || "-"));
    meta.appendChild(createMeta("activityKind", entry.kind || "-"));
    meta.appendChild(createMeta("activityCreatedAt", formatTime(entry.createdAt)));
    item.appendChild(meta);
    renderPermissionActions(item, entry);
    parent.appendChild(item);
  }

  function renderSessionDetails(parent, entry, pendingEntries) {
    if (!entry || !entry.id) return;
    const panel = document.createElement("section");
    panel.className = "activity-details-panel";

    const header = document.createElement("div");
    header.className = "activity-details-header";
    const heading = document.createElement("div");
    heading.className = "activity-details-heading";
    heading.textContent = t("activityDetailsTitle");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "soft-btn activity-details-close";
    close.textContent = t("activityDetailsClose");
    close.addEventListener("click", () => {
      selectedSessionId = null;
      rerenderCurrentSnapshot();
    });
    header.appendChild(heading);
    header.appendChild(close);
    panel.appendChild(header);

    const titleRow = document.createElement("div");
    titleRow.className = "activity-details-title-row";
    const title = document.createElement("div");
    title.className = "activity-details-title";
    title.textContent = getSessionTitle(entry);
    const badge = document.createElement("div");
    badge.className = `activity-badge activity-badge-${entry.badge || "idle"}`;
    badge.textContent = entry.badge || "idle";
    titleRow.appendChild(title);
    titleRow.appendChild(badge);
    panel.appendChild(titleRow);

    const meta = document.createElement("div");
    meta.className = "activity-meta-grid activity-details-meta";
    meta.appendChild(createMeta("activityAgent", entry.agentId || "-"));
    meta.appendChild(createMeta("activityState", entry.state || "-"));
    meta.appendChild(createMeta("activityBadge", entry.badge || "-"));
    if (entry.cwd) meta.appendChild(createMeta("activityCwd", entry.cwd));
    panel.appendChild(meta);

    const timelineTitle = document.createElement("div");
    timelineTitle.className = "activity-details-section-title";
    timelineTitle.textContent = t("activityDetailsTimeline");
    panel.appendChild(timelineTitle);
    renderDetailsTimeline(panel, entry);

    const related = pendingEntries.filter((pending) => pending && pending.sessionId === entry.id);
    const pendingTitle = document.createElement("div");
    pendingTitle.className = "activity-details-section-title";
    pendingTitle.textContent = t("activityDetailsPending");
    panel.appendChild(pendingTitle);
    const pendingList = document.createElement("div");
    pendingList.className = "activity-details-permissions";
    if (related.length) {
      for (const pending of related) renderRelatedPermission(pendingList, pending);
    } else {
      renderEmpty(pendingList, "activityDetailsNoPending");
    }
    panel.appendChild(pendingList);

    renderSessionActions(panel, entry);
    parent.appendChild(panel);
  }

  function renderPermissionCard(entry) {
    const card = document.createElement("div");
    card.className = "activity-permission-card";
    const header = document.createElement("div");
    header.className = "activity-card-header";
    const title = document.createElement("div");
    title.className = "activity-card-title";
    title.textContent = entry.toolName || entry.kind || "-";
    const badge = document.createElement("div");
    badge.className = `activity-badge activity-badge-${entry.kind || "passive"}`;
    badge.textContent = entry.kind || "-";
    header.appendChild(title);
    header.appendChild(badge);
    card.appendChild(header);

    const meta = document.createElement("div");
    meta.className = "activity-meta-grid";
    meta.appendChild(createMeta("activityAgent", entry.agentId || "-"));
    meta.appendChild(createMeta("activityTool", entry.toolName || "-"));
    meta.appendChild(createMeta("activityKind", entry.kind || "-"));
    meta.appendChild(createMeta("activityState", entry.sessionId || "-"));
    card.appendChild(meta);
    renderPermissionActions(card, entry);
    return card;
  }

  function renderEmpty(parent, key) {
    const empty = document.createElement("div");
    empty.className = "activity-empty";
    empty.textContent = t(key);
    parent.appendChild(empty);
  }

  function agentGroupKey(entry) {
    return (entry && entry.agentId) || t("activityGroupUnknownAgent");
  }

  function appendGroup(parent, agentId, entries, renderCard) {
    const group = document.createElement("div");
    group.className = "activity-group";
    const title = document.createElement("div");
    title.className = "activity-group-title";
    title.textContent = agentId || t("activityGroupUnknownAgent");
    const count = document.createElement("span");
    count.className = "activity-group-count";
    count.textContent = String(entries.length);
    const header = document.createElement("div");
    header.className = "activity-group-header";
    header.appendChild(title);
    header.appendChild(count);
    group.appendChild(header);
    const cards = document.createElement("div");
    cards.className = "activity-group-cards";
    for (const entry of entries) cards.appendChild(renderCard(entry || {}));
    group.appendChild(cards);
    parent.appendChild(group);
  }

  function appendEntryCards(parent, entries, renderCard, emptyKey) {
    if (!entries.length) {
      renderEmpty(parent, emptyKey);
      return;
    }
    if (!filters || filters.grouped !== true) {
      for (const entry of entries) parent.appendChild(renderCard(entry || {}));
      return;
    }
    const grouped = new Map();
    for (const entry of entries) {
      const key = agentGroupKey(entry);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(entry);
    }
    for (const [agentId, groupedEntries] of grouped) {
      appendGroup(parent, agentId, groupedEntries, renderCard);
    }
  }

  function renderActivitySnapshot(parent, snapshot) {
    clear(parent);
    lastSnapshot = snapshot;
    updateAgentFilterOptions(snapshot);
    const sessions = snapshot.sessions || {};
    const sessionSummary = sessions.summary || {};
    const pending = snapshot.pendingPermissions || {};
    const pendingSummary = pending.summary || {};
    const sessionEntries = getSessionEntries(snapshot);
    const permissionEntries = getPermissionEntries(snapshot);
    const selectedSession = sessionEntries.find((entry) => entry && entry.id === selectedSessionId);
    if (selectedSessionId && !selectedSession) selectedSessionId = null;

    const generated = document.createElement("div");
    generated.className = "activity-generated";
    generated.textContent = replace(t("activitySummaryGeneratedAt"), { time: formatTime(snapshot.generatedAt) });
    parent.appendChild(generated);

    const summaryGrid = document.createElement("div");
    summaryGrid.className = "activity-summary-grid";
    summaryGrid.appendChild(createSummaryCard("activitySummarySessions", sessionSummary.total));
    summaryGrid.appendChild(createSummaryCard("activitySummaryRunning", sessionSummary.running));
    summaryGrid.appendChild(createSummaryCard("activitySummaryPending", pendingSummary.actionable));
    summaryGrid.appendChild(createSummaryCard("activitySummaryUnreadDone", sessionSummary.requiresCompletionAck));
    parent.appendChild(summaryGrid);

    if (selectedSession) renderSessionDetails(parent, selectedSession, permissionEntries);

    const sessionSection = document.createElement("section");
    sessionSection.className = "section activity-section";
    const sessionTitle = document.createElement("div");
    sessionTitle.className = "section-title";
    sessionTitle.textContent = t("activitySessionsSection");
    sessionSection.appendChild(sessionTitle);
    const sessionList = document.createElement("div");
    sessionList.className = "activity-list";
    appendEntryCards(sessionList, filterSessionEntries(sessionEntries), renderSessionCard, "activityNoSessions");
    sessionSection.appendChild(sessionList);
    parent.appendChild(sessionSection);

    const pendingSection = document.createElement("section");
    pendingSection.className = "section activity-section";
    const pendingTitle = document.createElement("div");
    pendingTitle.className = "section-title";
    pendingTitle.textContent = t("activityPendingSection");
    pendingSection.appendChild(pendingTitle);
    const pendingList = document.createElement("div");
    pendingList.className = "activity-list";
    appendEntryCards(pendingList, filterPermissionEntries(permissionEntries), renderPermissionCard, "activityNoPending");
    pendingSection.appendChild(pendingList);
    parent.appendChild(pendingSection);
  }

  async function refreshActivity(button) {
    const idleLabel = t("activityRefresh");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      const result = await requireSettingsApi("getActivitySnapshot")();
      if (!result || result.status !== "ok") {
        throw new Error((result && (result.message || result.reason)) || t("activityLoadFailed"));
      }
      renderActivitySnapshot(currentMount, result);
    } catch (err) {
      clear(currentMount);
      renderEmpty(currentMount, (err && err.message) || "activityLoadFailed");
      showToast((err && err.message) || t("activityLoadFailed"), { error: true, ttl: 6000 });
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  function buildSummaryText(snapshot) {
    const sessionSummary = snapshot && snapshot.sessions && snapshot.sessions.summary
      ? snapshot.sessions.summary
      : {};
    const pendingSummary = snapshot && snapshot.pendingPermissions && snapshot.pendingPermissions.summary
      ? snapshot.pendingPermissions.summary
      : {};
    const entries = snapshot && snapshot.sessions && Array.isArray(snapshot.sessions.entries)
      ? snapshot.sessions.entries
      : [];
    const lines = [
      t("activitySummaryTextHeader"),
      replace(t("activitySummaryGeneratedAt"), { time: formatTime(snapshot && snapshot.generatedAt) }),
      replace(t("activitySummaryTextSessions"), {
        total: number(sessionSummary.total),
        running: number(sessionSummary.running),
        done: number(sessionSummary.done),
        interrupted: number(sessionSummary.interrupted),
      }),
      replace(t("activitySummaryTextPending"), {
        actionable: number(pendingSummary.actionable),
        total: number(pendingSummary.total),
      }),
    ];
    for (const entry of entries) {
      lines.push(`- ${entry.displayTitle || entry.id || "-"} [${entry.agentId || "-"}] ${entry.badge || "-"}/${entry.state || "-"}`);
    }
    return lines.join("\n");
  }

  async function copySummary(button) {
    const idleLabel = t("activityCopySummary");
    setButtonBusy(button, true, t("toolsWorking"), idleLabel);
    try {
      const clipboard = root.navigator && root.navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error(t("activityActionUnavailable"));
      }
      if (!lastSnapshot) {
        const result = await requireSettingsApi("getActivitySnapshot")();
        if (!result || result.status !== "ok") throw new Error(t("activityLoadFailed"));
        lastSnapshot = result;
      }
      await clipboard.writeText(buildSummaryText(lastSnapshot));
      showToast(t("activitySummaryCopied"));
    } catch (err) {
      showToast((err && err.message) || t("activityLoadFailed"), { error: true, ttl: 6000 });
    } finally {
      setButtonBusy(button, false, t("toolsWorking"), idleLabel);
    }
  }

  function openDashboard() {
    try {
      requireSettingsApi("openDashboard")();
    } catch (err) {
      showToast((err && err.message) || t("activityActionUnavailable"), { error: true, ttl: 6000 });
    }
  }

  function render(parent, core) {
    helpers = core.helpers;
    ops = core.ops;
    lastSnapshot = null;
    filterRefs = null;
    selectedSessionId = null;
    resetFilters();

    const h1 = document.createElement("h1");
    h1.textContent = t("activityTitle");
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("activitySubtitle");
    parent.appendChild(subtitle);

    const toolbar = document.createElement("div");
    toolbar.className = "activity-toolbar";
    const refreshButton = createToolbarButton("activityRefresh", refreshActivity, "soft-btn accent");
    toolbar.appendChild(refreshButton);
    toolbar.appendChild(createToolbarButton("activityCopySummary", copySummary));
    toolbar.appendChild(createToolbarButton("activityOpenDashboard", openDashboard));
    parent.appendChild(toolbar);

    parent.appendChild(createFilterControls());

    currentMount = document.createElement("div");
    currentMount.className = "activity-mount";
    renderEmpty(currentMount, "activityLoading");
    parent.appendChild(currentMount);
    void refreshActivity(refreshButton);
  }

  function init(core) {
    core.tabs["activity"] = { render };
  }

  root.ClawdSettingsTabActivity = { init };
})(globalThis);
