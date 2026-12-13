game.params({
  monsterFollowSpeed: 2,
  monsterStopDistance: 1.5,
  monsterHealth: 3,
  monsterDamage: 1,
  monsterAttackIntervalSeconds: 1
});

const monsterMover = scene;
const monsterCollider = monsterMover.getNode("collider");
const monsterTarget = monsterMover.getNode("Sprite");

if (monsterMover.type !== "group" || !monsterCollider || !monsterTarget) {
  throw new Error("Monster follow requires a root group, child Collider, and Sprite in the Monster scene.");
}

if (monsterCollider.physicsType !== "dynamic") {
  throw new Error("Monster follow requires a dynamic Monster Collider.");
}

const healthBarFill = monsterCollider.getNode("Healthbar Fill");
const healthBarWidth = 1.1;

if (!healthBarFill) {
  throw new Error("Monster follow requires a Healthbar Fill under the Monster Collider.");
}

if (!Number.isFinite(game.params.monsterFollowSpeed) || game.params.monsterFollowSpeed <= 0) {
  throw new RangeError("Monster follow speed must be greater than zero.");
}

if (!Number.isFinite(game.params.monsterStopDistance) || game.params.monsterStopDistance < 0) {
  throw new RangeError("Monster stop distance cannot be negative.");
}

if (!Number.isFinite(game.params.monsterHealth) || game.params.monsterHealth <= 0) {
  throw new RangeError("Monster health must be greater than zero.");
}

if (!Number.isFinite(game.params.monsterDamage) || game.params.monsterDamage <= 0) {
  throw new RangeError("Monster damage must be greater than zero.");
}

if (!Number.isFinite(game.params.monsterAttackIntervalSeconds) || game.params.monsterAttackIntervalSeconds <= 0) {
  throw new RangeError("Monster attack interval must be greater than zero.");
}

function randomInteger(minimum, maximum) {
  return Math.floor(Math.random() * (maximum - minimum + 1)) + minimum;
}

function randomNumber(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}

const monsterFollowSpeed = game.params.monsterFollowSpeed * randomNumber(0.5, 3);
const maxMonsterHealth = game.params.monsterHealth * randomInteger(1, 10);
const monsterDamage = game.params.monsterDamage * randomInteger(1, 5);
let monsterHealth = maxMonsterHealth;
let monsterDefeated = false;
let attackElapsedSeconds = 0;
let slowRemainingSeconds = 0;
let slowSpeedMultiplier = 1;
let pullRemainingSeconds = 0;
let pullCenter = null;
let pullSpeed = 0;
let burnRemainingSeconds = 0;
let burnTickElapsedSeconds = 0;
let burnTickIntervalSeconds = 0;
let burnDamage = 0;
const hurtMarkers = [];
const hurtMarkerFadeDurationSeconds = 2;
const monsterUpdateIntervalSeconds = 0.1;
const monsterWorldPosition = new THREE.Vector3();
const colliderWorldPosition = new THREE.Vector3();
let monsterUpdateElapsedSeconds = 0;
let lastSentPosition = null;

function updateHealthBar() {
  const ratio = Math.max(0, Math.min(1, monsterHealth / maxMonsterHealth));
  if (ratio === 0) {
    healthBarFill.enabled = false;
    return;
  }

  healthBarFill.enabled = true;
  healthBarFill.scale.x = ratio;
  healthBarFill.position.x = -healthBarWidth * (1 - ratio) / 2;
}

