import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { getTerrainHeight, WORLD_BOUNDS } from '../world/WorldBuilder.js';
import { getColliderGrid, resolveCircleCollisions } from './PlayerController.js';
import { updateCharacterAnimation } from './AnimationHelper.js';
import { soundSystem } from '../core/SoundSystem.js';
import { createPathState, getNextPathWaypoint, isLineBlockedInGrid } from './Pathfinding.js';

const _alertMatCache = new Map();

function createAlertSprite(text, color) {
  const key = `${text}|${color}`;
  let mat = _alertMatCache.get(key);
  if (!mat) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 90px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#000000';
    ctx.strokeText(text, 64, 64);
    ctx.fillStyle = color;
    ctx.fillText(text, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    _alertMatCache.set(key, mat);
  }
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.85, 0.85, 1);
  sprite.position.y = 2.45;
  sprite.visible = false;
  return sprite;
}

function segmentIntersectsCircle(x1, z1, dx, dz, lenSq, cx, cz, r) {
  const t = ((cx - x1) * dx + (cz - z1) * dz) / lenSq;
  if (t <= 0.04 || t >= 0.96) return false;
  const closestX = x1 + t * dx;
  const closestZ = z1 + t * dz;
  return (closestX - cx) ** 2 + (closestZ - cz) ** 2 < r * r;
}

export function lineBlockedByObstacles(x1, z1, x2, z2, world) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.001) return false;

  // Chozas (~12)
  for (const h of world.huts) {
    if (segmentIntersectsCircle(x1, z1, dx, dz, lenSq, h.x, h.z, h.radius * 0.85)) return true;
  }

  // Muros, árboles, rocas, tótems, carro: usa grilla espacial exacta (sin falso bloqueo por padding)
  if (world.colliders && world.colliders.length > 0) {
    const grid = getColliderGrid(world.colliders);
    const minGx = Math.floor(Math.min(x1, x2) / 12) - 1;
    const maxGx = Math.floor(Math.max(x1, x2) / 12) + 1;
    const minGz = Math.floor(Math.min(z1, z2) / 12) - 1;
    const maxGz = Math.floor(Math.max(z1, z2) / 12) + 1;
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const cell = grid.get(`${gx},${gz}`);
        if (!cell) continue;
        for (const c of cell) {
          if (c.radius < 0.28) continue;
          if (segmentIntersectsCircle(x1, z1, dx, dz, lenSq, c.x, c.z, c.radius * 0.85)) return true;
        }
      }
    }
  }

  // Arbustos espesos en la línea de visión (descarte rápido AABB)
  if (lenSq > 9 && world.bushes.length > 0) {
    const minX = Math.min(x1, x2) - 2.2;
    const maxX = Math.max(x1, x2) + 2.2;
    const minZ = Math.min(z1, z2) - 2.2;
    const maxZ = Math.max(z1, z2) + 2.2;
    for (const b of world.bushes) {
      if (b.x < minX || b.x > maxX || b.z < minZ || b.z > maxZ) continue;
      if (segmentIntersectsCircle(x1, z1, dx, dz, lenSq, b.x, b.z, b.radius * 0.85)) return true;
    }
  }

  return false;
}

