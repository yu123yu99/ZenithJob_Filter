"use strict";

const test = require("node:test");
const assert = require("node:assert");
const virtualPet = require("../src/virtual-pet");

test("virtual pet default state and config", () => {
  virtualPet.ctx = null;

  const stats = virtualPet.getStats();
  assert.strictEqual(stats.hunger, 20);
  assert.strictEqual(stats.fatigue, 0);
  assert.strictEqual(stats.affection, 50);

  const config = virtualPet.getConfig();
  assert.strictEqual(config.hungerDecayRate, 0.5);
  assert.strictEqual(config.fatigueIncreaseRate, 1.0);
});

test("virtual pet offline progression on init", () => {
  let committedUpdate = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 50,
        lastUpdateAt: Date.now() - 120000
      }
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      }
    }
  };

  virtualPet.init(mockCtx);

  assert.ok(committedUpdate !== null);
  assert.ok(Math.abs(committedUpdate.hunger - 21) < 0.1, `hunger expected ~21, got ${committedUpdate.hunger}`);
  assert.ok(Math.abs(committedUpdate.fatigue - 36) < 0.1, `fatigue expected ~36, got ${committedUpdate.fatigue}`);
});

test("virtual pet offline starvation uses configured threshold and only charges time above it", () => {
  let committedUpdate = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 10,
        fatigueDecayRate: 0,
        affectionDecayRate: 0,
        starveThreshold: 50,
        starveAffectionDecayRate: 2,
      },
      virtualPetStats: {
        hunger: 40,
        fatigue: 0,
        affection: 100,
        lastUpdateAt: Date.now() - 120000,
      },
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      },
    },
  };

  virtualPet.init(mockCtx);

  assert.ok(committedUpdate);
  assert.ok(Math.abs(committedUpdate.hunger - 60) < 0.2);
  assert.ok(
    Math.abs(committedUpdate.affection - 98) < 0.2,
    `only the second minute should starve, got affection=${committedUpdate.affection}`
  );
});

test("virtual pet update cycle", () => {
  let committedUpdate = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 50,
        lastUpdateAt: Date.now() - 60000
      }
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      }
    }
  };

  virtualPet.init(mockCtx);
  committedUpdate = null;

  virtualPet.activityCounter = 0;
  virtualPet.lastActiveTime = Date.now() - 40000;
  virtualPet.update();

  assert.ok(committedUpdate !== null);
  assert.ok(Math.abs(committedUpdate.hunger - 20.5) < 0.1, `hunger expected ~20.5, got ${committedUpdate.hunger}`);
  assert.ok(Math.abs(committedUpdate.fatigue - 38) < 0.1, `fatigue expected ~38, got ${committedUpdate.fatigue}`);

  committedUpdate = null;
  virtualPet.recordActivity();
  virtualPet.update();
  assert.ok(committedUpdate !== null);
  assert.ok(committedUpdate.fatigue > 38);
});

test("virtual pet interact (pet/feed) reactions", () => {
  let committedUpdate = null;
  let currentPrefs = {
    virtualPetEnabled: true,
    virtualPetConfig: {
      hungerDecayRate: 0.5,
      fatigueIncreaseRate: 1.0,
      fatigueDecayRate: 2.0,
      affectionIncreaseRate: 5.0,
    },
    virtualPetStats: {
      hunger: 50,
      fatigue: 0,
      affection: 50,
      lastUpdateAt: Date.now()
    }
  };
  const mockCtx = {
    getPrefs: () => currentPrefs,
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") {
          currentPrefs.virtualPetStats = val;
          committedUpdate = val;
        }
      }
    }
  };

  virtualPet.init(mockCtx);

  committedUpdate = null;
  const feedRes = virtualPet.feed();
  assert.strictEqual(feedRes.reaction, "attention");
  assert.ok(Math.abs(committedUpdate.hunger - 20) < 0.1, `hunger expected ~20, got ${committedUpdate.hunger}`);
  assert.ok(Math.abs(committedUpdate.affection - 55) < 0.1, `affection expected ~55, got ${committedUpdate.affection}`);

  committedUpdate = null;
  const petRes = virtualPet.pet();
  assert.ok(["attention", "double"].includes(petRes.reaction));
  assert.ok(Math.abs(committedUpdate.affection - 60) < 0.1, `affection expected ~60, got ${committedUpdate.affection}`);

  currentPrefs.virtualPetStats = {
    hunger: 50,
    fatigue: 90,
    affection: 50,
    lastUpdateAt: Date.now()
  };
  committedUpdate = null;

  const annoyedRes = virtualPet.pet();
  assert.strictEqual(annoyedRes.reaction, "annoyed");
  assert.strictEqual(committedUpdate.affection, 49);
});

