import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { soundSystem } from '../core/SoundSystem.js';
import { getTerrainHeight } from '../world/WorldBuilder.js';
import { resolveCircleCollisions } from './PlayerController.js';
import { createSpeakingSprite, updateCharacterAnimation } from './AnimationHelper.js';
import { createPathState, getNextPathWaypoint } from './Pathfinding.js';

export class FriendFollower {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;

    this.homePos = new THREE.Vector3(world?.juanchoPos?.x ?? -28.8, 0, world?.juanchoPos?.z ?? -109.5);
    this.position = this.homePos.clone();

    // Estera donde está sedado/raptado al inicio
    this.matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.08, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.95 })
    );
    this.matMesh.position.set(this.homePos.x, 0.04, this.homePos.z);
    this.matMesh.receiveShadow = true;
    this.scene.add(this.matMesh);

    this.instance = modelRegistry.spawn('kidnappedFriend');
    this.group = this.instance.group;
    this.scene.add(this.group);

    this.state = 'SEDATED'; // 'SEDATED' | 'FOLLOWING' | 'EXTRACTED' | 'DEAD'
    this.health = 100;
    this.alive = true;
    this.invulnTimer = 0;
    this.beingCarried = false;
    this.followTargetId = null;
    this.animTime = 0;
    this.voiceTimer = 4.0 + Math.random() * 5.0;
    this.pathState = createPathState();
    this.speakSprite = createSpeakingSprite();
    this.speakSprite.position.set(0, 2.15, 0);
    this.group.add(this.speakSprite);

    this.reset();
  }

  reset() {
    this.state = 'SEDATED';
    this.health = 100;
    this.alive = true;
    this.invulnTimer = 0;
    this.beingCarried = false;
    this.followTargetId = null;
    this.voiceTimer = 4.0 + Math.random() * 5.0;
    this.pathState = createPathState();
    this.position.copy(this.homePos);
    this.group.position.copy(this.position);
    this.group.rotation.y = 0;
    updateCharacterAnimation(this.instance, { state: 'sleeping', time: 0, dt: 0.016 });
  }

  wakeUp(leaderId = null) {
    this.state = 'FOLLOWING';
    this.health = 100;
    this.alive = true;
    this.followTargetId = leaderId || null;
    this.voiceTimer = 10.0;
    const key = Math.random() < 0.5 ? 'j_muchachos' : 'j_estoy_aqui';
    soundSystem.playVoice(key, 4, 0.95, this.position);
  }

  resolveLeader(player, remotePlayers = []) {
    if (this.followTargetId) {
      for (const rp of remotePlayers) {
        if (rp && rp.id === this.followTargetId && rp.alive !== false && rp.position) {
          return rp;
        }
      }
    }
    if (player && !player.dead && player.alive !== false) return player;
    let nearest = null;
    let bestD = Infinity;
    for (const rp of remotePlayers) {
      if (!rp || rp.alive === false || !rp.position) continue;
      const d = Math.hypot(rp.position.x - this.position.x, rp.position.z - this.position.z);
      if (d < bestD) {
        bestD = d;
        nearest = rp;
      }
    }
    return nearest || player;
  }

  takeDamage(amount) {
    if (!this.alive || this.state !== 'FOLLOWING' || this.invulnTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = 0.9;
    if (this.health <= 0) {
      this.alive = false;
      this.state = 'DEAD';
      return 'DEAD';
    }
    return 'HIT';
  }

  update(dt, player, remotePlayers = []) {
    this.animTime += dt;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.voiceTimer > 0) this.voiceTimer = Math.max(0, this.voiceTimer - dt);
    if (this.speakSprite) {
      const speaking = this.alive && soundSystem.activeSpeaker === 'Juancho';
      this.speakSprite.visible = speaking;
      if (speaking) {
        const pulse = 0.42 + Math.sin(this.animTime * 9) * 0.05;
        this.speakSprite.scale.set(pulse, pulse, 1);
      }
    }

    if (!this.alive || this.state === 'DEAD') {
      this.currentAnimState = 'death';
      updateCharacterAnimation(this.instance, { state: 'death', time: this.animTime, dt });
      this.group.position.copy(this.position);
      return;
    }

    if (this.state === 'SEDATED') {
      this.currentAnimState = 'sleeping';
      updateCharacterAnimation(this.instance, { state: 'sleeping', time: this.animTime, dt });
      this.group.position.copy(this.position);
      let dToP = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
      for (const rp of remotePlayers) {
        if (!rp?.position) continue;
        const dRp = Math.hypot(rp.position.x - this.position.x, rp.position.z - this.position.z);
        if (dRp < dToP) dToP = dRp;
      }
      if (dToP < 24 && this.voiceTimer <= 0) {
        this.voiceTimer = 13 + Math.random() * 10;
        if (Math.random() < 0.65) {
          const clip = Math.random() < 0.55 ? 'j_estoy_aqui' : 'j_muchachos';
          soundSystem.playVoice(clip, 16, 0.95, this.position);
        }
      }
      return;
    }

    if (this.beingCarried && player.carryingFriend) {
      // Posicionar al amigo en los brazos siguiendo siempre la dirección de la cámara
      const faceYaw = player.yaw + Math.PI;
      const forwardX = Math.sin(faceYaw);
      const forwardZ = Math.cos(faceYaw);
      const heightOffset = player.firstPerson ? 0.88 : 1.02;
      const forwardDist = player.firstPerson ? 0.68 : 0.56;
      this.position.set(
        player.position.x + forwardX * forwardDist,
        player.position.y + heightOffset,
        player.position.z + forwardZ * forwardDist
      );
      this.group.position.copy(this.position);
      this.group.rotation.y = faceYaw + Math.PI / 2;
      this.currentAnimState = 'carried';
      updateCharacterAnimation(this.instance, { state: 'carried', time: this.animTime, dt });
      return;
    }

    // Seguir al jugador guía actual (cualquier jugador que haya interactuado con Juancho) manteniendo ~2.4m
    const leader = this.resolveLeader(player, remotePlayers);
    const dx = leader.position.x - this.position.x;
    const dz = leader.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    let animState = 'idle';
    if (dist > 2.4) {
      const speed = dist > 7 ? 7.6 : leader.crouching ? 2.8 : 5.2;
      const waypoint = getNextPathWaypoint(this.position, leader.position, this.world.colliders, this.pathState, dt);
      const wx = waypoint.x - this.position.x;
      const wz = waypoint.z - this.position.z;
      const wDist = Math.hypot(wx, wz) || 1;
      this.position.x += (wx / wDist) * speed * dt;
      this.position.z += (wz / wDist) * speed * dt;
      resolveCircleCollisions(this.position, 0.42, this.world.colliders);

      const targetYaw = Math.atan2(wx, wz);
      const diff = Math.atan2(Math.sin(targetYaw - this.group.rotation.y), Math.cos(targetYaw - this.group.rotation.y));
      this.group.rotation.y += diff * Math.min(1, dt * 10);

      animState = speed > 6 ? 'run' : leader.crouching ? 'crouchWalk' : 'walk';
    } else if (leader.crouching) {
      animState = 'crouch';
    }

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.group.position.copy(this.position);
    this.currentAnimState = animState;
    updateCharacterAnimation(this.instance, { state: animState, time: this.animTime, dt });

    if (this.state === 'FOLLOWING' && this.alive && !this.beingCarried && this.voiceTimer <= 0) {
      if (dist > 6.2 || leader.sprinting || this.health < 75) {
        this.voiceTimer = 16 + Math.random() * 12;
        if (Math.random() < 0.45) {
          soundSystem.playVoice('j_no_puedo_correr', 20, 0.95, this.position);
        }
      }
    }
  }
}
