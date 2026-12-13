game.params({
  playerAttackType: "projectile",
  playerAttackIntervalSeconds: 1,
  playerAttackDamage: 1,
  playerProjectileSpeed: 12
});

const player = scene.children.find(node => node.name === "Player" && node.type === "collider");
const attackArea = player && player.getNode("Attack Area");
const monsterPositions = new Map();

if (!player) {
  throw new Error("Player attacks require a Player Collider under the scene root.");
}

if (!attackArea || attackArea.type !== "trigger-area") {
  throw new Error("Player attacks require an Attack Area Trigger under the Player Collider.");
}

if (attackArea.shape !== "box" || !Array.isArray(attackArea.size) || attackArea.size.length !== 3) {
  throw new Error("Player attacks require Attack Area to use a box shape with three dimensions.");
}

if (attackArea.eventName !== "attack-start" || attackArea.leaveEventName !== "attack-end") {
  throw new Error("Attack Area must use the attack-start and attack-end signals.");
}

if (!Number.isFinite(game.params.playerAttackIntervalSeconds) || game.params.playerAttackIntervalSeconds <= 0) {
  throw new RangeError("Player attack interval must be greater than zero.");
}

function createProjectileAttack() {
  const projectiles = [];
  const projectileLifetimeSeconds = 1;
  const projectileHitRadius = 0.68;

  if (!Number.isFinite(game.params.playerAttackDamage) || game.params.playerAttackDamage <= 0) {
    throw new RangeError("Player attack damage must be greater than zero.");
  }

  if (!Number.isFinite(game.params.playerProjectileSpeed) || game.params.playerProjectileSpeed <= 0) {
    throw new RangeError("Player projectile speed must be greater than zero.");
  }

  async function attack(position, targetId) {
    const target = monsterPositions.get(targetId);
    if (!target) return;

    const dx = target.position[0] - position.x;
    const dy = target.position[1] - position.y;
    const distance = Math.hypot(dx, dy);
    const direction = distance > 0
      ? new THREE.Vector3(dx / distance, dy / distance, 0)
      : new THREE.Vector3(0, 0, 0);
    const projectilePosition = position.clone();
    projectilePosition.z += 0.2;
    const projectile = game.createNode("geometry");
    await projectile.moveTo(scene);
    projectile.name = "Player Projectile";
    projectile.geometryType = "circle";
    projectile.color = "#ff3045";
    projectile.size = [0.36, 0.36, 0.1];
    projectile.material = {
      emissiveColor: "#ff1428",
      emissiveIntensity: 2.5
    };
    projectile.position = scene.THREE.worldToLocal(projectilePosition.clone()).toArray();
    projectiles.push({
      node: projectile,
      damage: game.params.playerAttackDamage,
      position: projectilePosition,
      direction,
      elapsedSeconds: 0
    });
  }

  async function update(deltaSeconds) {
    for (let index = projectiles.length - 1; index >= 0; index--) {
      const projectile = projectiles[index];
      const currentPosition = projectile.position;
      const stepSeconds = Math.min(deltaSeconds, projectileLifetimeSeconds - projectile.elapsedSeconds);
      const step = game.params.playerProjectileSpeed * stepSeconds;
      let hitTargetId = null;
      let hitTargetPosition = null;
      let hitDistanceAlongPath = Infinity;

      for (const [targetId, target] of monsterPositions) {
        const targetPosition = target.position;
        const targetOffsetX = targetPosition[0] - currentPosition.x;
        const targetOffsetY = targetPosition[1] - currentPosition.y;
        const distanceAlongPath = Math.max(0, Math.min(
          step,
          targetOffsetX * projectile.direction.x + targetOffsetY * projectile.direction.y
        ));
        const closestX = currentPosition.x + projectile.direction.x * distanceAlongPath;
        const closestY = currentPosition.y + projectile.direction.y * distanceAlongPath;
        const distanceToPath = Math.hypot(targetPosition[0] - closestX, targetPosition[1] - closestY);

        if (distanceToPath <= projectileHitRadius && distanceAlongPath < hitDistanceAlongPath) {
          hitTargetId = targetId;
          hitTargetPosition = targetPosition;
          hitDistanceAlongPath = distanceAlongPath;
        }
      }

      if (hitTargetId) {
        projectiles.splice(index, 1);
        try {
          await game.signals.emit("projectile-hit", {
            targetId: hitTargetId,
            damage: projectile.damage,
            position: hitTargetPosition.slice()
          });
        } finally {
          await projectile.node.remove();
        }
        continue;
      }

      const nextPosition = new THREE.Vector3(
        currentPosition.x + projectile.direction.x * step,
        currentPosition.y + projectile.direction.y * step,
        currentPosition.z
      );
      projectile.elapsedSeconds += stepSeconds;
      projectile.position = nextPosition;
      projectile.node.position = scene.THREE.worldToLocal(nextPosition.clone()).toArray();

      if (projectile.elapsedSeconds >= projectileLifetimeSeconds) {
        projectiles.splice(index, 1);
        await projectile.node.remove();
      }
    }
  }

  return { attack, update };
}

