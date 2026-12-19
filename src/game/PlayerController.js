import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { getTerrainHeight, WORLD_BOUNDS } from '../world/WorldBuilder.js';
import {
  attachBowToGroup,
  attachShotgunToGroup,
  updateCharacterAnimation,
  updateGroupBowTransform,
  updateGroupGunTransform,
} from './AnimationHelper.js';
import { soundSystem } from '../core/SoundSystem.js';
import { createCrucifixMesh } from '../core/ProceduralModels.js';

const COLLIDER_GRID_CACHE = new WeakMap();
const GRID_CELL = 12;

export function getColliderGrid(colliders) {
  let entry = COLLIDER_GRID_CACHE.get(colliders);
  if (!entry || entry.len !== colliders.length) {
    const map = new Map();
    for (const col of colliders) {
      const gx = Math.floor(col.x / GRID_CELL);
      const gz = Math.floor(col.z / GRID_CELL);
      const key = `${gx},${gz}`;
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(col);
    }
    entry = { len: colliders.length, map };
    COLLIDER_GRID_CACHE.set(colliders, entry);
  }
  return entry.map;
}

export function resolveCircleCollisions(pos, radius, colliders, bounds = WORLD_BOUNDS) {
  const grid = getColliderGrid(colliders);
  const cx = Math.floor(pos.x / GRID_CELL);
  const cz = Math.floor(pos.z / GRID_CELL);

  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const cell = grid.get(`${cx + ox},${cz + oz}`);
      if (!cell) continue;
      for (const col of cell) {
        const dx = pos.x - col.x;
        const dz = pos.z - col.z;
        const minDist = radius + col.radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = minDist - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        }
      }
    }
  }
  const b = bounds || WORLD_BOUNDS;
  pos.x = THREE.MathUtils.clamp(pos.x, b.minX + radius, b.maxX - radius);
  pos.z = THREE.MathUtils.clamp(pos.z, b.minZ + radius, b.maxZ - radius);
}

export class PlayerController {
  constructor(scene, camera, world) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.mouseSensitivity = 1.0;

    this.instance = modelRegistry.spawn('player');
    this.group = this.instance.group;
    this.scene.add(this.group);
    this.thirdPersonGunData = attachShotgunToGroup(this.group, modelRegistry);
    this.thirdPersonBowData = attachBowToGroup(this.group);

    this.rightHandBone = null;
    this.group.traverse((obj) => {
      if (obj.isBone && obj.name.toLowerCase().replace(/[^a-z]/g, '').endsWith('righthand')) {
        this.rightHandBone = obj;
      }
    });

    this.position = new THREE.Vector3(0, 0, 281.5);
    this.yaw = 0; // 0 = mirando hacia -Z (hacia el bosque y Villagorgona)
    this.pitch = 0.04;
    this.cameraDistance = 5.4;

    this.health = 100;
    this.stamina = 100;
    this.rocks = 2;
    this.maxRocks = 5;
    this.bandages = 2;
    this.cloth = 0;
    this.alcohol = 0;
    this.hasFlashlight = true;
    this.hasShotgun = true;
    this.shotgunMag = 1;
    this.shotgunMagSize = 5;
    this.shotgunReserve = 4;
    this.shotgunCooldown = 0;
    this.shotgunShootTimer = 0;
    this.shotgunReloadTimer = 0;
    this.hasVsk = false;
    this.vskMag = 30;
    this.vskMagSize = 30;
    this.vskReserve = 0;
    this.vskCooldown = 0;
    this.vskShootTimer = 0;
    this.vskReloadTimer = 0;
    this.vskActiveClipKey = null;
    this.hasBow = false;
    this.bowArrows = 0;
    this.bowCooldown = 0;
    this.bowShootTimer = 0;
    this.bowActiveClipKey = null;
    this.hasCrucifix = false;
    this.crucifixUses = 0;
    this.maxCrucifixUses = 3;
    this.crucifixThrustTimer = 0;
    this.crucifixBurnTimer = 0;
    this.crucifixBurnCooldown = 0;
    this.hotbar = [null, null, null, null, null];
    this.backpack = new Array(12).fill(null);
    this.activeSlot = 0;
    this.crouching = false;
    this.sprinting = false;
    this.firstPerson = true;
    this.flashlightOn = true;
    this.eyeHeightSmooth = 1.62;
    this.group.visible = false;

