import * as THREE from 'three';
import { modelRegistry } from './core/ModelRegistry.js';
import { soundSystem } from './core/SoundSystem.js';
import { WorldBuilder } from './world/WorldBuilder.js';
import { MazeWorldBuilder } from './world/MazeWorldBuilder.js';
import { SlumWorldBuilder } from './world/SlumWorldBuilder.js';
import { PlayerController } from './game/PlayerController.js';
import { createVillageEnemies, EnemyAgent, lineBlockedByObstacles, spawnDemonReinforcements } from './game/EnemyAI.js';
import { FriendFollower } from './game/FriendFollower.js';
import { CompanionAgent } from './game/CompanionAI.js';
import { updateCharacterAnimation } from './game/AnimationHelper.js';
import { HUDManager } from './game/HUDManager.js';
import { CarIntroScene } from './game/CarIntroScene.js';
import { multiplayer, PLAYABLE_CHARACTERS } from './net/MultiplayerManager.js';
import { RemotePlayer } from './net/RemotePlayer.js';

const container = document.getElementById('game-container');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const victoryScreen = document.getElementById('victory-screen');
const fadeCurtain = document.getElementById('fade-curtain');
const introOverlay = document.getElementById('intro-overlay');
const btnSkipIntro = document.getElementById('btn-skip-intro');
const btnContinueIntro = document.getElementById('btn-continue-intro');
const inventoryModal = document.getElementById('inventory-modal');
const cameraLockHint = document.getElementById('camera-lock-hint');
const loadingStatus = document.getElementById('loading-status');

const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnRestartPause = document.getElementById('btn-restart-pause');
const btnRetry = document.getElementById('btn-retry');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnCloseInv = document.getElementById('btn-close-inv');