function createRandomAreaAttack() {
  const areaRadius = 2.8;
  const damageRadius = 0.85;
  const strikeLifetimeSeconds = 0.3;
  const strikes = [];

  if (!Number.isFinite(game.params.playerAttackDamage) || game.params.playerAttackDamage <= 0) {
    throw new RangeError("Player attack damage must be greater than zero.");
  }

  async function attack(position) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.sqrt(Math.random()) * (areaRadius - damageRadius);
    const strikePosition = new THREE.Vector3(
      position.x + Math.cos(angle) * distance,
      position.y + Math.sin(angle) * distance,
      position.z + 0.15
    );
    const strike = game.createNode("geometry");
    await strike.moveTo(scene);
    strike.name = "Random Area Strike";
    strike.geometryType = "circle";
    strike.color = "#ff7438";
    strike.size = [damageRadius * 2, damageRadius * 2, 0.08];
    strike.material = {
      emissiveColor: "#ff521f",
      emissiveIntensity: 2
    };
    strike.position = scene.THREE.worldToLocal(strikePosition.clone()).toArray();
    strikes.push({ node: strike, elapsedSeconds: 0 });

    for (const [targetId, target] of monsterPositions) {
      const targetDistance = Math.hypot(
        target.position[0] - strikePosition.x,
        target.position[1] - strikePosition.y
      );
      if (targetDistance <= damageRadius) {
        await game.signals.emit("projectile-hit", {
          targetId,
          damage: game.params.playerAttackDamage,
          position: target.position.slice()
        });
      }
    }
  }

  async function update(deltaSeconds) {
    for (let index = strikes.length - 1; index >= 0; index--) {
      const strike = strikes[index];
      strike.elapsedSeconds += deltaSeconds;
      if (strike.elapsedSeconds >= strikeLifetimeSeconds) {
        strikes.splice(index, 1);
        await strike.node.remove();
      }
    }
  }

  async function dispose() {
    await Promise.all(strikes.map(strike => strike.node.remove()));
  }

  return { attack, update, dispose };
}

