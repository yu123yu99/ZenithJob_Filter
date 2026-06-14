"use strict";

// src/virtual-pet.js
// 核心虚拟宠物引擎
// 管理宠物属性（饥饿、疲劳、亲密度）、交互逻辑、状态推导
// 以及外部系统（剪贴板、硬件状态、眼部健康）的注入接口

function calculateStarveMinutes(startHunger, elapsedMin, config) {
  const threshold = config.starveThreshold !== undefined ? config.starveThreshold : 95;
  const hungerRate = config.hungerDecayRate !== undefined ? config.hungerDecayRate : 0.5;
  if (!Number.isFinite(elapsedMin) || elapsedMin <= 0) return 0;
  if (startHunger >= threshold) return elapsedMin;
  if (!Number.isFinite(hungerRate) || hungerRate <= 0) return 0;
  const minutesUntilThreshold = (threshold - startHunger) / hungerRate;
  return Math.max(0, elapsedMin - minutesUntilThreshold);
}

const {
  computeLooseClamp,
  getDisplayInsets,
  findMatchingDisplay,
  isPointInAnyWorkArea,
  computeMergedWorkAreaLimits,
  SYNTHETIC_WORK_AREA,
} = require("./work-area");
const activityMonitor = require("./activity-monitor");

class VirtualPet {
  constructor() {
    this.ctx = null;
    this.lastActiveTime = Date.now();
    this.activityCounter = 0;
    this._pomodoroState = "idle";
    this._lowAffectionStartTime = null;
    this._hasSentLowAffectionLetter = false;
    this._lastLateNightWarningTime = 0;
    this._hyperactiveStartTime = null;
    this._lastBurnoutWarningTime = 0;
    this._lastSlackingWarningTime = 0;
    // 功能 C: 系统状态提示注入
    this._systemHints = {
      cpuHigh: false,
      networkBusy: false,
      clipboardBurst: false,
    };
    this._systemHintResetTimer = null;
  }

  init(ctx) {
    this.ctx = ctx;
    const stats = this.getStats();
    const config = this.getConfig();

    const now = Date.now();
    const elapsedMin = (now - stats.lastUpdateAt) / 60000;

    if (elapsedMin > 0 && this.isEnabled()) {
      const startHunger = stats.hunger;
      const hungerIncrease = elapsedMin * config.hungerDecayRate;
      stats.hunger = Math.min(100, stats.hunger + hungerIncrease);

      const fatigueDecrease = elapsedMin * config.fatigueDecayRate;
      stats.fatigue = Math.max(0, stats.fatigue - fatigueDecrease);

      const decayRate = config.affectionDecayRate !== undefined ? config.affectionDecayRate : 0.01;
      stats.affection = Math.max(0, stats.affection - elapsedMin * decayRate);

      const starveMinutes = calculateStarveMinutes(startHunger, elapsedMin, config);
      const starveRate = config.starveAffectionDecayRate !== undefined
        ? config.starveAffectionDecayRate
        : 0.1;
      stats.affection = Math.max(0, stats.affection - starveMinutes * starveRate);

      stats.lastUpdateAt = now;
      this.saveStats(stats);
    }
  }

  isEnabled() {
    if (!this.ctx || typeof this.ctx.getPrefs !== "function") return false;
    const prefs = this.ctx.getPrefs();
    return prefs ? !!prefs.virtualPetEnabled : false;
  }

  getStats() {
    if (!this.ctx || typeof this.ctx.getPrefs !== "function") {
      return { hunger: 20, fatigue: 0, affection: 50, lastUpdateAt: Date.now() };
    }
    const prefs = this.ctx.getPrefs();
    return prefs && prefs.virtualPetStats
      ? { ...prefs.virtualPetStats }
      : { hunger: 20, fatigue: 0, affection: 50, lastUpdateAt: Date.now() };
  }

