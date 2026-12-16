import * as THREE from 'three';

/**
 * Escena 3D atmosférica del menú principal estilo retro-horror (Pink NOISE).
 * Incluye habitación nocturna de madera, ventana con tablones y haz de luz lunar,
 * armario antiguo, cajas de cartón, bombilla colgante oscilante, escritorio y motas de polvo.
 */
export class MenuScene {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05060b);
    this.scene.fog = new THREE.FogExp2(0x060811, 0.085);

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 45);
    this.baseCamPos = new THREE.Vector3(0.45, 1.52, 4.45);
    this.baseLookAt = new THREE.Vector3(0.2, 1.38, -0.5);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);

    this.mouseX = 0;
    this.mouseY = 0;
    this.smoothX = 0;
    this.smoothY = 0;
    this.elapsed = 0;

    this.bulbGroup = null;
    this.bulbLight = null;
    this.dustPoints = null;
    this.moonSpot = null;

    this.buildRoom();
  }

  setPointerNormalized(nx, ny) {
    this.mouseX = THREE.MathUtils.clamp(nx, -1, 1);
    this.mouseY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  buildRoom() {
    const s = this.scene;

    // Luz ambiente muy tenue fría + relleno cálido de interior
    const hemi = new THREE.HemisphereLight(0x3a4770, 0x0d090a, 0.48);
    s.add(hemi);

    // Materiales de habitación oscura
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.92, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x151110, roughness: 0.88 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x171311, roughness: 0.9, metalness: 0.05 });
    const woodWardrobeMat = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.72, metalness: 0.08 });
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x231711, roughness: 0.76, metalness: 0.06 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.92 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0x715a42, roughness: 0.8 });

    // Suelo y techo
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), wallMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 4.2;
    s.add(ceiling);

    // Pared trasera
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.4), wallMat);
    backWall.position.set(0, 2.1, -2.5);
    backWall.receiveShadow = true;
    s.add(backWall);

    // Pared izquierda con tablones verticales y ventana con tablas
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.4), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-3.3, 2.1, 0.8);
    leftWall.receiveShadow = true;
    s.add(leftWall);

    // Viga decorativa izquierda
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.2, 0.24), trimMat);
    pillar.position.set(-1.35, 2.1, -2.36);
    s.add(pillar);

    // Ventana nocturna en pared izquierda con luz lunar azulada
    const winGroup = new THREE.Group();
    winGroup.position.set(-3.26, 2.05, -0.35);
    winGroup.rotation.y = Math.PI / 2;

    const nightPane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 1.55),
      new THREE.MeshBasicMaterial({ color: 0x4b5c92 })
    );
    winGroup.add(nightPane);

    // Marco y cruceta de ventana
    const frameH = new THREE.BoxGeometry(1.62, 0.1, 0.12);
    const frameV = new THREE.BoxGeometry(0.1, 1.72, 0.12);
    const topF = new THREE.Mesh(frameH, trimMat); topF.position.y = 0.82;
    const botF = new THREE.Mesh(frameH, trimMat); botF.position.y = -0.82;
    const leftF = new THREE.Mesh(frameV, trimMat); leftF.position.x = -0.76;
    const rightF = new THREE.Mesh(frameV, trimMat); rightF.position.x = 0.76;
    const midV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.06), trimMat);
    const midH = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 0.06), trimMat);
    winGroup.add(topF, botF, leftF, rightF, midV, midH);

    // Tablones clavados en diagonal sobre la ventana
    const plankGeo = new THREE.BoxGeometry(1.78, 0.17, 0.05);
    [
      { y: 0.44, rz: 0.14 },
      { y: 0.06, rz: -0.18 },
      { y: -0.36, rz: 0.09 },
      { y: -0.68, rz: -0.11 },
    ].forEach((p) => {
      const plank = new THREE.Mesh(plankGeo, woodWardrobeMat);
      plank.position.set(0, p.y, 0.07);
      plank.rotation.z = p.rz;
      winGroup.add(plank);
    });
    s.add(winGroup);

    // Luz lunar direccional entrando por la ventana + cono volumétrico suave
    this.moonSpot = new THREE.SpotLight(0x7c93d6, 11.5, 12, Math.PI * 0.24, 0.75, 1.4);
    this.moonSpot.position.set(-3.1, 2.45, -0.35);
    this.moonSpot.target.position.set(0.3, 0.1, 0.6);
    this.moonSpot.castShadow = true;
    this.moonSpot.shadow.mapSize.set(512, 512);
    s.add(this.moonSpot, this.moonSpot.target);

    const beamGeo = new THREE.ConeGeometry(1.75, 5.4, 24, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x6f84c9,
      transparent: true,
      opacity: 0.055,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(-1.35, 1.35, 0.1);
    beam.rotation.z = Math.PI * 0.34;
    beam.rotation.y = -0.22;
    s.add(beam);

    // Armario de madera oscuro al centro-fondo
    const wardrobe = new THREE.Group();
    wardrobe.position.set(-0.22, 0, -1.62);
    wardrobe.rotation.y = 0.08;

    const wBody = new THREE.Mesh(new THREE.BoxGeometry(1.58, 2.95, 0.72), woodWardrobeMat);
    wBody.position.y = 1.475;
    wBody.castShadow = true;
    wBody.receiveShadow = true;
    wardrobe.add(wBody);

    const wCrown = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.8), trimMat);
    wCrown.position.y = 2.98;
    wardrobe.add(wCrown);

    // Puertas del armario y manijas
    [-0.38, 0.38].forEach((dx) => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.7, 0.04), woodWardrobeMat);
      door.position.set(dx, 1.45, 0.37);
      wardrobe.add(door);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 2.25, 0.025), trimMat);
      panel.position.set(dx, 1.46, 0.39);
      wardrobe.add(panel);
    });

    const knobMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.35, metalness: 0.8 });
    [-0.08, 0.08].forEach((dx) => {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), knobMat);
      knob.position.set(dx, 1.42, 0.42);
      wardrobe.add(knob);
    });
    s.add(wardrobe);

    // Pila de cajas de cartón a la izquierda
    const boxes = [
      { x: -2.42, y: 0.42, z: 0.78, sx: 0.88, sy: 0.84, sz: 0.82, ry: 0.15 },
      { x: -2.35, y: 1.21, z: 0.82, sx: 0.76, sy: 0.74, sz: 0.74, ry: -0.06 },
      { x: -1.68, y: 0.36, z: 1.05, sx: 0.72, sy: 0.72, sz: 0.72, ry: -0.24 },
      { x: -2.55, y: 0.34, z: -0.15, sx: 0.74, sy: 0.68, sz: 0.74, ry: 0.05 },
    ];
    for (const b of boxes) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(b.sx, b.sy, b.sz), boxMat);
      box.position.set(b.x, b.y, b.z);
      box.rotation.y = b.ry;
      box.castShadow = true;
      box.receiveShadow = true;
      s.add(box);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(b.sx + 0.01, 0.08, 0.08), tapeMat);
      strip.position.set(b.x, b.y + b.sy * 0.5 + 0.005, b.z);
      strip.rotation.y = b.ry;
      s.add(strip);
    }

    // Escritorio de madera abajo a la derecha (base visual para la pila de VHS del HUD)
    const desk = new THREE.Group();
    desk.position.set(1.25, 0, 2.05);
    desk.rotation.y = -0.18;

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.11, 1.15), deskMat);
    deskTop.position.y = 0.72;
    deskTop.receiveShadow = true;
    desk.add(deskTop);

    const legGeo = new THREE.BoxGeometry(0.11, 0.72, 0.11);
    [[-1.08, -0.48], [1.08, -0.48], [-1.08, 0.48], [1.08, 0.48]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, trimMat);
      leg.position.set(lx, 0.36, lz);
      desk.add(leg);
    });
    s.add(desk);

    // Bombilla colgante arriba
    this.bulbGroup = new THREE.Group();
    this.bulbGroup.position.set(-1.15, 4.15, 0.75);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 1.05, 6),
      new THREE.MeshBasicMaterial({ color: 0x111111 })
    );
    cord.position.y = -0.525;
    this.bulbGroup.add(cord);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.16, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1e2028, roughness: 0.6, side: THREE.DoubleSide })
    );
    shade.position.y = -1.06;
    this.bulbGroup.add(shade);

    const bulbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xe9e6ff })
    );
    bulbMesh.position.y = -1.12;
    this.bulbGroup.add(bulbMesh);

    this.bulbLight = new THREE.PointLight(0xb9c5ff, 3.4, 8.5, 1.7);
    this.bulbLight.position.y = -1.16;
    this.bulbGroup.add(this.bulbLight);
    s.add(this.bulbGroup);

    // Luz sutil neón rosa/cian en la esquina derecha para acentuar el logo VHS
    const neonPinkLight = new THREE.PointLight(0xff4da6, 2.2, 6.2, 1.8);
    neonPinkLight.position.set(2.1, 2.0, 2.2);
    s.add(neonPinkLight);

    const neonCyanLight = new THREE.PointLight(0x38bdf8, 1.5, 5.5, 1.8);
    neonCyanLight.position.set(0.6, 1.1, 2.7);
    s.add(neonCyanLight);

    // Motas de polvo flotando
    const dustCount = 75;
    const posArr = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      posArr[i * 3] = -2.8 + Math.random() * 5.2;
      posArr[i * 3 + 1] = 0.35 + Math.random() * 2.8;
      posArr[i * 3 + 2] = -1.4 + Math.random() * 4.0;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.026,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    s.add(this.dustPoints);
  }

  update(dt) {
    this.elapsed += dt;

    // Oscilación suave de la bombilla colgante y leve parpadeo
    if (this.bulbGroup) {
      this.bulbGroup.rotation.z = Math.sin(this.elapsed * 0.9) * 0.035;
      this.bulbGroup.rotation.x = Math.cos(this.elapsed * 0.65) * 0.02;
    }
    if (this.bulbLight) {
      const flicker = Math.sin(this.elapsed * 19.3) * Math.sin(this.elapsed * 7.1) > 0.92 ? 0.62 : 1.0;
      this.bulbLight.intensity = 3.2 * flicker;
    }

    // Deriva lenta de partículas de polvo
    if (this.dustPoints) {
      const attr = this.dustPoints.geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * 0.06;
        if (y > 3.2) y = 0.35;
        attr.setY(i, y);
        attr.setX(i, attr.getX(i) + Math.sin(this.elapsed * 0.5 + i) * dt * 0.025);
      }
      attr.needsUpdate = true;
    }

    // Parallax suave de cámara con el cursor
    const k = Math.min(1, dt * 4.5);
    this.smoothX += (this.mouseX - this.smoothX) * k;
    this.smoothY += (this.mouseY - this.smoothY) * k;

    this.camera.position.set(
      this.baseCamPos.x + this.smoothX * 0.18 + Math.sin(this.elapsed * 0.35) * 0.03,
      this.baseCamPos.y - this.smoothY * 0.1 + Math.cos(this.elapsed * 0.28) * 0.02,
      this.baseCamPos.z
    );
    this.camera.lookAt(
      this.baseLookAt.x + this.smoothX * 0.07,
      this.baseLookAt.y - this.smoothY * 0.04,
      this.baseLookAt.z
    );
  }
}