async function createOrbitalAttack() {
  const orbCount = 4;
  const orbitRadius = 1.35;
  const orbitSpeed = Math.PI * 2;
  const hitRadius = 0.72;
  const orbs = [];
  const hitReadyTimes = new Map();
  let elapsedSeconds = 0;

  if (!Number.isFinite(game.params.playerAttackDamage) || game.params.playerAttackDamage <= 0) {
    throw new RangeError("Player attack damage must be greater than zero.");
  }

  for (let index = 0; index < orbCount; index++) {
    const orb = game.createNode("geometry");
    await orb.moveTo(scene);
    orb.name = "Player Damage Orb";
    orb.geometryType = "sphere";
    orb.color = "#8b5cff";
    orb.size = [0.32, 0.32, 0.32];
    orb.material = {
      emissiveColor: "#8b5cff",
      emissiveIntensity: 2.5
    };
    orbs.push(orb);
  }

  async function update(deltaSeconds) {
    elapsedSeconds += deltaSeconds;
    for (const targetId of hitReadyTimes.keys()) {
      if (!monsterPositions.has(targetId)) {
        hitReadyTimes.delete(targetId);
      }
    }

    const playerPosition = player.THREE.getWorldPosition(new THREE.Vector3());

    for (let index = 0; index < orbs.length; index++) {
      const angle = elapsedSeconds * orbitSpeed + index * Math.PI * 2 / orbCount;
      const orbPosition = new THREE.Vector3(
        playerPosition.x + Math.cos(angle) * orbitRadius,
        playerPosition.y + Math.sin(angle) * orbitRadius,
        playerPosition.z + 0.25
      );
      orbs[index].position = scene.THREE.worldToLocal(orbPosition.clone()).toArray();

      for (const [targetId, target] of monsterPositions) {
        const distance = Math.hypot(
          target.position[0] - orbPosition.x,
          target.position[1] - orbPosition.y
        );
        const hitReadyAt = hitReadyTimes.get(targetId) || 0;

        if (distance <= hitRadius && elapsedSeconds >= hitReadyAt) {
          hitReadyTimes.set(targetId, elapsedSeconds + game.params.playerAttackIntervalSeconds);
          await game.signals.emit("projectile-hit", {
            targetId,
            damage: game.params.playerAttackDamage,
            position: target.position.slice()
          });
        }
      }
    }
  }

  async function dispose() {
    await Promise.all(orbs.map(orb => orb.remove()));
  }

  return { update, dispose };
}

