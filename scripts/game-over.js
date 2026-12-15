const gameOverNode = scene.getNode("Game Over");

if (!gameOverNode || gameOverNode.type !== "ui") {
  throw new Error("Game over screen requires a Game Over UI node.");
}

let overlay = null;
let survivalTimeDisplay = null;
let creaturesSlainDisplay = null;
let peakLevelDisplay = null;
let experienceEarnedDisplay = null;
let retryButton = null;
let exitButton = null;
let elapsedSeconds = 0;
let healthCheckElapsedSeconds = 0;
let uiInitializationElapsedSeconds = 0;
let initialized = false;
let gameEnded = false;

function formatElapsedTime(totalSeconds) {
  const displayedSeconds = Math.floor(totalSeconds);
  const minutes = Math.floor(displayedSeconds / 60).toString().padStart(2, "0");
  const seconds = (displayedSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

async function showGameOver() {
  if (gameEnded) return;
  if (!overlay || !survivalTimeDisplay || !creaturesSlainDisplay || !peakLevelDisplay || !experienceEarnedDisplay) {
    throw new Error("Game over screen is not ready.");
  }

  gameEnded = true;
  const creaturesSlain = await game.state.get("deathCount", 0);
  const playerLevel = await game.state.get("playerLevel", 1);
  const experienceEarned = await game.state.get("playerXP", 0);

  if (!Number.isInteger(creaturesSlain) || creaturesSlain < 0) {
    throw new RangeError("Game over screen requires a non-negative creature count.");
  }
  if (!Number.isInteger(playerLevel) || playerLevel < 1) {
    throw new RangeError("Game over screen requires a positive player level.");
  }
  if (!Number.isInteger(experienceEarned) || experienceEarned < 0) {
    throw new RangeError("Game over screen requires non-negative experience.");
  }

  await survivalTimeDisplay.setTextContent(formatElapsedTime(elapsedSeconds));
  await creaturesSlainDisplay.setTextContent(String(creaturesSlain));
  await peakLevelDisplay.setTextContent(String(playerLevel));
  await experienceEarnedDisplay.setTextContent(String(experienceEarned));
  await overlay.removeAttribute("hidden");
}

async function hideGameOver() {
  if (!overlay) return;
  await overlay.setAttribute("hidden", "");
}

async function initializeGameOverUI() {
  const gameOverOverlay = await gameOverNode.querySelector("#game-over");
  const survivalTime = await gameOverNode.querySelector("#survival-time");
  const creaturesSlain = await gameOverNode.querySelector("#creatures-slain");
  const peakLevel = await gameOverNode.querySelector("#peak-level");
  const experienceEarned = await gameOverNode.querySelector("#experience-earned");
  const retry = await gameOverNode.querySelector("#retry-button");
  const exit = await gameOverNode.querySelector("#exit-button");

  if (!gameOverOverlay || !survivalTime || !creaturesSlain || !peakLevel || !experienceEarned || !retry || !exit) {
    throw new Error("Game over screen is missing required content or action buttons.");
  }

  await gameOverOverlay.setAttribute("hidden", "");
  await retry.addEventListener("click", hideGameOver);
  await exit.addEventListener("click", hideGameOver);
  overlay = gameOverOverlay;
  survivalTimeDisplay = survivalTime;
  creaturesSlainDisplay = creaturesSlain;
  peakLevelDisplay = peakLevel;
  experienceEarnedDisplay = experienceEarned;
  retryButton = retry;
  exitButton = exit;
  initialized = true;
}

function isUIRuntimeUnavailable(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("2D UI DOM runtime") && message.includes("not available");
}

game.onStart(() => {
  gameOverNode.enabled = true;
  elapsedSeconds = 0;
  healthCheckElapsedSeconds = 0;
  uiInitializationElapsedSeconds = 0;
  gameEnded = false;
  initialized = false;
});

game.onUpdate(async ({ deltaSeconds }) => {
  if (gameEnded) return;
  elapsedSeconds += deltaSeconds;

  if (!initialized) {
    uiInitializationElapsedSeconds += deltaSeconds;
    try {
      await initializeGameOverUI();
    } catch (error) {
      if (!isUIRuntimeUnavailable(error)) throw error;
      if (uiInitializationElapsedSeconds >= 5) {
        throw new Error(`Game over UI runtime did not become available: ${String(error)}`);
      }
      return;
    }
  }

  healthCheckElapsedSeconds += deltaSeconds;
  if (healthCheckElapsedSeconds < 0.1) return;
  healthCheckElapsedSeconds = 0;

  const playerHealth = await game.state.get("playerHealth", null);
  if (playerHealth === null) return;
  if (!Number.isFinite(playerHealth)) {
    throw new TypeError("Game over screen requires finite player health.");
  }
  if (playerHealth <= 0) await showGameOver();
});

game.onStop(async () => {
  if (retryButton) await retryButton.removeEventListener("click", hideGameOver);
  if (exitButton) await exitButton.removeEventListener("click", hideGameOver);

  overlay = null;
  survivalTimeDisplay = null;
  creaturesSlainDisplay = null;
  peakLevelDisplay = null;
  experienceEarnedDisplay = null;
  retryButton = null;
  exitButton = null;
  elapsedSeconds = 0;
  healthCheckElapsedSeconds = 0;
  uiInitializationElapsedSeconds = 0;
  initialized = false;
  gameEnded = false;
  gameOverNode.enabled = false;
});