export class EnemyAgent {
  constructor(scene, world, {
    id,
    isBoss = false,
    modelKey = null,
    patrolPoints = [],
    speed = 2.4,
    chaseSpeed = 5.4,
    damage = 22,
  }) {
    this.scene = scene;
    this.world = world;
    this.id = id;
    this.isBoss = isBoss;
    this.patrolPoints = patrolPoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.patrolIndex = 0;

    this.baseWalkSpeed = speed;
    this.baseChaseSpeed = chaseSpeed;
    this.baseDamage = damage;
    this.maxHp = isBoss ? 240 : 100;
    this.hp = this.maxHp;
    this.dead = false;
    this.walkSpeed = speed;
    this.chaseSpeed = chaseSpeed;
    this.damage = damage;

    const resolvedKey = modelKey ?? (isBoss ? 'wifeBoss' : 'warrior');
    this.normalModelKey = resolvedKey;
    this.isWitch = resolvedKey === 'witch';
    this.immortal = false;
    this.onImmortalHit = null;
    this.onDeath = null;
    this.spellCooldown = 0;
    this.spellBeamTimer = 0;
    this.spellBeam = null;
    this.isTransformed = false;
    this.instance = modelRegistry.spawn(resolvedKey);
    this.group = this.instance.group;
    if (!isBoss) {
      // Evita pases costosos de shadow-map skinned por cada NPC en encuentros cercanos
      this.group.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
    }
    this.scene.add(this.group);

    this.questionSprite = createAlertSprite('?', '#facc15');
    this.alertSprite = createAlertSprite('!', '#ef4444');
    this.group.add(this.questionSprite, this.alertSprite);

    // Barra de vida 3D encima del enemigo (visible al recibir daño)
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.y = isBoss ? 2.25 : 2.1;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.11),
      new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide })
    );
    this.hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.91, 0.075),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
    );
    this.hpBarFill.position.z = 0.005;
    this.hpBarGroup.add(hpBg, this.hpBarFill);
    this.hpBarGroup.visible = false;
    this.group.add(this.hpBarGroup);

    // Estrellitas giratorias cuando queda aturdido por un rocazo
    this.starsGroup = new THREE.Group();
    this.starsGroup.position.y = 2.15;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const starGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      this.starsGroup.add(star);
    }
    this.starsGroup.visible = false;
    this.group.add(this.starsGroup);

    this.position = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'PATROL'; // 'PATROL' | 'SUSPICIOUS' | 'SEARCH' | 'ALERT'
    this.suspicion = 0;    // 0..1
    this.lostTimer = 0;
    this.searchTimer = 0;
    this.activeTarget = null;
    this.attackCooldown = 0;
    this.attackAnimTimer = 0;
    this.attackImpactTimer = 0;
    this.pendingAttackTarget = null;
    this.attackCallbacks = null;
    this.hitTimer = 0;
    this.stunTimer = 0;
    this.waitTimer = 0;
    this.detectTimer = Math.random() * 0.12;
    this.lastDet = { seen: false, heard: false, strength: 0, dist: Infinity, target: null };
    this.investigateTarget = new THREE.Vector3();
    this.animTime = Math.random() * 10;
    this.pathState = createPathState();
    this.actionSeq = 0;
    this.lastMoveRatio = 1;

    this.reset();
  }

  swapModel(key) {
    if (!modelRegistry.hasCustomModel(key) && key !== this.normalModelKey) return false;
    const nextInst = modelRegistry.spawn(key);
    this.scene.remove(this.group);
    this.instance = nextInst;
    this.group = nextInst.group;
    if (!this.isBoss) {
      this.group.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
    }
    this.group.add(this.questionSprite, this.alertSprite, this.starsGroup, this.hpBarGroup);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    this.scene.add(this.group);
    return true;
  }

  transformToDemon() {
    if (this.isBoss || this.isTransformed || this.dead) return;
    if (this.swapModel('warriorDemon')) {
      this.isTransformed = true;
      this.walkSpeed = this.baseWalkSpeed * 1.18;
      this.chaseSpeed = this.baseChaseSpeed * 1.15;
      this.damage = Math.round(this.baseDamage * 1.25);
      this.maxHp = 150;
      this.hp = Math.max(this.hp, 150);
    }
  }

  takeDamage(amount, fromPos) {
    if (this.dead) return false;
    if (this.immortal) {
      soundSystem.playWitchSpell?.(false, this.position);
      this.state = 'ALERT';
      this.suspicion = 1;
      if (fromPos) this.investigateTarget.copy(fromPos);
      this.onImmortalHit?.();
      return false;
    }
    soundSystem.playEnemyHit({ isBoss: this.isBoss, isTransformed: this.isTransformed, pos: this.position });
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.dead = true;
      this.stunTimer = 0;
      this.starsGroup.visible = false;
      this.hpBarGroup.visible = false;
      this.questionSprite.visible = false;
      this.alertSprite.visible = false;
      this.onDeath?.(this);
      return true; // murió
    }
    const pct = Math.max(0.02, this.hp / this.maxHp);
    this.hpBarGroup.visible = true;
    this.hpBarFill.scale.x = pct;
    this.hpBarFill.position.x = -(1 - pct) * 0.455;
    this.hpBarFill.material.color.setHex(pct > 0.55 ? 0x22c55e : pct > 0.28 ? 0xfacc15 : 0xef4444);
    this.hitTimer = 0.45;
    this.actionSeq++;
    this.attackImpactTimer = 0;
    this.pendingAttackTarget = null;
    this.state = 'ALERT';
    this.suspicion = 1;
    if (fromPos) this.investigateTarget.copy(fromPos);
    this.updateIndicators();
    return false;
  }

  reset() {
    if (this.isTransformed) {
      this.swapModel(this.normalModelKey);
      this.isTransformed = false;
    }
    this.maxHp = this.isBoss ? 240 : 100;
    this.hp = this.maxHp;
    this.dead = false;
    if (this.hpBarGroup) {
      this.hpBarGroup.visible = false;
      this.hpBarFill.scale.x = 1;
      this.hpBarFill.position.x = 0;
      this.hpBarFill.material.color.setHex(0x22c55e);
    }
    this.walkSpeed = this.baseWalkSpeed;
    this.chaseSpeed = this.baseChaseSpeed;
    this.damage = this.baseDamage;
    const start = this.patrolPoints[0] ?? new THREE.Vector3(0, 0, -20);
    this.position.copy(start);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.patrolIndex = 0;
    this.state = 'PATROL';
    this.suspicion = 0;
    this.lostTimer = 0;
    this.searchTimer = 0;
    this.activeTarget = null;
    this.attackCooldown = 0;
    this.attackAnimTimer = 0;
    this.attackImpactTimer = 0;
    this.pendingAttackTarget = null;
    this.attackCallbacks = null;
    this.hitTimer = 0;
    this.stunTimer = 0;
    this.waitTimer = 0;
    this.starsGroup.visible = false;
    this.group.position.copy(this.position);
    this.updateIndicators();
  }

  triggerFuryAlert(targetPos) {
    this.state = 'ALERT';
    this.suspicion = 1;
    this.lostTimer = 0;
    this.investigateTarget.copy(targetPos);
    this.updateIndicators();
  }

  hearDistraction(targetPos) {
    if (this.state === 'ALERT') return;
    this.state = 'SUSPICIOUS';
    this.suspicion = Math.max(this.suspicion, 0.72);
    this.investigateTarget.copy(targetPos);
    this.updateIndicators();
  }

  triggerHitStagger(fromPos) {
    soundSystem.playEnemyHit({ isBoss: this.isBoss, isTransformed: this.isTransformed, pos: this.position });
    this.hitTimer = 0.75;
    this.actionSeq++;
    this.stunTimer = 4.0;
    this.state = 'SEARCH';
    this.searchTimer = 4.5;
    this.suspicion = 0.55;
    if (fromPos) this.investigateTarget.copy(fromPos);
    this.starsGroup.visible = true;
    this.questionSprite.visible = false;
    this.alertSprite.visible = false;
  }

  updateIndicators() {
    if (this.dead) {
      this.questionSprite.visible = false;
      this.alertSprite.visible = false;
      return;
    }
    // Los demonios de horda no muestran signo de interrogación
    this.questionSprite.visible = !this.isTransformed && (this.state === 'SUSPICIOUS' || this.state === 'SEARCH');
    this.alertSprite.visible = this.state === 'ALERT';
  }

  canDetectTarget(target) {
    if (!target || target.isDog) {
      return { seen: false, heard: false, strength: 0, dist: Infinity, target };
    }
    const toX = target.position.x - this.position.x;
    const toZ = target.position.z - this.position.z;
    const dist = Math.hypot(toX, toZ);

    // 1. Audición por ruido (si está agachado en arbusto casi no hace ruido)
    if (dist <= (target.noiseRadius ?? 0)) {
      return { seen: false, heard: true, strength: 0.75, dist, target };
    }

    // 2. Visión directa (en la noche, apagar la linterna dificulta que te vean)
    let maxSight = this.isBoss ? 22 : 18;
    if (target.flashlightOn === false) maxSight *= 0.65;
    if (target.crouching) maxSight *= 0.55;
    if (target.sprinting) maxSight *= 1.28;
    if (target.inBush) {
      maxSight = target.crouching ? 2.0 : 4.5;
    }

    if (dist > maxSight) return { seen: false, heard: false, strength: 0, dist, target };

    // Ángulo de visión
    const forwardX = Math.sin(this.yaw);
    const forwardZ = Math.cos(this.yaw);
    const dirX = toX / Math.max(0.001, dist);
    const dirZ = toZ / Math.max(0.001, dist);
    const dot = forwardX * dirX + forwardZ * dirZ;
    const halfFovCos = Math.cos(THREE.MathUtils.degToRad(58));

    const veryClose = dist < (target.inBush ? 1.5 : 3.0);
    if (dot < halfFovCos && !veryClose) {
      return { seen: false, heard: false, strength: 0, dist, target };
    }

    // Oclusión por cualquier obstáculo (chozas, muros, árboles, rocas, carro, arbustos)
    if (lineBlockedByObstacles(this.position.x, this.position.z, target.position.x, target.position.z, this.world)) {
      return { seen: false, heard: false, strength: 0, dist, target };
    }

    const proximityFactor = 1.35 - Math.min(1, dist / maxSight);
    return { seen: true, heard: false, strength: 0.95 + proximityFactor, dist, target };
  }

  detectBestTarget(player, companions, friend = null) {
    const candidates = [player, ...companions.filter((c) => c.alive)];
    if (friend && friend.state === 'FOLLOWING' && friend.alive && !friend.beingCarried) {
      candidates.push(friend);
    }
    let best = { seen: false, heard: false, strength: 0, dist: Infinity, target: player };

    for (const c of candidates) {
      const det = this.canDetectTarget(c);
      if (det.seen || det.heard) {
        const score = (det.seen ? 100 : 40) - det.dist;
        const bestScore = (best.seen ? 100 : best.heard ? 40 : -999) - best.dist;
        if (score > bestScore) best = det;
      }
    }
    return best;
  }

  update(dt, player, companions = [], friend = null, onBossAttacked, onCompanionKilled, onFriendAttacked, onRemoteAttacked, allEnemies = []) {
    this.animTime += dt;
    if (this.hpBarGroup && this.hpBarGroup.visible && !this.dead) {
      this.hpBarGroup.lookAt(player.position.x, this.position.y + 2.1, player.position.z);
    }
    if (this.dead) {
      this.currentAnimState = 'death';
      this.group.position.copy(this.position);
      const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
      this.group.visible = distSq <= 75 * 75;
      if (this.group.visible && (this.instance?._deathElapsed ?? 0) < 0.9) {
        updateCharacterAnimation(this.instance, { state: 'death', time: this.animTime, dt });
      }
      return;
    }
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    if (this.spellCooldown > 0) this.spellCooldown = Math.max(0, this.spellCooldown - dt);
    if (this.spellBeamTimer > 0) {
      this.spellBeamTimer = Math.max(0, this.spellBeamTimer - dt);
      if (this.spellBeamTimer <= 0 && this.spellBeam) {
        this.scene.remove(this.spellBeam);
        this.spellBeam = null;
      }
    }

    if (this.activeTarget?.isDog) {
      this.activeTarget = null;
      this.state = 'PATROL';
      this.suspicion = 0;
      this.updateIndicators();
    }

    // Impacto sincronizado con el punto de contacto de la animación de golpe
    if (this.attackImpactTimer > 0) {
      this.attackImpactTimer = Math.max(0, this.attackImpactTimer - dt);
      if (this.attackImpactTimer <= 0 && this.pendingAttackTarget) {
        const hitTarget = this.pendingAttackTarget;
        this.pendingAttackTarget = null;
        const reachDist = hitTarget?.position ? this.position.distanceTo(hitTarget.position) : Infinity;
        if (reachDist <= 2.65 && this.stunTimer <= 0 && this.hitTimer <= 0 && !hitTarget?.isDog) {
          if (hitTarget === player) {
            player.takeDamage(this.damage);
            if (this.isBoss && onBossAttacked) onBossAttacked();
          } else if (hitTarget === friend) {
            friend.takeDamage(Math.max(10, Math.round(this.damage * 0.7)));
            if (onFriendAttacked) onFriendAttacked();
          } else if (hitTarget?.takeDamage) {
            const res = hitTarget.takeDamage(this.damage);
            if (res === 'DEAD' && onCompanionKilled) {
              onCompanionKilled(hitTarget.name);
            }
          } else if (hitTarget?.id && onRemoteAttacked) {
            onRemoteAttacked(hitTarget.id, this.damage, this.isBoss);
          }
        }
      }
    }

    if (this.hitTimer > 0 && this.stunTimer <= 0) {
      this.currentAnimState = 'hit';
      this.hitTimer = Math.max(0, this.hitTimer - dt);
      const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
      this.group.visible = distSq <= 95 * 95;
      if (this.group.visible) {
        updateCharacterAnimation(this.instance, { state: 'hit', time: this.animTime, dt, actionToken: this.actionSeq });
      }
      return;
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      if (this.hitTimer > 0) this.hitTimer = Math.max(0, this.hitTimer - dt);

      this.starsGroup.visible = true;
      this.starsGroup.rotation.y += dt * 6.5;
      this.group.rotation.y = this.yaw + Math.sin(this.animTime * 4) * 0.22;

      const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
      this.group.visible = distSq <= 95 * 95;
      if (this.group.visible) {
        const stunAnim = this.hitTimer > 0 ? 'hit' : 'idle';
        this.currentAnimState = stunAnim;
        updateCharacterAnimation(this.instance, {
          state: stunAnim,
          time: this.animTime,
          dt,
        });
      }

      if (this.stunTimer <= 0) {
        this.starsGroup.visible = false;
        this.updateIndicators();
      }
      return;
    }

    // En modo horda (Juancho rescatado), los demonios van directo hacia Sebas y Juancho
    // sin gastar CPU en raycasts de sigilo contra 500+ colliders cada frame
    const hordeActive = this.isTransformed && friend && friend.state === 'FOLLOWING' && friend.alive;
    const prevState = this.state;
    let det = this.lastDet;

    if (hordeActive) {
      this.state = 'ALERT';
      this.suspicion = 1;
      const dPlayer = this.position.distanceTo(player.position);
      const dFriend = !friend.beingCarried ? this.position.distanceTo(friend.position) : Infinity;
      const chaseTarget = dFriend < dPlayer ? friend : player;
      this.activeTarget = chaseTarget;
      this.investigateTarget.copy(chaseTarget.position);
      this.lostTimer = 0;
    } else {
      this.detectTimer -= dt;
      if (this.detectTimer <= 0) {
        this.detectTimer = 0.12;
        this.lastDet = this.detectBestTarget(player, companions, friend);
      }
      det = this.lastDet;

      if (det.seen || det.heard) {
        // Solo actualiza última posición conocida mientras lo ve o lo oye
        this.activeTarget = det.target;
        this.investigateTarget.copy(det.target.position);
        this.lostTimer = 0;

        const rate = (det.seen ? 0.95 : 0.55) * det.strength * (this.isBoss ? 1.25 : 1);
        this.suspicion = Math.min(1, this.suspicion + rate * dt);

        if (this.suspicion >= 1) {
          this.state = 'ALERT';
        } else if (this.suspicion > 0.25 && (this.state === 'PATROL' || this.state === 'SEARCH')) {
          this.state = 'SUSPICIOUS';
        }
      } else {
        if (this.state === 'ALERT') {
          this.lostTimer += dt;
          const distToLast = Math.hypot(
            this.investigateTarget.x - this.position.x,
            this.investigateTarget.z - this.position.z
          );
          // Si se escondió y ya no lo ve (1.8s o llegó al último punto visto), entra en MODO BÚSQUEDA
          if (this.lostTimer > 1.8 || distToLast < 1.8) {
            this.state = 'SEARCH';
            this.searchTimer = 5.5;
            this.suspicion = 0.65;
            this.lostTimer = 0;
          }
        } else if (this.state === 'SEARCH') {
        this.searchTimer -= dt;
        this.suspicion = Math.max(0.2, (this.searchTimer / 5.5) * 0.65);
        if (this.searchTimer <= 0) {
          this.state = 'PATROL';
          this.suspicion = 0;
          this.activeTarget = null;
        }
        } else {
          this.suspicion = Math.max(0, this.suspicion - 0.28 * dt);
          if (this.suspicion <= 0.05) {
            this.state = 'PATROL';
            this.activeTarget = null;
          }
        }
      }
    }

    if (prevState !== this.state) {
      if ((this.state === 'SUSPICIOUS' || this.state === 'SEARCH') && prevState === 'PATROL') {
        soundSystem.playSuspicious();
      } else if (this.state === 'ALERT') {
        if (this.isTransformed) soundSystem.playDemonRoar(3.0, this.position);
        else soundSystem.playAlert(this.position);
      }
      this.updateIndicators();
    }

    // Movimiento según estado
    let moveState = 'idle';

    if (this.state === 'ALERT') {
      const targetPos = hordeActive ? this.investigateTarget : (det?.seen ? det.target.position : this.investigateTarget);
      const dx = targetPos.x - this.position.x;
      const dz = targetPos.z - this.position.z;
      const dist = Math.hypot(dx, dz);

      if (this.isTransformed && dist < 30 && Math.random() < dt * 0.25) {
        soundSystem.playDemonRoar(4.5, this.position);
      } else if (this.isTransformed && dist >= 30 && Math.random() < dt * 0.12) {
        soundSystem.playSfx('demon_distant', 0.55, 7.0, this.position);
      }

      if (
        this.isWitch &&
        dist <= 13.5 &&
        dist > 2.4 &&
        this.activeTarget &&
        !this.activeTarget.isDog &&
        (this.spellCooldown <= 0 || this.attackAnimTimer > 0) &&
        !lineBlockedByObstacles(this.position.x, this.position.z, targetPos.x, targetPos.z, this.world)
      ) {
        this.faceDirection(dx, dz, dt * 10);
        if (this.spellCooldown <= 0) {
          this.spellCooldown = 3.4;
          this.attackAnimTimer = 0.72;
          this.actionSeq++;
          const castTarget = this.activeTarget;
          const doTransform = Math.random() < 0.45 && typeof castTarget.transformToDog === 'function';
          soundSystem.playWitchSpell(doTransform, this.position);

          // Rayo mágico visual desde el báculo de la bruja hasta el objetivo
          const start = new THREE.Vector3(this.position.x, this.position.y + 1.45, this.position.z);
          const end = new THREE.Vector3(castTarget.position.x, castTarget.position.y + 1.05, castTarget.position.z);
          const beamLen = start.distanceTo(end);
          if (this.spellBeam) this.scene.remove(this.spellBeam);
          this.spellBeam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.09, beamLen, 6),
            new THREE.MeshBasicMaterial({
              color: doTransform ? 0x4ade80 : 0xc084fc,
              transparent: true,
              opacity: 0.9,
            })
          );
          this.spellBeam.position.copy(start).lerp(end, 0.5);
          this.spellBeam.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            end.clone().sub(start).normalize()
          );
          this.scene.add(this.spellBeam);
          this.spellBeamTimer = 0.28;

          if (doTransform) {
            castTarget.transformToDog(18);
          } else if (castTarget === player) {
            player.takeDamage(this.damage);
          } else if (castTarget?.takeDamage) {
            const res = castTarget.takeDamage(this.damage);
            if (res === 'DEAD' && onCompanionKilled) onCompanionKilled(castTarget.name);
          }
        }
        moveState = this.attackAnimTimer > 0 ? 'skill' : 'combatIdle';
      } else {
        const inAttackRange = dist <= 2.3 || (this.currentAnimState === 'combatIdle' && dist <= 2.75);
        if ((inAttackRange || (this.attackAnimTimer > 0 && !this.isWitch)) && (hordeActive || this.state === 'ALERT') && this.activeTarget) {
          const hitTarget = this.activeTarget;
          this.faceDirection(dx, dz, dt * 12);
          if (this.attackCooldown <= 0 && dist <= 2.3) {
            const atkClip = this.instance?.actions?.attack?.getClip?.();
            const playDur = THREE.MathUtils.clamp((atkClip?.duration ?? 0.9) / 1.25, 0.55, 1.15);
            this.attackCooldown = this.isBoss ? 1.15 : 1.35;
            this.attackAnimTimer = playDur;
            // El daño se aplica sincronizado con el impacto del golpe (~38% de la animación)
            this.attackImpactTimer = playDur * 0.38;
            this.pendingAttackTarget = hitTarget;
            this.actionSeq++;
          }
          moveState = this.attackAnimTimer > 0 ? 'attack' : 'combatIdle';
        } else {
          this.moveToward(targetPos, this.chaseSpeed, dt);
          moveState = 'run';
        }
      }
    } else if (this.state === 'SEARCH' || this.state === 'SUSPICIOUS') {
      const dx = this.investigateTarget.x - this.position.x;
      const dz = this.investigateTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.8) {
        const searchSpeed = this.isBoss && this.state === 'SEARCH' ? this.walkSpeed * 0.95 : this.walkSpeed * 1.15;
        this.moveToward(this.investigateTarget, searchSpeed, dt);
        moveState = this.isBoss && this.state === 'SEARCH' ? 'crouchWalk' : 'walk';
      } else {
        // Mira alrededor buscando en la última zona conocida
        this.yaw += Math.sin(this.animTime * 1.8) * 1.1 * dt;
        moveState = this.isBoss && this.state === 'SEARCH' ? 'crouch' : 'idle';
      }
    } else {
      // PATROL
      if (this.patrolPoints.length > 0) {
        const wp = this.patrolPoints[this.patrolIndex];
        const dist = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
        if (dist < 1.1) {
          this.waitTimer += dt;
          if (this.waitTimer > 1.2) {
            this.waitTimer = 0;
            this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
          }
          moveState = 'idle';
        } else {
          this.moveToward(wp, this.walkSpeed, dt);
          if (this.pathState?.stuckTimer >= 0.7) {
            this.pathState.stuckTimer = 0;
            this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
          }
          moveState = 'walk';
        }
      }
    }

    // Separación suave entre enemigos cercanos para evitar atorar entradas/casas
    for (let i = 0; i < allEnemies.length; i++) {
      const other = allEnemies[i];
      if (!other || other === this || other.dead) continue;
      const ex = this.position.x - other.position.x;
      const ez = this.position.z - other.position.z;
      const edSq = ex * ex + ez * ez;
      if (edSq > 0.0001 && edSq < 1.05 * 1.05) {
        const ed = Math.sqrt(edSq);
        const push = (1.05 - ed) * 0.45;
        this.position.x += (ex / ed) * push;
        this.position.z += (ez / ed) * push;
      }
    }

    // Mantener margen de combate para que el enemigo no se meta encima de la cámara/cuerpo
    const minSpacing = 1.45;
    const actors = [player, ...companions.filter((c) => c.alive)];
    for (const actor of actors) {
      const sx = this.position.x - actor.position.x;
      const sz = this.position.z - actor.position.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 0.001 && sd < minSpacing) {
        this.position.x = actor.position.x + (sx / sd) * minSpacing;
        this.position.z = actor.position.z + (sz / sd) * minSpacing;
      }
    }

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.currentAnimState = moveState;
    // Distance culling + Animation LOD para enemigos lejanos
    const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
    const isVisible = distSq <= 68 * 68;
    this.group.visible = isVisible;
    if (isVisible) {
      updateCharacterAnimation(this.instance, {
        state: moveState,
        time: this.animTime,
        dt,
        actionToken: this.actionSeq,
        speedScale: moveState === 'run' || moveState === 'walk' ? Math.max(0.45, this.lastMoveRatio) : 1,
      });
    }
  }

  moveToward(target, speed, dt) {
    const directDist = Math.hypot(target.x - this.position.x, target.z - this.position.z);
    if (directDist < 0.01) {
      this.lastMoveRatio = 1;
      return;
    }

    const needNav =
      directDist > 1.6 ||
      isLineBlockedInGrid(this.position.x, this.position.z, target.x, target.z, this.world.colliders);
    const waypoint = needNav
      ? getNextPathWaypoint(this.position, target, this.world.colliders, this.pathState, dt)
      : target;

    const dx = waypoint.x - this.position.x;
    const dz = waypoint.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return;

    const stepDist = speed * dt;
    const oldX = this.position.x;
    const oldZ = this.position.z;
    const baseAngle = Math.atan2(dx, dz);

    this.position.x = oldX + Math.sin(baseAngle) * stepDist;
    this.position.z = oldZ + Math.cos(baseAngle) * stepDist;
    resolveCircleCollisions(this.position, 0.45, this.world.colliders);

    let moved = Math.hypot(this.position.x - oldX, this.position.z - oldZ);
    if (moved < stepDist * 0.35 && stepDist > 0.002) {
      const bias = this.steerBias || 1;
      const angles = [0.85 * bias, -0.85 * bias, 1.45 * bias, -1.45 * bias, 2.1 * bias, -2.1 * bias];
      let bestX = this.position.x;
      let bestZ = this.position.z;
      let bestMove = moved;
      let bestAng = baseAngle;

      for (const offset of angles) {
        const ang = baseAngle + offset;
        this.position.x = oldX + Math.sin(ang) * stepDist;
        this.position.z = oldZ + Math.cos(ang) * stepDist;
        resolveCircleCollisions(this.position, 0.45, this.world.colliders);
        const m = Math.hypot(this.position.x - oldX, this.position.z - oldZ);
        if (m > bestMove) {
          bestMove = m;
          bestX = this.position.x;
          bestZ = this.position.z;
          bestAng = ang;
          if (m >= stepDist * 0.72) {
            this.steerBias = offset >= 0 ? 1 : -1;
            break;
          }
        }
      }
      this.position.x = bestX;
      this.position.z = bestZ;
      this.lastMoveRatio = Math.min(1, bestMove / stepDist);
      this.faceDirection(Math.sin(bestAng), Math.cos(bestAng), dt * 9);
      return;
    }

    this.lastMoveRatio = stepDist > 0.002 ? Math.min(1, moved / stepDist) : 1;
    this.faceDirection(dx, dz, dt * 9);
  }

  faceDirection(dx, dz, alpha) {
    const targetYaw = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += diff * Math.min(1, alpha);
  }
}