function createSpecialAttack(attackType) {
  const effects = [];
  const pools = [];
  const beams = [];
  const mines = [];
  const wells = [];
  const shrapnel = [];
  const nodes = new Set();

  if (!Number.isFinite(game.params.playerAttackDamage) || game.params.playerAttackDamage <= 0) {
    throw new RangeError("Player attack damage must be greater than zero.");
  }

  async function visual(name, type, position, size, color, opacity = 1) {
    const node = game.createNode("geometry");
    await node.moveTo(scene);
    node.name = name;
    node.geometryType = type;
    node.color = color;
    node.size = size;
    node.material = {
      shaderMode: "unlit",
      emissiveColor: color,
      emissiveIntensity: 1.8,
      opacity,
      transparent: opacity < 1
    };
    node.position = scene.THREE.worldToLocal(position.clone()).toArray();
    node.renderOrder = 5;
    nodes.add(node);
    return node;
  }

  async function removeVisual(node) {
    if (nodes.delete(node)) await node.remove();
  }

  async function hit(targetId, target, damage = game.params.playerAttackDamage) {
    await game.signals.emit("projectile-hit", {
      targetId,
      damage,
      position: target.position.slice()
    });
  }

  function within(position, radius) {
    return Array.from(monsterPositions).filter(([, target]) => Math.hypot(
      target.position[0] - position.x,
      target.position[1] - position.y
    ) <= radius);
  }

  async function facing() {
    const direction = await game.state.get("playerFacingDirection", [0, 1, 0]);
    if (!Array.isArray(direction) || direction.length < 2
      || !Number.isFinite(direction[0]) || !Number.isFinite(direction[1])) {
      throw new TypeError("Player facing direction must contain finite X and Y values.");
    }
    const length = Math.hypot(direction[0], direction[1]);
    return length > 0 ? [direction[0] / length, direction[1] / length] : [0, 1];
  }

  async function attack(position, targetId) {
    if (attackType === "chain-lightning") {
      const visited = new Set();
      let currentId = targetId;
      let start = position.clone();
      for (let hop = 0; hop <= 4 && currentId; hop++) {
        const target = monsterPositions.get(currentId);
        if (!target) break;
        const end = new THREE.Vector3(...target.position);
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const middle = new THREE.Vector3((start.x + end.x) / 2, (start.y + end.y) / 2, start.z + 0.12);
        const link = await visual("Lightning Link", "box", middle, [Math.max(0.05, Math.hypot(dx, dy)), 0.1, 0.06], "#7de8ff", 0.95);
        link.THREE.rotation.z = Math.atan2(dy, dx);
        effects.push({ node: link, remainingSeconds: 0.2 });
        await hit(currentId, target);
        visited.add(currentId);
        start = end;
        currentId = null;
        let nearestDistance = 3.2;
        for (const [candidateId, candidate] of monsterPositions) {
          if (visited.has(candidateId)) continue;
          const distance = Math.hypot(candidate.position[0] - end.x, candidate.position[1] - end.y);
          if (distance < nearestDistance) {
            currentId = candidateId;
            nearestDistance = distance;
          }
        }
      }
    } else if (attackType === "piercing-lance") {
      const target = monsterPositions.get(targetId);
      if (!target) return;
      const dx = target.position[0] - position.x;
      const dy = target.position[1] - position.y;
      const length = Math.hypot(dx, dy);
      const directionX = length > 0 ? dx / length : 1;
      const directionY = length > 0 ? dy / length : 0;
      const lanceLength = 6;
      const center = new THREE.Vector3(
        position.x + directionX * lanceLength / 2,
        position.y + directionY * lanceLength / 2,
        position.z + 0.16
      );
      const lance = await visual("Piercing Lance", "box", center, [lanceLength, 0.24, 0.08], "#e7f4ff", 0.9);
      lance.THREE.rotation.z = Math.atan2(directionY, directionX);
      effects.push({ node: lance, remainingSeconds: 0.3 });
      for (const [id, enemy] of monsterPositions) {
        const offsetX = enemy.position[0] - position.x;
        const offsetY = enemy.position[1] - position.y;
        const along = offsetX * directionX + offsetY * directionY;
        const across = Math.abs(offsetX * directionY - offsetY * directionX);
        if (along >= 0 && along <= lanceLength && across <= 0.6) {
          await hit(id, enemy);
        }
      }
    } else if (attackType === "gravity-well") {
      const target = monsterPositions.get(targetId);
      if (!target) return;
      const center = new THREE.Vector3(...target.position);
      center.z += 0.06;
      const radius = 3.5;
      const node = await visual("Gravity Well", "circle", center, [radius * 2, radius * 2, 0.08], "#a96cff", 0.5);
      wells.push({ node, center, remainingSeconds: 1.2, burst: false });
      for (const [id] of within(center, radius)) {
        await game.signals.emit("monster-effect", {
          targetId: id,
          effectType: "pull",
          center: center.toArray(),
          durationSeconds: 1.2,
          pullSpeed: 4.5
        });
      }
    } else if (attackType === "shrapnel-burst") {
      const fragmentCount = 12;
      const fragmentPosition = position.clone();
      const hitTargets = new Set();
      fragmentPosition.z += 0.2;
      for (let index = 0; index < fragmentCount; index++) {
        const angle = index * Math.PI * 2 / fragmentCount;
        const node = await visual("Shrapnel", "sphere", fragmentPosition, [0.2, 0.2, 0.2], "#ffc45c");
        shrapnel.push({
          node,
          position: fragmentPosition.clone(),
          directionX: Math.cos(angle),
          directionY: Math.sin(angle),
          hitTargets,
          elapsedSeconds: 0
        });
      }
    } else if (attackType === "soul-siphon") {
      const target = monsterPositions.get(targetId);
      if (!target) return;
      const end = new THREE.Vector3(...target.position);
      const dx = end.x - position.x;
      const dy = end.y - position.y;
      const length = Math.max(0.05, Math.hypot(dx, dy));
      const middle = new THREE.Vector3((position.x + end.x) / 2, (position.y + end.y) / 2, position.z + 0.14);
      const tether = await visual("Soul Siphon", "box", middle, [length, 0.16, 0.08], "#c77dff", 0.9);
      tether.THREE.rotation.z = Math.atan2(dy, dx);
      effects.push({ node: tether, remainingSeconds: 0.3 });
      await hit(targetId, target);
      await game.signals.emit("player-healed", { amount: game.params.playerAttackDamage * 0.5 });
    } else if (attackType === "frost-nova") {
      const positionWithDepth = position.clone();
      positionWithDepth.z += 0.12;
      const nova = await visual("Frost Nova", "circle", positionWithDepth, [5, 5, 0.08], "#65d9ff", 0.55);
      effects.push({ node: nova, remainingSeconds: 0.35 });
      for (const [id, target] of within(position, 2.5)) {
        await hit(id, target);
        await game.signals.emit("monster-effect", {
          targetId: id,
          effectType: "slow",
          durationSeconds: 2.5,
          speedMultiplier: 0.35
        });
      }
    } else if (attackType === "flame-cone") {
      const direction = await facing();
      const angle = Math.atan2(direction[1], direction[0]);
      const coneLength = 3.2;
      const coneCenter = new THREE.Vector3(
        position.x + direction[0] * coneLength / 2,
        position.y + direction[1] * coneLength / 2,
        position.z + 0.14
      );
      const cone = await visual(
        "Flame Cone",
        "triangle",
        coneCenter,
        [coneLength * Math.SQRT2, coneLength, 0.08],
        "#ff742c",
        0.35
      );
      cone.THREE.rotation.z = angle - Math.PI / 2;
      effects.push({ node: cone, remainingSeconds: 0.35 });

      for (const [id, target] of monsterPositions) {
        const dx = target.position[0] - position.x;
        const dy = target.position[1] - position.y;
        const distance = Math.hypot(dx, dy);
        const dot = distance > 0 ? (dx * direction[0] + dy * direction[1]) / distance : 1;
        if (distance > 3.2 || dot < Math.cos(Math.PI / 4)) continue;
        await hit(id, target);
        await game.signals.emit("monster-effect", {
          targetId: id,
          effectType: "burn",
          durationSeconds: 2.5,
          damage: Math.max(0.1, game.params.playerAttackDamage * 0.5),
          tickIntervalSeconds: 0.75
        });
        const flamePosition = new THREE.Vector3(...target.position);
        flamePosition.z += 0.2;
        const flame = await visual("Flame Hit", "sphere", flamePosition, [0.32, 0.32, 0.32], "#ff8c35", 0.9);
        effects.push({ node: flame, remainingSeconds: 0.3 });
      }
    } else if (attackType === "poison-pool") {
      const target = monsterPositions.get(targetId);
      if (!target) return;
      const poolPosition = new THREE.Vector3(...target.position);
      poolPosition.z += 0.06;
      const pool = await visual("Poison Pool", "circle", poolPosition, [1.9, 1.9, 0.06], "#72d348", 0.55);
      pools.push({ node: pool, position: poolPosition, remainingSeconds: 3.2, tickElapsedSeconds: 0 });
    } else if (attackType === "beam-sweep") {
      const direction = await facing();
      const angle = Math.atan2(direction[1], direction[0]);
      const center = new THREE.Vector3(
        position.x + Math.cos(angle) * 2.1,
        position.y + Math.sin(angle) * 2.1,
        position.z + 0.16
      );
      const beam = await visual("Sweeping Beam", "box", center, [4.2, 0.22, 0.08], "#58eaff", 0.9);
      beam.THREE.rotation.z = angle;
      beams.push({ node: beam, angle, elapsedSeconds: 0, durationSeconds: 1.4, hitReadyTimes: new Map() });
    } else if (attackType === "proximity-mines") {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.sqrt(Math.random()) * 1.8;
      const minePosition = new THREE.Vector3(
        position.x + Math.cos(angle) * distance,
        position.y + Math.sin(angle) * distance,
        position.z
      );
      if (mines.length >= 5) await removeVisual(mines.shift().node);
      const mine = await visual("Proximity Mine", "sphere", minePosition, [0.36, 0.36, 0.36], "#ffd04a");
      mines.push({ node: mine, position: minePosition, ageSeconds: 0, exploded: false, explosionElapsedSeconds: 0 });
    }
  }

  async function update(deltaSeconds) {
    for (let index = effects.length - 1; index >= 0; index--) {
      effects[index].remainingSeconds -= deltaSeconds;
      if (effects[index].remainingSeconds <= 0) {
        await removeVisual(effects.splice(index, 1)[0].node);
      }
    }

    for (let index = shrapnel.length - 1; index >= 0; index--) {
      const fragment = shrapnel[index];
      const stepSeconds = Math.min(deltaSeconds, 0.65 - fragment.elapsedSeconds);
      const step = 10 * stepSeconds;
      let hitId = null;
      let hitTarget = null;
      let hitDistance = Infinity;

      for (const [id, target] of monsterPositions) {
        if (fragment.hitTargets.has(id)) continue;
        const offsetX = target.position[0] - fragment.position.x;
        const offsetY = target.position[1] - fragment.position.y;
        const along = Math.max(0, Math.min(step, offsetX * fragment.directionX + offsetY * fragment.directionY));
        const closestX = fragment.position.x + fragment.directionX * along;
        const closestY = fragment.position.y + fragment.directionY * along;
        const across = Math.hypot(target.position[0] - closestX, target.position[1] - closestY);
        if (across <= 0.5 && along < hitDistance) {
          hitId = id;
          hitTarget = target;
          hitDistance = along;
        }
      }

      if (hitId) {
        shrapnel.splice(index, 1);
        fragment.hitTargets.add(hitId);
        await hit(hitId, hitTarget);
        await removeVisual(fragment.node);
        continue;
      }

      fragment.position = new THREE.Vector3(
        fragment.position.x + fragment.directionX * step,
        fragment.position.y + fragment.directionY * step,
        fragment.position.z
      );
      fragment.node.position = scene.THREE.worldToLocal(fragment.position.clone()).toArray();
      fragment.elapsedSeconds += stepSeconds;
      if (fragment.elapsedSeconds >= 0.65) {
        shrapnel.splice(index, 1);
        await removeVisual(fragment.node);
      }
    }

    for (let index = pools.length - 1; index >= 0; index--) {
      const pool = pools[index];
      const step = Math.min(deltaSeconds, pool.remainingSeconds);
      pool.remainingSeconds -= step;
      pool.tickElapsedSeconds += step;
      while (pool.tickElapsedSeconds >= 0.75 && pool.remainingSeconds > 0) {
        pool.tickElapsedSeconds -= 0.75;
        for (const [id, target] of within(pool.position, 0.95)) {
          await hit(id, target, game.params.playerAttackDamage * 0.5);
        }
      }
      if (pool.remainingSeconds <= 0) {
        pools.splice(index, 1);
        await removeVisual(pool.node);
      }
    }

    if (beams.length > 0) {
      const playerPosition = player.THREE.getWorldPosition(new THREE.Vector3());
      for (let index = beams.length - 1; index >= 0; index--) {
        const beam = beams[index];
        const step = Math.min(deltaSeconds, beam.durationSeconds - beam.elapsedSeconds);
        beam.elapsedSeconds += step;
        beam.angle += Math.PI * 2 * step / beam.durationSeconds;
        const x = Math.cos(beam.angle);
        const y = Math.sin(beam.angle);
        const center = new THREE.Vector3(playerPosition.x + x * 2.1, playerPosition.y + y * 2.1, playerPosition.z + 0.16);
        beam.node.position = scene.THREE.worldToLocal(center).toArray();
        beam.node.THREE.rotation.z = beam.angle;
        for (const [id, target] of monsterPositions) {
          const dx = target.position[0] - playerPosition.x;
          const dy = target.position[1] - playerPosition.y;
          const along = dx * x + dy * y;
          const across = Math.abs(dx * y - dy * x);
          const readyAt = beam.hitReadyTimes.get(id) || 0;
          if (along < 0 || along > 4.2 || across > 0.55 || beam.elapsedSeconds < readyAt) continue;
          beam.hitReadyTimes.set(id, beam.elapsedSeconds + 0.4);
          await hit(id, target);
        }
        if (beam.elapsedSeconds >= beam.durationSeconds) {
          beams.splice(index, 1);
          await removeVisual(beam.node);
        }
      }
    }

    for (let index = wells.length - 1; index >= 0; index--) {
      const well = wells[index];
      well.remainingSeconds -= deltaSeconds;
      if (!well.burst && well.remainingSeconds <= 0) {
        well.burst = true;
        well.remainingSeconds = 0.3;
        well.node.size = [2.8, 2.8, 0.08];
        well.node.color = "#d9a8ff";
        well.node.material = {
          shaderMode: "unlit",
          emissiveColor: "#d9a8ff",
          emissiveIntensity: 2.5,
          opacity: 0.8,
          transparent: true
        };
        for (const [id, target] of within(well.center, 1.4)) {
          await hit(id, target);
        }
      } else if (well.burst && well.remainingSeconds <= 0) {
        wells.splice(index, 1);
        await removeVisual(well.node);
      }
    }

    for (let index = mines.length - 1; index >= 0; index--) {
      const mine = mines[index];
      if (mine.exploded) {
        mine.explosionElapsedSeconds += deltaSeconds;
        if (mine.explosionElapsedSeconds >= 0.3) {
          mines.splice(index, 1);
          await removeVisual(mine.node);
        }
        continue;
      }
      mine.ageSeconds += deltaSeconds;
      if (mine.ageSeconds >= 0.45) {
        mine.node.color = "#fff07a";
        const nearby = within(mine.position, 1.65);
        if (nearby.length > 0) {
          mine.exploded = true;
          mine.node.geometryType = "circle";
          mine.node.color = "#ff7438";
          mine.node.size = [3.3, 3.3, 0.08];
          mine.node.material = {
            shaderMode: "unlit",
            emissiveColor: "#ff521f",
            emissiveIntensity: 2,
            opacity: 0.8,
            transparent: true
          };
          mine.position.z += 0.08;
          mine.node.position = scene.THREE.worldToLocal(mine.position.clone()).toArray();
          for (const [id, target] of nearby) await hit(id, target);
        }
      }
      if (!mine.exploded && mine.ageSeconds >= 7) {
        mines.splice(index, 1);
        await removeVisual(mine.node);
      }
    }
  }

  async function dispose() {
    await Promise.all(Array.from(nodes, node => node.remove()));
    nodes.clear();
  }

  return { attack, update, dispose };
}

