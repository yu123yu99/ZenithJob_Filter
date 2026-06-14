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

test("buySnack and useSnack command logic in settings actions", () => {
  const { commandRegistry } = require("../src/settings-actions");
  const buySnack = commandRegistry.buySnack;
  const useSnack = commandRegistry.useSnack;

  // 1. buySnack 测试
  // 金币不足的情况
  const snapshotNoCoins = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 5, inventory: {} }
  };
  const resNoCoins = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotNoCoins });
  assert.strictEqual(resNoCoins.status, "error");
  assert.ok(resNoCoins.message.includes("Insufficient coins"));

  // 正常购买，金币扣减，增加背包库存
  const snapshotOk = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 15, inventory: { "snack-fish": 0 } }
  };
  const resOk = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotOk });
  assert.strictEqual(resOk.status, "ok");
  assert.strictEqual(resOk.commit.virtualPetStats.coins, 5);
  assert.strictEqual(resOk.commit.virtualPetStats.inventory["snack-fish"], 1);

  // 2. useSnack 测试
  // 背包库存不足的情况
  const snapshotNoInventory = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 5, inventory: { "snack-fish": 0 } }
  };
  const resNoInv = useSnack({ snackId: "snack-fish" }, { snapshot: snapshotNoInventory });
  assert.strictEqual(resNoInv.status, "error");
  assert.ok(resNoInv.message.includes("in inventory"));

  // 正常使用，减少库存，改变属性
  const snapshotUseOk = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 5, inventory: { "snack-fish": 2 } }
  };
  const resUseOk = useSnack({ snackId: "snack-fish" }, { snapshot: snapshotUseOk });
  assert.strictEqual(resUseOk.status, "ok");
  assert.strictEqual(resUseOk.commit.virtualPetStats.inventory["snack-fish"], 1);
  assert.strictEqual(resUseOk.commit.virtualPetStats.hunger, 15); // hungerReduce 35 => 50 - 35 = 15
  assert.strictEqual(resUseOk.commit.virtualPetStats.affection, 52); // affectionGain 2 => 50 + 2 = 52

  // 属性越界限制（下限为0，上限为100）
  const snapshotUseOOB = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 5, fatigue: 10, affection: 99, coins: 5, inventory: { "snack-fish": 1, "snack-drink": 1 } }
  };
  const resUseOOB = useSnack({ snackId: "snack-drink" }, { snapshot: snapshotUseOOB });
  assert.strictEqual(resUseOOB.status, "ok");
  assert.strictEqual(resUseOOB.commit.virtualPetStats.hunger, 0); // 5 - 10 = -5 => 0
  assert.strictEqual(resUseOOB.commit.virtualPetStats.fatigue, 0); // 10 - 30 = -20 => 0
  assert.strictEqual(resUseOOB.commit.virtualPetStats.affection, 100); // 99 + 5 = 104 => 100

  // 桌宠系统禁用的情况
  const snapshotDisabled = {
    virtualPetEnabled: false,
    virtualPetStats: { hunger: 50, fatigue: 50, affection: 50, coins: 20, inventory: { "snack-fish": 1 } }
  };
  const resDisabled = buySnack({ snackId: "snack-fish" }, { snapshot: snapshotDisabled });
  assert.strictEqual(resDisabled.status, "error");
  const resUseDisabled = useSnack({ snackId: "snack-fish" }, { snapshot: snapshotDisabled });
  assert.strictEqual(resUseDisabled.status, "error");
});