const stopListeningForProjectiles = game.signals.on("projectile-hit", async ({ targetId, damage, position }) => {
  if (monsterDefeated || targetId !== monsterTarget.id) return;

  if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) {
    throw new TypeError("Projectile hit position must contain three finite numbers.");
  }

  monsterHealth -= damage;
  updateHealthBar();

  const hurtMarker = await scene.copyScene("Hurt Marker");
  await hurtMarker.moveTo(monsterCollider);

  const markerText = hurtMarker.getNode("Text");
  if (!markerText || markerText.type !== "world-ui" || !markerText.components || !markerText.components[0]) {
    throw new Error("Hurt Marker scene requires a Text world UI node.");
  }

  hurtMarker.enabled = true;
  markerText.enabled = true;
  markerText.billboard = true;
  markerText.renderOrder = 100;
  markerText.position.z = 0.3;
  markerText.components[0].text = String(damage);
  markerText.material.transparent = true;
  markerText.material.opacity = 1;
  const markerWorldPosition = new THREE.Vector3(...position);
  markerWorldPosition.y += 1.5;
  markerWorldPosition.x -= 0.5;
  hurtMarker.position = monsterCollider.THREE.worldToLocal(markerWorldPosition).toArray();
  hurtMarkers.push({ node: hurtMarker, text: markerText, elapsedSeconds: 0 });

  if (monsterHealth <= 0) {
    const position = monsterTarget.THREE.getWorldPosition(new THREE.Vector3()).toArray();
    monsterDefeated = true;
    monsterMover.enabled = false;
    stopListeningForProjectiles();
    await game.signals.emit("monster-position", {
      targetId: monsterTarget.id,
      active: false
    });
    await game.signals.emit("monster-defeated", {
      targetId: monsterTarget.id,
      position
    });
  }
});

const stopListeningForMonsterEffects = game.signals.on("monster-effect", ({
  targetId,
  effectType,
  durationSeconds,
  speedMultiplier,
  center,
  pullSpeed: effectPullSpeed,
  damage,
  tickIntervalSeconds
}) => {
  if (targetId !== monsterTarget.id || monsterDefeated) return;

  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new RangeError("Monster effect duration must be greater than zero.");
  }

  if (effectType === "slow") {
    if (!Number.isFinite(speedMultiplier) || speedMultiplier <= 0 || speedMultiplier > 1) {
      throw new RangeError("Monster slow multiplier must be greater than zero and at most one.");
    }

    slowSpeedMultiplier = slowRemainingSeconds > 0
      ? Math.min(slowSpeedMultiplier, speedMultiplier)
      : speedMultiplier;
    slowRemainingSeconds = Math.max(slowRemainingSeconds, durationSeconds);
    return;
  }

  if (effectType === "burn") {
    if (!Number.isFinite(damage) || damage <= 0) {
      throw new RangeError("Monster burn damage must be greater than zero.");
    }
    if (!Number.isFinite(tickIntervalSeconds) || tickIntervalSeconds <= 0) {
      throw new RangeError("Monster burn tick interval must be greater than zero.");
    }

    if (burnRemainingSeconds === 0) {
      burnTickElapsedSeconds = 0;
      burnTickIntervalSeconds = tickIntervalSeconds;
      burnDamage = damage;
    } else {
      burnTickIntervalSeconds = Math.min(burnTickIntervalSeconds, tickIntervalSeconds);
      burnDamage = Math.max(burnDamage, damage);
    }
    burnRemainingSeconds = Math.max(burnRemainingSeconds, durationSeconds);
    return;
  }

  if (effectType === "pull") {
    if (!Array.isArray(center) || center.length !== 3 || !center.every(Number.isFinite)) {
      throw new TypeError("Monster pull center must contain three finite numbers.");
    }
    if (!Number.isFinite(effectPullSpeed) || effectPullSpeed <= 0) {
      throw new RangeError("Monster pull speed must be greater than zero.");
    }

    pullCenter = center.slice();
    pullSpeed = Math.max(pullSpeed, effectPullSpeed);
    pullRemainingSeconds = Math.max(pullRemainingSeconds, durationSeconds);
    return;
  }

  throw new RangeError(`Unknown monster effect type: ${effectType}`);
});