const specialAttackTypes = [
  "chain-lightning",
  "piercing-lance",
  "gravity-well",
  "shrapnel-burst",
  "soul-siphon",
  "frost-nova",
  "flame-cone",
  "poison-pool",
  "beam-sweep",
  "proximity-mines"
];

const attackTypes = new Map([
  ["projectile", createProjectileAttack],
  ["orbital", createOrbitalAttack],
  ["random-area", createRandomAreaAttack]
]);
for (const attackType of specialAttackTypes) {
  attackTypes.set(attackType, () => createSpecialAttack(attackType));
}
const selectedAttackTypes = game.params.playerAttackType.split(",").map(type => type.trim());

if (selectedAttackTypes.some(type => type.length === 0)) {
  throw new RangeError("Player attack types must be a comma-separated list of attack names.");
}

const uniqueAttackTypes = [...new Set(selectedAttackTypes)];

for (const attackType of uniqueAttackTypes) {
  if (!attackTypes.has(attackType)) {
    throw new RangeError(`Unknown player attack type: ${attackType}`);
  }
}

const activeAttacks = [];
for (const attackType of uniqueAttackTypes) {
  activeAttacks.push(await attackTypes.get(attackType)());
}

const timedAttacks = activeAttacks.filter(attack => attack.attack);
let attackElapsedSeconds = 0;
let attackEnabled = false;
game.log("Player attack script ready:", uniqueAttackTypes.join(", "), "Attack Area:", attackArea.id);

