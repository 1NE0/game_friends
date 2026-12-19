import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import {
  setCustomTerrainHeightFn,
  WORLD_BOUNDS,
  createCraftPickup,
  createMedkitPickup,
  createGunBoxPickup,
  placePropPacks,
  isFullMoonSeed,
  applyFullMoonAtmosphere,
} from './WorldBuilder.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MazeWorldBuilder {
  constructor(scene, seed = 12345) {
    this.scene = scene;
    this.seed = seed;
    this.fullMoon = isFullMoonSeed(this.seed);
    this.rng = mulberry32(seed);
    this.colliders = [];
    this.bushes = [];
    this.huts = [];
    this.companions = [];
    this.medicineSpots = [];
    this.rockPickups = [];
    this.shellPickups = [];
    this.craftPickups = [];
    this.medkitPickups = [];
    this.gunBoxPickups = [];
    this.torches = [];
    this.cullables = [];
    this.mazeLights = [];
    this.exitZone = new THREE.Vector3(0, 0, -70);
    this.exitBeacon = null;
    this.signPosition = new THREE.Vector3(0, 0, 70);
    this.shotgunPickup = null;
    this.spawnPositions = {};
    this.enemyPatrols = [];
  }

  build() {
    setCustomTerrainHeightFn(null);
    // 21 x 21 celdas de 7.5m = 157.5m x 157.5m dentro de WORLD_BOUNDS
    const GRID = 21;
    const CELL = 7.5;
    const HALF = (GRID * CELL) / 2;

    const toWorldX = (gx) => (gx + 0.5) * CELL - HALF;
    const toWorldZ = (gz) => (gz + 0.5) * CELL - HALF;

    // 1 = muro, 0 = pasillo / sala
    const grid = Array.from({ length: GRID }, () => new Uint8Array(GRID).fill(1));

    // Definir mini-salas grandes dentro del laberinto (3x3 celdas = 22.5m x 22.5m)
    const rooms = [
      { cx: 10, cz: 10, rx: 1, rz: 1, name: 'Gran Cámara Central' },
      { cx: 4, cz: 4, rx: 1, rz: 1, name: 'Sala Noroeste' },
      { cx: 16, cz: 4, rx: 1, rz: 1, name: 'Sala Noreste' },
      { cx: 4, cz: 16, rx: 1, rz: 1, name: 'Sala Suroeste' },
      { cx: 16, cz: 16, rx: 1, rz: 1, name: 'Sala Sureste' },
    ];

    // Tallar mini-salas primero
    for (const r of rooms) {
      for (let z = r.cz - r.rz; z <= r.cz + r.rz; z++) {
        for (let x = r.cx - r.rx; x <= r.cx + r.rx; x++) {
          if (x > 0 && x < GRID - 1 && z > 0 && z < GRID - 1) {
            grid[z][x] = 0;
          }
        }
      }
    }

    // Laberinto autogenerado (Recursive Backtracker sobre celdas impares)
    const visited = Array.from({ length: GRID }, () => new Uint8Array(GRID));
    const stack = [[10, 19]];
    grid[19][10] = 0;
    visited[19][10] = 1;

    const dirs = [
      [0, -2],
      [2, 0],
      [0, 2],
      [-2, 0],
    ];

    while (stack.length > 0) {
      const [cx, cz] = stack[stack.length - 1];
      const candidates = [];
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx > 0 && nx < GRID - 1 && nz > 0 && nz < GRID - 1 && !visited[nz][nx]) {
          candidates.push([nx, nz, cx + dx / 2, cz + dz / 2]);
        }
      }
      if (candidates.length === 0) {
        stack.pop();
      } else {
        const pick = candidates[Math.floor(this.rng() * candidates.length)];
        const [nx, nz, mx, mz] = pick;
        visited[nz][nx] = 1;
        grid[mz][mx] = 0;
        grid[nz][nx] = 0;
        stack.push([nx, nz]);
      }
    }

    // Abrir conexiones adicionales entre pasillos y mini-salas (ciclos para evitar bloqueos)
    for (let z = 2; z < GRID - 2; z++) {
      for (let x = 2; x < GRID - 2; x++) {
        if (grid[z][x] === 1 && this.rng() < 0.12) {
          const horiz = grid[z][x - 1] === 0 && grid[z][x + 1] === 0 && grid[z - 1][x] === 1 && grid[z + 1][x] === 1;
          const vert = grid[z - 1][x] === 0 && grid[z + 1][x] === 0 && grid[z][x - 1] === 1 && grid[z][x + 1] === 1;
          if (horiz || vert) grid[z][x] = 0;
        }
      }
    }

    // Zona de inicio (Sur: gx=10, gz=19) y Zona de salida (Norte: gx=10, gz=1)
    grid[19][10] = 0;
    grid[18][10] = 0;
    grid[19][9] = 0;
    grid[19][11] = 0;
    grid[1][10] = 0;
    grid[2][10] = 0;

    const startX = toWorldX(10);
    const startZ = toWorldZ(19);
    const exitX = toWorldX(10);
    const exitZ = toWorldZ(1);
    this.exitZone.set(startX, 0, startZ + 4.2);
    this.signPosition.set(startX, 0, startZ - 12);
    this.shovelPickup = null;
    this.lighterPickup = null;
    this.witchTotem = null;

    // Iluminación nocturna de terror (más espesa en modo Luna Llena)
    applyFullMoonAtmosphere(this.scene, this.fullMoon, {
      isMaze: true,
      baseBg: 0x010206,
      baseFogColor: 0x020308,
      baseFogDensity: 0.045,
      moonFogColor: 0x091526,
      moonFogDensity: 0.072,
    });

    const hemi = new THREE.HemisphereLight(this.fullMoon ? 0x60a5fa : 0x1e293b, 0x05070a, this.fullMoon ? 0.28 : 0.16);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight(this.fullMoon ? 0x93c5fd : 0x475569, this.fullMoon ? 0.38 : 0.22);
    moon.position.set(45, 75, 35);
    moon.castShadow = true;
    moon.shadow.mapSize.set(512, 512);
    moon.shadow.camera.near = 10;
    moon.shadow.camera.far = 200;
    moon.shadow.camera.left = -95;
    moon.shadow.camera.right = 95;
    moon.shadow.camera.top = 95;
    moon.shadow.camera.bottom = -95;
    this.scene.add(moon);

    // Suelo oscuro de piedra/tierra del laberinto (subdividido para iluminación limpia)
    const floorGeo = new THREE.PlaneGeometry(GRID * CELL + 24, GRID * CELL + 24, 32, 32);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a332b, roughness: 0.86 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Muros del laberinto con InstancedMesh (1 solo draw call)
    const wallPositions = [];
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        if (grid[z][x] === 1) {
          wallPositions.push([toWorldX(x), toWorldZ(z)]);
        }
      }
    }

    const wallHeight = 5.2;
    const wallGeo = new THREE.BoxGeometry(CELL, wallHeight, CELL);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x3b4439,
      roughness: 0.85,
      metalness: 0.05,
    });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallPositions.length);
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    wallPositions.forEach(([wx, wz], idx) => {
      dummy.position.set(wx, wallHeight / 2, wz);
      dummy.updateMatrix();
      wallInst.setMatrixAt(idx, dummy.matrix);

      // 4 colliders circulares por bloque de muro 7.5x7.5 para bloqueo sólido en Pathfinding y PlayerController
      const sub = CELL * 0.25;
      this.colliders.push({ x: wx - sub, z: wz - sub, radius: 2.05 });
      this.colliders.push({ x: wx + sub, z: wz - sub, radius: 2.05 });
      this.colliders.push({ x: wx - sub, z: wz + sub, radius: 2.05 });
      this.colliders.push({ x: wx + sub, z: wz + sub, radius: 2.05 });
    });
    wallInst.instanceMatrix.needsUpdate = true;
    this.scene.add(wallInst);

    // Antorchas / fogatas en las 5 mini-salas + inicio + salida
    const torchMat = new THREE.MeshBasicMaterial({ color: 0xff8c24 });
    const torchGeo = new THREE.OctahedronGeometry(0.28, 0);
    const lightSpots = [
      ...rooms.map((r) => [toWorldX(r.cx), toWorldZ(r.cz)]),
      [startX, startZ],
      [exitX, exitZ],
    ];
    for (const [lx, lz] of lightSpots) {
      const flame = new THREE.Mesh(torchGeo, torchMat);
      flame.position.set(lx, 1.85, lz);
      this.scene.add(flame);

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 1.8, 7),
        new THREE.MeshStandardMaterial({ color: 0x3b2614, roughness: 0.9 })
      );
      post.position.set(lx, 0.9, lz);
      this.scene.add(post);

      const light = new THREE.PointLight(0xff7b29, 14, 24, 1.4);
      light.position.set(lx, 2.2, lz);
      this.scene.add(light);
      this.torches.push({ light, baseIntensity: 14, x: lx, z: lz, flame, phase: this.rng() * 10 });
    }

    // Carro parqueado en la entrada Sur del laberinto (punto de extracción con el Tótem)
    if (modelRegistry.hasCustomModel('car')) {
      const carInst = modelRegistry.spawn('car');
      carInst.group.position.set(startX, 0, startZ + 4.2);
      carInst.group.rotation.y = Math.PI / 2;
      this.scene.add(carInst.group);
    } else {
      const carBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.3, 4.2),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
      );
      carBox.position.set(startX, 0.65, startZ + 4.2);
      this.scene.add(carBox);
    }
    this.colliders.push({ x: startX - 1.2, z: startZ + 4.2, radius: 1.25 });
    this.colliders.push({ x: startX + 1.2, z: startZ + 4.2, radius: 1.25 });

    // Cerrar la salida detrás y a los lados del carro para no salir del laberinto
    for (let bx = startX - 9; bx <= startX + 9; bx += 2.2) {
      this.colliders.push({ x: bx, z: startZ + 8.0, radius: 1.6 });
    }
    for (let bz = startZ; bz <= startZ + 8.5; bz += 2.2) {
      this.colliders.push({ x: startX - 7.5, z: bz, radius: 1.6 });
      this.colliders.push({ x: startX + 7.5, z: bz, radius: 1.6 });
    }

    // Baliza de extracción sobre el carro (se enciende al recoger el Tótem de la Bruja)
    const exitBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 16, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    exitBeacon.position.set(startX, 8, startZ + 4.2);
    exitBeacon.visible = false;
    this.scene.add(exitBeacon);
    this.exitBeacon = exitBeacon;

    // 4 Huesos Malditos enterrados de la Bruja (en las 4 mini-salas de las esquinas)
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, emissive: 0x6b21a8, emissiveIntensity: 0.45, roughness: 0.6 });
    const moundMat = new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.98 });
    const keyRooms = rooms.slice(1, 5);
    keyRooms.forEach((kr, idx) => {
      const kx = toWorldX(kr.cx) + (this.rng() - 0.5) * 3;
      const kz = toWorldZ(kr.cz) + (this.rng() - 0.5) * 3;
      const group = new THREE.Group();
      group.position.set(kx, 0, kz);

      const mound = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.32, 10), moundMat);
      mound.position.y = 0.14;
      group.add(mound);

      const boneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.55, 7), boneMat);
      boneShaft.position.set(0.06, 0.36, 0);
      boneShaft.rotation.z = -0.35;
      group.add(boneShaft);

      const knob1 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 7), boneMat);
      knob1.position.set(0.16, 0.60, 0.04);
      const knob2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 7), boneMat);
      knob2.position.set(0.18, 0.58, -0.05);
      group.add(knob1, knob2);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.58, 0.72, 18),
        new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      group.add(ring);

      this.scene.add(group);
      this.medicineSpots.push({
        id: `bone-${idx + 1}`,
        name: `Hueso Maldito #${idx + 1}`,
        x: kx,
        z: kz,
        collected: false,
        mesh: group,
        ring,
      });
    });

    // Pala para desenterrar huesos (en Sala Suroeste / pasillo cercano)
    const shvX = toWorldX(rooms[3].cx) + 2.6;
    const shvZ = toWorldZ(rooms[3].cz) - 2.4;
    const shovelGroup = new THREE.Group();
    shovelGroup.position.set(shvX, 0.35, shvZ);
    const shvHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.15, 7),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
    );
    shvHandle.rotation.z = Math.PI / 3;
    const shvBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.04, 0.30),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 })
    );
    shvBlade.position.set(0.55, -0.25, 0);
    shvBlade.rotation.z = -0.35;
    const shvRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.58, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    shvRing.rotation.x = -Math.PI / 2;
    shvRing.position.y = -0.32;
    shovelGroup.add(shvHandle, shvBlade, shvRing);
    this.scene.add(shovelGroup);
    this.shovelPickup = { x: shvX, z: shvZ, collected: false, mesh: shovelGroup };

    // Encendedor para quemar los huesos (en Sala Sureste / Gran Cámara)
    const lgtX = toWorldX(rooms[4].cx) - 2.6;
    const lgtZ = toWorldZ(rooms[4].cz) - 2.4;
    const lighterGroup = new THREE.Group();
    lighterGroup.position.set(lgtX, 0.35, lgtZ);
    const lgtBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.10),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.75, roughness: 0.25 })
    );
    const lgtFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.07, 0.18, 7),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    lgtFlame.position.y = 0.22;
    const lgtRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.58, 16),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    lgtRing.rotation.x = -Math.PI / 2;
    lgtRing.position.y = -0.32;
    lighterGroup.add(lgtBody, lgtFlame, lgtRing);
    this.scene.add(lighterGroup);
    this.lighterPickup = { x: lgtX, z: lgtZ, collected: false, mesh: lighterGroup };

    // Escopeta en la Gran Cámara Central + cartuchos y piedras por el laberinto
    const centerX = toWorldX(10);
    const centerZ = toWorldZ(10);
    const sgInst = modelRegistry.hasCustomModel('shotgunPickup')
      ? modelRegistry.spawn('shotgunPickup')
      : { group: new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x475569 })) };
    sgInst.group.position.set(centerX + 2.2, 0.25, centerZ);
    this.scene.add(sgInst.group);
    this.shotgunPickup = { x: centerX + 2.2, z: centerZ, shells: 5, collected: false, mesh: sgInst.group };

    // Cartuchos en cada mini-sala
    rooms.forEach((r, idx) => {
      const sx = toWorldX(r.cx) - 2.2;
      const sz = toWorldZ(r.cz) + 2.0;
      const shInst = modelRegistry.hasCustomModel('ammoShells')
        ? modelRegistry.spawn('ammoShells')
        : { group: new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.2), new THREE.MeshStandardMaterial({ color: 0xb91c1c })) };
      shInst.group.position.set(sx, 0.12, sz);
      this.scene.add(shInst.group);
      this.shellPickups.push({
        id: `maze-shells-${idx}`,
        x: sx,
        z: sz,
        amount: 4,
        isHordeDrop: false,
        collected: false,
        mesh: shInst.group,
      });
      const kind = idx % 2 === 0 ? 'cloth' : 'alcohol';
      const cx = toWorldX(r.cx) + 2.0;
      const cz = toWorldZ(r.cz) - 2.0;
      this.craftPickups.push(createCraftPickup(this.scene, `maze-craft-${idx}`, kind, cx, 0, cz));
    });

    // Botiquines, Cajas de VSK, cajas de madera y escombros en las salas
    this.gunBoxPickups.push(
      createGunBoxPickup(this.scene, 'maze-gunbox-0', centerX - 2.4, 0, centerZ - 2.2, 60),
      createGunBoxPickup(this.scene, 'maze-gunbox-1', toWorldX(rooms[4].cx), 0, toWorldZ(rooms[4].cz) + 2.2, 60)
    );
    [rooms[0], rooms[1], rooms[3]].forEach((r, idx) => {
      this.medkitPickups.push(
        createMedkitPickup(this.scene, `maze-medkit-${idx}`, toWorldX(r.cx) + 2.6, 0, toWorldZ(r.cz) + 2.6)
      );
    });
    const mazeBoxes = rooms.map((r, i) => [toWorldX(r.cx) - 3.6, 0, toWorldZ(r.cz) - 3.4, i * 0.7, 1.0, true]);
    const mazeTrash = rooms.flatMap((r, i) => [
      [toWorldX(r.cx) + 3.4, 0, toWorldZ(r.cz) - 3.2, i * 1.1, 1.0],
      [toWorldX(r.cx) - 3.0, 0, toWorldZ(r.cz) + 3.4, i * 1.7 + 0.5, 1.0],
    ]);
    placePropPacks(this.scene, this.colliders, mazeBoxes, mazeTrash);

    // Piedras por pasillos y salas
    const rockGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
    let rockCount = 0;
    for (let z = 2; z < GRID - 2 && rockCount < 24; z += 2) {
      for (let x = 2; x < GRID - 2 && rockCount < 24; x += 3) {
        if (grid[z][x] === 0 && this.rng() < 0.45) {
          const rx = toWorldX(x) + (this.rng() - 0.5) * 2.5;
          const rz = toWorldZ(z) + (this.rng() - 0.5) * 2.5;
          const mesh = new THREE.Mesh(rockGeo, rockMat.clone());
          mesh.position.set(rx, 0.14, rz);
          this.scene.add(mesh);
          this.rockPickups.push({ id: `maze-rock-${rockCount}`, x: rx, z: rz, collected: false, mesh });
          rockCount++;
        }
      }
    }

    // Compañeros en el punto de inicio (Sur)
    const compDefs = [
      {
        name: 'Brayan',
        modelKey: 'friendBrayan',
        x: startX - 2.4,
        z: startZ - 1.5,
        rotY: Math.PI,
        line: 'Brayan: "Necesitamos la Pala y el Encendedor para quemar los 4 huesos de la bruja."',
      },
      {
        name: 'Wiliam',
        modelKey: 'friendWiliam',
        x: startX + 2.4,
        z: startZ - 1.5,
        rotY: Math.PI,
        line: 'Wiliam: "Cuidado en las esquinas, se oyen pasos por los pasillos."',
      },
      {
        name: 'Albeiro',
        modelKey: 'friendAlbeiro',
        x: startX + 0.8,
        z: startZ - 2.6,
        rotY: Math.PI,
        line: 'Albeiro: "En la sala del centro suele haber armas y munición."',
      },
    ];
    for (const c of compDefs) {
      const inst = modelRegistry.spawn(c.modelKey);
      inst.group.position.set(c.x, 0, c.z);
      inst.group.rotation.y = c.rotY;
      this.scene.add(inst.group);
      this.companions.push({ ...c, instance: inst });
    }

    this.spawnPositions = {
      Sebas: { x: startX, z: startZ, rotY: 0 },
      Brayan: { x: startX - 2.4, z: startZ - 1.5, rotY: 0 },
      Wiliam: { x: startX + 2.4, z: startZ - 1.5, rotY: 0 },
      Albeiro: { x: startX + 0.8, z: startZ - 2.6, rotY: 0 },
    };

    // Patrullas de enemigos dentro de las salas y pasillos del laberinto
    this.enemyPatrols = rooms.map((r, idx) => ({
      id: `maze-e-${idx}`,
      points: [
        [toWorldX(r.cx - 1), toWorldZ(r.cz - 1)],
        [toWorldX(r.cx + 1), toWorldZ(r.cz - 1)],
        [toWorldX(r.cx + 1), toWorldZ(r.cz + 1)],
        [toWorldX(r.cx - 1), toWorldZ(r.cz + 1)],
      ],
    }));

    // Patrullas extra en pasillos
    for (let i = 0; i < 6; i++) {
      const px = 2 + Math.floor(this.rng() * (GRID - 4));
      const pz = 2 + Math.floor(this.rng() * (GRID - 8));
      if (grid[pz][px] === 0) {
        const wx = toWorldX(px);
        const wz = toWorldZ(pz);
        this.enemyPatrols.push({
          id: `maze-corridor-${i}`,
          points: [[wx, wz], [toWorldX(10), toWorldZ(10)]],
        });
      }
    }

    return {
      seed: this.seed,
      fullMoon: this.fullMoon,
      bounds: {
        minX: -HALF + 4,
        maxX: HALF - 4,
        minZ: -HALF + 4,
        maxZ: startZ + 7.2,
      },
      colliders: this.colliders,
      bushes: this.bushes,
      huts: this.huts,
      companions: this.companions,
      medicineSpots: this.medicineSpots,
      rockPickups: this.rockPickups,
      shotgunPickup: this.shotgunPickup,
      shovelPickup: this.shovelPickup,
      lighterPickup: this.lighterPickup,
      witchTotem: this.witchTotem,
      shellPickups: this.shellPickups,
      craftPickups: this.craftPickups,
      medkitPickups: this.medkitPickups,
      gunBoxPickups: this.gunBoxPickups,
      crucifixPickups: [],
      exitZone: this.exitZone,
      exitBeacon: this.exitBeacon,
      torches: this.torches,
      signPosition: this.signPosition,
      cullables: this.cullables,
      spawnPositions: this.spawnPositions,
      enemyPatrols: this.enemyPatrols,
      isMazeLevel: true,
      getSkybox: () => null,
    };
  }
}