export function createVillageEnemies(scene, world) {
  const patrols = [
    // Vigilantes del camino tras el letrero VILLAGORGONA
    { id: 'w1', points: [[-8, 52], [8, 52], [6, 38], [-8, 38]] },
    { id: 'w2', points: [[12, 26], [-12, 26], [-12, 12], [12, 12]] },

    // Plaza central y fogata
    { id: 'w3', points: [[-14, -2], [0, -24], [14, -2], [0, 4]] },
    { id: 'w4', points: [[18, -18], [-18, -18], [-18, -38], [18, -38]] },

    // Sector Oeste (Chozas de curación / Medicamento 1)
    { id: 'w5', points: [[-48, -12], [-74, -14], [-74, -38], [-46, -34]] },
    { id: 'w6', points: [[-60, -44], [-40, -44], [-40, -20], [-60, -20]] },

    // Sector Este (Almacén / Medicamento 2)
    { id: 'w7', points: [[46, -14], [76, -14], [76, -44], [48, -42]] },
    { id: 'w8', points: [[58, -50], [38, -50], [38, -28], [58, -28]] },

    // Sector Norte / Altar (Medicamento 3)
    { id: 'w9', points: [[22, -74], [52, -74], [52, -102], [22, -102]] },
    { id: 'w10', points: [[-8, -62], [14, -62], [14, -84], [-8, -84]] },

    // Guardia cerca del Ranchón de la Mujer
    { id: 'w11', points: [[-16, -98], [-44, -98], [-44, -128], [-16, -128]] },
  ];

  const warriorKeys = ['warrior1', 'warrior2', 'warrior3'];
  const enemies = patrols.map(
    (p, idx) =>
      new EnemyAgent(scene, world, {
        id: p.id,
        isBoss: false,
        modelKey: warriorKeys[idx % warriorKeys.length],
        patrolPoints: p.points,
        speed: 2.25 + (idx % 3) * 0.18,
        chaseSpeed: 5.5,
        damage: 20,
      })
  );

  // Enemiga Principal: Su mujer (la jefa que lo tiene raptado)
  const wifeBoss = new EnemyAgent(scene, world, {
    id: 'wife-boss',
    isBoss: true,
    patrolPoints: [
      [-23, -108],
      [-37, -108],
      [-37, -126],
      [-22, -122],
    ],
    speed: 2.65,
    chaseSpeed: 6.3,
    damage: 32,
  });

  enemies.push(wifeBoss);

  return { enemies, wifeBoss };
}