test("virtual pet burnout and slacking warning logic in update cycle", () => {
  const activityMonitor = require("../src/activity-monitor");
  let sentEvents = [];
  let lastUpdateAt = Date.now() - 60000;
  const mockCtx = {
    getPrefs: () => ({
      virtualPetEnabled: true,
      virtualPetConfig: {
        hungerDecayRate: 0.1,
        fatigueDecayRate: 0.1,
        affectionDecayRate: 0.01,
        lateNightStartHour: 24,
        lateNightEndHour: 0,
      },
      virtualPetStats: {
        hunger: 20,
        fatigue: 0,
        affection: 80,
        lastUpdateAt: lastUpdateAt
      }
    }),
    doNotDisturb: false,
    translate: (key) => key,
    sendToRenderer: (event, payload) => {
      if (event === "show-speech") {
        sentEvents.push(payload);
      }
    },
    settingsController: {
      applyUpdate: (key, val) => {
        if (key === "virtualPetStats") {
          lastUpdateAt = val.lastUpdateAt;
        }
      }
    },
    playedSounds: [],
    playSound: function(name) {
      this.playedSounds.push(name);
    }
  };

  virtualPet.init(mockCtx);
  
  // 1. 测试过劳提示 (Hyperactive)
  // 模拟 typingLevel 为 hyperactive
  const originalGetTypingLevel = activityMonitor.getTypingLevel;
  activityMonitor.getTypingLevel = () => "hyperactive";

  sentEvents = [];
  mockCtx.playedSounds = [];
  virtualPet._hyperactiveStartTime = Date.now() - 310000; // 模拟超频 5 分钟以上
  virtualPet._lastBurnoutWarningTime = 0; // 第一次警告
  lastUpdateAt = Date.now() - 60000; // 越过 elapsedMin <= 0 限制
  virtualPet.update();

  assert.strictEqual(sentEvents.length, 1);
  assert.strictEqual(sentEvents[0].action, "exhausted");
  assert.strictEqual(sentEvents[0].isWarning, true);
  assert.strictEqual(mockCtx.playedSounds.includes("warning"), true);

  // 2. 测试过劳冷却时间 (15 分钟内不再触发)
  sentEvents = [];
  lastUpdateAt = Date.now() - 60000; // 越过 elapsedMin <= 0 限制
  virtualPet.update(); // 此时 _lastBurnoutWarningTime 已经被设为刚刚的时间，未过 15 分钟
  assert.strictEqual(sentEvents.length, 0);

  // 3. 测试非 hyperactive 时重置超频开始时间
  activityMonitor.getTypingLevel = () => "coding";
  lastUpdateAt = Date.now() - 60000;
  virtualPet.update();
  assert.strictEqual(virtualPet._hyperactiveStartTime, null);

  // 4. 测试摸鱼督促警告 (闲置 10 分钟以上，每 10 分钟触发)
  activityMonitor.getTypingLevel = () => "idle";
  virtualPet.lastActiveTime = Date.now() - 610000; // 闲置 10 分钟以上
  virtualPet._lastSlackingWarningTime = 0;

  sentEvents = [];
  mockCtx.playedSounds = [];
  lastUpdateAt = Date.now() - 60000;
  virtualPet.update();
  assert.strictEqual(sentEvents.length, 1);
  assert.strictEqual(sentEvents[0].action, "attention");
  assert.strictEqual(sentEvents[0].isWarning, true);
  assert.strictEqual(mockCtx.playedSounds.includes("warning"), true);

  // 恢复 activityMonitor
  activityMonitor.getTypingLevel = originalGetTypingLevel;
});

test("sellSnack command logic in settings actions", () => {
  const { commandRegistry } = require("../src/settings-actions");
  const sellSnack = commandRegistry.sellSnack;

  // 1. 背包没有该零食时，出售报错
  const snapshotNoSnack = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, coins: 10, inventory: { "snack-fish": 0 } }
  };
  const resNoSnack = sellSnack({ snackId: "snack-fish" }, { snapshot: snapshotNoSnack });
  assert.strictEqual(resNoSnack.status, "error");
  assert.ok(resNoSnack.message.includes("No snack-fish in inventory"));

  // 2. 正常出售零食，扣减库存，返还金币折半（小鱼干原价10，返还5）
  const snapshotOk = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, coins: 10, inventory: { "snack-fish": 2 } }
  };
  const resOk = sellSnack({ snackId: "snack-fish" }, { snapshot: snapshotOk });
  assert.strictEqual(resOk.status, "ok");
  assert.strictEqual(resOk.commit.virtualPetStats.inventory["snack-fish"], 1);
  assert.strictEqual(resOk.commit.virtualPetStats.coins, 15); // 10 + 5 = 15

  // 3. 出售能量饮料（原价25，返还12金币）
  const snapshotDrink = {
    virtualPetEnabled: true,
    virtualPetStats: { hunger: 50, coins: 10, inventory: { "snack-drink": 1 } }
  };
  const resDrink = sellSnack({ snackId: "snack-drink" }, { snapshot: snapshotDrink });
  assert.strictEqual(resDrink.status, "ok");
  assert.strictEqual(resDrink.commit.virtualPetStats.inventory["snack-drink"], 0);
  assert.strictEqual(resDrink.commit.virtualPetStats.coins, 22); // 10 + 12 = 22

  // 4. 系统禁用时报错
  const snapshotDisabled = {
    virtualPetEnabled: false,
    virtualPetStats: { hunger: 50, coins: 10, inventory: { "snack-fish": 1 } }
  };
  const resDisabled = sellSnack({ snackId: "snack-fish" }, { snapshot: snapshotDisabled });
  assert.strictEqual(resDisabled.status, "error");
});