    // Viewmodel de escopeta en primera persona adjunto a la cámara
    this.scene.add(this.camera);
    this.shotgunInst = modelRegistry.hasCustomModel('shotgunView') ? modelRegistry.spawn('shotgunView') : null;
    if (this.shotgunInst) {
      this.shotgunInst.group.position.set(0.03, -0.31, -0.36);
      this.shotgunInst.group.visible = false;
      this.camera.add(this.shotgunInst.group);
    }
    this.vskInst = modelRegistry.hasCustomModel('vskView') ? modelRegistry.spawn('vskView') : null;
    if (this.vskInst) {
      this.vskInst.group.position.set(0.06, -0.22, -0.28);
      this.vskInst.group.rotation.set(0, 0, 0);
      this.vskInst.group.visible = false;
      this.camera.add(this.vskInst.group);
    }
    this.bowInst = modelRegistry.hasCustomModel('bowView') ? modelRegistry.spawn('bowView') : null;
    if (this.bowInst) {
      this.bowInst.group.position.set(0.14, -0.24, -0.34);
      this.bowInst.group.rotation.set(0, Math.PI, 0);
      this.bowInst.group.visible = false;
      this.camera.add(this.bowInst.group);
    }
    this.muzzleFlash = new THREE.PointLight(0xffb347, 0, 18, 1.5);
    this.muzzleFlash.position.set(0.03, -0.14, -0.85);
    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.24, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.92, depthWrite: false })
    );
    this.muzzleFlashMesh.rotation.x = -Math.PI / 2;
    this.muzzleFlashMesh.position.set(0.03, -0.14, -0.85);
    this.muzzleFlashMesh.visible = false;
    this.camera.add(this.muzzleFlash, this.muzzleFlashMesh);

    // Viewmodel de Crucifijo en primera persona + llama de consumo y aura cálida
    this.crucifixView = createCrucifixMesh({ scale: 0.34, emissiveIntensity: 0.65 });
    this.crucifixView.position.set(0.24, -0.25, -0.44);
    this.crucifixView.rotation.set(-0.08, -0.18, 0.04);
    this.crucifixView.visible = false;

    this.crucifixFlame = new THREE.Group();
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff5a00, transparent: true, opacity: 0.88, depthWrite: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92, depthWrite: false });
    for (const [fx, fy, sc] of [[0, 0.36, 1.0], [-0.14, 0.48, 0.72], [0.14, 0.48, 0.72]]) {
      const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.14 * sc, 0.42 * sc, 7), flameMat);
      f1.position.set(fx, fy + 0.14, 0.02);
      const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.08 * sc, 0.28 * sc, 6), coreMat);
      f2.position.set(fx, fy + 0.1, 0.03);
      this.crucifixFlame.add(f1, f2);
    }
    this.crucifixFlame.visible = false;
    this.crucifixView.add(this.crucifixFlame);

    this.crucifixLight = new THREE.PointLight(0xfacc15, 0, 6.5, 1.5);
    this.crucifixLight.position.set(0.22, -0.05, -0.52);
    this.camera.add(this.crucifixView, this.crucifixLight);

    // Linterna de Sebas (haz potente para cortar la oscuridad)
    this.flashlight = new THREE.SpotLight(0xfff4d6, 24, 46, Math.PI / 5.5, 0.45, 1.15);
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.inBush = false;
    this.noiseLevel = 0;
    this.noiseRadius = 0;
    this.invulnTimer = 0;
    this.throwTimer = 0;
    this.barkTimer = 0;
    this.isDog = false;
    this.dogTimer = 0;
    this.distortionTimer = 0;
    this.humanInstance = this.instance;
    this.carryingFriend = false;
    this.abductedBy = null;
    this.downed = false;
    this._preDownedFirstPerson = true;
    this.dead = false;
    this.exhausted = false;
    this.velocity = new THREE.Vector3();

    this.radius = 0.48;
    this.animTime = 0;
    this.currentAnimState = 'idle';
    this.characterId = 'Sebas';
    this.modelKey = 'player';
    this.stepTimer = 0;
    this.keys = new Set();
    this.canRotateCamera = () => true;
    this._lastMouseX = null;
    this._lastMouseY = null;

    this.camPosSmooth = new THREE.Vector3();
    this.camLookSmooth = new THREE.Vector3();

    this.bindEvents();
    this.reset();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyC' || e.code === 'KeyZ') {
        this.crouching = !this.crouching;
      }
      if (e.code === 'KeyV') {
        this.firstPerson = !this.firstPerson;
        this.group.visible = !this.firstPerson;
      }
      if (e.code === 'KeyL' && !this.isDog) {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.intensity = this.flashlightOn ? 24 : 0;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this._lastMouseX = null;
      this._lastMouseY = null;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this._lastMouseX = null;
        this._lastMouseY = null;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this._lastMouseX = null;
      this._lastMouseY = null;
    });
    window.addEventListener('mousedown', (e) => {
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
    });

    document.addEventListener('mousemove', (e) => {
      const sens = this.mouseSensitivity || 1.0;
      if (document.pointerLockElement === document.body) {
        this.yaw -= e.movementX * 0.0024 * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * 0.002 * sens, -0.45, 0.9);
        return;
      }
      if (!this.canRotateCamera?.()) {
        this._lastMouseX = e.clientX;
        this._lastMouseY = e.clientY;
        return;
      }
      let dx = e.movementX || 0;
      let dy = e.movementY || 0;
      if (dx === 0 && dy === 0 && this._lastMouseX !== null && this._lastMouseY !== null) {
        dx = e.clientX - this._lastMouseX;
        dy = e.clientY - this._lastMouseY;
      }
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      dx = THREE.MathUtils.clamp(dx, -45, 45);
      dy = THREE.MathUtils.clamp(dy, -45, 45);
      this.yaw -= dx * 0.0032 * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0024 * sens, -0.45, 0.9);
    });

    window.addEventListener('wheel', (e) => {
      if (this.firstPerson) return;
      this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + e.deltaY * 0.004, 2.0, 12.5);
    }, { passive: true });
  }

  setCharacter(characterId, modelKey, spawnX = 0, spawnZ = 281.5, rotY = 0) {
    this.characterId = characterId || 'Sebas';
    this.spawnX = spawnX;
    this.spawnZ = spawnZ;
    this.spawnRotY = rotY;
    if (modelKey && modelKey !== this.modelKey && modelRegistry.hasCustomModel(modelKey)) {
      this.scene.remove(this.group);
      this.instance = modelRegistry.spawn(modelKey);
      this.group = this.instance.group;
      this.group.visible = !this.firstPerson;
      this.scene.add(this.group);
      this.thirdPersonGunData = attachShotgunToGroup(this.group, modelRegistry);
      this.thirdPersonBowData = attachBowToGroup(this.group);
      this.modelKey = modelKey;
      this.rightHandBone = null;
      this.group.traverse((obj) => {
        if (obj.isBone && obj.name.toLowerCase().replace(/[^a-z]/g, '').endsWith('righthand')) {
          this.rightHandBone = obj;
        }
      });
    }
  }

  transformToDog(duration = 18) {
    if (this.dead || this.downed) return;
    if (!this.isDog) {
      this.humanInstance = this.instance;
      const dogInst = modelRegistry.spawn('dog');
      this.scene.remove(this.group);
      this.instance = dogInst;
      this.group = dogInst.group;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.yaw + Math.PI;
      this.group.visible = !this.firstPerson;
      this.scene.add(this.group);
    }
    this.isDog = true;
    this.dogTimer = Math.max(this.dogTimer, duration);
    this.carryingFriend = false;
    this.shotgunReloadTimer = 0;
    this.vskReloadTimer = 0;
    this.flashlight.intensity = 0;
    this.onTransformDog?.(duration);
  }

  restoreHuman() {
    if (!this.isDog) return;
    this.isDog = false;
    this.dogTimer = 0;
    if (this.humanInstance) {
      this.scene.remove(this.group);
      this.instance = this.humanInstance;
      this.group = this.instance.group;
      this.group.position.copy(this.position);
      this.group.visible = !this.firstPerson;
      this.scene.add(this.group);
    }
    this.flashlight.intensity = this.flashlightOn ? 24 : 0;
    this.onRestoreHuman?.();
  }

  triggerDistortion(duration = 9.0) {
    if (this.dead || this.downed) return;
    this.distortionTimer = Math.max(this.distortionTimer, duration);
  }

  triggerBark() {
    if (!this.isDog || this.dead || this.downed) return false;
    this.barkTimer = 0.55;
    soundSystem.playDogBark();
    return true;
  }

  reset() {
    if (this.isDog) this.restoreHuman();
    this.barkTimer = 0;
    this.position.set(this.spawnX ?? 0, 0, this.spawnZ ?? 281.5);
    this.yaw = this.spawnRotY ?? 0;
    this.pitch = 0.04;
    this.health = 100;
    this.stamina = 100;
    this.rocks = 2;
    this.bandages = 2;
    this.cloth = 0;
    this.alcohol = 0;
    this.hasFlashlight = true;
    this.hasShotgun = true;
    this.shotgunMag = 1;
    this.shotgunReserve = 4;
    this.shotgunCooldown = 0;
    this.shotgunShootTimer = 0;
    this.shotgunReloadTimer = 0;
    this.hasVsk = false;
    this.vskMag = 30;
    this.vskReserve = 0;
    this.vskCooldown = 0;
    this.vskShootTimer = 0;
    this.vskReloadTimer = 0;
    this.vskActiveClipKey = null;
    this.hasBow = false;
    this.bowArrows = 0;
    this.bowCooldown = 0;
    this.bowShootTimer = 0;
    this.bowActiveClipKey = null;
    if (this.bowInst) this.bowInst.group.visible = false;
    this.hasCrucifix = false;
    this.crucifixUses = 0;
    this.crucifixThrustTimer = 0;
    this.crucifixBurnTimer = 0;
    this.crucifixBurnCooldown = 0;
    if (this.crucifixView) {
      this.crucifixView.visible = false;
      this.crucifixView.scale.setScalar(0.34);
    }
    if (this.crucifixFlame) this.crucifixFlame.visible = false;
    if (this.crucifixLight) {
      this.crucifixLight.intensity = 0;
      this.crucifixLight.color.setHex(0xfacc15);
    }
    this.hotbar = [null, null, null, null, null];
    this.backpack = new Array(12).fill(null);
    this.activeSlot = 0;
    this.crouching = false;
    this.sprinting = false;
    this.firstPerson = true;
    this.flashlightOn = true;
    this.flashlight.intensity = 24;
    this.eyeHeightSmooth = 1.62;
    this.group.visible = false;
    this.inBush = false;
    this.noiseLevel = 0;
    this.noiseRadius = 0;
    this.invulnTimer = 0;
    this.throwTimer = 0;
    this.barkTimer = 0;
    this.isDog = false;
    this.dogTimer = 0;
    this.distortionTimer = 0;
    this.humanInstance = this.instance;
    this.carryingFriend = false;
    this.abductedBy = null;
    this.downed = false;
    this._preDownedFirstPerson = true;
    this.dead = false;
    this.exhausted = false;
    this.velocity.set(0, 0, 0);
    this.camera.fov = 65;
    this.camera.updateProjectionMatrix();
    this.group.position.copy(this.position);
    this.group.rotation.y = Math.PI;
    this.updateCamera(1);
  }

  takeDamage(amount) {
    if (this.dead || this.downed || this.invulnTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = 0.75;
    soundSystem.playHit();
    return true;
  }

  enterDowned() {
    if (this.downed || this.dead) return;
    if (this.isDog) this.restoreHuman();
    this.downed = true;
    this.health = 0;
    this.carryingFriend = false;
    this.crouching = false;
    this.sprinting = false;
    this.shotgunReloadTimer = 0;
    this.vskReloadTimer = 0;
    this.bowShootTimer = 0;
    this.velocity.set(0, 0, 0);
    this._preDownedFirstPerson = this.firstPerson;
    this.firstPerson = false;
    this.group.visible = true;
    this.flashlight.intensity = 0;
    if (this.shotgunInst) this.shotgunInst.group.visible = false;
    if (this.vskInst) this.vskInst.group.visible = false;
    if (this.bowInst) this.bowInst.group.visible = false;
    if (this.crucifixView) this.crucifixView.visible = false;
    if (this.thirdPersonGunData?.wrapper) this.thirdPersonGunData.wrapper.visible = false;
    if (this.thirdPersonBowData?.wrapper) this.thirdPersonBowData.wrapper.visible = false;
  }

  revive(hp = 45) {
    if (!this.downed || this.dead) return;
    this.downed = false;
    this.health = hp;
    this.invulnTimer = 2.2;
    this.firstPerson = this._preDownedFirstPerson ?? true;
    this.group.visible = !this.firstPerson;
    this.flashlight.intensity = this.flashlightOn ? 24 : 0;
    soundSystem.playPickup();
  }

  getRightHandWorldPosition() {
    if (this.rightHandBone) {
      const pos = new THREE.Vector3();
      this.rightHandBone.getWorldPosition(pos);
      return pos;
    }
    return new THREE.Vector3(
      this.position.x - Math.sin(this.yaw) * 0.45,
      this.position.y + 1.35,
      this.position.z - Math.cos(this.yaw) * 0.45
    );
  }

  triggerThrow() {
    if (this.dead || this.downed || this.isDog || this.throwTimer > 0 || this.carryingFriend || this.rocks <= 0) return 0;
    this.rocks--;
    const clipDur = this.instance.actions['throw']?.getClip()?.duration ?? 1.25;
    const playDur = clipDur / 1.25;
    this.throwTimer = playDur;
    this.crouching = false;
    this.group.rotation.y = this.yaw + Math.PI;
    return playDur;
  }

  triggerDeath() {
    this.dead = true;
    this.carryingFriend = false;
    this.abductedBy = null;
    this.firstPerson = false;
    this.group.visible = true;
  }

  update(dt, paused) {
    if (paused) return;

    this.animTime += dt;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.throwTimer > 0) this.throwTimer = Math.max(0, this.throwTimer - dt);
    if (this.barkTimer > 0) this.barkTimer = Math.max(0, this.barkTimer - dt);
    if (this.distortionTimer > 0) this.distortionTimer = Math.max(0, this.distortionTimer - dt);
    if (this.isDog) {
      this.dogTimer = Math.max(0, this.dogTimer - dt);
      if (this.dogTimer <= 0) this.restoreHuman();
    }

    if (this.dead || this.downed) {
      this.velocity.set(0, 0, 0);
      this.noiseLevel = 0;
      this.noiseRadius = 0.4;
      this.flashlight.intensity = 0;
      this.position.y = getTerrainHeight(this.position.x, this.position.z);
      this.group.position.copy(this.position);
      this.currentAnimState = 'death';
      updateCharacterAnimation(this.instance, { state: 'death', time: this.animTime, dt });
      this.updateShotgunView(dt);
      this.updateVskView(dt, false);
      this.updateBowView(dt);
      this.updateCrucifixView(dt, false);
      if (this.thirdPersonGunData?.wrapper) this.thirdPersonGunData.wrapper.visible = false;
      if (this.thirdPersonBowData?.wrapper) this.thirdPersonBowData.wrapper.visible = false;
      this.updateCamera(dt);
      return;
    }

    if (this.abductedBy && !this.abductedBy.dead) {
      const abductor = this.abductedBy;
      const terrainY = getTerrainHeight(abductor.position.x, abductor.position.z);
      if (abductor.quadCarryHand) {
        abductor.group?.updateMatrixWorld(true);
        const handPos = new THREE.Vector3();
        abductor.quadCarryHand.getWorldPosition(handPos);
        this.position.set(
          handPos.x,
          Math.max(terrainY + 0.14, handPos.y - 1.25),
          handPos.z
        );
      } else {
        this.position.set(
          abductor.position.x + Math.sin(abductor.yaw || 0) * 1.0,
          terrainY + 0.18,
          abductor.position.z + Math.cos(abductor.yaw || 0) * 1.0
        );
      }
      this.velocity.set(0, 0, 0);
      this.carryingFriend = false;
      this.crouching = false;
      this.sprinting = false;
      this.noiseLevel = 0.8;
      this.noiseRadius = 12;
      this.group.position.copy(this.position);
      this.group.rotation.y = (abductor.yaw || 0) + Math.PI;
      this.currentAnimState = 'abducted';
      updateCharacterAnimation(this.instance, { state: 'abducted', time: this.animTime, dt });
      this.updateShotgunView(dt);
      this.updateVskView(dt, false);
      this.updateCamera(dt);
      return;
    }
    this.abductedBy = null;

    // Dirección según cámara (yaw = 0 mira hacia -Z)
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const move = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

    const isMoving = move.lengthSq() > 0.001;
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const wantsSprint = shiftHeld && isMoving && !this.crouching;

    // Al agotarse la energía, pasa a caminar suavemente hasta recuperar al menos 25% (o soltar Shift)
    if (wantsSprint && !this.exhausted && this.stamina > 0) {
      this.sprinting = true;
      this.stamina = Math.max(0, this.stamina - 22 * dt);
      if (this.stamina <= 0) {
        this.exhausted = true;
        this.sprinting = false;
      }
    } else {
      this.sprinting = false;
      const regenRate = isMoving ? (this.crouching ? 16 : 11) : 22;
      this.stamina = Math.min(100, this.stamina + regenRate * dt);
      if (this.exhausted && (this.stamina >= 25 || (!shiftHeld && this.stamina >= 10))) {
        this.exhausted = false;
      }
    }

    let targetSpeed = 5.4;
    if (this.carryingFriend) targetSpeed = 6.6;
    else if (this.crouching) targetSpeed = 2.6; // Sigilo lento, no gasta energía
    else if (this.sprinting) targetSpeed = 8.8;

    const targetVel = isMoving ? move.clone().normalize().multiplyScalar(targetSpeed) : new THREE.Vector3();
    const accelAlpha = 1 - Math.exp(-(isMoving ? 13 : 16) * dt);
    this.velocity.lerp(targetVel, accelAlpha);

    const equipped = this.getEquippedItem();
    const hasGunOut = !this.isDog && ((this.hasShotgun && equipped === 'shotgun') || (this.hasVsk && equipped === 'vsk'));
    const hasBowOut = !this.isDog && this.hasBow && equipped === 'bow';
    const forwardInput = isMoving ? move.dot(forward) : 0;
    const forwardVel = this.velocity.dot(forward);
    const movingBackward = isMoving ? forwardInput < -0.1 : forwardVel < -0.35;

    const speedNow = this.velocity.length();
    if (speedNow > 0.08) {
      this.position.addScaledVector(this.velocity, dt);
      resolveCircleCollisions(this.position, this.radius, this.world.colliders, this.world.bounds);

      // En 1ª persona, con arma, cargando o retrocediendo mantenemos el frente hacia donde mira el jugador
      const keepLookFacing = this.firstPerson || this.carryingFriend || hasGunOut || hasBowOut || movingBackward;
      const targetAngle = keepLookFacing
        ? this.yaw + Math.PI
        : Math.atan2(this.velocity.x, this.velocity.z);
      const diff = Math.atan2(Math.sin(targetAngle - this.group.rotation.y), Math.cos(targetAngle - this.group.rotation.y));
      this.group.rotation.y += diff * (1 - Math.exp(-12 * dt));

      // Pasos de audio sincronizados
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        soundSystem.playFootstep(this.crouching);
        this.stepTimer = this.sprinting ? 0.28 : this.crouching ? 0.58 : 0.42;
      }
    } else if (this.carryingFriend || this.firstPerson) {
      const targetAngle = this.yaw + Math.PI;
      const diff = Math.atan2(Math.sin(targetAngle - this.group.rotation.y), Math.cos(targetAngle - this.group.rotation.y));
      this.group.rotation.y += diff * (1 - Math.exp(-14 * dt));
    }

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.group.position.copy(this.position);

    // ¿Oculto en arbusto?
    this.inBush = false;
    for (const b of this.world.bushes) {
      const distSq = (this.position.x - b.x) ** 2 + (this.position.z - b.z) ** 2;
      if (distSq <= (b.radius + 0.35) ** 2) {
        this.inBush = true;
        break;
      }
    }

    // ¿Dentro de una choza? Ocultar su techo para ver el interior claramente
    this.insideHut = false;
    for (const h of this.world.huts) {
      const dist = Math.hypot(this.position.x - h.x, this.position.z - h.z);
      const isInside = dist < h.radius + 0.35;
      if (isInside) this.insideHut = true;
      if (h.roofMesh) {
        h.roofMesh.visible = !isInside;
      }
    }

    // Cálculo de ruido
    let targetNoise = 0.05;
    let targetNoiseRadius = 1.2;
    if (isMoving) {
      if (this.crouching) {
        targetNoise = 0.18;
        targetNoiseRadius = 2.0;
      } else if (this.sprinting) {
        targetNoise = 1.0;
        targetNoiseRadius = 16.5;
      } else {
        targetNoise = 0.45;
        targetNoiseRadius = 6.0;
      }
    }
    this.noiseLevel = THREE.MathUtils.lerp(this.noiseLevel, targetNoise, dt * 10);
    this.noiseRadius = THREE.MathUtils.lerp(this.noiseRadius, targetNoiseRadius, dt * 10);

    // Animación
    let animState = 'idle';
    if (this.dead) animState = 'death';
    else if (this.isDog) {
      if (this.barkTimer > 0) animState = 'bark';
      else if (this.crouching) animState = 'sit';
      else if (this.sprinting && isMoving) animState = movingBackward ? 'runBack' : 'run';
      else if (isMoving) animState = movingBackward ? 'walkBack' : 'walk';
      else animState = 'idle';
    }
    else if (this.throwTimer > 0) animState = 'throw';
    else if (this.carryingFriend) animState = isMoving ? (movingBackward ? 'carryRunBack' : 'carryRun') : 'carryIdle';
    else if (hasGunOut && (this.shotgunShootTimer > 0 || this.vskShootTimer > 0)) animState = 'gunplay';
    else if (hasGunOut) animState = isMoving ? (movingBackward ? 'runGunBack' : 'runGun') : 'gunIdle';
    else if (hasBowOut) animState = this.bowShootTimer > 0 ? 'gunplay' : (isMoving ? 'runGun' : 'gunIdle');
    else if (this.crouching) animState = isMoving ? (movingBackward ? 'crouchWalkBack' : 'crouchWalk') : 'crouch';
    else if (this.sprinting) animState = movingBackward ? 'runBack' : 'run';
    else if (isMoving) animState = movingBackward ? 'walkBack' : 'walk';

    updateCharacterAnimation(this.instance, { state: animState, time: this.animTime, dt });
    this.currentAnimState = animState;
    if (this.thirdPersonGunData?.wrapper) {
      this.thirdPersonGunData.wrapper.visible = !this.firstPerson && !this.isDog && hasGunOut && !this.carryingFriend && !this.dead && !this.downed;
      if (this.thirdPersonGunData.wrapper.visible) {
        updateGroupGunTransform(this.group, this.thirdPersonGunData);
      }
    }
    if (this.thirdPersonBowData?.wrapper) {
      this.thirdPersonBowData.wrapper.visible = !this.firstPerson && !this.isDog && hasBowOut && !this.carryingFriend && !this.dead && !this.downed;
      if (this.thirdPersonBowData.wrapper.visible) {
        updateGroupBowTransform(this.group, this.thirdPersonBowData);
      }
    }
    this.updateShotgunView(dt);
    this.updateVskView(dt, isMoving);
    this.updateBowView(dt);
    this.updateCrucifixView(dt, isMoving);
    this.updateCamera(dt);
  }

  getEquippedItem() {
    return this.hotbar[this.activeSlot] ?? null;
  }

  hasCrucifixActive() {
    return Boolean(
      !this.isDog &&
      !this.dead &&
      !this.downed &&
      this.hasCrucifix &&
      this.crucifixUses > 0 &&
      this.crucifixBurnTimer <= 0 &&
      this.getEquippedItem() === 'crucifix'
    );
  }

  consumeCrucifixUse() {
    if (!this.hasCrucifix || this.crucifixUses <= 0 || this.crucifixBurnTimer > 0 || this.crucifixBurnCooldown > 0) {
      return null;
    }
    this.crucifixUses = Math.max(0, this.crucifixUses - 1);
    this.crucifixBurnCooldown = 1.8;
    this.crucifixThrustTimer = 0.55;
    if (this.crucifixUses <= 0) {
      this.crucifixBurnTimer = 1.25;
      return { remaining: 0, burned: true };
    }
    return { remaining: this.crucifixUses, burned: false };
  }

  updateCrucifixView(dt, isMoving = false) {
    if (this.crucifixThrustTimer > 0) {
      this.crucifixThrustTimer = Math.max(0, this.crucifixThrustTimer - dt);
    }
    if (this.crucifixBurnCooldown > 0) {
      this.crucifixBurnCooldown = Math.max(0, this.crucifixBurnCooldown - dt);
    }
    if (this.crucifixBurnTimer > 0) {
      this.crucifixBurnTimer = Math.max(0, this.crucifixBurnTimer - dt);
      const frac = this.crucifixBurnTimer / 1.25;
      if (this.crucifixView) {
        this.crucifixView.visible = !this.isDog && this.firstPerson && !this.dead;
        this.crucifixView.scale.setScalar(0.34 * (0.45 + frac * 0.55));
        this.crucifixView.position.set(
          0.24 + (Math.random() - 0.5) * 0.015,
          -0.25 - (1 - frac) * 0.14 + (Math.random() - 0.5) * 0.015,
          -0.44
        );
      }
      if (this.crucifixFlame) {
        this.crucifixFlame.visible = true;
        this.crucifixFlame.scale.setScalar(0.9 + Math.sin(this.animTime * 28) * 0.25);
        this.crucifixFlame.rotation.y += dt * 7;
      }
      if (this.crucifixLight) {
        this.crucifixLight.color.setHex(0xff5a00);
        this.crucifixLight.intensity = 7.5 + Math.sin(this.animTime * 34) * 3.0;
      }
      if (this.crucifixBurnTimer <= 0) {
        this.hasCrucifix = false;
        this.crucifixUses = 0;
        for (let i = 0; i < this.hotbar.length; i++) {
          if (this.hotbar[i] === 'crucifix') this.hotbar[i] = null;
        }
        for (let i = 0; i < this.backpack.length; i++) {
          if (this.backpack[i] === 'crucifix') this.backpack[i] = null;
        }
        if (this.crucifixView) {
          this.crucifixView.visible = false;
          this.crucifixView.scale.setScalar(0.34);
        }
        if (this.crucifixFlame) this.crucifixFlame.visible = false;
        if (this.crucifixLight) {
          this.crucifixLight.intensity = 0;
          this.crucifixLight.color.setHex(0xfacc15);
        }
      }
      return;
    }

    const show =
      !this.isDog &&
      this.firstPerson &&
      this.hasCrucifix &&
      this.crucifixUses > 0 &&
      this.getEquippedItem() === 'crucifix' &&
      !this.carryingFriend &&
      !this.dead;
    if (this.crucifixFlame) this.crucifixFlame.visible = false;
    if (this.crucifixView) {
      this.crucifixView.visible = show;
      if (show) {
        this.crucifixView.scale.setScalar(0.34);
        const thrust = this.crucifixThrustTimer > 0 ? Math.sin((this.crucifixThrustTimer / 0.55) * Math.PI) : 0;
        const swayX = isMoving ? Math.sin(this.animTime * 8) * 0.015 : Math.sin(this.animTime * 2) * 0.004;
        const swayY = isMoving ? Math.abs(Math.cos(this.animTime * 8)) * 0.014 : Math.cos(this.animTime * 1.8) * 0.004;
        this.crucifixView.position.set(0.24 - thrust * 0.14 + swayX, -0.25 + thrust * 0.09 + swayY, -0.44 - thrust * 0.16);
        this.crucifixView.rotation.set(-0.08 + thrust * 0.14, -0.18 + thrust * 0.16, 0.04);
      }
    }
    if (this.crucifixLight) {
      this.crucifixLight.color.setHex(0xfacc15);
      this.crucifixLight.intensity = show ? 2.6 + Math.sin(this.animTime * 5) * 0.35 : 0;
    }
  }

  triggerShotgunAnim() {
    this.shotgunCooldown = 0.85;
    this.shotgunShootTimer = 0.85;
    this.muzzleFlash.intensity = 24;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlashMesh.scale.setScalar(0.9 + Math.random() * 0.4);
    if (this.shotgunInst?.mixer && this.shotgunInst.actions.shoot) {
      const shootAct = this.shotgunInst.actions.shoot;
      this.shotgunInst.actions.idle?.stop();
      this.shotgunInst.actions.reload?.stop();
      this.shotgunInst.actions.equip?.stop();
      shootAct.enabled = true;
      shootAct.stopFading();
      shootAct.reset();
      shootAct.setEffectiveWeight(1);
      shootAct.setEffectiveTimeScale(1);
      shootAct.setLoop(THREE.LoopOnce, 1);
      shootAct.clampWhenFinished = true;
      shootAct.play();
    }
  }

  triggerShotgunReload() {
    if (!this.hasShotgun || this.shotgunReloadTimer > 0) return false;
    if (this.shotgunMag >= this.shotgunMagSize || this.shotgunReserve <= 0) return false;
    const reloadDur = 1.6;
    this.shotgunReloadTimer = reloadDur;
    this.shotgunCooldown = reloadDur;
    this.shotgunShootTimer = 0;
    const reloadAct = this.shotgunInst?.actions.reload;
    if (this.shotgunInst?.mixer && reloadAct) {
      const clipDur = Math.max(0.2, reloadAct.getClip().duration || 1.6);
      this.shotgunInst.actions.idle?.stop();
      this.shotgunInst.actions.shoot?.stop();
      this.shotgunInst.actions.equip?.stop();
      reloadAct.enabled = true;
      reloadAct.stopFading();
      reloadAct.reset();
      reloadAct.setEffectiveWeight(1);
      reloadAct.setEffectiveTimeScale(clipDur / reloadDur);
      reloadAct.setLoop(THREE.LoopOnce, 1);
      reloadAct.clampWhenFinished = true;
      reloadAct.play();
    }
    return true;
  }

  updateShotgunView(dt) {
    if (this.shotgunCooldown > 0) this.shotgunCooldown = Math.max(0, this.shotgunCooldown - dt);
    if (this.shotgunShootTimer > 0) this.shotgunShootTimer = Math.max(0, this.shotgunShootTimer - dt);
    if (this.shotgunReloadTimer > 0) {
      this.shotgunReloadTimer = Math.max(0, this.shotgunReloadTimer - dt);
      if (this.shotgunReloadTimer <= 0) {
        const need = Math.min(this.shotgunMagSize - this.shotgunMag, this.shotgunReserve);
        this.shotgunMag += need;
        this.shotgunReserve -= need;
        const idleAct = this.shotgunInst?.actions.idle;
        if (idleAct) {
          this.shotgunInst.actions.reload?.stop();
          this.shotgunInst.actions.shoot?.stop();
          idleAct.enabled = true;
          idleAct.stopFading();
          idleAct.reset().setEffectiveWeight(1).setEffectiveTimeScale(0.45).setLoop(THREE.LoopRepeat, Infinity).play();
        }
      }
    }
    if (this.muzzleFlash.intensity > 0) {
      this.muzzleFlash.intensity = Math.max(0, this.muzzleFlash.intensity - dt * 260);
      if (this.muzzleFlash.intensity <= 2) {
        this.muzzleFlashMesh.visible = false;
      }
    }
    if (!this.shotgunInst) return;

    const show = !this.isDog && this.firstPerson && this.hasShotgun && this.getEquippedItem() === 'shotgun' && !this.carryingFriend && !this.dead && !this.downed;
    this.shotgunInst.group.visible = show;
    if (!show) {
      if (this.shotgunReloadTimer > 0) this.shotgunInst.mixer?.update(dt);
      return;
    }

    if (this.shotgunShootTimer <= 0 && this.shotgunReloadTimer <= 0 && this.shotgunInst.actions.idle) {
      const idleAct = this.shotgunInst.actions.idle;
      idleAct.enabled = true;
      idleAct.setEffectiveTimeScale(0.45);
      if (!idleAct.isRunning() || idleAct.getEffectiveWeight() < 0.5) {
        this.shotgunInst.actions.shoot?.stop();
        this.shotgunInst.actions.reload?.stop();
        idleAct.stopFading();
        idleAct.reset().setEffectiveWeight(1).setLoop(THREE.LoopRepeat, Infinity).play();
      }
    }
    this.shotgunInst.mixer?.update(dt);
  }

  triggerVskAnim() {
    this.vskCooldown = 0.115;
    this.vskShootTimer = 0.14;
    this.muzzleFlash.intensity = 20;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlashMesh.scale.setScalar(0.75 + Math.random() * 0.35);
    const shootAct = this.vskInst?.actions.shoot;
    if (this.vskInst?.mixer && shootAct) {
      Object.entries(this.vskInst.actions).forEach(([k, act]) => {
        if (k !== 'shoot') act.stop();
      });
      shootAct.enabled = true;
      shootAct.stopFading();
      shootAct.reset();
      shootAct.setEffectiveWeight(1);
      shootAct.setEffectiveTimeScale(1.4);
      shootAct.setLoop(THREE.LoopOnce, 1);
      shootAct.clampWhenFinished = true;
      shootAct.play();
      this.vskActiveClipKey = 'shoot';
    }
  }

  triggerVskReload() {
    if (!this.hasVsk || this.vskReloadTimer > 0) return false;
    if (this.vskMag >= this.vskMagSize || this.vskReserve <= 0) return false;
    const isEmpty = this.vskMag <= 0;
    const reloadKey = isEmpty && this.vskInst?.actions.reloadfull ? 'reloadfull' : 'reload';
    const reloadDur = isEmpty ? 1.85 : 1.45;
    this.vskReloadTimer = reloadDur;
    this.vskCooldown = reloadDur;
    this.vskShootTimer = 0;
    const reloadAct = this.vskInst?.actions[reloadKey];
    if (this.vskInst?.mixer && reloadAct) {
      const clipDur = Math.max(0.2, reloadAct.getClip().duration || reloadDur);
      Object.entries(this.vskInst.actions).forEach(([k, act]) => {
        if (k !== reloadKey) act.stop();
      });
      reloadAct.enabled = true;
      reloadAct.stopFading();
      reloadAct.reset();
      reloadAct.setEffectiveWeight(1);
      reloadAct.setEffectiveTimeScale(clipDur / reloadDur);
      reloadAct.setLoop(THREE.LoopOnce, 1);
      reloadAct.clampWhenFinished = true;
      reloadAct.play();
      this.vskActiveClipKey = reloadKey;
    }
    return true;
  }

  updateVskView(dt, isMoving) {
    if (this.vskCooldown > 0) this.vskCooldown = Math.max(0, this.vskCooldown - dt);
    if (this.vskShootTimer > 0) this.vskShootTimer = Math.max(0, this.vskShootTimer - dt);
    if (this.vskReloadTimer > 0) {
      this.vskReloadTimer = Math.max(0, this.vskReloadTimer - dt);
      if (this.vskReloadTimer <= 0) {
        const need = Math.min(this.vskMagSize - this.vskMag, this.vskReserve);
        this.vskMag += need;
        this.vskReserve -= need;
        this.vskActiveClipKey = null;
      }
    }
    if (!this.vskInst) return;

    const show = !this.isDog && this.firstPerson && this.hasVsk && this.getEquippedItem() === 'vsk' && !this.carryingFriend && !this.dead && !this.downed;
    this.vskInst.group.visible = show;
    if (!show) {
      if (this.vskReloadTimer > 0) this.vskInst.mixer?.update(dt);
      return;
    }

    if (this.vskShootTimer <= 0 && this.vskReloadTimer <= 0) {
      const locoKey = this.sprinting && isMoving ? 'sprint' : isMoving ? 'walk' : 'idle';
      const targetAct = this.vskInst.actions[locoKey] || this.vskInst.actions.idle;
      if (targetAct && (this.vskActiveClipKey !== locoKey || !targetAct.isRunning())) {
        Object.entries(this.vskInst.actions).forEach(([k, act]) => {
          if (k !== locoKey) act.fadeOut(0.14);
        });
        targetAct.enabled = true;
        targetAct.stopFading();
        targetAct.reset().setEffectiveWeight(1).setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.14).play();
        this.vskActiveClipKey = locoKey;
      }
    }
    this.vskInst.mixer?.update(dt);
    this.alignVskGunBones();
  }

  alignVskGunBones() {
    const body = this.vskInst?.group?.getObjectByName('Body_051');
    const mag = this.vskInst?.group?.getObjectByName('Mag_055');
    if (!body) return;
    const pivot = body.position.clone();
    pivot.z -= 0.015;
    const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    body.position.sub(pivot).applyQuaternion(qFlip).add(pivot);
    body.quaternion.premultiply(qFlip);
    if (mag) {
      mag.position.sub(pivot).applyQuaternion(qFlip).add(pivot);
      mag.quaternion.premultiply(qFlip);
    }
  }

  triggerBowAnim() {
    this.bowCooldown = 0.82;
    this.bowShootTimer = 0.65;
    const shootAct = this.bowInst?.actions.shoot;
    if (this.bowInst?.mixer && shootAct) {
      Object.entries(this.bowInst.actions).forEach(([k, act]) => {
        if (k !== 'shoot') act.stop();
      });
      const clipDur = Math.max(0.2, shootAct.getClip().duration || 1.0);
      shootAct.enabled = true;
      shootAct.stopFading();
      shootAct.reset();
      shootAct.setEffectiveWeight(1);
      shootAct.setEffectiveTimeScale(clipDur / 0.65);
      shootAct.setLoop(THREE.LoopOnce, 1);
      shootAct.clampWhenFinished = true;
      shootAct.play();
      this.bowActiveClipKey = 'shoot';
    }
  }

  updateBowView(dt) {
    if (this.bowCooldown > 0) this.bowCooldown = Math.max(0, this.bowCooldown - dt);
    if (this.bowShootTimer > 0) this.bowShootTimer = Math.max(0, this.bowShootTimer - dt);
    if (!this.bowInst) return;

    const show = !this.isDog && this.firstPerson && this.hasBow && this.getEquippedItem() === 'bow' && !this.carryingFriend && !this.dead && !this.downed;
    this.bowInst.group.visible = show;
    if (!show) return;

    if (this.bowShootTimer <= 0) {
      const idleAct = this.bowInst.actions.idle;
      if (idleAct && (this.bowActiveClipKey !== 'idle' || !idleAct.isRunning())) {
        Object.entries(this.bowInst.actions).forEach(([k, act]) => {
          if (k !== 'idle') act.fadeOut(0.14);
        });
        idleAct.enabled = true;
        idleAct.stopFading();
        idleAct.reset().setEffectiveWeight(1).setEffectiveTimeScale(0.75).setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.14).play();
        this.bowActiveClipKey = 'idle';
      }
    }
    this.bowInst.mixer?.update(dt);
  }

  updateCamera(dt) {
    // FOV dinámico profesional (sigilo, caminar, correr) + onda por líquido distorsionador
    const baseFov = this.firstPerson
      ? (this.sprinting ? 75 : this.crouching ? 63 : 68)
      : (this.sprinting ? 72 : this.crouching ? 61 : 65);
    const distFactor = this.distortionTimer > 0 ? Math.min(1, this.distortionTimer / 2.0) : 0;
    const targetFov = baseFov + (distFactor > 0 ? Math.sin(this.animTime * 4.4) * 9.5 * distFactor : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt >= 1 ? 1 : 1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    const swayYaw = distFactor > 0 ? Math.sin(this.animTime * 2.7) * 0.055 * distFactor : 0;
    const swayPitch = distFactor > 0 ? Math.cos(this.animTime * 3.5) * 0.045 * distFactor : 0;
    const effYaw = this.yaw + swayYaw;
    const effPitch = THREE.MathUtils.clamp(this.pitch + swayPitch, -1.25, 1.25);

    if (this.firstPerson) {
      const targetEye = this.isDog ? (this.crouching ? 0.52 : 0.72) : (this.crouching ? 1.08 : 1.62);
      const eyeAlpha = dt >= 1 ? 1 : 1 - Math.exp(-12 * dt);
      this.eyeHeightSmooth = THREE.MathUtils.lerp(this.eyeHeightSmooth, targetEye, eyeAlpha);

      const speedNow = this.velocity.length();
      const bobFreq = this.sprinting ? 13 : this.crouching ? 6 : 9;
      const bobAmp = speedNow > 0.4 ? (this.sprinting ? 0.055 : this.crouching ? 0.018 : 0.032) : 0;
      const bobY = Math.sin(this.animTime * bobFreq) * bobAmp;

      this.camera.position.set(this.position.x, this.position.y + this.eyeHeightSmooth + bobY, this.position.z);
      const lookDir = new THREE.Vector3(
        -Math.sin(effYaw) * Math.cos(effPitch),
        -Math.sin(effPitch),
        -Math.cos(effYaw) * Math.cos(effPitch)
      );
      this.camera.lookAt(this.camera.position.clone().add(lookDir));
      if (distFactor > 0) {
        this.camera.rotateZ(Math.sin(this.animTime * 3.2) * 0.095 * distFactor);
      }

      // Actualizar linterna desde el hombro/mano hacia donde mira la cámara
      this.flashlight.position.set(
        this.position.x + Math.cos(this.yaw) * 0.22,
        this.position.y + this.eyeHeightSmooth - 0.15,
        this.position.z - Math.sin(this.yaw) * 0.22
      );
      this.flashlightTarget.position.copy(this.camera.position).addScaledVector(lookDir, 12);
      return;
    }

    // Tercera persona estilo hombro (over-the-shoulder) o vista caído con amortiguación exponencial
    const dist = this.downed ? 3.2 : (this.insideHut ? Math.min(this.cameraDistance, 3.4) : this.cameraDistance);
    const height = this.downed ? 1.15 : (this.crouching ? 1.58 : this.insideHut ? 1.85 : 2.05);
    const shoulder = this.downed ? 0 : (this.insideHut ? 0.28 : 0.48);

    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const offsetX = Math.sin(this.yaw) * Math.cos(this.pitch) * dist + rightX * shoulder;
    const offsetZ = Math.cos(this.yaw) * Math.cos(this.pitch) * dist + rightZ * shoulder;
    const offsetY = Math.sin(this.pitch) * dist + height;

    const rawCamX = this.position.x + offsetX;
    const rawCamZ = this.position.z + offsetZ;
    const groundY = getTerrainHeight(rawCamX, rawCamZ);

    const desiredPos = new THREE.Vector3(
      rawCamX,
      Math.max(groundY + 0.55, this.position.y + offsetY),
      rawCamZ
    );
    const desiredLook = new THREE.Vector3(
      this.position.x + rightX * (shoulder * 0.65),
      this.position.y + (this.downed ? 0.35 : this.crouching ? 1.0 : 1.45),
      this.position.z + rightZ * (shoulder * 0.65)
    );

    const posAlpha = dt >= 1 ? 1 : 1 - Math.exp(-15 * dt);
    const lookAlpha = dt >= 1 ? 1 : 1 - Math.exp(-18 * dt);
    this.camPosSmooth.lerp(desiredPos, posAlpha);
    this.camLookSmooth.lerp(desiredLook, lookAlpha);

    this.camera.position.copy(this.camPosSmooth);
    this.camera.lookAt(this.camLookSmooth);

    const lookDir3 = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this.flashlight.position.set(this.position.x, this.position.y + 1.35, this.position.z);
    this.flashlightTarget.position.copy(this.flashlight.position).addScaledVector(lookDir3, 12);
  }
}