test("virtual pet logical display state overrides", () => {
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        lateNightStartHour: 24,
        lateNightEndHour: 0,
      },
      virtualPetStats: {
        hunger: 90,
        fatigue: 0,
        affection: 50,
        lastUpdateAt: Date.now()
      }
    })
  };

  virtualPet.init(mockCtx);

  const state1 = virtualPet.getLogicalState("idle");
  assert.strictEqual(state1, "hungry");

  const state2 = virtualPet.getLogicalState("working");
  assert.strictEqual(state2, null);

  mockCtx.getPrefs = () => ({ virtualPetEnabled: false });
  virtualPet.init(mockCtx);
  assert.strictEqual(virtualPet.getLogicalState("idle"), null);
});

// 功能 C: 系统状态提示注入测试
test("virtual pet system hint injection", () => {
  virtualPet.ctx = null;
  virtualPet._systemHints.cpuHigh = false;
  virtualPet._systemHints.networkBusy = false;
  virtualPet._systemHints.clipboardBurst = false;

  virtualPet.injectSystemHint("cpuHigh", true, 0);
  assert.strictEqual(virtualPet._systemHints.cpuHigh, true);

  virtualPet.injectSystemHint("cpuHigh", false, 0);
  assert.strictEqual(virtualPet._systemHints.cpuHigh, false);

  virtualPet.injectSystemHint("clipboardBurst", true, 0);
  assert.strictEqual(virtualPet._systemHints.clipboardBurst, true);

  assert.doesNotThrow(() => {
    virtualPet.injectSystemHint("unknownHint", true, 0);
  });

  const hints = virtualPet.getSystemHints();
  assert.ok(typeof hints === "object");
  assert.ok(Object.prototype.hasOwnProperty.call(hints, "cpuHigh"));
});

// 功能 D: 眼部健康守卫增强测试
test("virtual pet eye exercise interaction", () => {
  let committedUpdate = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
      },
      virtualPetStats: {
        hunger: 30,
        fatigue: 50,
        affection: 60,
        lastUpdateAt: Date.now()
      }
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      }
    }
  };

  virtualPet.init(mockCtx);
  committedUpdate = null;

  const result = virtualPet.onEyeExercise("lookFar");
  assert.ok(result);
  assert.strictEqual(result.reaction, "attention");
  assert.strictEqual(result.exerciseType, "lookFar");

  assert.ok(committedUpdate !== null);
  assert.ok(committedUpdate.fatigue < 50);
  assert.ok(committedUpdate.affection > 60);

  virtualPet.ctx = null;
  const disabledResult = virtualPet.onEyeExercise("blink");
  assert.strictEqual(disabledResult.reaction, "attention");
});

test("virtual pet recordActivity with weight", () => {
  virtualPet.ctx = null;
  virtualPet.activityCounter = 0;

  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 50,
        lastUpdateAt: Date.now(),
      }
    }),
    settingsController: {
      applyUpdate: () => {}
    }
  };
  virtualPet.init(mockCtx);

  virtualPet.recordActivity(3.5);
  assert.strictEqual(virtualPet.activityCounter, 3.5);

  virtualPet.recordActivity(1.5);
  assert.strictEqual(virtualPet.activityCounter, 5.0);

  // default weight is 1
  virtualPet.recordActivity();
  assert.strictEqual(virtualPet.activityCounter, 6.0);
});

