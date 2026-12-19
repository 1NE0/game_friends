import * as THREE from 'three';
import { modelRegistry } from './core/ModelRegistry.js';
import { soundSystem } from './core/SoundSystem.js';
import { WorldBuilder, getTerrainHeight } from './world/WorldBuilder.js';
import { MazeWorldBuilder } from './world/MazeWorldBuilder.js';
import { SlumWorldBuilder } from './world/SlumWorldBuilder.js';
import { PlayerController, resolveCircleCollisions } from './game/PlayerController.js';
import { createVillageEnemies, EnemyAgent, lineBlockedByObstacles, spawnDemonReinforcements, prewarmDemonPool, clearDemonPool } from './game/EnemyAI.js';
import { FriendFollower } from './game/FriendFollower.js';
import { CompanionAgent } from './game/CompanionAI.js';
import { updateCharacterAnimation } from './game/AnimationHelper.js';
import { HUDManager } from './game/HUDManager.js';
import { CarIntroScene } from './game/CarIntroScene.js';
import { multiplayer, PLAYABLE_CHARACTERS } from './net/MultiplayerManager.js';
import { RemotePlayer } from './net/RemotePlayer.js';
import { MenuScene, captureCharacterPortraits } from './game/MenuScene.js';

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

let _sharedVfx = null;
function getSharedVfx() {
  if (!_sharedVfx) {
    _sharedVfx = {
      pelletGeo: new THREE.BoxGeometry(0.025, 0.025, 0.42),
      pelletMat: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      bloodGeo: new THREE.SphereGeometry(0.048, 5, 5),
      bloodMat: new THREE.MeshBasicMaterial({ color: 0x991b1b }),
      rockGeo: new THREE.DodecahedronGeometry(0.14, 0),
      rockMat: new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 }),
      arrowGeo: new THREE.BoxGeometry(0.032, 0.032, 0.62),
      arrowMat: new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.55, roughness: 0.4 }),
      liquidGeo: new THREE.SphereGeometry(0.16, 7, 7),
      liquidMat: new THREE.MeshStandardMaterial({
        color: 0xa3e635,
        emissive: 0x65a30d,
        emissiveIntensity: 1.5,
        roughness: 0.25,
        transparent: true,
        opacity: 0.92,
      }),
    };
  }
  return _sharedVfx;
}

