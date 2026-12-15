const levelUpNode = scene.getNode("Level Up");

if (!levelUpNode || levelUpNode.type !== "ui") {
  throw new Error("Level-up screen requires a Level Up UI node.");
}

const xpPerLevel = 100;
let popup = null;
let upgradeButtons = [];
let upgradeClickHandlers = [];
let xpCheckElapsedSeconds = 0;
let uiInitializationElapsedSeconds = 0;
let nextLevelXP = xpPerLevel;
let initialized = false;
let popupVisible = false;

async function showLevelUp() {
  if (!popup || popupVisible) return;

  popupVisible = true;
  for (let index = 0; index < upgradeButtons.length; index++) {
    const selected = index === 0;
    await upgradeButtons[index].setAttribute("class", selected ? "upgrade is-selected" : "upgrade");
    await upgradeButtons[index].setAttribute("aria-pressed", String(selected));
  }
  await popup.removeAttribute("hidden");
}

async function chooseUpgrade(upgrade) {
  if (!popup || !popupVisible) return;

  for (const option of upgradeButtons) {
    const selected = option === upgrade;
    await option.setAttribute("class", selected ? "upgrade is-selected" : "upgrade");
    await option.setAttribute("aria-pressed", String(selected));
  }

  nextLevelXP += xpPerLevel;
  await popup.setAttribute("hidden", "");
  popupVisible = false;
}

async function initializeLevelUpUI() {
  const popupElement = await levelUpNode.querySelector(".screen");
  const buttons = await levelUpNode.querySelectorAll(".upgrade");
  if (!popupElement || buttons.length !== 3) {
    throw new Error("Level-up screen requires its popup and exactly three upgrade buttons.");
  }

  await popupElement.setAttribute("hidden", "");
  popup = popupElement;
  upgradeButtons = buttons;
  for (const button of upgradeButtons) {
    const clickHandler = () => chooseUpgrade(button);
    upgradeClickHandlers.push({ button, clickHandler });
    await button.addEventListener("click", clickHandler);
  }
  initialized = true;
}

function isUIRuntimeUnavailable(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("2D UI DOM runtime") && message.includes("not available");
}

game.onStart(() => {
  levelUpNode.enabled = true;
  popup = null;
  upgradeButtons = [];
  upgradeClickHandlers = [];
  xpCheckElapsedSeconds = 0;
  uiInitializationElapsedSeconds = 0;
  nextLevelXP = xpPerLevel;
  initialized = false;
  popupVisible = false;
});

game.onUpdate(async ({ deltaSeconds }) => {
  if (!initialized) {
    uiInitializationElapsedSeconds += deltaSeconds;
    try {
      await initializeLevelUpUI();
    } catch (error) {
      if (!isUIRuntimeUnavailable(error)) throw error;
      if (uiInitializationElapsedSeconds >= 5) {
        throw new Error(`Level-up UI runtime did not become available: ${String(error)}`);
      }
      return;
    }
  }

  xpCheckElapsedSeconds += deltaSeconds;
  if (xpCheckElapsedSeconds < 0.1) return;
  xpCheckElapsedSeconds = 0;

  const totalXP = await game.state.get("playerXP", 0);
  if (!Number.isInteger(totalXP) || totalXP < 0) {
    throw new RangeError("Level-up screen requires non-negative integer experience.");
  }

  if (totalXP >= nextLevelXP) await showLevelUp();
});

game.onStop(async () => {
  for (const { button, clickHandler } of upgradeClickHandlers) {
    await button.removeEventListener("click", clickHandler);
  }

  popup = null;
  upgradeButtons = [];
  upgradeClickHandlers = [];
  xpCheckElapsedSeconds = 0;
  uiInitializationElapsedSeconds = 0;
  initialized = false;
  popupVisible = false;
  levelUpNode.enabled = false;
});