test("virtual pet addFatigue method", () => {
  let committedUpdate = null;
  let stats = {
    hunger: 20,
    fatigue: 40,
    affection: 50,
    lastUpdateAt: Date.now(),
  };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetStats: stats
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") {
          stats = val;
          committedUpdate = val;
        }
      }
    }
  };
  virtualPet.init(mockCtx);
  committedUpdate = null;

  virtualPet.addFatigue(25);
  assert.ok(committedUpdate !== null);
  assert.ok(Math.abs(committedUpdate.fatigue - 65) < 0.1, `expected fatigue ~65, got ${committedUpdate.fatigue}`);

  virtualPet.addFatigue(); // default 20
  assert.ok(Math.abs(committedUpdate.fatigue - 85) < 0.1, `expected fatigue ~85, got ${committedUpdate.fatigue}`);

  virtualPet.addFatigue(30); // clamp at 100
  assert.ok(Math.abs(committedUpdate.fatigue - 100) < 0.1, `expected fatigue ~100, got ${committedUpdate.fatigue}`);
});

test("virtual pet affection decay and low affection warning", () => {
  let committedUpdate = null;
  let speechSent = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
        affectionDecayRate: 0.1, // high decay for testing
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 20.05, // just above 20
        lastUpdateAt: Date.now() - 60000 // 1 min elapsed
      }
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      }
    },
    sendToRenderer: (channel, data) => {
      if (channel === "show-speech") speechSent = data;
    },
    translate: (k) => k === "petLowAffectionLines" ? "ALERT" : null
  };

  virtualPet.init(mockCtx);
  committedUpdate = null;
  speechSent = null;

  virtualPet.update();

  assert.ok(committedUpdate !== null);
  // affection should decay by 0.1 * 1 = 0.1, falling to 19.95
  assert.ok(committedUpdate.affection < 20);
  assert.ok(speechSent !== null);
  assert.strictEqual(speechSent.text, "ALERT");
  assert.strictEqual(speechSent.action, "attention");
  assert.strictEqual(speechSent.isWarning, true);
});

test("virtual pet pomodoro break rate recovery speedup", () => {
  let committedUpdate = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.5,
        fatigueIncreaseRate: 1.0,
        fatigueDecayRate: 2.0,
        affectionIncreaseRate: 5.0,
        affectionDecayRate: 0.01,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 50,
        lastUpdateAt: Date.now() - 60000 // 1 min elapsed
      }
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") committedUpdate = val;
      }
    }
  };

  virtualPet.init(mockCtx);

  // Set pomodoro to break state
  virtualPet.setPomodoroState("shortBreak");
  virtualPet.activityCounter = 0; // idle
  committedUpdate = null;
  virtualPet.update();

  assert.ok(committedUpdate !== null);
  // normal decay rate = 2.0. With break multiplier (2.0) = 4.0.
  // fatigue 40 - 4 = 36.
  assert.ok(Math.abs(committedUpdate.fatigue - 36) < 0.1, `expected ~36 fatigue, got ${committedUpdate.fatigue}`);

  // Set pomodoro to focus state
  virtualPet.init(mockCtx);
  virtualPet.setPomodoroState("focus");
  virtualPet.activityCounter = 0;
  committedUpdate = null;
  virtualPet.update();

  assert.ok(committedUpdate !== null);
  // normal decay rate = 2.0. With focus multiplier (1.0) = 2.0.
  // fatigue 40 - 2 = 38.
  assert.ok(Math.abs(committedUpdate.fatigue - 38) < 0.1, `expected ~38 fatigue, got ${committedUpdate.fatigue}`);
});