function findNearestTarget(position) {
  let nearestTargetId = null;
  let nearestDistance = Infinity;

  for (const [targetId, target] of monsterPositions) {
    const areaPosition = attackArea.THREE.worldToLocal(new THREE.Vector3(...target.position));
    if (
      Math.abs(areaPosition.x) > attackArea.size[0] / 2
      || Math.abs(areaPosition.y) > attackArea.size[1] / 2
      || Math.abs(areaPosition.z) > attackArea.size[2] / 2
    ) {
      continue;
    }

    const distance = Math.hypot(
      target.position[0] - position.x,
      target.position[1] - position.y
    );
    if (distance < nearestDistance) {
      nearestTargetId = targetId;
      nearestDistance = distance;
    }
  }

  return nearestTargetId;
}

const stopListeningForMonsters = game.signals.on("monster-position", ({ targetId, position, active }) => {
  if (typeof targetId !== "string" || targetId.length === 0) {
    throw new TypeError("Monster position requires a target ID.");
  }

  if (!active) {
    if (monsterPositions.has(targetId)) {
      game.log("Player attack stopped tracking monster:", targetId);
    }
    monsterPositions.delete(targetId);
    if (monsterPositions.size === 0) {
      attackEnabled = false;
      attackElapsedSeconds = 0;
    }
    return;
  }

  if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) {
    throw new TypeError("Monster position must contain three finite numbers.");
  }

  if (!monsterPositions.has(targetId)) {
    game.log("Player attack tracking monster:", targetId);
  }
  monsterPositions.set(targetId, { position });
});