/**
 * Toma una foto estática (DataURL PNG) de la cara 3D de cada personaje jugable
 * reutilizando el WebGLRenderer existente sin abrir contextos WebGL adicionales.
 */
export function captureCharacterPortraits(renderer, modelRegistry, characters) {
  const portraits = {};
  if (!renderer || !modelRegistry || !Array.isArray(characters)) return portraits;

  const size = 220;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
  });

  const pScene = new THREE.Scene();
  pScene.background = new THREE.Color(0x0b0e16);

  const pCam = new THREE.PerspectiveCamera(28, 1, 0.05, 15);

  const amb = new THREE.AmbientLight(0xdbeafe, 1.45);
  const key = new THREE.DirectionalLight(0xfff1e6, 2.2);
  key.position.set(1.2, 2.4, 2.1);
  const rimPink = new THREE.DirectionalLight(0xff4da6, 1.35);
  rimPink.position.set(-1.6, 1.8, -1.2);
  const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.15);
  rimCyan.position.set(1.5, 1.4, -1.4);
  pScene.add(amb, key, rimPink, rimCyan);

  // Tabla rápida lineal -> sRGB para leer correctamente píxeles desde WebGLRenderTarget
  const srgbLut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const lin = i / 255;
    const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
    srgbLut[i] = Math.min(255, Math.max(0, Math.round(srgb * 255)));
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx2d = canvas.getContext('2d');
  const rawPixels = new Uint8Array(size * size * 4);

  const prevTarget = renderer.getRenderTarget();
  const prevClearAlpha = renderer.getClearAlpha();

  try {
    for (const ch of characters) {
      const inst = modelRegistry.spawn(ch.modelKey);
      if (!inst?.group) continue;

      // Reproducir pose idle si tiene animaciones para evitar T-pose
      if (inst.mixer && inst.actions) {
        const idleKey =
          Object.keys(inst.actions).find((k) => k.includes('idle') || k.includes('stand')) ||
          Object.keys(inst.actions)[0];
        if (idleKey) {
          inst.actions[idleKey].reset().play();
          inst.mixer.update(0.12);
        }
      }

      pScene.add(inst.group);
      inst.group.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(inst.group);
      const bSize = new THREE.Vector3();
      const bCenter = new THREE.Vector3();
      box.getSize(bSize);
      box.getCenter(bCenter);

      // Encuadrar rostro y hombros (~86% de la altura total)
      const headY = box.min.y + Math.max(1.2, bSize.y) * 0.855;
      const focusY = headY - 0.02;
      pCam.position.set(bCenter.x + 0.14, headY + 0.03, bCenter.z + 0.82);
      pCam.lookAt(bCenter.x, focusY, bCenter.z);
      pCam.updateMatrixWorld(true);

      renderer.setRenderTarget(rt);
      renderer.setClearAlpha(1);
      renderer.clear(true, true, true);
      renderer.render(pScene, pCam);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, rawPixels);

      if (ctx2d) {
        const imgData = ctx2d.createImageData(size, size);
        const dst = imgData.data;
        for (let y = 0; y < size; y++) {
          const srcRow = (size - 1 - y) * size * 4;
          const dstRow = y * size * 4;
          for (let x = 0; x < size * 4; x += 4) {
            dst[dstRow + x] = srgbLut[rawPixels[srcRow + x]];
            dst[dstRow + x + 1] = srgbLut[rawPixels[srcRow + x + 1]];
            dst[dstRow + x + 2] = srgbLut[rawPixels[srcRow + x + 2]];
            dst[dstRow + x + 3] = 255;
          }
        }
        ctx2d.putImageData(imgData, 0, 0);
        portraits[ch.id] = canvas.toDataURL('image/png');
      }

      pScene.remove(inst.group);
    }
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearAlpha(prevClearAlpha);
    rt.dispose();
  }

  return portraits;
}
