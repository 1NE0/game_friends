import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createProceduralModel } from './ProceduralModels.js';

const JUANCHO_MODEL_URL =
  '/models/player/Meshy_AI_man_character_rigged_20261213_animated_mixamo_Walking.fbx';

const JUANCHO_TEXTURES = {
  map: '/models/player/Meshy_AI_man_character_rigged_20261213_animated_mixamo_Walking.png',
  normalMap: '/models/player/Meshy_AI_man_character_rigged_20261213_animated_mixamo_Walking_normal.png',
  roughnessMap: '/models/player/Meshy_AI_man_character_rigged_20261213_animated_mixamo_Walking_roughness.png',
  metalnessMap: '/models/player/Meshy_AI_man_character_rigged_20261213_animated_mixamo_Walking_metallic.png',
};

const WILIAM_MODEL_URL =
  '/models/friend/Meshy_AI_man_tank_top_rigged_20261213_animated_mixamo_All_animation.fbx';

const WILIAM_TEXTURES = {
  map: '/models/friend/Meshy_AI_man_tank_top_rigged_20261213_animated_mixamo_All_animation.png',
  normalMap: '/models/friend/Meshy_AI_man_tank_top_rigged_20261213_animated_mixamo_All_animation_normal.png',
  roughnessMap: '/models/friend/Meshy_AI_man_tank_top_rigged_20261213_animated_mixamo_All_animation_roughness.png',
  metalnessMap: '/models/friend/Meshy_AI_man_tank_top_rigged_20261213_animated_mixamo_All_animation_metallic.png',
};