test("virtual pet late night working warnings and state override", () => {
  let speechSent = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        lateNightStartHour: 0, // 0-24 means always late night
        lateNightEndHour: 24,
        lateNightState: "annoyed",
        lateNightWarningIntervalMs: 5000,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 40,
        affection: 50,
        lastUpdateAt: Date.now() - 10000,
      }
    }),
    settingsController: {
      applyUpdate: () => {}
    },
    sendToRenderer: (channel, data) => {
      if (channel === "show-speech") speechSent = data;
    },
    translate: (k) => k === "petLateNightSpeech" ? "LATE_NIGHT_ALERT" : null
  };

  virtualPet.init(mockCtx);
  virtualPet.lastActiveTime = Date.now() - 1000; // active 1s ago
  virtualPet._lastLateNightWarningTime = 0;
  speechSent = null;

  // 1. Check getLogicalState override
  const resolvedState = virtualPet.getLogicalState("working");
  assert.strictEqual(resolvedState, "annoyed");

  // 2. Check update trigger speech
  virtualPet.update();
  assert.ok(speechSent !== null);
  assert.strictEqual(speechSent.text, "LATE_NIGHT_ALERT");
  assert.strictEqual(speechSent.action, "annoyed");
});

test("virtual pet low affection sad mailbox letter trigger", () => {
  let committedMailbox = null;
  let stats = {
    hunger: 20,
    fatigue: 40,
    affection: 8.0, // below 10%
    lastUpdateAt: Date.now() - 60000,
  };
  let mailbox = [];

  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        affectionDecayRate: 0.01,
      },
      virtualPetStats: stats,
      mailbox: mailbox,
    }),
    settingsController: {
      get: (key) => key === "mailbox" ? mailbox : null,
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") stats = val;
        if (key === "mailbox") {
          mailbox = val;
          committedMailbox = val;
        }
      }
    },
    translate: (k) => k
  };

  virtualPet.init(mockCtx);
  virtualPet._lowAffectionStartTime = null;
  virtualPet._hasSentLowAffectionLetter = false;
  stats.lastUpdateAt = Date.now() - 60000; // Reset lastUpdateAt to bypass elapsedMin <= 0

  // First update sets the low affection timer
  virtualPet.update();
  assert.ok(virtualPet._lowAffectionStartTime !== null);
  assert.strictEqual(virtualPet._hasSentLowAffectionLetter, false);
  assert.strictEqual(committedMailbox, null);

  // Travel time forward by 31 minutes
  virtualPet._lowAffectionStartTime = Date.now() - 1900000;
  stats.lastUpdateAt = Date.now() - 60000;

  // Second update triggers the letter
  virtualPet.update();
  assert.strictEqual(virtualPet._hasSentLowAffectionLetter, true);
  assert.ok(committedMailbox !== null);
  assert.strictEqual(committedMailbox.length, 1);
  assert.strictEqual(committedMailbox[0].type, "pet_sad");
  assert.strictEqual(committedMailbox[0].title, "letterPetSadTitle");

  // Affection recovers above 20% resets the flag
  stats.affection = 25.0;
  stats.lastUpdateAt = Date.now() - 60000;
  virtualPet.update();
  assert.strictEqual(virtualPet._hasSentLowAffectionLetter, false);
  assert.strictEqual(virtualPet._lowAffectionStartTime, null);
});

test("virtual pet custom speech lines prioritisation", () => {
  virtualPet.ctx = null;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        customPetLines: "CUSTOM_PET_SPEECH",
        customFeedLines: "CUSTOM_FEED_SPEECH",
        customLowAffectionLines: "CUSTOM_LOW_AFF_SPEECH",
        customHungryLines: "CUSTOM_HUNGRY_SPEECH",
        customExhaustedLines: "CUSTOM_EXHAUSTED_SPEECH",
        customLateNightLines: "CUSTOM_LATE_NIGHT_SPEECH",
      }
    }),
    translate: (k) => `DEFAULT_${k}`
  };
  virtualPet.init(mockCtx);

  assert.strictEqual(virtualPet.getInteractionLines("pet"), "CUSTOM_PET_SPEECH");
  assert.strictEqual(virtualPet.getInteractionLines("feed"), "CUSTOM_FEED_SPEECH");
  assert.strictEqual(virtualPet.getLogicalStateLines("hungry"), "CUSTOM_HUNGRY_SPEECH");
  assert.strictEqual(virtualPet.getLogicalStateLines("exhausted"), "CUSTOM_EXHAUSTED_SPEECH");

  // Test fallback when custom lines are empty
  const mockCtxFallback = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        customPetLines: "",
        customFeedLines: "",
      }
    }),
    translate: (k) => `DEFAULT_${k}`
  };
  virtualPet.init(mockCtxFallback);
  assert.strictEqual(virtualPet.getInteractionLines("pet"), "DEFAULT_petLines");
  assert.strictEqual(virtualPet.getInteractionLines("feed"), "DEFAULT_feedLines");
});

