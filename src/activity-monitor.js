"use strict";

class ActivityMonitor {
  constructor() {
    this.lastActivityAt = Date.now();
    this.timer = null;
    this.ctx = null;
    this.enabled = true;
    this.idleTimeoutMs = 300000; // 5分钟
    this.checkInterval = null;
    this.isAway = false;
    this.activityTimestamps = [];
  }

  init(ctx, timer, pomodoroPrefs) {
    this.ctx = ctx;
    this.timer = timer;
    this.updateConfig(pomodoroPrefs);
    this.recordActivity();
    this.startInterval();
  }

  startInterval() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
    this.checkInterval = setInterval(() => {
      this.checkActivity();
    }, this.activityCheckIntervalMs || 5000);
  }

  updateConfig(prefs) {
    if (!prefs) return;
    this.enabled = typeof prefs.activityMonitorEnabled === "boolean" ? prefs.activityMonitorEnabled : this.enabled;
    this.idleTimeoutMs = typeof prefs.activityIdleTimeoutMs === "number" ? prefs.activityIdleTimeoutMs : this.idleTimeoutMs;

    const oldInterval = this.activityCheckIntervalMs;
    this.activityCheckIntervalMs = typeof prefs.activityCheckIntervalMs === "number" ? prefs.activityCheckIntervalMs : 5000;

    if (oldInterval !== undefined && oldInterval !== this.activityCheckIntervalMs && this.ctx) {
      this.startInterval();
    }
  }

  recordActivity() {
    this.activityTimestamps.push(Date.now());
    if (this.activityTimestamps.length > 500) {
      this.activityTimestamps.shift();
    }
    this.lastActivityAt = Date.now();
    if (this.isAway) {
      this.isAway = false;
      if (this.timer && this.timer.state === "paused" && this.timer.previousState === "focus") {
        // 如果是因为离开而自动暂停的，并且用户重新开始活动，可以自动恢复番茄钟
        if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
          this.ctx.sendToRenderer("pomodoro-activity-resume");
        }
        this.timer.start();
      }
    }

    // ── 检查是否在番茄钟休息期间疯狂写代码 ──
    if (this.timer && (this.timer.state === "shortBreak" || this.timer.state === "longBreak")) {
      const now = Date.now();
      if (!this._lastBreakWarningAt || now - this._lastBreakWarningAt > 30000) {
        if (!this._breakActivityCount) this._breakActivityCount = 0;
        if (!this._lastBreakActivityAt || now - this._lastBreakActivityAt > 2000) {
          this._lastBreakActivityAt = now;
          this._breakActivityCount++;
        }
        if (this._breakActivityCount >= 5) {
          this._breakActivityCount = 0;
          this._lastBreakWarningAt = now;
          if (this.ctx && typeof this.ctx.sendToRenderer === "function" && typeof this.ctx.translate === "function") {
            const lines = this.ctx.translate("pomodoroBreakActiveWarningSpeech") || "主人，现在是休息时间哦！别再敲键盘啦，起来活动活动吧~|说好要休息的，怎么还在写代码？听我的，喝口水放松下！|休息时间就要好好休息！不许偷偷工作啦~";
            const lineArr = lines.split("|").filter(Boolean);
            const line = lineArr[Math.floor(Math.random() * lineArr.length)];
            this.ctx.sendToRenderer("show-speech", { text: line, action: "annoyed" });
          }
        }
      }
    } else {
      this._breakActivityCount = 0;
    }
  }

  checkActivity() {
    if (!this.enabled || !this.timer || this.timer.state !== "focus") {
      return;
    }

    const elapsed = Date.now() - this.lastActivityAt;
    if (elapsed >= this.idleTimeoutMs && !this.isAway) {
      this.isAway = true;
      // 触发自动暂停番茄钟
      this.timer.pause();
      // 触发系统通知或桌宠气泡提示
      if (this.ctx && typeof this.ctx.showSystemNotification === "function") {
        this.ctx.showSystemNotification(
          this.ctx.translate("pomodoroAwayTitle") || "专注力提示",
          this.ctx.translate("pomodoroAwayText") || "主人，您好像离开了一段时间，番茄钟已经自动暂停了。"
        );
      }
    }
  }

  getWPM() {
    const limit = Date.now() - 60000;
    this.activityTimestamps = this.activityTimestamps.filter((t) => t > limit);
    return this.activityTimestamps.length;
  }

  getTypingLevel() {
    const wpm = this.getWPM();
    if (Date.now() - this.lastActivityAt >= 300000) {
      return "idle";
    }
    if (wpm === 0) {
      return "idle";
    }
    if (wpm > 0 && wpm <= 15) {
      return "thoughtful";
    }
    if (wpm > 15 && wpm <= 60) {
      return "coding";
    }
    return "hyperactive";
  }

  destroy() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }
}

module.exports = new ActivityMonitor();
