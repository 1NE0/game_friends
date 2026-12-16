import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelRegistry } from '../core/ModelRegistry.js';
import { createCrucifixMesh } from '../core/ProceduralModels.js';

export const WORLD_BOUNDS = {
  minX: -120,
  maxX: 120,
  minZ: -142,
  maxZ: 302,
};

export function createCrucifixPickup(scene, id, x, y, z) {
  const group = new THREE.Group();

  const cross = createCrucifixMesh({ scale: 1.05, emissiveIntensity: 0.65 });
  cross.position.y = 0.36;
  cross.rotation.y = 0.25;

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.92 })
  );
  pedestal.position.y = 0.11;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 18),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;

  group.add(pedestal, cross, ring);
  group.position.set(x, y, z);
  scene.add(group);
  return { id, x, z, collected: false, mesh: group, spinMesh: cross };
}

/**
 * Crea un objeto recolectable en el suelo para construir vendas ('cloth' o 'alcohol').
 */
export function createCraftPickup(scene, id, kind, x, y, z) {
  const group = new THREE.Group();
  const isCloth = kind === 'cloth';

  if (isCloth) {
    const roll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 })
    );
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.14;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.128, 0.128, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 })
    );
    band.rotation.z = Math.PI / 2;
    band.position.y = 0.14;
    group.add(roll, band);
  } else {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.095, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.1 })
    );
    bottle.position.y = 0.14;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.06, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
    );
    cap.position.y = 0.29;
    group.add(bottle, cap);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.31, 14),
    new THREE.MeshBasicMaterial({
      color: isCloth ? 0x4ade80 : 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  group.add(ring);

  group.position.set(x, y, z);
  scene.add(group);
  return { id, kind, x, z, collected: false, mesh: group };
}

/**
 * Crea un botiquín 3D en el suelo que otorga +1 Venda al recogerlo.
 */
export function createMedkitPickup(scene, id, x, y, z) {
  const inst = modelRegistry.hasCustomModel('medkit')
    ? modelRegistry.spawn('medkit')
    : {
        group: new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.22, 0.32),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
        ),
      };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 16),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  inst.group.add(ring);
  inst.group.position.set(x, y, z);
  inst.group.rotation.y = (x * 0.7 + z * 0.3) % (Math.PI * 2);
  scene.add(inst.group);
  return { id, x, z, collected: false, mesh: inst.group };
}

/**
 * Crea una caja militar de armamento que otorga el Rifle VSK y balas.
 */
export function createGunBoxPickup(scene, id, x, y, z, ammo = 60) {
  const inst = modelRegistry.hasCustomModel('gunBox')
    ? modelRegistry.spawn('gunBox')
    : {
        group: new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.36, 0.48),
          new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.6 })
        ),
      };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.68, 18),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  inst.group.add(ring);
  inst.group.position.set(x, y, z);
  inst.group.rotation.y = (x * 0.4 - z * 0.5) % (Math.PI * 2);
  scene.add(inst.group);
  return { id, x, z, ammo, collected: false, mesh: inst.group };
}

/**
 * Coloca cajas de madera (con colisión) y objetos de basura/escombros instanciados.
 */
export function placePropPacks(scene, colliders, boxCoords = [], trashCoords = []) {
  if (modelRegistry.woodenBoxes?.length > 0 && boxCoords.length > 0) {
    const placements = boxCoords.map(([x, y, z, rotY = 0, scale = 1, addCol = true]) => {
      if (addCol && colliders) colliders.push({ x, z, radius: 0.52 * scale });
      return { x, y, z, rotY, scale };
    });
    modelRegistry.buildInstancedProps(scene, modelRegistry.woodenBoxes, placements, { castShadow: false });
  }
  if (modelRegistry.trashProps?.length > 0 && trashCoords.length > 0) {
    const placements = trashCoords.map(([x, y, z, rotY = 0, scale = 1]) => ({ x, y, z, rotY, scale }));
    modelRegistry.buildInstancedProps(scene, modelRegistry.trashProps, placements, { castShadow: false });
  }
}

export const FOREST_TRAILS = [
  // Camino principal sinuoso (carretera Z=280 -> aldea Z=34)
  [[0, 280], [0, 260], [34, 232], [-28, 198], [42, 162], [-36, 126], [28, 92], [-26, 60], [0, 34]],
  // Bifurcación Oeste 1 (camino falso sin salida)
  [[0, 260], [-42, 238], [-78, 210], [-88, 178]],
  // Bifurcación Este 1 (camino falso sin salida)
  [[34, 232], [76, 208], [90, 174], [68, 146]],
  // Bifurcación Oeste 2 (camino falso profundo)
  [[-28, 198], [-74, 172], [-92, 138], [-68, 112]],
  // Bifurcación Este 2 (camino falso profundo)
  [[42, 162], [82, 138], [94, 102], [66, 78]],
  // Bifurcación Oeste 3 (ruta oculta hacia Pasadizo Oeste X = -46)
  [[-36, 126], [-82, 102], [-88, 66], [-46, 42]],
  // Bifurcación Este 3 (ruta oculta hacia Pasadizo Este X = +46)
  [[28, 92], [72, 68], [46, 42]],
  // Conexiones intermedias tipo laberinto
  [[-42, 238], [-18, 215], [-28, 198]],
  [[76, 208], [48, 184], [42, 162]],
];

