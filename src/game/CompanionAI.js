import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { soundSystem } from '../core/SoundSystem.js';
import { getTerrainHeight } from '../world/WorldBuilder.js';
import { resolveCircleCollisions } from './PlayerController.js';
import { attachShotgunToGroup, createSpeakingSprite, updateCharacterAnimation, updateGroupGunTransform } from './AnimationHelper.js';
import { lineBlockedByObstacles } from './EnemyAI.js';
import { createPathState, getNextPathWaypoint } from './Pathfinding.js';

export class CompanionAgent {
  constructor(world, data, index = 0) {
    this.world = world;
    this.name = data.name;
    this.index = index;
    this.instance = data.instance;
    this.group = data.instance.group;
    this.line = data.line;
    this.homePos = new THREE.Vector3(data.x, 0, data.z);
    this.homeRotY = data.rotY;

    this.position = this.homePos.clone();
    this.yaw = this.homeRotY;
    this.mode = 'WAIT'; // 'WAIT' | 'FOLLOW'
    this.alive = true;
    this.downed = false;
    this.reviveTimer = 0;
    this.beingCarried = false;
    this.abductedBy = null;
    this.health = 100;
    this.invulnTimer = 0;
    this.noiseRadius = 0;
    this.rocks = 1;
    this.maxRocks = 3;
    this.throwTimer = 0;
    this.throwCooldown = 0;
    this.sprinting = false;
    this.crouching = false;
    this.inBush = false;
    this.hidingInBush = false;
    this.animTime = Math.random() * 6;

    // Objetivo orgánico independiente (sin formación cuadriculada ni dar vueltas en reposo)
    this.targetPos = this.homePos.clone();
    this.lastPlayerAnchor = this.homePos.clone();
    this.retargetTimer = 0.2 + index * 0.4;
    this.ambientTimer = 4.5 + index * 2.1;
    this.preferredAngle = (index * 2.1) + 1.4;
    this.preferredDist = 3.2 + index * 1.1;

    // Linterna real solo en el primer compañero para no multiplicar SpotLights en cada píxel de la GPU
    this.flashlightOn = true;
    if (index === 0 && this.group.parent) {
      this.flashlight = new THREE.SpotLight(0xfff0cc, 8.5, 24, Math.PI / 5.5, 0.5, 1.3);
      this.flashlightTarget = new THREE.Object3D();
      this.group.parent.add(this.flashlight, this.flashlightTarget);
      this.flashlight.target = this.flashlightTarget;
    } else {
      this.flashlight = { intensity: 0, position: new THREE.Vector3() };
      this.flashlightTarget = { position: new THREE.Vector3() };
    }

    this.combatMode = false;
    this.isDog = false;
    this.dogTimer = 0;
    this.humanInstance = this.instance;
    this.gunCooldown = 0.4 + index * 0.35;
    this.gunShootTimer = 0;
    this.gunData = attachShotgunToGroup(this.group, modelRegistry);
    this.gunMesh = this.gunData?.wrapper || null;

    this.speakSprite = createSpeakingSprite();
    this.speakSprite.position.set(0, 2.18, 0);
    this.group.add(this.speakSprite);
    this.pathState = createPathState();
  }

  updateGunTransform() {
    updateGroupGunTransform(this.group, this.gunData);
  }

  reset() {
    this.position.copy(this.homePos);
    this.yaw = this.homeRotY;
    this.mode = 'WAIT';
    this.alive = true;
    this.downed = false;
    this.reviveTimer = 0;
    this.beingCarried = false;
    this.abductedBy = null;
    this.health = 100;
    this.invulnTimer = 0;
    this.noiseRadius = 0;
    this.rocks = 1;
    this.throwTimer = 0;
    this.throwCooldown = 0;
    this.sprinting = false;
    this.crouching = false;
    this.inBush = false;
    this.hidingInBush = false;
    this.combatMode = false;
    if (this.isDog) this.restoreHuman();
    this.gunCooldown = 0.4 + this.index * 0.35;
    this.gunShootTimer = 0;
    if (this.gunMesh) this.gunMesh.visible = false;
    this.targetPos.copy(this.homePos);
    this.lastPlayerAnchor.copy(this.homePos);
    this.retargetTimer = 0.2;
    this.pathState = createPathState();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
  }