class VillagorgonaGame {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.85));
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
    this.sightedMonsters = new Set();
    this.monsterSightCooldown = 0;
    this.ambientHorrorTimer = 14 + Math.random() * 12;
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
    this.enemyLiquids = [];
    this.arrowProjectiles = [];
    this.pelletTracers = [];
    this.bloodParticles = [];
    this.reviveHoldProgress = 0;
    this.allDownTimer = 0;
    this._nearbyDownedAlly = null;
    this.leftMouseDown = false;
    this.remotePlayers = new Map();
    this.netSyncTimer = 0;
    this.worldSyncTimer = 0;
    this.selectedMap = 'rescue';
    this.loadedMapId = 'rescue';
    this.loadedSeed = null;
    this.hasPlayedSolo = false;
    this.optionsOpen = false;
    this.optionsReturnTarget = 'menu';
    this.selectedMicId = '';
    this.selectedOutputId = '';
    this.micActive = false;
    this.micRecorder = null;
    this.micSliceTimer = null;
    this.micStream = null;
    this.micAnalyser = null;
    this.micDataArray = null;
    this.micAudioCtx = null;
    this.localVoiceLevel = 0;
    this.lastVoiceLevelEmit = 0;
    this.voiceLevels = new Map();
    this.characterPortraits = {};
    this.lastMicBarkTs = 0;
    this.mouseSensitivity = 1.0;
    this.introSyncTimer = 0;
    this.cullTimer = 0;
    this.shadowFrameCounter = 0;
    this.menuScene = new MenuScene();
    this.activeMenuScreen = 'home';
    this.clock = new THREE.Clock();
    this.pendingAction = null;
    this.loadSavedOptions();
    this.bindMenuAndOptionsUI();
    this.bindMultiplayerUI();

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      if (this.state === 'INTRO') this.carIntro?.setDriveKey(e.code, false);
    });
    window.addEventListener('contextmenu', (e) => {
      if (this.state === 'PLAYING' && !this.inventoryOpen) {
        e.preventDefault();
      }
    });
    window.addEventListener('mousedown', (e) => {
      if (e.target?.closest?.('button, input, select, label, a, .modal-card, #start-screen, #menu-options-view, #pause-screen')) return;
      if (e.button === 2 && this.state === 'PLAYING' && !this.inventoryOpen) {
        this.hud.setPhoneOpen(true);
        return;
      }
      if (e.button !== 0) return;
      this.leftMouseDown = true;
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
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.leftMouseDown = false;
      if (e.button === 2) {
        this.hud.setPhoneOpen(false);
      }
    });
    window.addEventListener('blur', () => {
      this.leftMouseDown = false;
      this.hud.setPhoneOpen(false);
    });
    window.addEventListener('click', (e) => {
      if (e.button !== 0) return;
      if (e.target?.closest?.('button, input, select, label, a, .modal-card, #start-screen, #menu-options-view, #pause-screen')) return;
      if ((this.state === 'PLAYING' || this.state === 'INTRO') && !this.inventoryOpen) {
        if (document.pointerLockElement !== document.body) {
          this.requestLock();
        }
      }
    });
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.leftMouseDown = false;
        this.hud.setPhoneOpen(false);
      }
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
    document.getElementById('btn-craft-bandage')?.addEventListener('click', () => this.craftBandage());
    btnSkipIntro?.addEventListener('click', () => this.finishIntro());
    btnContinueIntro?.addEventListener('click', () => this.finishIntro());
    document.getElementById('btn-quality-menu')?.addEventListener('click', () => this.cycleQualitySetting());
    document.getElementById('btn-quality-pause')?.addEventListener('click', () => this.cycleQualitySetting());
    document.getElementById('btn-pause-options')?.addEventListener('click', () => {
      soundSystem.ensureContext();
      this.openOptions('pause');
    });
    this.applyQualityMode('balanced');
    let lastIntroX = null;
    let lastIntroY = null;
    document.addEventListener('mousemove', (e) => {
      if (this.state === 'MENU') {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        this.menuScene?.setPointerNormalized(nx, ny);
      }
      if (this.state !== 'INTRO') {
        lastIntroX = null;
        lastIntroY = null;
        return;
      }
      if (document.pointerLockElement === document.body) {
        this.carIntro?.onMouseMove(e.movementX, e.movementY, this.mouseSensitivity);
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
      this.carIntro?.onMouseMove(
        THREE.MathUtils.clamp(dx, -40, 40),
        THREE.MathUtils.clamp(dy, -40, 40),
        this.mouseSensitivity
      );
    });
  }

  async registerAssetCacheWorker() {
    if (!('serviceWorker' in navigator)) return false;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      if (navigator.serviceWorker.controller) return true;
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(resolve, 350)),
      ]);
      return Boolean(reg);
    } catch {
      return false;
    }
  }

  getCachedPortraits() {
    try {
      const raw = localStorage.getItem('5hunter_portraits_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (PLAYABLE_CHARACTERS.every((c) => typeof parsed?.[c.id] === 'string' && parsed[c.id].startsWith('data:image/'))) {
        return parsed;
      }
    } catch {}
    return null;
  }

  async init() {
    btnStart.disabled = true;
    btnStart.textContent = 'CARGANDO...';
    const loadingBarFill = document.getElementById('loading-bar-fill');

    await this.registerAssetCacheWorker();

    await modelRegistry.preloadAll((done, total, label) => {
      // Reservar 90% para descarga/caché de modelos y 10% para construir mapa y shaders
      const pct = Math.min(90, Math.round((done / total) * 90));
      if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
      const cacheTag = modelRegistry.cacheHits > modelRegistry.networkLoads ? ' ⚡ Caché local' : '';
      loadingStatus.textContent = `${label}${cacheTag} (${pct}%)`;
    });

    if (loadingBarFill) loadingBarFill.style.width = '94%';
    loadingStatus.textContent = 'Construyendo Villagorgona... (94%)';

    const initSeed = Math.floor(Math.random() * 999999) + 1;
    const builder = new WorldBuilder(this.scene, initSeed);
    this.world = builder.build();
    this.loadedSeed = initSeed;

    this.player = new PlayerController(this.scene, this.camera, this.world);
    const sebasInit = this.world.spawnPositions?.Sebas;
    if (sebasInit) {
      this.player.spawnX = sebasInit.x;
      this.player.spawnZ = sebasInit.z;
      this.player.spawnRotY = sebasInit.rotY ?? 0;
      this.player.reset();
    }
    this.player.mouseSensitivity = this.mouseSensitivity;
    this.player.canRotateCamera = () => this.state === 'PLAYING' && !this.inventoryOpen;
    this.player.onTransformDog = (dur) => {
      if (this.inventoryOpen) this.toggleInventory(false);
      this.dogIdleBarkTimer = 4.5 + Math.random() * 3.5;
      this.hud.showToast(`🧙 ¡La bruja te transformó en perro (${Math.round(dur)}s)! No puedes usar objetos; ladra con [T] o clic.`, 5.0);
    };
    this.player.onRestoreHuman = () => {
      this.hud.showToast('✨ Se acabó el hechizo: volviste a tu forma humana.', 3.2);
    };
    const { enemies, wifeBoss } = createVillageEnemies(this.scene, this.world);
    this.enemies = enemies;
    this.wifeBoss = wifeBoss;
    this.bindQuadrupedCallbacks();
    this.friend = new FriendFollower(this.scene, this.world);

    this.companions = this.world.companions.map(
      (c, idx) => new CompanionAgent(this.world, c, idx)
    );
    this.wiliam = this.companions.find((c) => c.name === 'Wiliam') ?? null;
    this.carIntro = new CarIntroScene(this.scene, this.camera);
    this.hud.onUseItem = (itemKey) => {
      if (this.player.isDog || this.player.downed || this.player.dead) return;
      if (itemKey === 'flashlight') {
        this.player.flashlightOn = !this.player.flashlightOn;
        this.player.flashlight.intensity = this.player.flashlightOn ? 24 : 0;
      } else if (itemKey === 'bandages') {
        if (this.player.bandages > 0 && this.player.health < 100) {
          this.player.bandages--;
          this.player.health = Math.min(100, this.player.health + 35);
          soundSystem.playPickup();
          this.hud.showToast('Usaste una venda (+35 salud).', 2.5);
        } else if (this.player.health >= 100) {
          this.hud.showToast('Tu salud ya está al 100%.', 2.0);
        }
      }
    };
    this.ensureNearMist();
    this.applyQualityMode(this.resolvedQuality);

    if (loadingBarFill) loadingBarFill.style.width = '98%';
    loadingStatus.textContent = 'Precalentando texturas, shaders y modelos... (98%)';
    this.characterPortraits = this.getCachedPortraits() || captureCharacterPortraits(this.renderer, modelRegistry, PLAYABLE_CHARACTERS);
    try {
      localStorage.setItem('5hunter_portraits_v1', JSON.stringify(this.characterPortraits));
    } catch {}
    this.warmUpSceneGpu();
    this.renderer.compile(this.menuScene.scene, this.menuScene.camera);

    if (loadingBarFill) loadingBarFill.style.width = '100%';
    this.state = 'MENU';
    btnStart.disabled = false;
    btnStart.textContent = 'INICIAR CAZA (SOLO)';
    document.getElementById('btn-menu-solo')?.removeAttribute('disabled');
    document.getElementById('btn-menu-group')?.removeAttribute('disabled');
    loadingStatus.textContent =
      modelRegistry.cacheHits >= 10
        ? '¡Equipo listo (Caché del navegador activa)! (100%)'
        : '¡Equipo listo para desplegar! (100%)';

    setTimeout(() => {
      modelRegistry.ensureModel('slumVillage');
      soundSystem.preloadInBackground();
    }, 500);

    this.animate();
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.menuScene?.resize(window.innerWidth, window.innerHeight);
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
    const fullMoon = Boolean(this.world?.fullMoon);
    if (mode === 'fast') {
      this.renderer.setPixelRatio(0.7);
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.camera.far = fullMoon ? 44 : 82;
      this.npcCullDistSq = fullMoon ? 38 * 38 : 44 * 44;
    } else if (mode === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.15));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.camera.far = fullMoon ? 64 : 132;
      this.npcCullDistSq = fullMoon ? 54 * 54 : 76 * 76;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 0.88));
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.camera.far = fullMoon ? 54 : 104;
      this.npcCullDistSq = fullMoon ? 46 * 46 : 58 * 58;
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

  ensureNearMist() {
    if (!this._nearMistTex) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(205, 224, 248, 0.36)');
      g.addColorStop(0.55, 'rgba(170, 200, 232, 0.14)');
      g.addColorStop(1, 'rgba(140, 175, 210, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      this._nearMistTex = new THREE.CanvasTexture(c);
    }
    const group = new THREE.Group();
    const puffs = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this._nearMistTex,
        transparent: true,
        opacity: 0.22 + (i % 3) * 0.05,
        depthWrite: false,
        fog: true,
      });
      const sp = new THREE.Sprite(mat);
      const sc = 8 + (i % 4) * 2.6;
      sp.scale.set(sc * 1.45, sc * 0.65, 1);
      group.add(sp);
      puffs.push({
        sprite: sp,
        angle: (i / 12) * Math.PI * 2,
        radius: 4.5 + (i % 3) * 3.8,
        height: 0.9 + (i % 4) * 0.55,
        speed: (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 3) * 0.06),
      });
    }
    group.userData.puffs = puffs;
    group.visible = Boolean(this.world?.fullMoon);
    this.scene.add(group);
    this.nearMistGroup = group;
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
    if (this.player.isDog && force !== false && !this.inventoryOpen) {
      this.hud.showToast('🐶 Transformado en perro no puedes usar objetos (ladra con [T] o clic).', 2.4);
      return;
    }
    const next = typeof force === 'boolean' ? force : !this.inventoryOpen;
    this.inventoryOpen = next;
    inventoryModal?.classList.toggle('hidden', !next);
    if (next) {
      this.hud.setPhoneOpen(false);
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.hud.renderInventoryModal({
        player: this.player,
        medsCollected: this.medsCollected,
        medsTotal: this.medsTotal,
        score: this.score,
        world: this.world,
        friend: this.friend,
      });
    } else {
      this.requestLock();
    }
    this.updatePointerHint();
  }

  onKeyDown(e) {
    if (e.repeat) return;

    if (this.state === 'INTRO') {
      this.carIntro?.setDriveKey(e.code, true);
      if (e.code === 'KeyT') {
        this.toggleVoiceChat();
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        if (!multiplayer.isActive || multiplayer.isHost) {
          this.finishIntro();
        }
      }
      return;
    }

    if (e.code === 'KeyI' && this.state === 'PLAYING') {
      this.toggleInventory();
      return;
    }

    if (e.code === 'KeyT' && this.state === 'PLAYING') {
      if (this.player.isDog) {
        this.performDogBark(true);
      } else {
        this.toggleVoiceChat();
      }
      return;
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.optionsOpen) {
        this.closeOptions(false);
        return;
      }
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
      if (this.player.isDog) {
        this.hud.showToast('🐶 Como perro no puedes lanzar piedras.', 2.0);
      } else {
        this.throwDistractionRock();
      }
    }

    if (e.code === 'KeyR' && this.state === 'PLAYING') {
      if (this.player.isDog) return;
      const equipped = this.player.getEquippedItem();
      const canReloadEquipped =
        (equipped === 'shotgun' && this.player.hasShotgun && this.player.shotgunMag < this.player.shotgunMagSize && this.player.shotgunReserve > 0) ||
        (equipped === 'vsk' && this.player.hasVsk && this.player.vskMag < this.player.vskMagSize && this.player.vskReserve > 0);
      const hasDownedAlly = this.companions.some((c) => !c.alive && this.player.position.distanceTo(c.position) < 3.4);
      const friendClose = this.friend.state === 'FOLLOWING' && this.player.position.distanceTo(this.friend.position) < 3.0;
      if (this.player.carryingFriend || hasDownedAlly) {
        this.toggleCarryFriend();
      } else if (canReloadEquipped) {
        if (equipped === 'shotgun') this.reloadShotgun();
        else this.reloadVsk();
      } else if (friendClose) {
        this.toggleCarryFriend();
      } else if (equipped === 'shotgun') {
        this.reloadShotgun();
      } else if (equipped === 'vsk') {
        this.reloadVsk();
      }
    }

    if (e.code === 'KeyG' && this.state === 'PLAYING') {
      this.setCompanionsFollow(!this.companionsFollow, true);
    }

    if (this.state === 'PLAYING' && !this.player.isDog) {
      if (e.code === 'Digit1') this.selectInventorySlot(0, true);
      if (e.code === 'Digit2') this.selectInventorySlot(1, true);
      if (e.code === 'Digit3') this.selectInventorySlot(2, true);
      if (e.code === 'Digit4') this.selectInventorySlot(3, true);
      if (e.code === 'Digit5') this.selectInventorySlot(4, true);
    }
  }

  performDogBark(showToast = false) {
    if (!this.player.triggerBark()) return;
    if (showToast) this.hud.showToast('🐶 ¡Guau, guau!', 1.4);
    if (multiplayer.isActive) {
      multiplayer.sendRelay('dog_bark', {
        x: +this.player.position.x.toFixed(2),
        y: +this.player.position.y.toFixed(2),
        z: +this.player.position.z.toFixed(2),
      });
    }
  }

  selectInventorySlot(idx, activate = false) {
    if (this.player.isDog) return;
    const already = this.player.activeSlot === idx;
    this.player.activeSlot = idx;
    const item = this.player.getEquippedItem();
    if (activate && (((item === 'flashlight' || item === 'shotgun' || item === 'vsk' || item === 'bow') && already) || item === 'bandages')) {
      this.useActiveInventorySlot();
    }
  }

  useActiveInventorySlot() {
    if (this.inventoryOpen || this.player.downed || this.player.dead) return;
    if (this.player.isDog) {
      this.performDogBark(true);
      return;
    }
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
    } else if (item === 'vsk') {
      this.fireVsk();
    } else if (item === 'bow') {
      this.fireBow();
    } else if (item === 'crucifix') {
      this.player.crucifixThrustTimer = 0.55;
      this.hud.showToast('✝️ Mantienes el Crucifijo en alto: los cuadrúpedos cercanos huirán de ti.', 2.6);
    }
  }

  reloadVsk() {
    if (!this.player.hasVsk || this.player.carryingFriend || this.player.dead || this.player.downed || this.player.isDog) return;
    if (this.player.vskReloadTimer > 0) return;
    if (this.player.vskMag >= this.player.vskMagSize) {
      this.hud.showToast('El Rifle VSK ya tiene el cargador lleno (30/30).', 2.0);
      return;
    }
    if (this.player.vskReserve <= 0) {
      this.hud.showToast('No te quedan balas VSK de reserva.', 2.2);
      return;
    }
    if (this.player.triggerVskReload()) {
      soundSystem.playVskReload(this.player.position);
      this.hud.showToast('Recargando Rifle VSK...', 1.6);
    }
  }

  applyEnemyGunHit(enemy, hitY, baseDmg, shooterPos, headMult = 2.0) {
    let mult = 1.0;
    let pts = 75;
    let headshot = false;
    const headY = enemy.isQuadruped ? 0.78 : 1.48;
    const legY = enemy.isQuadruped ? 0.25 : 0.78;
    if (hitY >= headY) {
      mult = headMult;
      pts = 150;
      headshot = true;
    } else if (hitY < legY) {
      mult = 0.65;
      pts = 40;
    }
    const dmg = Math.round(baseDmg * mult);
    const died = enemy.takeDamage(dmg, shooterPos);
    if (multiplayer.isActive && !multiplayer.isHost) {
      multiplayer.sendRelay('enemy_hit', { id: enemy.id, dmg, fx: shooterPos.x, fz: shooterPos.z });
    }
    if (died) pts += 100;
    this.score += pts;
    const bloodY = enemy.position.y + THREE.MathUtils.clamp(hitY, 0.25, enemy.isQuadruped ? 1.0 : 1.75);
    this.spawnBloodBurst(new THREE.Vector3(enemy.position.x, bloodY, enemy.position.z));
    return { died, pts, headshot };
  }

  fireVsk() {
    if (!this.player.hasVsk || this.player.carryingFriend || this.player.dead || this.player.downed || this.player.isDog) return;
    if (this.player.vskCooldown > 0 || this.player.vskReloadTimer > 0) return;
    if (this.player.vskMag <= 0) {
      if (this.player.vskReserve > 0) {
        this.reloadVsk();
      } else {
        this.hud.showToast('Sin balas VSK. Busca cajas de armamento en el mapa.', 2.4);
      }
      return;
    }

    this.player.vskMag--;
    this.player.triggerVskAnim();
    soundSystem.playVskShot();

    const p = this.player.position;
    for (const enemy of this.enemies) {
      if (!enemy.dead && enemy.position.distanceTo(p) < 30) {
        enemy.hearDistraction(p);
      }
    }

    const camPos = this.camera.position;
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const muzzleOrigin = camPos.clone().addScaledVector(lookDir, 0.8);
    muzzleOrigin.y -= 0.12;
    this.spawnShotgunPellets(muzzleOrigin, lookDir, 2, 0.035);

    // Impacto preciso de rifle automático hasta 38m (prioriza al enemigo más cercano en la mira)
    let bestEnemy = null;
    let bestDist = Infinity;
    let bestHitY = 1.1;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const aimY = enemy.isQuadruped ? 0.55 : 1.1;
      const centerPos = new THREE.Vector3(enemy.position.x, enemy.position.y + aimY, enemy.position.z);
      const toEnemy = centerPos.clone().sub(camPos);
      const dist = toEnemy.length();
      if (dist > 38 || dist < 0.2 || dist >= bestDist) continue;
      toEnemy.divideScalar(dist);
      if (lookDir.dot(toEnemy) < 0.96) continue;
      if (lineBlockedByObstacles(p.x, p.z, enemy.position.x, enemy.position.z, this.world)) continue;
      bestEnemy = enemy;
      bestDist = dist;
      bestHitY = camPos.y + lookDir.y * dist - enemy.position.y;
    }

    if (bestEnemy) {
      const baseDmg = THREE.MathUtils.lerp(38, 26, Math.min(1, bestDist / 38));
      const { died, pts, headshot } = this.applyEnemyGunHit(bestEnemy, bestHitY, baseDmg, p, 1.85);
      if (headshot) this.hud.showToast(`🎯 ¡TIRO EN LA CABEZA! +${pts} pts`, 1.8);
      else if (died) this.hud.showToast(`¡Abatiste un enemigo con VSK! +${pts} pts`, 1.8);
    }

    if (multiplayer.isActive) {
      multiplayer.sendRelay('fire_shotgun', {
        ox: muzzleOrigin.x, oy: muzzleOrigin.y, oz: muzzleOrigin.z,
        dx: lookDir.x, dy: lookDir.y, dz: lookDir.z,
        isVsk: true,
      });
    }
  }

  fireBow() {
    if (!this.player.hasBow || this.player.carryingFriend || this.player.dead || this.player.downed || this.player.isDog) return;
    if (this.player.bowCooldown > 0) return;
    if ((this.player.bowArrows ?? 0) <= 0) {
      this.hud.showToast('Sin flechas. Abre cajas de armamento para conseguir más.', 2.4);
      return;
    }

    this.player.bowArrows--;
    this.player.triggerBowAnim();
    soundSystem.playBowShot();

    // El arco es silencioso a larga distancia; solo alerta enemigos muy cercanos (< 9m)
    const p = this.player.position;
    for (const enemy of this.enemies) {
      if (!enemy.dead && enemy.position.distanceTo(p) < 9) {
        enemy.hearDistraction(p);
      }
    }

    const camPos = this.camera.position;
    const lookDir = new THREE.Vector3();
    this.camera.getWorldDirection(lookDir);
    const origin = camPos.clone().addScaledVector(lookDir, 0.72);
    origin.y -= 0.08;
    this.spawnArrowProjectile(origin, lookDir, true);

    if (multiplayer.isActive) {
      multiplayer.sendRelay('fire_shotgun', {
        ox: origin.x, oy: origin.y, oz: origin.z,
        dx: lookDir.x, dy: lookDir.y, dz: lookDir.z,
        isBow: true,
      });
    }
  }

  spawnArrowProjectile(origin, dir, fromLocal = true) {
    const vfx = getSharedVfx();
    const arrowMesh = new THREE.Mesh(vfx.arrowGeo, vfx.arrowMat);
    arrowMesh.position.copy(origin);
    arrowMesh.lookAt(origin.clone().add(dir));
    this.scene.add(arrowMesh);
    this.arrowProjectiles.push({
      mesh: arrowMesh,
      vx: dir.x * 46,
      vy: dir.y * 46 + 1.2,
      vz: dir.z * 46,
      ttl: 2.2,
      fromLocal,
    });
  }

  reloadShotgun() {
    if (!this.player.hasShotgun || this.player.carryingFriend || this.player.dead || this.player.downed || this.player.isDog) return;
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
      soundSystem.playShotgunReload(this.player.position);
      this.hud.showToast('Recargando escopeta...', 1.8);
    }
  }

  fireShotgun() {
    if (!this.player.hasShotgun || this.player.carryingFriend || this.player.dead || this.player.downed || this.player.isDog) return;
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
      const aimY = enemy.isQuadruped ? 0.55 : 1.1;
      const centerPos = new THREE.Vector3(enemy.position.x, enemy.position.y + aimY, enemy.position.z);
      const toEnemy = centerPos.clone().sub(camPos);
      const dist = toEnemy.length();
      if (dist > 15 || dist < 0.2) continue;
      toEnemy.divideScalar(dist);

      const dot = lookDir.dot(toEnemy);
      if (dot < 0.90) continue;
      if (lineBlockedByObstacles(p.x, p.z, enemy.position.x, enemy.position.z, this.world)) continue;

      // Zona de impacto según altura del rayo donde cruza al enemigo
      const hitY = camPos.y + lookDir.y * dist - enemy.position.y;
      const baseDmg = (1 - dist / 17) * 95 + 30;
      const { died, pts, headshot: isHead } = this.applyEnemyGunHit(enemy, hitY, baseDmg, p, 2.0);
      if (isHead) headshot = true;
      pointsGained += pts;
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

  spawnShotgunPellets(origin, dir, count = 10, spread = 0.16) {
    const vfx = getSharedVfx();
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(vfx.pelletGeo, vfx.pelletMat);
      const spreadDir = dir.clone();
      spreadDir.x += (Math.random() - 0.5) * spread;
      spreadDir.y += (Math.random() - 0.5) * spread * 0.75;
      spreadDir.z += (Math.random() - 0.5) * spread;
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
    const vfx = getSharedVfx();
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(vfx.bloodGeo, vfx.bloodMat);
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
    if (this.player.isDog || this.player.downed || this.player.dead) return;
    if (this.player.rocks <= 0) {
      this.hud.showToast('No tienes piedras. Recoge piedras del suelo con E.', 2.5);
      return;
    }
    const throwDur = this.player.triggerThrow();
    if (!throwDur) return;

    const vfx = getSharedVfx();
    const rock = new THREE.Mesh(vfx.rockGeo, vfx.rockMat);
    rock.castShadow = false;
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
    const vfx = getSharedVfx();
    const rock = new THREE.Mesh(vfx.rockGeo, vfx.rockMat);
    rock.castShadow = false;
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

  async startGame() {
    soundSystem.ensureContext();
    soundSystem.ensureShotgunBuffer();
    this.requestLock();
    if (this.selectedMap === 'maze' || this.selectedMap === 'slum') {
      const targetMap = this.selectedMap;
      if (targetMap === 'slum') await modelRegistry.ensureModel('slumVillage');
      this.fadeTransition(() => {
        this.optionsOpen = false;
        document.getElementById('menu-options-view')?.classList.add('hidden');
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
          `${this.world?.fullMoon ? '🌕 ¡MODO LUNA LLENA! Neblina espesa cercana, menor visión y más monstruos · ' : ''}${targetMap === 'slum' ? 'Nivel 3: Barrio Maldito' : 'Nivel 2: Laberinto Nocturno'}. Busca la Pala y el Encendedor para quemar los 4 huesos malditos.`,
          6.8
        );
      });
      return;
    }
    this.fadeTransition(() => {
      this.optionsOpen = false;
      document.getElementById('menu-options-view')?.classList.add('hidden');
      startScreen.classList.add('hidden');
      if (this.hasPlayedSolo || this.loadedMapId !== 'rescue') {
        const freshSeed = Math.floor(Math.random() * 999999) + 1;
        this.loadMapLevel('rescue', freshSeed);
      }
      this.hasPlayedSolo = true;
      this.resetMission();
      this.state = 'INTRO';
      this.hud.setPlayingVisible(false);
      const seatInfo = this.carIntro?.configureSeats({ driverChar: 'Sebas', localChar: 'Sebas', isDriver: true });
      const bannerEl = introOverlay?.querySelector('.intro-banner');
      if (bannerEl) {
        bannerEl.textContent = `EN CAMINO A VILLAGORGONA • CONDUCE: ${seatInfo?.driverChar || 'SEBAS'} (WASD manejar · Ratón mirar)`;
      }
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

  finishIntro(fromNet = false) {
    if (this.state !== 'INTRO' || this._fading) return;
    if (multiplayer.isActive && !multiplayer.isHost && !fromNet) return;
    if (multiplayer.isActive && multiplayer.isHost) {
      multiplayer.sendRelay('intro_finish', {});
    }
    soundSystem.stopIntroVoice();
    this.fadeTransition(() => {
      this.carIntro?.stop();
      introOverlay?.classList.add('hidden');
      soundSystem.startAmbience();
      if (!multiplayer.isActive) {
        this.resetMission();
      }
      this.state = 'PLAYING';
      document.activeElement?.blur?.();
      this.hud.setPlayingVisible(true);
      this.requestLock();
      this.updatePointerHint();
      if (multiplayer.isActive) {
        const myChar = multiplayer.getSelfCharacter();
        const botNames = multiplayer.getBotCharacterIds();
        this.hud.showToast(
          `${this.world?.fullMoon ? '🌕 ¡LUNA LLENA! Neblina densa y más monstruos · ' : ''}Sala ${multiplayer.room?.code || ''} (Nivel 1: Rescate): Todos bajaron del carro. Juegas como ${myChar}. ${
            botNames.length ? `Bots IA: ${botNames.join(', ')}.` : '¡Equipo completo!'
          }`,
          6.2
        );
      } else {
        this.hud.showToast(
          `${this.world?.fullMoon ? '🌕 ¡NOCHE DE LUNA LLENA! Neblina espesa cercana, visión corta y más monstruos · ' : ''}Sebas, llegaron en carro con Brayan, Wiliam y Albeiro. Explora los caminos del bosque hacia Villagorgona.`,
          6.2
        );
      }
    });
  }

  pauseGame() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.optionsOpen = false;
    document.getElementById('menu-options-view')?.classList.add('hidden');
    this.hud.setPhoneOpen(false);
    pauseScreen.classList.remove('hidden');
    this.updatePointerHint();
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    this.optionsOpen = false;
    document.getElementById('menu-options-view')?.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    this.state = 'PLAYING';
    this.requestLock();
    this.updatePointerHint();
  }

  restartGame(fromNet = false, netSeed = null) {
    if (multiplayer.isActive && !multiplayer.isHost && !fromNet) {
      this.hud.showToast('Solo el anfitrión de la sala puede reiniciar la partida.', 2.8);
      return;
    }
    const freshSeed = netSeed || (Math.floor(Math.random() * 999999) + 1);
    if (multiplayer.isActive && multiplayer.isHost && !fromNet) {
      multiplayer.sendRelay('game_restart', { seed: freshSeed });
    }
    this.optionsOpen = false;
    document.getElementById('menu-options-view')?.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    victoryScreen.classList.add('hidden');
    this.loadMapLevel(this.loadedMapId || 'rescue', freshSeed);
    if (multiplayer.isActive) {
      this.setupMultiplayerActors();
    }
    this.resetMission();
    this.state = 'PLAYING';
    this.hud.setPlayingVisible(true);
    this.requestLock();
    this.updatePointerHint();
    this.hud.showToast(
      `${this.world?.fullMoon ? '🌕 ¡LUNA LLENA! Neblina densa y más monstruos · ' : ''}Misión reiniciada con nuevo laberinto del bosque. ¡Usa C para agacharte!`,
      4.8
    );
  }

  loadSavedOptions() {
    try {
      const raw = localStorage.getItem('5hunter_opts_v1');
      if (!raw) return;
      const opts = JSON.parse(raw);
      if (Number.isFinite(opts.masterVol)) soundSystem.setMasterVolume(opts.masterVol);
      if (Number.isFinite(opts.voiceVol)) soundSystem.setVoiceVolume(opts.voiceVol);
      if (Number.isFinite(opts.sensitivity)) this.mouseSensitivity = opts.sensitivity;
      if (typeof opts.muted === 'boolean') soundSystem.setMuted(opts.muted);
      if (typeof opts.micDeviceId === 'string') this.selectedMicId = opts.micDeviceId;
      if (typeof opts.audioOutputId === 'string') {
        this.selectedOutputId = opts.audioOutputId;
        soundSystem.setAudioOutputDevice(this.selectedOutputId);
      }
    } catch {}
  }

  saveOptions() {
    try {
      localStorage.setItem('5hunter_opts_v1', JSON.stringify({
        masterVol: soundSystem.masterVolume,
        voiceVol: soundSystem.voiceVolume,
        sensitivity: this.mouseSensitivity,
        muted: soundSystem.muted,
        micDeviceId: this.selectedMicId || '',
        audioOutputId: this.selectedOutputId || '',
      }));
    } catch {}
  }

  showMenuSubscreen(view) {
    this.activeMenuScreen = view;
    if (view !== 'options') {
      this.optionsOpen = false;
      document.getElementById('menu-options-view')?.classList.add('hidden');
    }
    document.getElementById('menu-home-view')?.classList.toggle('hidden', view !== 'home');
    document.getElementById('menu-solo-view')?.classList.toggle('hidden', view !== 'solo');
    document.getElementById('menu-mp-view')?.classList.toggle('hidden', view !== 'group');
    document.getElementById('menu-guide-view')?.classList.toggle('hidden', view !== 'guide');
    if (view === 'group' && !multiplayer.isActive) {
      multiplayer.listRooms();
    }
  }

  syncOptionsUi() {
    const masterSlider = document.getElementById('opt-master-vol');
    const masterVal = document.getElementById('opt-master-val');
    const voiceSlider = document.getElementById('opt-voice-vol');
    const voiceVal = document.getElementById('opt-voice-val');
    const sensSlider = document.getElementById('opt-sensitivity');
    const sensVal = document.getElementById('opt-sens-val');
    if (masterSlider && masterVal) {
      const pct = Math.round(soundSystem.masterVolume * 100);
      masterSlider.value = String(pct);
      masterVal.textContent = `${pct}%`;
    }
    if (voiceSlider && voiceVal) {
      const pct = Math.round(soundSystem.voiceVolume * 100);
      voiceSlider.value = String(pct);
      voiceVal.textContent = `${pct}%`;
    }
    if (sensSlider && sensVal) {
      sensSlider.value = String(Math.round(this.mouseSensitivity * 100));
      sensVal.textContent = `${this.mouseSensitivity.toFixed(1)}x`;
    }
    const muteBtn = document.getElementById('btn-opt-mute');
    if (muteBtn) {
      muteBtn.classList.toggle('muted', soundSystem.muted);
      muteBtn.textContent = soundSystem.muted ? '🔇 SILENCIADO' : '🔊 ACTIVO';
    }
    this.updateMicButtonsUi();
  }

  openOptions(returnTarget = 'menu') {
    this.optionsReturnTarget = returnTarget;
    this.optionsOpen = true;
    const modal = document.getElementById('menu-options-view');
    const backBtn = document.getElementById('btn-options-back');
    const resumeBtn = document.getElementById('btn-options-resume');
    if (returnTarget === 'pause') {
      pauseScreen.classList.add('hidden');
      if (document.pointerLockElement) document.exitPointerLock?.();
      if (backBtn) backBtn.textContent = '← VOLVER A PAUSA';
      resumeBtn?.classList.remove('hidden');
    } else {
      this.activeMenuScreen = 'options';
      if (backBtn) backBtn.textContent = '← VOLVER AL MENÚ';
      resumeBtn?.classList.add('hidden');
    }
    modal?.classList.remove('hidden');
    this.syncOptionsUi();
    this.refreshAudioDevices();
  }

  closeOptions(resumeGameplay = false) {
    this.optionsOpen = false;
    document.getElementById('menu-options-view')?.classList.add('hidden');
    if (this.optionsReturnTarget === 'pause' && this.state === 'PAUSED') {
      if (resumeGameplay) {
        this.resumeGame();
      } else {
        pauseScreen.classList.remove('hidden');
      }
      return;
    }
    if (this.state === 'MENU') {
      this.showMenuSubscreen('home');
    }
  }

  async refreshAudioDevices() {
    const micSelect = document.getElementById('opt-mic-device');
    const outSelect = document.getElementById('opt-audio-output');
    const outStatus = document.getElementById('opt-output-status');
    if (!navigator.mediaDevices?.enumerateDevices) {
      if (micSelect) micSelect.innerHTML = '<option value="">Micrófono predeterminado (no listado)</option>';
      if (outSelect) outSelect.innerHTML = '<option value="">Salida predeterminada del sistema</option>';
      return;
    }
    let devices = [];
    try {
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch {
      devices = [];
    }

    if (micSelect) {
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      micSelect.innerHTML = '';
      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = '🎙️ Predeterminado del sistema';
      micSelect.appendChild(defOpt);
      let hasSelected = !this.selectedMicId;
      inputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Micrófono ${idx + 1} (pulsa Probar para ver nombre)`;
        if (dev.deviceId && dev.deviceId === this.selectedMicId) hasSelected = true;
        micSelect.appendChild(opt);
      });
      if (!hasSelected) {
        this.selectedMicId = '';
        this.saveOptions();
      }
      micSelect.value = this.selectedMicId || '';
    }

    const sinkSupported =
      typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.setSinkId === 'function';
    if (outSelect) {
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      outSelect.innerHTML = '';
      const defOut = document.createElement('option');
      defOut.value = '';
      defOut.textContent = '🎧 Predeterminado del sistema';
      outSelect.appendChild(defOut);
      let hasOut = !this.selectedOutputId;
      outputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Salida de audio ${idx + 1}`;
        if (dev.deviceId && dev.deviceId === this.selectedOutputId) hasOut = true;
        outSelect.appendChild(opt);
      });
      if (!hasOut) {
        this.selectedOutputId = '';
        this.saveOptions();
      }
      outSelect.value = this.selectedOutputId || '';
      outSelect.disabled = !sinkSupported && outputs.length <= 1;
    }
    if (outStatus) {
      outStatus.textContent = sinkSupported
        ? 'Cambia entre audífonos y parlantes al instante'
        : 'Este navegador usa la salida de audio predeterminada del sistema';
    }
  }

  bindMenuAndOptionsUI() {
    document.getElementById('btn-menu-solo')?.addEventListener('click', () => {
      soundSystem.ensureContext();
      this.showMenuSubscreen('solo');
    });
    document.getElementById('btn-menu-group')?.addEventListener('click', () => {
      soundSystem.ensureContext();
      this.showMenuSubscreen('group');
    });
    document.getElementById('btn-menu-options')?.addEventListener('click', () => {
      soundSystem.ensureContext();
      this.openOptions('menu');
    });
    document.getElementById('btn-menu-guide')?.addEventListener('click', () => {
      soundSystem.ensureContext();
      this.showMenuSubscreen('guide');
    });

    document.getElementById('btn-solo-back')?.addEventListener('click', () => this.showMenuSubscreen('home'));
    document.getElementById('btn-options-back')?.addEventListener('click', () => this.closeOptions(false));
    document.getElementById('btn-options-resume')?.addEventListener('click', () => this.closeOptions(true));
    document.getElementById('btn-guide-back')?.addEventListener('click', () => this.showMenuSubscreen('home'));

    const masterSlider = document.getElementById('opt-master-vol');
    const masterVal = document.getElementById('opt-master-val');
    const voiceSlider = document.getElementById('opt-voice-vol');
    const voiceVal = document.getElementById('opt-voice-val');
    const sensSlider = document.getElementById('opt-sensitivity');
    const sensVal = document.getElementById('opt-sens-val');
    const muteBtn = document.getElementById('btn-opt-mute');

    muteBtn?.addEventListener('click', () => {
      soundSystem.setMuted(!soundSystem.muted);
      if (!soundSystem.muted) soundSystem.ensureContext();
      this.syncOptionsUi();
      this.saveOptions();
    });

    if (masterSlider && masterVal) {
      const pct = Math.round(soundSystem.masterVolume * 100);
      masterSlider.value = String(pct);
      masterVal.textContent = `${pct}%`;
      masterSlider.addEventListener('input', () => {
        const v = Number(masterSlider.value) / 100;
        if (soundSystem.muted && v > 0) {
          soundSystem.setMuted(false);
        }
        soundSystem.setMasterVolume(v);
        masterVal.textContent = `${masterSlider.value}%`;
        this.syncOptionsUi();
        this.saveOptions();
      });
    }

    if (voiceSlider && voiceVal) {
      const pct = Math.round(soundSystem.voiceVolume * 100);
      voiceSlider.value = String(pct);
      voiceVal.textContent = `${pct}%`;
      voiceSlider.addEventListener('input', () => {
        const v = Number(voiceSlider.value) / 100;
        soundSystem.setVoiceVolume(v);
        voiceVal.textContent = `${voiceSlider.value}%`;
        this.saveOptions();
      });
    }

    if (sensSlider && sensVal) {
      sensSlider.value = String(Math.round(this.mouseSensitivity * 100));
      sensVal.textContent = `${this.mouseSensitivity.toFixed(1)}x`;
      sensSlider.addEventListener('input', () => {
        const s = Number(sensSlider.value) / 100;
        this.mouseSensitivity = s;
        if (this.player) this.player.mouseSensitivity = s;
        sensVal.textContent = `${s.toFixed(1)}x`;
        this.saveOptions();
      });
    }

    const micSelect = document.getElementById('opt-mic-device');
    micSelect?.addEventListener('change', async () => {
      this.selectedMicId = micSelect.value || '';
      this.saveOptions();
      if (this.micActive) {
        await this.toggleVoiceChat(true);
        await this.toggleVoiceChat(false);
      } else {
        this.setMicFeedback('🎙️ Micrófono seleccionado. Pulsa "Probar micrófono" o [T] para activarlo.');
      }
    });

    const outSelect = document.getElementById('opt-audio-output');
    outSelect?.addEventListener('change', async () => {
      this.selectedOutputId = outSelect.value || '';
      this.saveOptions();
      const ok = await soundSystem.setAudioOutputDevice(this.selectedOutputId);
      const outStatus = document.getElementById('opt-output-status');
      if (outStatus) {
        outStatus.textContent = ok
          ? '✅ Salida de audio actualizada'
          : '⚠️ Tu navegador mantiene la salida predeterminada del sistema';
      }
    });

    document.getElementById('btn-opt-refresh-mic')?.addEventListener('click', () => this.refreshAudioDevices());
    document.getElementById('btn-opt-refresh-audio')?.addEventListener('click', () => this.refreshAudioDevices());
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.refreshAudioDevices());

    const optMicVu = document.getElementById('opt-mic-vu');
    if (optMicVu) optMicVu.innerHTML = this.createVuBarsHtml(16);
    document.getElementById('btn-opt-mic-test')?.addEventListener('click', () => this.toggleVoiceChat(false));
    this.syncOptionsUi();
    this.refreshAudioDevices();
  }

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  createVuBarsHtml(count = 10) {
    let html = '';
    for (let i = 0; i < count; i++) {
      const tier = i >= count * 0.75 ? 'high' : i >= count * 0.45 ? 'mid' : 'low';
      html += `<span class="vu-bar ${tier}"></span>`;
    }
    return html;
  }

  applyVuLevel(container, level) {
    if (!container) return;
    const bars = container.children;
    const total = bars.length;
    if (!total) return;
    const litCount = level > 0.025 ? Math.max(1, Math.round(Math.min(1, level) * total)) : 0;
    for (let i = 0; i < total; i++) {
      bars[i].classList.toggle('lit', i < litCount);
    }
  }

  updateMicButtonsUi() {
    for (const id of ['btn-room-mic', 'btn-opt-mic-test']) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      btn.classList.toggle('active', this.micActive);
      if (id === 'btn-room-mic') {
        btn.textContent = this.micActive ? '🎙️ MIC ACTIVO' : '🎙️ ACTIVAR MIC';
      } else {
        btn.textContent = this.micActive ? '🎙️ DETENER PRUEBA' : 'PROBAR MICRÓFONO';
      }
    }
  }

  bindMultiplayerUI() {
    const joinCreate = document.getElementById('mp-join-create');
    const roomView = document.getElementById('mp-room-view');
    const btnBack = document.getElementById('btn-mp-back');
    const btnCreate = document.getElementById('btn-mp-create');
    const btnJoin = document.getElementById('btn-mp-join');
    const btnRefresh = document.getElementById('btn-mp-refresh');
    const btnCopy = document.getElementById('btn-mp-copy');
    const btnMpStart = document.getElementById('btn-mp-start');
    const btnLeave = document.getElementById('btn-mp-leave');
    const btnRoomMic = document.getElementById('btn-room-mic');
    const roomMapSelect = document.getElementById('mp-room-map-select');
    const createMapSelect = document.getElementById('mp-create-map');
    const publicToggle = document.getElementById('mp-public-toggle');
    const nameInput = document.getElementById('mp-name-input');
    const codeInput = document.getElementById('mp-code-input');
    const errEl = document.getElementById('mp-error');
    const mapCards = document.querySelectorAll('#map-selector .map-card');

    mapCards.forEach((card) => {
      card.addEventListener('click', () => {
        const mapId = ['maze', 'slum'].includes(card.dataset.map) ? card.dataset.map : 'rescue';
        if (multiplayer.isActive) {
          if (multiplayer.isHost) multiplayer.selectMap(mapId);
          return;
        }
        this.selectedMap = mapId;
        if (createMapSelect) createMapSelect.value = mapId;
        mapCards.forEach((c) => c.classList.toggle('active', c === card));
      });
    });

    const showErr = (msg) => {
      if (!errEl) return;
      errEl.textContent = msg || '';
      errEl.classList.toggle('hidden', !msg);
    };

    const netPill = document.getElementById('mp-net-pill');

    btnBack?.addEventListener('click', () => {
      if (multiplayer.isActive) {
        multiplayer.leaveRoom();
      }
      if (netPill) netPill.textContent = 'MODO LISTO';
      showErr('');
      this.showMenuSubscreen('home');
    });

    btnCreate?.addEventListener('click', () => {
      showErr('');
      const chosenMap = createMapSelect?.value || this.selectedMap;
      const isPub = publicToggle ? publicToggle.checked : true;
      multiplayer.createRoom(nameInput?.value.trim() || 'Anfitrión', 'Sebas', chosenMap, isPub);
    });

    btnJoin?.addEventListener('click', () => {
      showErr('');
      multiplayer.joinRoom(codeInput?.value || '', nameInput?.value.trim() || 'Jugador');
    });

    btnRefresh?.addEventListener('click', () => {
      showErr('');
      multiplayer.listRooms();
    });

    roomMapSelect?.addEventListener('change', () => {
      if (multiplayer.isActive && multiplayer.isHost) {
        multiplayer.selectMap(roomMapSelect.value);
      }
    });

    btnRoomMic?.addEventListener('click', () => this.toggleVoiceChat(false));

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
      multiplayer.listRooms();
    });

    soundSystem.setNetBroadcast((ev) => {
      if (multiplayer.isActive) multiplayer.sendRelay('sound_event', ev);
    });
    soundSystem.onVoiceToast = (toast) => {
      if (toast && this.hud) this.hud.showToast(toast, 3.0);
    };

    multiplayer.on('room_error', (msg) => showErr(msg));
    multiplayer.on('rooms_list', (rooms) => this.renderRoomsList(rooms));
    multiplayer.on('room_update', (room) => this.renderMpRoom(room));
    multiplayer.on('game_started', () => this.startMultiplayerGame());

    multiplayer.on('net:game_victory', ({ data }) => {
      if (this.state !== 'VICTORY') {
        this.triggerVictory(data || {});
      }
    });

    multiplayer.on('net:game_over', ({ data }) => {
      if (this.state !== 'GAMEOVER') {
        this.triggerGameOver(data?.reason || 'La misión ha fracasado.', true);
      }
    });

    multiplayer.on('net:game_restart', ({ data }) => {
      this.restartGame(true, data?.seed || null);
    });

    multiplayer.on('net:sound_event', ({ data }) => {
      if (data && (this.state === 'PLAYING' || this.state === 'INTRO' || this.state === 'VICTORY')) {
        soundSystem.playFromNetwork(data);
      }
    });

    multiplayer.on('net:player_state', ({ from, data }) => {
      const rp = this.remotePlayers.get(from);
      if (rp) rp.applyNetState(data);
    });

    multiplayer.on('net:fire_shotgun', ({ data }) => {
      if (!data) return;
      const origin = new THREE.Vector3(data.ox, data.oy, data.oz);
      const dir = new THREE.Vector3(data.dx, data.dy, data.dz);
      if (data.isBow) {
        this.spawnArrowProjectile(origin, dir, false);
        soundSystem.playBowShot(origin);
      } else if (data.isVsk) {
        this.spawnShotgunPellets(origin, dir, 2, 0.035);
        soundSystem.playVskShot(origin);
      } else {
        this.spawnShotgunPellets(origin, dir, 6);
        soundSystem.playSfx('shotgun_fire', 0.65, 0.16, origin, { sync: false });
      }
    });

    multiplayer.on('net:revive_target', ({ from, data }) => {
      if (!data) return;
      if (data.kind === 'player' && data.targetId === multiplayer.selfId) {
        this.player.revive(50);
        const revName = data.reviverName || this.getPlayerDisplayName(from) || 'Tu compañero';
        this.hud.showToast(`💉 ¡${revName} te revivió!`, 3.5);
      } else if (data.kind === 'bot' && multiplayer.isHost) {
        const comp = this.companions.find((c) => c.name === data.name);
        if (comp?.downed) {
          comp.revive(50);
          this.hud.showToast(`💉 ${comp.name} fue reanimado.`, 3.0);
        }
      }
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

    multiplayer.on('net:wake_juancho', ({ from, data }) => {
      if (this.friend.state === 'SEDATED') {
        this.triggerJuanchoHorde(data?.wakerId || from || null);
      }
    });

    multiplayer.on('net:juancho_follow', ({ from, data }) => {
      const leaderId = data?.leaderId || from || null;
      if (!leaderId || this.friend.state !== 'FOLLOWING') return;
      this.friend.followTargetId = leaderId;
      const leaderName = this.getPlayerDisplayName(leaderId);
      if (leaderId === multiplayer.selfId) {
        this.hud.showToast('🤝 ¡Juancho ahora te sigue a ti! Guíalo hacia las estelas verdes.', 3.2);
      } else {
        this.hud.showToast(`🤝 Juancho ahora sigue a ${leaderName}.`, 2.8);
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

    multiplayer.on('net:witch_spell_hit', ({ data }) => {
      if (!data || data.targetId !== multiplayer.selfId || this.state !== 'PLAYING') return;
      if (data.isTransform) {
        this.player.transformToDog(data.duration || 60);
      } else {
        this.player.takeDamage(data.dmg || 22);
        this.hud.showToast('⚡ ¡El rayo de la Bruja te impactó!', 2.8);
      }
    });

    multiplayer.on('net:enemy_throw_liquid', ({ data }) => {
      if (!data || this.state !== 'PLAYING') return;
      this.spawnEnemyLiquidProjectile(
        new THREE.Vector3(data.ex, data.ey, data.ez),
        new THREE.Vector3(data.tx, data.ty, data.tz),
        true
      );
    });

    multiplayer.on('net:crucifix_consumed', ({ data }) => {
      if (!data || data.targetId !== multiplayer.selfId) return;
      const res = this.player.consumeCrucifixUse();
      if (res?.burned) {
        soundSystem.playCrucifixBurn(this.player.position);
        this.hud.showToast('🔥 ¡El Crucifijo ardió en llamas tras su 3er uso y se consumió por completo!', 4.2);
      } else if (res) {
        this.hud.showToast(`✝️ ¡El Crucifijo espantó al Acechador! (Te quedan ${res.remaining}/3 usos)`, 3.4);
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

    multiplayer.on('net:intro_car', ({ data }) => {
      if (this.state === 'INTRO' && !multiplayer.isHost) {
        this.carIntro?.applyNetDriveState(data);
      }
    });

    multiplayer.on('net:intro_finish', () => {
      if (this.state === 'INTRO') {
        this.finishIntro(true);
      }
    });

    multiplayer.on('net:voice_level', ({ from, data }) => {
      this.voiceLevels.set(from, {
        level: Math.max(0, Math.min(1, Number(data?.level) || 0)),
        ts: performance.now(),
      });
    });

    multiplayer.on('net:voice_audio', ({ from, data }) => {
      const rp = this.remotePlayers.get(from);
      const roomPl = multiplayer.room?.players?.find((p) => p.id === from);
      if (this.state === 'INTRO' && roomPl?.character) {
        this.carIntro?.markCharSpeaking(roomPl.character, 750);
      }
      if (rp?.isDog) {
        soundSystem.playDogBark(rp.position);
        return;
      }
      if (!data?.audio) return;
      soundSystem.playRemoteVoiceAudio(from, data.audio, this.state === 'PLAYING' ? rp?.position : null);
      if (rp?.speakSprite) {
        rp.speakSprite.visible = true;
        setTimeout(() => { if (rp.speakSprite) rp.speakSprite.visible = false; }, 600);
      }
    });
  }

  renderRoomsList(rooms = []) {
    const listEl = document.getElementById('mp-rooms-list');
    if (!listEl) return;
    if (!rooms.length) {
      listEl.innerHTML = '<div class="mp-rooms-empty">No hay salas públicas activas ahora mismo. ¡Crea una sala nueva!</div>';
      return;
    }
    const mapNames = {
      rescue: '🌲 Villagorgona',
      maze: '🧱 Laberinto Bruja',
      slum: '🏚️ Barrio Maldito',
    };
    listEl.innerHTML = '';
    for (const r of rooms) {
      const row = document.createElement('div');
      row.className = 'mp-room-row';
      const disabled = r.started || r.playerCount >= (r.maxPlayers || 4);
      row.innerHTML = `
        <div class="mp-room-row-info">
          <div class="mp-room-row-title">Sala ${this.escapeHtml(r.code)} · ${this.escapeHtml(r.hostName)}</div>
          <div class="mp-room-row-meta">${mapNames[r.mapId] || '🌲 Villagorgona'} · ${r.playerCount}/${r.maxPlayers || 4} cazadores · ${r.started ? 'En partida' : 'En espera'}</div>
        </div>
        <button class="online-cta-btn mp-room-join-btn" ${disabled ? 'disabled' : ''}>${r.started ? 'JUGANDO' : r.playerCount >= 4 ? 'LLENA' : 'UNIRSE'}</button>
      `;
      const btn = row.querySelector('button');
      if (btn && !disabled) {
        btn.addEventListener('click', () => {
          const nameInput = document.getElementById('mp-name-input');
          multiplayer.joinRoom(r.code, nameInput?.value.trim() || 'Jugador');
        });
      }
      listEl.appendChild(row);
    }
  }

  setMicFeedback(msg, isError = false) {
    const errEl = document.getElementById('mp-error');
    if (errEl && this.state === 'MENU' && this.activeMenuScreen === 'mp') {
      errEl.textContent = msg || '';
      errEl.classList.toggle('hidden', !msg);
    }
    const optCard = document.querySelector('.opt-mic-card');
    if (optCard) {
      let note = optCard.querySelector('.opt-mic-status');
      if (!note) {
        note = document.createElement('div');
        note.className = 'opt-mic-status';
        note.style.cssText = 'font-size:12px;margin-top:6px;opacity:0.9;';
        optCard.appendChild(note);
      }
      note.textContent = msg || '';
      note.style.color = isError ? '#fca5a5' : '#86efac';
    }
    if (msg && this.state === 'PLAYING' && this.hud) {
      this.hud.showToast(msg, 3.2);
    }
  }

  async toggleVoiceChat(silentToast = false) {
    if (this.micActive) {
      this.micActive = false;
      this.localVoiceLevel = 0;
      clearTimeout(this.micSliceTimer);
      this.micSliceTimer = null;
      try { if (this.micRecorder?.state === 'recording') this.micRecorder.stop(); } catch {}
      try { this.micAudioCtx?.close(); } catch {}
      this.micStream?.getTracks()?.forEach((t) => t.stop());
      this.micRecorder = null;
      this.micStream = null;
      this.micAnalyser = null;
      this.micDataArray = null;
      this.micAudioCtx = null;
      this.updateMicButtonsUi();
      if (multiplayer.isActive) multiplayer.sendRelay('voice_level', { level: 0 });
      this.setMicFeedback(silentToast ? '' : '🎙️ Micrófono desactivado.');
      return;
    }

    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      this.setMicFeedback('El micrófono requiere HTTPS para activarse en el navegador.', true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setMicFeedback('Tu navegador o contexto actual no permite acceder al micrófono.', true);
      return;
    }

    // Crear/reanudar AudioContext dentro del clic del usuario para que el analizador no quede suspendido
    let pendingCtx = null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        pendingCtx = new AudioCtx();
        if (pendingCtx.state === 'suspended') {
          pendingCtx.resume().catch(() => {});
        }
      }
    } catch {}

    try {
      this.setMicFeedback('');
      let stream;
      if (this.selectedMicId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: this.selectedMicId } } });
        } catch (devErr) {
          if (devErr?.name === 'OverconstrainedError' || devErr?.name === 'NotFoundError') {
            this.selectedMicId = '';
            this.saveOptions();
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } else {
            throw devErr;
          }
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      this.micStream = stream;
      this.micActive = true;
      this.refreshAudioDevices();

      // Analizador en tiempo real para las barras de voz (VU meter) en sala y opciones
      try {
        if (pendingCtx) {
          if (pendingCtx.state === 'suspended') await pendingCtx.resume().catch(() => {});
          this.micAudioCtx = pendingCtx;
          const src = this.micAudioCtx.createMediaStreamSource(stream);
          this.micAnalyser = this.micAudioCtx.createAnalyser();
          this.micAnalyser.fftSize = 256;
          this.micDataArray = new Uint8Array(this.micAnalyser.fftSize);
          src.connect(this.micAnalyser);
        }
      } catch {}

      this.updateMicButtonsUi();

      const supportedMime = typeof MediaRecorder !== 'undefined'
        ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => {
            try { return MediaRecorder.isTypeSupported?.(t); } catch { return false; }
          })
        : null;

      if (typeof MediaRecorder !== 'undefined') {
        const startSlice = () => {
          if (!this.micActive || !this.micStream) return;
          const chunks = [];
          let recorder;
          try {
            recorder = supportedMime
              ? new MediaRecorder(this.micStream, { mimeType: supportedMime })
              : new MediaRecorder(this.micStream);
          } catch {
            return;
          }
          this.micRecorder = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onstop = () => {
            if (!this.micActive) return;
            const blob = new Blob(chunks, { type: recorder.mimeType || supportedMime || 'audio/webm' });
            if (blob.size >= 180) {
              if (this.state === 'PLAYING' && this.player?.isDog) {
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
              } else if (multiplayer.isActive) {
                const reader = new FileReader();
                reader.onloadend = () => {
                  if (typeof reader.result === 'string' && (!this.player?.isDog || this.state === 'MENU')) {
                    multiplayer.sendRelay('voice_audio', { audio: reader.result });
                  }
                };
                reader.readAsDataURL(blob);
              }
            }
            if (this.micActive) startSlice();
          };
          try {
            recorder.start();
            this.micSliceTimer = setTimeout(() => {
              if (recorder.state === 'recording') {
                try { recorder.stop(); } catch {}
              }
            }, 420);
          } catch {}
        };
        startSlice();
      }
      this.setMicFeedback(
        silentToast ? '' : '🎙️ Micrófono activado (habla para probar o presiona T para silenciar).'
      );
    } catch (err) {
      this.micActive = false;
      try { pendingCtx?.close(); } catch {}
      this.updateMicButtonsUi();
      const reason =
        err?.name === 'NotAllowedError'
          ? 'Permiso de micrófono denegado en el navegador.'
          : err?.name === 'NotFoundError'
          ? 'No se detectó ningún micrófono conectado.'
          : 'No se pudo acceder al micrófono.';
      this.setMicFeedback(reason, true);
    }
  }

  updateLobbyVoiceMeter() {
    let rawLevel = 0;
    if (this.micActive && this.micAnalyser && this.micDataArray) {
      this.micAnalyser.getByteTimeDomainData(this.micDataArray);
      let sumSq = 0;
      for (let i = 0; i < this.micDataArray.length; i++) {
        const v = (this.micDataArray[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.micDataArray.length);
      rawLevel = Math.min(1, Math.max(0, (rms - 0.015) * 6.5));
    }
    this.localVoiceLevel = Math.max(rawLevel, this.localVoiceLevel * 0.82);

    const optVu = document.getElementById('opt-mic-vu');
    if (optVu) this.applyVuLevel(optVu, this.localVoiceLevel);

    if (multiplayer.isActive) {
      const now = performance.now();
      if (this.micActive && now - this.lastVoiceLevelEmit > 85) {
        this.lastVoiceLevelEmit = now;
        multiplayer.sendRelay('voice_level', { level: Number(this.localVoiceLevel.toFixed(2)) });
      }
      document.querySelectorAll('#mp-char-grid .voice-vu-meter[data-vu-peer]').forEach((vuEl) => {
        const peerId = vuEl.dataset.vuPeer;
        if (!peerId) {
          this.applyVuLevel(vuEl, 0);
          return;
        }
        let lvl = 0;
        if (peerId === multiplayer.selfId) {
          lvl = this.localVoiceLevel;
        } else {
          const entry = this.voiceLevels.get(peerId);
          if (entry && now - entry.ts < 550) lvl = entry.level;
        }
        this.applyVuLevel(vuEl, lvl);
      });
    }
  }

  renderMpRoom(room) {
    const joinCreate = document.getElementById('mp-join-create');
    const roomView = document.getElementById('mp-room-view');
    const codeBadge = document.getElementById('mp-room-code');
    const playerListEl = document.getElementById('mp-player-list');
    const grid = document.getElementById('mp-char-grid');
    const btnMpStart = document.getElementById('btn-mp-start');
    const waitNote = document.getElementById('mp-wait-note');
    const roomMapSelect = document.getElementById('mp-room-map-select');

    if (!room) {
      roomView?.classList.add('hidden');
      joinCreate?.classList.remove('hidden');
      return;
    }

    const netPill = document.getElementById('mp-net-pill');
    if (netPill) {
      netPill.textContent = multiplayer.mode === 'ws' ? 'ONLINE · SALA ACTIVA' : 'SALA LOCAL ACTIVA';
    }
    joinCreate?.classList.add('hidden');
    roomView?.classList.remove('hidden');
    if (codeBadge) codeBadge.textContent = room.code;
    if (btnMpStart) btnMpStart.classList.toggle('hidden', !multiplayer.isHost);
    if (waitNote) waitNote.classList.toggle('hidden', multiplayer.isHost);

    const activeMap = room.mapId || 'rescue';
    this.selectedMap = activeMap;
    if (roomMapSelect) {
      roomMapSelect.value = activeMap;
      roomMapSelect.disabled = !multiplayer.isHost;
    }
    document.querySelectorAll('#map-selector .map-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.map === activeMap);
    });

    // Columna izquierda: listado de nombres que van entrando + bots IA restantes
    if (playerListEl) {
      playerListEl.innerHTML = '';
      for (const pl of room.players) {
        const isMe = pl.id === multiplayer.selfId;
        const row = document.createElement('div');
        row.className = `mp-player-row${isMe ? ' me' : ''}`;
        row.innerHTML = `
          <div class="mp-player-name">${pl.isHost ? '👑 ' : ''}${this.escapeHtml(pl.name)}${isMe ? ' (Tú)' : ''}</div>
          <span class="mp-player-char-tag">${this.escapeHtml(pl.character)}</span>
        `;
        playerListEl.appendChild(row);
      }
      const botIds = multiplayer.getBotCharacterIds();
      for (const bId of botIds) {
        const row = document.createElement('div');
        row.className = 'mp-player-row bot';
        row.innerHTML = `
          <div class="mp-player-name">🤖 Bot IA (${bId})</div>
          <span class="mp-player-char-tag">Auto</span>
        `;
        playerListEl.appendChild(row);
      }
    }

    // Columna derecha: Cara 3D estática + selección + barras de voz debajo de cada personaje
    if (!grid) return;
    grid.innerHTML = '';
    for (const ch of PLAYABLE_CHARACTERS) {
      const owner = room.players.find((p) => p.character === ch.id);
      const isMine = owner?.id === multiplayer.selfId;
      const isTaken = Boolean(owner && !isMine);
      const portraitSrc = this.characterPortraits?.[ch.id] || '';

      const card = document.createElement('div');
      card.className = `mp-char-card-v2${isMine ? ' mine' : ''}${isTaken ? ' taken' : ''}`;
      card.innerHTML = `
        <div class="mp-char-top">
          <div class="mp-char-portrait-wrap">
            ${
              portraitSrc
                ? `<img class="mp-char-portrait" src="${portraitSrc}" alt="Cara 3D de ${ch.id}" />`
                : `<span class="mp-char-portrait-fallback">${ch.id[0]}</span>`
            }
          </div>
          <div class="mp-char-meta">
            <div class="mp-char-name">${ch.id}</div>
            <div class="mp-char-role">${ch.role}</div>
            <div class="mp-char-owner">${
              isMine ? `★ Tú (${this.escapeHtml(owner.name)})` : isTaken ? `👤 ${this.escapeHtml(owner.name)}` : '🤖 Bot IA'
            }</div>
          </div>
        </div>
        <div class="voice-vu-wrap" title="Nivel de voz en vivo">
          <span class="voice-vu-icon">${owner ? '🎙️' : '🤖'}</span>
          <div class="voice-vu-meter" data-vu-peer="${owner ? this.escapeHtml(owner.id) : ''}">${this.createVuBarsHtml(10)}</div>
        </div>
      `;
      if (!isTaken && !isMine) {
        card.addEventListener('click', () => multiplayer.selectCharacter(ch.id));
      }
      grid.appendChild(card);
    }
    this.updateMicButtonsUi();
  }

  loadMapLevel(mapId, seed = 12345) {
    if (mapId === this.loadedMapId && seed === this.loadedSeed) return;

    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }

    const builder =
      mapId === 'slum'
        ? new SlumWorldBuilder(this.scene, seed)
        : mapId === 'maze'
        ? new MazeWorldBuilder(this.scene, seed)
        : new WorldBuilder(this.scene, seed);
    this.world = builder.build();
    this.loadedMapId = mapId;
    this.loadedSeed = seed;

    // Reutilizar el PlayerController existente (evita duplicar listeners KeyL/KeyV/KeyC en window)
    this.player.world = this.world;
    this.scene.add(this.camera, this.player.group, this.player.flashlight, this.player.flashlightTarget);
    this.friend = new FriendFollower(this.scene, this.world);

    const sebasSpawn = this.world.spawnPositions?.Sebas;
    if (sebasSpawn) {
      this.player.spawnX = sebasSpawn.x;
      this.player.spawnZ = sebasSpawn.z;
      this.player.spawnRotY = sebasSpawn.rotY ?? 0;
    }

    if (mapId === 'maze' || mapId === 'slum') {
      this.friend.state = 'EXTRACTED';
      this.friend.group.visible = false;
      this.friend.matMesh.visible = false;

      const warriorKeys = ['warrior1', 'warrior2', 'warrior3', 'warriorDemon'];
      const patrolList = [...(this.world.enemyPatrols || [])];
      if (this.world.fullMoon) {
        const seedAnchors = patrolList.slice(1, 4);
        seedAnchors.forEach((base, exIdx) => {
          patrolList.push({
            id: `${base.id}-moon-${exIdx}`,
            points: base.points.slice().reverse(),
          });
        });
      }
      this.enemies = patrolList.map(
        (p, idx) => {
          const isBossWitch = idx === 0;
          const enemy = new EnemyAgent(this.scene, this.world, {
            id: p.id,
            isBoss: isBossWitch,
            modelKey: isBossWitch ? 'witch' : warriorKeys[idx % warriorKeys.length],
            patrolPoints: p.points,
            speed: isBossWitch ? 2.8 : 2.5 + (idx % 3) * 0.2,
            chaseSpeed: isBossWitch ? 6.1 : 5.8,
            damage: isBossWitch ? 26 : 15,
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
      this.bindQuadrupedCallbacks();
    } else {
      const { enemies, wifeBoss } = createVillageEnemies(this.scene, this.world);
      this.enemies = enemies;
      this.wifeBoss = wifeBoss;
      this.bindQuadrupedCallbacks();
    }

    this.companions = this.world.companions.map(
      (c, idx) => new CompanionAgent(this.world, c, idx)
    );
    this.wiliam = this.companions.find((c) => c.name === 'Wiliam') ?? null;
    this.ensureNearMist();
    this.applyQualityMode(this.resolvedQuality);
    this.warmUpSceneGpu();
  }

  bindQuadrupedCallbacks() {
    if (!Array.isArray(this.enemies)) return;
    for (const e of this.enemies) {
      e.onRemoteWitchSpell = (targetId, isTransform, dmg, duration = 60) => {
        if (multiplayer.isActive) {
          multiplayer.sendRelay('witch_spell_hit', { targetId, isTransform, dmg, duration });
        }
      };
      e.onThrowLiquid = (enemy, target) => {
        if (!target?.position) return;
        const start = new THREE.Vector3(
          enemy.position.x + Math.sin(enemy.yaw) * 0.45,
          enemy.position.y + 1.45,
          enemy.position.z + Math.cos(enemy.yaw) * 0.45
        );
        const end = new THREE.Vector3(target.position.x, target.position.y + 1.25, target.position.z);
        this.spawnEnemyLiquidProjectile(start, end, false);
        if (multiplayer.isActive) {
          multiplayer.sendRelay('enemy_throw_liquid', {
            ex: +start.x.toFixed(2), ey: +start.y.toFixed(2), ez: +start.z.toFixed(2),
            tx: +end.x.toFixed(2), ty: +end.y.toFixed(2), tz: +end.z.toFixed(2),
          });
        }
      };
      if (!e.isQuadruped) continue;
      e.onFlybyScare = () => {
        soundSystem.playMonsterSighting(e.position);
        this.hud.showToast('👁️ ¡Algo acaba de cruzar corriendo entre los árboles!', 2.6);
      };
      e.onAbductStart = (victim) => {
        const isMe = victim === this.player;
        this.hud.showToast(
          isMe
            ? '💀 ¡El Acechador te atrapó y te arrastra al bosque! ¡Dispara para soltarte!'
            : `⚠️ ¡El Acechador se llevó a ${victim?.name || 'un compañero'} lejos hacia el bosque!`,
          4.2
        );
      };
      e.onAbductEnd = (victim, rescued) => {
        const isMe = victim === this.player;
        this.hud.showToast(
          rescued
            ? `💥 ¡El Acechador soltó a ${isMe ? 'ti' : victim?.name || 'tu amigo'} y huyó!`
            : `🌲 ¡El Acechador dejó a ${isMe ? 'ti' : victim?.name || 'tu amigo'} tirado lejos de los demás!`,
          3.6
        );
      };
      e.onCrucifixRepel = (_enemy, holder) => {
        if (!holder || holder === this.player) {
          const res = this.player.consumeCrucifixUse();
          if (res?.burned) {
            soundSystem.playCrucifixBurn(this.player.position);
            this.hud.showToast('🔥 ¡El Crucifijo ardió en llamas tras su 3er uso y se consumió por completo!', 4.2);
          } else if (res) {
            this.hud.showToast(`✝️ ¡El Crucifijo espantó al Acechador! (Te quedan ${res.remaining}/3 usos)`, 3.4);
          } else {
            this.hud.showToast('✝️ ¡El Crucifijo espantó al Acechador y salió huyendo!', 3.2);
          }
        } else if (holder?.id) {
          multiplayer.sendRelay('crucifix_consumed', { targetId: holder.id });
          this.hud.showToast(`✝️ ¡El Crucifijo de ${holder.playerName || 'un compañero'} espantó al Acechador!`, 3.2);
        }
      };
    }
  }

  /**
   * Sistema anti-lag integral: sube texturas a VRAM, pre-instancia pool de demonios
   * y compila todos los shaders (incluso objetos ocultos/culled/VFX) antes de jugar.
   */
  warmUpSceneGpu() {
    if (!this.renderer || !this.scene || !this.camera) return;

    modelRegistry.warmUpTextures(this.renderer);

    // Subir también cualquier textura creada en el propio escenario (carretera, terreno, sprites)
    const texSeen = new Set();
    this.scene.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
          const t = m[k];
          if (t && t.isTexture && !texSeen.has(t)) {
            texSeen.add(t);
            try { this.renderer.initTexture(t); } catch {}
          }
        }
      }
    });

    // Pre-clonar demonios de horda en el mapa 1 para evitar tirones al despertar a Juancho
    let poolList = [];
    if (!this.world?.isMazeLevel) {
      poolList = prewarmDemonPool(this.scene, this.world, 6);
    } else {
      clearDemonPool();
    }

    // Mallas temporales de VFX compartidas para precompilar sus shaders
    const vfx = getSharedVfx();
    const warmupVfxGroup = new THREE.Group();
    warmupVfxGroup.add(
      new THREE.Mesh(vfx.pelletGeo, vfx.pelletMat),
      new THREE.Mesh(vfx.bloodGeo, vfx.bloodMat),
      new THREE.Mesh(vfx.rockGeo, vfx.rockMat)
    );
    this.scene.add(warmupVfxGroup);

    // Guardar visibilidad y mostrar temporalmente todo para que renderer.compile() compile el 100% de shaders
    const savedStates = [];
    const revealTemporarily = (obj) => {
      if (!obj || obj.visible) return;
      savedStates.push([obj, false]);
      obj.visible = true;
    };

    this.scene.traverse((obj) => {
      if (obj !== this.scene && !obj.visible) {
        revealTemporarily(obj);
      }
    });
    for (const d of poolList) revealTemporarily(d.group);

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoUpdate = this.renderer.shadowMap.autoUpdate;
    const warmRt = new THREE.WebGLRenderTarget(16, 16);
    try {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.compile(this.scene, this.camera);
      this.renderer.setRenderTarget(warmRt);
      this.renderer.render(this.scene, this.camera);
    } catch {
    } finally {
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.shadowMap.autoUpdate = prevAutoUpdate;
      warmRt.dispose();
      this.scene.remove(warmupVfxGroup);
      for (const [obj, prevVis] of savedStates) {
        obj.visible = prevVis;
      }
    }
  }

  async startMultiplayerGame() {
    soundSystem.ensureContext();
    soundSystem.ensureShotgunBuffer();
    const mpMapId = multiplayer.room?.mapId || 'rescue';
    if (mpMapId === 'slum') await modelRegistry.ensureModel('slumVillage');
    this.fadeTransition(() => {
      this.optionsOpen = false;
      document.getElementById('menu-options-view')?.classList.add('hidden');
      startScreen.classList.add('hidden');
      const mapId = multiplayer.room?.mapId || 'rescue';
      const seed = multiplayer.room?.mazeSeed || 12345;
      this.loadMapLevel(mapId, seed);
      this.setupMultiplayerActors();
      this.resetMission();

      // Contrato 01 (rescue): iniciar todos dentro del carro con el líder de la sala manejando
      if (mapId === 'rescue') {
        const hostPlayer = multiplayer.room?.players?.find((p) => p.isHost);
        const driverChar = hostPlayer?.character || 'Sebas';
        const myChar = multiplayer.getSelfCharacter();
        const seatInfo = this.carIntro?.configureSeats({
          driverChar,
          localChar: myChar,
          isDriver: multiplayer.isHost,
        });
        this.state = 'INTRO';
        this.hud.setPlayingVisible(false);
        const bannerEl = introOverlay?.querySelector('.intro-banner');
        if (bannerEl) {
          bannerEl.textContent = multiplayer.isHost
            ? `EN CAMINO A VILLAGORGONA • CONDUCES TÚ (${driverChar}) · WASD manejar · T voz`
            : `EN CAMINO A VILLAGORGONA • CONDUCE: ${hostPlayer?.name || 'Líder'} (${driverChar}) · PUESTO: ${myChar} (${seatInfo?.seatLabel || 'Pasajero'})`;
        }
        btnSkipIntro?.classList.toggle('hidden', !multiplayer.isHost);
        btnContinueIntro?.classList.add('hidden');
        introOverlay?.classList.remove('hidden');
        this.carIntro?.start();
        this.requestLock();
        soundSystem.playIntroVoice(() => {
          if (this.state !== 'INTRO') return;
          btnSkipIntro?.classList.add('hidden');
          if (multiplayer.isHost) {
            btnContinueIntro?.classList.remove('hidden');
            if (document.pointerLockElement) document.exitPointerLock?.();
          }
        });
        return;
      }

      introOverlay?.classList.add('hidden');
      soundSystem.startAmbience();
      if (mapId === 'maze' || mapId === 'slum') this.setCompanionsFollow(true, false);
      this.state = 'PLAYING';
      document.activeElement?.blur?.();
      this.hud.setPlayingVisible(true);
      this.requestLock();
      this.updatePointerHint();
      const myChar = multiplayer.getSelfCharacter();
      const botNames = multiplayer.getBotCharacterIds();
      const mapLabel = mapId === 'slum' ? 'Nivel 3: Barrio Maldito' : 'Nivel 2: Laberinto';
      this.hud.showToast(
        `${this.world?.fullMoon ? '🌕 ¡LUNA LLENA! Neblina espesa y más monstruos · ' : ''}Sala ${multiplayer.room.code} (${mapLabel}): Juegas como ${myChar}. ${
          botNames.length ? `Bots IA: ${botNames.join(', ')}.` : '¡Equipo completo!'
        }`,
        6.0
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

  getPlayerDisplayName(peerId) {
    if (!peerId || peerId === multiplayer.selfId) return null;
    const rp = this.remotePlayers.get(peerId);
    if (rp) return rp.playerName || rp.character || 'Compañero';
    const roomPl = multiplayer.room?.players?.find((p) => p.id === peerId);
    return roomPl?.name || roomPl?.character || 'Compañero';
  }

  triggerJuanchoHorde(wakerId = null) {
    this.friend.wakeUp(wakerId || multiplayer.selfId);
    if (this.world.exitBeacon) this.world.exitBeacon.visible = true;
    if (this.world.hordeTrailGroup) this.world.hordeTrailGroup.visible = true;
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
    this.hud.showToast('¡Juancho despertó! Sigan las estelas de luz verde hasta el carro (E cerca de Juancho para que te siga).', 6.5);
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
        downed: Boolean(this.player.downed),
        alive: !this.player.dead && !this.player.downed,
        crouch: this.player.crouching,
        sprint: this.player.sprinting,
        flash: this.player.flashlightOn,
        carry: this.player.carryingFriend,
        anim: this.player.currentAnimState || 'idle',
        gun: Boolean(
          (this.player.hasShotgun && this.player.getEquippedItem() === 'shotgun') ||
          (this.player.hasVsk && this.player.getEquippedItem() === 'vsk')
        ),
        bow: Boolean(this.player.hasBow && this.player.getEquippedItem() === 'bow'),
        crucifix: this.player.hasCrucifixActive(),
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
            d: Boolean(c.downed),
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
            followId: this.friend.followTargetId || null,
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
            abductId: e.abductTarget
              ? (e.abductTarget === this.player
                  ? multiplayer.selfId
                  : (e.abductTarget.id || e.abductTarget.name || null))
              : null,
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
        comp.downed = Boolean(b.d);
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
      if (f.followId !== undefined) this.friend.followTargetId = f.followId;
      if (f.st === 'FOLLOWING') {
        if (this.world?.exitBeacon) this.world.exitBeacon.visible = true;
        if (this.world?.hordeTrailGroup) this.world.hordeTrailGroup.visible = true;
      }
    }

    if (Array.isArray(state.enemies)) {
      let selfAbductingEnemy = null;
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

        if (ed.abductId && !ed.dead) {
          let victim = null;
          if (ed.abductId === multiplayer.selfId) victim = this.player;
          else victim = this.remotePlayers.get(ed.abductId) || this.companions.find((c) => c.name === ed.abductId) || (ed.abductId === 'Juancho' ? this.friend : null);
          enemy.abductTarget = victim;
          if (victim === this.player) selfAbductingEnemy = enemy;
        } else if (enemy.abductTarget) {
          if (enemy.abductTarget.abductedBy === enemy) enemy.abductTarget.abductedBy = null;
          enemy.abductTarget = null;
        }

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

      if (selfAbductingEnemy) {
        if (this.player.abductedBy !== selfAbductingEnemy) {
          this.player.abductedBy = selfAbductingEnemy;
          this.hud.showToast('💀 ¡El Acechador te atrapó y te arrastra al bosque! ¡Dispara para soltarte!', 4.2);
        }
      } else if (this.player.abductedBy) {
        this.player.abductedBy = null;
        resolveCircleCollisions(this.player.position, this.player.radius, this.world.colliders);
        this.player.position.y = getTerrainHeight(this.player.position.x, this.player.position.z);
        this.hud.showToast('💥 ¡Te liberaste del Acechador!', 3.0);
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
    this.sightedMonsters.clear();
    this.monsterSightCooldown = 0;
    this.ambientHorrorTimer = 14 + Math.random() * 12;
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
    for (const liq of this.enemyLiquids) {
      this.scene.remove(liq.mesh);
    }
    this.enemyLiquids = [];
    for (const ar of this.arrowProjectiles) {
      this.scene.remove(ar.mesh);
    }
    this.arrowProjectiles = [];
    for (const pt of this.pelletTracers) {
      this.scene.remove(pt.mesh);
    }
    this.pelletTracers = [];
    for (const bp of this.bloodParticles) {
      this.scene.remove(bp.mesh);
    }
    this.bloodParticles = [];
    this.deathTimer = 0;
    this.reviveHoldProgress = 0;
    this.allDownTimer = 0;
    this._nearbyDownedAlly = null;
    this.hud.setReviveProgress(false);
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
    if (this.world?.exitBeacon) this.world.exitBeacon.visible = false;
    if (this.world?.hordeTrailGroup) this.world.hordeTrailGroup.visible = false;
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
    if (Array.isArray(this.world.craftPickups)) {
      for (const cp of this.world.craftPickups) {
        cp.collected = false;
        cp.mesh.userData.collected = false;
        cp.mesh.visible = true;
      }
    }
    if (Array.isArray(this.world.medkitPickups)) {
      for (const mk of this.world.medkitPickups) {
        mk.collected = false;
        mk.mesh.userData.collected = false;
        mk.mesh.visible = true;
      }
    }
    if (Array.isArray(this.world.gunBoxPickups)) {
      for (const gb of this.world.gunBoxPickups) {
        gb.collected = false;
        gb.mesh.userData.collected = false;
        gb.mesh.visible = true;
      }
    }
    if (Array.isArray(this.world.crucifixPickups)) {
      for (const cr of this.world.crucifixPickups) {
        cr.collected = false;
        cr.mesh.userData.collected = false;
        cr.mesh.visible = true;
      }
    }
    this.world.exitBeacon.visible = false;
  }

  craftBandage() {
    if (this.player.cloth < 1 || this.player.alcohol < 1) {
      this.hud.showToast('Necesitas 1 Tela y 1 Alcohol del mapa para construir una venda.', 2.6);
      return;
    }
    this.player.cloth -= 1;
    this.player.alcohol -= 1;
    this.player.bandages += 1;
    soundSystem.playPickup();
    this.hud.renderInventoryModal({
      player: this.player,
      medsCollected: this.medsCollected,
      medsTotal: this.medsTotal,
      score: this.score,
      world: this.world,
      friend: this.friend,
    });
    this.hud.showToast(`🩹 Construiste 1 Venda (Total: ${this.player.bandages}). Equípala en un slot 1-5 para curarte.`, 3.2);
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
    this._nearbyDownedAlly = null;
    if (this.player.downed || this.player.dead || this.player.isDog) {
      this.hud.setInteractPrompt(this.player.isDog ? '🐶 Transformado en perro · [T / Clic] Ladrar' : null);
      return;
    }
    const p = this.player.position;

    // -1. Compañeros o bots caídos en el suelo (mantener E ~2.8s para revivir)
    if (!this.player.isDog && !this.player.carryingFriend) {
      let closestDowned = null;
      let closestDist = 3.2;
      for (const rp of this.remotePlayers.values()) {
        if (!rp.downed || !rp.position) continue;
        const d = Math.hypot(p.x - rp.position.x, p.z - rp.position.z);
        if (d < closestDist) {
          closestDist = d;
          closestDowned = { kind: 'player', ref: rp, label: rp.playerName || rp.character || 'Compañero', position: rp.position };
        }
      }
      for (const c of this.companions) {
        if (!c.downed || c.alive || c.beingCarried || c.abductedBy) continue;
        const d = Math.hypot(p.x - c.position.x, p.z - c.position.z);
        if (d < closestDist) {
          closestDist = d;
          closestDowned = { kind: 'bot', ref: c, label: c.name, position: c.position };
        }
      }
      if (closestDowned) {
        this._nearbyDownedAlly = closestDowned;
        this.hud.setInteractPrompt(`Mantén [E] para revivir a ${closestDowned.label}`);
        return;
      }
    }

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

    // 2. Amigo raptado (despertar si está sedado, o pedirle que te siga si ya está despierto)
    if (this.friend.state === 'SEDATED') {
      const distFriend = p.distanceTo(this.friend.position);
      if (distFriend < 3.0) {
        if (this.medsCollected >= this.medsTotal) {
          this.hud.setInteractPrompt('Aplicar medicamentos y despertar a Juancho');
          this.pendingAction = () => {
            if (multiplayer.isActive) multiplayer.sendRelay('wake_juancho', { wakerId: multiplayer.selfId });
            this.triggerJuanchoHorde(multiplayer.selfId);
          };
        } else {
          this.hud.setInteractPrompt(
            `Juancho está sedado: faltan medicamentos (${this.medsCollected}/${this.medsTotal})`
          );
        }
        return;
      }
    } else if (multiplayer.isActive && this.friend.state === 'FOLLOWING' && this.friend.alive && !this.friend.beingCarried && !this.player.carryingFriend) {
      const distFriend = p.distanceTo(this.friend.position);
      if (distFriend < 3.2 && this.friend.followTargetId !== multiplayer.selfId) {
        this.hud.setInteractPrompt('Decirle a Juancho que te siga');
        this.pendingAction = () => {
          this.friend.followTargetId = multiplayer.selfId;
          soundSystem.playVoice('j_muchachos', 2.0, 0.95, this.friend.position);
          if (multiplayer.isActive) {
            multiplayer.sendRelay('juancho_follow', { leaderId: multiplayer.selfId });
          }
          this.hud.showToast('🤝 ¡Juancho ahora te sigue a ti! Guíalo hacia las estelas verdes.', 3.2);
        };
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

    // 2.4 Materiales del mapa para construir vendas (Tela y Alcohol)
    if (Array.isArray(this.world.craftPickups)) {
      for (const cp of this.world.craftPickups) {
        if (cp.collected) continue;
        if (Math.hypot(p.x - cp.x, p.z - cp.z) < 2.4) {
          const label = cp.kind === 'cloth' ? 'Tela limpia (+1)' : 'Alcohol antiséptico (+1)';
          this.hud.setInteractPrompt(`Recoger ${label}`);
          this.pendingAction = () => {
            cp.collected = true;
            cp.mesh.userData.collected = true;
            cp.mesh.visible = false;
            if (cp.kind === 'cloth') this.player.cloth++;
            else this.player.alcohol++;
            soundSystem.playPickup();
            const canCraft = this.player.cloth >= 1 && this.player.alcohol >= 1;
            const hint = canCraft
              ? '¡Ya puedes construir 1 Venda en Mochila [I]!'
              : `Tela: ${this.player.cloth} · Alcohol: ${this.player.alcohol}`;
            this.hud.showToast(`Recogiste ${label}. ${hint}`, 3.0);
          };
          return;
        }
      }
    }

    // 2.4b Botiquines 3D (otorgan +1 Venda directa)
    if (Array.isArray(this.world.medkitPickups)) {
      for (const mk of this.world.medkitPickups) {
        if (mk.collected) continue;
        if (Math.hypot(p.x - mk.x, p.z - mk.z) < 2.4) {
          this.hud.setInteractPrompt('Recoger Botiquín (+1 Venda)');
          this.pendingAction = () => {
            mk.collected = true;
            mk.mesh.userData.collected = true;
            mk.mesh.visible = false;
            this.player.bandages += 1;
            soundSystem.playPickup();
            this.hud.showToast(`🩹 Recogiste 1 Botiquín (+1 Venda · Total: ${this.player.bandages}).`, 2.8);
          };
          return;
        }
      }
    }

    // 2.4c Cajas de armamento (Ruleta: Escopeta, Rifle VSK o Arco)
    if (Array.isArray(this.world.gunBoxPickups)) {
      for (const gb of this.world.gunBoxPickups) {
        if (gb.collected) continue;
        if (Math.hypot(p.x - gb.x, p.z - gb.z) < 2.5) {
          this.hud.setInteractPrompt('Abrir Caja de Armamento (Ruleta: Escopeta / VSK / Arco)');
          this.pendingAction = () => this.openWeaponCrateRoulette(gb);
          return;
        }
      }
    }

    // 2.4d Crucifijos sagrados (espantan a los cuadrúpedos al tenerlo equipado)
    if (Array.isArray(this.world.crucifixPickups)) {
      for (const cr of this.world.crucifixPickups) {
        if (cr.collected) continue;
        if (Math.hypot(p.x - cr.x, p.z - cr.z) < 2.5) {
          this.hud.setInteractPrompt('Recoger Crucifijo (Espanta cuadrúpedos)');
          this.pendingAction = () => {
            cr.collected = true;
            cr.mesh.userData.collected = true;
            cr.mesh.visible = false;
            this.player.hasCrucifix = true;
            this.player.crucifixUses = 3;
            this.player.crucifixBurnTimer = 0;
            if (!this.player.hotbar.includes('crucifix')) {
              const emptyIdx = this.player.hotbar.indexOf(null);
              if (emptyIdx !== -1) {
                this.player.hotbar[emptyIdx] = 'crucifix';
                this.player.activeSlot = emptyIdx;
              }
            }
            soundSystem.playPickup();
            this.hud.showToast(
              '✝️ ¡Recogiste el Crucifijo (3 usos)! Mantenlo colocado en tu mano para espantar a los cuadrúpedos.',
              4.6
            );
          };
          return;
        }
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
            const msg = 'Wiliam: "¿Qué miras, pues...?"';
            soundSystem.playVoice('que_miras', 1.5, 0.95, c.position, { toast: msg });
            this.hud.showToast(msg, 3.5);
          } else if (c.name === 'Albeiro') {
            const clip = Math.random() < 0.5 ? 'a_que_mira' : 'a_arriero';
            const msg = clip === 'a_que_mira'
              ? 'Albeiro: "¿Qué mira, sapo? ¿No que muy gei?"'
              : 'Albeiro: "Arriero somos y en el camino nos encontramos."';
            soundSystem.playVoice(clip, 1.5, 0.95, c.position, { toast: msg });
            this.hud.showToast(msg, 3.5);
          } else if (c.name === 'Brayan') {
            const clip = Math.random() < 0.5 ? 'b_camino' : 'b_jueputa';
            const msg = clip === 'b_camino'
              ? 'Brayan: "Si seguimos este camino llegamos..."'
              : 'Brayan: "¡Noo jueputa pana!"';
            soundSystem.playVoice(clip, 1.5, 0.95, c.position, { toast: msg });
            this.hud.showToast(msg, 3.5);
          } else {
            this.hud.showToast(c.line, 5);
          }
        };
        return;
      }
    }

    if (this.player.getEquippedItem() === 'shotgun') {
      if (this.player.shotgunReloadTimer > 0) {
        this.hud.setInteractPrompt(`Recargando escopeta... (${this.player.shotgunReloadTimer.toFixed(1)}s)`);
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
    } else if (this.player.getEquippedItem() === 'vsk') {
      if (this.player.vskReloadTimer > 0) {
        this.hud.setInteractPrompt(`Recargando Rifle VSK... (${this.player.vskReloadTimer.toFixed(1)}s)`);
        return;
      }
      if (this.player.vskMag <= 0) {
        this.hud.setInteractPrompt(
          this.player.vskReserve > 0
            ? 'Sin balas VSK — Presiona R para recargar'
            : 'Sin balas VSK — Busca cajas militares en el mapa'
        );
        return;
      }
    }

    this.hud.setInteractPrompt(null);
  }

  updateWorldEffects(dt) {
    // Parpadeo de fogatas (atenuar intensity por distancia sin cambiar .visible) + Neblina cercana en Luna Llena
    const px = this.player.position.x;
    const pz = this.player.position.z;
    if (this.nearMistGroup) {
      const showMist = Boolean(this.world?.fullMoon);
      this.nearMistGroup.visible = showMist;
      if (showMist && Array.isArray(this.nearMistGroup.userData.puffs)) {
        for (const pf of this.nearMistGroup.userData.puffs) {
          pf.angle += pf.speed * dt;
          const mx = px + Math.cos(pf.angle) * pf.radius;
          const mz = pz + Math.sin(pf.angle) * pf.radius;
          const my = getTerrainHeight(mx, mz) + pf.height + Math.sin(this.elapsedTime * 1.1 + pf.angle) * 0.25;
          pf.sprite.position.set(mx, my, mz);
        }
      }
    }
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
    if (Array.isArray(this.world.crucifixPickups)) {
      for (const cr of this.world.crucifixPickups) {
        if (!cr.collected && cr.spinMesh) {
          cr.spinMesh.rotation.y += dt * 1.4;
        }
      }
    }

    if (this.world.exitBeacon.visible) {
      const pulse = 1 + Math.sin(this.elapsedTime * 4) * 0.08;
      this.world.exitBeacon.scale.setScalar(pulse);
    }

    if (this.world.hordeTrailGroup?.visible) {
      const ud = this.world.hordeTrailGroup.userData;
      if (ud.beamMat) ud.beamMat.opacity = 0.22 + Math.sin(this.elapsedTime * 3.2) * 0.08;
      if (ud.coreMat) ud.coreMat.opacity = 0.62 + Math.sin(this.elapsedTime * 4.5) * 0.2;
      if (Array.isArray(ud.markers)) {
        for (const m of ud.markers) {
          if (m.userData.orb) {
            m.userData.orb.position.y = 1.45 + Math.sin(this.elapsedTime * 3.5 + (m.userData.phase || 0)) * 0.22;
          }
        }
      }
    }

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
          if (enemy.dead) continue;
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

    // Actualizar líquido alucinógeno arrojado por los indios
    for (let i = this.enemyLiquids.length - 1; i >= 0; i--) {
      const liq = this.enemyLiquids[i];
      if (!liq.splashed) {
        liq.vy -= 14 * dt;
        liq.mesh.position.x += liq.vx * dt;
        liq.mesh.position.y += liq.vy * dt;
        liq.mesh.position.z += liq.vz * dt;
        liq.mesh.rotation.x += dt * 7;
        liq.mesh.rotation.z += dt * 5;

        const dToPlayer = Math.hypot(
          liq.mesh.position.x - this.player.position.x,
          liq.mesh.position.z - this.player.position.z
        );
        const hitDirect =
          !this.player.dead &&
          !this.player.isDog &&
          dToPlayer < 1.35 &&
          liq.mesh.position.y <= this.player.position.y + 1.95 &&
          liq.mesh.position.y >= this.player.position.y - 0.2;
        const groundY = getTerrainHeight(liq.mesh.position.x, liq.mesh.position.z);
        if (hitDirect || liq.mesh.position.y <= groundY + 0.14) {
          liq.splashed = true;
          liq.ttl = 0.6;
          liq.mesh.position.y = Math.max(groundY + 0.06, liq.mesh.position.y);
          liq.mesh.scale.set(2.8, 0.25, 2.8);
          soundSystem.playLiquidSplash(liq.mesh.position);
          if (!this.player.dead && !this.player.isDog && dToPlayer < 2.25) {
            this.player.takeDamage(6);
            this.player.triggerDistortion(9.0);
            this.hud.showToast('🧪 ¡Te cayó el líquido tribal! Ves todo distorsionado (9s)...', 4.0);
          }
        }
      } else {
        liq.ttl -= dt;
        if (liq.ttl <= 0) {
          this.scene.remove(liq.mesh);
          this.enemyLiquids.splice(i, 1);
        }
      }
    }

    // Actualizar flechas disparadas con el Arco
    for (let i = this.arrowProjectiles.length - 1; i >= 0; i--) {
      const ar = this.arrowProjectiles[i];
      ar.ttl -= dt;
      ar.vy -= 3.2 * dt;
      const nextX = ar.mesh.position.x + ar.vx * dt;
      const nextY = ar.mesh.position.y + ar.vy * dt;
      const nextZ = ar.mesh.position.z + ar.vz * dt;
      ar.mesh.position.set(nextX, nextY, nextZ);
      ar.mesh.lookAt(nextX + ar.vx, nextY + ar.vy, nextZ + ar.vz);

      let removeArrow = ar.ttl <= 0 || nextY <= getTerrainHeight(nextX, nextZ) + 0.05;
      if (!removeArrow && ar.fromLocal) {
        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          const aimY = enemy.isQuadruped ? 0.58 : 1.05;
          const dXZ = Math.hypot(nextX - enemy.position.x, nextZ - enemy.position.z);
          if (dXZ < 0.85 && Math.abs(nextY - (enemy.position.y + aimY)) < (enemy.isQuadruped ? 0.72 : 1.0)) {
            const hitY = nextY - enemy.position.y;
            const { died, pts, headshot } = this.applyEnemyGunHit(enemy, hitY, 85, this.player.position, 1.9);
            if (headshot) this.hud.showToast(`🏹 ¡FLECHAZO EN LA CABEZA! +${pts} pts`, 2.0);
            else if (died) this.hud.showToast(`🏹 ¡Abatiste a un enemigo con Arco! +${pts} pts`, 2.0);
            else this.hud.showToast(`🏹 ¡Flecha clavada! +${pts} pts`, 1.4);
            removeArrow = true;
            break;
          }
        }
      }
      if (removeArrow) {
        this.scene.remove(ar.mesh);
        this.arrowProjectiles.splice(i, 1);
      }
    }
  }

  updateReviveHold(dt) {
    const target = this._nearbyDownedAlly;
    const canRevive =
      !this.inventoryOpen &&
      !this.player.downed &&
      !this.player.dead &&
      !this.player.isDog &&
      !this.player.carryingFriend &&
      target &&
      this.player.keys.has('KeyE');

    if (!canRevive) {
      this.reviveHoldProgress = 0;
      this.hud.setReviveProgress(false);
      return;
    }

    const d = Math.hypot(this.player.position.x - target.position.x, this.player.position.z - target.position.z);
    if (d > 3.4) {
      this.reviveHoldProgress = 0;
      this.hud.setReviveProgress(false);
      return;
    }

    this.reviveHoldProgress = Math.min(1, this.reviveHoldProgress + dt / 2.8);
    this.hud.setReviveProgress(true, target.label, this.reviveHoldProgress);

    if (this.reviveHoldProgress >= 1) {
      this.reviveHoldProgress = 0;
      this.hud.setReviveProgress(false);
      soundSystem.playRescue();
      const myName = multiplayer.room?.players?.find((p) => p.id === multiplayer.selfId)?.name || this.player.characterId || 'Compañero';
      if (target.kind === 'player') {
        target.ref.downed = false;
        multiplayer.sendRelay('revive_target', {
          kind: 'player',
          targetId: target.ref.id,
          reviverName: myName,
        });
        this.hud.showToast(`💉 ¡Reviviste a ${target.label}!`, 3.5);
      } else {
        if (!multiplayer.isActive || multiplayer.isHost) {
          target.ref.revive(50);
        } else {
          multiplayer.sendRelay('revive_target', { kind: 'bot', name: target.ref.name });
        }
        this.hud.showToast(`💉 ¡Reviviste a ${target.label}!`, 3.5);
      }
    }
  }

  openWeaponCrateRoulette(gb) {
    gb.collected = true;
    gb.mesh.userData.collected = true;
    gb.mesh.visible = false;
    soundSystem.playPickup();
    const pool = ['shotgun', 'vsk', 'bow'];
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.hud.showWeaponRoulette(chosen, soundSystem, () => {
      this.grantRouletteWeapon(chosen, gb.ammo || 60);
    });
  }

  grantRouletteWeapon(weaponKey, vskAmmo = 60) {
    const equipInHotbar = (itemKey) => {
      let slot = this.player.hotbar.indexOf(itemKey);
      if (slot === -1) {
        slot = this.player.hotbar.indexOf(null);
        if (slot !== -1) this.player.hotbar[slot] = itemKey;
      }
      if (slot !== -1) this.player.activeSlot = slot;
    };

    if (weaponKey === 'shotgun') {
      this.player.hasShotgun = true;
      this.player.shotgunReserve += 6;
      equipInHotbar('shotgun');
      this.hud.showToast(`🔫 ¡La Ruleta te dio Escopeta (+6 cartuchos · Reserva: ${this.player.shotgunReserve})!`, 4.0);
    } else if (weaponKey === 'vsk') {
      const firstTime = !this.player.hasVsk;
      this.player.hasVsk = true;
      if (firstTime) {
        this.player.vskMag = this.player.vskMagSize;
        this.player.vskReserve += vskAmmo;
        equipInHotbar('vsk');
        this.hud.showToast(`🎯 ¡La Ruleta te dio Ametralladora VSK (${this.player.vskMag} + ${this.player.vskReserve} balas)!`, 4.2);
      } else {
        this.player.vskReserve += 45;
        this.hud.showToast(`🎯 ¡Rifle VSK repetido: +45 balas (Reserva: ${this.player.vskReserve})!`, 3.4);
      }
    } else if (weaponKey === 'bow') {
      const firstTime = !this.player.hasBow;
      this.player.hasBow = true;
      const gained = firstTime ? 14 : 10;
      this.player.bowArrows += gained;
      equipInHotbar('bow');
      this.hud.showToast(`🏹 ¡La Ruleta te dio el Arco (${this.player.bowArrows} flechas)!`, 4.2);
    }
  }

  spawnEnemyLiquidProjectile(startPos, targetPos, _fromNet = false) {
    const vfx = getSharedVfx();
    const mesh = new THREE.Mesh(vfx.liquidGeo, vfx.liquidMat);
    mesh.position.copy(startPos);
    this.scene.add(mesh);

    const dx = targetPos.x - startPos.x;
    const dy = targetPos.y - startPos.y;
    const dz = targetPos.z - startPos.z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    const speed = 13.5;
    const flightTime = dist / speed;
    this.enemyLiquids.push({
      mesh,
      vx: (dx / dist) * speed,
      vz: (dz / dist) * speed,
      vy: dy / Math.max(0.12, flightTime) + 0.5 * 14 * flightTime,
      splashed: false,
      ttl: 2.5,
    });
  }

  getHumanPlayers() {
    const list = [];
    if (this.player && !this.player.dead && !this.player.downed) list.push(this.player);
    for (const rp of this.remotePlayers.values()) {
      if (rp && rp.alive !== false && !rp.downed && rp.position) list.push(rp);
    }
    return list;
  }

  getNearestHumanDist(pos) {
    let minD = Infinity;
    for (const h of this.getHumanPlayers()) {
      const d = pos.distanceTo(h.position);
      if (d < minD) minD = d;
    }
    return minD;
  }

  checkStoryTriggers() {
    const p = this.player.position;

    if (!this.passedSign && p.z < 61) {
      this.passedSign = true;
      this.hud.showToast(
        'Cruzas el letrero de VILLAGORGONA. ¡Presiona C para entrar en sigilo y escóndete en los arbustos!',
        5.5
      );
    }

    // Solo la autoridad (modo solo o anfitrión) dispara eventos de IA/voces de bots y los sincroniza por red
    if (multiplayer.isActive && !multiplayer.isHost) return;

    // Al entrar algún jugador al sendero del bosque, los compañeros se unen automáticamente
    if (!this.companionsJoined && this.getHumanPlayers().some((h) => h.position.z < 270)) {
      this.companionsJoined = true;
      this.setCompanionsFollow(true, true);
    }

    // Disparadores de voz propios de Wiliam (si algún humano está cerca <= 20m)
    if (this.wiliam && this.wiliam.alive && !this.wiliam.beingCarried) {
      const w = this.wiliam;
      const distToHuman = this.getNearestHumanDist(w.position);
      if (distToHuman <= 20) {
        const vol = 0.95;

        if (!this.enteredForest && w.position.z < 266) {
          this.enteredForest = true;
          soundSystem.playVoice('vamos_pa_dentro', 25, vol, w.position);
        }

        if (!this.sawVillage && w.position.z < 46) {
          this.sawVillage = true;
          const msg = 'Wiliam: "Yo creo que es por aquí..."';
          if (soundSystem.playVoice('por_aqui', 30, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 3.5);
          }
        }

        if (w.sprinting && !this.wasWiliamSprinting) {
          const msg = 'Wiliam: "¡Uy, quítense que voy arriado!"';
          if (soundSystem.playVoice('arriado', 10, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 2.8);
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
              const msg = 'Wiliam: "¡Uy marica, qué es eso?!"';
              if (soundSystem.playVoice('que_es_eso', 4.5, vol, w.position, { toast: msg })) {
                this.hud.showToast(msg, 3.0);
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
            const msg = 'Wiliam: "Pa mí que eso sirve pa algo..."';
            if (soundSystem.playVoice('sirve_pa_algo', 4.5, vol, w.position, { toast: msg })) {
              this.hud.showToast(msg, 3.2);
            }
            break;
          }
        }

        // "¡Hey, cuidado marica!" si algún enemigo entra en sospecha o alerta cerca
        const anyDanger = this.enemies.some(
          (e) => (e.state === 'SUSPICIOUS' || e.state === 'ALERT') && e.position.distanceTo(w.position) < 25
        );
        if (anyDanger) {
          const msg = 'Wiliam: "¡Hey, cuidado marica!"';
          if (soundSystem.playVoice('cuidado', 14, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 2.8);
          }
        }

        // "Esos maricas tan feos" al ver 2+ indígenas en la aldea
        if (!this.sawMultipleUgly && this.seenEnemies.size >= 2 && w.position.z < 30) {
          this.sawMultipleUgly = true;
          const msg = 'Wiliam: "Esos maricas tan feos..."';
          if (soundSystem.playVoice('tan_feos', 30, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 3.2);
          }
        }

        // "¿Ve, y Juancho?" al acercarse al Ranchón del Noroeste donde está sedado
        if (!this.askedAboutJuancho && this.friend.state === 'SEDATED' && w.position.distanceTo(this.friend.position) < 24) {
          this.askedAboutJuancho = true;
          const msg = 'Wiliam: "¿Ve, y Juancho?!"';
          if (soundSystem.playVoice('ve_y_juancho', 30, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 3.5);
          }
        }

        // Comentario ambiental de hambre tras explorar un buen rato en calma
        if (!this.saidHungry && this.elapsedTime > 48 && !anyDanger) {
          this.saidHungry = true;
          const msg = 'Wiliam: "No marica, tengo un hambre..."';
          if (soundSystem.playVoice('tengo_hambre', 30, vol, w.position, { toast: msg })) {
            this.hud.showToast(msg, 3.2);
          }
        }
      } else {
        this.wasWiliamSprinting = false;
      }

      // Reacción de Wiliam al recibir golpes
      if (w.health < this.lastWiliamHp) {
        const hitClip = Math.random() < 0.5 ? 'w_me_pego' : 'w_quejido';
        const msg = hitClip === 'w_me_pego' ? 'Wiliam: "¡Me acabo de pegar ese gonorrea!"' : null;
        if (soundSystem.playVoice(hitClip, 3.5, 0.95, w.position, { toast: msg }) && msg) {
          this.hud.showToast(msg, 2.8);
        }
      }
      this.lastWiliamHp = w.health;
    }

    // Disparadores de voz de Albeiro (si algún humano está cerca <= 20m)
    const albeiro = this.companions.find((c) => c.name === 'Albeiro');
    if (albeiro && albeiro.alive && !albeiro.beingCarried) {
      const dAlb = this.getNearestHumanDist(albeiro.position);
      if (dAlb <= 20) {
        const albVol = 0.95;
        if (albeiro.sprinting && !this.wasAlbeiroSprinting) {
          soundSystem.playVoice('a_arriado', 12, albVol, albeiro.position);
        }
        this.wasAlbeiroSprinting = albeiro.sprinting;
        if (albeiro.position.z < 175 && albeiro.position.z > 130 && Math.random() < 0.012) {
          soundSystem.playVoice('a_por_aqui', 25, albVol, albeiro.position);
        } else if (albeiro.position.z < 36 && albeiro.position.z > 18 && Math.random() < 0.015) {
          soundSystem.playVoice('a_vamos_pa_dentro', 25, albVol, albeiro.position);
        } else if (this.enemies.some((e) => !e.dead && e.position.distanceTo(albeiro.position) < 20)) {
          const msg = 'Albeiro: "¡Marica, qué es eso?!"';
          if (soundSystem.playVoice('a_que_es_eso', 16, albVol, albeiro.position, { toast: msg })) {
            this.hud.showToast(msg, 2.6);
          }
        }
      }
    }

    // Disparadores de voz de Brayan (si algún humano está cerca <= 20m)
    const brayan = this.companions.find((c) => c.name === 'Brayan');
    if (brayan && brayan.alive && !brayan.beingCarried) {
      const dBr = this.getNearestHumanDist(brayan.position);
      if (dBr <= 20) {
        const brVol = 0.95;
        if (brayan.position.z < 245 && brayan.position.z > 90 && Math.random() < 0.01) {
          const msg = 'Brayan: "Si seguimos este camino llegamos..."';
          if (soundSystem.playVoice('b_camino', 28, brVol, brayan.position, { toast: msg })) {
            this.hud.showToast(msg, 3.0);
          }
        } else if (brayan.position.z < 26 && this.friend.state === 'SEDATED' && Math.random() < 0.015) {
          const msg = 'Brayan: "Vee, ¿y dónde está Juancho, marica?"';
          if (soundSystem.playVoice('b_donde_juancho', 28, brVol, brayan.position, { toast: msg })) {
            this.hud.showToast(msg, 3.0);
          }
        } else if (this.enemies.some((e) => !e.dead && e.position.distanceTo(brayan.position) < 20)) {
          const msg = 'Brayan: "¡Ay marica, mira eso!"';
          if (soundSystem.playVoice('b_mira_eso', 16, brVol, brayan.position, { toast: msg })) {
            this.hud.showToast(msg, 2.8);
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
        const isFullMoon = Boolean(this.world?.fullMoon);
        this.hordeWaveTimer = isFullMoon ? 7.5 : 10;
        const aliveDemons = this.enemies.filter((e) => !e.dead && !e.isBoss).length;
        const maxDemons = isFullMoon ? 28 : 20;
        if (aliveDemons < maxDemons) {
          const humans = this.getHumanPlayers();
          const anchor = humans.length ? humans[Math.floor(Math.random() * humans.length)] : this.player;
          const look = new THREE.Vector3();
          this.camera.getWorldDirection(look);
          const extra = spawnDemonReinforcements(this.scene, this.world, anchor.position, look, isFullMoon ? 10 : 6);
          this.enemies.push(...extra);
          soundSystem.playDemonRoar(2.0, anchor.position);
        }
      }
    }

    // Condición de victoria: Nivel 2 (Tótem de la Bruja + regreso al carro) o Nivel 1 (Juancho + carretera)
    if (this.world?.isMazeLevel) {
      if (this.world.hasTotem) {
        if (this.world.exitBeacon) this.world.exitBeacon.visible = true;
        if ((!multiplayer.isActive || multiplayer.isHost) && this.getHumanPlayers().some((h) => h.position.distanceTo(this.world.exitZone) < 6.0)) {
          this.triggerVictory();
        }
      }
    } else if (this.friend.state === 'FOLLOWING' && (!multiplayer.isActive || multiplayer.isHost)) {
      const friendAtExit = this.friend.position.distanceTo(this.world.exitZone) < 7.5;
      const anyHumanAtExit = this.getHumanPlayers().some((h) => h.position.distanceTo(this.world.exitZone) < 6.5);
      if (anyHumanAtExit && friendAtExit) {
        this.triggerVictory();
      }
    }

    // Derrota si matan a Juancho (solo Nivel 1, desde autoridad sincronizada)
    if ((!multiplayer.isActive || multiplayer.isHost) && !this.world?.isMazeLevel && !this.friend.alive && this.state === 'PLAYING') {
      this.triggerGameOver('💀 ¡Mataron a Juancho! No lograste protegerlo de la horda.');
      return;
    }

    // Caída al suelo al llegar a 0 de salud (en lugar de morir al instante)
    if (this.player.health <= 0 && !this.player.downed && this.state === 'PLAYING') {
      this.player.enterDowned();
      soundSystem.playAlert(this.player.position);
      this.hud.showToast('🩸 ¡Caíste al suelo! Espera a que un compañero o bot IA mantenga [E] para revivirte.', 5.5);
      if (!this.world?.isMazeLevel && !this.companionsJoined && !multiplayer.isActive) {
        this.companionsJoined = true;
        this.setCompanionsFollow(true, false);
      }
    }
  }

  triggerGameOver(reason, fromNet = false) {
    if (this.state === 'GAMEOVER') return;
    if (!fromNet && multiplayer.isActive && multiplayer.isHost) {
      multiplayer.sendRelay('game_over', { reason });
    }
    this.state = 'GAMEOVER';
    document.getElementById('gameover-reason').textContent = reason;
    gameoverScreen.classList.remove('hidden');
    this.hud.setPlayingVisible(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  triggerVictory(netData = null) {
    if (this.state === 'VICTORY') return;
    if (!netData && multiplayer.isActive && multiplayer.isHost) {
      multiplayer.sendRelay('game_victory', {
        secs: Math.round(this.elapsedTime),
        isMaze: Boolean(this.world?.isMazeLevel),
        medsTotal: this.medsTotal,
      });
    }
    this.state = 'VICTORY';
    if (!netData) {
      soundSystem.playVictory();
    } else {
      soundSystem.playFromNetwork({ type: 'victory' });
    }
    const secs = netData?.secs ?? Math.round(this.elapsedTime);
    const isMaze = netData?.isMaze ?? Boolean(this.world?.isMazeLevel);
    const medsTotal = netData?.medsTotal ?? this.medsTotal;
    document.getElementById('victory-stats').textContent = isMaze
      ? `¡Quemaron los ${medsTotal} huesos malditos, vencieron a la Bruja y escaparon al carro con su Tótem en ${secs} segundos!`
      : `¡Rescataron a Juancho con los ${medsTotal} medicamentos y escaparon juntos de su mujer y la tribu hasta el carro en ${secs} segundos!`;
    victoryScreen.classList.remove('hidden');
    this.hud.setPlayingVisible(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  updateHorrorAudio(dt) {
    if (!this.player) return;
    if (this.monsterSightCooldown > 0) {
      this.monsterSightCooldown = Math.max(0, this.monsterSightCooldown - dt);
    }

    // Sonido dramático de terror al ver de frente a un monstruo (Cuadrúpedo / Bruja)
    if (this.monsterSightCooldown <= 0 && Array.isArray(this.enemies)) {
      const lookX = -Math.sin(this.player.yaw);
      const lookZ = -Math.cos(this.player.yaw);
      const px = this.player.position.x;
      const pz = this.player.position.z;

      for (const enemy of this.enemies) {
        if (!enemy || enemy.dead || (!enemy.isQuadruped && !enemy.isBoss)) continue;
        if (this.sightedMonsters.has(enemy.id)) continue;
        const dx = enemy.position.x - px;
        const dz = enemy.position.z - pz;
        const dist = Math.hypot(dx, dz);
        if (dist < 4 || dist > 28) continue;
        const dot = (dx * lookX + dz * lookZ) / dist;
        if (dot > 0.62 && !lineBlockedByObstacles(px, pz, enemy.position.x, enemy.position.z, this.world)) {
          this.sightedMonsters.add(enemy.id);
          this.monsterSightCooldown = 22;
          soundSystem.playMonsterSighting(enemy.position);
          break;
        }
      }
    }

    // Sonidos ambientales aleatorios (solo autoridad/anfitrión elige y emite para que todos escuchen lo mismo)
    if (!multiplayer.isActive || multiplayer.isHost) {
      this.ambientHorrorTimer -= dt;
      if (this.ambientHorrorTimer <= 0) {
        this.ambientHorrorTimer = 18 + Math.random() * 16;
        const humans = this.getHumanPlayers();
        const anchor = humans.length ? humans[Math.floor(Math.random() * humans.length)] : this.player;
        const yaw = anchor === this.player ? this.player.yaw : (anchor.group?.rotation?.y || 0);
        soundSystem.playRandomHorrorAmbience(anchor.position, yaw);
      }
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'INTRO') {
      this.carIntro?.update(dt);
      if (multiplayer.isActive && multiplayer.isHost) {
        this.introSyncTimer -= dt;
        if (this.introSyncTimer <= 0) {
          this.introSyncTimer = 0.05;
          multiplayer.sendRelay('intro_car', this.carIntro.getNetDriveState());
        }
      }
    } else if (this.state === 'PLAYING') {
      try {
        this.elapsedTime += dt;
        this.player.update(dt, false);
        if (
          this.leftMouseDown &&
          !this.inventoryOpen &&
          document.pointerLockElement === document.body &&
          this.player.getEquippedItem() === 'vsk'
        ) {
          this.fireVsk();
        }
        soundSystem.updateListener(this.player.position, this.player.yaw);
        for (const rp of this.remotePlayers.values()) {
          rp.update(dt, this.player.position);
        }
        this.syncMultiplayer(dt);

        const isAuthority = !multiplayer.isActive || multiplayer.isHost;
        if (isAuthority) {
          this.friend.update(dt, this.player, [...this.remotePlayers.values()]);

          const downedAllies = [];
          if (this.player.downed) {
            downedAllies.push({
              isPlayer: true,
              position: this.player.position,
              downed: true,
              beingCarried: false,
              abductedBy: this.player.abductedBy,
            });
          }
          for (const rp of this.remotePlayers.values()) {
            if (rp.downed) downedAllies.push(rp);
          }
          for (const c of this.companions) {
            if (c.downed) downedAllies.push(c);
          }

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
              },
              downedAllies,
              (revivedAlly, reviverBot) => {
                if (revivedAlly.isPlayer) {
                  this.player.revive(45);
                  this.hud.showToast(`💉 ¡${reviverBot.name} te revivió!`, 3.5);
                } else if (revivedAlly.id && this.remotePlayers.has(revivedAlly.id)) {
                  multiplayer.sendRelay('revive_target', {
                    kind: 'player',
                    targetId: revivedAlly.id,
                    reviverName: reviverBot.name,
                  });
                  this.hud.showToast(`💉 ${reviverBot.name} revivió a ${revivedAlly.playerName}.`, 3.0);
                } else if (typeof revivedAlly.revive === 'function') {
                  revivedAlly.revive(50);
                  this.hud.showToast(`💉 ${reviverBot.name} revivió a ${revivedAlly.name}.`, 3.0);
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
              (killedName, wasDowned = false) => {
                soundSystem.playAlert();
                this.hud.showToast(
                  wasDowned
                    ? `🩸 ${killedName} cayó al suelo. Acércate y mantén [E] para revivirlo.`
                    : `💀 ${killedName} fue asesinado por la tribu`,
                  5.0
                );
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
              if (!enemy.dead || (enemy.instance?._deathElapsed ?? 0) < 4.5) {
                updateCharacterAnimation(enemy.instance, {
                  state: animSt,
                  time: enemy.animTime,
                  dt,
                  actionToken: enemy.actionSeq ?? null,
                });
              }
            }
            if (enemy.isQuadruped && enemy.abductTarget && !enemy.dead && enemy.abductTarget !== this.player) {
              const v = enemy.abductTarget;
              const ty = getTerrainHeight(enemy.position.x, enemy.position.z);
              if (enemy.quadCarryHand) {
                enemy.group.updateMatrixWorld(true);
                const hp = new THREE.Vector3();
                enemy.quadCarryHand.getWorldPosition(hp);
                v.position.set(hp.x, Math.max(ty + 0.08, hp.y - 1.38), hp.z);
              } else {
                v.position.set(enemy.position.x + Math.sin(enemy.yaw) * 1.0, ty + 0.14, enemy.position.z + Math.cos(enemy.yaw) * 1.0);
              }
              if (v.group) {
                v.group.position.copy(v.position);
                v.group.rotation.y = enemy.yaw + Math.PI;
              }
            }
          }
        }

        // Auto-ajuste dinámico de rendimiento si el equipo cae por debajo de 34 FPS en modo Auto
        if (this.qualitySetting === 'auto' && this.resolvedQuality !== 'fast') {
          this.fpsSampleTime += dt;
          this.fpsSampleFrames++;
          if (this.fpsSampleTime >= 1.0) {
            const avgFps = this.fpsSampleFrames / this.fpsSampleTime;
            this.fpsSampleTime = 0;
            this.fpsSampleFrames = 0;
            this.lowFpsStreak = avgFps < 34 ? this.lowFpsStreak + 1 : 0;
            if (this.lowFpsStreak >= 1) {
              this.applyQualityMode('fast');
              this.hud.showToast('⚡ Modo fluido activado automáticamente para mejorar el rendimiento.', 4.0);
            }
          }
        }

        this.updateWorldEffects(dt);
        if (this.player.isDog && !this.player.downed && !this.player.dead) {
          this.dogIdleBarkTimer = (this.dogIdleBarkTimer ?? 5.5) - dt;
          if (this.dogIdleBarkTimer <= 0) {
            this.dogIdleBarkTimer = 6.5 + Math.random() * 4.5;
            this.performDogBark(false);
          }
        }
        this.updateHorrorAudio(dt);
        this.checkInteractions();
        this.updateReviveHold(dt);
        this.checkStoryTriggers();

        if (isAuthority && this.state === 'PLAYING') {
          const standingHumans =
            (!this.player.dead && !this.player.downed ? 1 : 0) +
            Array.from(this.remotePlayers.values()).filter((rp) => rp.alive !== false && !rp.downed).length;
          const standingBots = this.companions.filter((c) => c.alive && !c.downed).length;
          if (standingHumans + standingBots === 0) {
            this.allDownTimer += dt;
            if (this.allDownTimer >= 1.4) {
              this.triggerGameOver('💀 ¡Todos los cazadores cayeron al suelo! Nadie quedó en pie para revivir al equipo.');
            }
          } else {
            this.allDownTimer = 0;
          }
        }

        const friendLeaderName =
          multiplayer.isActive && this.friend.followTargetId && this.friend.followTargetId !== multiplayer.selfId
            ? this.getPlayerDisplayName(this.friend.followTargetId)
            : null;

        this.hud.update(dt, {
          player: this.player,
          enemies: this.enemies,
          friend: this.friend,
          world: this.world,
          medsCollected: this.medsCollected,
          medsTotal: this.medsTotal,
          score: this.score,
          friendLeaderName,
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
    } else if (this.state === 'MENU' || this.state === 'LOADING') {
      this.elapsedTime += dt;
      this.menuScene?.update(dt);
      this.updateLobbyVoiceMeter();
      this.renderer.render(this.menuScene.scene, this.menuScene.camera);
      return;
    } else if (this.state === 'PAUSED' || this.optionsOpen) {
      this.updateLobbyVoiceMeter();
    }

    const skybox = this.world?.getSkybox?.();
    if (skybox) {
      skybox.position.copy(this.camera.position);
    }

    // Distance culling de chozas, arbustos y rocas optimizado (cada ~0.10s y solo al cambiar estado)
    this.cullTimer -= dt;
    if (this.cullTimer <= 0 && this.world?.cullables) {
      this.cullTimer = 0.1;
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      for (const c of this.world.cullables) {
        const nextVis = c.obj.userData?.collected
          ? false
          : (c.x - cx) ** 2 + (c.z - cz) ** 2 <= c.maxDistSq;
        if (c.obj.visible !== nextVis) {
          c.obj.visible = nextVis;
        }
      }
    }

    // Actualizar shadow map cada 2 fotogramas en modo balanceado para reducir carga GPU sin perder calidad
    if (this.renderer.shadowMap.enabled && !this.renderer.shadowMap.autoUpdate) {
      this.shadowFrameCounter = (this.shadowFrameCounter + 1) & 1;
      if (this.shadowFrameCounter === 0) {
        this.renderer.shadowMap.needsUpdate = true;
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
