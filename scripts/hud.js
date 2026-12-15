let timerDisplay = null;
let healthDisplay = null;
let healthMeter = null;
let healthFill = null;
let deathDisplay = null;
let levelDisplay = null;
let xpDisplay = null;
let xpMeter = null;
let xpFill = null;
let elapsedSeconds = 0;
let lastDisplayedSeconds = -1;
let healthRefreshElapsed = 0;
let lastDisplayedHealth = null;
let lastDisplayedMaximumHealth = null;
let defaultMaximumHealth = 10;
let timerRunning = false;
let monsterDefeatQueue = Promise.resolve();
let abilitySlots = [];
let stopListeningForAbilityKeys = null;
const xpPerMonster = 5;
const xpPerLevel = 100;
const abilityCooldownSeconds = 60;

function formatElapsedTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatHealth(health) {
  return Number.isInteger(health) ? String(health) : health.toFixed(1);
}

async function updateHealthDisplay() {
  const maximumHealth = await game.state.get("playerMaxHealth", defaultMaximumHealth);
  if (!Number.isFinite(maximumHealth) || maximumHealth <= 0) {
    throw new RangeError("HUD health requires playerHealth to be greater than zero.");
  }

  const health = await game.state.get("playerHealth", maximumHealth);
  if (!Number.isFinite(health)) {
    throw new TypeError("HUD health state must be a finite number.");
  }

  const displayedHealth = Math.max(0, Math.min(health, maximumHealth));
  if (displayedHealth === 0) timerRunning = false;
  if (displayedHealth === lastDisplayedHealth && maximumHealth === lastDisplayedMaximumHealth) return;

  lastDisplayedHealth = displayedHealth;
  lastDisplayedMaximumHealth = maximumHealth;
  const ratio = displayedHealth / maximumHealth;
  await healthDisplay.setTextContent(`${formatHealth(displayedHealth)} / ${formatHealth(maximumHealth)}`);
  await healthMeter.setAttribute("aria-valuemax", String(maximumHealth));
  await healthMeter.setAttribute("aria-valuenow", String(displayedHealth));
  await healthFill.setAttribute("style", `width: ${ratio * 100}%;`);
}

async function updateExperienceDisplay(totalXP) {
  if (!Number.isInteger(totalXP) || totalXP < 0) {
    throw new RangeError("HUD experience must be a non-negative integer.");
  }

  const level = Math.floor(totalXP / xpPerLevel) + 1;
  const levelXP = totalXP % xpPerLevel;
  await game.state.set("playerLevel", level);
  await levelDisplay.setTextContent(`Level ${level}`);
  await xpDisplay.setTextContent(`${levelXP} / ${xpPerLevel} XP`);
  await xpMeter.setAttribute("aria-valuenow", String(levelXP));
  await xpFill.setAttribute("style", `width: ${levelXP}%;`);
}

async function updateAbilitySlot(slot) {
  const progress = Math.min(1, slot.elapsedSeconds / abilityCooldownSeconds);
  const percentage = Math.floor(progress * 100);
  const ready = progress >= 1;
  if (slot.displayedPercent !== percentage) {
    slot.displayedPercent = percentage;
    await slot.fill.setAttribute("style", `height: ${percentage}%;`);
    await slot.fill.setAttribute("aria-valuenow", String(percentage));
  }

  if (slot.ready !== ready) {
    slot.ready = ready;
    await slot.button.setAttribute("class", ready ? "power power--ready" : "power");
    await slot.button.setAttribute("aria-disabled", String(!ready));
  }
}

async function activateAbility(index) {
  const slot = abilitySlots[index];
  if (!slot || slot.elapsedSeconds < abilityCooldownSeconds) return;

  slot.elapsedSeconds = 0;
  await updateAbilitySlot(slot);
}

async function initializeAbilitySlots(hud) {
  const buttons = await hud.querySelectorAll(".power");
  if (buttons.length !== 5) {
    throw new Error("HUD requires exactly five ability slots.");
  }

  abilitySlots = [];
  for (let index = 0; index < buttons.length; index++) {
    const button = buttons[index];
    const fill = await button.querySelector(".power__charge");
    if (!fill) {
      throw new Error(`HUD ability slot ${index + 1} requires a cooldown progress element.`);
    }

    const slot = {
      button,
      fill,
      elapsedSeconds: 0,
      ready: false,
      displayedPercent: -1,
      clickHandler: async () => activateAbility(index)
    };
    abilitySlots.push(slot);
    await button.addEventListener("click", slot.clickHandler);
    await updateAbilitySlot(slot);
  }
}

