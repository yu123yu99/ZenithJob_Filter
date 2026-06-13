"use strict";

(function initSettingsTabPomodoro(root) {
  let state = null;
  let readers = null;
  let helpers = null;
  let ops = null;

  function t(key) {
    return helpers.t(key);
  }

  function render(parent) {
    const h1 = document.createElement("h1");
    h1.textContent = t("pomodoroTitle") || "Pomodoro & Focus";
    parent.appendChild(h1);

    const subtitle = document.createElement("p");
    subtitle.className = "subtitle";
    subtitle.textContent = t("pomodoroSubtitle") || "Configure Pomodoro clock and attention monitoring.";
    parent.appendChild(subtitle);

    // 构建番茄钟配置区块
    parent.appendChild(helpers.buildSection(t("sectionPomodoroConfig"), [
      buildPomodoroSwitchRow({
        key: "enabled",
        labelKey: "rowPomodoroEnabled",
      }),
      buildPomodoroNumberInputRow({
        key: "workDurationMin",
        labelKey: "rowWorkDurationMin",
        unitKey: "unitMinutes",
        min: 1,
        max: 180,
      }),
      buildPomodoroNumberInputRow({
        key: "shortBreakMin",
        labelKey: "rowShortBreakMin",
        unitKey: "unitMinutes",
        min: 1,
        max: 60,
      }),
      buildPomodoroNumberInputRow({
        key: "longBreakMin",
        labelKey: "rowLongBreakMin",
        unitKey: "unitMinutes",
        min: 1,
        max: 120,
      }),
      buildPomodoroNumberInputRow({
        key: "longBreakInterval",
        labelKey: "rowLongBreakInterval",
        unitKey: null,
        min: 1,
        max: 12,
      }),
      buildPomodoroSwitchRow({
        key: "autoStartWork",
        labelKey: "rowAutoStartWork",
      }),
      buildPomodoroSwitchRow({
        key: "autoStartBreak",
        labelKey: "rowAutoStartBreak",
      }),
      buildPomodoroSwitchRow({
        key: "soundEnabled",
        labelKey: "rowPomodoroSound",
      }),
      buildPomodoroSwitchRow({
        key: "dndDuringFocus",
        labelKey: "rowPomodoroDndDuringFocus",
      }),
    ]));

    // 构建活动监控配置区块
    parent.appendChild(helpers.buildSection(t("sectionActivityMonitor"), [
      buildPomodoroSwitchRow({
        key: "activityMonitorEnabled",
        labelKey: "rowActivityMonitorEnabled",
      }),
      buildPomodoroNumberInputRow({
        key: "activityIdleTimeoutMs",
        labelKey: "rowActivityIdleTimeoutMs",
        unitKey: "unitSeconds",
        min: 30, // 30s
        max: 3600, // 1 hour
        toDisplay: (ms) => Math.round(ms / 1000),
        fromDisplay: (sec) => Math.round(sec * 1000),
      }),
      buildPomodoroNumberInputRow({
        key: "activityCheckIntervalMs",
        labelKey: "rowPomodoroActivityCheckIntervalMs",
        unitKey: "unitMilliseconds",
        min: 500, // 最快0.5秒
        max: 60000, // 最慢60秒
        toDisplay: (v) => v,
        fromDisplay: (v) => v,
      }),
    ]));
  }

  function getPomodoroObj() {
    return (state.snapshot && state.snapshot.pomodoro) || {};
  }

  function buildPomodoroSwitchRow({ key, labelKey }) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label"></span>` +
      `</div>` +
      `<div class="row-control"><div class="switch" role="switch" tabindex="0"></div></div>`;
    row.querySelector(".row-label").textContent = t(labelKey);

    const sw = row.querySelector(".switch");
    const pomodoro = getPomodoroObj();
    const visualOn = !!pomodoro[key];
    helpers.setSwitchVisual(sw, visualOn);

    const run = () => {
      if (sw.classList.contains("pending")) return;
      sw.classList.add("pending");

      const currentPomodoro = getPomodoroObj();
      const nextVal = !currentPomodoro[key];
      const nextPomodoro = { ...currentPomodoro, [key]: nextVal };

      window.settingsAPI.update("pomodoro", nextPomodoro)
        .then((result) => {
          sw.classList.remove("pending");
          if (!result || result.status !== "ok") {
            const msg = (result && result.message) || "unknown error";
            ops.showToast(t("toastSaveFailed") + msg, { error: true });
            helpers.setSwitchVisual(sw, !!getPomodoroObj()[key]);
          } else {
            helpers.setSwitchVisual(sw, nextVal);
          }
        })
        .catch((err) => {
          sw.classList.remove("pending");
          ops.showToast(t("toastSaveFailed") + (err && err.message), { error: true });
          helpers.setSwitchVisual(sw, !!getPomodoroObj()[key]);
        });
    };

    sw.addEventListener("click", run);
    sw.addEventListener("keydown", (ev) => {
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        run();
      }
    });

    if (!state.mountedControls.pomodoro) {
      state.mountedControls.pomodoro = new Map();
    }
    state.mountedControls.pomodoro.set(key, { element: sw, type: "switch", row });

    return row;
  }

  function buildPomodoroNumberInputRow({
    key,
    labelKey,
    unitKey,
    min,
    max,
    toDisplay = (v) => v,
    fromDisplay = (v) => v,
  }) {
    const row = document.createElement("div");
    row.className = "row session-cleanup-row";
    row.innerHTML =
      `<div class="row-text">` +
        `<span class="row-label"></span>` +
      `</div>` +
      `<div class="row-control session-cleanup-control">` +
        `<input type="text" class="bubble-policy-seconds session-cleanup-input" inputmode="numeric" />` +
        `<span class="bubble-policy-unit session-cleanup-unit"></span>` +
      `</div>`;
    row.querySelector(".row-label").textContent = t(labelKey);

    const input = row.querySelector(".session-cleanup-input");
    const unit = row.querySelector(".session-cleanup-unit");
    if (unitKey) unit.textContent = t(unitKey);
    else unit.remove();
    input.maxLength = String(max).length + 1;

    function renderValue() {
      const pomodoro = getPomodoroObj();
      const val = pomodoro[key] !== undefined ? pomodoro[key] : 0;
      input.value = String(toDisplay(val));
    }
    renderValue();

    let commitTimer = null;
    let commitSeq = 0;

    function commit(nextVal) {
      const seq = ++commitSeq;
      const currentPomodoro = getPomodoroObj();
      const nextPomodoro = { ...currentPomodoro, [key]: nextVal };

      return window.settingsAPI.update("pomodoro", nextPomodoro).then((result) => {
        if (seq !== commitSeq) return false;
        if (!result || result.status !== "ok") {
          const msg = (result && result.message) || "unknown error";
          ops.showToast(t("toastSaveFailed") + msg, { error: true });
          renderValue();
          return false;
        }
        return true;
      }).catch((err) => {
        if (seq !== commitSeq) return false;
        ops.showToast(t("toastSaveFailed") + (err && err.message), { error: true });
        renderValue();
        return false;
      });
    }

    function commitFromInput() {
      const raw = input.value.trim();
      if (!/^[0-9]+$/.test(raw)) {
        ops.showToast(t("toastSaveFailed") + ` (${min}-${max})`, { error: true });
        renderValue();
        return;
      }
      const display = Number(raw);
      if (display < min || display > max) {
        ops.showToast(t("toastSaveFailed") + ` (${min}-${max})`, { error: true });
        renderValue();
        return;
      }
      const nextVal = fromDisplay(display);
      const pomodoro = getPomodoroObj();
      if (nextVal === pomodoro[key]) {
        return;
      }
      void commit(nextVal);
    }

    input.addEventListener("input", () => {
      if (commitTimer) clearTimeout(commitTimer);
      commitTimer = setTimeout(() => {
        commitTimer = null;
        commitFromInput();
      }, 600);
    });

    input.addEventListener("blur", () => {
      if (commitTimer) {
        clearTimeout(commitTimer);
        commitTimer = null;
      }
      commitFromInput();
    });

    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        input.blur();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        renderValue();
        input.blur();
      }
    });

    if (!state.mountedControls.pomodoro) {
      state.mountedControls.pomodoro = new Map();
    }
    state.mountedControls.pomodoro.set(key, { element: input, type: "input", renderValue, row });

    return row;
  }

  function patchInPlace(changes) {
    if (!changes || changes.pomodoro === undefined) return false;
    const pomodoro = getPomodoroObj();
    const map = state.mountedControls.pomodoro;
    if (!map) return false;

    for (const [key, ctrl] of map.entries()) {
      if (!document.body.contains(ctrl.row)) return false;
      if (ctrl.type === "switch") {
        helpers.setSwitchVisual(ctrl.element, !!pomodoro[key]);
      } else if (ctrl.type === "input") {
        if (document.activeElement !== ctrl.element) {
          ctrl.renderValue();
        }
      }
    }
    return true;
  }

  function init(core) {
    state = core.state;
    readers = core.readers;
    helpers = core.helpers;
    ops = core.ops;
    core.tabs.pomodoro = {
      render,
      patchInPlace,
    };
  }

  root.ClawdSettingsTabPomodoro = { init };
})(globalThis);