test("virtual pet play game interactions (dice/rps)", () => {
  let stats = {
    hunger: 50,
    fatigue: 50,
    affection: 50,
    lastUpdateAt: Date.now()
  };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetStats: stats
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") stats = val;
      }
    },
    translate: (k) => k
  };

  virtualPet.init(mockCtx);

  // Play Dice Roll
  const diceRes = virtualPet.playGame("dice");
  assert.ok(diceRes);
  assert.ok(diceRes.text.includes("gameDiceRoll"));
  assert.ok(["attention", "annoyed", "double"].includes(diceRes.reaction));

  // Affirm stat updates occurred
  assert.notStrictEqual(stats.affection, 50);

  // Reset stats
  stats.affection = 50;
  stats.fatigue = 50;

  // Play Rock-Paper-Scissors
  const rpsRes = virtualPet.playGame("rps");
  assert.ok(rpsRes);
  assert.ok(rpsRes.text.includes("gameRpsRoll"));
  assert.ok(["attention", "annoyed", "double"].includes(rpsRes.reaction));
  assert.notStrictEqual(stats.affection, 50);

  // Reset stats
  stats.affection = 50;
  stats.fatigue = 50;

  // Play Coin Flip
  const coinRes = virtualPet.playGame("coin");
  assert.ok(coinRes);
  assert.ok(coinRes.text.includes("gameCoinFlip") || coinRes.text.includes("硬币"));
  assert.ok(["attention", "annoyed", "double"].includes(coinRes.reaction));
  assert.notStrictEqual(stats.affection, 50);
});

test("virtual pet respects custom parameters from config", () => {
  let stats = {
    hunger: 92,
    fatigue: 50,
    affection: 50,
    lastUpdateAt: Date.now() - 60000 // 1 min elapsed
  };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        starveThreshold: 90,
        starveAffectionDecayRate: 0.5,
        feedHungerReduction: 50,
        eyeExerciseFatigueReduction: 10,
        eyeExerciseAffectionMultiplier: 2.0,
        gameWinAffectionReward: 10,
        gameWinFatigueReduction: 8,
      },
      virtualPetStats: stats
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") stats = val;
      }
    },
    translate: (k) => k
  };

  virtualPet.init(mockCtx);

  // 1. 测试自定义饥饿阈值与衰减率 (starveThreshold=90, starveAffectionDecayRate=0.5)
  // 饥饿度为 92 >= 90，1 分钟应该衰减 0.5 亲密度。加上基础的 affectionDecayRate=0.01，
  // 总共应该衰减 0.51 亲密度。所以 50 - 0.51 = 49.49
  assert.ok(Math.abs(stats.affection - 49.49) < 0.01, `expected ~49.49 affection, got ${stats.affection}`);

  // 2. 测试自定义喂食饥饿削减量 (feedHungerReduction=50)
  // 此时饥饿度为 92，喂食后应当变成 92 - 50 = 42
  stats.hunger = 92;
  virtualPet.feed();
  assert.strictEqual(stats.hunger, 42);

  // 3. 测试眼部练习 (eyeExerciseFatigueReduction=10, eyeExerciseAffectionMultiplier=2.0)
  // 疲劳 50 - 10 = 40。亲密度增加 config.affectionIncreaseRate (默认5.0) * 2.0 = 10.0
  stats.fatigue = 50;
  stats.affection = 50;
  virtualPet.onEyeExercise("blink");
  assert.strictEqual(stats.fatigue, 40);
  assert.strictEqual(stats.affection, 60);

  // 4. 测试小游戏胜负收益自定义 (gameWinAffectionReward=10, gameWinFatigueReduction=8)
  const originalMathRandom = Math.random;
  try {
    let randIdx = 0;
    Math.random = () => {
      randIdx++;
      return randIdx === 1 ? 0.95 : 0.05; // 6 和 1，让用户必赢
    };
    stats.affection = 50;
    stats.fatigue = 50;
    virtualPet.playGame("dice");
    // 赢了应该加 10 亲密度，减 8 疲劳值
    assert.strictEqual(stats.affection, 60);
    assert.strictEqual(stats.fatigue, 42);
  } finally {
    Math.random = originalMathRandom;
  }
});