class VillagorgonaGame {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0));
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.warn('WebGL context lost, intentando recuperar...');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      console.info('WebGL context restored');
      this.renderer.compile(this.scene, this.camera);
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 118);

    this.qualitySetting = 'auto'; // 'auto' | 'fast' | 'high'
    this.resolvedQuality = 'balanced'; // 'fast' | 'balanced' | 'high'
    this.fpsSampleTime = 0;
    this.fpsSampleFrames = 0;
    this.lowFpsStreak = 0;
    this.npcCullDistSq = 68 * 68;

    this.hud = new HUDManager();
    this.state = 'LOADING'; // 'LOADING' | 'MENU' | 'PLAYING' | 'PAUSED' | 'GAMEOVER' | 'VICTORY'
    this.medsCollected = 0;
    this.medsTotal = 4;
    this.passedSign = false;
    this.companionsJoined = false;
    this.companionsFollow = false;
    this.enteredForest = false;
    this.sawVillage = false;
    this.sawMultipleUgly = false;
    this.saidHungry = false;
    this.askedAboutJuancho = false;
    this.wasWiliamSprinting = false;
    this.seenEnemies = new Set();
    this.spottedMeds = new Set();
    this.elapsedTime = 0;
    this.score = 0;
    this.hordeWaveTimer = 0;
    this.lastWiliamHp = 100;
    this.lastBrayanHp = 100;
    this.wasAlbeiroSprinting = false;
    this.deathTimer = 0;
    this.score = 0;
    this.hordeWaveTimer = 0;
    this.lastWiliamHp = 100;
    this.lastBrayanHp = 100;
    this.wasAlbeiroSprinting = false;
    this.inventoryOpen = false;
    this.thrownRocks = [];
    this.pelletTracers = [];
    this.bloodParticles = [];
    this.remotePlayers = new Map();
    this.netSyncTimer = 0;
    this.worldSyncTimer = 0;
    this.selectedMap = 'rescue';
    this.loadedMapId = 'rescue';
    this.micActive = false;
    this.micRecorder = null;
    this.micStream = null;
    this.lastMicBarkTs = 0;
    this.clock = new THREE.Clock();
    this.pendingAction = null;
    this.bindMultiplayerUI();

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, .modal-card, #mp-lobby-box')) return;
      if ((this.state === 'PLAYING' || this.state === 'INTRO') && !this.inventoryOpen) {
        if (document.pointerLockElement !== document.body) {
          this.requestLock();
          return;
        }
        if (this.state === 'PLAYING') {
          this.useActiveInventorySlot();
        }
      }
    });
    window.addEventListener('click', (e) => {
      if (e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, .modal-card, #mp-lobby-box')) return;
      if ((this.state === 'PLAYING' || this.state === 'INTRO') && !this.inventoryOpen) {
        if (document.pointerLockElement !== document.body) {
          this.requestLock();
        }
      }
    });
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'PLAYING' && !this.inventoryOpen) {
        this.pauseGame();
      }
      this.clock.getDelta();
    });

    btnStart.addEventListener('click', () => this.startGame());
    btnResume.addEventListener('click', () => this.resumeGame());
    btnRestartPause.addEventListener('click', () => this.restartGame());
    btnRetry.addEventListener('click', () => this.restartGame());
    btnPlayAgain.addEventListener('click', () => this.restartGame());
    btnCloseInv?.addEventListener('click', () => this.toggleInventory(false));
    btnSkipIntro?.addEventListener('click', () => this.finishIntro());
    btnContinueIntro?.addEventListener('click', () => this.finishIntro());
    document.getElementById('btn-quality-menu')?.addEventListener('click', () => this.cycleQualitySetting());
    document.getElementById('btn-quality-pause')?.addEventListener('click', () => this.cycleQualitySetting());
    this.applyQualityMode('balanced');
    let lastIntroX = null;
    let lastIntroY = null;
    document.addEventListener('mousemove', (e) => {
      if (this.state !== 'INTRO') {
        lastIntroX = null;
        lastIntroY = null;
        return;
      }
      if (document.pointerLockElement === document.body) {
        this.carIntro?.onMouseMove(e.movementX, e.movementY);
        return;
      }
      let dx = e.movementX || 0;
      let dy = e.movementY || 0;
      if (dx === 0 && dy === 0 && lastIntroX !== null && lastIntroY !== null) {
        dx = e.clientX - lastIntroX;
        dy = e.clientY - lastIntroY;
      }
      lastIntroX = e.clientX;
      lastIntroY = e.clientY;
      this.carIntro?.onMouseMove(THREE.MathUtils.clamp(dx, -40, 40), THREE.MathUtils.clamp(dy, -40, 40));
    });
  }

  async init() {
    btnStart.disabled = true;
    btnStart.textContent = 'CARGANDO...';
    const loadingBarFill = document.getElementById('loading-bar-fill');

    await modelRegistry.preloadAll((done, total, label) => {
      // Reservar 90% para descarga de modelos/animaciones y 10% para construir mapa y shaders
      const pct = Math.min(90, Math.round((done / total) * 90));
      if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
      loadingStatus.textContent = `${label} (${pct}%)`;
    });

    if (loadingBarFill) loadingBarFill.style.width = '94%';
    loadingStatus.textContent = 'Construyendo Villagorgona... (94%)';

    const builder = new WorldBuilder(this.scene);
    this.world = builder.build();

    this.player = new PlayerController(this.scene, this.camera, this.world);
    this.player.canRotateCamera = () => this.state === 'PLAYING' && !this.inventoryOpen;
    this.player.onTransformDog = (dur) => {
      this.hud.showToast(`🧙 ¡La bruja te transformó en perro (${Math.round(dur)}s)! Solo puedes ladrar [T], los monstruos no te atacarán.`, 5.0);
    };
    this.player.onRestoreHuman = () => {
      this.hud.showToast('✨ Se acabó el hechizo: volviste a tu forma humana.', 3.2);
    };
    const { enemies, wifeBoss } = createVillageEnemies(this.scene, this.world);
    this.enemies = enemies;
    this.wifeBoss = wifeBoss;
    this.friend = new FriendFollower(this.scene, this.world);

    this.companions = this.world.companions.map(
      (c, idx) => new CompanionAgent(this.world, c, idx)
    );
    this.wiliam = this.companions.find((c) => c.name === 'Wiliam') ?? null;
    this.carIntro = new CarIntroScene(this.scene, this.camera);

    if (loadingBarFill) loadingBarFill.style.width = '98%';
    loadingStatus.textContent = 'Compilando gráficos... (98%)';
    // Precompilar todos los shaders antes de iniciar para eliminar tirones al entrar a la aldea
    this.renderer.compile(this.scene, this.camera);

    if (loadingBarFill) loadingBarFill.style.width = '100%';
    this.state = 'MENU';
    btnStart.disabled = false;
    btnStart.textContent = 'INICIAR MISIÓN (SOLO)';
    document.getElementById('btn-mp-open')?.classList.remove('hidden');
    loadingStatus.textContent = '¡Listo para jugar! (100%)';

    this.animate();
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  cycleQualitySetting() {
    const order = ['auto', 'fast', 'high'];
    const next = order[(order.indexOf(this.qualitySetting) + 1) % order.length];
    this.qualitySetting = next;
    this.lowFpsStreak = 0;
    this.fpsSampleTime = 0;
    this.fpsSampleFrames = 0;
    this.applyQualityMode(next === 'auto' ? 'balanced' : next);
  }

  applyQualityMode(mode) {
    this.resolvedQuality = mode;
    const dpr = window.devicePixelRatio || 1;
    if (mode === 'fast') {
      this.renderer.setPixelRatio(0.8);
      this.renderer.shadowMap.enabled = false;
      this.camera.far = 96;
      this.npcCullDistSq = 46 * 46;
    } else if (mode === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.camera.far = 140;
      this.npcCullDistSq = 80 * 80;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.camera.far = 118;
      this.npcCullDistSq = 68 * 68;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.camera.updateProjectionMatrix();
    const labelMap = { auto: 'GRÁFICOS: AUTO', fast: 'GRÁFICOS: FLUIDO', high: 'GRÁFICOS: ALTO' };
    const text = labelMap[this.qualitySetting] || 'GRÁFICOS: AUTO';
    const b1 = document.getElementById('btn-quality-menu');
    const b2 = document.getElementById('btn-quality-pause');
    if (b1) b1.textContent = text;
    if (b2) b2.textContent = text;
  }

  updatePointerHint() {
    const show = this.state === 'PLAYING' && !this.inventoryOpen && document.pointerLockElement !== document.body;
    cameraLockHint?.classList.toggle('hidden', !show);
  }

  onPointerLockChange() {
    this.updatePointerHint();
    if (document.pointerLockElement !== document.body && this.state === 'PLAYING' && !this.inventoryOpen) {
      this.pauseGame();
    }
  }

  toggleInventory(force) {
    if (this.state !== 'PLAYING') return;
    const next = typeof force === 'boolean' ? force : !this.inventoryOpen;
    this.inventoryOpen = next;
    inventoryModal?.classList.toggle('hidden', !next);
    if (next) {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.hud.renderInventoryModal({
        player: this.player,
        medsCollected: this.medsCollected,
        medsTotal: this.medsTotal,
        score: this.score,
      });
    } else {
      this.requestLock();
    }
    this.updatePointerHint();
  }

  onKeyDown(e) {
    if (e.repeat) return;

    if (this.state === 'INTRO') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        this.finishIntro();
      }
      return;
    }

    if (e.code === 'KeyI' && this.state === 'PLAYING') {
      this.toggleInventory();
      return;
    }

    if (e.code === 'KeyT' && this.state === 'PLAYING') {
      if (this.player.isDog) {
        this.player.triggerBark();
        this.hud.showToast('🐶 ¡Guau, guau!', 1.5);
        if (multiplayer.isActive) {
          multiplayer.sendRelay('dog_bark', {
            x: +this.player.position.x.toFixed(2),
            y: +this.player.position.y.toFixed(2),
            z: +this.player.position.z.toFixed(2),
          });
        }
      } else {
        this.toggleVoiceChat();
      }
      return;
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.inventoryOpen) {
        this.toggleInventory(false);
        return;
      }
      if (this.state === 'PLAYING') this.pauseGame();
      else if (this.state === 'PAUSED') this.resumeGame();
      return;
    }

    if (this.inventoryOpen) return;

    if (e.code === 'KeyE' && this.state === 'PLAYING' && this.pendingAction) {
      this.pendingAction();
    }

    if (e.code === 'KeyF' && this.state === 'PLAYING') {
      this.throwDistractionRock();
    }

    if (e.code === 'KeyR' && this.state === 'PLAYING') {
      const hasCarryTarget =
        this.player.carryingFriend ||
        this.companions.some((c) => !c.alive && this.player.position.distanceTo(c.position) < 3.4) ||
        (this.friend.state === 'FOLLOWING' && this.player.position.distanceTo(this.friend.position) < 3.4);
      if (hasCarryTarget) {
        this.toggleCarryFriend();
      } else if (this.player.getEquippedItem() === 'shotgun') {
        this.reloadShotgun();
      }
    }

    if (e.code === 'KeyG' && this.state === 'PLAYING') {
      this.setCompanionsFollow(!this.companionsFollow, true);
    }

    if (this.state === 'INTRO') {
      this.carIntro?.update(dt);
    } else if (this.state === 'PLAYING') {
      if (e.code === 'Digit1') this.selectInventorySlot(0, true);
      if (e.code === 'Digit2') this.selectInventorySlot(1, true);
      if (e.code === 'Digit3') this.selectInventorySlot(2, true);
      if (e.code === 'Digit4') this.selectInventorySlot(3, true);
      if (e.code === 'Digit5') this.selectInventorySlot(4, true);
    }
  }

  selectInventorySlot(idx, activate = false) {
    const already = this.player.activeSlot === idx;
    this.player.activeSlot = idx;
    const item = this.player.getEquippedItem();
    if (activate && (((item === 'flashlight' || item === 'shotgun') && already) || item === 'bandages')) {
      this.useActiveInventorySlot();
    }
  }

  useActiveInventorySlot() {
    if (this.inventoryOpen) return;
    const item = this.player.getEquippedItem();
    if (!item) {
      this.hud.showToast('Slot vacío. Presiona I para abrir la mochila y equipar un objeto.', 2.4);
      return;
    }
    if (item === 'flashlight') {
      this.player.flashlightOn = !this.player.flashlightOn;
      this.player.flashlight.intensity = this.player.flashlightOn ? 18 : 0;
    } else if (item === 'rocks') {
      this.throwDistractionRock();
    } else if (item === 'meds') {
      this.hud.showToast(`Llevas ${this.medsCollected}/${this.medsTotal} medicamentos para despertar a Juancho.`, 2.8);
    } else if (item === 'bandages') {
      if (this.player.bandages <= 0) {
        this.hud.showToast('No te quedan vendas.', 2.2);
      } else if (this.player.health >= 100) {
        this.hud.showToast('Tu salud ya está al 100%.', 2.2);
      } else {
        this.player.bandages--;
        this.player.health = Math.min(100, this.player.health + 35);
        soundSystem.playPickup();
        this.hud.showToast('Usaste una venda (+35 salud).', 2.5);
      }
    } else if (item === 'shotgun') {
      this.fireShotgun();
    }
  }

  reloadShotgun() {
    if (!this.player.hasShotgun || this.player.carryingFriend || this.player.dead) return;
    if (this.player.shotgunReloadTimer > 0) return;
    if (this.player.shotgunMag >= this.player.shotgunMagSize) {
      this.hud.showToast('La escopeta ya está llena (5/5).', 2.0);
      return;
    }
    if (this.player.shotgunReserve <= 0) {
      this.hud.showToast('No te quedan cartuchos de reserva.', 2.2);
      return;
    }
    if (this.player.triggerShotgunReload()) {
      soundSystem.playShotgunReload();
      this.hud.showToast('Recargando escopeta...', 1.8);
    }
  }

  fireShotgun() {
    if (!this.player.hasShotgun || this.player.carryingFriend || this.player.dead) return;
    if (this.player.shotgunCooldown > 0 || this.player.shotgunReloadTimer > 0) return;
    if (this.player.shotgunMag <= 0) {
      if (this.player.shotgunReserve > 0) {
        this.reloadShotgun();
      } else {
        this.hud.showToast('Sin cartuchos. Busca cajas rojas de munición en la aldea.', 2.6);
      }
      return;
    }

    this.player.shotgunMag--;
    this.player.triggerShotgunAnim();
    soundSystem.playShotgun();

    // Ruido fuerte del disparo alerta a enemigos cercanos
    const p = this.player.position;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      if (enemy.position.distanceTo(p) < 38) {
        enemy.hearDistraction(p);
      }
    }

    // Impacto en cono frontal (escopeta corto alcance <= 15m) + puntos según zona de impacto
    const camPos = this.camera.position;
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const muzzleOrigin = camPos.clone().addScaledVector(lookDir, 0.75);
    muzzleOrigin.y -= 0.14;
    this.spawnShotgunPellets(muzzleOrigin, lookDir);

    let hits = 0;
    let kills = 0;
    let headshot = false;
    let pointsGained = 0;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const centerPos = new THREE.Vector3(enemy.position.x, enemy.position.y + 1.1, enemy.position.z);
      const toEnemy = centerPos.clone().sub(camPos);
      const dist = toEnemy.length();
      if (dist > 15 || dist < 0.2) continue;
      toEnemy.divideScalar(dist);

      const dot = lookDir.dot(toEnemy);
      if (dot < 0.90) continue;
      if (lineBlockedByObstacles(p.x, p.z, enemy.position.x, enemy.position.z, this.world)) continue;

      // Zona de impacto según altura del rayo donde cruza al enemigo
      const hitY = camPos.y + lookDir.y * dist - enemy.position.y;
      let mult = 1.0;
      let pts = 75;
      if (hitY >= 1.48) {
        mult = 2.0;
        pts = 150;
        headshot = true;
      } else if (hitY < 0.78) {
        mult = 0.65;
        pts = 40;
      }

      const baseDmg = (1 - dist / 17) * 95 + 30;
      const dmg = Math.round(baseDmg * mult);
      const died = enemy.takeDamage(dmg, p);
      if (multiplayer.isActive && !multiplayer.isHost) {
        multiplayer.sendRelay('enemy_hit', { id: enemy.id, dmg, fx: p.x, fz: p.z });
      }
      if (died) pts += 100;
      pointsGained += pts;
      this.score += pts;

      const bloodY = enemy.position.y + THREE.MathUtils.clamp(hitY, 0.5, 1.75);
      this.spawnBloodBurst(new THREE.Vector3(enemy.position.x, bloodY, enemy.position.z));
      hits++;
      if (died) kills++;
    }

    if (multiplayer.isActive) {
      multiplayer.sendRelay('fire_shotgun', {
        ox: muzzleOrigin.x, oy: muzzleOrigin.y, oz: muzzleOrigin.z,
        dx: lookDir.x, dy: lookDir.y, dz: lookDir.z,
      });
    }

    if (headshot) {
      this.hud.showToast(`🎯 ¡TIRO EN LA CABEZA! +${pointsGained} pts`, 2.2);
    } else if (kills > 0) {
      this.hud.showToast(`¡Eliminaste a ${kills} enemigo${kills > 1 ? 's' : ''}! +${pointsGained} pts`, 2.0);
    } else if (hits > 0) {
      this.hud.showToast(`¡Impacto! +${pointsGained} pts`, 1.5);
    }
  }

  spawnShotgunPellets(origin, dir, count = 10) {
    const pelletGeo = new THREE.BoxGeometry(0.025, 0.025, 0.42);
    const pelletMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(pelletGeo, pelletMat);
      const spreadDir = dir.clone();
      spreadDir.x += (Math.random() - 0.5) * 0.16;
      spreadDir.y += (Math.random() - 0.5) * 0.12;
      spreadDir.z += (Math.random() - 0.5) * 0.16;
      spreadDir.normalize();
      m.position.copy(origin);
      m.lookAt(origin.clone().add(spreadDir));
      this.scene.add(m);
      this.pelletTracers.push({
        mesh: m,
        vx: spreadDir.x * 56,
        vy: spreadDir.y * 56,
        vz: spreadDir.z * 56,
        ttl: 0.17 + Math.random() * 0.05,
      });
    }
  }

  spawnBloodBurst(pos, count = 14) {
    const dropGeo = new THREE.SphereGeometry(0.048, 5, 5);
    const dropMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.copy(pos);
      this.scene.add(m);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.6;
      this.bloodParticles.push({
        mesh: m,
        vx: Math.cos(angle) * spd,
        vy: 1.5 + Math.random() * 3.0,
        vz: Math.sin(angle) * spd,
        ttl: 0.65 + Math.random() * 0.35,
      });
    }
  }

  setCompanionsFollow(follow, notify = false) {
    this.companionsFollow = follow;
    for (const c of this.companions) {
      c.setMode(follow ? 'FOLLOW' : 'WAIT');
    }
    if (notify) {
      this.hud.showToast(
        follow
          ? 'Brayan, Wiliam y Albeiro te siguen (C sigilo, Shift correr).'
          : 'Brayan, Wiliam y Albeiro se quedan esperando aquí.',
        3.0
      );
    }
  }

  throwDistractionRock() {
    if (this.player.rocks <= 0) {
      this.hud.showToast('No tienes piedras. Recoge piedras del suelo con E.', 2.5);
      return;
    }
    const throwDur = this.player.triggerThrow();
    if (!throwDur) return;

    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 })
    );
    rock.castShadow = true;
    rock.position.copy(this.player.getRightHandWorldPosition());
    this.scene.add(rock);

    const yaw = this.player.yaw;
    const pitch = this.player.pitch;
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);

    this.thrownRocks.push({
      mesh: rock,
      owner: this.player,
      vx: dirX * 15.0,
      vy: 4.5 - Math.sin(pitch) * 9.0,
      vz: dirZ * 15.0,
      released: false,
      releaseTimer: throwDur * 0.58,
      landed: false,
      ttl: 4.0,
    });
  }

  throwCompanionRock(companion, targetEnemy) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 })
    );
    rock.castShadow = true;
    rock.position.set(companion.position.x, companion.position.y + 1.35, companion.position.z);
    this.scene.add(rock);

    this.thrownRocks.push({
      mesh: rock,
      owner: companion,
      targetEnemy,
      vx: 0,
      vy: 0,
      vz: 0,
      released: false,
      releaseTimer: 0.42,
      landed: false,
      ttl: 1.0,
    });
  }

  toggleCarryFriend() {
    if (this.player.carryingFriend) {
      // Soltar a quien estemos cargando (Juancho o un compañero caído)
      this.player.carryingFriend = false;
      const dropX = this.player.position.x - Math.sin(this.player.yaw) * 1.2;
      const dropZ = this.player.position.z - Math.cos(this.player.yaw) * 1.2;
      if (this.carriedEntity) {
        this.carriedEntity.beingCarried = false;
        this.carriedEntity.position.set(dropX, this.player.position.y, dropZ);
        this.carriedEntity.group.rotation.y = this.player.yaw;
        this.hud.showToast(`Dejaste a ${this.carriedEntity.name ?? 'Juancho'} en el suelo.`, 2.5);
        this.carriedEntity = null;
      }
      return;
    }

    // 1. Revisar si hay algún compañero muerto cerca para cargarlo
    for (const c of this.companions) {
      if (c.alive) continue;
      if (this.player.position.distanceTo(c.position) < 3.4) {
        this.player.carryingFriend = true;
        this.player.crouching = false;
        c.beingCarried = true;
        this.carriedEntity = c;
        this.hud.showToast(`Cargas a ${c.name} en brazos. Presiona R para dejarlo.`, 3.5);
        return;
      }
    }

    // 2. Revisar si Juancho está despierto cerca para cargarlo
    if (this.friend.state === 'FOLLOWING' && this.player.position.distanceTo(this.friend.position) < 3.4) {
      this.player.carryingFriend = true;
      this.player.crouching = false;
      this.friend.beingCarried = true;
      this.carriedEntity = this.friend;
      this.hud.showToast('¡Cargas a Juancho en brazos! Corre hacia la carretera (R para bajarlo).', 3.5);
    }
  }

  requestLock() {
    try {
      const p = document.body.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  fadeTransition(midAction, durationMs = 550) {
    if (this._fading) return;
    this._fading = true;
    fadeCurtain?.classList.add('active');
    setTimeout(() => {
      try {
        midAction();
      } finally {
        fadeCurtain?.classList.remove('active');
        setTimeout(() => {
          this._fading = false;
        }, durationMs);
      }
    }, durationMs);
  }

  startGame() {
    soundSystem.ensureContext();
    soundSystem.ensureShotgunBuffer();
    this.requestLock();
    if (this.selectedMap === 'maze' || this.selectedMap === 'slum') {
      const targetMap = this.selectedMap;
      this.fadeTransition(() => {
        startScreen.classList.add('hidden');
        introOverlay?.classList.add('hidden');
        soundSystem.startAmbience();
        this.loadMapLevel(targetMap, Date.now() & 0xfffffff);
        this.resetMission();
        this.state = 'PLAYING';
        document.activeElement?.blur?.();
        this.hud.setPlayingVisible(true);
        this.updatePointerHint();
        this.setCompanionsFollow(true, false);
        this.hud.showToast(
          `${targetMap === 'slum' ? 'Nivel 3: Barrio Maldito' : 'Nivel 2: Laberinto Nocturno'}. Busca la Pala y el Encendedor para quemar los 4 huesos malditos.`,
          6.5
        );
      });
      return;
    }
    this.fadeTransition(() => {
      startScreen.classList.add('hidden');
      this.resetMission();
      this.state = 'INTRO';
      this.hud.setPlayingVisible(false);
      btnSkipIntro?.classList.remove('hidden');
      btnContinueIntro?.classList.add('hidden');
      introOverlay?.classList.remove('hidden');
      this.carIntro?.start();
      soundSystem.playIntroVoice(() => {
        if (this.state !== 'INTRO') return;
        btnSkipIntro?.classList.add('hidden');
        btnContinueIntro?.classList.remove('hidden');
        if (document.pointerLockElement) document.exitPointerLock?.();
      });
    });
  }

  finishIntro() {
    if (this.state !== 'INTRO' || this._fading) return;
    soundSystem.stopIntroVoice();
    this.fadeTransition(() => {
      this.carIntro?.stop();
      introOverlay?.classList.add('hidden');
      soundSystem.startAmbience();
      this.resetMission();
      this.state = 'PLAYING';
      document.activeElement?.blur?.();
      this.hud.setPlayingVisible(true);
      this.requestLock();
      this.updatePointerHint();
      this.hud.showToast(
        'Sebas, llegaron en carro con Brayan, Wiliam y Albeiro. Explora los caminos del bosque hacia Villagorgona.',
        6.0
      );
    });
  }

  pauseGame() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    pauseScreen.classList.remove('hidden');
    this.updatePointerHint();
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    pauseScreen.classList.add('hidden');
    this.state = 'PLAYING';
    this.requestLock();
    this.updatePointerHint();
  }

  restartGame() {
    pauseScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    victoryScreen.classList.add('hidden');
    this.resetMission();
    this.state = 'PLAYING';
    this.hud.setPlayingVisible(true);
    this.requestLock();
    this.updatePointerHint();
    this.hud.showToast('Misión reiniciada. Usa C para agacharte y los arbustos para ocultarte.', 4.5);
  }

  bindMultiplayerUI() {
    const btnOpen = document.getElementById('btn-mp-open');
    const lobbyBox = document.getElementById('mp-lobby-box');
    const joinCreate = document.getElementById('mp-join-create');
    const roomView = document.getElementById('mp-room-view');
    const btnBack = document.getElementById('btn-mp-back');
    const btnCreate = document.getElementById('btn-mp-create');
    const btnJoin = document.getElementById('btn-mp-join');
    const btnCopy = document.getElementById('btn-mp-copy');
    const btnMpStart = document.getElementById('btn-mp-start');
    const btnLeave = document.getElementById('btn-mp-leave');
    const nameInput = document.getElementById('mp-name-input');
    const codeInput = document.getElementById('mp-code-input');
    const errEl = document.getElementById('mp-error');
    const briefEl = document.querySelector('#start-screen .mission-brief');
    const mapCards = document.querySelectorAll('#map-selector .map-card');

    mapCards.forEach((card) => {
      card.addEventListener('click', () => {
        const mapId = ['maze', 'slum'].includes(card.dataset.map) ? card.dataset.map : 'rescue';
        if (multiplayer.isActive) {
          if (multiplayer.isHost) multiplayer.selectMap(mapId);
          return;
        }
        this.selectedMap = mapId;
        mapCards.forEach((c) => c.classList.toggle('active', c === card));
      });
    });

    const showErr = (msg) => {
      if (!errEl) return;
      errEl.textContent = msg || '';
      errEl.classList.toggle('hidden', !msg);
    };

    btnOpen?.addEventListener('click', () => {
      lobbyBox?.classList.remove('hidden');
      btnOpen.classList.add('hidden');
      btnStart.classList.add('hidden');
      briefEl?.classList.add('hidden');
      showErr('');
    });

    btnBack?.addEventListener('click', () => {
      lobbyBox?.classList.add('hidden');
      btnOpen?.classList.remove('hidden');
      btnStart.classList.remove('hidden');
      briefEl?.classList.remove('hidden');
      showErr('');
    });

    btnCreate?.addEventListener('click', () => {
      showErr('');
      multiplayer.createRoom(nameInput?.value.trim() || 'Anfitrión', 'Sebas', this.selectedMap);
    });

    btnJoin?.addEventListener('click', () => {
      showErr('');
      multiplayer.joinRoom(codeInput?.value || '', nameInput?.value.trim() || 'Jugador');
    });

    btnCopy?.addEventListener('click', () => {
      const code = multiplayer.room?.code;
      if (!code) return;
      navigator.clipboard?.writeText(code).catch(() => {});
      btnCopy.textContent = '¡COPIADO!';
      setTimeout(() => { btnCopy.textContent = 'COPIAR'; }, 1400);
    });

    btnMpStart?.addEventListener('click', () => multiplayer.startGame());
    btnLeave?.addEventListener('click', () => {
      multiplayer.leaveRoom();
      roomView?.classList.add('hidden');
      joinCreate?.classList.remove('hidden');
      showErr('');
    });

    multiplayer.on('room_error', (msg) => showErr(msg));
    multiplayer.on('room_update', (room) => this.renderMpRoom(room));
    multiplayer.on('game_started', () => this.startMultiplayerGame());

    multiplayer.on('net:player_state', ({ from, data }) => {
      const rp = this.remotePlayers.get(from);
      if (rp) rp.applyNetState(data);
    });

    multiplayer.on('net:fire_shotgun', ({ data }) => {
      if (!data) return;
      const origin = new THREE.Vector3(data.ox, data.oy, data.oz);
      const dir = new THREE.Vector3(data.dx, data.dy, data.dz);
      this.spawnShotgunPellets(origin, dir, 6);
      soundSystem.playSfx('shotgun_fire', 0.65, 0.16, origin);
    });

    multiplayer.on('net:enemy_hit', ({ data }) => {
      if (!multiplayer.isHost || !data) return;
      const enemy = this.enemies.find((e) => e.id === data.id);
      if (enemy && !enemy.dead) {
        enemy.takeDamage(data.dmg || 45, new THREE.Vector3(data.fx || 0, 0, data.fz || 0));
      }
    });

    multiplayer.on('net:collect_med', ({ data }) => {
      const med = this.world?.medicineSpots?.find((m) => m.id === data?.id);
      if (med && !med.collected) {
        med.collected = true;
        med.mesh.visible = false;
        this.medsCollected++;
        soundSystem.playPickup();
        this.hud.showToast(`Un compañero recogió ${med.name} (${this.medsCollected}/${this.medsTotal}).`, 3.0);
      }
    });

    multiplayer.on('net:wake_juancho', () => {
      if (this.friend.state === 'SEDATED') {
        this.triggerJuanchoHorde();
      }
    });

    multiplayer.on('net:world_state', ({ data }) => {
      if (!multiplayer.isHost && data) this.applyHostWorldState(data);
    });
    multiplayer.on('net:enemy_hit_player', ({ data }) => {
      if (!data || data.targetId !== multiplayer.selfId || this.state !== 'PLAYING') return;
      if (this.player.takeDamage(data.dmg || 20)) {
        if (data.boss) this.hud.showToast('¡Diana te golpeó! ¡Aléjate y busca cobertura!', 2.5);
      }
    });

    multiplayer.on('net:dog_bark', ({ from, data }) => {
      const rp = this.remotePlayers.get(from);
      const pos = rp?.position || (data ? new THREE.Vector3(data.x, data.y, data.z) : null);
      soundSystem.playDogBark(pos);
      if (rp?.speakSprite) {
        rp.speakSprite.visible = true;
        setTimeout(() => { if (rp.speakSprite) rp.speakSprite.visible = false; }, 900);
      }
    });

    multiplayer.on('net:voice_audio', ({ from, data }) => {
      const rp = this.remotePlayers.get(from);
      if (rp?.isDog) {
        soundSystem.playDogBark(rp.position);
        return;
      }
      if (!data?.audio) return;
      try {
        const audio = new Audio(data.audio);
        audio.volume = 0.85;
        audio.play().catch(() => {});
        if (rp?.speakSprite) {
          rp.speakSprite.visible = true;
          setTimeout(() => { if (rp.speakSprite) rp.speakSprite.visible = false; }, 600);
        }
      } catch {}
    });
  }

  async toggleVoiceChat() {
    if (this.micActive) {
      this.micActive = false;
      try { this.micRecorder?.stop(); } catch {}
      this.micStream?.getTracks()?.forEach((t) => t.stop());
      this.micRecorder = null;
      this.micStream = null;
      this.hud.showToast('🎙️ Micrófono desactivado.', 2.0);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.hud.showToast('Tu navegador no soporta micrófono.', 2.5);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micStream = stream;
      this.micActive = true;
      const recorder = new MediaRecorder(stream);
      this.micRecorder = recorder;
      recorder.ondataavailable = (ev) => {
        if (!ev.data || ev.data.size < 120 || !this.micActive) return;
        if (this.player.isDog) {
          const now = performance.now();
          if (now - this.lastMicBarkTs > 1200) {
            this.lastMicBarkTs = now;
            this.player.triggerBark();
            if (multiplayer.isActive) {
              multiplayer.sendRelay('dog_bark', {
                x: +this.player.position.x.toFixed(2),
                y: +this.player.position.y.toFixed(2),
                z: +this.player.position.z.toFixed(2),
              });
            }
          }
          return;
        }
        if (!multiplayer.isActive) return;
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string' && !this.player.isDog) {
            multiplayer.sendRelay('voice_audio', { audio: reader.result });
          }
        };
        reader.readAsDataURL(ev.data);
      };
      recorder.start(350);
      this.hud.showToast('🎙️ Micrófono activado (presiona T para silenciar).', 2.8);
    } catch {
      this.hud.showToast('No se pudo acceder al micrófono.', 2.5);
    }
  }

  renderMpRoom(room) {
    const joinCreate = document.getElementById('mp-join-create');
    const roomView = document.getElementById('mp-room-view');
    const codeBadge = document.getElementById('mp-room-code');
    const grid = document.getElementById('mp-char-grid');
    const btnMpStart = document.getElementById('btn-mp-start');
    const waitNote = document.getElementById('mp-wait-note');

    if (!room) {
      roomView?.classList.add('hidden');
      joinCreate?.classList.remove('hidden');
      return;
    }

    joinCreate?.classList.add('hidden');
    roomView?.classList.remove('hidden');
    if (codeBadge) codeBadge.textContent = room.code;
    if (btnMpStart) btnMpStart.classList.toggle('hidden', !multiplayer.isHost);
    if (waitNote) waitNote.classList.toggle('hidden', multiplayer.isHost);

    const activeMap = room.mapId || 'rescue';
    this.selectedMap = activeMap;
    document.querySelectorAll('#map-selector .map-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.map === activeMap);
    });

    if (!grid) return;
    grid.innerHTML = '';
    for (const ch of PLAYABLE_CHARACTERS) {
      const owner = room.players.find((p) => p.character === ch.id);
      const isMine = owner?.id === multiplayer.selfId;
      const isTaken = Boolean(owner && !isMine);

      const card = document.createElement('div');
      card.className = `mp-char-card${isMine ? ' mine' : ''}${isTaken ? ' taken' : ''}`;
      card.innerHTML = `
        <div class="mp-char-name">${ch.id}</div>
        <div class="mp-char-role">${ch.role}</div>
        <div class="mp-char-owner">${
          isMine ? `★ Tú (${owner.name})` : isTaken ? `👤 ${owner.name}` : '🤖 Bot IA'
        }</div>
      `;
      if (!isTaken && !isMine) {
        card.addEventListener('click', () => multiplayer.selectCharacter(ch.id));
      }
      grid.appendChild(card);
    }
  }

  loadMapLevel(mapId, seed = 12345) {
    if (mapId === this.loadedMapId && mapId === 'rescue') return;

    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }

    const builder =
      mapId === 'slum'
        ? new SlumWorldBuilder(this.scene, seed)
        : mapId === 'maze'
        ? new MazeWorldBuilder(this.scene, seed)
        : new WorldBuilder(this.scene);
    this.world = builder.build();
    this.loadedMapId = mapId;

    // Reutilizar el PlayerController existente (evita duplicar listeners KeyL/KeyV/KeyC en window)
    this.player.world = this.world;
    this.scene.add(this.camera, this.player.group, this.player.flashlight, this.player.flashlightTarget);
    this.friend = new FriendFollower(this.scene, this.world);

    if (mapId === 'maze' || mapId === 'slum') {
      const sebasSpawn = this.world.spawnPositions?.Sebas;
      if (sebasSpawn) {
        this.player.spawnX = sebasSpawn.x;
        this.player.spawnZ = sebasSpawn.z;
        this.player.spawnRotY = sebasSpawn.rotY ?? 0;
      }
      this.friend.state = 'EXTRACTED';
      this.friend.group.visible = false;
      this.friend.matMesh.visible = false;

      const warriorKeys = ['warrior1', 'warrior2', 'warrior3', 'warriorDemon'];
      this.enemies = (this.world.enemyPatrols || []).map(
        (p, idx) => {
          const isBossWitch = idx === 0;
          const enemy = new EnemyAgent(this.scene, this.world, {
            id: p.id,
            isBoss: isBossWitch,
            modelKey: isBossWitch ? 'witch' : warriorKeys[idx % warriorKeys.length],
            patrolPoints: p.points,
            speed: isBossWitch ? 2.8 : 2.5 + (idx % 3) * 0.2,
            chaseSpeed: isBossWitch ? 6.1 : 5.8,
            damage: isBossWitch ? 26 : 22,
          });
          if (isBossWitch) {
            enemy.immortal = true;
            enemy.onImmortalHit = () => {
              this.hud.showToast('🛡️ ¡La Bruja es inmortal! Quema primero los 4 huesos malditos.', 3.2);
            };
            enemy.onDeath = (deadWitch) => {
              this.spawnWitchTotem(deadWitch.position);
            };
          }
          return enemy;
        }
      );
      this.wifeBoss = this.enemies[0] ?? null;
    } else {
      const { enemies, wifeBoss } = createVillageEnemies(this.scene, this.world);
      this.enemies = enemies;
      this.wifeBoss = wifeBoss;
    }

    this.companions = this.world.companions.map(
      (c, idx) => new CompanionAgent(this.world, c, idx)
    );
    this.wiliam = this.companions.find((c) => c.name === 'Wiliam') ?? null;
    this.renderer.compile(this.scene, this.camera);
  }

  startMultiplayerGame() {
    soundSystem.ensureContext();
    soundSystem.ensureShotgunBuffer();
    this.fadeTransition(() => {
      startScreen.classList.add('hidden');
      introOverlay?.classList.add('hidden');
      soundSystem.startAmbience();
      const mapId = multiplayer.room?.mapId || 'rescue';
      const seed = multiplayer.room?.mazeSeed || 12345;
      this.loadMapLevel(mapId, seed);
      this.setupMultiplayerActors();
      this.resetMission();
      if (mapId === 'maze' || mapId === 'slum') this.setCompanionsFollow(true, false);
      this.state = 'PLAYING';
      document.activeElement?.blur?.();
      this.hud.setPlayingVisible(true);
      this.requestLock();
      this.updatePointerHint();
      const myChar = multiplayer.getSelfCharacter();
      const botNames = multiplayer.getBotCharacterIds();
      const mapLabel = mapId === 'slum' ? 'Nivel 3: Barrio Maldito' : mapId === 'maze' ? 'Nivel 2: Laberinto' : 'Nivel 1: Rescate';
      this.hud.showToast(
        `Sala ${multiplayer.room.code} (${mapLabel}): Juegas como ${myChar}. ${
          botNames.length ? `Bots IA: ${botNames.join(', ')}.` : '¡Equipo completo!'
        }`,
        5.5
      );
    });
  }

  setupMultiplayerActors() {
    for (const rp of this.remotePlayers.values()) rp.dispose();
    this.remotePlayers.clear();

    const myCharId = multiplayer.getSelfCharacter();
    const myDef = PLAYABLE_CHARACTERS.find((c) => c.id === myCharId) || PLAYABLE_CHARACTERS[0];
    const customSpawn = this.world?.spawnPositions?.[myCharId];
    this.player.setCharacter(
      myDef.id,
      myDef.modelKey,
      customSpawn?.x ?? myDef.x,
      customSpawn?.z ?? myDef.z,
      customSpawn?.rotY ?? myDef.rotY
    );

    // Ocultar y filtrar bots para personajes que ahora son controlados por humanos
    const botIds = new Set(multiplayer.getBotCharacterIds());
    for (const comp of this.companions) {
      const keep = botIds.has(comp.name);
      comp.group.visible = keep;
      if (!keep) comp.flashlight.intensity = 0;
    }
    this.companions = this.companions.filter((c) => botIds.has(c.name));

    // Si nadie eligió a Sebas, crear un bot de IA para Sebas
    if (botIds.has('Sebas') && !this.companions.some((c) => c.name === 'Sebas')) {
      const sebasInst = modelRegistry.spawn('player');
      sebasInst.group.position.set(0, 0, 281.5);
      this.scene.add(sebasInst.group);
      this.companions.push(new CompanionAgent(this.world, {
        name: 'Sebas',
        modelKey: 'player',
        x: 0,
        z: 281.5,
        rotY: 0,
        line: 'Sebas: "¡Cubran los flancos!"',
        instance: sebasInst,
      }, this.companions.length));
    }
    this.wiliam = this.companions.find((c) => c.name === 'Wiliam') ?? null;

    // Crear avatares remotos para los demás jugadores humanos
    for (const peer of multiplayer.getRemotePlayers()) {
      this.remotePlayers.set(peer.id, new RemotePlayer(this.scene, peer));
    }
  }

  triggerJuanchoHorde() {
    this.friend.wakeUp();
    this.world.exitBeacon.visible = true;
    soundSystem.playRescue();
    soundSystem.playRescueAction();
    soundSystem.playDemonRoar(0.5);
    for (const enemy of this.enemies) {
      if (!enemy.isBoss) enemy.transformToDemon();
    }
    if (!multiplayer.isActive || multiplayer.isHost) {
      const look = new THREE.Vector3();
      this.camera.getWorldDirection(look);
      const wave = spawnDemonReinforcements(this.scene, this.world, this.player.position, look, 8);
      this.enemies.push(...wave);
      setTimeout(() => {
        if (this.state === 'PLAYING' && this.friend.state === 'FOLLOWING') {
          const l2 = new THREE.Vector3();
          this.camera.getWorldDirection(l2);
          const wave2 = spawnDemonReinforcements(this.scene, this.world, this.player.position, l2, 8);
          this.enemies.push(...wave2);
        }
      }, 1200);
      this.hordeWaveTimer = 10;
    }
    for (const sh of this.world.shellPickups) {
      if (sh.isHordeDrop) {
        sh.collected = false;
        sh.mesh.visible = true;
      }
    }
    for (const comp of this.companions) {
      if (comp.alive) comp.combatMode = true;
    }
    this.wifeBoss.triggerFuryAlert(this.player.position);
    this.hud.showToast('¡Juancho despertó! ¡Protejan a Juancho de las hordas hasta el carro!', 6.0);
  }

  syncMultiplayer(dt) {
    if (!multiplayer.isActive) return;

    this.netSyncTimer -= dt;
    if (this.netSyncTimer <= 0) {
      this.netSyncTimer = 0.05;
      multiplayer.sendRelay('player_state', {
        x: +this.player.position.x.toFixed(2),
        y: +this.player.position.y.toFixed(2),
        z: +this.player.position.z.toFixed(2),
        yaw: +this.player.group.rotation.y.toFixed(3),
        hp: Math.round(this.player.health),
        alive: !this.player.dead,
        crouch: this.player.crouching,
        sprint: this.player.sprinting,
        flash: this.player.flashlightOn,
        carry: this.player.carryingFriend,
        anim: this.player.currentAnimState || 'idle',
        gun: Boolean(this.player.hasShotgun && this.player.getEquippedItem() === 'shotgun'),
        dog: Boolean(this.player.isDog),
      });
    }

    if (multiplayer.isHost) {
      this.worldSyncTimer -= dt;
      if (this.worldSyncTimer <= 0) {
        this.worldSyncTimer = 0.075;
        multiplayer.sendRelay('world_state', {
          meds: this.world.medicineSpots.filter((m) => m.collected).map((m) => m.id),
          bots: this.companions.map((c) => ({
            n: c.name,
            x: +c.position.x.toFixed(2),
            y: +c.position.y.toFixed(2),
            z: +c.position.z.toFixed(2),
            yaw: +c.yaw.toFixed(3),
            hp: Math.round(c.health),
            alive: c.alive,
            combat: c.combatMode,
            flash: c.flashlightOn,
            anim: c.currentAnimState || 'idle',
          })),
          friend: {
            x: +this.friend.position.x.toFixed(2),
            y: +this.friend.position.y.toFixed(2),
            z: +this.friend.position.z.toFixed(2),
            yaw: +this.friend.group.rotation.y.toFixed(3),
            st: this.friend.state,
            hp: Math.round(this.friend.health),
            alive: this.friend.alive,
            anim: this.friend.currentAnimState || 'idle',
          },
          enemies: this.enemies.map((e) => ({
            id: e.id,
            x: +e.position.x.toFixed(2),
            y: +e.position.y.toFixed(2),
            z: +e.position.z.toFixed(2),
            yaw: +e.yaw.toFixed(3),
            hp: Math.round(e.hp),
            dead: e.dead,
            st: e.state,
            demon: e.isTransformed,
            boss: e.isBoss,
            stun: e.stunTimer > 0,
            anim: e.currentAnimState || 'idle',
            aseq: e.actionSeq || 0,
          })),
        });
      }
    }
  }

  applyHostWorldState(state) {
    if (Array.isArray(state.meds)) {
      let count = 0;
      for (const m of this.world.medicineSpots) {
        if (state.meds.includes(m.id)) {
          m.collected = true;
          m.mesh.visible = false;
          count++;
        }
      }
      this.medsCollected = count;
    }

    if (Array.isArray(state.bots)) {
      for (const b of state.bots) {
        const comp = this.companions.find((c) => c.name === b.n);
        if (!comp) continue;
        if (!comp.netTargetPos) comp.netTargetPos = new THREE.Vector3(b.x, b.y, b.z);
        else comp.netTargetPos.set(b.x, b.y, b.z);
        comp.netTargetYaw = b.yaw;
        if (comp.position.distanceToSquared(comp.netTargetPos) > 64) {
          comp.position.copy(comp.netTargetPos);
          comp.yaw = b.yaw;
          comp.group.position.copy(comp.position);
          comp.group.rotation.y = comp.yaw;
        }
        comp.health = b.hp;
        comp.alive = b.alive;
        comp.combatMode = b.combat;
        comp.flashlightOn = b.flash;
        comp.currentAnimState = b.anim || 'idle';
        if (comp.gunMesh) comp.gunMesh.visible = b.combat && b.alive;
      }
    }

    if (state.friend) {
      const f = state.friend;
      if (!this.friend.netTargetPos) this.friend.netTargetPos = new THREE.Vector3(f.x, f.y, f.z);
      else this.friend.netTargetPos.set(f.x, f.y, f.z);
      this.friend.netTargetYaw = f.yaw;
      if (this.friend.position.distanceToSquared(this.friend.netTargetPos) > 64) {
        this.friend.position.copy(this.friend.netTargetPos);
        this.friend.group.position.copy(this.friend.position);
        this.friend.group.rotation.y = f.yaw;
      }
      this.friend.state = f.st;
      if (this.friend.matMesh) this.friend.matMesh.visible = f.st === 'SEDATED';
      this.friend.health = f.hp;
      this.friend.alive = f.alive;
      this.friend.currentAnimState = f.anim || 'idle';
    }

    if (Array.isArray(state.enemies)) {
      for (const ed of state.enemies) {
        let enemy = this.enemies.find((e) => e.id === ed.id);
        if (!enemy && !ed.boss) {
          enemy = new EnemyAgent(this.scene, this.world, {
            id: ed.id,
            isBoss: false,
            modelKey: ed.demon ? 'warriorDemon' : 'warrior1',
            patrolPoints: [[ed.x, ed.z]],
            speed: 2.9,
            chaseSpeed: 6.2,
            damage: 22,
          });
          enemy.isTransformed = Boolean(ed.demon);
          enemy.isReinforcement = true;
          this.enemies.push(enemy);
        }
        if (!enemy) continue;
        if (ed.demon && !enemy.isTransformed && !enemy.isBoss) {
          enemy.transformToDemon();
        }
        if (!enemy.netTargetPos) enemy.netTargetPos = new THREE.Vector3(ed.x, ed.y, ed.z);
        else enemy.netTargetPos.set(ed.x, ed.y, ed.z);
        enemy.netTargetYaw = ed.yaw;
        if (enemy.position.distanceToSquared(enemy.netTargetPos) > 100) {
          enemy.position.copy(enemy.netTargetPos);
          enemy.yaw = ed.yaw;
          enemy.group.position.copy(enemy.position);
          enemy.group.rotation.y = enemy.yaw;
        }
        enemy.hp = ed.hp;
        enemy.dead = ed.dead;
        enemy.state = ed.st;
        enemy.stunTimer = ed.stun ? 0.5 : 0;
        enemy.currentAnimState = ed.anim || 'idle';
        if (typeof ed.aseq === 'number') enemy.actionSeq = ed.aseq;
        enemy.updateIndicators();
        if (enemy.hpBarGroup) {
          if (enemy.dead || enemy.hp >= enemy.maxHp) {
            enemy.hpBarGroup.visible = false;
          } else {
            const pct = Math.max(0.02, enemy.hp / enemy.maxHp);
            enemy.hpBarGroup.visible = true;
            enemy.hpBarFill.scale.x = pct;
            enemy.hpBarFill.position.x = -(1 - pct) * 0.455;
            enemy.hpBarFill.material.color.setHex(pct > 0.55 ? 0x22c55e : pct > 0.28 ? 0xfacc15 : 0xef4444);
          }
        }
        if (enemy.starsGroup) enemy.starsGroup.visible = Boolean(ed.stun) && !ed.dead;
      }
    }
  }

  resetMission() {
    this.medsCollected = 0;
    this.passedSign = false;
    this.companionsJoined = false;
    this.companionsFollow = false;
    this.enteredForest = false;
    this.sawVillage = false;
    this.sawMultipleUgly = false;
    this.saidHungry = false;
    this.askedAboutJuancho = false;
    this.wasWiliamSprinting = false;
    this.seenEnemies.clear();
    this.spottedMeds.clear();
    this.elapsedTime = 0;
    this.score = 0;
    this.hordeWaveTimer = 0;
    this.lastWiliamHp = 100;
    this.lastBrayanHp = 100;
    this.wasAlbeiroSprinting = false;

    for (const r of this.thrownRocks) {
      this.scene.remove(r.mesh);
    }
    this.thrownRocks = [];
    for (const pt of this.pelletTracers) {
      this.scene.remove(pt.mesh);
    }
    this.pelletTracers = [];
    for (const bp of this.bloodParticles) {
      this.scene.remove(bp.mesh);
    }
    this.bloodParticles = [];
    this.deathTimer = 0;
    this.carriedEntity = null;

    this.enemies = this.enemies.filter((e) => {
      if (e.isReinforcement) {
        this.scene.remove(e.group);
        return false;
      }
      return true;
    });

    this.player.reset();
    this.hud.resetFog();
    this.friend.reset();
    for (const c of this.companions) c.reset();
    for (const e of this.enemies) e.reset();

    for (const m of this.world.medicineSpots) {
      m.collected = false;
      m.mesh.userData.collected = false;
      m.mesh.visible = true;
    }
    this.world.hasShovel = false;
    this.world.hasLighter = false;
    this.world.hasTotem = false;
    if (this.world.shovelPickup) {
      this.world.shovelPickup.collected = false;
      this.world.shovelPickup.mesh.userData.collected = false;
      this.world.shovelPickup.mesh.visible = true;
    }
    if (this.world.lighterPickup) {
      this.world.lighterPickup.collected = false;
      this.world.lighterPickup.mesh.userData.collected = false;
      this.world.lighterPickup.mesh.visible = true;
    }
    if (this.world.witchTotem) {
      this.scene.remove(this.world.witchTotem.mesh);
      this.world.witchTotem = null;
    }
    for (const r of this.world.rockPickups) {
      r.collected = false;
      r.mesh.userData.collected = false;
      r.mesh.visible = true;
    }
    if (this.world.shotgunPickup) {
      this.world.shotgunPickup.collected = false;
      this.world.shotgunPickup.mesh.visible = true;
    }
    for (const sh of this.world.shellPickups) {
      sh.collected = Boolean(sh.isHordeDrop);
      sh.mesh.visible = !sh.isHordeDrop;
    }
    this.world.exitBeacon.visible = false;
  }

  spawnWitchTotem(pos) {
    if (!this.world || this.world.witchTotem) return;
    const totemGroup = new THREE.Group();
    totemGroup.position.set(pos.x, 0.35, pos.z);

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xd946ef,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.42, 10), glowMat);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), glowMat);
    head.position.y = 0.28;
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 12), glowMat);
    hatBrim.position.y = 0.36;
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 12), glowMat);
    hatCone.position.y = 0.49;
    const light = new THREE.PointLight(0xf0abfc, 12, 14, 1.4);
    light.position.y = 0.4;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.52, 18),
      new THREE.MeshBasicMaterial({ color: 0xf0abfc, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.32;

    totemGroup.add(body, head, hatBrim, hatCone, light, ring);
    this.scene.add(totemGroup);
    this.world.witchTotem = { x: pos.x, z: pos.z, collected: false, mesh: totemGroup };
    soundSystem.playRescue();
    this.hud.showToast('✨ ¡La Bruja se transformó en su Tótem brillante! Recógelo [E].', 5.5);
  }

  checkInteractions() {
    this.pendingAction = null;
    const p = this.player.position;

    // 0. Pala, Encendedor y Tótem de la Bruja (Nivel 2)
    const shv = this.world.shovelPickup;
    if (shv && !shv.collected && Math.hypot(p.x - shv.x, p.z - shv.z) < 2.6) {
      this.hud.setInteractPrompt('Recoger Pala');
      this.pendingAction = () => {
        shv.collected = true;
        shv.mesh.userData.collected = true;
        shv.mesh.visible = false;
        this.world.hasShovel = true;
        soundSystem.playPickup();
        this.hud.showToast('🪏 ¡Recogiste la Pala! Ahora podrás desenterrar huesos malditos.', 3.8);
      };
      return;
    }

    const lgt = this.world.lighterPickup;
    if (lgt && !lgt.collected && Math.hypot(p.x - lgt.x, p.z - lgt.z) < 2.6) {
      this.hud.setInteractPrompt('Recoger Encendedor');
      this.pendingAction = () => {
        lgt.collected = true;
        lgt.mesh.userData.collected = true;
        lgt.mesh.visible = false;
        this.world.hasLighter = true;
        soundSystem.playPickup();
        this.hud.showToast('🔥 ¡Recogiste el Encendedor! Ya puedes quemar los huesos malditos.', 3.8);
      };
      return;
    }

    const totem = this.world.witchTotem;
    if (totem && !totem.collected && Math.hypot(p.x - totem.x, p.z - totem.z) < 2.8) {
      this.hud.setInteractPrompt('Recoger Tótem brillante de la Bruja');
      this.pendingAction = () => {
        totem.collected = true;
        totem.mesh.userData.collected = true;
        totem.mesh.visible = false;
        this.world.hasTotem = true;
        if (this.world.exitBeacon) this.world.exitBeacon.visible = true;
        soundSystem.playRescue();
        this.hud.showToast('✨ ¡Tienes el Tótem de la Bruja! Vuelve al carro para escapar.', 5.5);
      };
      return;
    }

    // 1. Medicamentos (Nivel 1) o Huesos Malditos (Nivel 2)
    for (const m of this.world.medicineSpots) {
      if (m.collected) continue;
      if (Math.hypot(p.x - m.x, p.z - m.z) < 2.6) {
        if (this.world.isMazeLevel) {
          if (!this.world.hasShovel) {
            this.hud.setInteractPrompt(`${m.name} — Necesitas la Pala para desenterrarlo`);
            return;
          }
          if (!this.world.hasLighter) {
            this.hud.setInteractPrompt(`${m.name} — Necesitas el Encendedor para quemarlo`);
            return;
          }
          this.hud.setInteractPrompt(`Desenterrar y quemar ${m.name}`);
        } else {
          this.hud.setInteractPrompt(`Recoger ${m.name}`);
        }
        this.pendingAction = () => {
          m.collected = true;
          m.mesh.userData.collected = true;
          m.mesh.visible = false;
          this.medsCollected++;
          soundSystem.playPickup();
          if (multiplayer.isActive) {
            multiplayer.sendRelay('collect_med', { id: m.id });
          }
          if (this.world.isMazeLevel) {
            soundSystem.playWitchSpell(false, new THREE.Vector3(m.x, 0.5, m.z));
            if (this.medsCollected >= this.medsTotal) {
              if (this.wifeBoss) this.wifeBoss.immortal = false;
              soundSystem.playRescueAction();
              this.hud.showToast(
                '🔥 ¡Quemaste los 4 huesos malditos! ¡La Bruja ya es mortal, búscala y mátala!',
                6.0
              );
            } else {
              this.hud.showToast(
                `🔥 Quemaste ${m.name} (${this.medsCollected}/${this.medsTotal}).`,
                3.2
              );
            }
          } else if (this.medsCollected >= this.medsTotal) {
            this.hud.showToast(
              '¡Tienes todos los medicamentos! Ve al Ranchón del Noroeste y despierta a Juancho.',
              5
            );
          } else {
            this.hud.showToast(
              `Recogiste ${m.name} (${this.medsCollected}/${this.medsTotal}).`,
              3.2
            );
          }
        };
        return;
      }
    }

    // 2. Amigo raptado
    if (this.friend.state === 'SEDATED') {
      const distFriend = p.distanceTo(this.friend.position);
      if (distFriend < 3.0) {
        if (this.medsCollected >= this.medsTotal) {
          this.hud.setInteractPrompt('Aplicar medicamentos y despertar a Juancho');
          this.pendingAction = () => {
            if (multiplayer.isActive) multiplayer.sendRelay('wake_juancho', {});
            this.triggerJuanchoHorde();
          };
        } else {
          this.hud.setInteractPrompt(
            `Juancho está sedado: faltan medicamentos (${this.medsCollected}/${this.medsTotal})`
          );
        }
        return;
      }
    }

    // 2.2 Escopeta al lado de Juancho (5 cartuchos)
    const sg = this.world.shotgunPickup;
    if (sg && !sg.collected && Math.hypot(p.x - sg.x, p.z - sg.z) < 2.8) {
      this.hud.setInteractPrompt(`Recoger Escopeta (${sg.shells} cartuchos)`);
      this.pendingAction = () => {
        sg.collected = true;
        sg.mesh.userData.collected = true;
        sg.mesh.visible = false;
        this.player.hasShotgun = true;
        this.player.shotgunReserve += sg.shells;
        soundSystem.playPickup();
        this.hud.showToast(`¡Recogiste la escopeta (+${sg.shells} cartuchos)! Presiona I para equiparla en un slot.`, 4.2);
      };
      return;
    }

    // 2.3 Cajas de cartuchos de escopeta
    for (const sh of this.world.shellPickups) {
      if (sh.collected) continue;
      if (Math.hypot(p.x - sh.x, p.z - sh.z) < 2.4) {
        this.hud.setInteractPrompt(`Recoger cartuchos de escopeta (+${sh.amount})`);
        this.pendingAction = () => {
          sh.collected = true;
          sh.mesh.userData.collected = true;
          sh.mesh.visible = false;
          this.player.shotgunReserve += sh.amount;
          soundSystem.playPickup();
          this.hud.showToast(`+${sh.amount} cartuchos de reserva (Reserva: ${this.player.shotgunReserve}).`, 2.6);
        };
        return;
      }
    }

    // 2.5 Piedras individuales en el suelo (solo la piedra que estás apuntando)
    for (const r of this.world.rockPickups) {
      r.mesh.material.emissive.setHex(0x000000);
    }

    const camPos = this.camera.position;
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);

    let aimedRock = null;
    let bestScore = -1;
    for (const r of this.world.rockPickups) {
      if (r.collected) continue;
      const distPlayer = Math.hypot(p.x - r.x, p.z - r.z);
      if (distPlayer > 3.2) continue;

      const toRock = new THREE.Vector3(r.x - camPos.x, r.mesh.position.y - camPos.y, r.z - camPos.z);
      const distCam = toRock.length();
      if (distCam < 0.01) continue;
      toRock.divideScalar(distCam);

      const dot = lookDir.dot(toRock);
      if (dot > 0.78 || (distPlayer < 1.8 && dot > 0.52)) {
        const score = dot * 2.0 - distPlayer * 0.25;
        if (score > bestScore) {
          bestScore = score;
          aimedRock = r;
        }
      }
    }

    if (aimedRock) {
      aimedRock.mesh.material.emissive.setHex(0x22c55e);
      if (this.player.rocks >= this.player.maxRocks) {
        this.hud.setInteractPrompt(`Ya llevas el máximo de piedras (${this.player.maxRocks})`);
      } else {
        this.hud.setInteractPrompt('Recoger piedra (+1)');
        this.pendingAction = () => {
          aimedRock.collected = true;
          aimedRock.mesh.userData.collected = true;
          aimedRock.mesh.visible = false;
          aimedRock.mesh.material.emissive.setHex(0x000000);
          this.player.rocks = Math.min(this.player.maxRocks, this.player.rocks + 1);
          soundSystem.playPickup();
        };
      }
      return;
    }

    // 3. Compañeros (hablar con vivos, o cargar con R si están caídos)
    for (const c of this.companions) {
      if (Math.hypot(p.x - c.position.x, p.z - c.position.z) < 2.8) {
        if (!c.alive) {
          if (!this.player.carryingFriend) {
            this.hud.setInteractPrompt(`Presiona R para cargar a ${c.name}`);
          } else {
            this.hud.setInteractPrompt(null);
          }
          return;
        }
        this.hud.setInteractPrompt(`Hablar con ${c.name}`);
        this.pendingAction = () => {
          if (c.name === 'Wiliam') {
            soundSystem.playVoice('que_miras', 1.5, 0.95);
            this.hud.showToast('Wiliam: "¿Qué miras, pues...?"', 3.5);
          } else if (c.name === 'Albeiro') {
            const clip = Math.random() < 0.5 ? 'a_que_mira' : 'a_arriero';
            soundSystem.playVoice(clip, 1.5, 0.95, c.position);
            this.hud.showToast(
              clip === 'a_que_mira'
                ? 'Albeiro: "¿Qué mira, sapo? ¿No que muy gei?"'
                : 'Albeiro: "Arriero somos y en el camino nos encontramos."',
              3.5
            );
          } else if (c.name === 'Brayan') {
            const clip = Math.random() < 0.5 ? 'b_camino' : 'b_jueputa';
            soundSystem.playVoice(clip, 1.5, 0.95, c.position);
            this.hud.showToast(
              clip === 'b_camino'
                ? 'Brayan: "Si seguimos este camino llegamos..."'
                : 'Brayan: "¡Noo jueputa pana!"',
              3.5
            );
          } else {
            this.hud.showToast(c.line, 5);
          }
        };
        return;
      }
    }

    if (this.player.getEquippedItem() === 'shotgun') {
      if (this.player.shotgunReloadTimer > 0) {
        this.hud.setInteractPrompt('Recargando escopeta...');
        return;
      }
      if (this.player.shotgunMag <= 0) {
        this.hud.setInteractPrompt(
          this.player.shotgunReserve > 0
            ? 'Sin munición — Presiona R para recargar'
            : 'Sin cartuchos — Busca cajas naranjas en el suelo'
        );
        return;
      }
    }

    this.hud.setInteractPrompt(null);
  }

  updateWorldEffects(dt) {
    // Parpadeo de fogatas (atenuar intensity por distancia sin cambiar .visible)
    const px = this.player.position.x;
    const pz = this.player.position.z;
    for (const t of this.world.torches) {
      const flicker = Math.sin(this.elapsedTime * 11 + t.phase) * 0.55 + Math.cos(this.elapsedTime * 17 + t.phase) * 0.35;
      if (t.light) {
        const dSq = (t.x - px) ** 2 + (t.z - pz) ** 2;
        t.light.intensity = dSq < 24 * 24 ? t.baseIntensity + flicker : 0;
      }
      t.flame.scale.setScalar(1 + flicker * 0.08);
    }

    for (const m of this.world.medicineSpots) {
      if (!m.collected && !this.world.isMazeLevel) {
        m.mesh.rotation.y += dt * 1.1;
      }
    }
    if (this.world.witchTotem && !this.world.witchTotem.collected) {
      this.world.witchTotem.mesh.rotation.y += dt * 1.8;
    }

    if (this.world.exitBeacon.visible) {
      const pulse = 1 + Math.sin(this.elapsedTime * 4) * 0.08;
      this.world.exitBeacon.scale.setScalar(pulse);
    }

    // Actualizar piedras lanzadas para distracción y aturdimiento
    for (let i = this.thrownRocks.length - 1; i >= 0; i--) {
      const r = this.thrownRocks[i];
      if (!r.released) {
        r.releaseTimer -= dt;
        if (r.owner === this.player) {
          r.mesh.position.copy(this.player.getRightHandWorldPosition());
        } else if (r.owner) {
          r.mesh.position.set(r.owner.position.x, r.owner.position.y + 1.35, r.owner.position.z);
        }
        if (r.releaseTimer <= 0) {
          r.released = true;
          // Si es piedra de un compañero, calcular tiro directo en el instante de soltarla
          if (r.targetEnemy) {
            const tx = r.targetEnemy.position.x;
            const ty = r.targetEnemy.position.y + 1.4;
            const tz = r.targetEnemy.position.z;
            const dx = tx - r.mesh.position.x;
            const dy = ty - r.mesh.position.y;
            const dz = tz - r.mesh.position.z;
            const dist = Math.max(0.5, Math.hypot(dx, dz));
            const speed = 17.5;
            const flightTime = dist / speed;
            r.vx = (dx / dist) * speed;
            r.vz = (dz / dist) * speed;
            r.vy = dy / Math.max(0.1, flightTime) + 0.5 * 18 * flightTime;
          }
        }
      } else if (!r.landed) {
        r.vy -= 18 * dt;
        r.mesh.position.x += r.vx * dt;
        r.mesh.position.y += r.vy * dt;
        r.mesh.position.z += r.vz * dt;

        // Si la piedra golpea directamente a un enemigo en vuelo, lo aturde 4s con estrellitas y desaparece
        let hitEnemy = false;
        for (const enemy of this.enemies) {
          if (Math.hypot(enemy.position.x - r.mesh.position.x, enemy.position.z - r.mesh.position.z) < 1.65 && r.mesh.position.y < 2.3) {
            enemy.triggerHitStagger(r.owner ? r.owner.position : this.player.position);
            soundSystem.playHit();
            this.scene.remove(r.mesh);
            this.thrownRocks.splice(i, 1);
            hitEnemy = true;
            this.hud.showToast('¡Rocazo en la cabeza! Quedó aturdido con estrellitas.', 2.8);
            break;
          }
        }
        if (hitEnemy) continue;

        if (r.mesh.position.y <= 0.12) {
          r.mesh.position.y = 0.12;
          r.landed = true;
          r.ttl = Math.min(r.ttl, 1.2);
          soundSystem.playTone({ freq: 210, endFreq: 90, duration: 0.12, type: 'triangle', gain: 0.14 });
          let attracted = 0;
          for (const enemy of this.enemies) {
            if (enemy.position.distanceTo(r.mesh.position) <= 22) {
              enemy.hearDistraction(r.mesh.position);
              attracted++;
            }
          }
          if (attracted > 0) {
            this.hud.showToast(`La piedra distrajo a ${attracted} indígena(s).`, 2.5);
          }
        }
      } else {
        r.ttl -= dt;
        if (r.ttl <= 0) {
          this.scene.remove(r.mesh);
          this.thrownRocks.splice(i, 1);
        }
      }
    }
  }

  checkStoryTriggers() {
    const p = this.player.position;

    // Al entrar Sebas al sendero del bosque, los compañeros se unen automáticamente
    if (!this.companionsJoined && p.z < 270) {
      this.companionsJoined = true;
      this.setCompanionsFollow(true, true);
    }

    if (!this.passedSign && p.z < 61) {
      this.passedSign = true;
      this.hud.showToast(
        'Cruzas el letrero de VILLAGORGONA. ¡Presiona C para entrar en sigilo y escóndete en los arbustos!',
        5.5
      );
    }

    // Disparadores de voz propios de Wiliam (solo si está cerca <= 20m para no oírlo a lo lejos)
    if (this.wiliam && this.wiliam.alive && !this.wiliam.beingCarried) {
      const w = this.wiliam;
      const distToSebas = w.position.distanceTo(p);
      if (distToSebas <= 20) {
        const vol = THREE.MathUtils.clamp(1 - distToSebas / 22, 0.15, 0.95);

        if (!this.enteredForest && w.position.z < 266) {
          this.enteredForest = true;
          soundSystem.playVoice('vamos_pa_dentro', 25, vol, w.position);
        }

        if (!this.sawVillage && w.position.z < 46) {
          this.sawVillage = true;
          if (soundSystem.playVoice('por_aqui', 30, vol, w.position)) {
            this.hud.showToast('Wiliam: "Yo creo que es por aquí..."', 3.5);
          }
        }

        if (w.sprinting && !this.wasWiliamSprinting) {
          if (soundSystem.playVoice('arriado', 10, vol)) {
            this.hud.showToast('Wiliam: "¡Uy, quítense que voy arriado!"', 2.8);
          }
        }
        this.wasWiliamSprinting = w.sprinting;

        // Cuando Wiliam ve un indígena nuevo cerca
        const wLookX = Math.sin(w.yaw);
        const wLookZ = Math.cos(w.yaw);
        for (const enemy of this.enemies) {
          if (this.seenEnemies.has(enemy.id)) continue;
          const dx = enemy.position.x - w.position.x;
          const dz = enemy.position.z - w.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 24) {
            const dot = (dx * wLookX + dz * wLookZ) / Math.max(0.001, dist);
            if (dot > 0.2 || dist < 12) {
              this.seenEnemies.add(enemy.id);
              if (soundSystem.playVoice('que_es_eso', 4.5, vol)) {
                this.hud.showToast('Wiliam: "¡Uy marica, qué es eso?!"', 3.0);
              }
              break;
            }
          }
        }

        // Cuando Wiliam encuentra/se acerca a una medicina
        for (const m of this.world.medicineSpots) {
          if (m.collected || this.spottedMeds.has(m.id)) continue;
          if (Math.hypot(w.position.x - m.x, w.position.z - m.z) < 6.5) {
            this.spottedMeds.add(m.id);
            if (soundSystem.playVoice('sirve_pa_algo', 4.5, vol)) {
              this.hud.showToast('Wiliam: "Pa mí que eso sirve pa algo..."', 3.2);
            }
            break;
          }
        }

        // "¡Hey, cuidado marica!" si algún enemigo entra en sospecha o alerta cerca
        const anyDanger = this.enemies.some(
          (e) => (e.state === 'SUSPICIOUS' || e.state === 'ALERT') && e.position.distanceTo(w.position) < 25
        );
        if (anyDanger) {
          if (soundSystem.playVoice('cuidado', 14, vol)) {
            this.hud.showToast('Wiliam: "¡Hey, cuidado marica!"', 2.8);
          }
        }

        // "Esos maricas tan feos" al ver 2+ indígenas en la aldea
        if (!this.sawMultipleUgly && this.seenEnemies.size >= 2 && w.position.z < 30) {
          this.sawMultipleUgly = true;
          if (soundSystem.playVoice('tan_feos', 30, vol)) {
            this.hud.showToast('Wiliam: "Esos maricas tan feos..."', 3.2);
          }
        }

        // "¿Ve, y Juancho?" al acercarse al Ranchón del Noroeste donde está sedado
        if (!this.askedAboutJuancho && this.friend.state === 'SEDATED' && w.position.distanceTo(this.friend.position) < 24) {
          this.askedAboutJuancho = true;
          if (soundSystem.playVoice('ve_y_juancho', 30, vol)) {
            this.hud.showToast('Wiliam: "¿Ve, y Juancho?!"', 3.5);
          }
        }

        // Comentario ambiental de hambre tras explorar un buen rato en calma
        if (!this.saidHungry && this.elapsedTime > 48 && !anyDanger) {
          this.saidHungry = true;
          if (soundSystem.playVoice('tengo_hambre', 30, vol)) {
            this.hud.showToast('Wiliam: "No marica, tengo un hambre..."', 3.2);
          }
        }
      } else {
        this.wasWiliamSprinting = false;
      }

      // Reacción de Wiliam al recibir golpes
      if (w.health < this.lastWiliamHp) {
        const hitClip = Math.random() < 0.5 ? 'w_me_pego' : 'w_quejido';
        if (soundSystem.playVoice(hitClip, 3.5, vol) && hitClip === 'w_me_pego') {
          this.hud.showToast('Wiliam: "¡Me acabo de pegar ese gonorrea!"', 2.8);
        }
      }
      this.lastWiliamHp = w.health;
    }

    // Disparadores de voz de Albeiro (solo si está cerca <= 20m)
    const albeiro = this.companions.find((c) => c.name === 'Albeiro');
    if (albeiro && albeiro.alive && !albeiro.beingCarried) {
      const dAlb = albeiro.position.distanceTo(this.player.position);
      if (dAlb <= 20) {
        const albVol = THREE.MathUtils.clamp(1 - dAlb / 22, 0.15, 0.95);
        if (albeiro.sprinting && !this.wasAlbeiroSprinting) {
          soundSystem.playVoice('a_arriado', 12, albVol, albeiro.position);
        }
        this.wasAlbeiroSprinting = albeiro.sprinting;
        if (albeiro.position.z < 175 && albeiro.position.z > 130 && Math.random() < 0.012) {
          soundSystem.playVoice('a_por_aqui', 25, albVol, albeiro.position);
        } else if (albeiro.position.z < 36 && albeiro.position.z > 18 && Math.random() < 0.015) {
          soundSystem.playVoice('a_vamos_pa_dentro', 25, albVol, albeiro.position);
        } else if (this.enemies.some((e) => !e.dead && e.position.distanceTo(albeiro.position) < 20)) {
          if (soundSystem.playVoice('a_que_es_eso', 16, albVol, albeiro.position)) {
            this.hud.showToast('Albeiro: "¡Marica, qué es eso?!"', 2.6);
          }
        }
      }
    }

    // Disparadores de voz de Brayan (solo si está cerca <= 20m)
    const brayan = this.companions.find((c) => c.name === 'Brayan');
    if (brayan && brayan.alive && !brayan.beingCarried) {
      const dBr = brayan.position.distanceTo(this.player.position);
      if (dBr <= 20) {
        const brVol = THREE.MathUtils.clamp(1 - dBr / 22, 0.15, 0.95);
        if (brayan.position.z < 245 && brayan.position.z > 90 && Math.random() < 0.01) {
          if (soundSystem.playVoice('b_camino', 28, brVol, brayan.position)) {
            this.hud.showToast('Brayan: "Si seguimos este camino llegamos..."', 3.0);
          }
        } else if (brayan.position.z < 26 && this.friend.state === 'SEDATED' && Math.random() < 0.015) {
          if (soundSystem.playVoice('b_donde_juancho', 28, brVol, brayan.position)) {
            this.hud.showToast('Brayan: "Vee, ¿y dónde está Juancho, marica?"', 3.0);
          }
        } else if (this.enemies.some((e) => !e.dead && e.position.distanceTo(brayan.position) < 20)) {
          if (soundSystem.playVoice('b_mira_eso', 16, brVol, brayan.position)) {
            this.hud.showToast('Brayan: "¡Ay marica, mira eso!"', 2.8);
          }
        }
        if (brayan.health < this.lastBrayanHp) {
          const hitClip = Math.random() < 0.5 ? 'b_gonorrea' : 'b_jueputa';
          soundSystem.playVoice(hitClip, 3.5, brVol, brayan.position);
        }
      }
      this.lastBrayanHp = brayan.health;
    }

    // Oleadas continuas de demonios durante el escape con Juancho (solo anfitrión o modo solo)
    if (this.friend.state === 'FOLLOWING' && (!multiplayer.isActive || multiplayer.isHost)) {
      this.hordeWaveTimer -= 1 / 60;
      if (this.hordeWaveTimer <= 0) {
        this.hordeWaveTimer = 10;
        const aliveDemons = this.enemies.filter((e) => !e.dead && !e.isBoss).length;
        if (aliveDemons < 20) {
          const look = new THREE.Vector3();
          this.camera.getWorldDirection(look);
          const extra = spawnDemonReinforcements(this.scene, this.world, this.player.position, look, 6);
          this.enemies.push(...extra);
          soundSystem.playDemonRoar(2.0);
        }
      }
    }

    // Condición de victoria: Nivel 2 (Tótem de la Bruja + regreso al carro) o Nivel 1 (Juancho + carretera)
    if (this.world?.isMazeLevel) {
      if (this.world.hasTotem) {
        if (this.world.exitBeacon) this.world.exitBeacon.visible = true;
        if (this.player.position.distanceTo(this.world.exitZone) < 6.0) {
          this.triggerVictory();
        }
      }
    } else if (this.friend.state === 'FOLLOWING') {
      const playerAtExit = this.player.position.distanceTo(this.world.exitZone) < 5.5;
      const friendAtExit = this.friend.position.distanceTo(this.world.exitZone) < 7.5;
      if (playerAtExit && friendAtExit) {
        this.triggerVictory();
      }
    }

    // Derrota si matan a Juancho (solo Nivel 1)
    if (!this.world?.isMazeLevel && !this.friend.alive && this.state === 'PLAYING') {
      this.triggerGameOver('💀 ¡Mataron a Juancho! No lograste protegerlo de la horda.');
      return;
    }

    // Condición de derrota con animación de muerte
    if (this.player.health <= 0 && this.state === 'PLAYING') {
      this.state = 'DYING';
      this.deathTimer = 2.1;
      this.player.triggerDeath();
    }
  }

  triggerGameOver(reason) {
    this.state = 'GAMEOVER';
    document.getElementById('gameover-reason').textContent = reason;
    gameoverScreen.classList.remove('hidden');
    this.hud.setPlayingVisible(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  triggerVictory() {
    this.state = 'VICTORY';
    soundSystem.playVictory();
    const secs = Math.round(this.elapsedTime);
    document.getElementById('victory-stats').textContent = this.world?.isMazeLevel
      ? `¡Quemaron los ${this.medsTotal} huesos malditos, vencieron a la Bruja y escaparon al carro con su Tótem en ${secs} segundos!`
      : `Sebas rescató a Juancho con los ${this.medsTotal} medicamentos y escaparon juntos de su mujer y la tribu hasta el carro en ${secs} segundos.`;
    victoryScreen.classList.remove('hidden');
    this.hud.setPlayingVisible(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'INTRO') {
      this.carIntro?.update(dt);
    } else if (this.state === 'PLAYING') {
      try {
        this.elapsedTime += dt;
        this.player.update(dt, false);
        soundSystem.updateListener(this.player.position, this.player.yaw);
        for (const rp of this.remotePlayers.values()) {
          rp.update(dt, this.player.position);
        }
        this.syncMultiplayer(dt);

        const isAuthority = !multiplayer.isActive || multiplayer.isHost;
        if (isAuthority) {
          this.friend.update(dt, this.player);

          for (const comp of this.companions) {
            comp.update(
              dt,
              this.player,
              this.enemies,
              this.companions,
              (c, enemy) => {
                this.throwCompanionRock(c, enemy);
              },
              (c, enemy) => {
                const origin = new THREE.Vector3(c.position.x, c.position.y + 1.35, c.position.z);
                const aim = new THREE.Vector3(
                  enemy.position.x - origin.x,
                  (enemy.position.y + 1.1) - origin.y,
                  enemy.position.z - origin.z
                ).normalize();
                this.spawnShotgunPellets(origin, aim, 6);
                soundSystem.playSfx('shotgun_fire', 0.55, 0.18, c.position);
                if (!lineBlockedByObstacles(c.position.x, c.position.z, enemy.position.x, enemy.position.z, this.world)) {
                  enemy.takeDamage(45, c.position);
                  this.spawnBloodBurst(new THREE.Vector3(enemy.position.x, enemy.position.y + 1.15, enemy.position.z), 10);
                }
              }
            );
          }
        }

        // Actualizar esquirlas de escopeta y partículas de sangre
        for (let i = this.pelletTracers.length - 1; i >= 0; i--) {
          const pt = this.pelletTracers[i];
          pt.ttl -= dt;
          pt.mesh.position.x += pt.vx * dt;
          pt.mesh.position.y += pt.vy * dt;
          pt.mesh.position.z += pt.vz * dt;
          if (pt.ttl <= 0) {
            this.scene.remove(pt.mesh);
            this.pelletTracers.splice(i, 1);
          }
        }
        for (let i = this.bloodParticles.length - 1; i >= 0; i--) {
          const bp = this.bloodParticles[i];
          bp.ttl -= dt;
          bp.vy -= 14 * dt;
          bp.mesh.position.x += bp.vx * dt;
          bp.mesh.position.y += bp.vy * dt;
          bp.mesh.position.z += bp.vz * dt;
          if (bp.mesh.position.y < 0.04) {
            bp.mesh.position.y = 0.04;
            bp.vx *= 0.4;
            bp.vz *= 0.4;
            bp.vy = 0;
          }
          if (bp.ttl <= 0) {
            this.scene.remove(bp.mesh);
            this.bloodParticles.splice(i, 1);
          }
        }

        if (isAuthority) {
          const aiFriendTargets = [...this.companions, ...this.remotePlayers.values()];
          for (const enemy of this.enemies) {
            enemy.update(
              dt,
              this.player,
              aiFriendTargets,
              this.friend,
              () => {
                this.hud.showToast('¡Diana te golpeó! ¡Aléjate y busca cobertura!', 2.5);
              },
              (killedName) => {
                soundSystem.playAlert();
                this.hud.showToast(`💀 ${killedName} fue asesinado por la tribu`, 5.5);
              },
              () => {
                soundSystem.playAlert(this.friend.position);
                this.hud.showToast('⚠️ ¡Están atacando a Juancho! ¡Protégelo!', 2.6);
              },
              (targetId, dmg, isBoss) => {
                multiplayer.sendRelay('enemy_hit_player', { targetId, dmg, boss: isBoss });
              },
              this.enemies
            );
          }
        } else {
          // Cliente en multijugador: interpolar posiciones y animar bots, Juancho y enemigos a 60fps
          const netAlpha = Math.min(1, 1 - Math.exp(-14 * dt));
          if (this.friend.netTargetPos) {
            this.friend.position.lerp(this.friend.netTargetPos, netAlpha);
            this.friend.group.position.copy(this.friend.position);
            if (typeof this.friend.netTargetYaw === 'number') {
              const fDiff = Math.atan2(
                Math.sin(this.friend.netTargetYaw - this.friend.group.rotation.y),
                Math.cos(this.friend.netTargetYaw - this.friend.group.rotation.y)
              );
              this.friend.group.rotation.y += fDiff * netAlpha;
            }
          }
          this.friend.animTime += dt;
          updateCharacterAnimation(this.friend.instance, {
            state: this.friend.currentAnimState || (this.friend.state === 'SEDATED' ? 'sleeping' : 'idle'),
            time: this.friend.animTime,
            dt,
          });
          for (const comp of this.companions) {
            if (comp.netTargetPos) {
              comp.position.lerp(comp.netTargetPos, netAlpha);
              if (typeof comp.netTargetYaw === 'number') {
                const cDiff = Math.atan2(Math.sin(comp.netTargetYaw - comp.yaw), Math.cos(comp.netTargetYaw - comp.yaw));
                comp.yaw += cDiff * netAlpha;
              }
              comp.group.position.copy(comp.position);
              comp.group.rotation.y = comp.yaw;
              const dSqC = (comp.position.x - this.player.position.x) ** 2 + (comp.position.z - this.player.position.z) ** 2;
              comp.flashlight.intensity = comp.flashlightOn && comp.alive && dSqC < 26 * 26 ? 9 : 0;
              comp.flashlight.position.set(comp.position.x, comp.position.y + 1.35, comp.position.z);
              comp.flashlightTarget.position.set(
                comp.position.x + Math.sin(comp.yaw) * 10,
                comp.position.y + 1.1,
                comp.position.z + Math.cos(comp.yaw) * 10
              );
            }
            comp.animTime += dt;
            updateCharacterAnimation(comp.instance, {
              state: comp.currentAnimState || 'idle',
              time: comp.animTime,
              dt,
            });
            comp.updateGunTransform();
          }
          for (const enemy of this.enemies) {
            if (enemy.netTargetPos) {
              enemy.position.lerp(enemy.netTargetPos, netAlpha);
              if (typeof enemy.netTargetYaw === 'number') {
                const eDiff = Math.atan2(Math.sin(enemy.netTargetYaw - enemy.yaw), Math.cos(enemy.netTargetYaw - enemy.yaw));
                enemy.yaw += eDiff * netAlpha;
              }
              enemy.group.position.copy(enemy.position);
              enemy.group.rotation.y = enemy.yaw;
            }
            enemy.animTime += dt;
            if (enemy.starsGroup && enemy.starsGroup.visible) {
              enemy.starsGroup.rotation.y += dt * 6.5;
            }
            if (enemy.hpBarGroup && enemy.hpBarGroup.visible && !enemy.dead) {
              enemy.hpBarGroup.lookAt(this.player.position.x, enemy.position.y + 2.1, this.player.position.z);
            }
            const distSq = (enemy.position.x - this.player.position.x) ** 2 + (enemy.position.z - this.player.position.z) ** 2;
            enemy.group.visible = distSq <= this.npcCullDistSq;
            if (enemy.group.visible) {
              const animSt = enemy.dead ? 'death' : (enemy.currentAnimState || 'idle');
              if (!enemy.dead || (enemy.instance?._deathElapsed ?? 0) < 0.9) {
                updateCharacterAnimation(enemy.instance, {
                  state: animSt,
                  time: enemy.animTime,
                  dt,
                  actionToken: enemy.actionSeq ?? null,
                });
              }
            }
          }
        }

        // Auto-ajuste dinámico de rendimiento si el equipo cae por debajo de 28 FPS en modo Auto
        if (this.qualitySetting === 'auto' && this.resolvedQuality !== 'fast') {
          this.fpsSampleTime += dt;
          this.fpsSampleFrames++;
          if (this.fpsSampleTime >= 1.2) {
            const avgFps = this.fpsSampleFrames / this.fpsSampleTime;
            this.fpsSampleTime = 0;
            this.fpsSampleFrames = 0;
            this.lowFpsStreak = avgFps < 28 ? this.lowFpsStreak + 1 : 0;
            if (this.lowFpsStreak >= 2) {
              this.applyQualityMode('fast');
              this.hud.showToast('⚡ Modo fluido activado automáticamente para mejorar el rendimiento.', 4.0);
            }
          }
        }

        this.updateWorldEffects(dt);
        this.checkInteractions();
        this.checkStoryTriggers();

        this.hud.update(dt, {
          player: this.player,
          enemies: this.enemies,
          friend: this.friend,
          world: this.world,
          medsCollected: this.medsCollected,
          medsTotal: this.medsTotal,
          score: this.score,
        });
      } catch (err) {
        console.error('[GameLoop Error]', err);
      }
    } else if (this.state === 'DYING') {
      this.deathTimer -= dt;
      this.player.update(dt, false);
      if (this.deathTimer <= 0) {
        this.triggerGameOver('Los guerreros de Villagorgona y su mujer lograron derribarte.');
      }
    } else if (this.state === 'MENU') {
      this.elapsedTime += dt;
      this.updateWorldEffects(dt);
      // Vista panorámica suave en menú
      this.camera.position.set(Math.sin(this.elapsedTime * 0.15) * 14, 10, 126);
      this.camera.lookAt(0, 2, 70);
    }

    const skybox = this.world?.getSkybox?.();
    if (skybox) {
      skybox.position.copy(this.camera.position);
    }

    // Distance culling de luces, chozas, arbustos y rocas según distancia a cámara
    if (this.world?.cullables) {
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      for (const c of this.world.cullables) {
        if (c.obj.userData?.collected) {
          c.obj.visible = false;
          continue;
        }
        const dSq = (c.x - cx) ** 2 + (c.z - cz) ** 2;
        c.obj.visible = dSq <= c.maxDistSq;
      }
    }

    if (!Number.isFinite(this.camera.position.x) || !Number.isFinite(this.camera.position.y) || !Number.isFinite(this.camera.position.z)) {
      this.camera.position.set(this.player.position.x || 0, (this.player.position.y || 0) + 1.62, this.player.position.z || 0);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

const game = new VillagorgonaGame();
window.__GAME__ = game;
game.init();