game.onUpdate(async ({ deltaSeconds }) => {
  for (let index = hurtMarkers.length - 1; index >= 0; index--) {
    const marker = hurtMarkers[index];
    marker.elapsedSeconds += deltaSeconds;
    const opacity = Math.max(0, 1 - marker.elapsedSeconds / hurtMarkerFadeDurationSeconds);
    marker.text.material.opacity = opacity;

    if (opacity === 0) {
      hurtMarkers.splice(index, 1);
      await marker.node.remove();
    }
  }

  if (monsterDefeated) return;

  if (slowRemainingSeconds > 0) {
    slowRemainingSeconds = Math.max(0, slowRemainingSeconds - deltaSeconds);
    if (slowRemainingSeconds === 0) {
      slowSpeedMultiplier = 1;
    }
  }

  if (pullRemainingSeconds > 0) {
    pullRemainingSeconds = Math.max(0, pullRemainingSeconds - deltaSeconds);
    if (pullRemainingSeconds === 0) {
      pullCenter = null;
      pullSpeed = 0;
    }
  }

  if (burnRemainingSeconds > 0) {
    const burnStepSeconds = Math.min(deltaSeconds, burnRemainingSeconds);
    burnRemainingSeconds -= burnStepSeconds;
    burnTickElapsedSeconds += burnStepSeconds;

    while (burnTickElapsedSeconds >= burnTickIntervalSeconds && !monsterDefeated) {
      burnTickElapsedSeconds -= burnTickIntervalSeconds;
      const position = monsterTarget.THREE.getWorldPosition(monsterWorldPosition).toArray();
      await game.signals.emit("projectile-hit", {
        targetId: monsterTarget.id,
        damage: burnDamage,
        position
      });
    }

    if (burnRemainingSeconds === 0) {
      burnTickElapsedSeconds = 0;
      burnTickIntervalSeconds = 0;
      burnDamage = 0;
    }
  }

  if (monsterDefeated) return;

  monsterUpdateElapsedSeconds += deltaSeconds;
  if (monsterUpdateElapsedSeconds < monsterUpdateIntervalSeconds) return;
  const updateDeltaSeconds = monsterUpdateElapsedSeconds;
  monsterUpdateElapsedSeconds %= monsterUpdateIntervalSeconds;

  const monsterPosition = monsterTarget.THREE.getWorldPosition(monsterWorldPosition);
  const currentPosition = monsterPosition.toArray();
  if (!lastSentPosition
    || Math.hypot(
      currentPosition[0] - lastSentPosition[0],
      currentPosition[1] - lastSentPosition[1],
      currentPosition[2] - lastSentPosition[2]
    ) >= 0.05) {
    await game.signals.emit("monster-position", {
      targetId: monsterTarget.id,
      position: currentPosition,
      active: true
    });
    lastSentPosition = currentPosition;
  }

  const playerPosition = await game.state.get("playerPosition", null);
  if (!playerPosition) {
    monsterCollider.velocity = [0, 0, 0];
    return;
  }

  const colliderPosition = monsterCollider.THREE.getWorldPosition(colliderWorldPosition);
  const pulling = pullRemainingSeconds > 0 && pullCenter;
  const destinationX = pulling ? pullCenter[0] : playerPosition[0];
  const destinationY = pulling ? pullCenter[1] : playerPosition[1];
  const dx = destinationX - colliderPosition.x;
  const dy = destinationY - colliderPosition.y;
  const distance = Math.hypot(dx, dy);
  const stopDistance = pulling ? 0.25 : game.params.monsterStopDistance;
  const remainingDistance = distance - stopDistance;

  if (remainingDistance > 0) {
    const followSpeed = deltaSeconds > 0
      ? Math.min((pulling ? pullSpeed : monsterFollowSpeed) * slowSpeedMultiplier, remainingDistance / deltaSeconds)
      : 0;
    monsterCollider.velocity = [
      dx / distance * followSpeed,
      dy / distance * followSpeed,
      0
    ];
  } else {
    monsterCollider.velocity = [0, 0, 0];
  }

  const distanceToPlayer = Math.hypot(
    playerPosition[0] - colliderPosition.x,
    playerPosition[1] - colliderPosition.y
  );
  if (distanceToPlayer <= game.params.monsterStopDistance) {
    attackElapsedSeconds += updateDeltaSeconds;
    if (attackElapsedSeconds >= game.params.monsterAttackIntervalSeconds) {
      attackElapsedSeconds %= game.params.monsterAttackIntervalSeconds;
      await game.signals.emit("player-damaged", { damage: monsterDamage });
    }
  } else {
    attackElapsedSeconds = 0;
  }
});

game.onStop(() => {
  stopListeningForProjectiles();
  stopListeningForMonsterEffects();
});
