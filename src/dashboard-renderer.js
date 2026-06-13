"use strict";

const AGENT_LABELS = {
  "claude-code": "Claude Code",
  codex: "Codex",
  "copilot-cli": "Copilot",
  "cursor-agent": "Cursor Agent",
  "gemini-cli": "Gemini",
  "antigravity-cli": "Antigravity",
  "kiro-cli": "Kiro",
  "kimi-cli": "Kimi",
  opencode: "opencode",
  codebuddy: "CodeBuddy",
  pi: "Pi",
  openclaw: "OpenClaw",
};

let snapshot = { sessions: [], groups: [], orderedIds: [] };
let i18nPayload = { lang: "en", translations: {} };
let activeEdit = null;
let companionSnapshot = null;

const titleEl = document.getElementById("title");
const countEl = document.getElementById("count");
const contentEl = document.getElementById("content");

function t(key) {
  const dict = i18nPayload && i18nPayload.translations ? i18nPayload.translations : {};
  return dict[key] || key;
}

function setTextById(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text == null ? "" : String(text);
}

function setMeterById(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  const number = Number.isFinite(value) ? value : 0;
  el.style.width = `${Math.max(0, Math.min(100, Math.round(number)))}%`;
}

function formatPercent(value) {
  const number = Number.isFinite(value) ? value : 0;
  return `${Math.max(0, Math.min(100, Math.round(number)))}%`;
}

function formatCompanionTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(safeSeconds / 60).toString().padStart(2, "0");
  const remainder = (safeSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function companionStateLabel(state) {
  const key = {
    focus: "dashboardCompanionStateFocus",
    paused: "dashboardCompanionStatePaused",
    shortBreak: "dashboardCompanionStateShortBreak",
    longBreak: "dashboardCompanionStateLongBreak",
    idle: "dashboardCompanionStateIdle",
  }[state] || "dashboardCompanionStateIdle";
  return t(key);
}

function companionMoodLabel(mood) {
  const key = {
    happy: "dashboardCompanionMoodHappy",
    neutral: "dashboardCompanionMoodNeutral",
    sad: "dashboardCompanionMoodSad",
  }[mood] || "dashboardCompanionMoodNone";
  return t(key);
}

function renderCompanionSnapshot(nextSnapshot) {
  companionSnapshot = nextSnapshot || companionSnapshot || {};
  const pet = companionSnapshot.pet || {};
  const rhythm = companionSnapshot.rhythm || {};
  const plan = companionSnapshot.plan || {};
  const appearance = companionSnapshot.appearance || {};

  setTextById("companion-center-title", t("dashboardCompanionTitle"));
  setTextById("companion-center-subtitle", t("dashboardCompanionSubtitle"));
  setTextById("companion-pet-title", t("dashboardCompanionPetTitle"));
  setTextById("companion-rhythm-title", t("dashboardCompanionRhythmTitle"));
  setTextById("companion-appearance-title", t("dashboardCompanionAppearanceTitle"));

  const petPrimary = pet.enabled
    ? `${t("dashboardCompanionAffection")}: ${formatPercent(pet.affection)}`
    : t("dashboardCompanionPetDisabled");
  const petMail = `${t("dashboardCompanionUnreadLetters")}: ${pet.unreadLetters || 0}/${pet.totalLetters || 0}`;
  setTextById("companion-pet-primary", petPrimary);
  setTextById("companion-pet-meta", `${t("dashboardCompanionEnergy")}: ${formatPercent(pet.energy)} | ${petMail}`);
  setTextById("companion-pet-hunger", `${t("dashboardCompanionHunger")}: ${formatPercent(pet.hunger)}`);
  setTextById("companion-pet-fatigue", `${t("dashboardCompanionFatigue")}: ${formatPercent(pet.fatigue)}`);
  setMeterById("companion-pet-meter", pet.enabled ? pet.affection : 0);

  const rhythmState = companionStateLabel(rhythm.state);
  setTextById("companion-rhythm-primary", `${rhythmState} | ${formatCompanionTime(rhythm.remainingSeconds)}`);
  setTextById("companion-rhythm-meta", `${t("dashboardCompanionCompleted")}: ${rhythm.completedCount || 0}`);
  setTextById(
    "companion-rhythm-today",
    `${t("dashboardCompanionToday")}: ${rhythm.todayCount || 0} | ${t("dashboardCompanionTasks")}: ${plan.completedTasks || 0}/${plan.totalTasks || 0}`
  );
  setTextById("companion-rhythm-mood", `${t("dashboardCompanionMood")}: ${companionMoodLabel(rhythm.todayMood)}`);
  setMeterById(
    "companion-rhythm-meter",
    plan.totalTasks > 0 ? plan.completionRate : Math.min(100, (rhythm.todayCount || 0) * 25)
  );

  const themeName = appearance.themeName || appearance.themeId || "Clawd";
  const variantId = appearance.variantId || "default";
  setTextById("companion-appearance-primary", themeName);
  setTextById("companion-appearance-meta", `${t("dashboardCompanionVariant")}: ${variantId}`);
  setTextById("companion-appearance-theme", appearance.themeId || "clawd");
  setTextById(
    "companion-appearance-managed",
    appearance.managedCodexPet ? t("dashboardCompanionManagedTheme") : t("dashboardCompanionLocalTheme")
  );
}

function updateCompanionRhythmFromStatus(status) {
  if (!companionSnapshot || !status) return;
  companionSnapshot = {
    ...companionSnapshot,
    rhythm: {
      ...(companionSnapshot.rhythm || {}),
      state: status.state,
      remainingSeconds: status.remainingSeconds,
      completedCount: status.completedCount,
    },
  };
  renderCompanionSnapshot(companionSnapshot);
}

async function syncCompanionCenter() {
  if (!window.dashboardAPI || typeof window.dashboardAPI.getCompanionSnapshot !== "function") return;
  try {
    renderCompanionSnapshot(await window.dashboardAPI.getCompanionSnapshot());
  } catch (err) {
    console.warn("sync companion center failed:", err);
    renderCompanionSnapshot(companionSnapshot);
  }
}

function formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 5) return t("sessionJustNow");
  if (sec < 60) return t("sessionHudElapsedSec").replace("{n}", sec);
  const min = Math.floor(sec / 60);
  if (min < 60) return t("sessionMinAgo").replace("{n}", min);
  const hr = Math.floor(min / 60);
  return t("sessionHrAgo").replace("{n}", hr);
}