test("luckyDraw command logic in settings actions", () => {
  const { commandRegistry } = require("../src/settings-actions");
  const luckyDraw = commandRegistry.luckyDraw;

  // 1. 系统禁用时报错
  const snapshotDisabled = {
    virtualPetEnabled: false,
    virtualPetStats: { coins: 10, inventory: {} }
  };
  const resDisabled = luckyDraw({}, { snapshot: snapshotDisabled });
  assert.strictEqual(resDisabled.status, "error");

  // 2. 金币不足时报错
  const snapshotNoCoins = {
    virtualPetEnabled: true,
    virtualPetStats: { coins: 5, inventory: {} }
  };
  const resNoCoins = luckyDraw({}, { snapshot: snapshotNoCoins });
  assert.strictEqual(resNoCoins.status, "error");
  assert.ok(resNoCoins.message.includes("Insufficient coins"));

  // 3. 正常抽奖，各种概率分支测试
  const originalMathRandom = Math.random;
  try {
    const snapshotBase = {
      virtualPetEnabled: true,
      virtualPetStats: { coins: 20, inventory: { "snack-fish": 0, "snack-drink": 0, "snack-catnip": 0 } },
      unlockedThemes: []
    };

    // 分支 3.1: 抽中鱼 (p < 0.5)
    Math.random = () => 0.2;
    const resFish = luckyDraw({}, { snapshot: snapshotBase });
    assert.strictEqual(resFish.status, "ok");
    assert.strictEqual(resFish.type, "snack-fish");
    assert.strictEqual(resFish.commit.virtualPetStats.coins, 10);
    assert.strictEqual(resFish.commit.virtualPetStats.inventory["snack-fish"], 1);

    // 分支 3.2: 抽中能量饮料 (0.5 <= p < 0.75)
    Math.random = () => 0.6;
    const resDrink = luckyDraw({}, { snapshot: snapshotBase });
    assert.strictEqual(resDrink.status, "ok");
    assert.strictEqual(resDrink.type, "snack-drink");
    assert.strictEqual(resDrink.commit.virtualPetStats.coins, 10);
    assert.strictEqual(resDrink.commit.virtualPetStats.inventory["snack-drink"], 1);

    // 分支 3.3: 抽中猫草 (0.75 <= p < 0.9)
    Math.random = () => 0.8;
    const resCatnip = luckyDraw({}, { snapshot: snapshotBase });
    assert.strictEqual(resCatnip.status, "ok");
    assert.strictEqual(resCatnip.type, "snack-catnip");
    assert.strictEqual(resCatnip.commit.virtualPetStats.coins, 10);
    assert.strictEqual(resCatnip.commit.virtualPetStats.inventory["snack-catnip"], 1);

    // 分支 3.4: 抽中30金币 (0.9 <= p < 0.98)
    Math.random = () => 0.95;
    const resCoins = luckyDraw({}, { snapshot: snapshotBase });
    assert.strictEqual(resCoins.status, "ok");
    assert.strictEqual(resCoins.type, "coins");
    assert.strictEqual(resCoins.commit.virtualPetStats.coins, 40); // 20 - 10 + 30 = 40

    // 分支 3.5: 抽中黄金特效 (未解锁时)
    Math.random = () => 0.99;
    const resGoldNew = luckyDraw({}, { snapshot: snapshotBase });
    assert.strictEqual(resGoldNew.status, "ok");
    assert.strictEqual(resGoldNew.type, "gold-effect");
    assert.strictEqual(resGoldNew.commit.virtualPetStats.coins, 10);
    assert.deepStrictEqual(resGoldNew.commit.unlockedThemes, ["gold-effect"]);

    // 分支 3.6: 抽中黄金特效 (已解锁时)
    const snapshotUnlocked = {
      virtualPetEnabled: true,
      virtualPetStats: { coins: 20, inventory: {} },
      unlockedThemes: ["gold-effect"]
    };
    Math.random = () => 0.99;
    const resGoldOwned = luckyDraw({}, { snapshot: snapshotUnlocked });
    assert.strictEqual(resGoldOwned.status, "ok");
    assert.strictEqual(resGoldOwned.type, "gold-effect");
    assert.strictEqual(resGoldOwned.commit.virtualPetStats.coins, 60); // 20 - 10 + 50 = 60
    assert.strictEqual(resGoldOwned.commit.unlockedThemes, undefined); // 不重复 commit unlockedThemes

  } finally {
    Math.random = originalMathRandom;
  }
});