test("virtual pet play game interactions (paddle)", () => {
  let stats = {
    hunger: 50,
    fatigue: 50,
    affection: 50,
    lastUpdateAt: Date.now()
  };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetStats: stats
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") stats = val;
      }
    },
    translate: (k) => k
  };

  virtualPet.init(mockCtx);

  const originalMathRandom = Math.random;
  try {
    // 1. 触发 Perfect (概率 < 0.05): Math.random() = 0.02
    Math.random = () => 0.02;
    stats.affection = 50;
    stats.fatigue = 50;
    const resPerfect = virtualPet.playGame("paddle");
    assert.ok(resPerfect);
    assert.strictEqual(stats.affection, 60); // 50 + 10 = 60
    assert.strictEqual(stats.fatigue, 44); // 50 - 6 = 44
    assert.strictEqual(resPerfect.reaction, "double");
    assert.ok(resPerfect.text.includes("gamePaddlePerfect") || resPerfect.text.includes("完美"));

    // 2. 触发 Win (概率 0.05 <= p < 0.50): Math.random() 第一个值为 0.2
    // 第二个 Math.random() 用于随机决定打碎砖块数 5..9. 假设返回 0.4 => Math.floor(0.4 * 5) + 5 = 7
    let randCalls = 0;
    Math.random = () => {
      randCalls++;
      if (randCalls === 1) return 0.2;
      return 0.4;
    };
    stats.affection = 50;
    stats.fatigue = 50;
    const resWin = virtualPet.playGame("paddle");
    assert.ok(resWin);
    assert.strictEqual(stats.affection, 55); // 50 + 5 = 55
    assert.strictEqual(stats.fatigue, 47); // 50 - 3 = 47
    assert.strictEqual(resWin.reaction, "double");
    assert.ok(resWin.text.includes("gamePaddleWin") || resWin.text.includes("不错"));

    // 3. 触发 Lose (概率 0.50 <= p < 0.90): Math.random() 第一个值为 0.7
    // 第二个 Math.random() 用于随机决定打碎砖块数 1..4. 假设返回 0.5 => Math.floor(0.5 * 4) + 1 = 3
    randCalls = 0;
    Math.random = () => {
      randCalls++;
      if (randCalls === 1) return 0.7;
      return 0.5;
    };
    stats.affection = 50;
    stats.fatigue = 50;
    const resLose = virtualPet.playGame("paddle");
    assert.ok(resLose);
    assert.strictEqual(stats.affection, 52); // 50 + 2 = 52
    assert.strictEqual(stats.fatigue, 51); // 50 + 1 = 51
    assert.strictEqual(resLose.reaction, "annoyed");
    assert.ok(resLose.text.includes("gamePaddleLose") || resLose.text.includes("漏球"));

    // 4. 触发 Suck (概率 p >= 0.90): Math.random() = 0.95
    Math.random = () => 0.95;
    stats.affection = 50;
    stats.fatigue = 50;
    const resSuck = virtualPet.playGame("paddle");
    assert.ok(resSuck);
    assert.strictEqual(stats.affection, 51); // 50 + 1 = 51
    assert.strictEqual(stats.fatigue, 52); // 50 + 2 = 52
    assert.strictEqual(resSuck.reaction, "annoyed");
    assert.ok(resSuck.text.includes("gamePaddleSuck") || resSuck.text.includes("一个砖块都没打碎"));

  } finally {
    Math.random = originalMathRandom;
  }
});