function badgeLabel(badge) {
  const key = {
    running: "sessionBadgeRunning",
    done: "sessionBadgeDone",
    interrupted: "sessionBadgeInterrupted",
    idle: "sessionBadgeIdle",
  }[badge] || "sessionBadgeIdle";
  return t(key);
}

function agentLabel(agentId) {
  return AGENT_LABELS[agentId] || agentId || t("dashboardUnknownAgent");
}

function agentFallback(agentId) {
  const label = agentLabel(agentId).trim();
  return label ? label.slice(0, 2).toUpperCase() : "?";
}

function createText(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text || "";
  return el;
}

function sessionTitleText(session) {
  return session.displayTitle || session.sessionTitle || session.id || "";
}

function snapshotHasSession(currentSnapshot, sessionId) {
  const sessions = Array.isArray(currentSnapshot && currentSnapshot.sessions)
    ? currentSnapshot.sessions
    : [];
  return sessions.some((session) => session && session.id === sessionId);
}

function beginTitleEdit(session) {
  if (!session || !session.id) return;
  activeEdit = {
    sessionId: session.id,
    agentId: session.agentId || null,
    host: session.host || null,
    cwd: session.cwd || "",
    initialDraft: sessionTitleText(session),
    draft: sessionTitleText(session),
    committing: false,
  };
  render({ force: true });
}

function cancelTitleEdit() {
  if (!activeEdit) return;
  activeEdit = null;
  render({ force: true });
}

async function commitTitleEdit() {
  if (!activeEdit || activeEdit.committing) return;
  const edit = activeEdit;
  if (edit.draft === edit.initialDraft) {
    activeEdit = null;
    render({ force: true });
    return;
  }
  edit.committing = true;
  try {
    const result = await window.dashboardAPI.setSessionAlias({
      host: edit.host,
      agentId: edit.agentId,
      sessionId: edit.sessionId,
      cwd: edit.cwd,
      alias: edit.draft,
    });
    if (!result || result.status !== "ok") {
      edit.committing = false;
      console.warn("session alias update failed:", result && result.message);
      render({ force: true });
      return;
    }
    if (activeEdit === edit) activeEdit = null;
    render({ force: true });
  } catch (err) {
    if (activeEdit === edit) {
      edit.committing = false;
      render({ force: true });
    }
    console.warn("session alias update threw:", err);
  }
}

function createTitle(session) {
  const text = sessionTitleText(session);
  if (activeEdit && activeEdit.sessionId === session.id) {
    const input = document.createElement("input");
    input.className = "session-title-input";
    input.type = "text";
    input.value = activeEdit.draft;
    input.addEventListener("input", () => {
      if (activeEdit && activeEdit.sessionId === session.id) {
        activeEdit.draft = input.value;
      }
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitTitleEdit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelTitleEdit();
      }
    });
    input.addEventListener("blur", () => {
      commitTitleEdit();
    });
    requestAnimationFrame(() => {
      if (activeEdit && activeEdit.sessionId === session.id && document.contains(input)) {
        input.focus();
        input.select();
      }
    });
    return input;
  }

  const title = createText("div", "session-title", text);
  title.title = text;
  title.addEventListener("dblclick", (event) => {
    event.stopPropagation();
    beginTitleEdit(session);
  });
  return title;
}

function appendMeta(main, session, now) {
  const meta = createText("div", "meta", "");
  const badge = document.createElement("span");
  badge.className = `badge badge-${session.badge || "idle"}`;
  const dot = document.createElement("span");
  dot.className = "dot";
  badge.appendChild(dot);
  badge.appendChild(document.createTextNode(badgeLabel(session.badge)));

  meta.appendChild(document.createTextNode(agentLabel(session.agentId)));
  meta.appendChild(document.createTextNode(" · "));
  meta.appendChild(badge);
  meta.appendChild(document.createTextNode(` · ${formatElapsed(now - session.updatedAt)}`));
  if (session.headless) {
    meta.appendChild(document.createTextNode(` · ${t("dashboardHeadless")}`));
  }
  main.appendChild(meta);
}