  getConfig() {
    const defaults = {
      hungerDecayRate: 0.5,
      fatigueIncreaseRate: 1.0,
      fatigueDecayRate: 2.0,
      affectionIncreaseRate: 5.0,
      affectionDecayRate: 0.01,
      pomodoroFocusFatigueOffset: 20.0,
      lateNightStartHour: 23,
      lateNightEndHour: 5,
      lateNightState: "dozing",
      lateNightWarningIntervalMs: 900000,
      doubleClickReaction: "double",
      customPetLines: "",
      customFeedLines: "",
      customLowAffectionLines: "",
      customHungryLines: "",
      customExhaustedLines: "",
      customLateNightLines: "",
      starveThreshold: 95,
      starveAffectionDecayRate: 0.1,
      eyeExerciseFatigueReduction: 3,
      eyeExerciseAffectionMultiplier: 0.5,
      feedHungerReduction: 30,
      sadLetterAffectionThreshold: 10,
      sadLetterTriggerDurationMs: 1800000,
      lateNightActiveThresholdMs: 300000,
      gameWinAffectionReward: 5,
      gameWinFatigueReduction: 3,
      gameLoseAffectionReward: 2,
      gameLoseFatigueIncrease: 1,
      gameTieAffectionReward: 3,
    };
    if (!this.ctx || typeof this.ctx.getPrefs !== "function") {
      return defaults;
    }
    const prefs = this.ctx.getPrefs();
    return prefs && prefs.virtualPetConfig
      ? { ...defaults, ...prefs.virtualPetConfig }
      : defaults;
  }

  saveStats(stats) {
    if (this.ctx && this.ctx.settingsController && typeof this.ctx.settingsController.applyUpdate === "function") {
      this.ctx.settingsController.applyUpdate("virtualPetStats", stats);
    }
  }

  recordActivity(weight = 1) {
    if (!this.isEnabled()) return;
    this.lastActiveTime = Date.now();
    this.activityCounter += (typeof weight === "number" ? weight : 1);
  }

  setPomodoroState(state) {
    this._pomodoroState = state;
  }

  addFatigue(amount) {
    if (!this.isEnabled()) return;
    const stats = this.getStats();
    stats.fatigue = Math.min(100, stats.fatigue + (typeof amount === "number" ? amount : 20));
    stats.lastUpdateAt = Date.now();
    this.saveStats(stats);
  }

  update() {
    if (!this.isEnabled()) return;

    const stats = this.getStats();
    const config = this.getConfig();
    const now = Date.now();
    const dnd = this.ctx && this.ctx.doNotDisturb;
    const startHour = config.lateNightStartHour !== undefined ? config.lateNightStartHour : 23;
    const endHour = config.lateNightEndHour !== undefined ? config.lateNightEndHour : 5;
    const hour = new Date().getHours();
    const isLateNight = hour >= startHour || hour < endHour;

    const elapsedMin = (now - stats.lastUpdateAt) / 60000;
    if (elapsedMin <= 0) return;

    const startHunger = stats.hunger;
    const hungerIncrease = elapsedMin * config.hungerDecayRate;
    stats.hunger = Math.min(100, stats.hunger + hungerIncrease);

    let fatigueDecayMultiplier = 1.0;
    if (this._pomodoroState === "shortBreak" || this._pomodoroState === "longBreak") {
      fatigueDecayMultiplier = 2.0;
    }

    const idleTime = now - this.lastActiveTime;
    if (this.activityCounter > 0 && idleTime < 30000) {
      const intensity = Math.min(3, 1 + this.activityCounter * 0.1);
      const fatigueIncrease = elapsedMin * config.fatigueIncreaseRate * intensity;
      stats.fatigue = Math.min(100, stats.fatigue + fatigueIncrease);
    } else {
      const fatigueDecrease = elapsedMin * config.fatigueDecayRate * fatigueDecayMultiplier;
      stats.fatigue = Math.max(0, stats.fatigue - fatigueDecrease);
    }

    const decayRate = config.affectionDecayRate !== undefined ? config.affectionDecayRate : 0.01;
    const oldAffection = stats.affection;
    stats.affection = Math.max(0, stats.affection - elapsedMin * decayRate);

    const starveMinutes = calculateStarveMinutes(startHunger, elapsedMin, config);
    const starveRate = config.starveAffectionDecayRate !== undefined ? config.starveAffectionDecayRate : 0.1;
    stats.affection = Math.max(0, stats.affection - starveMinutes * starveRate);

    this.activityCounter = 0;
    stats.lastUpdateAt = now;

    // ── 寻宝奇遇系统 (Treasure Hunt Event) ──
    if (stats.affection >= 60 && !isLateNight && !dnd) {
      const eventChance = Math.min(5, elapsedMin) * 0.025;
      if (Math.random() < eventChance) {
        let treasureText = "";
        let hasAward = false;

        const randAward = Math.random();
        if (randAward < 0.8) {
          const goldAmount = Math.floor(Math.random() * 21) + 10;
          stats.coins = (stats.coins || 0) + goldAmount;

          const template = typeof this.ctx.translate === "function" ? this.ctx.translate("petTreasureCoinsSpeech") : null;
          const defaultText = "主人！我在桌角捡到了 {coins} 个金币喵！送给你~|看！我寻宝找到了 {coins} 金币，全都塞进钱包啦！";
          const lines = (template || defaultText).split("|").filter(Boolean);
          const rawLine = lines[Math.floor(Math.random() * lines.length)];
          treasureText = rawLine.replace("{coins}", goldAmount);
          hasAward = true;
        } else {
          if (!stats.inventory) {
            stats.inventory = { "snack-fish": 0, "snack-drink": 0, "snack-catnip": 0 };
          } else {
            stats.inventory = { ...stats.inventory };
          }
          stats.inventory["snack-fish"] = (stats.inventory["snack-fish"] || 0) + 1;

          const template = typeof this.ctx.translate === "function" ? this.ctx.translate("petTreasureSnackSpeech") : null;
          const defaultText = "主人！我在抽屉里翻到了一个遗落的小鱼干喵！偷偷藏进你的背包啦~|发现好吃的！一个香喷喷的小鱼干，快收好！";
          const lines = (template || defaultText).split("|").filter(Boolean);
          treasureText = lines[Math.floor(Math.random() * lines.length)];
          hasAward = true;
        }

        if (hasAward) {
          if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
            this.ctx.sendToRenderer("show-speech", { text: treasureText, action: "happy" });
          }
          if (this.ctx && typeof this.ctx.playSound === "function") {
            this.ctx.playSound("powerup");
          }
        }
      }
    }

