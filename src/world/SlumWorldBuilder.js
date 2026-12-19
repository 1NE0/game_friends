import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import {
  setCustomTerrainHeightFn,
  getTerrainHeight,
  createCraftPickup,
  createMedkitPickup,
  createGunBoxPickup,
  placePropPacks,
  isFullMoonSeed,
  applyFullMoonAtmosphere,
} from './WorldBuilder.js';
import { findPath } from '../game/Pathfinding.js';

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

const NON_COLLIDER_RE = /non_floor|chs_floor|chs_water|krovy|chs_plachta|chs_strapce|chs_kce|chs_lavka|chs_prkno|chs_sign|chs_clima|chs_obruce|chs_pneu/i;

export class SlumWorldBuilder {
  constructor(scene, seed = 54321) {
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
    this.exitZone = new THREE.Vector3(0, 0, 52);
    this.exitBeacon = null;
    this.signPosition = new THREE.Vector3(0, 0, 35);
    this.shotgunPickup = null;
    this.shovelPickup = null;
    this.lighterPickup = null;
    this.witchTotem = null;
    this.spawnPositions = {};
    this.enemyPatrols = [];
  }

  isSpotClear(x, z, minClear = 1.6) {
    for (const c of this.colliders) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.radius + minClear) return false;
    }
    return true;
  }

  findClearSpot(targetX, targetZ, maxRadius = 18) {
    if (this.isSpotClear(targetX, targetZ, 2.0)) return [targetX, targetZ];
    for (let r = 2; r <= maxRadius; r += 2) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const cx = targetX + Math.cos(ang) * r;
        const cz = targetZ + Math.sin(ang) * r;
        if (this.isSpotClear(cx, cz, 2.0)) return [cx, cz];
      }
    }
    return [targetX, targetZ];
  }

  build() {
    applyFullMoonAtmosphere(this.scene, this.fullMoon, {
      isMaze: true,
      baseBg: 0x010206,
      baseFogColor: 0x020308,
      baseFogDensity: 0.048,
      moonFogColor: 0x091526,
      moonFogDensity: 0.074,
    });

    const hemi = new THREE.HemisphereLight(this.fullMoon ? 0x60a5fa : 0x1e293b, 0x05070a, this.fullMoon ? 0.28 : 0.16);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight(this.fullMoon ? 0x93c5fd : 0x475569, this.fullMoon ? 0.38 : 0.22);
    moon.position.set(45, 80, 40);
    moon.castShadow = true;
    moon.shadow.mapSize.set(512, 512);
    moon.shadow.camera.near = 10;
    moon.shadow.camera.far = 220;
    moon.shadow.camera.left = -95;
    moon.shadow.camera.right = 95;
    moon.shadow.camera.top = 95;
    moon.shadow.camera.bottom = -95;
    this.scene.add(moon);

    // Suelo base continuo a -0.02m con polygonOffset para evitar Z-fighting sin verse flotando
    const baseFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0x161c17,
        roughness: 0.94,
        polygonOffset: true,
        polygonOffsetFactor: 3,
        polygonOffsetUnits: 3,
      })
    );
    baseFloor.rotation.x = -Math.PI / 2;
    baseFloor.position.y = -0.02;
    baseFloor.receiveShadow = true;
    this.scene.add(baseFloor);

    let spanX = 90;
    let spanZ = 90;
    let villageSouthZ = 45;

    if (modelRegistry.hasCustomModel('slumVillage')) {
      const slumInst = modelRegistry.spawn('slumVillage');
      const root = slumInst.group;
      root.updateMatrixWorld(true);

      const rawBox = new THREE.Box3().setFromObject(root);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const maxHoriz = Math.max(rawSize.x, rawSize.z, 1);
      const targetSpan = maxHoriz < 95 ? 115 : Math.min(135, maxHoriz);
      const scaleFactor = targetSpan / maxHoriz;
      root.scale.multiplyScalar(scaleFactor);
      root.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(root);
      const center = new THREE.Vector3();
      scaledBox.getCenter(center);
      root.position.x -= center.x;
      root.position.z -= center.z;
      root.updateMatrixWorld(true);

      // Alinear la altura usando los pisos reales (NON_floor / CHS_floor) y no canales subterráneos
      const floorBox = new THREE.Box3();
      const floorYs = [];
      root.traverse((obj) => {
        if (obj.isMesh && /non_floor|chs_floor/i.test(obj.name || '')) {
          floorBox.setFromObject(obj);
          if (Number.isFinite(floorBox.max.y)) floorYs.push(floorBox.max.y);
        }
      });
      floorYs.sort((a, b) => a - b);
      const groundY = floorYs.length > 0 ? floorYs[Math.floor(floorYs.length * 0.5)] : scaledBox.min.y;
      root.position.y -= groundY;
      root.updateMatrixWorld(true);

      const finalBox = new THREE.Box3().setFromObject(root);
      const finalSize = new THREE.Vector3();
      finalBox.getSize(finalSize);
      spanX = finalSize.x;
      spanZ = finalSize.z;
      villageSouthZ = finalBox.max.z;

      this.scene.add(root);

      // Hornear mapa de alturas 2D (rampas, plataformas y pasarelas) para que getTerrainHeight suba/baje suave
      const walkableMeshes = [];
      root.traverse((obj) => {
        if (obj.isMesh && /non_floor|chs_floor|chs_lavka|chs_prkno/i.test(obj.name || '')) {
          walkableMeshes.push(obj);
        }
      });
      if (walkableMeshes.length > 0) {
        const hStep = 1.0;
        const hMinX = Math.floor(finalBox.min.x) - 2;
        const hMaxX = Math.ceil(finalBox.max.x) + 2;
        const hMinZ = Math.floor(finalBox.min.z) - 2;
        const hMaxZ = Math.ceil(finalBox.max.z) + 2;
        const hCols = Math.max(1, Math.ceil((hMaxX - hMinX) / hStep) + 1);
        const hRows = Math.max(1, Math.ceil((hMaxZ - hMinZ) / hStep) + 1);
        const heights = new Float32Array(hCols * hRows);
        const raycaster = new THREE.Raycaster();
        const rayOrigin = new THREE.Vector3();
        const downDir = new THREE.Vector3(0, -1, 0);

        for (let gz = 0; gz < hRows; gz++) {
          const wz = hMinZ + gz * hStep;
          for (let gx = 0; gx < hCols; gx++) {
            const wx = hMinX + gx * hStep;
            rayOrigin.set(wx, 12, wz);
            raycaster.set(rayOrigin, downDir);
            const hits = raycaster.intersectObjects(walkableMeshes, false);
            let h = 0;
            for (const hit of hits) {
              if (hit.point.y >= -0.2 && hit.point.y <= 4.5) {
                h = Math.max(0, hit.point.y);
                break;
              }
            }
            heights[gz * hCols + gx] = h;
          }
        }

        setCustomTerrainHeightFn((x, z) => {
          const fx = (x - hMinX) / hStep;
          const fz = (z - hMinZ) / hStep;
          if (fx < 0 || fz < 0 || fx >= hCols - 1 || fz >= hRows - 1) return 0;
          const ix = Math.floor(fx);
          const iz = Math.floor(fz);
          const tx = fx - ix;
          const tz = fz - iz;
          const h00 = heights[iz * hCols + ix];
          const h10 = heights[iz * hCols + ix + 1];
          const h01 = heights[(iz + 1) * hCols + ix];
          const h11 = heights[(iz + 1) * hCols + ix + 1];
          return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
        });
      } else {
        setCustomTerrainHeightFn(null);
      }

      // Despejar entrada principal al Sur (|x| < 3.4, z > gateMinZ) para entrar directo desde la carretera
      const gateMinZ = finalBox.max.z - 16;

      // Generar colliders continuos por corte de triángulos a altura de cintura (0.25m..1.65m)
      // Cubre paredes low-poly, cercas (CHS_plot) y láminas sin dejar huecos entre vértices
      const occupiedCells = new Set();
      const CELL = 0.55;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const cross = new THREE.Vector3();
      const meshBox = new THREE.Box3();
      const meshSize = new THREE.Vector3();
      const meshCenter = new THREE.Vector3();

      const addColliderPoint = (x, z) => {
        if (Math.abs(x) < 3.4 && z > gateMinZ) return;
        const gx = Math.round(x / CELL);
        const gz = Math.round(z / CELL);
        const key = `${gx},${gz}`;
        if (!occupiedCells.has(key)) {
          occupiedCells.add(key);
          this.colliders.push({ x: gx * CELL, z: gz * CELL, radius: 0.28 });
        }
      };

      const sliceEdge = (p, q, yT, out) => {
        const dy = q.y - p.y;
        if (Math.abs(dy) < 0.0001) {
          if (Math.abs(p.y - yT) < 0.05) {
            out.push([p.x, p.z], [q.x, q.z]);
          }
          return;
        }
        const t = (yT - p.y) / dy;
        if (t >= 0 && t <= 1) {
          out.push([p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t]);
        }
      };

      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.receiveShadow = true;
        obj.castShadow = false;
        const name = obj.name || '';
        if (NON_COLLIDER_RE.test(name)) return;

        meshBox.setFromObject(obj);
        meshBox.getSize(meshSize);
        meshBox.getCenter(meshCenter);

        // Abrir portón de entrada en el borde Sur quitando la pared/cerca que bloquea la entrada
        if (
          Math.abs(meshCenter.x) < 3.4 &&
          meshCenter.z > gateMinZ &&
          /chs_plot|chs_plech|chs_zataras|chs_prkno|chs_box|chs_barel/i.test(name)
        ) {
          obj.visible = false;
          return;
        }

        if (meshBox.min.y > 1.55 || meshBox.max.y < 0.25) return;
        if (meshSize.x > 26 && meshSize.z > 26) return;

        const geo = obj.geometry;
        const posAttr = geo?.attributes?.position;
        if (!posAttr) return;

        const index = geo.index;
        const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
        const pts = [];

        for (let t = 0; t < triCount; t++) {
          const i0 = index ? index.getX(t * 3) : t * 3;
          const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
          a.fromBufferAttribute(posAttr, i0).applyMatrix4(obj.matrixWorld);
          b.fromBufferAttribute(posAttr, i1).applyMatrix4(obj.matrixWorld);
          c.fromBufferAttribute(posAttr, i2).applyMatrix4(obj.matrixWorld);

          const minY = Math.min(a.y, b.y, c.y);
          const maxY = Math.max(a.y, b.y, c.y);
          if (maxY < 0.25 || minY > 1.65) continue;

          // Ignorar caras horizontales (pisos/techos/tapas planas)
          e1.subVectors(b, a);
          e2.subVectors(c, a);
          cross.crossVectors(e1, e2);
          const len = cross.length();
          if (len < 0.0001 || Math.abs(cross.y) / len > 0.88) continue;

          const yTarget = THREE.MathUtils.clamp(0.85, minY, maxY);
          pts.length = 0;
          sliceEdge(a, b, yTarget, pts);
          sliceEdge(b, c, yTarget, pts);
          sliceEdge(c, a, yTarget, pts);

          if (pts.length >= 2) {
            const [x1, z1] = pts[0];
            const [x2, z2] = pts[1];
            const segLen = Math.hypot(x2 - x1, z2 - z1);
            const steps = Math.max(1, Math.ceil(segLen / 0.45));
            for (let s = 0; s <= steps; s++) {
              const u = s / steps;
              addColliderPoint(x1 + (x2 - x1) * u, z1 + (z2 - z1) * u);
            }
          }
        }
      });
    }

    const halfX = Math.max(28, spanX * 0.42);
    const halfZ = Math.max(28, spanZ * 0.42);
    const [centerX, centerZ] = this.findClearSpot(0, 0, 18);

    // Inicio justo frente a la entrada despejada Sur sobre la carretera
    const startX = 0;
    const startZ = villageSouthZ + 4.5;
    this.exitZone.set(startX, 0, startZ + 5.0);
    this.signPosition.set(startX, 0, startZ - 4);

    // Carretera asfaltada al Sur desde el borde del mapa (nunca debajo del mapa) + bosque nocturno
    this.buildRoadAndEnvironment(halfX, halfZ, villageSouthZ);

    // Carro parqueado en el carril derecho de la carretera Sur (siguiendo el eje Z de la vía)
    if (modelRegistry.hasCustomModel('car')) {
      const carInst = modelRegistry.spawn('car');
      carInst.group.position.set(startX + 2.2, 0, startZ + 4.5);
      carInst.group.rotation.y = Math.PI / 2;
      this.scene.add(carInst.group);
    }
    this.colliders.push({ x: startX + 2.2, z: startZ + 3.3, radius: 1.25 });
    this.colliders.push({ x: startX + 2.2, z: startZ + 5.7, radius: 1.25 });

    const exitBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 16, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    exitBeacon.position.set(startX, 8, startZ + 4.5);
    exitBeacon.visible = false;
    this.scene.add(exitBeacon);
    this.exitBeacon = exitBeacon;

    // Antorchas en puntos clave del barrio
    const torchMat = new THREE.MeshBasicMaterial({ color: 0xff8c24 });
    const torchGeo = new THREE.OctahedronGeometry(0.28, 0);
    const torchAnchors = [
      [0, 0],
      [-halfX * 0.6, -halfZ * 0.6],
      [halfX * 0.6, -halfZ * 0.6],
      [-halfX * 0.6, halfZ * 0.5],
      [halfX * 0.6, halfZ * 0.5],
      [startX, startZ],
    ];
    for (const [ax, az] of torchAnchors) {
      const [lx, lz] = this.findClearSpot(ax, az, 14);
      const flame = new THREE.Mesh(torchGeo, torchMat);
      flame.position.set(lx, 1.85, lz);
      this.scene.add(flame);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 1.8, 7),
        new THREE.MeshStandardMaterial({ color: 0x3b2614, roughness: 0.9 })
      );
      post.position.set(lx, 0.9, lz);
      this.scene.add(post);
      const light = new THREE.PointLight(0xff4d1a, 10, 16, 1.5);
      light.position.set(lx, 2.2, lz);
      this.scene.add(light);
      this.torches.push({ light, baseIntensity: 10, x: lx, z: lz, flame, phase: this.rng() * 10 });
    }

    // Luces tenebrosas de callejón (luz fría parpadeante + aura maldita cerca de la Bruja)
    const spookySpots = [
      { x: 0, z: -halfZ * 0.25, color: 0x9333ea, intensity: 7, dist: 15 },
      { x: -halfX * 0.4, z: 0, color: 0x38bdf8, intensity: 5, dist: 12 },
    ];
    for (const sp of spookySpots) {
      const [sx, sz] = this.findClearSpot(sp.x, sp.z, 12);
      const sLight = new THREE.PointLight(sp.color, sp.intensity, sp.dist, 1.6);
      sLight.position.set(sx, 3.2, sz);
      this.scene.add(sLight);
      this.torches.push({
        light: sLight,
        baseIntensity: sp.intensity,
        x: sx,
        z: sz,
        flame: new THREE.Object3D(),
        phase: this.rng() * 10,
      });
    }

    // 4 Huesos Malditos enterrados
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, emissive: 0x6b21a8, emissiveIntensity: 0.45, roughness: 0.6 });
    const moundMat = new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.98 });
    const boneAnchors = [
      [-halfX * 0.7, -halfZ * 0.7],
      [halfX * 0.7, -halfZ * 0.7],
      [-halfX * 0.7, halfZ * 0.35],
      [halfX * 0.7, halfZ * 0.35],
    ];
    boneAnchors.forEach(([bx, bz], idx) => {
      const [kx, kz] = this.findClearSpot(bx, bz, 16);
      const group = new THREE.Group();
      group.position.set(kx, 0, kz);
      const mound = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.32, 10), moundMat);
      mound.position.y = 0.14;
      const boneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.55, 7), boneMat);
      boneShaft.position.set(0.06, 0.36, 0);
      boneShaft.rotation.z = -0.35;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.58, 0.72, 18),
        new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      group.add(mound, boneShaft, ring);
      this.scene.add(group);
      this.medicineSpots.push({ id: `bone-${idx + 1}`, name: `Hueso Maldito #${idx + 1}`, x: kx, z: kz, collected: false, mesh: group, ring });
    });

    // Pala y Encendedor
    const [shvX, shvZ] = this.findClearSpot(-halfX * 0.35, halfZ * 0.5, 16);
    const shovelGroup = new THREE.Group();
    shovelGroup.position.set(shvX, 0.35, shvZ);
    const shvHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 7), new THREE.MeshStandardMaterial({ color: 0x78350f }));
    shvHandle.rotation.z = Math.PI / 3;
    const shvBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.30), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7 }));
    shvBlade.position.set(0.55, -0.25, 0);
    const shvRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 16), new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    shvRing.rotation.x = -Math.PI / 2;
    shvRing.position.y = -0.32;
    shovelGroup.add(shvHandle, shvBlade, shvRing);
    this.scene.add(shovelGroup);
    this.shovelPickup = { x: shvX, z: shvZ, collected: false, mesh: shovelGroup };

    const [lgtX, lgtZ] = this.findClearSpot(halfX * 0.35, halfZ * 0.5, 16);
    const lighterGroup = new THREE.Group();
    lighterGroup.position.set(lgtX, 0.35, lgtZ);
    const lgtBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.10), new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.75 }));
    const lgtFlame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 7), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    lgtFlame.position.y = 0.22;
    const lgtRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 16), new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    lgtRing.rotation.x = -Math.PI / 2;
    lgtRing.position.y = -0.32;
    lighterGroup.add(lgtBody, lgtFlame, lgtRing);
    this.scene.add(lighterGroup);
    this.lighterPickup = { x: lgtX, z: lgtZ, collected: false, mesh: lighterGroup };

    // Escopeta + Cartuchos + Piedras
    const [sgX, sgZ] = this.findClearSpot(0, 0, 16);
    const sgInst = modelRegistry.hasCustomModel('shotgunPickup')
      ? modelRegistry.spawn('shotgunPickup')
      : { group: new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x475569 })) };
    sgInst.group.position.set(sgX, 0.25, sgZ);
    this.scene.add(sgInst.group);
    this.shotgunPickup = { x: sgX, z: sgZ, shells: 5, collected: false, mesh: sgInst.group };

    torchAnchors.slice(0, 5).forEach(([ax, az], idx) => {
      const [sx, sz] = this.findClearSpot(ax + 2, az - 2, 14);
      const shInst = modelRegistry.hasCustomModel('ammoShells')
        ? modelRegistry.spawn('ammoShells')
        : { group: new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.2), new THREE.MeshStandardMaterial({ color: 0xb91c1c })) };
      shInst.group.position.set(sx, 0.12, sz);
      this.scene.add(shInst.group);
      this.shellPickups.push({ id: `slum-shells-${idx}`, x: sx, z: sz, amount: 4, isHordeDrop: false, collected: false, mesh: shInst.group });
    });

    for (let i = 0; i < 6; i++) {
      const [cx, cz] = this.findClearSpot((this.rng() - 0.5) * spanX * 0.72, (this.rng() - 0.5) * spanZ * 0.72, 12);
      const kind = i % 2 === 0 ? 'cloth' : 'alcohol';
      this.craftPickups.push(createCraftPickup(this.scene, `slum-craft-${i}`, kind, cx, 0.04, cz));
    }

    // Botiquines 3D, cajas militares con Rifle VSK, cajas de madera y escombros en callejones
    for (let i = 0; i < 3; i++) {
      const [mx, mz] = this.findClearSpot((this.rng() - 0.5) * spanX * 0.65, (this.rng() - 0.5) * spanZ * 0.65, 14);
      this.medkitPickups.push(createMedkitPickup(this.scene, `slum-medkit-${i}`, mx, getTerrainHeight(mx, mz), mz));
    }
    const [gbX1, gbZ1] = this.findClearSpot(centerX + 3.2, centerZ - 2.0, 14);
    const [gbX2, gbZ2] = this.findClearSpot(startX - 2.2, startZ - 3.0, 12);
    this.gunBoxPickups.push(
      createGunBoxPickup(this.scene, 'slum-gunbox-0', gbX1, getTerrainHeight(gbX1, gbZ1), gbZ1, 60),
      createGunBoxPickup(this.scene, 'slum-gunbox-1', gbX2, getTerrainHeight(gbX2, gbZ2), gbZ2, 60)
    );
    const slumBoxes = [];
    for (let i = 0; i < 6; i++) {
      const [bx, bz] = this.findClearSpot((this.rng() - 0.5) * spanX * 0.7, (this.rng() - 0.5) * spanZ * 0.7, 12);
      slumBoxes.push([bx, getTerrainHeight(bx, bz), bz, this.rng() * Math.PI * 2, 1.0, true]);
    }
    const slumTrash = [];
    for (let i = 0; i < 16; i++) {
      const [tx, tz] = this.findClearSpot((this.rng() - 0.5) * spanX * 0.75, (this.rng() - 0.5) * spanZ * 0.75, 10);
      slumTrash.push([tx, getTerrainHeight(tx, tz), tz, this.rng() * Math.PI * 2, 1.0]);
    }
    placePropPacks(this.scene, this.colliders, slumBoxes, slumTrash);

    const rockGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
    for (let i = 0; i < 18; i++) {
      const [rx, rz] = this.findClearSpot((this.rng() - 0.5) * spanX * 0.75, (this.rng() - 0.5) * spanZ * 0.75, 10);
      const mesh = new THREE.Mesh(rockGeo, rockMat.clone());
      mesh.position.set(rx, 0.14, rz);
      this.scene.add(mesh);
      this.rockPickups.push({ id: `slum-rock-${i}`, x: rx, z: rz, collected: false, mesh });
    }

    // Compañeros en el punto de inicio
    const compDefs = [
      { name: 'Brayan', modelKey: 'friendBrayan', dx: -2.2, dz: -1.4, line: 'Brayan: "Busca la Pala y el Encendedor entre los callejones."' },
      { name: 'Wiliam', modelKey: 'friendWiliam', dx: 2.2, dz: -1.4, line: 'Wiliam: "Cuidado con la Bruja, nos puede convertir en perro."' },
      { name: 'Albeiro', modelKey: 'friendAlbeiro', dx: 0.8, dz: -2.6, line: 'Albeiro: "Quema los 4 huesos malditos antes de enfrentarla."' },
    ];
    for (const c of compDefs) {
      const [cx, cz] = this.findClearSpot(startX + c.dx, startZ + c.dz, 8);
      const inst = modelRegistry.spawn(c.modelKey);
      inst.group.position.set(cx, 0, cz);
      inst.group.rotation.y = Math.PI;
      this.scene.add(inst.group);
      this.companions.push({ ...c, x: cx, z: cz, rotY: Math.PI, instance: inst });
    }

    this.spawnPositions = {
      Sebas: { x: startX, z: startZ, rotY: 0 },
      Brayan: { x: startX - 2.2, z: startZ - 1.4, rotY: 0 },
      Wiliam: { x: startX + 2.2, z: startZ - 1.4, rotY: 0 },
      Albeiro: { x: startX + 0.8, z: startZ - 2.6, rotY: 0 },
    };

    // Patrullas (la primera es la Bruja Jefe) con puntos verificados y alcanzables
    const pickReachable = (tx, tz) => {
      const [px, pz] = this.findClearSpot(tx, tz, 16);
      const p = findPath(px, pz, startX, startZ, this.colliders);
      const end = p[p.length - 1];
      if (end && Math.hypot(end.x - startX, end.z - startZ) < 5.0) return [px, pz];
      return [centerX, centerZ];
    };
    const [wX, wZ] = pickReachable(0, -halfZ * 0.25);
    this.enemyPatrols = [
      {
        id: 'slum-witch-boss',
        points: [
          [wX, wZ],
          pickReachable(wX + 10, wZ),
          pickReachable(wX, wZ - 10),
          pickReachable(wX - 10, wZ),
        ],
      },
      ...boneAnchors.map(([ax, az], idx) => {
        const [px, pz] = pickReachable(ax, az);
        return { id: `slum-e-${idx}`, points: [[px, pz], [centerX, centerZ]] };
      }),
    ];

    return {
      seed: this.seed,
      fullMoon: this.fullMoon,
      bounds: {
        minX: -Math.max(28, spanX * 0.42) - 1.5,
        maxX: Math.max(28, spanX * 0.42) + 1.5,
        minZ: -Math.max(28, spanZ * 0.42) - 1.5,
        maxZ: startZ + 8.0,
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

  buildRoadAndEnvironment(halfX, halfZ, villageSouthZ) {
    // Carretera asfaltada empezando justo en el borde Sur de la aldea (no pasa por debajo)
    const roadLen = 110;
    const roadStartZ = villageSouthZ - 0.5;
    const roadCenterZ = roadStartZ + roadLen / 2;
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, roadLen),
      new THREE.MeshStandardMaterial({
        color: 0x1a1d24,
        roughness: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.004, roadCenterZ);
    road.receiveShadow = true;
    this.scene.add(road);

    // Bermas de tierra/grava a ambos lados para transición natural al mismo nivel del suelo
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x24201a,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    for (const side of [-5.8, 5.8]) {
      const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(2.4, roadLen), shoulderMat);
      shoulder.rotation.x = -Math.PI / 2;
      shoulder.position.set(side, -0.008, roadCenterZ);
      shoulder.receiveShadow = true;
      this.scene.add(shoulder);
    }

    // Líneas amarillas discontinuas y bordes blancos
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    for (let z = roadStartZ + 2; z < roadStartZ + roadLen - 4; z += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 2.8), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.004, z);
      this.scene.add(dash);
    }
    for (const side of [-4.2, 4.2]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.18, roadLen), edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(side, 0.004, roadCenterZ);
      this.scene.add(edge);
    }

    // Cerrar la carretera detrás del carro y los flancos externos del barrio para que no salgan del mapa
    const roadStopZ = roadStartZ + 14.5;
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, roughness: 0.6 });
    for (let sx = -5.5; sx <= 5.5; sx += 2.2) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.68, 8), coneMat);
      cone.position.set(sx, 0.34, roadStopZ);
      this.scene.add(cone);
      this.colliders.push({ x: sx, z: roadStopZ, radius: 1.5 });
    }
    for (let rz = roadStartZ; rz <= roadStopZ; rz += 2.2) {
      this.colliders.push({ x: -5.6, z: rz, radius: 1.4 });
      this.colliders.push({ x: 5.6, z: rz, radius: 1.4 });
    }
    for (let px = -halfX - 1; px <= halfX + 1; px += 2.8) {
      this.colliders.push({ x: px, z: -halfZ - 1.2, radius: 1.5 });
      if (Math.abs(px) > 5.0) this.colliders.push({ x: px, z: halfZ + 1.2, radius: 1.5 });
    }
    for (let pz = -halfZ; pz <= halfZ; pz += 2.8) {
      this.colliders.push({ x: -halfX - 1.2, z: pz, radius: 1.5 });
      this.colliders.push({ x: halfX + 1.2, z: pz, radius: 1.5 });
    }

    // Bosque nocturno rodeando el barrio (160 árboles en InstancedMesh)
    const treeCount = 160;
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 4.5, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.95 });
    const crownGeo = new THREE.ConeGeometry(2.6, 7.2, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x0b2414, roughness: 0.9 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    const dummy = new THREE.Object3D();
    let placed = 0;

    for (let attempt = 0; attempt < 900 && placed < treeCount; attempt++) {
      const tx = (this.rng() - 0.5) * (halfX * 2 + 120);
      const tz = (this.rng() - 0.5) * (halfZ * 2 + 120);
      // No invadir la aldea ni la carretera
      if (Math.abs(tx) < halfX + 8 && Math.abs(tz) < halfZ + 6) continue;
      if (Math.abs(tx) < 8 && tz > halfZ - 6) continue;

      const s = 0.85 + this.rng() * 0.65;
      dummy.position.set(tx, 2.25 * s, tz);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(tx, 6.5 * s, tz);
      dummy.updateMatrix();
      crowns.setMatrixAt(placed, dummy.matrix);

      this.colliders.push({ x: tx, z: tz, radius: 0.6 * s });
      placed++;
    }
    trunks.count = placed;
    crowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, crowns);
  }
}