function appendPath(main, session) {
  const pathText = session.cwd || t("dashboardNoPath");
  const pathEl = createText("div", "path", pathText);
  if (session.cwd) pathEl.title = session.cwd;
  main.appendChild(pathEl);
}

function appendEvent(main, session, now) {
  if (!session.lastEvent) return;
  const eventLabel = session.lastEvent.labelKey
    ? t(session.lastEvent.labelKey)
    : (session.lastEvent.rawEvent || "");
  if (!eventLabel) return;
  const eventAt = Number(session.lastEvent.at) || session.updatedAt;
  main.appendChild(createText(
    "div",
    "event-row",
    `${t("dashboardLastEventPrefix")}: ${eventLabel} · ${formatElapsed(now - eventAt)}`
  ));
}

function createIcon(session) {
  if (session.iconUrl) {
    const img = document.createElement("img");
    img.className = "agent-icon";
    img.alt = "";
    img.src = session.iconUrl;
    img.addEventListener("error", () => {
      const fallback = createText("span", "agent-fallback", agentFallback(session.agentId));
      img.replaceWith(fallback);
    }, { once: true });
    return img;
  }
  return createText("span", "agent-fallback", agentFallback(session.agentId));
}

function createHideButton(session) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hide-session-button";
  button.textContent = "\u00d7";
  button.title = t("dashboardHideSessionTitle");
  button.setAttribute("aria-label", t("dashboardHideSessionTitle"));
  button.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (!session || !session.id || !window.dashboardAPI.hideSession) return;
    button.disabled = true;
    try {
      const result = await window.dashboardAPI.hideSession(session.id);
      if (!result || (result.status !== "ok" && result.status !== "not-found")) {
        button.disabled = false;
        console.warn("hide session failed:", result && result.message);
      }
    } catch (err) {
      button.disabled = false;
      console.warn("hide session threw:", err);
    }
  });
  return button;
}

function createCard(session, now) {
  const card = document.createElement("article");
  card.className = "card";

  if (session.id) {
    const idTail = String(session.id).slice(-3);
    card.appendChild(createText("span", "session-id-badge", `#${idTail}`));
    card.appendChild(createHideButton(session));
  }

  card.appendChild(createIcon(session));

  const main = document.createElement("div");
  main.className = "main";
  main.appendChild(createTitle(session));
  appendMeta(main, session, now);
  appendPath(main, session);
  appendEvent(main, session, now);
  card.appendChild(main);

  const actions = document.createElement("div");
  actions.className = "actions";
  const button = document.createElement("button");
  button.type = "button";
  const focusTargetType = session.focusTarget && session.focusTarget.type;
  button.textContent = focusTargetType === "codex-thread"
    ? t("dashboardOpenCodexSession")
    : t("dashboardJumpTerminal");
  button.disabled = session.canFocus !== true;
  button.addEventListener("click", async () => {
    window.dashboardAPI.focusSession(session.id);
    // Best-effort ack alongside focus. Most remote-Codex sessions have
    // canFocus=false (no terminal-jump target) and reach ack through the
    // Mark-read button instead, but local Codex Stop sessions can land
    // here so we ack on focus too.
    if (window.dashboardAPI && typeof window.dashboardAPI.ackCompletion === "function") {
      try { await window.dashboardAPI.ackCompletion(session.id); }
      catch (err) { console.warn("ack completion threw:", err); }
    }
  });
  actions.appendChild(button);

  if (session.requiresCompletionAck === true) {
    actions.appendChild(createMarkReadButton(session));
  }

  card.appendChild(actions);

  return card;
}

function createMarkReadButton(session) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mark-read-button";
  button.textContent = t("dashboardMarkRead");
  button.title = t("dashboardMarkReadTitle");
  button.setAttribute("aria-label", t("dashboardMarkReadTitle"));
  button.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (!session || !session.id || !window.dashboardAPI || typeof window.dashboardAPI.ackCompletion !== "function") return;
    button.disabled = true;
    try {
      const result = await window.dashboardAPI.ackCompletion(session.id);
      if (!result || (result.status !== "ok" && result.status !== "noop")) {
        // Failure path: re-enable so the user can try again. Successful
        // ack keeps the button disabled — the next forced snapshot will
        // strip requiresCompletionAck and the button disappears on
        // re-render.
        button.disabled = false;
        console.warn("ack completion failed:", result && result.message);
      }
    } catch (err) {
      button.disabled = false;
      console.warn("ack completion threw:", err);
    }
  });
  return button;
}

function deriveGroups(currentSnapshot) {
  return Array.isArray(currentSnapshot.groups) ? currentSnapshot.groups : [];
}

function renderEmpty() {
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.appendChild(createText("div", "empty-title", t("dashboardEmpty")));
  empty.appendChild(createText("div", "empty-hint", t("dashboardEmptyHint")));
  contentEl.replaceChildren(empty);
}