function distToSegment(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.0001) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export function distToTrailNetwork(px, pz) {
  let minD = 9999;
  for (const poly of FOREST_TRAILS) {
    for (let i = 0; i < poly.length - 1; i++) {
      const d = distToSegment(px, pz, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

export function getForestTrailX(z) {
  if (z >= 280 || z <= 34) return 0;
  const main = FOREST_TRAILS[0];
  for (let i = 0; i < main.length - 1; i++) {
    const [x1, z1] = main[i];
    const [x2, z2] = main[i + 1];
    if (z <= z1 && z >= z2) {
      const t = (z1 - z) / Math.max(0.01, z1 - z2);
      return x1 + (x2 - x1) * t;
    }
  }
  return 0;
}

let customTerrainHeightFn = null;
export function setCustomTerrainHeightFn(fn) {
  customTerrainHeightFn = typeof fn === 'function' ? fn : null;
}

export function getTerrainHeight(x, z) {
  if (customTerrainHeightFn) return customTerrainHeightFn(x, z);
  // Mantener plana la carretera y suave la red de caminos; colinas en los bordes del bosque
  if (z > 272) return 0;
  const distFromCenter = Math.hypot(x * 0.75, (z + 25) * 0.65);
  if (distFromCenter < 95) return 0;
  const edge = Math.min(1, (distFromCenter - 95) / 55);
  const roadFade = z > 254 ? (272 - z) / 18 : 1;
  const dTrail = distToTrailNetwork(x, z);
  const trailFade = dTrail < 4.5 ? 0.16 : Math.min(1, 0.16 + ((dTrail - 4.5) / 8.0) * 0.84);
  return edge * roadFade * trailFade * (Math.sin(x * 0.07) * Math.cos(z * 0.07) * 2.2 + 1.2);
}

function makeSignTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  // Fondo madera envejecida
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#5a381e');
  grad.addColorStop(0.5, '#6d4425');
  grad.addColorStop(1, '#462a14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Vetas de madera
  ctx.strokeStyle = 'rgba(30, 15, 5, 0.28)';
  ctx.lineWidth = 4;
  for (let y = 18; y < canvas.height; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(320, y + 8, 680, y - 8, canvas.width, y + 3);
    ctx.stroke();
  }

  // Borde tribal
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 14;
  ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

  // Texto principal
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 116px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 10;
  ctx.fillText(title, canvas.width / 2, 138);

  // Subtítulo
  ctx.fillStyle = '#fca5a5';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 245);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(0, 0, 512, 512);

  // Grano de asfalto
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 35 + Math.floor(Math.random() * 35);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Líneas de borde blancas
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 26, 512, 10);
  ctx.fillRect(0, 476, 512, 10);

  // Línea amarilla discontinua central
  ctx.fillStyle = '#facc15';
  for (let x = 20; x < 512; x += 110) {
    ctx.fillRect(x, 250, 64, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(20, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e5e5e5';
  ctx.fillRect(0, 0, 256, 256);

  // Grano orgánico de tierra, hojas y pasto multiplicado por vertexColors
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 1 + rand() * 3.5;
    const h = 1 + rand() * 2.5;
    const v = Math.floor(175 + rand() * 75);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 350; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(135,145,125,0.45)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 4);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WorldBuilder {
  constructor(scene) {
    this.scene = scene;
    this.colliders = []; // { x, z, radius }
    this.bushes = [];    // { x, z, radius }
    this.bushTransforms = [];
    this.trees = [];     // { x, z, radius }
    this.huts = [];      // { x, z, radius, isBossHut }
    this.torches = [];   // luces animadas de fogatas/antorchas
    this.bicycles = [];
    this.companions = [];
    this.medicineSpots = [];
    this.rockPickups = [];
    this.shotgunPickup = null;
    this.shellPickups = [];
    this.craftPickups = [];
    this.medkitPickups = [];
    this.gunBoxPickups = [];
    this.crucifixPickups = [];
    this.exitZone = new THREE.Vector3(0, 0, 284);
    this.exitBeacon = null;
    this.signPosition = new THREE.Vector3(0, 0, 68);
    this.skyboxMesh = null;
    this.cullables = [];

    this.bushMatA = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 });
    this.bushMatB = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 });
    this.bushGeos = [
      new THREE.DodecahedronGeometry(0.95, 1),
      new THREE.DodecahedronGeometry(0.72, 1),
      new THREE.DodecahedronGeometry(0.75, 1),
      new THREE.DodecahedronGeometry(0.68, 1),
    ];
  }

  build() {
    setCustomTerrainHeightFn(null);
    this.buildSkyAndLights();
    this.loadSkybox();
    this.buildTerrain();
    this.buildRoadAndBikes();
    this.buildForestTrailAndSign();
    this.buildVillage();
    this.buildDenseJungle();
    this.buildExtractionBeacon();

    if (this.bushTransforms.length > 0 && modelRegistry.hasCustomModel('bush')) {
      const bushTpl = modelRegistry.getNormalizedTemplate('bush');
      if (bushTpl) {
        modelRegistry.buildInstancedProps(this.scene, [bushTpl], this.bushTransforms, {
          castShadow: false,
        });
      }
    }

    return {
      colliders: this.colliders,
      bushes: this.bushes,
      huts: this.huts,
      companions: this.companions,
      medicineSpots: this.medicineSpots,
      rockPickups: this.rockPickups,
      shotgunPickup: this.shotgunPickup,
      shellPickups: this.shellPickups,
      craftPickups: this.craftPickups,
      medkitPickups: this.medkitPickups,
      gunBoxPickups: this.gunBoxPickups,
      crucifixPickups: this.crucifixPickups,
      exitZone: this.exitZone,
      exitBeacon: this.exitBeacon,
      torches: this.torches,
      signPosition: this.signPosition,
      cullables: this.cullables,
      getSkybox: () => this.skyboxMesh,
    };
  }

  loadSkybox() {
    const gltfLoader = new GLTFLoader();
    gltfLoader
      .loadAsync('/skybox/night.glb')
      .then((gltf) => {
        const sky = gltf.scene;
        sky.traverse((obj) => {
          if (obj.isMesh) {
            const oldMat = obj.material;
            const map = oldMat?.map ?? null;
            if (map) map.colorSpace = THREE.SRGBColorSpace;
            obj.material = new THREE.MeshBasicMaterial({
              map,
              color: map ? 0xffffff : (oldMat?.color ?? 0x0b1528),
              side: THREE.DoubleSide,
              fog: false,
              depthWrite: false,
            });
            obj.castShadow = false;
            obj.receiveShadow = false;
            obj.frustumCulled = false;
            obj.renderOrder = -10;
          }
        });

        const box = new THREE.Box3().setFromObject(sky);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z, 1);
        const scale = 240 / maxDim;

        const pivot = new THREE.Group();
        sky.position.sub(center);
        pivot.add(sky);
        pivot.scale.setScalar(scale);
        pivot.renderOrder = -10;

        this.scene.add(pivot);
        this.skyboxMesh = pivot;
      })
      .catch((err) => {
        console.warn('No se pudo cargar night.glb:', err);
      });
  }

  buildSkyAndLights() {
    this.scene.background = new THREE.Color(0x050a14);
    this.scene.fog = new THREE.FogExp2(0x09131f, 0.022);

    // Luz de luna nocturna suave
    const hemi = new THREE.HemisphereLight(0x3a5a8c, 0x0e1610, 0.42);
    this.scene.add(hemi);

    // Luz direccional lunar con sombras
    const moon = new THREE.DirectionalLight(0x8bb8ff, 0.55);
    moon.position.set(85, 145, 75);
    moon.castShadow = true;
    moon.shadow.mapSize.set(512, 512);
    moon.shadow.camera.near = 10;
    moon.shadow.camera.far = 360;
    const d = 145;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.bias = -0.0005;
    this.scene.add(moon);
  }

  buildTerrain() {
    const geo = new THREE.PlaneGeometry(340, 560, 150, 210);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 90);

    const pos = geo.attributes.position;
    const colors = [];
    const cForest = new THREE.Color(0x2f5a2e);
    const cTrail = new THREE.Color(0x7a5c3e);
    const cVillage = new THREE.Color(0x634d35);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      // Pintar red de caminos de tierra entre Z=280 y Z=34 (+ franja frente a empalizada)
      const distToTrail = distToTrailNetwork(x, z);
      let col = cForest.clone();

      if ((z >= 34 && z <= 282 && distToTrail < 4.5) || (z >= 34 && z <= 42 && Math.abs(x) <= 48 && Math.abs(x) >= 4)) {
        col.lerp(cTrail, 0.9);
      } else if (z >= 22 && z < 34 && Math.abs(x) < 6) {
        col.lerp(cTrail, 0.9);
      } else if (z < 24 && z > -130 && Math.hypot(x, z + 45) < 88) {
        // Suelo terroso en áreas de la aldea
        const noise = (Math.sin(x * 0.15) + Math.cos(z * 0.15)) * 0.5;
        col.lerp(cVillage, noise > 0 ? 0.65 : 0.25);
      }

      colors.push(col.r, col.g, col.b);
    }

    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: makeGroundTexture(),
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    });

    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildRoadAndBikes() {
    // Carretera asfaltada en Z = 289
    const roadTex = makeRoadTexture();
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 14),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.04, 289);
    road.receiveShadow = true;
    this.scene.add(road);

    // Berma de grava
    const shoulder = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 22),
      new THREE.MeshStandardMaterial({ color: 0x4b473e, roughness: 1 })
    );
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(0, 0.02, 289);
    shoulder.receiveShadow = true;
    this.scene.add(shoulder);

    // Postes reflectivos de carretera
    const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
    const refMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12 });
    for (let x = -110; x <= 110; x += 22) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 6), postMat);
      post.position.set(x, 0.5, 297);
      const ref = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.04), refMat);
      ref.position.set(x, 0.85, 296.93);
      this.scene.add(post, ref);
    }

    // Carro parqueado limpiamente sobre el carril derecho siguiendo la dirección de la carretera (eje X)
    const carInst = modelRegistry.spawn('car');
    const carX = 7.5;
    const carZ = 285.6;
    carInst.group.position.set(carX, 0.04, carZ);
    carInst.group.rotation.y = 0;
    this.scene.add(carInst.group);
    this.cullables.push({ obj: carInst.group, x: carX, z: carZ, maxDistSq: 180 * 180 });
    this.colliders.push({ x: carX - 1.2, z: carZ, radius: 1.25 });
    this.colliders.push({ x: carX + 1.2, z: carZ, radius: 1.25 });

    // Tres amigos esperando en la carretera junto al carro (Brayan, Wiliam y Albeiro)
    const compData = [
      {
        name: 'Brayan',
        modelKey: 'friendBrayan',
        x: -5.2,
        z: 278.0,
        rotY: 0.5,
        shirtColor: 0x16a34a,
        line: 'Brayan: "Dejamos el carro parqueado aquí, Sebas. Hay varios caminos en este bosque; busca el que lleva a Villagorgona."',
      },
      {
        name: 'Wiliam',
        modelKey: 'friendWiliam',
        x: 4.8,
        z: 277.5,
        rotY: -0.6,
        shirtColor: 0x475569,
        line: 'Wiliam: "A Juancho se lo llevó su mujer al ranchón del fondo. Busca los 4 medicamentos en las chozas para despertarlo."',
      },
      {
        name: 'Albeiro',
        modelKey: 'friendAlbeiro',
        x: 1.8,
        z: 279.2,
        rotY: -0.25,
        shirtColor: 0x0284c7,
        line: 'Albeiro: "Ojo con los caminos falsos, Sebas. Usa C para sigilo y F para distraer a los indios con piedras."',
      },
    ];

    for (const c of compData) {
      const inst = modelRegistry.spawn(c.modelKey, { shirtColor: c.shirtColor });
      inst.group.position.set(c.x, 0, c.z);
      inst.group.rotation.y = c.rotY;
      this.scene.add(inst.group);
      this.companions.push({ ...c, instance: inst });
    }
  }

  buildForestTrailAndSign() {
    // Arco / Letrero "VILLAGORGONA" en Z = 62 (oculto tras varias curvas del bosque)
    const signZ = 62;
    const trailXAtSign = getForestTrailX(signZ);
    this.signPosition.set(trailXAtSign, 0, signZ);

    const signGroup = new THREE.Group();
    signGroup.position.copy(this.signPosition);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2e16, roughness: 0.9 });
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 5.2, 8), woodMat);
    postL.position.set(-4.0, 2.6, 0);
    postL.castShadow = true;

    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 5.2, 8), woodMat);
    postR.position.set(4.0, 2.6, 0);
    postR.castShadow = true;

    const boardTex = makeSignTexture('VILLAGORGONA', 'TERRITORIO INDÍGENA • SOLO SIGILO');
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 2.1, 0.28),
      [
        woodMat,
        woodMat,
        woodMat,
        woodMat,
        new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.7 }),
        new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.7 }),
      ]
    );
    board.position.set(0, 4.3, 0);
    board.castShadow = true;
    signGroup.add(postL, postR, board);

    // Antorchas en el letrero
    for (const side of [-1, 1]) {
      this.addTorchLight(signGroup, side * 4.0, 3.2, 0.45);
    }

    this.scene.add(signGroup);
    this.colliders.push({ x: trailXAtSign - 4.0, z: signZ, radius: 0.45 });
    this.colliders.push({ x: trailXAtSign + 4.0, z: signZ, radius: 0.45 });

    // Arbustos de sigilo distribuidos a lo largo de todos los caminos del bosque
    for (const poly of FOREST_TRAILS) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const steps = Math.max(1, Math.floor(len / 8));
        const nx = -(z2 - z1) / Math.max(0.01, len);
        const nz = (x2 - x1) / Math.max(0.01, len);
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const side = s % 2 === 0 ? 1 : -1;
          const bx = x1 + (x2 - x1) * t + nx * side * 3.1;
          const bz = z1 + (z2 - z1) * t + nz * side * 3.1;
          this.addStealthBush(bx, bz, 1.5);
        }
      }
    }
  }

  addHutWallColliders(hx, hz, rotY, radius) {
    // Colisionadores en arco dejando libre la puerta en theta [-0.24*PI .. +0.24*PI]
    const segments = 14;
    const startTheta = Math.PI * 0.25;
    const endTheta = Math.PI * 1.75;
    for (let i = 0; i <= segments; i++) {
      const theta = startTheta + (i / segments) * (endTheta - startTheta);
      const wx = hx + radius * Math.sin(theta + rotY);
      const wz = hz + radius * Math.cos(theta + rotY);
      this.colliders.push({ x: wx, z: wz, radius: 0.55 });
    }
  }

  buildVillage() {
    // 1. Fogata central de Villagorgona (0, 0, -10)
    this.addCampfire(0, -10);

    // 2. Chozas transitables de la aldea (se puede entrar por la puerta a buscar medicamentos)
    const hutSpecs = [
      // Entrada y Plaza Central
      { x: -24, z: 10, rotY: 2.3 },
      { x: 24, z: 8, rotY: -2.2 },
      { x: -26, z: -26, rotY: 1.4 },
      { x: 26, z: -24, rotY: -1.3 },
      { x: 0, z: -38, rotY: 0.1 },
      // Sector Oeste (Curación)
      { x: -56, z: -8, rotY: 1.4 },
      { x: -72, z: -32, rotY: 0.9 },
      { x: -50, z: -48, rotY: 0.4 },
      { x: -74, z: -6, rotY: 2.1 },
      // Sector Este (Almacén)
      { x: 58, z: -14, rotY: -1.5 },
      { x: 74, z: -40, rotY: -0.8 },
      { x: 52, z: -56, rotY: -0.3 },
      { x: 74, z: -12, rotY: -2.0 },
      // Sector Norte / Altar
      { x: 42, z: -88, rotY: -0.7 },
      { x: 16, z: -94, rotY: 0.25 },
      { x: 58, z: -68, rotY: -1.1 },
      // Ranchón de la Mujer (Jefa) donde está raptado el amigo
      { x: -30, z: -118, rotY: 0.15, isBossHut: true, scale: 1.1 },
    ];

    const useCustomHuts = modelRegistry.hasCustomModel('hut');
    const hutPlacements = [];

    for (const h of hutSpecs) {
      const scale = h.scale ?? 1;
      const baseRadius = (h.isBossHut ? 5.6 : 4.0) * scale;

      if (useCustomHuts) {
        hutPlacements.push({ x: h.x, y: 0, z: h.z, rotY: h.rotY, scale });
        this.addHutWallColliders(h.x, h.z, h.rotY, 3.45 * scale);
        this.huts.push({
          x: h.x,
          z: h.z,
          radius: baseRadius,
          isBossHut: Boolean(h.isBossHut),
          roofMesh: null,
        });
      } else {
        const inst = modelRegistry.spawn('hut', { isBossHut: h.isBossHut, scale });
        inst.group.position.set(h.x, 0, h.z);
        inst.group.rotation.y = h.rotY;
        this.scene.add(inst.group);

        this.addHutWallColliders(h.x, h.z, h.rotY, baseRadius);

        let roofMesh = null;
        inst.group.traverse((obj) => {
          if (obj.userData && obj.userData.roof) roofMesh = obj.userData.roof;
        });

        this.cullables.push({ obj: inst.group, x: h.x, z: h.z, maxDistSq: 115 * 115 });

        this.huts.push({
          x: h.x,
          z: h.z,
          radius: baseRadius,
          isBossHut: Boolean(h.isBossHut),
          roofMesh,
        });
      }

      if (h.isBossHut) {
        this.addCampfire(h.x + 8, h.z + 9);
      }
    }

    if (useCustomHuts && hutPlacements.length > 0) {
      const hutTpl = modelRegistry.getNormalizedTemplate('hut');
      if (hutTpl) {
        modelRegistry.buildInstancedProps(this.scene, [hutTpl], hutPlacements, { castShadow: false });
      }
    }

    // Muro empalizado optimizado (palisade.glb 607KB instanciado sin huecos)
    if (modelRegistry.hasCustomModel('palisade')) {
      const palTpl = modelRegistry.getNormalizedTemplate('palisade');
      if (palTpl) {
        const palBox = new THREE.Box3().setFromObject(palTpl);
        const palSize = new THREE.Vector3();
        palBox.getSize(palSize);
        const segStep = Math.max(3.2, Math.max(palSize.x, palSize.z) * 0.92);

        const wallPlacements = [];
        const addWallSegment = (wx, wz, rotY) => {
          wallPlacements.push({ x: wx, y: 0, z: wz, rotY, scale: 1 });
          const dx = Math.cos(rotY) * (segStep * 0.28);
          const dz = -Math.sin(rotY) * (segStep * 0.28);
          this.colliders.push({ x: wx - dx, z: wz - dz, radius: 1.75 });
          this.colliders.push({ x: wx + dx, z: wz + dz, radius: 1.75 });
        };

        // Muro frontal Z = 34 (solo abre puerta central y pasadizos en X = ±46)
        for (let x = -82; x <= -11; x += segStep) {
          if (Math.abs(x + 46) < 3.5) continue;
          addWallSegment(x, 34, 0);
        }
        for (let x = 11; x <= 82; x += segStep) {
          if (Math.abs(x - 46) < 3.5) continue;
          addWallSegment(x, 34, 0);
        }
        // Flancos laterales cerrados desde Z = 32 hasta el fondo Z = -136
        for (let z = 32; z >= -136; z -= segStep) {
          addWallSegment(-84, z, Math.PI / 2);
          addWallSegment(84, z, Math.PI / 2);
        }
        // Muro trasero cerrado Z = -136 (cierra la aldea detrás del Ranchón)
        for (let x = -82; x <= 82; x += segStep) {
          addWallSegment(x, -136, 0);
        }

        modelRegistry.buildInstancedProps(this.scene, [palTpl], wallPlacements, { castShadow: false });
      }
    } else {
      this.buildLowPolyPalisade();
    }

    // Fogatas secundarias para ambiente
    this.addCampfire(-58, -28);
    this.addCampfire(58, -36);
    this.addCampfire(30, -78);

    // Tótems tribales decorativos
    const totemCoords = [
      [-14, 24],
      [14, 24],
      [-16, -54],
      [16, -54],
      [-40, -104],
      [-18, -104],
    ];
    for (const [tx, tz] of totemCoords) {
      this.addTotem(tx, tz);
    }

    // Muchísimos arbustos estratégicos en la aldea para rutas de sigilo entre chozas
    const villageBushes = [
      // Entrada norte de la aldea
      [-12, 30], [12, 30], [-7, 24], [8, 22], [-18, 20], [18, 18], [-28, 22], [28, 20],
      // Alrededor de plaza central
      [-12, -2], [13, -4], [-15, -16], [15, -16], [-8, -28], [10, -28], [-35, 2], [35, 0],
      [-18, -42], [18, -42], [-34, -14], [34, -14],
      // Sector Oeste (Chozas de Curación)
      [-44, -12], [-48, -22], [-54, -18], [-64, -18], [-66, -4], [-80, -18],
      [-62, -40], [-78, -44], [-58, -56], [-40, -40], [-42, -56],
      // Sector Este (Almacén Tribal)
      [44, -10], [48, -24], [64, -24], [66, -6], [82, -22], [62, -44],
      [82, -46], [62, -62], [40, -44], [42, -58], [66, -54],
      // Corredor Norte y Altar
      [-12, -50], [12, -52], [-22, -66], [22, -66], [4, -68], [32, -68],
      [26, -86], [48, -80], [54, -96], [28, -102], [4, -92],
      // Camino al Ranchón de la Mujer
      [-16, -78], [-34, -84], [-46, -90], [-14, -92], [-24, -98],
      [-42, -108], [-12, -108], [-18, -128], [-44, -124], [-30, -132],
    ];
    for (const [bx, bz] of villageBushes) {
      this.addStealthBush(bx, bz, 1.55 + Math.random() * 0.45);
    }

    // 4 Medicamentos (pills.glb) colocados al frente de 4 chozas (visibles y accesibles)
    const medPoint = (hx, hz, rotY) => {
      const dist = useCustomHuts ? 4.4 : -1.9;
      return {
        x: hx + Math.sin(rotY) * dist,
        z: hz + Math.cos(rotY) * dist,
      };
    };

    const pWest = medPoint(-72, -32, 0.9);
    const pEast = medPoint(74, -40, -0.8);
    const pCenter = medPoint(0, -38, 0.1);
    const pNorth = medPoint(42, -88, -0.7);

    const meds = [
      { id: 'med-1', name: 'Suero Antídoto (Choza Oeste)', x: pWest.x, z: pWest.z },
      { id: 'med-2', name: 'Analgésico de Campo (Choza Este)', x: pEast.x, z: pEast.z },
      { id: 'med-3', name: 'Vendas Estériles (Choza Curandero)', x: pCenter.x, z: pCenter.z },
      { id: 'med-4', name: 'Botiquín Herbal (Choza Altar)', x: pNorth.x, z: pNorth.z },
    ];

    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6d4425, roughness: 0.9 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
    const useCustomCrates = modelRegistry.hasCustomModel('crate');
    for (const m of meds) {
      if (useCustomHuts) {
        if (useCustomCrates) {
          const crateInst = modelRegistry.spawn('crate');
          crateInst.group.position.set(m.x, 0, m.z);
          this.scene.add(crateInst.group);
        } else {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.65), crateMat);
          crate.position.set(m.x, 0.275, m.z);
          this.scene.add(crate);
        }
      }
      const inst = modelRegistry.spawn('medicine');
      inst.group.position.set(m.x, useCustomHuts ? (useCustomCrates ? 0.65 : 0.58) : 0.68, m.z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 18), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      inst.group.add(ring);
      this.scene.add(inst.group);
      this.medicineSpots.push({
        ...m,
        collected: false,
        mesh: inst.group,
      });
    }

    // Piedras individuales recogibles en el suelo (cada piedra tiene su propio evento y desaparece al recogerla)
    const rockPickupGeo = new THREE.DodecahedronGeometry(0.19, 0);
    const rockCoords = [
      [0, 195], [28, 166], [-58, 142], [58, 146], [-24, 134], [32, 96], [-58, 110],
      [getForestTrailX(56), 56], [getForestTrailX(44), 44], [-10, 28], [10, 26], [-18, 4], [18, 4], [-6, -18], [8, -20],
      [-38, -8], [-52, -24], [-66, -16], [-46, -42],
      [40, -14], [54, -28], [66, -24], [46, -48],
      [-18, -56], [16, -60], [28, -82], [48, -94],
      [-20, -88], [-38, -98], [-16, -112], [-42, -116],
    ];
    let rockIdx = 0;
    rockCoords.forEach(([cx, cz]) => {
      for (let k = 0; k < 2; k++) {
        const rx = cx + (k === 0 ? -0.45 : 0.45);
        const rz = cz + (k === 0 ? 0.25 : -0.25);
        const mat = new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.85 });
        const stone = new THREE.Mesh(rockPickupGeo, mat);
        stone.position.set(rx, getTerrainHeight(rx, rz) + 0.14, rz);
        stone.rotation.set(k * 0.8, k * 1.4, 0);
        stone.scale.set(1.0 + k * 0.15, 0.72, 1.0);
        this.scene.add(stone);
        this.cullables.push({ obj: stone, x: rx, z: rz, maxDistSq: 70 * 70 });
        this.rockPickups.push({ id: `rock-${rockIdx++}`, x: rx, z: rz, collected: false, mesh: stone });
      }
    });

    // Escopeta al lado de Juancho (Ranchón del Noroeste) con 5 cartuchos
    const sgX = -26.8;
    const sgZ = -109.5;
    const sgInst = modelRegistry.hasCustomModel('shotgunPickup')
      ? modelRegistry.spawn('shotgunPickup')
      : { group: new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.16), new THREE.MeshStandardMaterial({ color: 0x3f2e1e })) };
    sgInst.group.position.set(sgX, 0.18, sgZ);
    sgInst.group.rotation.y = 0.45;
    const sgRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.58, 18),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    sgRing.rotation.x = -Math.PI / 2;
    sgRing.position.y = -0.14;
    sgInst.group.add(sgRing);
    this.scene.add(sgInst.group);
    this.shotgunPickup = { x: sgX, z: sgZ, shells: 5, collected: false, mesh: sgInst.group };

    // Cajas de cartuchos de escopeta repartidas por el mapa (+3 cartuchos cada una)
    const shellCoords = [
      [-24, 10, false],    // Choza entrada oeste
      [24, 8, false],      // Choza entrada este
      [-56, -12, false],   // Sector Oeste
      [58, -18, false],    // Sector Este
      [0, -40, false],     // Choza Curandero centro
      [42, -85, false],    // Sector Norte / Altar
      [-46, 28, false],    // Pasadizo Oeste
      [-56, -72, false],   // Pasadizo Norte
      // Cajas extra que aparecen por la ruta de escape en modo horda
      [-24, -95, true], [-12, -72, true], [4, -48, true], [-8, -22, true], [6, -4, true],
      [-4, 18, true], [2, 34, true], [getForestTrailX(75), 75, true], [getForestTrailX(120), 120, true], [getForestTrailX(175), 175, true],
    ];
    shellCoords.forEach(([sx, sz, isHordeDrop], idx) => {
      const shInst = modelRegistry.hasCustomModel('ammoShells')
        ? modelRegistry.spawn('ammoShells')
        : { group: new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.2), new THREE.MeshStandardMaterial({ color: 0xb91c1c })) };
      shInst.group.position.set(sx, getTerrainHeight(sx, sz) + 0.05, sz);
      shInst.group.rotation.y = idx * 0.9;
      shInst.group.visible = !isHordeDrop;
      const shRing = new THREE.Mesh(
        new THREE.RingGeometry(0.26, 0.34, 14),
        new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
      );
      shRing.rotation.x = -Math.PI / 2;
      shRing.position.y = 0.02;
      shInst.group.add(shRing);
      this.scene.add(shInst.group);
      if (!isHordeDrop) {
        this.cullables.push({ obj: shInst.group, x: sx, z: sz, maxDistSq: 75 * 75 });
      }
      this.shellPickups.push({
        id: `shells-${idx}`,
        x: sx,
        z: sz,
        amount: isHordeDrop ? 4 : 3,
        isHordeDrop,
        collected: isHordeDrop,
        mesh: shInst.group,
      });
    });

    // Materiales por el bosque y la aldea para construir vendas (Tela + Alcohol)
    const craftCoords = [
      ['cloth', getForestTrailX(248) + 2.2, 248],
      ['alcohol', getForestTrailX(212) - 2.4, 212],
      ['cloth', getForestTrailX(142) + 2.5, 142],
      ['alcohol', getForestTrailX(78) - 2.3, 78],
      ['cloth', -18, 12],
      ['alcohol', 20, -14],
      ['cloth', -48, -32],
      ['alcohol', 42, -52],
    ];
    craftCoords.forEach(([kind, cx, cz], idx) => {
      const cp = createCraftPickup(this.scene, `craft-${idx}`, kind, cx, getTerrainHeight(cx, cz), cz);
      this.cullables.push({ obj: cp.mesh, x: cx, z: cz, maxDistSq: 75 * 75 });
      this.craftPickups.push(cp);
    });

    // Botiquines 3D (vendas directas) por camino y aldea
    const medkitCoords = [
      [getForestTrailX(190) - 2.0, 190],
      [14, 18],
      [-22, -16],
      [26, -68],
      [-25, -106],
    ];
    medkitCoords.forEach(([mx, mz], idx) => {
      const mk = createMedkitPickup(this.scene, `medkit-${idx}`, mx, getTerrainHeight(mx, mz), mz);
      this.cullables.push({ obj: mk.mesh, x: mx, z: mz, maxDistSq: 75 * 75 });
      this.medkitPickups.push(mk);
    });

    // Cajas de armamento (Rifle VSK automático + munición)
    const gunBoxCoords = [
      [-4.2, 24],
      [34, -42],
      [-28.5, -98],
    ];
    gunBoxCoords.forEach(([gx, gz], idx) => {
      const gb = createGunBoxPickup(this.scene, `gunbox-${idx}`, gx, getTerrainHeight(gx, gz), gz, 60);
      this.cullables.push({ obj: gb.mesh, x: gx, z: gz, maxDistSq: 75 * 75 });
      this.gunBoxPickups.push(gb);
    });

    // Crucifijos sagrados (al equiparlos en la mano espantan a los cuadrúpedos)
    const crucifixCoords = [
      [-2.2, 264],
      [11.5, 6],
    ];
    crucifixCoords.forEach(([cx, cz], idx) => {
      const cr = createCrucifixPickup(this.scene, `crucifix-${idx}`, cx, getTerrainHeight(cx, cz), cz);
      this.cullables.push({ obj: cr.mesh, x: cx, z: cz, maxDistSq: 80 * 80 });
      this.crucifixPickups.push(cr);
    });

    // Cajas de madera (cobertura) y basura/escombros alrededor de la aldea
    const boxPlacements = [
      [-12, 16, 0.3], [14, 12, 1.1], [-6, -18, 0.7], [8, -14, -0.4],
      [-20, -48, 0.2], [22, -46, 1.4], [-22, -104, 0.8], [16, -92, 0.5],
      [-34, -28, 1.0], [32, 4, 0.2],
    ].map(([bx, bz, rot]) => [bx, getTerrainHeight(bx, bz), bz, rot, 1.0, true]);

    const trashPlacements = [
      [getForestTrailX(255) + 1.8, 255, 0.4], [getForestTrailX(165) - 2.1, 165, 1.7],
      [-3.5, 29, 0.9], [4.1, 22, 2.1], [-9.2, 11, 0.3], [11.5, 9, 1.4],
      [-5.4, -7, 2.5], [6.2, -11, 0.8], [-15.2, -24, 1.1], [17.4, -31, 0.6],
      [-3.8, -46, 2.9], [12.1, -55, 1.8], [-24.5, -88, 0.2], [8.5, -82, 2.2],
    ].map(([tx, tz, rot]) => [tx, getTerrainHeight(tx, tz), tz, rot, 1.0]);

    placePropPacks(this.scene, this.colliders, boxPlacements, trashPlacements);
  }

  buildDenseJungle() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b321d, roughness: 0.95 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x1e4d26, roughness: 0.85 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x26612d, roughness: 0.85 });

    const isClearZone = (x, z) => {
      // No poner árboles sobre la carretera
      if (z > 275) return true;
      // Red de caminos del bosque
      if (z >= 34 && z <= 281 && distToTrailNetwork(x, z) < 5.1) return true;
      // Franja frente a la empalizada para acceder a pasadizos laterales
      if (z >= 35 && z <= 43 && Math.abs(x) <= 50) return true;
      // Entrada central dentro de la aldea
      if (z >= 22 && z < 35 && Math.abs(x) < 7) return true;
      // Cerca de chozas, fogatas o medicamentos
      for (const h of this.huts) {
        if (Math.hypot(x - h.x, z - h.z) < h.radius + 5.5) return true;
      }
      // Plaza central
      if (Math.hypot(x, z + 10) < 13) return true;
      // Corredores dentro de la aldea
      if (Math.hypot(x, z + 55) < 16) return true;
      if (Math.hypot(x + 30, z + 115) < 14) return true;
      return false;
    };

    // Semilla determinista para consistencia
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Geometrías compartidas e instanciadas para árboles ligeros a 60fps
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.44, 4.2, 6);
    trunkGeo.translate(0, 2.1, 0);
    const canopyGeo1 = new THREE.DodecahedronGeometry(2.2, 1);
    canopyGeo1.scale(1.15, 0.85, 1.15);
    canopyGeo1.translate(0, 4.9, 0);
    const canopyGeo2 = new THREE.DodecahedronGeometry(1.55, 1);
    canopyGeo2.translate(0.55, 6.2, -0.35);

    const treeTransforms = [];
    // 1. Muro denso de árboles + colisionadores sólidos rodeando TODOS los caminos y bifurcaciones
    for (const poly of FOREST_TRAILS) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const steps = Math.max(2, Math.floor(len / 2.4));
        const nx = -(z2 - z1) / Math.max(0.01, len);
        const nz = (x2 - x1) / Math.max(0.01, len);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = x1 + (x2 - x1) * t;
          const pz = z1 + (z2 - z1) * t;
          if (pz < 43) continue;
          for (const side of [-1, 1]) {
            const bx = px + nx * side * 4.8;
            const bz = pz + nz * side * 4.8;
            if (distToTrailNetwork(bx, bz) < 4.2) continue; // Mantener libres las intersecciones
            this.colliders.push({ x: bx, z: bz, radius: 1.75 });
            const tx = px + nx * side * (5.4 + rand() * 1.1);
            const tz = pz + nz * side * (5.4 + rand() * 1.1);
            const sc = 0.95 + rand() * 0.55;
            treeTransforms.push({ x: tx, y: getTerrainHeight(tx, tz) - 0.35 * sc, z: tz, rotY: rand() * Math.PI * 2, scale: sc });
            const tx2 = px + nx * side * (8.5 + rand() * 1.8);
            const tz2 = pz + nz * side * (8.5 + rand() * 1.8);
            if (!isClearZone(tx2, tz2)) {
              const sc2 = 1.0 + rand() * 0.65;
              treeTransforms.push({ x: tx2, y: getTerrainHeight(tx2, tz2) - 0.35 * sc2, z: tz2, rotY: rand() * Math.PI * 2, scale: sc2 });
            }
          }
        }
      }
      // Cerrar extremos de caminos falsos (sin salida) con árboles y colisionadores
      const [ex, ez] = poly[poly.length - 1];
      if (ez > 50) {
        for (let a = -2; a <= 2; a++) {
          const bx = ex + a * 2.2;
          const bz = ez - 4.4;
          this.colliders.push({ x: bx, z: bz, radius: 1.75 });
          const sc = 1.0 + rand() * 0.5;
          treeTransforms.push({ x: bx, y: getTerrainHeight(bx, bz) - 0.35 * sc, z: bz, rotY: rand() * Math.PI * 2, scale: sc });
        }
      }
    }
    // Bloquear entrada al bosque desde la carretera fuera de la boca principal (X = [-5..5], Z = 275)
    for (let x = -118; x <= 118; x += 2.6) {
      if (Math.abs(x) <= 4.6) continue;
      this.colliders.push({ x, z: 275, radius: 1.65 });
      if (Math.abs(x) % 5.2 < 2.6) {
        const sc = 0.95 + rand() * 0.5;
        treeTransforms.push({ x, y: getTerrainHeight(x, 273.5) - 0.35 * sc, z: 273.5, rotY: rand() * Math.PI * 2, scale: sc });
      }
    }

    for (let i = 0; i < 950; i++) {
      const x = (rand() - 0.5) * 260;
      const z = -150 + rand() * 424;
      if (isClearZone(x, z)) continue;

      const scale = 0.85 + rand() * 0.85;
      const yBase = getTerrainHeight(x, z) - 0.35 * scale;

      if (modelRegistry.hasCustomModel('tree')) {
        const inst = modelRegistry.spawn('tree', { scale });
        inst.group.position.set(x, yBase, z);
        inst.group.rotation.y = rand() * Math.PI * 2;
        this.scene.add(inst.group);
      } else {
        treeTransforms.push({ x, y: yBase, z, rotY: rand() * Math.PI * 2, scale });
      }

      this.colliders.push({ x, z, radius: 0.55 * scale });

      // Arbustos silvestres extra en el bosque
      if (rand() < 0.4 && z < 104) {
        this.addStealthBush(x + (rand() - 0.5) * 3.5, z + (rand() - 0.5) * 3.5, 1.45 + rand() * 0.35);
      }
    }

    if (treeTransforms.length > 0) {
      if (modelRegistry.lowPolyTrees.length > 0) {
        modelRegistry.buildInstancedProps(this.scene, modelRegistry.lowPolyTrees, treeTransforms, {
          castShadow: false,
        });
      } else {
        const instTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTransforms.length);
        const instCrown1 = new THREE.InstancedMesh(canopyGeo1, leafMat1, treeTransforms.length);
        const instCrown2 = new THREE.InstancedMesh(canopyGeo2, leafMat2, treeTransforms.length);
        instTrunk.castShadow = false;
        instTrunk.receiveShadow = true;
        instCrown1.castShadow = false;
        instCrown1.receiveShadow = true;
        instCrown2.castShadow = false;

        const dummy = new THREE.Object3D();
        treeTransforms.forEach((t, idx) => {
          dummy.position.set(t.x, t.y, t.z);
          dummy.rotation.set(0, t.rotY, 0);
          dummy.scale.setScalar(t.scale);
          dummy.updateMatrix();
          instTrunk.setMatrixAt(idx, dummy.matrix);
          instCrown1.setMatrixAt(idx, dummy.matrix);
          instCrown2.setMatrixAt(idx, dummy.matrix);
        });
        instTrunk.instanceMatrix.needsUpdate = true;
        instCrown1.instanceMatrix.needsUpdate = true;
        instCrown2.instanceMatrix.needsUpdate = true;
        this.scene.add(instTrunk, instCrown1, instCrown2);
      }
    }

    // Matas de pasto ligeras instanciadas (sin sobrecargar la GPU)
    const grassGeo = new THREE.ConeGeometry(0.22, 0.55, 4);
    grassGeo.translate(0, 0.27, 0);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.9 });
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, 180);
    const gDummy = new THREE.Object3D();
    for (let i = 0; i < 180; i++) {
      const gx = (rand() - 0.5) * 230;
      const gz = -135 + rand() * 238;
      gDummy.position.set(gx, getTerrainHeight(gx, gz), gz);
      gDummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
      gDummy.scale.setScalar(0.8 + rand() * 0.9);
      gDummy.updateMatrix();
      grassInst.setMatrixAt(i, gDummy.matrix);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    this.scene.add(grassInst);

    // Rocas decorativas (usa roca low-poly instanciada si está disponible)
    const rockTransforms = [];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.95 });
    for (let i = 0; i < 45; i++) {
      const x = (rand() - 0.5) * 240;
      const z = -140 + rand() * 235;
      if (isClearZone(x, z)) continue;
      const r = 0.7 + rand() * 1.1;
      if (modelRegistry.lowPolyRocks.length > 0) {
        rockTransforms.push({ x, y: getTerrainHeight(x, z) - 0.15 * r, z, rotY: rand() * Math.PI * 2, scale: r });
      } else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
        rock.position.set(x, getTerrainHeight(x, z) + r * 0.45, z);
        rock.rotation.set(rand() * 2, rand() * 2, 0);
        rock.scale.y = 0.65;
        rock.castShadow = false;
        rock.receiveShadow = true;
        this.scene.add(rock);
        this.cullables.push({ obj: rock, x, z, maxDistSq: 85 * 85 });
      }
      this.colliders.push({ x, z, radius: r * 0.9 });
    }
    if (rockTransforms.length > 0) {
      modelRegistry.buildInstancedProps(this.scene, modelRegistry.lowPolyRocks, rockTransforms, {
        castShadow: false,
      });
    }
  }

  addStealthBush(x, z, radius = 1.5) {
    this.bushes.push({ x, z, radius });
    const y = getTerrainHeight(x, z);

    if (modelRegistry.hasCustomModel('bush')) {
      const rotY = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * Math.PI * 2;
      this.bushTransforms.push({ x, y, z, rotY, scale: radius / 1.5 });
      return;
    }

    const bush = new THREE.Group();
    const s = radius / 1.5;

    const offsets = [
      [0, 0.55, 0],
      [-0.55, 0.42, 0.35],
      [0.55, 0.45, -0.3],
      [0.15, 0.45, 0.55],
    ];

    offsets.forEach(([bx, by, bz], idx) => {
      const m = new THREE.Mesh(this.bushGeos[idx], idx % 2 === 0 ? this.bushMatA : this.bushMatB);
      m.position.set(bx * s, by * s, bz * s);
      m.scale.setScalar(s);
      m.castShadow = false;
      m.receiveShadow = true;
      bush.add(m);
    });

    bush.position.set(x, y, z);
    this.scene.add(bush);
    this.cullables.push({ obj: bush, x, z, maxDistSq: 85 * 85 });
  }

  addCampfire(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    if (modelRegistry.hasCustomModel('campfire')) {
      const inst = modelRegistry.spawn('campfire');
      inst.group.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false;
          c.receiveShadow = true;
        }
      });
      group.add(inst.group);
    } else {
      const logMat = new THREE.MeshStandardMaterial({ color: 0x3b2313, roughness: 0.95 });
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.5, 6), logMat);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = (i * Math.PI) / 4;
        log.position.y = 0.12;
        group.add(log);
      }
    }

    const fire = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.05, 7),
      new THREE.MeshStandardMaterial({ color: 0xff6b00, emissive: 0xff4500, emissiveIntensity: 1.5 })
    );
    fire.position.y = 0.52;
    group.add(fire);

    // Mantener PointLight directo en escena (fuera de cullables) para nunca cambiar NUM_POINT_LIGHTS al caminar
    const light = new THREE.PointLight(0xff7b29, 6.2, 34, 1.4);
    light.position.set(x, 1.5, z);
    this.scene.add(light);

    this.scene.add(group);
    this.colliders.push({ x, z, radius: 1.1 });
    this.cullables.push({ obj: group, x, z, maxDistSq: 95 * 95 });
    this.torches.push({ light, flame: fire, x, z, baseIntensity: 6.2, phase: Math.random() * 10 });
  }

  addTotem(x, z) {
    const totem = new THREE.Group();
    totem.position.set(x, 0, z);

    if (modelRegistry.hasCustomModel('totem')) {
      const inst = modelRegistry.spawn('totem');
      inst.group.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
        }
      });
      totem.add(inst.group);
      this.addTorchLight(totem, 0, 4.35, 0);
    } else {
      const wood = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.38, 4.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x4f3018, roughness: 0.9 })
      );
      wood.position.y = 2.1;
      wood.castShadow = true;
      totem.add(wood);

      const mask = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.95, 0.25),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 })
      );
      mask.position.set(0, 3.1, 0.28);
      totem.add(mask);

      this.addTorchLight(totem, 0, 4.3, 0);
    }

    this.scene.add(totem);
    this.colliders.push({ x, z, radius: 0.5 });
  }

  addTorchLight(parent, x, y, z) {
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 7, 7),
      new THREE.MeshStandardMaterial({ color: 0xff8c00, emissive: 0xff5500, emissiveIntensity: 1.6 })
    );
    flame.position.set(x, y, z);
    parent.add(flame);

    this.torches.push({ light: null, flame, x: 0, z: 0, baseIntensity: 0, phase: Math.random() * 10 });
  }

  buildExtractionBeacon() {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.8, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(this.exitZone.x, 0.08, this.exitZone.z);
    ring.visible = false;
    this.scene.add(ring);
    this.exitBeacon = ring;
  }

  buildLowPolyPalisade() {
    // Segmento de empalizada de 6m con 8 estacas afiladas + 2 travesaños (solo ~110 triángulos por segmento)
    const segGroup = new THREE.Group();
    const stakeGeo = new THREE.CylinderGeometry(0.18, 0.24, 3.2, 5);
    stakeGeo.translate(0, 1.6, 0);
    const tipGeo = new THREE.ConeGeometry(0.18, 0.55, 5);
    tipGeo.translate(0, 3.45, 0);
    const beamGeo = new THREE.BoxGeometry(6.0, 0.22, 0.16);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5e3c23, roughness: 0.92 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8a6d3b, roughness: 0.95 });

    const stakeGeos = [];
    const tipGeos = [];
    for (let i = 0; i < 8; i++) {
      const sx = -2.62 + i * 0.75;
      const hScale = 0.9 + ((i * 7) % 5) * 0.05;
      const g1 = stakeGeo.clone();
      g1.scale(1, hScale, 1);
      g1.translate(sx, 0, 0);
      stakeGeos.push(g1);

      const g2 = tipGeo.clone();
      g2.translate(sx, 3.2 * (hScale - 1), 0);
      tipGeos.push(g2);
    }

    const beamTop = new THREE.Mesh(beamGeo, ropeMat);
    beamTop.position.set(0, 2.35, 0.18);
    const beamBot = new THREE.Mesh(beamGeo, ropeMat);
    beamBot.position.set(0, 1.05, 0.18);
    segGroup.add(beamTop, beamBot);

    for (const g of stakeGeos) segGroup.add(new THREE.Mesh(g, woodMat));
    for (const g of tipGeos) segGroup.add(new THREE.Mesh(g, woodMat));

    const wallPlacements = [];
    const addWallSegment = (wx, wz, rotY) => {
      wallPlacements.push({ x: wx, y: 0, z: wz, rotY, scale: 1 });
      const dx = Math.cos(rotY) * 1.5;
      const dz = -Math.sin(rotY) * 1.5;
      this.colliders.push({ x: wx - dx, z: wz - dz, radius: 1.75 });
      this.colliders.push({ x: wx + dx, z: wz + dz, radius: 1.75 });
    };

    // Frente en Z = 34 (deja libre entrada central [-8..8] y pasos laterales de sigilo en ±46)
    for (let x = -81; x <= -12; x += 6) {
      if (Math.abs(x + 46) < 4) continue;
      addWallSegment(x, 34, 0);
    }
    for (let x = 12; x <= 81; x += 6) {
      if (Math.abs(x - 46) < 4) continue;
      addWallSegment(x, 34, 0);
    }
    // Flancos laterales de la aldea
    for (let z = 31; z >= -135; z -= 6.0) {
      addWallSegment(-84, z, Math.PI / 2);
      addWallSegment(84, z, Math.PI / 2);
    }
    // Muro trasero cerrado Z = -136
    for (let x = -81; x <= 81; x += 6) {
      addWallSegment(x, -136, 0);
    }

    modelRegistry.buildInstancedProps(this.scene, [segGroup], wallPlacements, { castShadow: false });
  }
}