  transformToDog(duration = 18) {
    if (!this.alive) return;
    if (!this.isDog) {
      this.humanInstance = this.instance;
      const dogInst = modelRegistry.spawn('dog');
      const parent = this.group.parent;
      if (parent) parent.remove(this.group);
      this.instance = dogInst;
      this.group = dogInst.group;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw;
      if (parent) parent.add(this.group);
      if (this.gunMesh) this.gunMesh.visible = false;
    }
    this.isDog = true;
    this.dogTimer = Math.max(this.dogTimer, duration);
  }

  restoreHuman() {
    if (!this.isDog) return;
    this.isDog = false;
    this.dogTimer = 0;
    if (this.humanInstance) {
      const parent = this.group.parent;
      if (parent) parent.remove(this.group);
      this.instance = this.humanInstance;
      this.group = this.instance.group;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw;
      if (parent) parent.add(this.group);
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.retargetTimer = 0;
  }

  takeDamage(amount) {
    if (!this.alive || this.downed || this.invulnTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = 0.85;
    this.reviveTimer = Math.max(0, this.reviveTimer - 0.8);
    if (this.name === 'Wiliam') {
      const clip = Math.random() < 0.5 ? 'w_quejido' : 'w_me_pego';
      soundSystem.playVoice(clip, 1.8, 0.95, this.position);
    } else if (this.name === 'Brayan') {
      const clip = Math.random() < 0.5 ? 'b_gonorrea' : 'b_ahgg';
      soundSystem.playVoice(clip, 1.8, 0.95, this.position);
    }
    if (this.health <= 0) {
      this.alive = false;
      this.downed = true;
      this.sprinting = false;
      this.reviveTimer = 0;
      return 'DOWNED';
    }
    return 'HIT';
  }

  revive(hp = 50) {
    if (!this.downed) return;
    this.downed = false;
    this.alive = true;
    this.health = hp;
    this.invulnTimer = 2.2;
    this.reviveTimer = 0;
    this.beingCarried = false;
    this.abductedBy = null;
    soundSystem.playPickup();
  }

  findNearestEnemy(enemies) {
    let nearest = null;
    let minDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.position.x - this.position.x, e.position.z - this.position.z);
      if (d < minDist) {
        minDist = d;
        nearest = e;
      }
    }
    return { enemy: nearest, dist: minDist };
  }

