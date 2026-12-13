game.params({
  monsterSpawnIntervalSeconds: 5,
  monsterSpawnRadius: 8,
  monsterMaxCount: 200
});

const intervalMilliseconds = game.params.monsterSpawnIntervalSeconds * 1000;
const spawnRadius = game.params.monsterSpawnRadius;
const maxMonsterCount = game.params.monsterMaxCount;
const player = scene.children.find(
  node => node.name === "Player" && (node.type === "group" || node.type === "scene-instance")
);
const initialMonster = scene.children.find(
  node => node.name === "Monster" && node.type === "scene-instance"
);
const monsterInstances = new Map();
let monsterCount = 0;
let pendingMonsterSpawns = 0;

if (!Number.isFinite(intervalMilliseconds) || intervalMilliseconds <= 0) {
  throw new RangeError("Monster spawn interval must be greater than zero.");
}

if (!Number.isFinite(spawnRadius) || spawnRadius <= 0) {
  throw new RangeError("Monster spawn radius must be greater than zero.");
}

if (!Number.isInteger(maxMonsterCount) || maxMonsterCount <= 0) {
  throw new RangeError("Monster max count must be a positive integer.");
}

if (!player) {
  throw new Error("Monster spawner requires a Player group in the scene.");
}

if (!initialMonster) {
  throw new Error("Monster spawner requires an initial Monster scene instance.");
}

function trackMonster(instance) {
  const target = instance.getNode("Sprite");
  if (!target) {
    throw new Error("Monster scene instances require a Sprite target.");
  }

  monsterInstances.set(target.id, instance);
}

trackMonster(initialMonster);

game.onStart(() => {

});

async function spawnMonster() {
  if (monsterInstances.size + pendingMonsterSpawns >= maxMonsterCount) return;

  pendingMonsterSpawns++;
  try {
    const angle = Math.random() * Math.PI * 2;
    const playerPosition = player.THREE.getWorldPosition(new THREE.Vector3());
    const spawnPosition = new THREE.Vector3(
      playerPosition.x + Math.cos(angle) * spawnRadius,
      playerPosition.y + Math.sin(angle) * spawnRadius,
      playerPosition.z
    );
    const enemy = await scene.copyScene("Monster");
    enemy.name = `Monster ${++monsterCount}`;
    enemy.position = scene.THREE.worldToLocal(spawnPosition).toArray();
    trackMonster(enemy);
  } finally {
    pendingMonsterSpawns--;
  }
}

const stopListeningForMonsterDefeated = game.signals.on("monster-defeated", async ({ targetId, position }) => {
  if (typeof targetId !== "string" || targetId.length === 0) {
    throw new TypeError("Monster defeat requires a target ID.");
  }

  if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) {
    throw new TypeError("Monster defeat position must contain three finite numbers.");
  }

  const monster = monsterInstances.get(targetId);
  if (!monster) {
    throw new Error(`No scene instance is registered for defeated monster ${targetId}.`);
  }

  const xp = await scene.copyScene("XP");
  xp.name = "XP Pickup";
  xp.enabled = true;
  xp.position = scene.THREE.worldToLocal(new THREE.Vector3(...position)).toArray();

  monsterInstances.delete(targetId);
  await monster.remove();
});

game.timers.schedule(intervalMilliseconds, true, () => {
  spawnMonster().catch(error => {
    game.log("Monster spawn failed:", error);
  });
});

game.onStop(() => stopListeningForMonsterDefeated());