const stopListeningForAttackStarts = game.signals.on("attack-start", () => {
  const position = player.THREE.getWorldPosition(new THREE.Vector3());
  const targetId = findNearestTarget(position);
  game.log("Attack Area received attack-start; selected target:", targetId || "none");
  attackEnabled = true;
  attackElapsedSeconds = game.params.playerAttackIntervalSeconds;
});

const stopListeningForAttackEnds = game.signals.on("attack-end", () => {
  const position = player.THREE.getWorldPosition(new THREE.Vector3());
  const targetId = findNearestTarget(position);
  game.log("Attack Area received attack-end; remaining target:", targetId || "none");
  if (!targetId) {
    attackEnabled = false;
    attackElapsedSeconds = 0;
  }
});

game.onUpdate(async ({ deltaSeconds }) => {
  if (attackEnabled) {
    if (timedAttacks.length > 0) {
      const position = player.THREE.getWorldPosition(new THREE.Vector3());
      const targetId = findNearestTarget(position);
      if (targetId) {
        attackElapsedSeconds += deltaSeconds;
        if (attackElapsedSeconds >= game.params.playerAttackIntervalSeconds) {
          attackElapsedSeconds %= game.params.playerAttackIntervalSeconds;
          for (const attack of timedAttacks) {
            await attack.attack(position, targetId);
          }
        }
      }
    }
  } else {
    attackElapsedSeconds = 0;
  }

  for (const attack of activeAttacks) {
    await attack.update(deltaSeconds);
  }
});

game.onStop(async () => {
  stopListeningForMonsters();
  stopListeningForAttackStarts();
  stopListeningForAttackEnds();
  for (const attack of activeAttacks) {
    if (attack.dispose) {
      await attack.dispose();
    }
  }
});
