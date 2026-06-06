"use strict";

const { EventEmitter } = require("events");

class PomodoroTimer extends EventEmitter {
  constructor() {
    super();
    this.state = "idle"; // "idle", "focus", "shortBreak", "longBreak", "paused"
    this.previousState = "idle"; // 用于暂停后恢复
    this.remainingSeconds = 0;
    this.completedCount = 0;
    
    // 配置参数 (从全局 prefs 读取)
    this.workDurationMin = 25;
    this.shortBreakMin = 5;
    this.longBreakMin = 15;
    this.longBreakInterval = 4;
    this.autoStartWork = false;
    this.autoStartBreak = false;
    this.soundEnabled = true;

    this.timerInterval = null;
    this.ctx = null;
  }

  init(ctx, pomodoroPrefs) {
    this.ctx = ctx;
    this.updateConfig(pomodoroPrefs);
    this.resetAll();
  }

  updateConfig(prefs) {
    if (!prefs) return;
    this.workDurationMin = typeof prefs.workDurationMin === "number" ? prefs.workDurationMin : this.workDurationMin;
    this.shortBreakMin = typeof prefs.shortBreakMin === "number" ? prefs.shortBreakMin : this.shortBreakMin;
    this.longBreakMin = typeof prefs.longBreakMin === "number" ? prefs.longBreakMin : this.longBreakMin;
    this.longBreakInterval = typeof prefs.longBreakInterval === "number" ? prefs.longBreakInterval : this.longBreakInterval;
    this.autoStartWork = typeof prefs.autoStartWork === "boolean" ? prefs.autoStartWork : this.autoStartWork;
    this.autoStartBreak = typeof prefs.autoStartBreak === "boolean" ? prefs.autoStartBreak : this.autoStartBreak;
    this.soundEnabled = typeof prefs.soundEnabled === "boolean" ? prefs.soundEnabled : this.soundEnabled;

    // 如果在空闲状态，重置时间
    if (this.state === "idle") {
      this.remainingSeconds = this.workDurationMin * 60;
    }
  }

  start() {
    if (this.state === "focus" || this.state === "shortBreak" || this.state === "longBreak") {
      return; // 已经在运行中
    }

    if (this.state === "paused") {
      this.state = this.previousState;
    } else if (this.state === "idle") {
      this.state = "focus";
      this.remainingSeconds = this.workDurationMin * 60;
    }

    this._startInterval();
    this.emit("state-change", this.state);
    this.emit("tick", this.remainingSeconds);
  }

  pause() {
    if (this.state === "idle" || this.state === "paused") {
      return;
    }

    this.previousState = this.state;
    this.state = "paused";
    this._stopInterval();
    this.emit("state-change", this.state);
  }

  skip() {
    this._stopInterval();
    this._transitionNext();
  }

  reset() {
    this._stopInterval();
    if (this.state === "paused") {
      this.state = this.previousState;
    }
    if (this.state === "focus") {
      this.remainingSeconds = this.workDurationMin * 60;
    } else if (this.state === "shortBreak") {
      this.remainingSeconds = this.shortBreakMin * 60;
    } else if (this.state === "longBreak") {
      this.remainingSeconds = this.longBreakMin * 60;
    } else {
      this.state = "idle";
      this.remainingSeconds = this.workDurationMin * 60;
    }
    this.emit("state-change", this.state);
    this.emit("tick", this.remainingSeconds);
  }

  resetAll() {
    this._stopInterval();
    this.state = "idle";
    this.previousState = "idle";
    this.remainingSeconds = this.workDurationMin * 60;
    this.completedCount = 0;
    this.emit("state-change", this.state);
    this.emit("tick", this.remainingSeconds);
    this.emit("count-change", this.completedCount);
  }

  _startInterval() {
    if (this.timerInterval) return;
    this.timerInterval = setInterval(() => {
      this.tick();
    }, 1000);
  }

  _stopInterval() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  tick() {
    if (this.state === "paused" || this.state === "idle") {
      return;
    }

    if (this.remainingSeconds > 0) {
      this.remainingSeconds--;
      this.emit("tick", this.remainingSeconds);
    }

    if (this.remainingSeconds <= 0) {
      this._stopInterval();
      this._onPeriodComplete();
    }
  }

  _onPeriodComplete() {
    const completedState = this.state;
    this.emit("period-complete", completedState);

    if (completedState === "focus") {
      this.completedCount++;
      this.emit("count-change", this.completedCount);
      this._transitionNext();
    } else {
      // 休息结束，进入下一个工作周期
      this.state = "focus";
      this.remainingSeconds = this.workDurationMin * 60;
      this.emit("state-change", this.state);
      this.emit("tick", this.remainingSeconds);
      if (this.autoStartWork) {
        this._startInterval();
      } else {
        this.state = "paused";
        this.previousState = "focus";
        this.emit("state-change", this.state);
      }
    }
  }

  _transitionNext() {
    if (this.state === "focus" || this.previousState === "focus") {
      // 决定是短休息还是长休息
      if (this.completedCount > 0 && this.completedCount % this.longBreakInterval === 0) {
        this.state = "longBreak";
        this.remainingSeconds = this.longBreakMin * 60;
      } else {
        this.state = "shortBreak";
        this.remainingSeconds = this.shortBreakMin * 60;
      }

      this.emit("state-change", this.state);
      this.emit("tick", this.remainingSeconds);

      if (this.autoStartBreak) {
        this._startInterval();
      } else {
        this.previousState = this.state;
        this.state = "paused";
        this.emit("state-change", this.state);
      }
    } else {
      // 休息跳过/结束
      this.state = "focus";
      this.remainingSeconds = this.workDurationMin * 60;
      this.emit("state-change", this.state);
      this.emit("tick", this.remainingSeconds);
      if (this.autoStartWork) {
        this._startInterval();
      } else {
        this.state = "paused";
        this.previousState = "focus";
        this.emit("state-change", this.state);
      }
    }
  }

  getStatus() {
    return {
      state: this.state,
      remainingSeconds: this.remainingSeconds,
      completedCount: this.completedCount,
    };
  }

  destroy() {
    this._stopInterval();
  }
}

module.exports = new PomodoroTimer();