  findBestCoverBush(player, nearestEnemy, companions) {
    let bestBush = null;
    let bestScore = -Infinity;

    for (const b of this.world.bushes) {
      const distFromPlayer = Math.hypot(b.x - player.position.x, b.z - player.position.z);
      const distFromSelf = Math.hypot(b.x - this.position.x, b.z - this.position.z);
      if (distFromPlayer > 14 || distFromSelf > 16) continue;

      const distFromEnemy = nearestEnemy
        ? Math.hypot(b.x - nearestEnemy.position.x, b.z - nearestEnemy.position.z)
        : 20;

      // Evitar amontonarse en el mismo arbusto que otro compañero
      let crowdedPenalty = 0;
      for (const other of companions) {
        if (other === this) continue;
        if (Math.hypot(b.x - other.targetPos.x, b.z - other.targetPos.z) < 1.8) {
          crowdedPenalty += 10;
        }
      }

      const score = distFromEnemy * 1.3 - distFromSelf * 0.6 - crowdedPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestBush = b;
      }
    }
    return bestBush;
  }

  update(dt, player, enemies = [], companions = [], onThrowRock, onFireGun, downedAllies = [], onReviveAlly = null) {
    this.animTime += dt;
    if (this.speakSprite) {
      const speaking = this.alive && !this.beingCarried && soundSystem.activeSpeaker === this.name;
      this.speakSprite.visible = speaking;
      if (speaking) {
        const pulse = 0.42 + Math.sin(this.animTime * 9) * 0.05;
        this.speakSprite.scale.set(pulse, pulse, 1);
      }
    }
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.throwTimer > 0) this.throwTimer = Math.max(0, this.throwTimer - dt);
    if (this.throwCooldown > 0) this.throwCooldown = Math.max(0, this.throwCooldown - dt);
    if (this.gunCooldown > 0) this.gunCooldown = Math.max(0, this.gunCooldown - dt);
    if (this.gunShootTimer > 0) this.gunShootTimer = Math.max(0, this.gunShootTimer - dt);
    if (this.isDog) {
      this.dogTimer = Math.max(0, this.dogTimer - dt);
      this.dogBarkTimer = (this.dogBarkTimer ?? (4 + Math.random() * 4)) - dt;
      if (this.dogBarkTimer <= 0 && this.alive) {
        this.dogBarkTimer = 6.0 + Math.random() * 5.0;
        soundSystem.playDogBark(this.position);
      }
      if (this.dogTimer <= 0) this.restoreHuman();
    }

    if (!this.alive) {
      this.noiseRadius = 0;
      this.flashlightOn = false;
      this.flashlight.intensity = 0;
      if (this.beingCarried && player.carryingFriend) {
        const faceYaw = player.yaw + Math.PI;
        const heightOffset = player.firstPerson ? 0.88 : 1.02;
        const forwardDist = player.firstPerson ? 0.68 : 0.56;
        this.position.set(
          player.position.x + Math.sin(faceYaw) * forwardDist,
          player.position.y + heightOffset,
          player.position.z + Math.cos(faceYaw) * forwardDist
        );
        this.group.position.copy(this.position);
        this.group.rotation.y = faceYaw + Math.PI / 2;
        this.currentAnimState = 'carried';
        updateCharacterAnimation(this.instance, { state: 'carried', time: this.animTime, dt });
        return;
      }
      if (this.abductedBy && !this.abductedBy.dead && this.abductedBy.abductTarget === this) {
        this.group.position.copy(this.position);
        this.group.rotation.y = this.abductedBy.yaw + Math.PI;
        if (this.gunMesh) this.gunMesh.visible = false;
        this.currentAnimState = 'abducted';
        updateCharacterAnimation(this.instance, { state: 'abducted', time: this.animTime, dt });
        return;
      }
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      this.group.position.copy(this.position);
      this.currentAnimState = 'death';
      updateCharacterAnimation(this.instance, { state: 'death', time: this.animTime, dt });
      return;
    }

    if (this.abductedBy) {
      if (this.abductedBy.dead || this.abductedBy.abductTarget !== this) {
        this.abductedBy = null;
      } else {
        this.sprinting = false;
        this.crouching = false;
        this.noiseRadius = 8;
        this.flashlight.position.set(this.position.x, this.position.y + 1.15, this.position.z);
        this.flashlightTarget.position.set(
          this.position.x + Math.sin(this.yaw) * 8,
          this.position.y + 0.8,
          this.position.z + Math.cos(this.yaw) * 8
        );
        this.group.position.copy(this.position);
        this.group.rotation.y = this.abductedBy.yaw + Math.PI;
        if (this.gunMesh) this.gunMesh.visible = false;
        this.currentAnimState = 'abducted';
        updateCharacterAnimation(this.instance, { state: 'abducted', time: this.animTime, dt });
        return;
      }
    }

    if (this.mode === 'WAIT') {
      this.sprinting = false;
      this.crouching = false;
      this.hidingInBush = false;
      this.flashlightOn = true;
      this.flashlight.intensity = 9;
      this.flashlight.position.set(this.position.x, this.position.y + 1.35, this.position.z);
      this.flashlightTarget.position.set(
        this.position.x + Math.sin(this.yaw) * 10,
        this.position.y + 1.1,
        this.position.z + Math.cos(this.yaw) * 10
      );
      const dx = player.position.x - this.position.x;
      const dz = player.position.z - this.position.z;
      if (Math.hypot(dx, dz) < 8) {
        this.faceDirection(dx, dz, dt * 4);
      } else {
        const diff = Math.atan2(Math.sin(this.homeRotY - this.yaw), Math.cos(this.homeRotY - this.yaw));
        this.yaw += diff * Math.min(1, dt * 3);
      }
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      if (this.gunMesh) this.gunMesh.visible = this.combatMode;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw;
      this.currentAnimState = this.combatMode ? 'gunIdle' : 'idle';
      updateCharacterAnimation(this.instance, { state: this.currentAnimState, time: this.animTime, dt });
      this.updateGunTransform();
      return;
    }

    const aliveEnemies = enemies.filter((e) => !e.dead);
    const { enemy: nearestEnemy, dist: enemyDist } = this.findNearestEnemy(aliveEnemies);
    const anyAlerted = aliveEnemies.some((e) => e.state === 'ALERT');
    const enemyAlerted = nearestEnemy && nearestEnemy.state !== 'PATROL';
    const dangerClose = enemyDist < 20 || (enemyAlerted && enemyDist < 28);
    const cautionZone = enemyDist < 27;

    if (this.gunMesh) {
      this.gunMesh.visible = this.combatMode;
    }

    // Prioridad 1: ir a revivir a un aliado caído si está cerca y accesible
    let rescueTarget = null;
    let bestRescueDist = 95;
    if (Array.isArray(downedAllies)) {
      for (const ally of downedAllies) {
        if (!ally || ally === this || !ally.downed || ally.beingCarried || ally.abductedBy) continue;
        const dAlly = Math.hypot(ally.position.x - this.position.x, ally.position.z - this.position.z);
        if (dAlly < bestRescueDist) {
          bestRescueDist = dAlly;
          rescueTarget = ally;
        }
      }
    }
    if (rescueTarget) {
      const rx = rescueTarget.position.x - this.position.x;
      const rz = rescueTarget.position.z - this.position.z;
      this.crouching = bestRescueDist <= 1.95;
      if (bestRescueDist > 1.95) {
        this.reviveTimer = 0;
        const wp = bestRescueDist > 2.6
          ? getNextPathWaypoint(this.position, rescueTarget.position, this.world.colliders, this.pathState, dt)
          : rescueTarget.position;
        const mx = wp.x - this.position.x;
        const mz = wp.z - this.position.z;
        const mLen = Math.hypot(mx, mz);
        if (mLen > 0.01) {
          const rSpeed = 7.4;
          this.sprinting = true;
          this.position.x += (mx / mLen) * rSpeed * dt;
          this.position.z += (mz / mLen) * rSpeed * dt;
          resolveCircleCollisions(this.position, 0.42, this.world.colliders);
          this.faceDirection(mx, mz, dt * 10);
        }
        this.position.y = getTerrainHeight(this.position.x, this.position.z);
        this.group.position.copy(this.position);
        this.group.rotation.y = this.yaw;
        this.currentAnimState = this.combatMode ? 'runGun' : 'run';
        updateCharacterAnimation(this.instance, { state: this.currentAnimState, time: this.animTime, dt });
        if (!this.isDog) this.updateGunTransform();
        return;
      }
      // Llegó junto al aliado caído: agacharse y revivirlo durante ~2.6s
      this.sprinting = false;
      this.faceDirection(rx, rz, dt * 10);
      this.reviveTimer += dt;
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw;
      this.currentAnimState = 'crouch';
      updateCharacterAnimation(this.instance, { state: 'crouch', time: this.animTime, dt });
      if (this.reviveTimer >= 2.6) {
        this.reviveTimer = 0;
        onReviveAlly?.(rescueTarget, this);
      }
      return;
    }
    this.reviveTimer = 0;

    // En modo combate (al rescatar a Juancho) ayudan disparando con escopeta sin agacharse (solo si tienen línea de visión clara <= 14m)
    if (this.combatMode) {
      this.crouching = false;
      const canSeeEnemy =
        nearestEnemy &&
        enemyDist < 14 &&
        enemyDist > 1.6 &&
        !lineBlockedByObstacles(this.position.x, this.position.z, nearestEnemy.position.x, nearestEnemy.position.z, this.world);
      if (canSeeEnemy && this.gunCooldown <= 0) {
        this.gunCooldown = 1.45 + Math.random() * 0.55;
        this.gunShootTimer = 0.55;
        this.faceDirection(nearestEnemy.position.x - this.position.x, nearestEnemy.position.z - this.position.z, 1);
        onFireGun?.(this, nearestEnemy);
      }
      if (this.gunShootTimer > 0) {
        this.position.y = getTerrainHeight(this.position.x, this.position.z);
        this.group.position.copy(this.position);
        this.group.rotation.y = this.yaw;
        this.currentAnimState = 'gunplay';
        updateCharacterAnimation(this.instance, { state: 'gunplay', time: this.animTime, dt });
        this.updateGunTransform();
        return;
      }
    } else {
      // Si descubrieron a Sebas (anyAlerted) o hay peligro, los compañeros mantienen sigilo para no delatarse
      this.crouching = player.crouching || dangerClose || cautionZone || anyAlerted;
    }

    // Recoger piedras del suelo si necesita munición y no hay peligro inmediato
    if (this.rocks < this.maxRocks && !dangerClose) {
      for (const rp of this.world.rockPickups) {
        if (rp.collected) continue;
        const dr = Math.hypot(rp.x - this.position.x, rp.z - this.position.z);
        if (dr < 2.2) {
          rp.collected = true;
          rp.mesh.userData.collected = true;
          rp.mesh.visible = false;
          this.rocks = Math.min(this.maxRocks, this.rocks + 1);
          break;
        }
      }
    }

    // Lanzar piedra si un enemigo está en alerta cerca para defender a Sebas o a sí mismo
    if (
      this.rocks > 0 &&
      this.throwCooldown <= 0 &&
      this.throwTimer <= 0 &&
      nearestEnemy &&
      nearestEnemy.stunTimer <= 0 &&
      nearestEnemy.state === 'ALERT' &&
      enemyDist < 17 &&
      enemyDist > 2.5
    ) {
      this.rocks--;
      this.throwTimer = 0.85;
      this.throwCooldown = 7.5;
      this.faceDirection(nearestEnemy.position.x - this.position.x, nearestEnemy.position.z - this.position.z, 1);
      if (onThrowRock) onThrowRock(this, nearestEnemy);
    }

    if (this.throwTimer > 0) {
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw;
      this.currentAnimState = 'throw';
      updateCharacterAnimation(this.instance, { state: 'throw', time: this.animTime, dt });
      return;
    }

    this.retargetTimer -= dt;
    this.ambientTimer -= dt;
    const distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
    const playerMoved = Math.hypot(
      player.position.x - this.lastPlayerAnchor.x,
      player.position.z - this.lastPlayerAnchor.z
    );

    // Zona de conversación (< 2.9m): si Sebas se acerca para hablar, NO alejarse ni cambiar de punto
    const inTalkRange = distToPlayer < 2.9 && !dangerClose;

    // Cada X segundos (5-9s), probabilidad del 45% de reacomodarse casualmente dentro del rango [2.8m .. 6.0m]
    let ambientReposition = false;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 5.0 + Math.random() * 4.5;
      if (!inTalkRange && !this.hidingInBush && distToPlayer <= 6.8 && Math.random() < 0.45) {
        ambientReposition = true;
      }
    }

    const needsRepick =
      distToPlayer > (anyAlerted ? 9.5 : 7.2) ||
      (dangerClose && !this.hidingInBush && this.retargetTimer <= 0) ||
      (!inTalkRange && !this.hidingInBush && !anyAlerted && playerMoved > 2.0 && this.retargetTimer <= 0) ||
      (this.hidingInBush && !dangerClose && playerMoved > (anyAlerted ? 6.5 : 3.0)) ||
      (!anyAlerted && ambientReposition);

    if (needsRepick) {
      this.retargetTimer = 0.7 + Math.random() * 0.6;
      this.lastPlayerAnchor.copy(player.position);
      this.hidingInBush = false;

      if (dangerClose && distToPlayer < 13) {
        const cover = this.findBestCoverBush(player, nearestEnemy, companions);
        if (cover) {
          this.targetPos.set(
            cover.x + (Math.random() - 0.5) * 0.5,
            0,
            cover.z + (Math.random() - 0.5) * 0.5
          );
          this.hidingInBush = true;
        }
      }

      if (!this.hidingInBush) {
        // Elegir un punto cómodo dentro del rango [2.8m .. 5.8m] alrededor de Sebas
        this.preferredAngle += (Math.random() - 0.5) * (ambientReposition ? 1.4 : 0.65);
        const r = THREE.MathUtils.clamp(this.preferredDist + (Math.random() - 0.5) * 1.4, 2.8, 5.8);
        const baseAngle = player.yaw + this.preferredAngle;
        this.targetPos.set(
          player.position.x + Math.sin(baseAngle) * r,
          0,
          player.position.z + Math.cos(baseAngle) * r
        );
      }
    }

    // Vector hacia objetivo (con pathfinding A* para esquivar chozas/muros/árboles) + separación suave
    const distToTarget = Math.hypot(this.targetPos.x - this.position.x, this.targetPos.z - this.position.z);
    const wantFollowTarget = !inTalkRange && distToTarget > 0.85;
    let moveX = 0;
    let moveZ = 0;
    let moveLen = 0;
    if (wantFollowTarget) {
      const waypoint =
        distToTarget > 1.6
          ? getNextPathWaypoint(this.position, this.targetPos, this.world.colliders, this.pathState, dt)
          : this.targetPos;
      moveX = waypoint.x - this.position.x;
      moveZ = waypoint.z - this.position.z;
      moveLen = Math.hypot(moveX, moveZ);
    }

    let sepX = 0;
    let sepZ = 0;
    for (const other of companions) {
      if (other === this) continue;
      const sx = this.position.x - other.position.x;
      const sz = this.position.z - other.position.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 0.001 && sd < 1.6) {
        const push = (1.6 - sd) / 1.6;
        sepX += (sx / sd) * push * 1.8;
        sepZ += (sz / sd) * push * 1.8;
      }
    }
    const px = this.position.x - player.position.x;
    const pz = this.position.z - player.position.z;
    const pd = Math.hypot(px, pz);
    if (pd > 0.001 && pd < 0.9) {
      const push = (0.9 - pd) / 0.9;
      sepX += (px / pd) * push * 2.0;
      sepZ += (pz / pd) * push * 2.0;
    }

    let animState = 'idle';
    const needsMove = wantFollowTarget || Math.hypot(sepX, sepZ) > 0.35;

    if (needsMove) {
      const dirX = (wantFollowTarget && moveLen > 0.01 ? moveX / moveLen : 0) + sepX;
      const dirZ = (wantFollowTarget && moveLen > 0.01 ? moveZ / moveLen : 0) + sepZ;
      const dirLen = Math.hypot(dirX, dirZ);

      if (dirLen > 0.05) {
        const nx = dirX / dirLen;
        const nz = dirZ / dirLen;

        // Si hay alerta activa, NUNCA corren ni rompen sigilo: se acercan sigilosamente agachados
        const shouldSprint =
          !anyAlerted &&
          !dangerClose &&
          (distToPlayer > 9.5 || (player.sprinting && distToTarget > 3.0));
        this.sprinting = shouldSprint;

        const speed = shouldSprint
          ? 8.2
          : this.crouching
          ? (this.hidingInBush ? 3.3 : anyAlerted ? 3.1 : 2.75)
          : 5.1;
        const stepDist = speed * dt;
        const oldX = this.position.x;
        const oldZ = this.position.z;
        const baseAngle = Math.atan2(nx, nz);

        this.position.x = oldX + Math.sin(baseAngle) * stepDist;
        this.position.z = oldZ + Math.cos(baseAngle) * stepDist;
        resolveCircleCollisions(this.position, 0.42, this.world.colliders);

        let moved = Math.hypot(this.position.x - oldX, this.position.z - oldZ);
        if (moved < stepDist * 0.35 && stepDist > 0.002) {
          const bias = this.steerBias || 1;
          const angles = [0.85 * bias, -0.85 * bias, 1.45 * bias, -1.45 * bias, 2.1 * bias, -2.1 * bias];
          let bestX = this.position.x;
          let bestZ = this.position.z;
          let bestMove = moved;
          for (const offset of angles) {
            const ang = baseAngle + offset;
            this.position.x = oldX + Math.sin(ang) * stepDist;
            this.position.z = oldZ + Math.cos(ang) * stepDist;
            resolveCircleCollisions(this.position, 0.42, this.world.colliders);
            const m = Math.hypot(this.position.x - oldX, this.position.z - oldZ);
            if (m > bestMove) {
              bestMove = m;
              bestX = this.position.x;
              bestZ = this.position.z;
              if (m >= stepDist * 0.72) {
                this.steerBias = offset >= 0 ? 1 : -1;
                break;
              }
            }
          }
          this.position.x = bestX;
          this.position.z = bestZ;
          moved = bestMove;
        }

        // Si un compañero queda muy lejos y atascado (> 18m), reubicarlo detrás de Sebas
        if (distToPlayer > 18 && moved < stepDist * 0.25) {
          this.stuckFarTimer = (this.stuckFarTimer || 0) + dt;
          if (this.stuckFarTimer > 2.5) {
            this.stuckFarTimer = 0;
            const behind = player.yaw + (this.index - 1) * 0.65;
            this.position.set(
              player.position.x + Math.sin(behind) * 3.5,
              player.position.y,
              player.position.z + Math.cos(behind) * 3.5
            );
            resolveCircleCollisions(this.position, 0.42, this.world.colliders);
          }
        } else {
          this.stuckFarTimer = 0;
        }

        this.faceDirection(nx, nz, dt * 9);

        animState = this.combatMode
          ? (shouldSprint || speed > 4 ? 'runGun' : 'gunplay')
          : (shouldSprint ? 'run' : this.crouching ? 'crouchWalk' : 'walk');
      }
    } else {
      this.sprinting = false;
      if (nearestEnemy && enemyDist < 24) {
        this.faceDirection(nearestEnemy.position.x - this.position.x, nearestEnemy.position.z - this.position.z, dt * 4);
      } else if (inTalkRange) {
        this.faceDirection(player.position.x - this.position.x, player.position.z - this.position.z, dt * 5);
      }
      animState = this.combatMode ? 'gunIdle' : (this.crouching ? 'crouch' : 'idle');
    }

    // Verificar si quedó oculto en un arbusto
    this.inBush = false;
    for (const b of this.world.bushes) {
      if ((this.position.x - b.x) ** 2 + (this.position.z - b.z) ** 2 <= (b.radius + 0.35) ** 2) {
        this.inBush = true;
        break;
      }
    }

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    // Apagar linterna al entrar en sigilo, esconderse, transformarse en perro o estar lejos
    const distToPlayerSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
    this.flashlightOn = !this.isDog && !this.crouching && !this.inBush;
    this.flashlight.intensity = this.flashlightOn && distToPlayerSq < 26 * 26 ? 9 : 0;
    this.flashlight.position.set(this.position.x, this.position.y + 1.35, this.position.z);
    this.flashlightTarget.position.set(
      this.position.x + Math.sin(this.yaw) * 10,
      this.position.y + 1.1,
      this.position.z + Math.cos(this.yaw) * 10
    );

    this.noiseRadius = animState === 'run' ? 14 : (animState === 'walk' ? 5 : (animState === 'crouchWalk' ? 1.5 : 0.8));

    this.currentAnimState = this.isDog ? (this.crouching ? 'sit' : needsMove ? (this.sprinting ? 'run' : 'walk') : 'idle') : animState;
    if (distToPlayerSq < 56 * 56) {
      updateCharacterAnimation(this.instance, { state: this.currentAnimState, time: this.animTime, dt });
      if (!this.isDog) this.updateGunTransform();
    }
  }

  faceDirection(dx, dz, alpha) {
    const targetYaw = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += diff * Math.min(1, alpha);
  }
}
