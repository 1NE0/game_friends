import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { getTerrainHeight } from '../world/WorldBuilder.js';
import { attachShotgunToGroup, createSpeakingSprite, updateCharacterAnimation, updateGroupGunTransform } from '../game/AnimationHelper.js';
import { PLAYABLE_CHARACTERS } from './MultiplayerManager.js';

function createNameplateSprite(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(10, 20, 14, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 40, 10);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 20), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.5, 0.38, 1);
  sprite.position.set(0, 2.18, 0);
  return sprite;
}

export class RemotePlayer {
  constructor(scene, peerInfo) {
    this.scene = scene;
    this.id = peerInfo.id;
    this.playerName = peerInfo.name || 'Jugador';
    this.character = peerInfo.character || 'Brayan';

    const def = PLAYABLE_CHARACTERS.find((c) => c.id === this.character) || PLAYABLE_CHARACTERS[1];
    this.instance = modelRegistry.spawn(def.modelKey);
    this.humanInstance = this.instance;
    this.isDog = false;
    this.group = this.instance.group;
    this.scene.add(this.group);

    this.position = new THREE.Vector3(def.x, getTerrainHeight(def.x, def.z), def.z);
    this.targetPos = this.position.clone();
    this.yaw = def.rotY || 0;
    this.targetYaw = this.yaw;

    this.alive = true;
    this.health = 100;
    this.crouching = false;
    this.sprinting = false;
    this.flashlightOn = true;
    this.carryingFriend = false;
    this.animState = 'idle';
    this.animTime = Math.random() * 5;
    this.hasShotgunEquipped = false;
    this.hasCrucifixActive = false;
    this.noiseRadius = 1.2;

    this.nameplate = createNameplateSprite(`${this.playerName} (${this.character})`);
    this.group.add(this.nameplate);

    this.speakSprite = createSpeakingSprite();
    this.speakSprite.position.set(0, 2.52, 0);
    this.group.add(this.speakSprite);

    this.flashlight = new THREE.SpotLight(0xfff4d6, 12, 34, Math.PI / 5.2, 0.5, 1.25);
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.gunData = attachShotgunToGroup(this.group, modelRegistry);
    this.gunMesh = this.gunData?.wrapper || null;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
  }

  updateGunTransform() {
    updateGroupGunTransform(this.group, this.gunData);
  }

  applyNetState(data) {
    if (!data) return;
    this.targetPos.set(data.x ?? this.targetPos.x, data.y ?? this.targetPos.y, data.z ?? this.targetPos.z);
    this.targetYaw = data.yaw ?? this.targetYaw;
    this.health = data.hp ?? this.health;
    this.alive = data.alive ?? this.alive;
    this.crouching = Boolean(data.crouch);
    this.sprinting = Boolean(data.sprint);
    this.flashlightOn = data.flash !== undefined ? Boolean(data.flash) : this.flashlightOn;
    this.carryingFriend = Boolean(data.carry);
    this.animState = data.anim || 'idle';
    this.hasShotgunEquipped = Boolean(data.gun);
    this.hasCrucifixActive = Boolean(data.crucifix);
    const nextDog = Boolean(data.dog);
    if (nextDog !== this.isDog) {
      this.isDog = nextDog;
      this.scene.remove(this.group);
      this.instance = nextDog ? modelRegistry.spawn('dog') : this.humanInstance;
      this.group = this.instance.group;
      this.group.add(this.nameplate, this.speakSprite);
      if (!nextDog && this.gunMesh) this.group.add(this.gunMesh);
      this.scene.add(this.group);
    }
    this.noiseRadius = this.sprinting ? 14 : this.crouching ? 1.8 : 5.0;
  }

  update(dt, localPlayerPos = null) {
    this.animTime += dt;
    const alpha = Math.min(1, dt * 14);
    this.position.lerp(this.targetPos, alpha);
    const diff = Math.atan2(Math.sin(this.targetYaw - this.yaw), Math.cos(this.targetYaw - this.yaw));
    this.yaw += diff * alpha;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    const nearLocal = !localPlayerPos ||
      ((this.position.x - localPlayerPos.x) ** 2 + (this.position.z - localPlayerPos.z) ** 2) < 28 * 28;
    this.flashlight.intensity = this.alive && this.flashlightOn && nearLocal ? 12 : 0;
    this.flashlight.position.set(this.position.x, this.position.y + 1.42, this.position.z);
    this.flashlightTarget.position.set(
      this.position.x + Math.sin(this.yaw) * 12,
      this.position.y + 1.2,
      this.position.z + Math.cos(this.yaw) * 12
    );

    if (this.gunMesh) {
      this.gunMesh.visible = !this.isDog && this.alive && this.hasShotgunEquipped && !this.carryingFriend;
    }

    updateCharacterAnimation(this.instance, {
      state: this.alive ? this.animState : 'death',
      time: this.animTime,
      dt,
    });
    if (!this.isDog) this.updateGunTransform();
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.flashlight);
    this.scene.remove(this.flashlightTarget);
  }
}