test("virtual pet treasure hunt random event", () => {
  const mockCtx = {
    prefs: {
      virtualPetEnabled: true,
      virtualPetStats: {
        hunger: 20,
        fatigue: 0,
        affection: 80,
        coins: 10,
        inventory: { "snack-fish": 0, "snack-drink": 0, "snack-catnip": 0 },
        lastUpdateAt: Date.now() - 300000,
      },
      virtualPetConfig: {},
    },
    getPrefs() { return this.prefs; },
    settingsController: {
      applyUpdate(key, val) {
        if (key === "virtualPetStats") {
          mockCtx.prefs.virtualPetStats = val;
        }
      }
    },
    playedSounds: [],
    playSound(name) { this.playedSounds.push(name); },
    sentEvents: [],
    sendToRenderer(channel, data) {
      if (channel === "show-speech") this.sentEvents.push(data);
    }
  };

  const virtualPet = require("../src/virtual-pet");
  virtualPet.init(mockCtx);
  mockCtx.prefs.virtualPetStats.lastUpdateAt = Date.now() - 300000;

  const originalRandom = Math.random;
  let randomCallCount = 0;
  Math.random = () => {
    randomCallCount++;
    if (randomCallCount === 1) return 0.01;
    if (randomCallCount === 2) return 0.5;
    if (randomCallCount === 3) return 0.5;
    return 0.5;
  };

  virtualPet.update();

  assert.ok(mockCtx.prefs.virtualPetStats.coins > 10, "coins should increase");
  assert.strictEqual(mockCtx.playedSounds.includes("powerup"), true, "should play powerup sound");
  assert.strictEqual(mockCtx.sentEvents.length, 1, "should send speech");
  assert.match(mockCtx.sentEvents[0].text, /金币/);

  mockCtx.playedSounds = [];
  mockCtx.sentEvents = [];
  mockCtx.prefs.virtualPetStats.lastUpdateAt = Date.now() - 300000;
  mockCtx.prefs.virtualPetStats.inventory["snack-fish"] = 0;
  randomCallCount = 0;
  Math.random = () => {
    randomCallCount++;
    if (randomCallCount === 1) return 0.01;
    if (randomCallCount === 2) return 0.9;
    return 0.5;
  };

  virtualPet.update();

  assert.strictEqual(mockCtx.prefs.virtualPetStats.inventory["snack-fish"], 1, "should award snack-fish");
  assert.strictEqual(mockCtx.playedSounds.includes("powerup"), true, "should play powerup sound");
  assert.strictEqual(mockCtx.sentEvents.length, 1, "should send speech");
  assert.match(mockCtx.sentEvents[0].text, /小鱼干/);

  Math.random = originalRandom;
});