function render(options = {}) {
  if (activeEdit && !options.force) return;
  const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
  const count = sessions.length;
  titleEl.textContent = t("dashboardWindowTitle");
  countEl.textContent = t("dashboardCount").replace("{n}", count);
  document.title = t("dashboardWindowTitle");

  if (count === 0) {
    renderEmpty();
    return;
  }

  const now = Date.now();
  const byId = new Map(sessions.map((session) => [session.id, session]));
  const fragment = document.createDocumentFragment();

  for (const group of deriveGroups(snapshot)) {
    const ids = Array.isArray(group.ids) ? group.ids : [];
    const groupSessions = ids.map((id) => byId.get(id)).filter(Boolean);
    if (!groupSessions.length) continue;

    const section = document.createElement("section");
    section.className = "group";
    const host = group.host || "";
    section.appendChild(createText("h2", "group-title", host || t("sessionLocal")));

    const cards = document.createElement("div");
    cards.className = "cards";
    for (const session of groupSessions) {
      cards.appendChild(createCard(session, now));
    }
    section.appendChild(cards);
    fragment.appendChild(section);
  }

  contentEl.replaceChildren(fragment);
}

async function init() {
  // ── Mailbox Front-end Interaction ──
  const mailboxBtn = document.getElementById("mailbox-btn");
  const mailboxBadge = document.getElementById("mailbox-badge");
  const mailboxBtnText = document.getElementById("mailbox-btn-text");
  const mailboxModal = document.getElementById("mailbox-modal");
  const mailboxModalTitle = document.getElementById("mailbox-modal-title");
  const mailboxCloseBtn = document.getElementById("mailbox-close-btn");
  const mailboxList = document.getElementById("mailbox-list");
  const mailboxLetterView = document.getElementById("mailbox-letter-view");
  const mailboxLetterTitle = document.getElementById("mailbox-letter-title");
  const mailboxLetterDate = document.getElementById("mailbox-letter-date");
  const mailboxLetterContent = document.getElementById("mailbox-letter-content");
  const mailboxMarkReadBtn = document.getElementById("mailbox-mark-read-btn");

  let currentMailbox = [];
  let selectedLetterId = null;

  async function syncMailbox() {
    try {
      currentMailbox = await window.dashboardAPI.getMailbox() || [];
    } catch (err) {
      console.warn("fetch mailbox failed:", err);
      currentMailbox = [];
    }
    const hasUnread = currentMailbox.some(m => !m.read);
    if (hasUnread) {
      if (mailboxBadge) mailboxBadge.classList.remove("hidden");
    } else {
      if (mailboxBadge) mailboxBadge.classList.add("hidden");
    }
    renderMailboxList();
    syncCompanionCenter();
  }

  function renderMailboxList() {
    if (!mailboxList) return;
    mailboxList.innerHTML = "";
    if (currentMailbox.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.style.padding = "20px 0";
      emptyEl.style.textAlign = "center";
      emptyEl.style.color = "var(--muted)";
      emptyEl.textContent = t("mailboxEmpty") || "No letters in mailbox.";
      mailboxList.appendChild(emptyEl);
      return;
    }
    const sorted = [...currentMailbox].sort((a, b) => b.date.localeCompare(a.date));
    sorted.forEach((item) => {
      const card = document.createElement("div");
      card.style.padding = "10px";
      card.style.border = "1px solid var(--border)";
      card.style.borderRadius = "8px";
      card.style.background = selectedLetterId === item.id ? "var(--surface-alt)" : "var(--surface)";
      card.style.cursor = "pointer";
      card.style.position = "relative";
      card.style.transition = "background 0.2s ease";
      card.style.display = "flex";
      card.style.flexDirection = "column";
      card.style.gap = "4px";

      card.addEventListener("mouseover", () => {
        if (selectedLetterId !== item.id) card.style.background = "var(--surface-alt)";
      });
      card.addEventListener("mouseout", () => {
        if (selectedLetterId !== item.id) card.style.background = "var(--surface)";
      });

      const titleRow = document.createElement("div");
      titleRow.style.display = "flex";
      titleRow.style.justifyContent = "space-between";
      titleRow.style.alignItems = "center";
      titleRow.style.fontWeight = item.read ? "500" : "700";
      titleRow.style.color = item.read ? "var(--muted)" : "var(--text)";

      const titleSpan = document.createElement("span");
      titleSpan.textContent = item.title;

      titleRow.appendChild(titleSpan);
      if (!item.read) {
        const unreadDot = document.createElement("span");
        unreadDot.style.width = "6px";
        unreadDot.style.height = "6px";
        unreadDot.style.borderRadius = "50%";
        unreadDot.style.background = "#ef4444";
        unreadDot.style.display = "inline-block";
        titleRow.appendChild(unreadDot);
      }

      const dateDiv = document.createElement("div");
      dateDiv.style.fontSize = "10px";
      dateDiv.style.color = "var(--subtle)";
      dateDiv.textContent = item.date;

      card.appendChild(titleRow);
      card.appendChild(dateDiv);
      card.addEventListener("click", () => selectLetter(item));
      mailboxList.appendChild(card);
    });
  }

  function selectLetter(letter) {
    selectedLetterId = letter.id;
    renderMailboxList();
    if (mailboxLetterTitle) mailboxLetterTitle.textContent = letter.title;
    if (mailboxLetterDate) mailboxLetterDate.textContent = letter.date;
    if (mailboxLetterContent) mailboxLetterContent.textContent = letter.content;
    if (mailboxLetterView) mailboxLetterView.classList.remove("hidden");

    if (mailboxMarkReadBtn) {
      if (letter.read) {
        mailboxMarkReadBtn.disabled = true;
        mailboxMarkReadBtn.textContent = t("mailboxMarkRead_done") || "Read";
      } else {
        mailboxMarkReadBtn.disabled = false;
        mailboxMarkReadBtn.textContent = t("mailboxMarkRead") || "Mark Read";
      }
    }
  }

  if (mailboxBtn) {
    mailboxBtn.addEventListener("click", () => {
      if (mailboxModal) mailboxModal.classList.remove("hidden");
      selectedLetterId = null;
      if (mailboxLetterView) mailboxLetterView.classList.add("hidden");
      syncMailbox();
    });
  }
  if (mailboxCloseBtn) {
    mailboxCloseBtn.addEventListener("click", () => {
      if (mailboxModal) mailboxModal.classList.add("hidden");
      syncMailbox();
    });
  }
  if (mailboxMarkReadBtn) {
    mailboxMarkReadBtn.addEventListener("click", async () => {
      if (!selectedLetterId) return;
      try {
        await window.dashboardAPI.markMailboxRead(selectedLetterId);
        const found = currentMailbox.find(m => m.id === selectedLetterId);
        if (found) {
          found.read = true;
          selectLetter(found);
        }
        renderMailboxList();
        const hasUnread = currentMailbox.some(m => !m.read);
        if (hasUnread) {
          if (mailboxBadge) mailboxBadge.classList.remove("hidden");
        } else {
          if (mailboxBadge) mailboxBadge.classList.add("hidden");
        }
        syncCompanionCenter();
      } catch (err) {
        console.warn("mark read failed:", err);
      }
    });
  }

  // ── Pomodoro Front-end Interaction ──
  const pomoStatusEl = document.getElementById("pomo-status");
  const pomoTimeEl = document.getElementById("pomo-time");
  const pomoStartBtn = document.getElementById("pomo-start-btn");
  const pomoSkipBtn = document.getElementById("pomo-skip-btn");
  const pomoResetBtn = document.getElementById("pomo-reset-btn");
  const pomoStatsEl = document.getElementById("pomo-stats");

  let currentPomoState = "idle";

  function formatPomoTime(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function updatePomoUI(status) {
    if (!status) return;
    currentPomoState = status.state;

    let stateText = status.state.toUpperCase();
    if (status.state === "shortBreak") {
      stateText = t("pomodoroSessionTitleShortBreak") || "SHORT BREAK";
    } else if (status.state === "longBreak") {
      stateText = t("pomodoroSessionTitleLongBreak") || "LONG BREAK";
    } else if (status.state === "focus") {
      stateText = t("pomodoroSessionTitleFocus") || "FOCUSING";
    } else if (status.state === "paused") {
      stateText = "PAUSED";
    } else if (status.state === "idle") {
      stateText = "IDLE";
    }

    pomoStatusEl.textContent = stateText;
    pomoTimeEl.textContent = formatPomoTime(status.remainingSeconds);
    pomoStatsEl.textContent = `${t("completed") || "Completed"}: ${status.completedCount}`;

    if (status.state === "focus" || status.state === "shortBreak" || status.state === "longBreak") {
      pomoStartBtn.textContent = "PAUSE";
    } else {
      pomoStartBtn.textContent = "START";
    }
    updateCompanionRhythmFromStatus(status);
  }

  pomoStartBtn.addEventListener("click", async () => {
    if (currentPomoState === "focus" || currentPomoState === "shortBreak" || currentPomoState === "longBreak") {
      const status = await window.dashboardAPI.pomodoroPause();
      updatePomoUI(status);
    } else {
      const status = await window.dashboardAPI.pomodoroStart();
      updatePomoUI(status);
    }
  });

  pomoSkipBtn.addEventListener("click", async () => {
    const status = await window.dashboardAPI.pomodoroSkip();
    updatePomoUI(status);
  });

  pomoResetBtn.addEventListener("click", async () => {
    const status = await window.dashboardAPI.pomodoroReset();
    updatePomoUI(status);
  });

  window.dashboardAPI.onPomodoroStatus((status) => {
    updatePomoUI(status);
  });

  window.dashboardAPI.onPomodoroTick((seconds) => {
    pomoTimeEl.textContent = formatPomoTime(seconds);
    updateCompanionRhythmFromStatus({
      state: currentPomoState,
      remainingSeconds: seconds,
      completedCount: companionSnapshot && companionSnapshot.rhythm
        ? companionSnapshot.rhythm.completedCount
        : 0,
    });
  });

  window.dashboardAPI.onPomodoroCount((count) => {
    pomoStatsEl.textContent = `${t("completed") || "Completed"}: ${count}`;
    if (typeof renderAnalytics === "function") {
      renderAnalytics();
    }
    syncCompanionCenter();
  });

  window.dashboardAPI.pomodoroGetStatus().then(updatePomoUI);

  // ── Mood Check-in & Interaction & Analytics ──
  const companionTitleEl = document.getElementById("companion-title");
  const petBtn = document.getElementById("pet-btn");
  const feedBtn = document.getElementById("feed-btn");
  const moodHappyBtn = document.getElementById("mood-happy-btn");
  const moodNeutralBtn = document.getElementById("mood-neutral-btn");
  const moodSadBtn = document.getElementById("mood-sad-btn");
  const moodNoteContainer = document.getElementById("mood-note-container");
  const moodNoteInput = document.getElementById("mood-note-input");
  const moodSubmitBtn = document.getElementById("mood-submit-btn");

  let selectedMood = null;
  let moodHistory = {};

  function updateInteractionI18n() {
    if (companionTitleEl) companionTitleEl.textContent = t("moodCheckIn") || "COMPANION";
    if (petBtn) petBtn.textContent = t("petPet") || "PET";
    if (feedBtn) feedBtn.textContent = t("feedPet") || "FEED";
    const mailboxBtnText = document.getElementById("mailbox-btn-text");
    const mailboxModalTitle = document.getElementById("mailbox-modal-title");
    if (mailboxBtnText) mailboxBtnText.textContent = t("mailboxTitle") || "Mailbox";
    if (mailboxModalTitle) mailboxModalTitle.textContent = t("mailboxTitle") || "Mailbox";
    renderCompanionSnapshot(companionSnapshot);
  }

  if (petBtn) {
    petBtn.addEventListener("click", () => {
      window.dashboardAPI.pet();
      syncCompanionCenter();
    });
  }
  if (feedBtn) {
    feedBtn.addEventListener("click", () => {
      window.dashboardAPI.feed();
      syncCompanionCenter();
    });
  }

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const r = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${r}`;
  }

  async function syncMoodHistory() {
    try {
      moodHistory = await window.dashboardAPI.getMoodHistory() || {};
      const today = getTodayStr();
      const todayData = moodHistory[today];
      let todayMood = null;

      if (typeof todayData === "string") {
        todayMood = todayData;
      } else if (todayData && typeof todayData === "object") {
        todayMood = todayData.mood;
      }

      moodHappyBtn.classList.remove("active");
      moodNeutralBtn.classList.remove("active");
      moodSadBtn.classList.remove("active");

      if (todayMood === "happy") moodHappyBtn.classList.add("active");
      else if (todayMood === "neutral") moodNeutralBtn.classList.add("active");
      else if (todayMood === "sad") moodSadBtn.classList.add("active");

      if (moodNoteInput) {
        moodNoteInput.placeholder = t("moodNotePlaceholder") || "What's on your mind?";
      }
      if (moodSubmitBtn) {
        moodSubmitBtn.textContent = t("moodSubmitBtn") || "OK";
      }

      renderAnalytics();
      syncCompanionCenter();
    } catch (err) {
      console.warn("sync mood history failed:", err);
    }
  }

  function handleMoodClick(mood) {
    selectedMood = mood;
    moodHappyBtn.classList.remove("active");
    moodNeutralBtn.classList.remove("active");
    moodSadBtn.classList.remove("active");

    if (mood === "happy") moodHappyBtn.classList.add("active");
    else if (mood === "neutral") moodNeutralBtn.classList.add("active");
    else if (mood === "sad") moodSadBtn.classList.add("active");

    if (moodNoteContainer) {
      moodNoteContainer.classList.remove("hidden");
    }

    const today = getTodayStr();
    const todayData = moodHistory[today];
    let existingNote = "";
    if (todayData && typeof todayData === "object") {
      existingNote = todayData.note || "";
    }
    if (moodNoteInput) {
      moodNoteInput.value = existingNote;
    }
  }

  if (moodHappyBtn) moodHappyBtn.addEventListener("click", () => handleMoodClick("happy"));
  if (moodNeutralBtn) moodNeutralBtn.addEventListener("click", () => handleMoodClick("neutral"));
  if (moodSadBtn) moodSadBtn.addEventListener("click", () => handleMoodClick("sad"));

  if (moodSubmitBtn) {
    moodSubmitBtn.addEventListener("click", async () => {
      if (!selectedMood) return;
      const today = getTodayStr();
      const noteText = moodNoteInput ? moodNoteInput.value.slice(0, 100) : "";

      moodHistory[today] = {
        mood: selectedMood,
        note: noteText,
      };

      try {
        await window.dashboardAPI.submitMood(moodHistory);
        if (moodNoteContainer) {
          moodNoteContainer.classList.add("hidden");
        }
        syncMoodHistory();
      } catch (err) {
        console.warn("submit mood failed:", err);
      }
    });
  }

  // 渲染情绪时光轨与7天番茄-心情对比图
  async function renderAnalytics() {
    const container = document.getElementById("analytics-container");
    if (!container) return;

    let moods = {};
    let pomos = {};
    try {
      moods = await window.dashboardAPI.getMoodHistory() || {};
      pomos = await window.dashboardAPI.getPomodoroHistory() || {};
    } catch (err) {
      console.warn("fetch history for analytics failed:", err);
    }

    // 1. 最近5条心情日记
    const moodDates = Object.keys(moods)
      .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 5);

    let timelineHTML = "";
    if (moodDates.length === 0) {
      timelineHTML = `<div class="timeline-note" style="color:var(--text-muted);">${t("moodHistoryEmpty") || "No mood notes recorded yet."}</div>`;
    } else {
      timelineHTML = moodDates.map((date) => {
        const item = moods[date];
        let emoji = "😐";
        let note = "";
        let moodStr = "";
        if (typeof item === "string") {
          moodStr = item;
        } else if (item && typeof item === "object") {
          moodStr = item.mood;
          note = item.note || "";
        }
        if (moodStr === "happy") emoji = "😊";
        else if (moodStr === "sad") emoji = "😢";

        const formattedDate = date.slice(5);
        return `
          <div class="mood-timeline-item">
            <div class="timeline-emoji">${emoji}</div>
            <div class="timeline-content">
              <div class="timeline-date">${formattedDate}</div>
              <div class="timeline-note">${note || "..."}</div>
            </div>
          </div>
        `;
      }).join("");
    }

    // 2. 最近7天趋势折线图
    const past7Days = (() => {
      const dates = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const r = String(d.getDate()).padStart(2, "0");
        dates.push(`${y}-${m}-${r}`);
      }
      return dates;
    })();

    const points = [];
    const pomoBars = [];
    let maxPomo = 0;
    const scores = [];

    past7Days.forEach((date) => {
      const pCount = pomos[date] || 0;
      if (pCount > maxPomo) maxPomo = pCount;

      const mItem = moods[date];
      let mStr = "";
      if (typeof mItem === "string") mStr = mItem;
      else if (mItem && typeof mItem === "object") mStr = mItem.mood;

      let score = 2; // neutral
      if (mStr === "happy") score = 3;
      else if (mStr === "sad") score = 1;
      scores.push({ date, score, pCount });
    });

    const startX = 25;
    const gapX = 50;

    scores.forEach((item, index) => {
      const x = startX + index * gapX;
      let y = 60;
      if (item.score === 3) y = 20;
      else if (item.score === 1) y = 100;
      points.push({ x, y });

      let barHeight = 0;
      if (maxPomo > 0) {
        barHeight = (item.pCount / maxPomo) * 80;
      }
      const barY = 110 - barHeight;
      pomoBars.push({ x: x - 8, y: barY, width: 16, height: barHeight, count: item.pCount });
    });

    const pathD = points.length > 0
      ? `M ${points[0].x} ${points[0].y} ` + points.slice(1).map(p => `L ${p.x} ${p.y}`).join(" ")
      : "";

    // 3. 心情统计及百分比
    let happyCount = 0;
    let neutralCount = 0;
    let sadCount = 0;
    let recordedDays = 0;

    scores.forEach((item) => {
      const mItem = moods[item.date];
      if (mItem) {
        recordedDays++;
        let mStr = "";
        if (typeof mItem === "string") mStr = mItem;
        else if (mItem && typeof mItem === "object") mStr = mItem.mood;
        if (mStr === "happy") happyCount++;
        else if (mStr === "neutral") neutralCount++;
        else if (mStr === "sad") sadCount++;
      }
    });

    const happyPct = recordedDays > 0 ? Math.round((happyCount / recordedDays) * 100) : 0;
    const neutralPct = recordedDays > 0 ? Math.round((neutralCount / recordedDays) * 100) : 0;
    const sadPct = recordedDays > 0 ? Math.round((sadCount / recordedDays) * 100) : 0;

    const today = getTodayStr();
    const todayData = moods[today];
    let todayMood = "";
    if (typeof todayData === "string") todayMood = todayData;
    else if (todayData && typeof todayData === "object") todayMood = todayData.mood;

    let summaryText = t("moodSummaryEmpty") || "Haven't recorded mood today yet, tell me how you feel!";
    if (todayMood === "happy") {
      summaryText = t("moodSummaryPerfect") || "Fantastic! Keep up the positive vibe and high productivity.";
    } else if (todayMood === "neutral") {
      summaryText = t("moodSummaryGood") || "Steady as she goes. A balanced day is a good day.";
    } else if (todayMood === "sad") {
      summaryText = t("moodSummaryCheer") || "Tough day? Take a breath, Clawd is always here with you.";
    }

    container.innerHTML = `
      <div class="analytics-card">
        <h3 class="analytics-title">
          <span>${t("moodHistoryTitle") || "Mood Diary"}</span>
        </h3>
        <div class="mood-timeline">
          ${timelineHTML}
        </div>
      </div>

      <div class="analytics-card">
        <h3 class="analytics-title">
          <span>${t("moodRatioTitle") || "Focus & Vibe (7D)"}</span>
        </h3>

        <div class="chart-legend">
          <div class="legend-item">
            <span class="legend-color legend-pomo"></span>
            <span>Pomodoro</span>
          </div>
          <div class="legend-item">
            <span class="legend-color legend-mood"></span>
            <span>Mood</span>
          </div>
        </div>

        <div class="chart-wrapper">
          <svg viewBox="0 0 350 120" style="width: 100%; height: 100%; font-family: inherit;">
            <line x1="20" y1="20" x2="330" y2="20" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />
            <line x1="20" y1="60" x2="330" y2="60" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />
            <line x1="20" y1="100" x2="330" y2="100" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />

            ${pomoBars.map(bar => `
              <rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}" rx="3" fill="rgba(234, 179, 8, 0.4)">
                <title>Completed Pomodoros: ${bar.count}</title>
              </rect>
            `).join("")}

            ${pathD ? `<path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ""}

            ${points.map(p => `
              <circle cx="${p.x}" cy="${p.y}" r="3.5" fill="var(--surface)" stroke="var(--accent)" stroke-width="2" />
            `).join("")}

            ${scores.map((item, index) => {
              const x = startX + index * gapX;
              const formattedDate = item.date.slice(5);
              return `<text x="${x}" y="116" font-size="8" fill="var(--text-muted)" text-anchor="middle">${formattedDate}</text>`;
            }).join("")}
          </svg>
        </div>

        <div class="capsule-row">
          <div class="capsule">😊 ${happyPct}%</div>
          <div class="capsule">😐 ${neutralPct}%</div>
          <div class="capsule">😢 ${sadPct}%</div>
        </div>

        <div class="mood-summary-text">
          ${summaryText}
        </div>
      </div>
    `;
  }

  syncMoodHistory();

  // ── Tasks Front-end List ──
  const taskListEl = document.getElementById("tasks-list");
  const taskInputEl = document.getElementById("task-input");
  const taskAddBtn = document.getElementById("task-add-btn");

  let tasks = [];
  let taskDate = null;

  function createTaskId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function renderTasks() {
    if (!taskListEl) return;
    taskListEl.innerHTML = "";
    tasks.forEach((task, idx) => {
      const item = document.createElement("div");
      item.className = "task-item" + (task.completed ? " completed" : "");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-checkbox";
      checkbox.checked = task.completed;
      checkbox.addEventListener("change", () => {
        task.completed = checkbox.checked;
        task.completedAt = task.completed ? Date.now() : null;
        item.classList.toggle("completed", task.completed);
        persistTasks();
      });

      const textSpan = document.createElement("span");
      textSpan.className = "task-text";
      textSpan.textContent = task.text;
      textSpan.title = task.text;

      const delBtn = document.createElement("button");
      delBtn.className = "task-delete";
      delBtn.textContent = "\u00d7";
      delBtn.title = "Delete";
      delBtn.addEventListener("click", () => {
        tasks.splice(idx, 1);
        renderTasks();
        persistTasks();
      });

      item.appendChild(checkbox);
      item.appendChild(textSpan);
      item.appendChild(delBtn);
      taskListEl.appendChild(item);
    });
  }

  async function persistTasks() {
    if (!window.dashboardAPI || typeof window.dashboardAPI.saveTasks !== "function") return;
    try {
      const result = await window.dashboardAPI.saveTasks({ date: taskDate, tasks });
      if (!result || result.status !== "ok") {
        console.warn("save tasks failed:", result && result.message);
        return;
      }
      taskDate = result.date || taskDate;
      if (Array.isArray(result.tasks)) {
        tasks = result.tasks;
        renderTasks();
      }
      syncCompanionCenter();
    } catch (err) {
      console.warn("save tasks threw:", err);
    }
  }

  async function syncTasks() {
    if (!window.dashboardAPI || typeof window.dashboardAPI.getTasks !== "function") {
      renderTasks();
      return;
    }
    try {
      const result = await window.dashboardAPI.getTasks();
      if (!result || result.status !== "ok") {
        console.warn("fetch tasks failed:", result && result.message);
        renderTasks();
        return;
      }
      taskDate = result.date || taskDate;
      tasks = Array.isArray(result.tasks) ? result.tasks : [];
      renderTasks();
      syncCompanionCenter();
    } catch (err) {
      console.warn("fetch tasks threw:", err);
      renderTasks();
    }
  }

  function addTask() {
    const text = taskInputEl.value.trim();
    if (!text) return;
    const now = Date.now();
    tasks.push({
      id: createTaskId(),
      text: text.slice(0, 100),
      completed: false,
      createdAt: now,
      completedAt: null,
    });
    renderTasks();
    persistTasks();
    taskInputEl.value = "";
  }

  if (taskAddBtn) taskAddBtn.addEventListener("click", addTask);
  if (taskInputEl) {
    taskInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        addTask();
      }
    });
  }

  syncTasks();

  window.dashboardAPI.onLangChange((payload) => {
    i18nPayload = payload || i18nPayload;
    updateInteractionI18n();
    render();
    if (typeof syncMoodHistory === "function") {
      syncMoodHistory();
    }
  });
  window.dashboardAPI.onSessionSnapshot((nextSnapshot) => {
    snapshot = nextSnapshot || snapshot;
    if (activeEdit && !snapshotHasSession(snapshot, activeEdit.sessionId)) {
      activeEdit = null;
      render({ force: true });
      return;
    }
    render();
  });

  const [nextI18n, nextSnapshot] = await Promise.all([
    window.dashboardAPI.getI18n(),
    window.dashboardAPI.getSnapshot(),
  ]);
  i18nPayload = nextI18n || i18nPayload;
  snapshot = nextSnapshot || snapshot;
  updateInteractionI18n();
  render();
  syncMailbox();
  syncCompanionCenter();

  setInterval(render, 1000);
  setInterval(syncMailbox, 5000);
}

init().catch((err) => {
  contentEl.textContent = err && err.message ? err.message : String(err);
});
