import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { getTerrainHeight, WORLD_BOUNDS, FOREST_TRAILS, distToTrailNetwork } from '../world/WorldBuilder.js';
import { getColliderGrid, resolveCircleCollisions } from './PlayerController.js';
import { updateCharacterAnimation } from './AnimationHelper.js';
import { soundSystem } from '../core/SoundSystem.js';
import {
  createPathState,
  getNextPathWaypoint,
  isLineBlockedInGrid,
  isWalkablePoint,
  findNearestWalkablePoint,
} from './Pathfinding.js';

function getNearestForestTrailPoint(px, pz, goalPos = null) {
  let best = null;
  let bestScore = Infinity;
  for (const poly of FOREST_TRAILS) {
    for (const [tx, tz] of poly) {
      const dSelf = Math.hypot(tx - px, tz - pz);
      const dGoal = goalPos ? Math.hypot(tx - goalPos.x, tz - goalPos.z) : 0;
      const score = dSelf + dGoal * 0.25;
      if (score < bestScore) {
        bestScore = score;
        best = { x: tx, z: tz };
      }
    }
  }
  return best || { x: 0, z: pz };
}

const _alertMatCache = new Map();
let _sharedEnemyUi = null;

function getSharedEnemyUi() {
  if (!_sharedEnemyUi) {
    _sharedEnemyUi = {
      hpBgGeo: new THREE.PlaneGeometry(0.95, 0.11),
      hpFillGeo: new THREE.PlaneGeometry(0.91, 0.075),
      hpBgMat: new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide }),
      hpFillGreen: new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
      hpFillAmber: new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
      hpFillRed: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
      starGeo: new THREE.OctahedronGeometry(0.11, 0),
      starMat: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    };
  }
  return _sharedEnemyUi;
}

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
    const resolvedKey = modelKey ?? (isBoss ? 'wifeBoss' : 'warrior');
    this.normalModelKey = resolvedKey;
    this.isWitch = resolvedKey === 'witch';
    this.isQuadruped = resolvedKey === 'quadruped';
    this.maxHp = this.isQuadruped ? 820 : this.isWitch ? 220 : isBoss ? 240 : 100;
    this.hp = this.maxHp;
    this.dead = false;
    this.walkSpeed = speed;
    this.chaseSpeed = chaseSpeed;
    this.damage = damage;

    this.immortal = false;
    this.onImmortalHit = null;
    this.onDeath = null;
    this.onAbductStart = null;
    this.onAbductEnd = null;
    this.onFlybyScare = null;
    this.onCrucifixRepel = null;
    this.onThrowLiquid = null;
    this.onRemoteWitchSpell = null;
    this.scaredByCrucifix = false;
    this.quadCarryingCorpse = false;
    this.eatTarget = null;
    this.quadScreamFrom = null;
    this.spellCooldown = 0;
    this.spellBeamTimer = 0;
    this.spellBeam = null;
    this.liquidThrowCooldown = 3.5 + Math.random() * 4.5;
    this.throwAnimTimer = 0;
    this.pendingLiquidThrow = null;
    this.isTransformed = resolvedKey === 'warriorDemon';
    this.demonTauntTimer = 1.2 + Math.random() * 2.8;
    this.forestStuckTimer = 0;
    this.quadPhase = 'PATROL';
    this.quadTarget = null;
    this.abductTarget = null;
    this.quadFlybyPos = new THREE.Vector3();
    this.quadDropPos = new THREE.Vector3();
    this.quadRetreatPos = new THREE.Vector3();
    this.quadPhaseTimer = 0;
    this.quadStalkPatience = 0;
    this.quadStuckTimer = 0;
    this.quadFlybyCooldown = 3.5;
    this.quadAbductCooldown = 4.0;
    this.quadStalkSoundTimer = 2.0;
    this.quadAbductDamageTaken = 0;
    this.quadBlacklist = new Map();
    this.instance = modelRegistry.spawn(resolvedKey);
    this.group = this.instance.group;
    this.quadCarryHand = null;
    if (this.isQuadruped) {
      this.group.traverse((obj) => {
        if (obj.isBone && !this.quadCarryHand) {
          const bn = obj.name.replace(/^mixamorig\d*:?/i, '').replace(/[:_\s]/g, '').toLowerCase();
          if (bn === 'lefthand') this.quadCarryHand = obj;
        }
      });
    }
    if (!isBoss) {
      // Evita pases costosos de shadow-map skinned por cada NPC en encuentros cercanos
      this.group.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
    }
    this.scene.add(this.group);

    this.questionSprite = createAlertSprite('?', '#facc15');
    this.alertSprite = createAlertSprite('!', '#ef4444');
    if (this.isQuadruped) {
      this.questionSprite.position.y = 1.65;
      this.alertSprite.position.y = 1.65;
    }
    this.group.add(this.questionSprite, this.alertSprite);

    // Barra de vida 3D encima del enemigo (reutiliza geometrías y materiales compartidos)
    const uiRes = getSharedEnemyUi();
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.y = this.isQuadruped ? 1.45 : isBoss ? 2.25 : 2.1;
    const hpBg = new THREE.Mesh(uiRes.hpBgGeo, uiRes.hpBgMat);
    this.hpBarFill = new THREE.Mesh(uiRes.hpFillGeo, uiRes.hpFillGreen);
    this.hpBarFill.position.z = 0.005;
    this.hpBarGroup.add(hpBg, this.hpBarFill);
    this.hpBarGroup.visible = false;
    this.group.add(this.hpBarGroup);

    // Estrellitas giratorias cuando queda aturdido por un rocazo
    this.starsGroup = new THREE.Group();
    this.starsGroup.position.y = this.isQuadruped ? 1.45 : 2.15;
    this.starsGroup.rotation.x = 0.14;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(uiRes.starGeo, uiRes.starMat);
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
    if (this.isBoss || this.isWitch || this.isQuadruped || this.isTransformed || this.dead) return;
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
    soundSystem.playEnemyHit({ isBoss: this.isBoss, isTransformed: this.isTransformed || this.isQuadruped, pos: this.position });
    this.hp = Math.max(0, this.hp - amount);
    if (this.isQuadruped && this.quadPhase === 'ABDUCT') {
      this.quadAbductDamageTaken += amount;
      if (this.quadAbductDamageTaken >= 95) {
        this.releaseQuadrupedVictim(true);
      }
    }
    if (this.hp <= 0) {
      if (this.isQuadruped) this.releaseQuadrupedVictim(true);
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
    const uiRes = getSharedEnemyUi();
    this.hpBarGroup.visible = true;
    this.hpBarFill.scale.x = pct;
    this.hpBarFill.position.x = -(1 - pct) * 0.455;
    this.hpBarFill.material = pct > 0.55 ? uiRes.hpFillGreen : pct > 0.28 ? uiRes.hpFillAmber : uiRes.hpFillRed;
    this.hitTimer = this.isQuadruped ? 0.14 : 0.45;
    this.stunTimer = 0;
    if (this.starsGroup) this.starsGroup.visible = false;
    this.actionSeq++;
    this.attackImpactTimer = 0;
    this.pendingAttackTarget = null;
    this.state = 'ALERT';
    this.suspicion = 1;
    if (this.isQuadruped && this.quadPhase === 'EAT') {
      this.eatTarget = null;
      this.quadCarryingCorpse = false;
      this.enterQuadrupedRetreat(fromPos, 24);
    } else if (this.isQuadruped && this.quadPhase === 'STALK') {
      const shotDist = fromPos ? this.position.distanceTo(fromPos) : 10;
      if (shotDist < 10) {
        this.enterQuadrupedRetreat(fromPos);
      } else {
        this.quadPhase = 'STRIKE';
        this.quadPhaseTimer = 2.4;
      }
    }
    if (fromPos) this.investigateTarget.copy(fromPos);
    this.updateIndicators();
    return false;
  }

  reset() {
    if (this.isTransformed && this.normalModelKey !== 'warriorDemon') {
      this.swapModel(this.normalModelKey);
      this.isTransformed = false;
    }
    this.isTransformed = this.normalModelKey === 'warriorDemon';
    this.demonTauntTimer = 2.0 + Math.random() * 5.0;
    if (this.isQuadruped) {
      this.releaseQuadrupedVictim(true);
      this.quadPhase = 'PATROL';
      this.quadTarget = null;
      this.quadPhaseTimer = 0;
      this.quadStalkPatience = 0;
      this.quadStuckTimer = 0;
      this.quadFlybyCooldown = 3.5;
      this.quadAbductCooldown = 4.0;
      this.quadAbductDamageTaken = 0;
      this.scaredByCrucifix = false;
      this.quadCarryingCorpse = false;
      this.eatTarget = null;
      this.quadScreamFrom = null;
      this.quadBlacklist?.clear();
    }
    this.maxHp = this.isQuadruped ? 820 : this.isWitch ? 220 : this.isBoss ? 240 : 100;
    this.hp = this.maxHp;
    this.dead = false;
    this.liquidThrowCooldown = 3.5 + Math.random() * 4.5;
    this.throwAnimTimer = 0;
    this.pendingLiquidThrow = null;
    this.dead = false;
    if (this.hpBarGroup) {
      this.hpBarGroup.visible = false;
      this.hpBarFill.scale.x = 1;
      this.hpBarFill.position.x = 0;
      this.hpBarFill.material = getSharedEnemyUi().hpFillGreen;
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
    if (this.dead) return;
    soundSystem.playEnemyHit({ isBoss: this.isBoss, isTransformed: this.isTransformed || this.isQuadruped, pos: this.position });
    if (this.isQuadruped) {
      this.releaseQuadrupedVictim(true);
      this.enterQuadrupedRetreat(fromPos);
      return;
    }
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
      if (this.starsGroup) this.starsGroup.visible = false;
      return;
    }
    if (this.stunTimer <= 0 && this.starsGroup) {
      this.starsGroup.visible = false;
    }
    // Los demonios de horda y el acechador cuadrúpedo no revelan signo '?' al acechar
    this.questionSprite.visible = !this.isTransformed && !this.isQuadruped && (this.state === 'SUSPICIOUS' || this.state === 'SEARCH');
    this.alertSprite.visible = this.state === 'ALERT';
  }

  canDetectTarget(target) {
    if (!target || target.dead || target.downed || target.alive === false || target.isDog) {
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
    const candidates = [
      ...(player && !player.dead && !player.downed && player.alive !== false ? [player] : []),
      ...companions.filter((c) => c && !c.dead && !c.downed && c.alive !== false),
    ];
    if (friend && friend.state === 'FOLLOWING' && friend.alive && !friend.beingCarried) {
      candidates.push(friend);
    }
    let best = { seen: false, heard: false, strength: 0, dist: Infinity, target: candidates[0] || player };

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
      this.hpBarGroup.lookAt(player.position.x, this.position.y + (this.isQuadruped ? 1.45 : 2.1), player.position.z);
    }
    if (this.dead) {
      this.currentAnimState = 'death';
      this.group.position.copy(this.position);
      const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
      this.group.visible = distSq <= 75 * 75;
      if (this.group.visible && (this.instance?._deathElapsed ?? 0) < 4.5) {
        updateCharacterAnimation(this.instance, { state: 'death', time: this.animTime, dt });
      }
      return;
    }
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    if (this.throwAnimTimer > 0) this.throwAnimTimer = Math.max(0, this.throwAnimTimer - dt);
    if (this.liquidThrowCooldown > 0) this.liquidThrowCooldown = Math.max(0, this.liquidThrowCooldown - dt);
    if (this.pendingLiquidThrow) {
      this.pendingLiquidThrow.delay -= dt;
      if (this.pendingLiquidThrow.delay <= 0) {
        const queued = this.pendingLiquidThrow;
        this.pendingLiquidThrow = null;
        if (this.stunTimer <= 0 && this.hitTimer <= 0 && !this.dead && queued.target) {
          this.onThrowLiquid?.(this, queued.target);
        }
      }
    }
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

    if (this.isQuadruped) {
      this.updateQuadruped(dt, player, companions, friend, onCompanionKilled, onRemoteAttacked, allEnemies);
      return;
    }

    // Impacto sincronizado con el punto de contacto de la animación de golpe
    if (this.attackImpactTimer > 0) {
      this.attackImpactTimer = Math.max(0, this.attackImpactTimer - dt);
      if (this.attackImpactTimer <= 0 && this.pendingAttackTarget) {
        const hitTarget = this.pendingAttackTarget;
        this.pendingAttackTarget = null;
        const reachDist = hitTarget?.position ? this.position.distanceTo(hitTarget.position) : Infinity;
        if (reachDist <= 1.75 && this.stunTimer <= 0 && this.hitTimer <= 0 && !hitTarget?.isDog) {
          if (hitTarget === player) {
            player.takeDamage(this.damage);
            if (this.isBoss && onBossAttacked) onBossAttacked();
          } else if (hitTarget === friend) {
            friend.takeDamage(Math.max(10, Math.round(this.damage * 0.7)));
            if (onFriendAttacked) onFriendAttacked();
          } else if (hitTarget?.takeDamage) {
            const res = hitTarget.takeDamage(this.damage);
            if ((res === 'DEAD' || res === 'DOWNED') && onCompanionKilled) {
              onCompanionKilled(hitTarget.name, res === 'DOWNED');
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
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      this.group.position.copy(this.position);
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
          actionToken: this.actionSeq,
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
      let chaseTarget = null;
      let bestDist = Infinity;
      const consider = (actor) => {
        if (!actor || actor.dead || actor.alive === false || actor.isDog || actor.abductedBy) return;
        const d = this.position.distanceTo(actor.position);
        if (d < bestDist) {
          bestDist = d;
          chaseTarget = actor;
        }
      };
      consider(player);
      if (!friend.beingCarried) consider(friend);
      for (const c of companions) consider(c);
      if (!chaseTarget) chaseTarget = player;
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
        soundSystem.playSuspicious(this.position);
      } else if (this.state === 'ALERT') {
        if (this.isTransformed) {
          this.tryTriggerDemonTaunt(player, true);
          soundSystem.playDemonRoar(3.0, this.position);
        } else {
          soundSystem.playAlert(this.position);
        }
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

      if (this.isTransformed) {
        this.demonTauntTimer -= dt;
        if (this.demonTauntTimer <= 0) {
          this.demonTauntTimer = 3.2 + Math.random() * 3.8;
          this.tryTriggerDemonTaunt(player, false);
        } else if (dist < 30 && Math.random() < dt * 0.22) {
          soundSystem.playDemonRoar(4.5, this.position);
        } else if (dist >= 30 && Math.random() < dt * 0.12) {
          soundSystem.playSfx('demon_distant', 0.55, 7.0, this.position);
        }
      }

      if (
        this.isWitch &&
        dist <= 14.5 &&
        dist > 2.4 &&
        this.activeTarget &&
        !this.activeTarget.isDog &&
        (this.spellCooldown <= 0 || this.attackAnimTimer > 0) &&
        !lineBlockedByObstacles(this.position.x, this.position.z, targetPos.x, targetPos.z, this.world)
      ) {
        this.faceDirection(dx, dz, dt * 10);
        if (this.spellCooldown <= 0) {
          this.spellCooldown = 3.8;
          this.attackAnimTimer = 0.72;
          this.actionSeq++;
          const castTarget = this.activeTarget;
          const canDog = !castTarget.isDog && (typeof castTarget.transformToDog === 'function' || Boolean(castTarget.id));
          const doTransform = Math.random() < 0.55 && canDog;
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
            if (typeof castTarget.transformToDog === 'function') {
              castTarget.transformToDog(60);
            } else if (castTarget?.id && this.onRemoteWitchSpell) {
              this.onRemoteWitchSpell(castTarget.id, true, this.damage, 60);
            }
          } else if (castTarget === player) {
            player.takeDamage(this.damage);
          } else if (castTarget?.takeDamage) {
            const res = castTarget.takeDamage(this.damage);
            if ((res === 'DEAD' || res === 'DOWNED') && onCompanionKilled) onCompanionKilled(castTarget.name, res === 'DOWNED');
          } else if (castTarget?.id && this.onRemoteWitchSpell) {
            this.onRemoteWitchSpell(castTarget.id, false, this.damage, 0);
          }
        }
        moveState = this.attackAnimTimer > 0 ? 'skill' : 'combatIdle';
      } else if (
        !this.isBoss &&
        !this.isWitch &&
        !this.isQuadruped &&
        !this.isTransformed &&
        this.activeTarget &&
        !this.activeTarget.isDog &&
        (this.throwAnimTimer > 0 || (
          dist >= 5.0 &&
          dist <= 16.5 &&
          this.liquidThrowCooldown <= 0 &&
          this.attackAnimTimer <= 0 &&
          !lineBlockedByObstacles(this.position.x, this.position.z, targetPos.x, targetPos.z, this.world)
        ))
      ) {
        this.faceDirection(dx, dz, dt * 11);
        if (this.throwAnimTimer <= 0) {
          this.throwAnimTimer = 0.85;
          this.liquidThrowCooldown = 8.5 + Math.random() * 5.0;
          this.pendingLiquidThrow = { target: this.activeTarget, delay: 0.34 };
          this.actionSeq++;
        }
        moveState = 'throw';
      } else {
        const inAttackRange = dist <= 1.55 || (this.currentAnimState === 'combatIdle' && dist <= 1.85);
        if ((inAttackRange || (this.attackAnimTimer > 0 && !this.isWitch)) && (hordeActive || this.state === 'ALERT') && this.activeTarget) {
          const hitTarget = this.activeTarget;
          this.faceDirection(dx, dz, dt * 12);
          if (this.attackCooldown <= 0 && dist <= 1.55) {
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
        moveState = this.isBoss && this.state === 'SEARCH' ? 'crouch' : 'lookAround';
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

    // Mantener margen de combate cercano para que el enemigo no se meta dentro de la cámara/cuerpo
    const minSpacing = 0.95;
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
      this.forestStuckTimer = 0;
      return;
    }

    // Si un demonio cayó en zona densa de árboles del bosque lejos del sendero, guiarlo o sacarlo al sendero más cercano
    let navTarget = target;
    if (
      !this.world?.isMazeLevel &&
      this.position.z > 42 &&
      distToTrailNetwork(this.position.x, this.position.z) > 6.5 &&
      isLineBlockedInGrid(this.position.x, this.position.z, target.x, target.z, this.world.colliders)
    ) {
      navTarget = getNearestForestTrailPoint(this.position.x, this.position.z, target);
    }

    const needNav =
      directDist > 1.6 ||
      isLineBlockedInGrid(this.position.x, this.position.z, navTarget.x, navTarget.z, this.world.colliders);
    const waypoint = needNav
      ? getNextPathWaypoint(this.position, navTarget, this.world.colliders, this.pathState, dt)
      : navTarget;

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
    } else {
      this.lastMoveRatio = stepDist > 0.002 ? Math.min(1, moved / stepDist) : 1;
      this.faceDirection(dx, dz, dt * 9);
    }

    if (this.lastMoveRatio < 0.25) {
      this.forestStuckTimer += dt;
      if (this.forestStuckTimer >= 1.2 && this.pathState) {
        this.pathState.repathTimer = 0;
      }
      if (this.forestStuckTimer >= 2.2) {
        this.forestStuckTimer = 0;
        const free =
          !this.world?.isMazeLevel && this.position.z > 42 && distToTrailNetwork(this.position.x, this.position.z) > 6.5
            ? getNearestForestTrailPoint(this.position.x, this.position.z, target)
            : findNearestWalkablePoint(this.position.x, this.position.z, this.world.colliders, 12);
        if (free) {
          this.position.x = free.x;
          this.position.z = free.z;
          resolveCircleCollisions(this.position, 0.45, this.world.colliders);
          if (this.pathState) {
            this.pathState.waypoints = [];
            this.pathState.repathTimer = 0;
          }
        }
      }
    } else {
      this.forestStuckTimer = Math.max(0, this.forestStuckTimer - dt * 1.5);
    }
  }

  faceDirection(dx, dz, alpha) {
    const targetYaw = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += diff * Math.min(1, alpha);
  }

  getActorForward(actor, isPlayer) {
    if (isPlayer) {
      return { x: -Math.sin(actor.yaw), z: -Math.cos(actor.yaw) };
    }
    return { x: Math.sin(actor.yaw || 0), z: Math.cos(actor.yaw || 0) };
  }

  tryTriggerDemonTaunt(player, onSpot = false) {
    if (!this.isTransformed || this.dead) return;
    let t = this.activeTarget;
    if (!t || !t.position) t = player;
    if (!t || !t.position) return;
    let dist = Math.hypot(t.position.x - this.position.x, t.position.z - this.position.z);
    if (dist > 36 && player?.position && t !== player) {
      const dp = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
      if (dp <= 36) {
        t = player;
        dist = dp;
      }
    }
    if (dist > 36) return;

    const isP = t === player;
    const charId = isP ? (player.characterId || 'Sebas') : (t.characterId || t.character || t.name || '');

    // Trigger específico: demonio detrás de Brayan
    if (charId === 'Brayan' && dist <= 18) {
      const fwd = this.getActorForward(t, isP);
      const toDemonX = (this.position.x - t.position.x) / Math.max(0.01, dist);
      const toDemonZ = (this.position.z - t.position.z) / Math.max(0.01, dist);
      const dot = fwd.x * toDemonX + fwd.z * toDemonZ;
      if (dot < -0.15) {
        if (soundSystem.playDemonTaunt('behind_brayan', this.position, { prob: 0.72, minInterval: 4.5, clipCooldown: 14, maxDistance: 36 })) {
          return;
        }
      }
    }

    if (!onSpot && Math.random() < 0.38) {
      soundSystem.playDemonTaunt('burla', this.position, { prob: 0.65, minInterval: 4.5, clipCooldown: 14, maxDistance: 36 });
      return;
    }

    const spotKind =
      charId === 'Sebas' ? 'spot_sebas'
      : charId === 'Brayan' ? 'spot_brayan'
      : charId === 'Wiliam' ? 'spot_william'
      : 'spot_any';
    soundSystem.playDemonTaunt(spotKind, this.position, {
      prob: onSpot ? 0.78 : 0.62,
      minInterval: 4.5,
      clipCooldown: 12,
      maxDistance: 36,
    });
  }

  pickDistantDropSpot(victim, allies) {
    const candidates = [];
    for (const poly of FOREST_TRAILS) {
      for (const [tx, tz] of poly) {
        candidates.push([tx, tz]);
      }
    }
    let bestPt = null;
    let bestScore = -Infinity;
    for (const minDrag of [54, 30]) {
      for (const [cx, cz] of candidates) {
        let minAllyDist = Infinity;
        for (const a of allies) {
          if (!a || a === victim) continue;
          const d = Math.hypot(cx - a.position.x, cz - a.position.z);
          if (d < minAllyDist) minAllyDist = d;
        }
        const dragDist = Math.hypot(cx - victim.position.x, cz - victim.position.z);
        if (dragDist < minDrag) continue;
        const score = minAllyDist * 1.15 + Math.min(110, dragDist) * 0.75;
        if (score > bestScore) {
          bestScore = score;
          bestPt = [cx, cz];
        }
      }
      if (bestPt) break;
    }
    if (bestPt) return new THREE.Vector3(bestPt[0], 0, bestPt[1]);

    // Respaldo: dirección alejada de amigos dentro de límites
    const ang = Math.random() * Math.PI * 2;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(victim.position.x + Math.cos(ang) * 72, WORLD_BOUNDS.minX + 12, WORLD_BOUNDS.maxX - 12),
      0,
      THREE.MathUtils.clamp(victim.position.z + Math.sin(ang) * 72, WORLD_BOUNDS.minZ + 12, 244)
    );
  }

  enterQuadrupedRetreat(awayFromPos = null, distance = 18) {
    this.quadPhase = 'RETREAT';
    this.quadPhaseTimer = distance > 20 ? 4.2 : 2.4;
    this.quadStuckTimer = 0;
    this.quadStalkPatience = Math.max(this.quadStalkPatience, 3.8 + Math.random() * 2.2);
    const ax = awayFromPos ? this.position.x - awayFromPos.x : Math.sin(this.yaw + Math.PI);
    const az = awayFromPos ? this.position.z - awayFromPos.z : Math.cos(this.yaw + Math.PI);
    const baseAng = Math.atan2(ax, az) + (Math.random() - 0.5) * 0.85;
    this.quadRetreatPos.set(
      THREE.MathUtils.clamp(this.position.x + Math.sin(baseAng) * distance, WORLD_BOUNDS.minX + 10, WORLD_BOUNDS.maxX - 10),
      0,
      THREE.MathUtils.clamp(this.position.z + Math.cos(baseAng) * distance, WORLD_BOUNDS.minZ + 10, 246)
    );
  }

  repelWithCrucifix(fromPos, holder = null) {
    if (!this.isQuadruped || this.dead || this.quadPhase === 'SCREAM' || this.scaredByCrucifix) return false;
    if (this.abductTarget) {
      this.releaseQuadrupedVictim(true);
    }
    this.eatTarget = null;
    this.quadCarryingCorpse = false;
    if (holder) {
      this.quadBlacklist.set(holder, this.animTime + 14.0);
    }
    if (this.quadTarget === holder) {
      this.quadTarget = null;
    }
    this.scaredByCrucifix = true;
    this.quadPhase = 'SCREAM';
    this.quadPhaseTimer = 1.15;
    this.quadScreamFrom = fromPos ? fromPos.clone() : null;
    this.actionSeq++;
    this.quadFlybyCooldown = Math.max(this.quadFlybyCooldown, 10.0);
    soundSystem.playCrucifixRepel(this.position);
    this.onCrucifixRepel?.(this, holder);
    return true;
  }

  releaseQuadrupedVictim(rescued = false) {
    if (!this.abductTarget) return;
    const v = this.abductTarget;
    const wasCorpse = this.quadCarryingCorpse;
    this.abductTarget = null;
    this.quadCarryingCorpse = false;
    if (v.abductedBy === this) v.abductedBy = null;
    resolveCircleCollisions(v.position, 0.48, this.world.colliders);
    v.position.y = getTerrainHeight(v.position.x, v.position.z);
    if (v.group && v.position) v.group.position.copy(v.position);
    this.quadAbductCooldown = 14;
    if (!rescued && !wasCorpse && typeof v.takeDamage === 'function') {
      v.takeDamage(18);
    }
    if (!wasCorpse) {
      this.onAbductEnd?.(v, rescued);
    }
    return v;
  }

  startCorpseCarryForEat(corpse, allies = []) {
    if (!corpse || corpse.beingCarried || corpse.abductedBy || corpse.eatenByQuadruped) return false;
    this.abductTarget = corpse;
    this.quadCarryingCorpse = true;
    corpse.abductedBy = this;
    this.quadDropPos.copy(this.pickDistantDropSpot(corpse, allies));
    this.quadPhase = 'ABDUCT';
    this.quadPhaseTimer = 5.4;
    this.quadAbductDamageTaken = 0;
    this.attackAnimTimer = 0;
    return true;
  }

  updateQuadruped(dt, player, companions = [], friend = null, onCompanionKilled, onRemoteAttacked, allEnemies = []) {
    if (this.quadFlybyCooldown > 0) this.quadFlybyCooldown = Math.max(0, this.quadFlybyCooldown - dt);
    if (this.quadAbductCooldown > 0) this.quadAbductCooldown = Math.max(0, this.quadAbductCooldown - dt);
    if (this.quadStalkSoundTimer > 0) this.quadStalkSoundTimer = Math.max(0, this.quadStalkSoundTimer - dt);
    if (this.quadPhaseTimer > 0) this.quadPhaseTimer = Math.max(0, this.quadPhaseTimer - dt);
    if (this.quadStalkPatience > 0) this.quadStalkPatience = Math.max(0, this.quadStalkPatience - dt);
    if (this.hitTimer > 0) this.hitTimer = Math.max(0, this.hitTimer - dt);

    // Impacto de zarpazo sincronizado
    if (this.attackImpactTimer > 0) {
      this.attackImpactTimer = Math.max(0, this.attackImpactTimer - dt);
      if (this.attackImpactTimer <= 0 && this.pendingAttackTarget) {
        const hitTarget = this.pendingAttackTarget;
        this.pendingAttackTarget = null;
        const reachDist = hitTarget?.position ? this.position.distanceTo(hitTarget.position) : Infinity;
        if (reachDist <= 2.35 && !hitTarget?.isDog) {
          if (hitTarget === player) {
            player.takeDamage(this.damage);
          } else if (hitTarget === friend) {
            friend.takeDamage(this.damage);
          } else if (hitTarget?.takeDamage) {
            const res = hitTarget.takeDamage(this.damage);
            if ((res === 'DEAD' || res === 'DOWNED') && onCompanionKilled) {
              onCompanionKilled(hitTarget.name, res === 'DOWNED');
            }
          } else if (hitTarget?.id && onRemoteAttacked) {
            onRemoteAttacked(hitTarget.id, this.damage, false);
          }
        }
      }
    }

    const inForestZone = (a) => {
      if (!a || a.dead || a.downed || a.alive === false || a.isDog || a.beingCarried || a.abductedBy) return false;
      if (a.mode === 'WAIT' && a.position.z > 246) return false;
      if (a.position.z > 256) return false;
      const blockedUntil = this.quadBlacklist.get(a) ?? 0;
      if (this.animTime < blockedUntil) return false;
      return true;
    };

    const actors = [
      player,
      ...companions,
      ...(friend && friend.state === 'FOLLOWING' ? [friend] : []),
    ].filter(inForestZone);

    if (this.quadTarget && !inForestZone(this.quadTarget) && this.abductTarget !== this.quadTarget) {
      this.quadTarget = null;
      if (this.quadPhase === 'STRIKE' || this.quadPhase === 'FLYBY') {
        this.enterQuadrupedRetreat(this.position);
      }
    }

    // Seleccionar presa preferida dentro del bosque (nunca acosa amigos parados en la carretera)
    if (!this.quadTarget || this.quadPhase === 'PATROL') {
      let best = null;
      let bestScore = -Infinity;
      for (const a of actors) {
        const d = Math.hypot(a.position.x - this.position.x, a.position.z - this.position.z);
        if (d > 48) continue;
        const isP = a === player;
        const fwd = this.getActorForward(a, isP);
        const dot = (fwd.x * (this.position.x - a.position.x) + fwd.z * (this.position.z - a.position.z)) / Math.max(0.01, d);
        const backBonus = dot < 0 ? 14 : 0;
        const score = 50 - d + backBonus + (a !== player ? 6 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = a;
        }
      }
      if (best && best !== this.quadTarget) {
        this.quadStalkPatience = 4.2 + Math.random() * 2.4;
        this.quadStuckTimer = 0;
      }
      this.quadTarget = best;
    }

    if (this.quadPhaseTimer <= 0 && this.scaredByCrucifix && this.quadPhase !== 'SCREAM') {
      this.scaredByCrucifix = false;
    }

    // Si algún jugador lleva el Crucifijo colocado/equipado en la mano cerca (<16.5m), el cuadrúpedo grita (scream) y huye
    if (!this.scaredByCrucifix && this.quadPhase !== 'SCREAM') {
      const holders = [player, ...companions].filter((a) => {
        if (!a || a.dead || a.alive === false || a.isDog) return false;
        return typeof a.hasCrucifixActive === 'function' ? a.hasCrucifixActive() : Boolean(a.hasCrucifixActive);
      });
      for (const h of holders) {
        const dH = Math.hypot(h.position.x - this.position.x, h.position.z - this.position.z);
        if (dH <= 16.5) {
          this.repelWithCrucifix(h.position, h);
          break;
        }
      }
    }

    let moveState = 'walk';
    let didMoveStep = false;
    const victim = this.abductTarget || this.quadTarget;
    const victimIsPlayer = victim === player;

    if (this.quadPhase === 'SCREAM') {
      this.state = 'ALERT';
      if (this.quadScreamFrom) {
        this.faceDirection(this.quadScreamFrom.x - this.position.x, this.quadScreamFrom.z - this.position.z, dt * 14);
      }
      moveState = 'scream';
      if (this.quadPhaseTimer <= 0) {
        this.enterQuadrupedRetreat(this.quadScreamFrom || player.position, 32);
      }
    } else if (this.quadPhase === 'EAT') {
      const corpse = this.eatTarget;
      const distCorpse = corpse ? Math.hypot(corpse.position.x - this.position.x, corpse.position.z - this.position.z) : Infinity;
      if (!corpse || corpse.beingCarried || distCorpse > 4.5 || this.quadPhaseTimer <= 0) {
        if (corpse && this.quadPhaseTimer <= 0) corpse.eatenByQuadruped = true;
        this.eatTarget = null;
        this.quadCarryingCorpse = false;
        this.quadTarget = null;
        this.enterQuadrupedRetreat(this.position, 22);
      } else {
        this.state = 'ALERT';
        this.faceDirection(corpse.position.x - this.position.x, corpse.position.z - this.position.z, dt * 10);
        if (distCorpse > 1.1) {
          this.moveToward(corpse.position, 4.5, dt);
          didMoveStep = true;
        }
        moveState = 'eat';
      }
    } else if (this.quadPhase === 'ABDUCT' && this.abductTarget) {
      const v = this.abductTarget;
      if (!this.quadCarryingCorpse && (v.dead || v.alive === false || v.isDog)) {
        this.releaseQuadrupedVictim(true);
        this.enterQuadrupedRetreat(this.position);
      } else {
        this.state = 'ALERT';
        // Al secuestrar corre mucho más rápido que jugadores (8.8) y amigos (8.2) para llevárselo lejos
        this.moveToward(this.quadDropPos, 13.2, dt);
        didMoveStep = true;
        moveState = 'carry';
        const distToDrop = Math.hypot(this.quadDropPos.x - this.position.x, this.quadDropPos.z - this.position.z);
        const arrivalLimit = this.quadCarryingCorpse ? 4.2 : 5.6;
        if (this.quadPhaseTimer <= 0 || (distToDrop < 3.0 && this.quadPhaseTimer < arrivalLimit)) {
          const wasCorpse = this.quadCarryingCorpse;
          const dropped = this.releaseQuadrupedVictim(wasCorpse);
          if (dropped && (wasCorpse || (dropped !== player && (dropped.dead || dropped.alive === false)))) {
            this.eatTarget = dropped;
            this.quadPhase = 'EAT';
            this.quadPhaseTimer = 4.5;
            soundSystem.playQuadrupedStalk(this.position);
            moveState = 'eat';
          } else {
            this.enterQuadrupedRetreat(v.position);
          }
        }
      }
    } else if (this.quadPhase === 'FLYBY' && victim) {
      this.state = 'SUSPICIOUS';
      this.moveToward(this.quadFlybyPos, 9.8, dt);
      didMoveStep = true;
      moveState = 'run';
      if (this.quadPhaseTimer <= 0 || Math.hypot(this.quadFlybyPos.x - this.position.x, this.quadFlybyPos.z - this.position.z) < 2.2) {
        this.quadPhase = 'STALK';
        this.quadStalkPatience = Math.max(this.quadStalkPatience, 2.8);
      }
    } else if (this.quadPhase === 'RETREAT') {
      this.state = 'PATROL';
      this.moveToward(this.quadRetreatPos, this.scaredByCrucifix ? 12.6 : 9.6, dt);
      didMoveStep = true;
      moveState = 'run';
      if (this.quadPhaseTimer <= 0 || Math.hypot(this.quadRetreatPos.x - this.position.x, this.quadRetreatPos.z - this.position.z) < 2.2) {
        this.scaredByCrucifix = false;
        this.quadPhase = victim ? 'STALK' : 'PATROL';
      }
    } else if (this.quadPhase === 'STRIKE' && victim) {
      this.state = 'ALERT';
      const dx = victim.position.x - this.position.x;
      const dz = victim.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (this.attackAnimTimer > 0) {
        this.faceDirection(dx, dz, dt * 12);
        moveState = 'attack';
        if (this.attackAnimTimer <= 0.08) {
          this.enterQuadrupedRetreat(victim.position);
        }
      } else if (d <= 2.25) {
        const canGrab =
          this.quadAbductCooldown <= 0 &&
          !victim.beingCarried &&
          !victim.abductedBy &&
          (victim === player || companions.includes(victim) || victim === friend) &&
          Math.random() < 0.65;
        if (canGrab) {
          this.abductTarget = victim;
          victim.abductedBy = this;
          this.quadDropPos.copy(this.pickDistantDropSpot(victim, [player, ...companions]));
          this.quadPhase = 'ABDUCT';
          this.quadPhaseTimer = 7.8;
          this.quadAbductDamageTaken = 0;
          soundSystem.playQuadrupedScreech(this.position);
          this.onAbductStart?.(victim);
          moveState = 'carry';
        } else if (this.attackCooldown <= 0) {
          const atkClip = this.instance?.actions?.attack?.getClip?.();
          const playDur = THREE.MathUtils.clamp((atkClip?.duration ?? 0.9) / 1.25, 0.5, 1.0);
          this.attackCooldown = 1.2;
          this.attackAnimTimer = playDur;
          this.attackImpactTimer = playDur * 0.38;
          this.pendingAttackTarget = victim;
          this.actionSeq++;
          moveState = 'attack';
        }
      } else {
        this.moveToward(victim.position, 9.2, dt);
        didMoveStep = true;
        moveState = 'run';
        if (this.quadPhaseTimer <= 0) {
          this.quadBlacklist.set(victim, this.animTime + 8.0);
          this.quadTarget = null;
          this.enterQuadrupedRetreat(victim.position);
        }
      }
    } else if (victim) {
      // STALK: primero acecha a distancia en las sombras; si lo ven cruza horizontalmente; solo ataca por la espalda cuando termina su acecho
      this.quadPhase = 'STALK';
      this.state = 'SUSPICIOUS';
      const vx = victim.position.x;
      const vz = victim.position.z;
      const dx = vx - this.position.x;
      const dz = vz - this.position.z;
      const d = Math.hypot(dx, dz);

      if (d > 54) {
        this.quadPhase = 'PATROL';
        this.quadTarget = null;
      } else {
        if (d < 28 && this.quadStalkSoundTimer <= 0) {
          soundSystem.playQuadrupedStalk(this.position);
          this.quadStalkSoundTimer = 4.2 + Math.random() * 2.5;
        }
        const fwd = this.getActorForward(victim, victimIsPlayer);
        const dirToQuadX = (this.position.x - vx) / Math.max(0.01, d);
        const dirToQuadZ = (this.position.z - vz) / Math.max(0.01, d);
        const lookingDot = fwd.x * dirToQuadX + fwd.z * dirToQuadZ;

        // Si el jugador/aliado lo mira a 7-16m, cruza corriendo rápido horizontalmente a 7-10m frente a su vista
        if (lookingDot > 0.32 && d >= 6.5 && d <= 17.5 && this.quadFlybyCooldown <= 0) {
          const perpX = -fwd.z;
          const perpZ = fwd.x;
          const curSide = (this.position.x - vx) * perpX + (this.position.z - vz) * perpZ >= 0 ? -1 : 1;
          const passDepth = 7.4 + Math.random() * 2.4;
          this.quadFlybyPos.set(
            THREE.MathUtils.clamp(vx + fwd.x * passDepth + perpX * curSide * 12, WORLD_BOUNDS.minX + 10, WORLD_BOUNDS.maxX - 10),
            0,
            THREE.MathUtils.clamp(vz + fwd.z * passDepth + perpZ * curSide * 12, WORLD_BOUNDS.minZ + 10, 248)
          );
          this.quadPhase = 'FLYBY';
          this.quadPhaseTimer = 1.9;
          this.quadFlybyCooldown = 8.5 + Math.random() * 4.5;
          soundSystem.playQuadrupedScreech(this.position);
          if (victim === player) this.onFlybyScare?.(this);
          moveState = 'run';
        } else if (lookingDot > 0.35 || this.quadStalkPatience > 0) {
          // Lo están viendo O todavía está midiendo a la presa: mantiene distancia de acecho (9-13m) y rodea hacia la espalda
          const perpX = -fwd.z;
          const perpZ = fwd.x;
          const side = (this.id.length % 2 === 0) ? 1 : -1;
          const orbitRadius = lookingDot > 0.35 ? 11.5 : 8.5;
          const flankTarget = new THREE.Vector3(
            THREE.MathUtils.clamp(vx - fwd.x * orbitRadius + perpX * side * 7.5, WORLD_BOUNDS.minX + 8, WORLD_BOUNDS.maxX - 8),
            0,
            THREE.MathUtils.clamp(vz - fwd.z * orbitRadius + perpZ * side * 7.5, WORLD_BOUNDS.minZ + 8, 248)
          );
          const orbitDist = Math.hypot(flankTarget.x - this.position.x, flankTarget.z - this.position.z);
          if (orbitDist > 1.8) {
            this.moveToward(flankTarget, orbitDist > 10 ? 7.2 : 4.8, dt);
            didMoveStep = true;
            moveState = orbitDist > 10 ? 'run' : 'walk';
          } else {
            this.faceDirection(vx - this.position.x, vz - this.position.z, dt * 6);
            moveState = 'idle';
          }
        } else {
          // Ya terminó de acechar y la presa está de espaldas: se acerca rápido a atrapar/atacar por la espalda
          const behindTarget = new THREE.Vector3(
            THREE.MathUtils.clamp(vx - fwd.x * 1.9, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6),
            0,
            THREE.MathUtils.clamp(vz - fwd.z * 1.9, WORLD_BOUNDS.minZ + 6, 248)
          );
          const stalkSpeed = d > 11 ? 7.8 : 5.4;
          this.moveToward(behindTarget, stalkSpeed, dt);
          didMoveStep = true;
          moveState = d > 11 ? 'run' : 'walk';

          if (d < 3.0 && lookingDot < 0.25) {
            this.quadPhase = 'STRIKE';
            this.quadPhaseTimer = 2.6;
          }
        }
      }
    } else {
      // PATROL rápido por el bosque
      this.state = 'PATROL';
      if (this.patrolPoints.length > 0) {
        const wp = this.patrolPoints[this.patrolIndex];
        const dist = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
        if (dist < 1.5) {
          this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
        } else {
          this.moveToward(wp, this.walkSpeed, dt);
          didMoveStep = true;
        }
        moveState = 'walk';
      }
    }

    // Evitar que se quede bugeado contra obstáculos o objetivos inaccesibles
    if (didMoveStep && this.lastMoveRatio < 0.22 && this.quadPhase !== 'ABDUCT') {
      this.quadStuckTimer += dt;
      if (this.quadStuckTimer > 0.95) {
        this.quadStuckTimer = 0;
        if (this.quadTarget) {
          this.quadBlacklist.set(this.quadTarget, this.animTime + 10.0);
          this.quadTarget = null;
        }
        if (this.quadPhase === 'PATROL') {
          this.patrolIndex = (this.patrolIndex + 1) % Math.max(1, this.patrolPoints.length);
        } else if (this.quadPhase === 'RETREAT' || this.quadPhase === 'FLYBY') {
          this.quadPhase = 'PATROL';
        } else {
          this.enterQuadrupedRetreat(this.position);
        }
      }
    } else {
      this.quadStuckTimer = Math.max(0, this.quadStuckTimer - dt * 2);
    }

    this.updateIndicators();
    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.currentAnimState = moveState;
    const distSq = (this.position.x - player.position.x) ** 2 + (this.position.z - player.position.z) ** 2;
    const isVisible = distSq <= 75 * 75;
    this.group.visible = isVisible;
    if (isVisible) {
      updateCharacterAnimation(this.instance, {
        state: moveState,
        time: this.animTime,
        dt,
        actionToken: this.actionSeq,
        speedScale:
          moveState === 'carry'
            ? 1.38
            : moveState === 'run' || moveState === 'walk'
            ? Math.max(0.65, this.lastMoveRatio)
            : 1,
      });
    }

    // Sincronizar víctima exactamente con la mano extendida tras evaluar la animación
    if (this.quadPhase === 'ABDUCT' && this.abductTarget) {
      const v = this.abductTarget;
      const terrainY = getTerrainHeight(this.position.x, this.position.z);
      if (this.quadCarryHand) {
        this.group.updateMatrixWorld(true);
        const handPos = new THREE.Vector3();
        this.quadCarryHand.getWorldPosition(handPos);
        v.position.set(
          handPos.x,
          Math.max(terrainY + 0.08, handPos.y - 1.38),
          handPos.z
        );
      } else {
        v.position.set(
          this.position.x + Math.sin(this.yaw) * 1.0,
          terrainY + 0.14,
          this.position.z + Math.cos(this.yaw) * 1.0
        );
      }
      if (v.group && v !== player) {
        v.group.position.copy(v.position);
        v.group.rotation.y = this.yaw + Math.PI;
      }
    }
  }
}

export function createVillageEnemies(scene, world) {
  const trailZ = (z) => {
    const seg = FOREST_TRAILS[0] || [];
    for (let i = 0; i < seg.length - 1; i++) {
      const [x1, z1] = seg[i];
      const [x2, z2] = seg[i + 1];
      if (z <= z1 && z >= z2) {
        const t = (z1 - z) / Math.max(0.01, z1 - z2);
        return x1 + (x2 - x1) * t;
      }
    }
    return 0;
  };

  const bossX = world?.bossHutPos?.x ?? -30;
  const bossZ = world?.bossHutPos?.z ?? -118;
  const jX = world?.juanchoPos?.x ?? -28.8;
  const jZ = world?.juanchoPos?.z ?? -109.5;
  const meds = world?.medicineSpots || [];
  const medPt = (idx, fx, fz) => meds[idx] ? [meds[idx].x, meds[idx].z] : [fx, fz];

  const patrols = [
    // Vigilantes del camino tras el letrero VILLAGORGONA
    { id: 'w1', points: [[trailZ(52) - 6, 52], [trailZ(52) + 6, 52], [6, 38], [-8, 38]] },
    { id: 'w2', points: [[12, 26], [-12, 26], [-12, 12], [12, 12]] },

    // Plaza central y fogata
    { id: 'w3', points: [[-14, -2], [0, -24], [14, -2], [0, 4]] },
    { id: 'w4', points: [[18, -18], [-18, -18], medPt(2, 0, -38), [18, -38]] },

    // Sector Oeste
    { id: 'w5', points: [[-48, -12], [-68, -14], medPt(0, -64, -34), [-46, -34]] },
    { id: 'w6', points: [[-60, -44], [-40, -44], [-40, -20], [-60, -20]] },

    // Sector Este
    { id: 'w7', points: [[46, -14], [68, -14], medPt(1, 66, -38), [48, -42]] },
    { id: 'w8', points: [[58, -50], [38, -50], [38, -28], [58, -28]] },

    // Sector Norte / Altar
    { id: 'w9', points: [[22, -74], [52, -74], medPt(3, 42, -88), [22, -102]] },
    { id: 'w10', points: [[-8, -62], [14, -62], [14, -84], [-8, -84]] },

    // Guardia cerca del Ranchón procedural de la Mujer / Juancho
    {
      id: 'w11',
      points: [
        [THREE.MathUtils.clamp(jX + 10, -72, 72), THREE.MathUtils.clamp(jZ + 10, -126, -65)],
        [THREE.MathUtils.clamp(jX - 10, -72, 72), THREE.MathUtils.clamp(jZ + 10, -126, -65)],
        [THREE.MathUtils.clamp(jX - 10, -72, 72), THREE.MathUtils.clamp(jZ - 8, -126, -65)],
        [THREE.MathUtils.clamp(jX + 10, -72, 72), THREE.MathUtils.clamp(jZ - 8, -126, -65)],
      ],
    },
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
        damage: 15,
      })
  );

  // Enemiga Principal: Su mujer (patrulla alrededor del Ranchón procedural donde está Juancho)
  const wifeBoss = new EnemyAgent(scene, world, {
    id: 'wife-boss',
    isBoss: true,
    patrolPoints: [
      [THREE.MathUtils.clamp(bossX + 8, -72, 72), THREE.MathUtils.clamp(bossZ + 9, -128, -60)],
      [THREE.MathUtils.clamp(bossX - 8, -72, 72), THREE.MathUtils.clamp(bossZ + 9, -128, -60)],
      [THREE.MathUtils.clamp(bossX - 8, -72, 72), THREE.MathUtils.clamp(bossZ - 9, -128, -60)],
      [THREE.MathUtils.clamp(bossX + 8, -72, 72), THREE.MathUtils.clamp(bossZ - 9, -128, -60)],
    ],
    speed: 2.65,
    chaseSpeed: 6.3,
    damage: 32,
  });

  enemies.push(wifeBoss);

  // Bruja hechicera también presente en Villagorgona (mortal; transforma en perro por 1 minuto)
  const witchPatrol = [
    [THREE.MathUtils.clamp(bossX * 0.45 + 18, -68, 68), -62],
    [THREE.MathUtils.clamp(bossX * 0.45 - 18, -68, 68), -62],
    [THREE.MathUtils.clamp(bossX * 0.5 - 16, -68, 68), -90],
    [THREE.MathUtils.clamp(bossX * 0.5 + 16, -68, 68), -90],
  ];
  const villageWitch = new EnemyAgent(scene, world, {
    id: 'witch-village',
    isBoss: false,
    modelKey: 'witch',
    patrolPoints: witchPatrol,
    speed: 2.65,
    chaseSpeed: 5.95,
    damage: 22,
  });
  villageWitch.immortal = false;
  enemies.push(villageWitch);

  // Acechadores cuadrúpedos en el bosque (patrullan los caminos y bifurcaciones autogeneradas)
  const spine = FOREST_TRAILS[0] || [[0, 280], [0, 260], [34, 232], [-28, 198], [42, 162], [-36, 126], [28, 92], [-26, 60], [0, 34]];
  const branchA = FOREST_TRAILS[1]?.[1] || spine[2] || [0, 210];
  const branchB = FOREST_TRAILS[2]?.[1] || spine[4] || [0, 145];
  const quadPatrols = [
    {
      id: 'quad-forest-south',
      points: [
        spine[3] || [-20, 198],
        branchA,
        spine[4] || [24, 162],
        spine[2] || [22, 232],
      ],
    },
    {
      id: 'quad-forest-north',
      points: [
        spine[5] || [-24, 126],
        spine[6] || [22, 92],
        spine[7] || [-20, 60],
        branchB,
      ],
    },
  ];
  for (const qp of quadPatrols) {
    enemies.push(
      new EnemyAgent(scene, world, {
        id: qp.id,
        isBoss: false,
        modelKey: 'quadruped',
        patrolPoints: qp.points,
        speed: 4.8,
        chaseSpeed: 9.4,
        damage: 24,
      })
    );
  }

  // En modo Luna Llena aparecen más monstruos patrullando (guerreros y un acechador extra)
  if (world?.fullMoon) {
    const moonPatrols = [
      { id: 'w-moon-1', points: [[trailZ(165) - 8, 165], [trailZ(165) + 8, 165], [trailZ(140), 140]] },
      { id: 'w-moon-2', points: [[-36, 12], [36, 12], [24, -18], [-24, -18]] },
      { id: 'w-moon-3', points: [[-54, -64], [54, -64], [42, -96], [-42, -96]] },
      { id: 'w-moon-4', points: [[trailZ(90) - 6, 90], [trailZ(90) + 6, 90], [0, 38]] },
    ];
    moonPatrols.forEach((mp, idx) => {
      enemies.push(
        new EnemyAgent(scene, world, {
          id: mp.id,
          isBoss: false,
          modelKey: warriorKeys[(idx + 1) % warriorKeys.length],
          patrolPoints: mp.points,
          speed: 2.55,
          chaseSpeed: 5.9,
          damage: 16,
        })
      );
    });
    enemies.push(
      new EnemyAgent(scene, world, {
        id: 'quad-moon-1',
        isBoss: false,
        modelKey: 'quadruped',
        patrolPoints: [branchB, spine[3] || [-20, 198], [0, 110], branchA],
        speed: 5.0,
        chaseSpeed: 9.7,
        damage: 24,
      })
    );
  }

  return { enemies, wifeBoss };
}

let _demonPool = [];
let _demonPoolScene = null;

export function clearDemonPool() {
  for (const d of _demonPool) {
    if (d.group?.parent) d.group.parent.remove(d.group);
  }
  _demonPool = [];
  _demonPoolScene = null;
}

/**
 * Pre-clona e instancia en la escena un pool de demonios ocultos durante la carga
 * para que la horda no cause tirones por SkeletonUtils.clone() ni compilación WebGL.
 */
export function prewarmDemonPool(scene, world, count = 12) {
  if (_demonPoolScene !== scene) {
    clearDemonPool();
    _demonPoolScene = scene;
  }
  while (_demonPool.length < count) {
    const demon = new EnemyAgent(scene, world, {
      id: `demon-pool-${_demonPool.length}`,
      isBoss: false,
      modelKey: 'warriorDemon',
      patrolPoints: [[0, -50], [0, -45]],
      speed: 2.9,
      chaseSpeed: 6.2,
      damage: 15,
    });
    demon.isTransformed = true;
    demon.isReinforcement = true;
    demon.maxHp = 135;
    demon.hp = 135;
    demon.group.visible = false;
    demon.group.traverse((obj) => {
      if (obj.isMesh) obj.castShadow = false;
    });
    _demonPool.push(demon);
  }
  return _demonPool;
}

export function spawnDemonReinforcements(scene, world, playerPos, lookDir, count = 16) {
  if (_demonPoolScene !== scene) {
    clearDemonPool();
    _demonPoolScene = scene;
  }
  const valid = [];
  const colliders = world?.colliders || [];
  const isAcceptableSpawn = (cx, cz) => {
    const dx = cx - playerPos.x;
    const dz = cz - playerPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 17 || d > 48) return false;
    const dot = (dx / d) * lookDir.x + (dz / d) * lookDir.z;
    if (dot > 0.45 && d < 32) return false;
    if (!world?.isMazeLevel && cz > 42 && distToTrailNetwork(cx, cz) > 5.5) return false;
    return isWalkablePoint(cx, cz, colliders);
  };

  // 1. Priorizar nodos/segmentos transitables de los senderos para que no nazcan atrapados en árboles
  if (!world?.isMazeLevel) {
    const trailCandidates = [];
    for (const poly of FOREST_TRAILS) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[i + 1];
        for (const t of [0.2, 0.5, 0.8]) {
          const tx = x1 + (x2 - x1) * t + (Math.random() - 0.5) * 3.0;
          const tz = z1 + (z2 - z1) * t + (Math.random() - 0.5) * 3.0;
          trailCandidates.push([tx, tz]);
        }
      }
    }
    trailCandidates.sort(() => Math.random() - 0.5);
    for (const [cx, cz] of trailCandidates) {
      if (valid.length >= count) break;
      if (isAcceptableSpawn(cx, cz)) valid.push([cx, cz]);
    }
  }

  // 2. Completar en anillo alrededor en zonas abiertas/transitables
  for (let attempt = 0; attempt < count * 10 && valid.length < count; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 22 + Math.random() * 18;
    const cx = THREE.MathUtils.clamp(playerPos.x + Math.cos(angle) * dist, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6);
    const cz = THREE.MathUtils.clamp(playerPos.z + Math.sin(angle) * dist, WORLD_BOUNDS.minZ + 6, WORLD_BOUNDS.maxZ - 8);
    if (isAcceptableSpawn(cx, cz)) {
      valid.push([cx, cz]);
    }
  }

  // Respaldo: si aún faltaran, usar el nodo caminable más cercano en la plaza o sendero
  if (valid.length === 0) {
    const fallback = getNearestForestTrailPoint(playerPos.x + 18, Math.max(20, playerPos.z - 22), playerPos);
    const safe = findNearestWalkablePoint(fallback.x, fallback.z, colliders, 8) || fallback;
    valid.push([safe.x, safe.z]);
  }

  const spawned = [];
  for (let i = 0; i < valid.length; i++) {
    const [sx, sz] = valid[i];
    let demon = _demonPool.length > 0 ? _demonPool.pop() : null;
    if (demon) {
      demon.id = `demon-wave-${Date.now()}-${i}`;
      demon.patrolPoints = [new THREE.Vector3(sx, 0, sz), new THREE.Vector3(playerPos.x, 0, playerPos.z)];
      demon.reset();
      demon.isTransformed = true;
      demon.isReinforcement = true;
      demon.maxHp = 135;
      demon.hp = 135;
      demon.group.visible = true;
    } else {
      demon = new EnemyAgent(scene, world, {
        id: `demon-wave-${Date.now()}-${i}`,
        isBoss: false,
        modelKey: 'warriorDemon',
        patrolPoints: [[sx, sz], [playerPos.x, playerPos.z]],
        speed: 2.9,
        chaseSpeed: 6.2,
        damage: 15,
      });
      demon.isTransformed = true;
      demon.isReinforcement = true;
      demon.maxHp = 135;
      demon.hp = 135;
      demon.group.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
    }
    demon.triggerFuryAlert(playerPos);
    spawned.push(demon);
  }
  return spawned;
}