export function spawnDemonReinforcements(scene, world, playerPos, lookDir, count = 16) {
  const valid = [];
  // Generar puntos en anillo alrededor de la posición actual (24..40m), nunca justo enfrente
  for (let attempt = 0; attempt < count * 5 && valid.length < count; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 24 + Math.random() * 16;
    const cx = THREE.MathUtils.clamp(playerPos.x + Math.cos(angle) * dist, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6);
    const cz = THREE.MathUtils.clamp(playerPos.z + Math.sin(angle) * dist, WORLD_BOUNDS.minZ + 6, WORLD_BOUNDS.maxZ - 8);
    const dx = cx - playerPos.x;
    const dz = cz - playerPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 21) continue;
    const dot = (dx / d) * lookDir.x + (dz / d) * lookDir.z;
    if (dot > 0.35 && d < 36) continue;
    valid.push([cx, cz]);
  }

  const spawned = [];
  for (let i = 0; i < valid.length; i++) {
    const [sx, sz] = valid[i];
    const demon = new EnemyAgent(scene, world, {
      id: `demon-wave-${Date.now()}-${i}`,
      isBoss: false,
      modelKey: 'warriorDemon',
      patrolPoints: [[sx, sz], [playerPos.x, playerPos.z]],
      speed: 2.9,
      chaseSpeed: 6.2,
      damage: 22,
    });
    demon.isTransformed = true;
    demon.isReinforcement = true;
    demon.maxHp = 135;
    demon.hp = 135;
    // Evitar 20+ pases extra de shadow map skinned en horda
    demon.group.traverse((obj) => {
      if (obj.isMesh) obj.castShadow = false;
    });
    demon.triggerFuryAlert(playerPos);
    spawned.push(demon);
  }
  return spawned;
}
