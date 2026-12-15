game.params({
  playerMoveSpeed: 5,
  playerHealth: 10
});

const movementKeys = new Set();
let facingDirection = [0, 1, 0];
const player = scene.children.find(node => node.name === "Player" && node.type === "collider");

if (!player) {
  throw new Error("Player controls require a Player Collider under the scene root.");
}

if (player.physicsType !== "dynamic") {
  throw new Error("Player controls require a dynamic Player Collider.");
}

if (!Number.isFinite(game.params.playerHealth) || game.params.playerHealth <= 0) {
  throw new RangeError("Player health must be greater than zero.");
}

const stopListeningForDamage = game.signals.on("player-damaged", async ({ damage }) => {
  if (!Number.isFinite(damage) || damage <= 0) {
    throw new RangeError("Player damage must be greater than zero.");
  }

  const health = await game.state.get("playerHealth", game.params.playerHealth);
  const remainingHealth = Math.max(0, health - damage);
  await game.state.set("playerHealth", remainingHealth);
});

const stopListeningForHealing = game.signals.on("player-healed", async ({ amount }) => {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("Player healing must be greater than zero.");
  }

  const health = await game.state.get("playerHealth", game.params.playerHealth);
  const restoredHealth = Math.min(game.params.playerHealth, health + amount);
  await game.state.set("playerHealth", restoredHealth);
});

game.input.on("pressed", ({ device, control }) => {
  if (device === "keyboard") movementKeys.add(control.toLowerCase());
});

game.input.on("released", ({ device, control }) => {
  if (device === "keyboard") movementKeys.delete(control.toLowerCase());
});

game.onStart(async () => {
  player.customGravity = [0, 0, 0];
  player.velocity = [0, 0, 0];
  const position = player.THREE.getWorldPosition(new THREE.Vector3());
  await game.state.set("playerPosition", position.toArray());
  await game.state.set("playerFacingDirection", facingDirection);
  await game.state.set("playerMaxHealth", game.params.playerHealth);
  await game.state.set("playerHealth", game.params.playerHealth);
});

game.onUpdate(async () => {
  const x = Number(movementKeys.has("d")) - Number(movementKeys.has("a"));
  const y = Number(movementKeys.has("w")) - Number(movementKeys.has("s"));
  const length = Math.hypot(x, y);

  if (length > 0) {
    facingDirection = [x / length, y / length, 0];
  }

  player.velocity = length > 0
    ? [
      x / length * game.params.playerMoveSpeed,
      y / length * game.params.playerMoveSpeed,
      0
    ]
    : [0, 0, 0];

  const position = player.THREE.getWorldPosition(new THREE.Vector3());
  await game.state.set("playerPosition", position.toArray());
  await game.state.set("playerFacingDirection", facingDirection);
});

game.onStop(() => {
  movementKeys.clear();
  stopListeningForDamage();
  stopListeningForHealing();
});