test("virtual pet WPM and typing level logical state resolution", () => {
  const activityMonitor = require("../src/activity-monitor");
  activityMonitor.activityTimestamps = [];
  activityMonitor.lastActivityAt = Date.now();
  
  assert.strictEqual(activityMonitor.getWPM(), 0);
  assert.strictEqual(activityMonitor.getTypingLevel(), "idle");
  
  for (let i = 0; i < 10; i++) {
    activityMonitor.recordActivity();
  }
  assert.strictEqual(activityMonitor.getWPM(), 10);
  assert.strictEqual(activityMonitor.getTypingLevel(), "thoughtful");
  
  activityMonitor.activityTimestamps = [];
  for (let i = 0; i < 40; i++) {
    activityMonitor.activityTimestamps.push(Date.now());
  }
  assert.strictEqual(activityMonitor.getWPM(), 40);
  assert.strictEqual(activityMonitor.getTypingLevel(), "coding");
  
  activityMonitor.activityTimestamps = [];
  for (let i = 0; i < 80; i++) {
    activityMonitor.activityTimestamps.push(Date.now());
  }
  assert.strictEqual(activityMonitor.getWPM(), 80);
  assert.strictEqual(activityMonitor.getTypingLevel(), "hyperactive");
  
  let stats = { hunger: 20, fatigue: 0, affection: 50, coins: 0 };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        lateNightStartHour: 24,
        lateNightEndHour: 0,
      },
      virtualPetStats: stats
    })
  };
  virtualPet.init(mockCtx);
  
  const state = virtualPet.getLogicalState("working");
  assert.strictEqual(state, "hyperactive");
});

test("virtual pet play game coins reward persistence", () => {
  let stats = {
    hunger: 50,
    fatigue: 50,
    affection: 50,
    coins: 10,
    lastUpdateAt: Date.now()
  };
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetStats: stats
    }),
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") stats = val;
      }
    },
    translate: (k) => k
  };

  virtualPet.init(mockCtx);

  const originalMathRandom = Math.random;
  try {
    let randIdx = 0;
    Math.random = () => {
      randIdx++;
      return randIdx === 1 ? 0.95 : 0.05;
    };
    
    stats.coins = 10;
    const res = virtualPet.playGame("dice");
    assert.ok(res);
    assert.strictEqual(stats.coins, 15);
    assert.ok(res.text.includes("gameCoinsEarned") || res.text.includes("获得") || res.text.includes("coins"));
  } finally {
    Math.random = originalMathRandom;
  }
});

test("buySnack command logic in settings actions", () => {
  const { commandRegistry } = require("../src/settings-actions");
  const buySnack = commandRegistry.buySnack;
  
  // 1. 金币不足的情况
  const snapshotNoCoins = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 5 }
  };
  const resNoCoins = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotNoCoins });
  assert.strictEqual(resNoCoins.status, "error");
  assert.ok(resNoCoins.message.includes("Insufficient coins"));

  // 2. 正常购买并使用的属性改变
  const snapshotOk = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 15 }
  };
  const resOk = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotOk });
  assert.strictEqual(resOk.status, "ok");
  assert.strictEqual(resOk.commit.virtualPetStats.coins, 5);
  assert.strictEqual(resOk.commit.virtualPetStats.hunger, 15);
  assert.strictEqual(resOk.commit.virtualPetStats.affection, 52);

  // 3. 属性越界限制（下限为0，上限为100）
  const snapshotOOB = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 5, fatigue: 10, affection: 98, coins: 30 }
  };
  const resOOB = buySnack({ snackId: "snack-drink" }, { snapshot: snapshotOOB });
  assert.strictEqual(resOOB.status, "ok");
  assert.strictEqual(resOOB.commit.virtualPetStats.coins, 5);
  assert.strictEqual(resOOB.commit.virtualPetStats.hunger, 0);
  assert.strictEqual(resOOB.commit.virtualPetStats.fatigue, 0);
  assert.strictEqual(resOOB.commit.virtualPetStats.affection, 100);

  // 4. 桌宠系统禁用的情况
  const snapshotDisabled = {
    virtualPetEnabled: false,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 20 }
  };
  const resDisabled = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotDisabled });
  assert.strictEqual(resDisabled.status, "error");
});


