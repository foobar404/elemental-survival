let timerDisplay = null;
let elapsedSeconds = 0;
let lastDisplayedSeconds = -1;

function formatElapsedTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

game.onStart(async () => {
  const hud = scene.getNode("2D UI");
  if (!hud) {
    throw new Error("HUD timer requires the 2D UI node.");
  }

  timerDisplay = await hud.querySelector("#timer");
  if (!timerDisplay) {
    throw new Error("HUD timer requires an element with id 'timer'.");
  }

  elapsedSeconds = 0;
  lastDisplayedSeconds = 0;
  await timerDisplay.setTextContent(formatElapsedTime(elapsedSeconds));
});

game.onUpdate(async ({ deltaSeconds }) => {
  if (!timerDisplay) return;

  elapsedSeconds += deltaSeconds;
  const displayedSeconds = Math.floor(elapsedSeconds);
  if (displayedSeconds === lastDisplayedSeconds) return;

  lastDisplayedSeconds = displayedSeconds;
  await timerDisplay.setTextContent(formatElapsedTime(displayedSeconds));
});

game.onStop(() => {
  timerDisplay = null;
  elapsedSeconds = 0;
  lastDisplayedSeconds = -1;
});