    this.saveStats(stats);

    if (stats.affection < 20 && oldAffection >= 20) {
      if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
        const lines = this.getCustomLines("customLowAffectionLines", "petLowAffectionLines") || "好久没摸我了…|你不喜欢我了吗？|想要主人抱抱~|亲密度太低了，理理我嘛！";
        const lineArr = lines.split("|").filter(Boolean);
        const line = lineArr[Math.floor(Math.random() * lineArr.length)];
        this.ctx.sendToRenderer("show-speech", { text: line, action: "attention", isWarning: true });
      }
    }

    // 亲密度低于 10% 信件处理
    const sadThres = config.sadLetterAffectionThreshold !== undefined ? config.sadLetterAffectionThreshold : 10;
    const sadDur = config.sadLetterTriggerDurationMs !== undefined ? config.sadLetterTriggerDurationMs : 1800000;
    if (stats.affection < sadThres) {
      if (!this._lowAffectionStartTime) {
        this._lowAffectionStartTime = Date.now();
      } else if (Date.now() - this._lowAffectionStartTime >= sadDur) {
        if (!this._hasSentLowAffectionLetter) {
          this._hasSentLowAffectionLetter = true;
          this._sendLowAffectionLetter();
        }
      }
    } else if (stats.affection >= 20) {
      this._hasSentLowAffectionLetter = false;
      this._lowAffectionStartTime = null;
    }

    // 深夜工作警告逻辑
    const activeThres = config.lateNightActiveThresholdMs !== undefined ? config.lateNightActiveThresholdMs : 300000;
    if (isLateNight && idleTime < activeThres) {
      const warningInterval = config.lateNightWarningIntervalMs !== undefined ? config.lateNightWarningIntervalMs : 900000;
      if (!this._lastLateNightWarningTime || now - this._lastLateNightWarningTime >= warningInterval) {
        this._lastLateNightWarningTime = now;
        this._sendLateNightWarning();
      }
    }

    // ── 过劳与摸鱼警告逻辑 ──

    // 1. 过劳警告逻辑 (超频 5 分钟，每 15 分钟触发一次)
    const currentLevel = activityMonitor.getTypingLevel();
    if (currentLevel === "hyperactive") {
      if (!this._hyperactiveStartTime) {
        this._hyperactiveStartTime = now;
      } else if (now - this._hyperactiveStartTime >= 300000) {
        if (!this._lastBurnoutWarningTime || now - this._lastBurnoutWarningTime >= 900000) {
          this._lastBurnoutWarningTime = now;
          if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
            const speech = this.getCustomLines(null, "petBurnoutSpeech");
            const lines = speech.split("|").filter(Boolean);
            const line = lines[Math.floor(Math.random() * lines.length)];
            if (typeof this.ctx.playSound === "function") {
              this.ctx.playSound("warning");
            }
            this.ctx.sendToRenderer("show-speech", { text: line, action: "exhausted", isWarning: true });
          }
        }
      }
    } else {
      this._hyperactiveStartTime = null;
    }

    // 2. 摸鱼警告逻辑 (闲置 10 分钟且未开启免打扰，每 10 分钟触发一次)
    if (!dnd) {
      if (idleTime >= 600000) {
        if (!this._lastSlackingWarningTime || now - this._lastSlackingWarningTime >= 600000) {
          this._lastSlackingWarningTime = now;
          if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
            const speech = this.getCustomLines(null, "petSlackingSpeech");
            const lines = speech.split("|").filter(Boolean);
            const line = lines[Math.floor(Math.random() * lines.length)];
            if (typeof this.ctx.playSound === "function") {
              this.ctx.playSound("warning");
            }
            this.ctx.sendToRenderer("show-speech", { text: line, action: "attention", isWarning: true });
          }
        }
      } else {
        this._lastSlackingWarningTime = 0;
      }
    }
  }

  _sendLateNightWarning() {
    if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
      const lines = this.getCustomLines("customLateNightLines", "petLateNightSpeech") || "主人，夜深了，该睡觉啦，不要熬夜哦！|太晚了……好困啊，我们去睡觉好不好？|熬夜伤身体，快去休息吧喵~";
      const lineArr = lines.split("|").filter(Boolean);
      const line = lineArr[Math.floor(Math.random() * lineArr.length)];
      const config = this.getConfig();
      const targetState = config.lateNightState || "dozing";
      this.ctx.sendToRenderer("show-speech", { text: line, action: targetState, isWarning: true });
    }
  }

  sendSedentaryWarning(intervalMin) {
    if (this.ctx && typeof this.ctx.sendToRenderer === "function") {
      const lines = this.getCustomLines("customSedentaryLines", "petSedentarySpeech") || "主人，您已经连续工作 {min} 分钟了！快起来喝口水，伸个腰，活动一下身体吧~";
      const lineArr = lines.split("|").filter(Boolean);
      let line = lineArr[Math.floor(Math.random() * lineArr.length)];
      const minStr = String(intervalMin || 60);
      line = line.replace(/{min}/g, minStr).replace(/\$1/g, minStr);
      const config = this.getConfig();
      const targetState = config.sedentaryReminderState || "attention";
      if (typeof this.ctx.playSound === "function") {
        this.ctx.playSound("warning");
      }
      this.ctx.sendToRenderer("show-speech", { text: line, action: targetState, isWarning: true });
    }
  }

  _sendLowAffectionLetter() {
    if (!this.ctx || typeof this.ctx.settingsController === "undefined") return;
    const controller = this.ctx.settingsController;
    const mailbox = [...(controller.get("mailbox") || [])];
    const today = (() => {
      const d = new Date();
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    })();
    const letterId = `pet_low_affection_${Date.now()}`;
    const translate = typeof this.ctx.translate === "function" ? this.ctx.translate : ((k) => null);

    mailbox.push({
      id: letterId,
      date: today,
      title: translate("letterPetSadTitle") || "来自宠物的伤心信",
      content: translate("letterPetSadContent") || "主人…最近为什么不理我了？我的亲密度快归零了。你是不喜欢我了吗？想要你多摸摸我，或者给我喂点好吃的，不然我就要伤心地离开你了…",
      read: false,
      type: "pet_sad"
    });
    controller.applyUpdate("mailbox", mailbox);
  }

  pet() {
    if (!this.isEnabled()) return { reaction: "attention" };
    const stats = this.getStats();
    const config = this.getConfig();

    let reaction = "attention";
    if (stats.fatigue > 80) {
      reaction = "annoyed";
      stats.affection = Math.max(0, stats.affection - 1);
    } else {
      stats.affection = Math.min(100, stats.affection + config.affectionIncreaseRate);
      if (stats.affection > 75 && Math.random() < 0.4) {
        reaction = "double";
      }
    }

    stats.lastUpdateAt = Date.now();
    this.saveStats(stats);
    return { reaction, stats };
  }

  feed() {
    if (!this.isEnabled()) return { reaction: "attention" };
    const stats = this.getStats();
    const config = this.getConfig();

    const feedHungerRed = config.feedHungerReduction !== undefined ? config.feedHungerReduction : 30;
    stats.hunger = Math.max(0, stats.hunger - feedHungerRed);
    stats.affection = Math.min(100, stats.affection + config.affectionIncreaseRate);

    stats.lastUpdateAt = Date.now();
    this.saveStats(stats);
    return { reaction: "attention", stats };
  }

  // 功能 C: 系统状态提示注入
  injectSystemHint(hintType, active = true, autoResetMs = 30000) {
    if (!Object.prototype.hasOwnProperty.call(this._systemHints, hintType)) return;
    this._systemHints[hintType] = active;

    if (active && autoResetMs > 0) {
      if (this._systemHintResetTimer) {
        clearTimeout(this._systemHintResetTimer);
      }
      this._systemHintResetTimer = setTimeout(() => {
        this._systemHints[hintType] = false;
        this._systemHintResetTimer = null;
      }, autoResetMs);
    }
  }

  getSystemHints() {
    return { ...this._systemHints };
  }

  // 功能 D: 眼部健康守卫增强
  onEyeExercise(exerciseType) {
    if (!this.isEnabled()) return { reaction: "attention" };
    const stats = this.getStats();
    const config = this.getConfig();

    const eyeFatigueRed = config.eyeExerciseFatigueReduction !== undefined ? config.eyeExerciseFatigueReduction : 3;
    const eyeAffectionMult = config.eyeExerciseAffectionMultiplier !== undefined ? config.eyeExerciseAffectionMultiplier : 0.5;
    stats.fatigue = Math.max(0, stats.fatigue - eyeFatigueRed);
    stats.affection = Math.min(100, stats.affection + config.affectionIncreaseRate * eyeAffectionMult);
    stats.lastUpdateAt = Date.now();
    this.saveStats(stats);

    return {
      reaction: "attention",
      exerciseType,
      stats,
    };
  }

  getLogicalState(currentSessionsState) {
    if (!this.isEnabled()) return null;

    const config = this.getConfig();
    const startHour = config.lateNightStartHour !== undefined ? config.lateNightStartHour : 23;
    const endHour = config.lateNightEndHour !== undefined ? config.lateNightEndHour : 5;
    const targetState = config.lateNightState || "dozing";

    const hour = new Date().getHours();
    const isLateNight = hour >= startHour || hour < endHour;

    if (isLateNight && currentSessionsState !== "sleeping" && currentSessionsState !== "idle") {
      return targetState;
    }

    const typingLevel = activityMonitor.getTypingLevel();
    if (typingLevel && typingLevel !== "idle" && currentSessionsState !== "sleeping") {
      return typingLevel;
    }

    if (currentSessionsState !== "idle" && currentSessionsState !== "sleeping" && currentSessionsState !== "dozing") {
      return null;
    }

    const stats = this.getStats();

    if (stats.hunger > 80) {
      return "hungry";
    }

    if (stats.fatigue > 85) {
      return "exhausted";
    }

    return null;
  }

  getCustomLines(configKey, defaultI18nKey) {
    const config = this.getConfig();
    if (config && config[configKey] && typeof config[configKey] === "string" && config[configKey].trim()) {
      return config[configKey].trim();
    }
    const translate = this.ctx && typeof this.ctx.translate === "function" ? this.ctx.translate : ((k) => k);
    return translate(defaultI18nKey);
  }

  getInteractionLines(action) {
    if (action === "pet") {
      return this.getCustomLines("customPetLines", "petLines");
    }
    if (action === "feed") {
      return this.getCustomLines("customFeedLines", "feedLines");
    }
    return "";
  }

  getLogicalStateLines(state) {
    if (state === "hungry") {
      return this.getCustomLines("customHungryLines", "petHungryLines");
    }
    if (state === "exhausted") {
      return this.getCustomLines("customExhaustedLines", "petExhaustedLines");
    }
    return "";
  }

  playGame(gameType) {
    if (!this.isEnabled()) return null;
    const stats = this.getStats();
    const config = this.getConfig();
    const translate = this.ctx && typeof this.ctx.translate === "function" ? this.ctx.translate : ((k) => k);

    let text = "";
    let reaction = "attention";
    let earnedCoins = 0;

    const winAff = config.gameWinAffectionReward !== undefined ? config.gameWinAffectionReward : 5;
    const winFat = config.gameWinFatigueReduction !== undefined ? config.gameWinFatigueReduction : 3;
    const loseAff = config.gameLoseAffectionReward !== undefined ? config.gameLoseAffectionReward : 2;
    const loseFat = config.gameLoseFatigueIncrease !== undefined ? config.gameLoseFatigueIncrease : 1;
    const tieAff = config.gameTieAffectionReward !== undefined ? config.gameTieAffectionReward : 3;

    if (gameType === "dice") {
      const p1 = Math.floor(Math.random() * 6) + 1; // user
      const p2 = Math.floor(Math.random() * 6) + 1; // pet
      const tDice = translate("gameDiceRoll") || "我们来投骰子！我投了 {p2} 点，主人投了 {p1} 点！";
      let baseText = tDice.replace("{p1}", p1).replace("{p2}", p2);

      if (p1 > p2) {
        stats.affection = Math.min(100, stats.affection + winAff);
        stats.fatigue = Math.max(0, stats.fatigue - winFat);
        earnedCoins = 5;
        const tWin = translate("gameWin") || "主人赢啦！亲密度 +5，疲劳值 -3！";
        text = `${baseText}\n${tWin}`;
        reaction = "double";
      } else if (p1 < p2) {
        stats.affection = Math.min(100, stats.affection + loseAff);
        stats.fatigue = Math.min(100, stats.fatigue + loseFat);
        earnedCoins = 1;
        const tLose = translate("gameLose") || "嘿嘿，我赢啦，主人要继续加油哦~ 亲密度 +2，疲劳值 +1！";
        text = `${baseText}\n${tLose}`;
        reaction = "annoyed";
      } else {
        stats.affection = Math.min(100, stats.affection + tieAff);
        earnedCoins = 3;
        const tTie = translate("gameTie") || "平局！我们真有默契~ 亲密度 +3！";
        text = `${baseText}\n${tTie}`;
        reaction = "attention";
      }
    } else if (gameType === "rps") {
      const choices = ["rock", "scissors", "paper"];
      const symbols = { rock: "👊", scissors: "✌", paper: "✋" };
      const uChoice = choices[Math.floor(Math.random() * choices.length)]; // user
      const pChoice = choices[Math.floor(Math.random() * choices.length)]; // pet

      const tRps = translate("gameRpsRoll") || "剪刀石头布！我出【{p}】，主人出【{u}】！";
      const uSym = translate(`gameSym_${uChoice}`) || symbols[uChoice];
      const pSym = translate(`gameSym_${pChoice}`) || symbols[pChoice];
      let baseText = tRps.replace("{u}", uSym).replace("{p}", pSym);

      if (uChoice === pChoice) {
        stats.affection = Math.min(100, stats.affection + tieAff);
        earnedCoins = 3;
        const tTie = translate("gameTie") || "平局！我们真有默契~ 亲密度 +3！";
        text = `${baseText}\n${tTie}`;
        reaction = "attention";
      } else if (
        (uChoice === "rock" && pChoice === "scissors") ||
        (uChoice === "scissors" && pChoice === "paper") ||
        (uChoice === "paper" && pChoice === "rock")
      ) {
        stats.affection = Math.min(100, stats.affection + winAff);
        stats.fatigue = Math.max(0, stats.fatigue - winFat);
        earnedCoins = 5;
        const tWin = translate("gameWin") || "主人赢啦！亲密度 +5，疲劳值 -3！";
        text = `${baseText}\n${tWin}`;
        reaction = "double";
      } else {
        stats.affection = Math.min(100, stats.affection + loseAff);
        stats.fatigue = Math.min(100, stats.fatigue + loseFat);
        earnedCoins = 1;
        const tLose = translate("gameLose") || "嘿嘿，我赢啦，主人要继续加油哦~ 亲密度 +2，疲劳值 +1！";
        text = `${baseText}\n${tLose}`;
        reaction = "annoyed";
      }
    } else if (gameType === "coin") {
      const coinResult = Math.random() < 0.49 ? "heads" : (Math.random() < 0.98 ? "tails" : "edge");
      const tCoin = translate("gameCoinFlip") || "我们来掷硬币！我猜正面，主人猜反面。开始扔啦！";
      const baseText = tCoin;

      if (coinResult === "edge") {
        stats.affection = Math.min(100, stats.affection + 10);
        stats.fatigue = Math.max(0, stats.fatigue - 5);
        earnedCoins = 20;
        const tEdge = translate("gameCoinEdge") || "天哪！硬币竟然立起来了！这概率也太低了吧~ 亲密度 +10，疲劳值 -5！";
        text = `${baseText}\n${tEdge}`;
        reaction = "double";
      } else if (coinResult === "tails") {
        stats.affection = Math.min(100, stats.affection + winAff);
        stats.fatigue = Math.max(0, stats.fatigue - winFat);
        earnedCoins = 5;
        const tWin = translate("gameCoinWin") || "硬币是反面！主人赢啦！亲密度 +5，疲劳值 -3！";
        text = `${baseText}\n${tWin}`;
        reaction = "double";
      } else {
        stats.affection = Math.min(100, stats.affection + loseAff);
        stats.fatigue = Math.min(100, stats.fatigue + loseFat);
        earnedCoins = 1;
        const tLose = translate("gameCoinLose") || "硬币是正面！我赢啦，主人真可惜~ 亲密度 +2，疲劳值 +1！";
        text = `${baseText}\n${tLose}`;
        reaction = "annoyed";
      }
    } else if (gameType === "paddle") {
      const rand = Math.random();
      let n = 0;
      if (rand < 0.05) {
        n = 10;
      } else if (rand < 0.50) {
        n = Math.floor(Math.random() * 5) + 5; // 5..9
      } else if (rand < 0.90) {
        n = Math.floor(Math.random() * 4) + 1; // 1..4
      } else {
        n = 0;
      }

      const tPaddle = translate("gamePaddleRoll") || "我们来玩打砖块！弹球飞了出去……啪啪啪击碎了 {n} 个砖块！";
      const baseText = tPaddle.replace("{n}", n);

      if (n === 10) {
        stats.affection = Math.min(100, stats.affection + 10);
        stats.fatigue = Math.max(0, stats.fatigue - 6);
        earnedCoins = 10;
        const tPerfect = translate("gamePaddlePerfect") || "完美通关！10 个砖块全部消除！亲密度 +10，疲劳值 -6！";
        text = `${baseText}\n${tPerfect}`;
        reaction = "double";
      } else if (n >= 5) {
        stats.affection = Math.min(100, stats.affection + winAff);
        stats.fatigue = Math.max(0, stats.fatigue - winFat);
        earnedCoins = 5;
        const tWin = translate("gamePaddleWin") || "表现不错！击碎了 {n} 个砖块！亲密度 +5，疲劳值 -3！";
        text = `${baseText}\n${tWin.replace("{n}", n)}`;
        reaction = "double";
      } else if (n >= 1) {
        stats.affection = Math.min(100, stats.affection + loseAff);
        stats.fatigue = Math.min(100, stats.fatigue + loseFat);
        earnedCoins = 1;
        const tLose = translate("gamePaddleLose") || "啊呀漏球了！只击碎了 {n} 个砖块。亲密度 +2，疲劳值 +1！";
        text = `${baseText}\n${tLose.replace("{n}", n)}`;
        reaction = "annoyed";
      } else {
        stats.affection = Math.min(100, stats.affection + 1);
        stats.fatigue = Math.min(100, stats.fatigue + 2);
        earnedCoins = 1;
        const tSuck = translate("gamePaddleSuck") || "开局即漏球！一个砖块都没打碎……亲密度 +1，疲劳值 +2！";
        text = `${baseText}\n${tSuck}`;
        reaction = "annoyed";
      }
    }

    stats.coins = (stats.coins || 0) + earnedCoins;
    stats.lastUpdateAt = Date.now();
    this.saveStats(stats);

    const coinsMsg = (translate("gameCoinsEarned") || "Received {c} coins! Current total: {total}")
      .replace("{c}", earnedCoins)
      .replace("{total}", stats.coins);
    text = `${text}\n${coinsMsg}`;

    return { text, reaction, stats };
  }
}

module.exports = new VirtualPet();