const stopListeningForMonsterDefeated = game.signals.on("monster-defeated", () => {
  monsterDefeatQueue = monsterDefeatQueue.then(async () => {
    const deathCount = await game.state.get("deathCount", 0);
    if (!Number.isInteger(deathCount) || deathCount < 0) {
      throw new RangeError("HUD death count state must be a non-negative integer.");
    }

    const totalXP = await game.state.get("playerXP", 0);
    if (!Number.isInteger(totalXP) || totalXP < 0) {
      throw new RangeError("HUD experience state must be a non-negative integer.");
    }

    const nextDeathCount = deathCount + 1;
    const nextTotalXP = totalXP + xpPerMonster;
    await game.state.set("deathCount", nextDeathCount);
    await game.state.set("playerXP", nextTotalXP);
    if (deathDisplay) {
      await deathDisplay.setTextContent(String(nextDeathCount));
    }
    if (levelDisplay && xpDisplay && xpMeter && xpFill) {
      await updateExperienceDisplay(nextTotalXP);
    }
  });
  return monsterDefeatQueue;
});

const stopListeningForPlayerDefeated = game.signals.on("player-defeated", () => {
  timerRunning = false;
});

game.onStart(async () => {
  const hud = scene.getNode("2D UI");
  if (!hud) {
    throw new Error("HUD requires the 2D UI node.");
  }

  timerDisplay = await hud.querySelector("#timer");
  if (!timerDisplay) {
    throw new Error("HUD requires an element with id 'timer'.");
  }

  healthDisplay = await hud.querySelector("#health-value");
  healthMeter = await hud.querySelector("#health-meter");
  healthFill = await hud.querySelector("#health-fill");
  if (!healthDisplay || !healthMeter || !healthFill) {
    throw new Error("HUD requires health value, meter, and fill elements.");
  }
  defaultMaximumHealth = Number(await healthMeter.getAttribute("aria-valuemax"));
  if (!Number.isFinite(defaultMaximumHealth) || defaultMaximumHealth <= 0) {
    throw new RangeError("HUD health meter requires a positive aria-valuemax.");
  }

  deathDisplay = await hud.querySelector("#death-count");
  if (!deathDisplay) {
    throw new Error("HUD requires an element with id 'death-count'.");
  }

  levelDisplay = await hud.querySelector("#player-level");
  xpDisplay = await hud.querySelector("#xp-value");
  xpMeter = await hud.querySelector("#xp-meter");
  xpFill = await hud.querySelector("#xp-fill");
  if (!levelDisplay || !xpDisplay || !xpMeter || !xpFill) {
    throw new Error("HUD requires level and experience display elements.");
  }

  await initializeAbilitySlots(hud);
  const stopListening = game.input.on("pressed", async ({ device, control }) => {
    if (device !== "keyboard" || !/^[1-5]$/.test(control)) return;
    await activateAbility(Number(control) - 1);
  });
  stopListeningForAbilityKeys = typeof stopListening === "function" ? stopListening : null;

  await monsterDefeatQueue;
  await game.state.set("deathCount", 0);
  await game.state.set("playerXP", 0);
  await deathDisplay.setTextContent("0");
  await updateExperienceDisplay(0);

  elapsedSeconds = 0;
  lastDisplayedSeconds = 0;
  healthRefreshElapsed = 0;
  lastDisplayedHealth = null;
  lastDisplayedMaximumHealth = null;
  timerRunning = true;
  await timerDisplay.setTextContent(formatElapsedTime(elapsedSeconds));
  await updateHealthDisplay();
});

game.onUpdate(async ({ deltaSeconds }) => {
  if (!timerDisplay) return;

  healthRefreshElapsed += deltaSeconds;
  if (healthRefreshElapsed >= 0.1) {
    const refreshSeconds = healthRefreshElapsed;
    healthRefreshElapsed = 0;
    await updateHealthDisplay();
    for (const slot of abilitySlots) {
      if (slot.elapsedSeconds >= abilityCooldownSeconds) continue;
      slot.elapsedSeconds = Math.min(abilityCooldownSeconds, slot.elapsedSeconds + refreshSeconds);
      await updateAbilitySlot(slot);
    }
  }

  if (timerRunning) elapsedSeconds += deltaSeconds;
  const displayedSeconds = Math.floor(elapsedSeconds);
  if (displayedSeconds === lastDisplayedSeconds) return;

  lastDisplayedSeconds = displayedSeconds;
  await timerDisplay.setTextContent(formatElapsedTime(displayedSeconds));
});

game.onStop(async () => {
  stopListeningForMonsterDefeated();
  stopListeningForPlayerDefeated();
  if (stopListeningForAbilityKeys) stopListeningForAbilityKeys();
  stopListeningForAbilityKeys = null;
  for (const slot of abilitySlots) {
    await slot.button.removeEventListener("click", slot.clickHandler);
  }
  abilitySlots = [];
  timerDisplay = null;
  healthDisplay = null;
  healthMeter = null;
  healthFill = null;
  deathDisplay = null;
  levelDisplay = null;
  xpDisplay = null;
  xpMeter = null;
  xpFill = null;
  elapsedSeconds = 0;
  lastDisplayedSeconds = -1;
  healthRefreshElapsed = 0;
  lastDisplayedHealth = null;
  lastDisplayedMaximumHealth = null;
  timerRunning = false;
});