export const MODEL_CATALOG = {
  // Sebas (protagonista)
  player: {
    url: '/models/sebas/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation.fbx',
    textures: {
      map: '/models/sebas/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation.png',
      normalMap: '/models/sebas/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation_normal.png',
      roughnessMap: '/models/sebas/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation_roughness.png',
      metalnessMap: '/models/sebas/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation/Meshy_AI_user_character_rigged_20261214_animated_mixamo_All_animation_metallic.png',
    },
    targetHeight: 1.85,
    mixamoClips: true,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  // Perro (transformación por hechizo de la bruja)
  dog: { url: '/models/perro.glb', targetHeight: 0.72, scale: 1, rotationY: 0, yOffset: 0 },
  // Bruja (monstruo del Nivel 2/3 con animaciones embebidas Witch.Skeleton|*)
  witch: { url: '/models/bruja.glb', targetHeight: 1.85, scale: 1, rotationY: 0, yOffset: 0 },
  // Juancho (camiseta naranja, el amigo raptado)
  kidnappedFriend: {
    url: JUANCHO_MODEL_URL,
    textures: JUANCHO_TEXTURES,
    targetHeight: 1.85,
    mixamoClips: true,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  // Wiliam (camiseta de tiras)
  friendWiliam: {
    url: WILIAM_MODEL_URL,
    textures: WILIAM_TEXTURES,
    targetHeight: 1.82,
    mixamoClips: true,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  // Brayan (chaqueta verde)
  friendBrayan: {
    url: '/models/green_jacket/green_jacket.fbx',
    textures: {
      map: '/models/green_jacket/green_jacket.png',
      normalMap: '/models/green_jacket/green_jacket_normal.png',
      roughnessMap: '/models/green_jacket/green_jacket_roughness.png',
      metalnessMap: '/models/green_jacket/green_jacket_metallic.png',
    },
    targetHeight: 1.84,
    mixamoClips: true,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  // Albeiro (pelo rizado)
  friendAlbeiro: {
    url: '/models/curly_hair/curly_hair.fbx',
    textures: {
      map: '/models/curly_hair/curly_hair.png',
      normalMap: '/models/curly_hair/curly_hair_normal.png',
      roughnessMap: '/models/curly_hair/curly_hair_roughness.png',
      metalnessMap: '/models/curly_hair/curly_hair_metallic.png',
    },
    targetHeight: 1.84,
    mixamoClips: true,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  // Diana (novia de Juancho, jefa enemiga)
  wifeBoss: {
    url: '/models/diana/diana.fbx',
    textures: { map: '/models/diana/diana.png' },
    targetHeight: 1.78,
    mixamoClips: 'enemy',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  warrior: {
    url: '/models/enemy_1/enemy_1.fbx',
    textures: { map: '/models/enemy_1/enemy_1.png' },
    targetHeight: 1.84,
    mixamoClips: 'enemy',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  warrior1: {
    url: '/models/enemy_1/enemy_1.fbx',
    textures: { map: '/models/enemy_1/enemy_1.png' },
    targetHeight: 1.84,
    mixamoClips: 'enemy',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  warrior2: {
    url: '/models/enemy_2/enemy_2.fbx',
    textures: { map: '/models/enemy_2/enemy_2.png' },
    targetHeight: 1.84,
    mixamoClips: 'enemy',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  warrior3: {
    url: '/models/enemy_3/enemy_3.fbx',
    textures: { map: '/models/enemy_3/enemy_3.png' },
    targetHeight: 1.84,
    mixamoClips: 'enemy',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  warriorDemon: {
    url: '/models/enemy_demon/enemy_demon.fbx',
    textures: { map: '/models/enemy_demon/enemy_demon.png' },
    targetHeight: 2.05,
    mixamoClips: 'demon',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  quadruped: {
    url: '/models/monster_cuadruped/Running Crawl.fbx',
    targetHeight: 1.95,
    mixamoClips: 'quadruped',
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  car: {
    url: '/models/car/car.glb',
    targetHeight: 1.55,
    scale: 1,
    rotationY: 0,
    yOffset: 0,
  },
  hut: { url: '/models/hut.glb', targetHeight: 5.2, scale: 1, rotationY: 0, yOffset: 0 },
  palisade: { url: '/models/palisade.glb', targetHeight: 3.4, scale: 1, rotationY: 0, yOffset: 0 },
  medicine: { url: '/models/medicine.glb', targetHeight: 0.45, scale: 1, rotationY: 0, yOffset: 0 },
  bush: { url: '/models/props/bush.glb', targetHeight: 1.5, scale: 1, rotationY: 0, yOffset: 0 },
  totem: { url: '/models/props/totem.glb', targetHeight: 4.3, scale: 1, rotationY: 0, yOffset: 0 },
  campfire: { url: '/models/props/campfire.glb', targetHeight: 0.75, scale: 1, rotationY: 0, yOffset: 0 },
  crate: { url: '/models/props/crate.glb', targetHeight: 0.65, scale: 1, rotationY: 0, yOffset: 0 },
  passageArch: { url: '/models/props/passage_arch.glb', targetHeight: 3.8, scale: 1, rotationY: 0, yOffset: 0 },
  shotgunView: { url: '/models/brazo_escopeta.glb', targetHeight: 0.28, scale: 1, rotationY: Math.PI, yOffset: 0 },
  vskView: { url: '/models/vsk_rifle.glb', targetHeight: 0.30, scale: 1, rotationY: 0, yOffset: 0 },
  bowView: { url: '/models/arco_flechas.glb', targetHeight: 0.38, scale: 1, rotationY: 0, yOffset: 0 },
  shotgunPickup: { url: '/models/props/shotgun_pickup.glb', targetHeight: 0.32, scale: 1, rotationY: 0, yOffset: 0 },
  shotgunAlone: { url: '/models/shotgun_alone.glb', targetHeight: 0.22, scale: 1, rotationY: 0, yOffset: 0 },
  ammoShells: { url: '/models/props/ammo_shells.glb', targetHeight: 0.24, scale: 1, rotationY: 0, yOffset: 0 },
  medkit: { url: '/models/props/simple_botiquin.glb', targetHeight: 0.28, scale: 1, rotationY: 0, yOffset: 0 },
  gunBox: { url: '/models/props/box_guns.glb', targetHeight: 0.52, scale: 1, rotationY: 0, yOffset: 0 },
  carInterior: { url: '/models/props/car_interior.glb?v=3', scale: 1, rotationY: 0, yOffset: 0 },
  slumVillage: { url: '/models/slum_village.glb', scale: 1, rotationY: 0, yOffset: 0 },
};

const EXTRA_MIXAMO_CLIPS = [
  { name: 'idle', url: '/models/animations/enemy_demoniac_idle.fbx', scope: 'demon' },
  { name: 'walk', url: '/models/animations/enemy_demoniac_walk.fbx', scope: 'demon' },
  { name: 'run', url: '/models/animations/enemy_demoniac_run.fbx', scope: 'demon' },
  { name: 'attack', url: '/models/animations/enemy_demoniac_hit.fbx', scope: 'demon' },
  { name: 'combatidle', url: '/models/animations/idle_pelea_enemy.fbx', scope: 'demon' },
  { name: 'hit', url: '/models/animations/recibir_golpe_enemy.fbx', scope: 'demon' },
  { name: 'death', url: '/models/animations/Sword And Shield Death.fbx', scope: 'demon' },
  { name: 'idle', url: '/models/animations/Breathing Idle.fbx', scope: 'all' },
  { name: 'run', url: '/models/animations/Running.fbx', scope: 'all' },
  { name: 'crouchwalk', url: '/models/animations/sigilo.fbx', scope: 'all' },
  { name: 'throw', url: '/models/animations/launch_rock_floor.fbx', scope: 'all' },
  { name: 'carryrun', url: '/models/animations/run_carry_on_arms.fbx', scope: 'friend' },
  { name: 'gunplay', url: '/models/animations/gunplay_friends.fbx', scope: 'friend' },
  { name: 'rungun', url: '/models/animations/run_gun_friends.fbx', scope: 'friend' },
  { name: 'strafegun', url: '/models/animations/strafe_gun_friends.fbx', scope: 'friend' },
  { name: 'sitting', url: '/models/animations/sitting.fbx', scope: 'friend' },
  { name: 'sitwilliam', url: '/models/animations/sit_william.fbx', scope: 'friend' },
  { name: 'sitalbeiro', url: '/models/animations/sit_albeiro.fbx', scope: 'friend' },
  { name: 'death', url: '/models/animations/Sword And Shield Death.fbx', scope: 'all' },
  { name: 'attack', url: '/models/animations/golpe_derecho_enemy.fbx', scope: 'enemy' },
  { name: 'combatidle', url: '/models/animations/idle_pelea_enemy.fbx', scope: 'enemy' },
  { name: 'hit', url: '/models/animations/recibir_golpe_enemy.fbx', scope: 'enemy' },
  { name: 'lookingaround', url: '/models/animations/Looking Around.fbx', scope: 'enemy' },
  { name: 'lookingaround', url: '/models/animations/Looking Around.fbx', scope: 'demon' },
  { name: 'walk', url: '/models/monster_cuadruped/avanzar lento.fbx', scope: 'quadruped' },
  { name: 'attack', url: '/models/monster_cuadruped/punch.fbx', scope: 'quadruped' },
  { name: 'carry', url: '/models/monster_cuadruped/carry in hand.fbx', scope: 'quadruped' },
  { name: 'scream', url: '/models/monster_cuadruped/scream.fbx', scope: 'quadruped' },
  { name: 'eat', url: '/models/monster_cuadruped/biting comiendo.fbx', scope: 'quadruped' },
];

function normalizeBoneName(name) {
  return name
    .replace(/^mixamorig\d*:?/i, '')
    .replace(/[:_\s]/g, '')
    .toLowerCase()
    .replace(/spine0+(\d)/g, 'spine$1');
}

function collectBonesInHierarchyOrder(root) {
  const list = [];
  const byKey = new Map();
  const spineBones = [];
  root.traverse((obj) => {
    if (obj.isBone) {
      const key = normalizeBoneName(obj.name);
      const entry = { key, bone: obj };
      list.push(entry);
      if (/^spine\d*$/.test(key)) {
        spineBones.push(entry);
      } else if (!byKey.has(key)) {
        byKey.set(key, obj);
      }
    }
  });
  // Unificar orden inferior->superior de la columna (algunos FBX de Meshy nombran Spine02->Spine01->Spine)
  const spineKeys = ['spine', 'spine1', 'spine2', 'spine3'];
  spineBones.forEach((entry, idx) => {
    const mappedKey = spineKeys[idx] ?? entry.key;
    entry.key = mappedKey;
    if (!byKey.has(mappedKey)) byKey.set(mappedKey, entry.bone);
  });
  return { list, byKey };
}

const ALIGN_LIMB_CHAINS = new Map([
  ['leftshoulder', 'leftarm'],
  ['leftarm', 'leftforearm'],
  ['leftforearm', 'lefthand'],
  ['rightshoulder', 'rightarm'],
  ['rightarm', 'rightforearm'],
  ['rightforearm', 'righthand'],
  ['leftupleg', 'leftleg'],
  ['leftleg', 'leftfoot'],
  ['rightupleg', 'rightleg'],
  ['rightleg', 'rightfoot'],
]);

/**
 * Retargeting exacto en espacio de mundo con alineación previa de extremidades a T-pose.
 * No usa skeleton.pose() para no alterar escalas internas de FBX (ej. Armature 0.01).
 */
function retargetMixamoClip(sourceRoot, sourceClip, clipName, targetRoot) {
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);

  const src = collectBonesInHierarchyOrder(sourceRoot);
  const tgt = collectBonesInHierarchyOrder(targetRoot);

  // Guardar poses originales (pos, quat, scale) para restaurarlas al finalizar
  const srcRestLocal = new Map();
  const tgtRestLocal = new Map();
  for (const { bone } of src.list) {
    srcRestLocal.set(bone, {
      pos: bone.position.clone(),
      quat: bone.quaternion.clone(),
      scale: bone.scale.clone(),
    });
  }
  for (const { bone } of tgt.list) {
    tgtRestLocal.set(bone, {
      pos: bone.position.clone(),
      quat: bone.quaternion.clone(),
      scale: bone.scale.clone(),
    });
  }

  // Alinear extremidades del target (ej. A-pose de Meshy) a la T-pose del source (Mixamo)
  const vSrcA = new THREE.Vector3();
  const vSrcB = new THREE.Vector3();
  const vTgtA = new THREE.Vector3();
  const vTgtB = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qTgtW = new THREE.Quaternion();
  const qParentW = new THREE.Quaternion();

  for (const { key, bone: tgtBone } of tgt.list) {
    const childKey = ALIGN_LIMB_CHAINS.get(key);
    if (!childKey) continue;
    const srcBone = src.byKey.get(key);
    const srcChild = src.byKey.get(childKey);
    const tgtChild = tgt.byKey.get(childKey);
    if (!srcBone || !srcChild || !tgtChild) continue;

    srcBone.getWorldPosition(vSrcA);
    srcChild.getWorldPosition(vSrcB);
    tgtBone.getWorldPosition(vTgtA);
    tgtChild.getWorldPosition(vTgtB);

    const dirSrc = vSrcB.sub(vSrcA);
    const dirTgt = vTgtB.sub(vTgtA);
    if (dirSrc.lengthSq() < 1e-6 || dirTgt.lengthSq() < 1e-6) continue;
    dirSrc.normalize();
    dirTgt.normalize();

    qAlign.setFromUnitVectors(dirTgt, dirSrc);
    tgtBone.getWorldQuaternion(qTgtW);
    qTgtW.premultiply(qAlign);

    if (tgtBone.parent) {
      tgtBone.parent.getWorldQuaternion(qParentW);
      qParentW.invert();
      tgtBone.quaternion.multiplyQuaternions(qParentW, qTgtW);
    } else {
      tgtBone.quaternion.copy(qTgtW);
    }
    tgtBone.updateMatrixWorld(true);
  }

  // Guardar la pose T-pose ya alineada del target para muestrear animaciones
  const tgtAlignedLocal = new Map();
  for (const { bone } of tgt.list) {
    tgtAlignedLocal.set(bone, bone.quaternion.clone());
  }

  const pairs = [];
  for (const { key, bone: tgtBone } of tgt.list) {
    const srcBone = src.byKey.get(key);
    if (!srcBone) continue;
    const srcWorldRest = new THREE.Quaternion();
    const tgtWorldRest = new THREE.Quaternion();
    srcBone.getWorldQuaternion(srcWorldRest);
    tgtBone.getWorldQuaternion(tgtWorldRest);
    pairs.push({
      key,
      srcBone,
      tgtBone,
      srcWorldRestInv: srcWorldRest.clone().invert(),
      tgtWorldRest,
    });
  }

  if (pairs.length === 0) return null;

  const duration = Math.max(0.1, sourceClip.duration);
  const fps = 15;
  const sampleCount = Math.max(2, Math.ceil(duration * fps) + 1);
  const times = new Float32Array(sampleCount);
  const trackBuffers = new Map();
  for (const p of pairs) {
    trackBuffers.set(p.tgtBone.name, new Float32Array(sampleCount * 4));
  }

  const mixer = new THREE.AnimationMixer(sourceRoot);
  const action = mixer.clipAction(sourceClip);
  action.play();

  const qSrcWorld = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qTgtWorld = new THREE.Quaternion();
  const qParentWorld = new THREE.Quaternion();
  const qTgtLocal = new THREE.Quaternion();

  for (let i = 0; i < sampleCount; i++) {
    const t = (i / (sampleCount - 1)) * duration;
    times[i] = t;

    mixer.setTime(t);
    sourceRoot.updateMatrixWorld(true);

    for (const [b, quat] of tgtAlignedLocal) {
      b.quaternion.copy(quat);
    }
    targetRoot.updateMatrixWorld(true);

    for (const p of pairs) {
      p.srcBone.getWorldQuaternion(qSrcWorld);
      qDelta.multiplyQuaternions(qSrcWorld, p.srcWorldRestInv);
      qTgtWorld.multiplyQuaternions(qDelta, p.tgtWorldRest);

      if (p.tgtBone.parent) {
        p.tgtBone.parent.getWorldQuaternion(qParentWorld);
        qParentWorld.invert();
        qTgtLocal.multiplyQuaternions(qParentWorld, qTgtWorld);
      } else {
        qTgtLocal.copy(qTgtWorld);
      }

      p.tgtBone.quaternion.copy(qTgtLocal);
      p.tgtBone.updateMatrix();
      if (p.tgtBone.parent) {
        p.tgtBone.matrixWorld.multiplyMatrices(p.tgtBone.parent.matrixWorld, p.tgtBone.matrix);
      } else {
        p.tgtBone.matrixWorld.copy(p.tgtBone.matrix);
      }

      const buf = trackBuffers.get(p.tgtBone.name);
      const offset = i * 4;
      buf[offset] = qTgtLocal.x;
      buf[offset + 1] = qTgtLocal.y;
      buf[offset + 2] = qTgtLocal.z;
      buf[offset + 3] = qTgtLocal.w;
    }
  }

  action.stop();
  mixer.uncacheClip(sourceClip);

  // Restaurar ambos esqueletos a su pose de reposo original (incluyendo scale)
  for (const [b, rest] of srcRestLocal) {
    b.position.copy(rest.pos);
    b.quaternion.copy(rest.quat);
    b.scale.copy(rest.scale);
  }
  for (const [b, rest] of tgtRestLocal) {
    b.position.copy(rest.pos);
    b.quaternion.copy(rest.quat);
    b.scale.copy(rest.scale);
  }
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);

  const tracks = [];
  for (const [boneName, values] of trackBuffers) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values));
  }

  return new THREE.AnimationClip(clipName, duration, tracks);
}

class ModelRegistry {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    const fbxManager = new THREE.LoadingManager();
    const BLANK_PNG_URI =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    fbxManager.setURLModifier((url) => {
      if (
        url &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        (/[A-Za-z]:[\\/]/.test(url) || /(?:^|\/)Users\//i.test(url) || /\.fbm[\\/]/i.test(url) || /SCP096\.jpg/i.test(url))
      ) {
        return BLANK_PNG_URI;
      }
      return url;
    });
    this.fbxLoader = new FBXLoader(fbxManager);
    this.textureLoader = new THREE.TextureLoader();
    this.cache = new Map();
    this.urlCache = new Map();
    this.extraClipSources = []; // { name, root, clip }
    this.oakTrees = [];
    this.grassPatches = [];
    this.lowPolyTrees = [];
    this.lowPolyRocks = [];
    this.woodenBoxes = [];
    this.trashProps = [];
    this.extraClipsPromise = null;
    this.cacheHits = 0;
    this.networkLoads = 0;
  }

  async preloadAll(onProgress) {
    const entries = Object.entries(MODEL_CATALOG).filter(([k]) => k !== 'slumVillage');
    const totalSteps = EXTRA_MIXAMO_CLIPS.length + entries.length + 3;
    let completed = 0;

    const tick = (label) => {
      completed++;
      if (onProgress) onProgress(completed, totalSteps, label);
    };

    // Cargar animaciones Mixamo y todos los modelos/props en paralelo sin peticiones HEAD previas
    this.extraClipsPromise = this.loadExtraMixamoClips(tick);

    await Promise.all([
      this.extraClipsPromise,
      ...entries.map(([key, cfg]) =>
        this.tryLoad(key, cfg).finally(() => tick(`Cargando modelo: ${key}`))
      ),
      this.loadLowPolyTreePack().finally(() => tick('Cargando bosque low-poly')),
      this.loadGlbPropPack('/models/props/wooden_boxes.glb', 0.85, false)
        .then((items) => { this.woodenBoxes = items; })
        .finally(() => tick('Cargando cajas de madera')),
      this.loadGlbPropPack('/models/props/objects_trash.glb', 0.26, false)
        .then((items) => { this.trashProps = items; })
        .finally(() => tick('Cargando objetos del entorno')),
    ]);

    // Si kidnappedFriend (Juancho) no trae clip nativo rápido de correr, retargetear el 'run' atlético de Sebas/Brayan
    const playerEntry = this.cache.get('player');
    const juanchoEntry = this.cache.get('kidnappedFriend');
    const playerRunClip = playerEntry?.animations?.find((c) => c.name.toLowerCase() === 'run');
    if (playerEntry && juanchoEntry && playerRunClip) {
      const retRun = retargetMixamoClip(playerEntry.scene, playerRunClip, 'run', juanchoEntry.scene);
      if (retRun && retRun.tracks.length > 0) {
        const idx = juanchoEntry.animations.findIndex((c) => c.name.toLowerCase() === 'run');
        if (idx >= 0) juanchoEntry.animations[idx] = retRun;
        else juanchoEntry.animations.push(retRun);
      }
    }
  }

  async ensureModel(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const cfg = MODEL_CATALOG[key];
    if (!cfg) return null;
    return this.tryLoad(key, cfg);
  }

  async loadLowPolyTreePack() {
    const url = '/models/low_poly_trees/pack/trees_pack.fbx';
    try {

      const manager = new THREE.LoadingManager();
      manager.setURLModifier((reqUrl) => {
        if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) return reqUrl;
        const clean = decodeURIComponent(reqUrl).split(/[\\/]/).pop();
        if (clean && /\.(png|jpg|jpeg)$/i.test(clean)) {
          return `/models/low_poly_trees/pack/${encodeURIComponent(clean)}`;
        }
        return reqUrl;
      });

      const loader = new FBXLoader(manager);
      const fbx = await loader.loadAsync(url);
      fbx.updateMatrixWorld(true);

      let candidates = fbx.children;
      while (candidates.length === 1 && !candidates[0].isMesh && candidates[0].children.length > 1) {
        candidates = candidates[0].children;
      }

      const trees = [];
      const rocks = [];

      for (const node of candidates) {
        const box = new THREE.Box3().setFromObject(node);
        if (box.isEmpty()) continue;

        const worldClone = new THREE.Group();
        const clone = node.clone(true);
        if (node.parent) clone.applyMatrix4(node.parent.matrixWorld);
        worldClone.add(clone);
        worldClone.updateMatrixWorld(true);

        const cBox = new THREE.Box3().setFromObject(worldClone);
        const cSize = new THREE.Vector3();
        const cCenter = new THREE.Vector3();
        cBox.getSize(cSize);
        cBox.getCenter(cCenter);
        if (cSize.y < 0.05) continue;

        const nameLower = (node.name || '').toLowerCase();
        const isRock = nameLower.includes('rock') || nameLower.includes('stone') || cSize.y / Math.max(cSize.x, cSize.z, 0.01) < 0.85;
        const targetHeight = isRock ? 1.35 : 7.6;

        const offsetGroup = new THREE.Group();
        offsetGroup.position.set(-cCenter.x, -cBox.min.y - 0.02, -cCenter.z);
        offsetGroup.add(worldClone);

        const finalGroup = new THREE.Group();
        finalGroup.add(offsetGroup);
        finalGroup.scale.setScalar(targetHeight / Math.max(cSize.y, 0.01));
        finalGroup.userData.packName = node.name || '';

        finalGroup.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = !isRock;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              if (m.transparent && m.opacity >= 0.99) {
                m.alphaTest = 0.45;
                m.transparent = false;
                m.side = THREE.DoubleSide;
              }
            }
          }
        });

        if (isRock) rocks.push(finalGroup);
        else trees.push(finalGroup);
      }

      const texLoader = this.textureLoader;
      const applyPackTexture = async (group, texUrl) => {
        try {
          const tex = await texLoader.loadAsync(texUrl);
          tex.colorSpace = THREE.SRGBColorSpace;
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.85,
            metalness: 0.05,
          });
          group.traverse((obj) => {
            if (obj.isMesh) {
              obj.material = mat;
            }
          });
        } catch {}
      };

      await Promise.all([
        ...trees.map((treeGroup, idx) => {
          const texBase = treeGroup.userData.packName || `_${(idx % 12) + 1}_tree`;
          return applyPackTexture(treeGroup, `/models/low_poly_trees/pack/${texBase}.png`);
        }),
        ...rocks.map((rockGroup) => {
          const texBase = rockGroup.userData.packName || 'Rock_1_';
          return applyPackTexture(rockGroup, `/models/low_poly_trees/pack/${texBase}.png`);
        }),
      ]);

      this.lowPolyTrees = trees;
      this.lowPolyRocks = rocks;
      console.info(`Low-poly pack cargado: ${trees.length} árboles, ${rocks.length} rocas`);
    } catch (err) {
      console.warn('No se pudo cargar low_poly_trees:', err);
    }
  }

  async loadGlbPropPack(url, targetHeight, castShadow) {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      let root = gltf.scene;
      root.updateMatrixWorld(true);

      // Si hay un grupo contenedor único (ej. Sketchfab_model -> RootNode), descender hasta hallar las variantes
      let candidates = root.children;
      while (candidates.length === 1 && !candidates[0].isMesh && candidates[0].children.length >= 1) {
        candidates = candidates[0].children;
      }

      const items = [];
      for (const node of candidates) {
        if (items.length >= 8) break;
        const box = new THREE.Box3().setFromObject(node);
        if (box.isEmpty()) continue;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        if (size.y < 0.05) continue;

        const clone = node.clone(true);
        // Preservar escala/rotación propia del nodo usando su Box3 en espacio de mundo
        const worldClone = new THREE.Group();
        const mat = new THREE.Matrix4();
        node.updateWorldMatrix(true, false);
        if (node.parent) {
          mat.copy(node.parent.matrixWorld);
        }
        clone.applyMatrix4(mat);
        worldClone.add(clone);
        worldClone.updateMatrixWorld(true);

        const cBox = new THREE.Box3().setFromObject(worldClone);
        const cSize = new THREE.Vector3();
        const cCenter = new THREE.Vector3();
        cBox.getSize(cSize);
        cBox.getCenter(cCenter);

        const offsetGroup = new THREE.Group();
        offsetGroup.position.set(-cCenter.x, -cBox.min.y - 0.02, -cCenter.z);
        offsetGroup.add(worldClone);

        const finalGroup = new THREE.Group();
        finalGroup.add(offsetGroup);
        finalGroup.scale.setScalar(targetHeight / Math.max(cSize.y, 0.01));
        finalGroup.userData.packName = node.name || '';

        finalGroup.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = castShadow;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.transparent && m.opacity >= 0.99) {
                m.alphaTest = 0.45;
                m.transparent = false;
                m.side = THREE.DoubleSide;
              }
            }
          }
        });

        items.push(finalGroup);
      }
      return items.slice(0, 12);
    } catch (err) {
      console.warn(`No se pudo cargar paquete GLB ${url}:`, err);
      return [];
    }
  }

  buildInstancedProps(scene, templates, placements, { castShadow = true } = {}) {
    if (!templates || templates.length === 0 || placements.length === 0) return false;

    const buckets = templates.map(() => []);
    placements.forEach((p, idx) => {
      buckets[idx % templates.length].push(p);
    });

    const dummy = new THREE.Object3D();
    const finalMat = new THREE.Matrix4();

    templates.forEach((tpl, vIdx) => {
      const list = buckets[vIdx];
      if (list.length === 0) return;

      tpl.updateMatrixWorld(true);
      const subMeshes = [];
      tpl.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          subMeshes.push({
            geometry: obj.geometry,
            material: obj.material,
            localMatrix: obj.matrixWorld.clone(),
          });
        }
      });

      for (const sub of subMeshes) {
        const inst = new THREE.InstancedMesh(sub.geometry, sub.material, list.length);
        inst.castShadow = castShadow;
        inst.receiveShadow = true;

        list.forEach((p, i) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          finalMat.multiplyMatrices(dummy.matrix, sub.localMatrix);
          inst.setMatrixAt(i, finalMat);
        });

        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      }
    });

    return true;
  }

  spawnOakTree(index, scale = 1) {
    if (!this.oakTrees || this.oakTrees.length === 0) return null;
    const clone = this.oakTrees[index % this.oakTrees.length].clone(true);
    clone.scale.multiplyScalar(scale);
    return clone;
  }

  spawnGrassPatch(index, scale = 1) {
    if (!this.grassPatches || this.grassPatches.length === 0) return null;
    const clone = this.grassPatches[index % this.grassPatches.length].clone(true);
    clone.scale.multiplyScalar(scale);
    return clone;
  }

  recordTransferSource(url) {
    try {
      const absUrl = new URL(url, window.location.href).href;
      const entries = performance.getEntriesByName(absUrl, 'resource');
      const last = entries[entries.length - 1];
      if (last && last.transferSize === 0) {
        this.cacheHits++;
      } else {
        this.networkLoads++;
      }
    } catch {
      this.networkLoads++;
    }
  }

  async loadExtraMixamoClips(onStep) {
    const loaded = [];
    await Promise.all(
      EXTRA_MIXAMO_CLIPS.map(async (item) => {
        try {
          const fbx = await this.fbxLoader.loadAsync(item.url);
          this.recordTransferSource(item.url);
          if (fbx.animations && fbx.animations.length > 0) {
            loaded.push({ name: item.name, scope: item.scope, root: fbx, clip: fbx.animations[0] });
          }
        } catch (err) {
          console.warn(`No se pudo cargar animación Mixamo ${item.name}:`, err);
        } finally {
          if (onStep) onStep(`Cargando animación: ${item.name}`);
        }
      })
    );
    this.extraClipSources = loaded;
  }

  async loadPbrMaterial(textures) {
    if (!textures?.map) return null;
    try {
      const map = await this.textureLoader.loadAsync(textures.map);
      map.colorSpace = THREE.SRGBColorSpace;
      this.clampTextureToMax(map, 1024);
      return new THREE.MeshStandardMaterial({
        map,
        roughness: 0.78,
        metalness: 0.06,
      });
    } catch {
      return null;
    }
  }

  disposeMaterialAndTextures(matOrArr) {
    if (!matOrArr) return;
    const mats = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
    const texKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];
    for (const m of mats) {
      if (!m) continue;
      for (const k of texKeys) {
        if (m[k]?.isTexture) {
          try { m[k].dispose(); } catch {}
        }
      }
      try { m.dispose?.(); } catch {}
    }
  }

  clampTextureToMax(tex, maxDim = 1024) {
    if (!tex?.isTexture || !tex.image) return;
    const img = tex.image;
    const w = img.width || img.naturalWidth || 0;
    const h = img.height || img.naturalHeight || 0;
    if (w <= maxDim && h <= maxDim) return;
    if (w <= 0 || h <= 0) return;
    try {
      const scale = Math.min(maxDim / w, maxDim / h);
      const nw = Math.max(1, Math.round(w * scale));
      const nh = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = nw;
      canvas.height = nh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, nw, nh);
      tex.image = canvas;
      tex.anisotropy = 1;
      tex.needsUpdate = true;
    } catch {}
  }

  async tryLoad(key, cfg) {
    const url = cfg.url;
    if (!this.urlCache.has(url)) {
      this.urlCache.set(url, this.loadAssetFromUrl(key, cfg));
    }
    const entry = await this.urlCache.get(url);
    this.cache.set(key, entry);
    return entry;
  }

  async loadAssetFromUrl(key, cfg) {
    const url = cfg.url;
    try {
      const isFbx = url.toLowerCase().endsWith('.fbx');
      let rootScene;
      let animations = [];

      if (isFbx) {
        rootScene = await this.fbxLoader.loadAsync(url);
        animations = [...(rootScene.animations ?? [])];
      } else {
        const gltf = await this.gltfLoader.loadAsync(url);
        rootScene = gltf.scene;
        animations = [...(gltf.animations ?? [])];
      }
      this.recordTransferSource(url);

      const customMat = cfg.textures ? await this.loadPbrMaterial(cfg.textures) : null;

      const isViewModel = key === 'shotgunView' || key === 'vskView' || key === 'bowView';
      const skipShadowKeys = new Set([
        'bush', 'campfire', 'medicine', 'ammoShells', 'medkit', 'gunBox', 'crate', 'shotgunPickup', 'shotgunAlone',
      ]);
      const shouldCastShadow = !isViewModel && !skipShadowKeys.has(key);
      rootScene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = shouldCastShadow;
          obj.receiveShadow = true;
          if (isViewModel) {
            obj.frustumCulled = false;
          }
          if (key === 'hut' && obj.geometry) {
            obj.geometry.computeVertexNormals();
          }
          if (customMat) {
            this.disposeMaterialAndTextures(obj.material);
            obj.material = customMat;
          } else if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
                if (m[k]?.isTexture) this.clampTextureToMax(m[k], 1024);
              }
            }
          }
        }
      });

      if (key === 'witch' && animations.length > 0) {
        animations.forEach((clip) => {
          const clean = (clip.name || '').split('|').pop().toLowerCase();
          if (clean) clip.name = clean;
        });
      }

      if (key === 'vskView' && animations.length > 0) {
        animations.forEach((clip) => {
          const clean = (clip.name || '').split('|').pop().toLowerCase();
          if (clean === 'vsk_idle') clip.name = 'idle';
          else if (clean === 'vsk_walk') clip.name = 'walk';
          else if (clean === 'vsk_run') clip.name = 'run';
          else if (clean === 'vsk_sprint') clip.name = 'sprint';
          else if (clean === 'vsk_fire') clip.name = 'shoot';
          else if (clean === 'vsk_reloadnotfull') clip.name = 'reload';
          else if (clean === 'vsk_reloadfull') clip.name = 'reloadfull';
          else if (clean) clip.name = clean;
        });
      }

      if (key === 'bowView' && animations.length > 0) {
        animations.forEach((clip) => {
          const clean = (clip.name || '').split('|').pop().toLowerCase();
          if (clean === 'attack') clip.name = 'shoot';
          else if (clean === 'select') clip.name = 'equip';
          else if (clean === 'deselect') clip.name = 'deselect';
          else if (clean === 'hide') clip.name = 'hide';
          else if (clean === 'idle') clip.name = 'idle';
          else if (clean) clip.name = clean;
        });
      }

      if (key === 'quadruped') {
        let embeddedMap = null;
        rootScene.traverse((obj) => {
          if (!obj.isMesh) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m?.name === 'Material.001' && m.map) {
              embeddedMap = m.map;
            }
          }
        });
        if (embeddedMap) {
          rootScene.traverse((obj) => {
            if (!obj.isMesh) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.name === 'SCP096.jpg' || (m.map && m.name !== 'Material.001' && m.name !== 'SCP096EYES.jpg')) {
                m.map = embeddedMap;
                m.needsUpdate = true;
              }
            }
          });
        }
      }

      if (key === 'shotgunView' && animations.length > 0) {
        const baseClip = animations[0];
        const fps = Math.max(1, 112 / Math.max(baseClip.duration, 0.1));
        animations = [
          THREE.AnimationUtils.subclip(baseClip, 'shoot', 0, 20, fps),
          THREE.AnimationUtils.subclip(baseClip, 'reload', 20, 84, fps),
          THREE.AnimationUtils.subclip(baseClip, 'idle', 85, 95, fps),
          THREE.AnimationUtils.subclip(baseClip, 'equip', 96, 112, fps),
        ];
      }

      rootScene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rootScene);
      const size = new THREE.Vector3();
      box.getSize(size);

      let autoScale = 1;
      let yFix = 0;
      let xFix = 0;
      let zFix = 0;
      if (cfg.targetHeight && size.y > 0.001) {
        autoScale = cfg.targetHeight / size.y;
        yFix = -box.min.y * autoScale;
        if (key === 'bowView') {
          const center = new THREE.Vector3();
          box.getCenter(center);
          xFix = -center.x * autoScale;
          zFix = -center.z * autoScale;
        }
      }

      // Esperar animaciones Mixamo solo para personajes/enemigos que las requieran y normalizar clips
      if (cfg.mixamoClips && this.extraClipsPromise) {
        await this.extraClipsPromise;
      }
      if (cfg.mixamoClips && this.extraClipSources.length > 0) {
        if (cfg.mixamoClips === 'demon') {
          // Usar las animaciones demoniacas dedicadas en lugar del clip genérico embebido
          animations = [];
        } else if (cfg.mixamoClips === 'quadruped') {
          animations.forEach((clip, idx) => {
            clip.name = idx === 0 ? 'run' : `anim_${idx}`;
          });
        } else {
          animations.forEach((clip, idx) => {
            const lower = (clip.name || '').toLowerCase();
            if (!lower || lower.includes('mixamo') || lower.includes('walking_man')) {
              clip.name = idx === 0 ? 'walk' : `anim_${idx}`;
            } else if (lower.includes('walking')) {
              clip.name = 'walk';
            } else if (lower.includes('running')) {
              clip.name = 'run';
            }
          });
        }

        const roleScope =
          cfg.mixamoClips === 'enemy'
            ? 'enemy'
            : cfg.mixamoClips === 'demon'
              ? 'demon'
              : cfg.mixamoClips === 'quadruped'
                ? 'quadruped'
                : 'friend';
        const existingNames = new Set(animations.map((a) => a.name.toLowerCase()));
        for (const extra of this.extraClipSources) {
          if (roleScope === 'demon' || roleScope === 'quadruped') {
            if (extra.scope !== roleScope) continue;
          } else if (extra.scope !== 'all' && extra.scope !== roleScope) {
            continue;
          }
          if (existingNames.has(extra.name)) continue;
          if (roleScope === 'quadruped') {
            const directClip = extra.clip.clone();
            directClip.name = extra.name;
            animations.push(directClip);
            existingNames.add(extra.name);
            continue;
          }
          const retargeted = retargetMixamoClip(extra.root, extra.clip, extra.name, rootScene);
          if (retargeted && retargeted.tracks.length > 0) {
            animations.push(retargeted);
            existingNames.add(extra.name);
          }
        }
      }

      return { scene: rootScene, animations, autoScale, yFix, xFix, zFix };
    } catch (err) {
      console.warn(`No se pudo cargar modelo ${key} (${url}):`, err);
      return null;
    }
  }

  hasCustomModel(key) {
    return Boolean(this.cache.get(key));
  }

  getNormalizedTemplate(key) {
    const cached = this.cache.get(key);
    if (!cached) return null;
    const cfg = MODEL_CATALOG[key] ?? { scale: 1, rotationY: 0, yOffset: 0 };
    const clone = cached.scene.clone(true);
    const finalScale = (cached.autoScale ?? 1) * (cfg.scale ?? 1);
    clone.scale.multiplyScalar(finalScale);
    clone.rotation.y += cfg.rotationY ?? 0;
    clone.position.y += (cached.yFix ?? 0) + (cfg.yOffset ?? 0);
    const group = new THREE.Group();
    group.add(clone);
    return group;
  }

  spawn(key, variant = {}) {
    const cfg = MODEL_CATALOG[key] ?? { scale: 1, rotationY: 0, yOffset: 0 };
    const cached = this.cache.get(key);

    const wrapper = new THREE.Group();

    if (cached) {
      const clone = SkeletonUtils.clone(cached.scene);
      const finalScale = cached.autoScale * (cfg.scale ?? 1) * (variant.scale ?? 1);
      clone.scale.multiplyScalar(finalScale);
      clone.rotation.y += cfg.rotationY ?? 0;
      const basePosY = clone.position.y + (cached.yFix ?? 0) + (cfg.yOffset ?? 0);
      clone.position.set(cached.xFix ?? 0, basePosY, cached.zFix ?? 0);
      wrapper.add(clone);

      let mixer = null;
      const actions = {};
      if (cached.animations && cached.animations.length > 0) {
        mixer = new THREE.AnimationMixer(clone);
        cached.animations.forEach((clip, idx) => {
          const name = (clip.name || `anim_${idx}`).toLowerCase();
          actions[name] = mixer.clipAction(clip);
        });
      }

      return {
        group: wrapper,
        modelRoot: clone,
        basePosY,
        rig: null,
        mixer,
        actions,
        isCustomModel: true,
      };
    }

    const mesh = createProceduralModel(key, variant);
    wrapper.add(mesh);

    return {
      group: wrapper,
      modelRoot: mesh,
      basePosY: 0,
      rig: mesh.userData.rig ?? null,
      mixer: null,
      actions: {},
      isCustomModel: false,
    };
  }

  /**
   * Fuerza la subida anticipada de todas las texturas en caché a la GPU
   * para evitar tirones de pantalla cuando un modelo entra al campo visual por primera vez.
   */
  warmUpTextures(renderer) {
    if (!renderer || typeof renderer.initTexture !== 'function') return;
    const seen = new Set();
    const texKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];
    const collectFromRoot = (root) => {
      if (!root?.traverse) return;
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const tk of texKeys) {
            const tex = m[tk];
            if (tex && tex.isTexture && !seen.has(tex)) {
              seen.add(tex);
              try {
                renderer.initTexture(tex);
              } catch {}
            }
          }
        }
      });
    };

    for (const entry of this.cache.values()) {
      collectFromRoot(entry?.scene);
    }
    for (const list of [this.oakTrees, this.grassPatches, this.lowPolyTrees, this.lowPolyRocks, this.woodenBoxes, this.trashProps]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) collectFromRoot(item);
    }
  }
}

export const modelRegistry = new ModelRegistry();
