import * as THREE from 'three';

let cachedHutTextures = null;
function getHutTextures() {
  if (cachedHutTextures) return cachedHutTextures;

  // Textura tejida de caña/bambú para paredes de choza
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 256;
  wallCanvas.height = 256;
  const wCtx = wallCanvas.getContext('2d');
  wCtx.fillStyle = '#8b6343';
  wCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 12) {
    wCtx.fillStyle = x % 24 === 0 ? '#745034' : '#9c714d';
    wCtx.fillRect(x, 0, 9, 256);
  }
  for (let y = 24; y < 256; y += 48) {
    wCtx.fillStyle = '#533720';
    wCtx.fillRect(0, y, 256, 6);
  }
  const wallTex = new THREE.CanvasTexture(wallCanvas);
  wallTex.wrapS = THREE.RepeatWrapping;
  wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(4, 1);
  wallTex.colorSpace = THREE.SRGBColorSpace;

  // Textura de paja seca para techos
  const thatchCanvas = document.createElement('canvas');
  thatchCanvas.width = 256;
  thatchCanvas.height = 256;
  const tCtx = thatchCanvas.getContext('2d');
  tCtx.fillStyle = '#a8833e';
  tCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    tCtx.fillStyle = y % 32 === 0 ? '#8e6b2d' : '#b79049';
    tCtx.fillRect(0, y, 256, 10);
  }
  for (let x = 0; x < 256; x += 6) {
    tCtx.fillStyle = 'rgba(60,40,15,0.22)';
    tCtx.fillRect(x, 0, 2, 256);
  }
  const thatchTex = new THREE.CanvasTexture(thatchCanvas);
  thatchTex.wrapS = THREE.RepeatWrapping;
  thatchTex.wrapT = THREE.RepeatWrapping;
  thatchTex.repeat.set(5, 2);
  thatchTex.colorSpace = THREE.SRGBColorSpace;

  cachedHutTextures = { wallTex, thatchTex };
  return cachedHutTextures;
}

function enableShadows(root) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return root;
}

export function createHumanoid({
  shirtColor = 0x2563eb,
  pantsColor = 0x1e293b,
  skinColor = 0xd6a37a,
  hairColor = 0x1c1917,
  role = 'player', // 'player' | 'friend' | 'kidnapped' | 'warrior' | 'wifeBoss'
} = {}) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.75 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 });

  // Piernas
  const legGeo = new THREE.BoxGeometry(0.22, 0.75, 0.24);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.15, 0.75, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.y = -0.375;
  leftLegPivot.add(leftLeg);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.15, 0.75, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.y = -0.375;
  rightLegPivot.add(rightLeg);

  bodyPivot.add(leftLegPivot, rightLegPivot);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.3), shirtMat);
  torso.position.y = 1.12;
  bodyPivot.add(torso);

  // Brazos
  const armGeo = new THREE.BoxGeometry(0.18, 0.64, 0.2);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.39, 1.42, 0);
  const leftArm = new THREE.Mesh(armGeo, role === 'warrior' ? skinMat : shirtMat);
  leftArm.position.y = -0.28;
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.39, 1.42, 0);
  const rightArm = new THREE.Mesh(armGeo, role === 'warrior' ? skinMat : shirtMat);
  rightArm.position.y = -0.28;
  rightArmPivot.add(rightArm);

  bodyPivot.add(leftArmPivot, rightArmPivot);

  // Cabeza
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), skinMat);
  headGroup.add(head);

  // Ojos para distinguir frente
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), eyeMat);
  eyeL.position.set(-0.08, 0.04, 0.19);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.08;
  headGroup.add(eyeL, eyeR);

  // Cabello / accesorios por rol
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.14, 0.41), hairMat);
  hair.position.y = 0.16;
  headGroup.add(hair);

  if (role === 'player' || role === 'friend') {
    // Mochila de ciclista
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.5, 0.18),
      new THREE.MeshStandardMaterial({ color: role === 'player' ? 0x0f766e : 0xb45309, roughness: 0.7 })
    );
    pack.position.set(0, 1.15, -0.24);
    bodyPivot.add(pack);

    // Casco o gorra
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.24, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: role === 'player' ? 0x38bdf8 : 0xf59e0b, roughness: 0.5 })
    );
    cap.position.y = 0.22;
    headGroup.add(cap);
  } else if (role === 'warrior') {
    // Pintura facial + plumas + lanza
    const paint = new THREE.Mesh(
      new THREE.BoxGeometry(0.39, 0.07, 0.395),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 })
    );
    paint.position.y = -0.02;
    headGroup.add(paint);

    const featherColors = [0xef4444, 0xfacc15, 0x22c55e];
    for (let i = -1; i <= 1; i++) {
      const feather = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.28, 5),
        new THREE.MeshStandardMaterial({ color: featherColors[i + 1] })
      );
      feather.position.set(i * 0.09, 0.33, -0.06);
      feather.rotation.x = -0.25;
      headGroup.add(feather);
    }

    // Lanza en mano derecha
    const spear = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.9, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21 })
    );
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.24, 5),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.3 })
    );
    tip.position.y = 1.05;
    spear.add(shaft, tip);
    spear.position.set(0, -0.5, 0.15);
    spear.rotation.x = Math.PI * 0.35;
    rightArmPivot.add(spear);
  } else if (role === 'wifeBoss') {
    // La Mujer del amigo (Jefa enemiga): corona ceremonial, capa y cetro
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 })
    );
    crown.position.y = 0.26;
    headGroup.add(crown);

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI - Math.PI / 2;
      const plume = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.38, 6),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x450a0a })
      );
      plume.position.set(Math.sin(angle) * 0.2, 0.42, -0.08);
      plume.rotation.z = -Math.sin(angle) * 0.35;
      headGroup.add(plume);
    }

    const cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.95, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 })
    );
    cape.position.set(0, 1.0, -0.2);
    cape.rotation.x = 0.12;
    bodyPivot.add(cape);

    // Bastón ceremonial con gema roja
    const staff = new THREE.Group();
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f2314 })
    );
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.7 })
    );
    orb.position.y = 1.05;
    staff.add(stick, orb);
    staff.position.set(0, -0.45, 0.16);
    staff.rotation.x = Math.PI * 0.3;
    rightArmPivot.add(staff);
  }

  bodyPivot.add(headGroup);

  root.userData.rig = {
    bodyPivot,
    torso,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
  };

  return enableShadows(root);
}

export function createBicycle(frameColor = 0xef4444) {
  const bike = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, metalness: 0.35, roughness: 0.45 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });

  const wheelGeo = new THREE.TorusGeometry(0.36, 0.06, 8, 18);
  const wheelBack = new THREE.Mesh(wheelGeo, tireMat);
  wheelBack.position.set(-0.55, 0.38, 0);
  const wheelFront = new THREE.Mesh(wheelGeo, tireMat);
  wheelFront.position.set(0.55, 0.38, 0);
  bike.add(wheelBack, wheelFront);

  // Cuadro
  const bar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), frameMat);
  bar1.rotation.z = Math.PI / 2;
  bar1.position.set(0, 0.68, 0);

  const bar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), frameMat);
  bar2.rotation.z = -0.7;
  bar2.position.set(-0.22, 0.54, 0);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.65, 6), frameMat);
  fork.rotation.z = 0.25;
  fork.position.set(0.46, 0.62, 0);

  // Manubrio y sillín
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.55, 6), metalMat);
  handlebar.rotation.x = Math.PI / 2;
  handlebar.position.set(0.38, 0.94, 0);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.14), tireMat);
  seat.position.set(-0.28, 0.84, 0);

  bike.add(bar1, bar2, fork, handlebar, seat);
  return enableShadows(bike);
}

export function createHut({ isBossHut = false, scale = 1 } = {}) {
  const hut = new THREE.Group();
  const radius = isBossHut ? 5.6 : 4.0;
  const wallHeight = isBossHut ? 3.6 : 3.0;

  const { wallTex, thatchTex } = getHutTextures();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: isBossHut ? 0xd9b89c : 0xffffff,
    roughness: 0.95,
  });
  const thatchMat = new THREE.MeshStandardMaterial({
    map: thatchTex,
    color: isBossHut ? 0xe5c799 : 0xffffff,
    roughness: 0.95,
  });

  // Base de tierra compactada
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.35, radius + 0.5, 0.16, 18),
    new THREE.MeshStandardMaterial({ color: 0x4b3827, roughness: 1 })
  );
  floor.position.y = 0.08;
  hut.add(floor);

  // Pared semicircular abierta al frente (+Z) para poder entrar a buscar
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, wallHeight, 18, 1, true, Math.PI * 0.24, Math.PI * 1.52),
    wallMat
  );
  wall.material.side = THREE.DoubleSide;
  wall.position.y = wallHeight / 2 + 0.1;
  hut.add(wall);

  // Postes de entrada
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, wallHeight + 0.2, 8), woodMat);
  postL.position.set(-radius * Math.sin(Math.PI * 0.24), wallHeight / 2 + 0.1, radius * Math.cos(Math.PI * 0.24));
  const postR = postL.clone();
  postR.position.x = radius * Math.sin(Math.PI * 0.24);
  hut.add(postL, postR);

  // Mobiliario interior (mesa rústica + farol emisivo ligero sin PointLight extra)
  if (!isBossHut) {
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 0.75), woodMat);
    table.position.set(0, 0.33, -radius * 0.48);
    hut.add(table);
  }
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd28a })
  );
  lantern.position.set(0, wallHeight - 0.45, 0);
  hut.add(lantern);

  // Techo de paja cónico (se oculta al entrar para visibilidad total)
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(radius + 1.15, isBossHut ? 3.5 : 2.7, 16),
    thatchMat
  );
  roof.position.y = wallHeight + (isBossHut ? 1.75 : 1.35);
  hut.add(roof);
  hut.userData.roof = roof;

  if (isBossHut) {
    // Antorchas ceremoniales a los lados
    for (const side of [-1, 1]) {
      const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.0, 6), woodMat);
      torch.position.set(side * (radius * 0.82), 1.0, radius * 0.9);
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xff7b00, emissive: 0xff5500, emissiveIntensity: 1.5 })
      );
      flame.position.set(side * (radius * 0.82), 2.1, radius * 0.9);
      hut.add(torch, flame);
    }
  }

  hut.scale.setScalar(scale);
  return enableShadows(hut);
}

export function createMedicineCrate() {
  const group = new THREE.Group();

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.48, 0.52),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  box.position.y = 0.24;
  group.add(box);

  const crossMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    emissive: 0x22c55e,
    emissiveIntensity: 0.65,
  });

  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.1), crossMat);
  crossH.position.set(0, 0.49, 0);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.32), crossMat);
  crossV.position.set(0, 0.49, 0);
  group.add(crossH, crossV);

  // Halo sutil para ayudar a ubicarlo en sigilo
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.55, 20),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  return enableShadows(group);
}

function createDog() {
  const root = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.88 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc89b6e, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e140e, roughness: 0.7 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.38, 0);
  root.add(bodyPivot);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.26, 0.62), furMat);
  bodyPivot.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.34), bellyMat);
  chest.position.set(0, -0.07, 0.12);
  bodyPivot.add(chest);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.06, 10), collarMat);
  collar.rotation.x = Math.PI / 2.6;
  collar.position.set(0, 0.08, 0.28);
  bodyPivot.add(collar);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.14, 0.34);
  bodyPivot.add(headPivot);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.24), furMat);
  headPivot.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.16), bellyMat);
  snout.position.set(0, -0.02, 0.16);
  headPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.04), darkMat);
  nose.position.set(0, 0.0, 0.24);
  headPivot.add(nose);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.06, 0.08);
  headPivot.add(jawPivot);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.14), bellyMat);
  jaw.position.set(0, 0, 0.06);
  jawPivot.add(jaw);

  const earGeo = new THREE.BoxGeometry(0.06, 0.12, 0.07);
  const earL = new THREE.Mesh(earGeo, darkMat);
  earL.position.set(-0.10, 0.10, -0.02);
  earL.rotation.z = 0.25;
  const earR = new THREE.Mesh(earGeo, darkMat);
  earR.position.set(0.10, 0.10, -0.02);
  earR.rotation.z = -0.25;
  headPivot.add(earL, earR);

  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.065, 0.04, 0.12);
  const eyeR = new THREE.Mesh(eyeGeo, darkMat);
  eyeR.position.set(0.065, 0.04, 0.12);
  headPivot.add(eyeL, eyeR);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.08, -0.31);
  bodyPivot.add(tailPivot);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.28, 6), furMat);
  tail.rotation.x = -Math.PI / 3;
  tail.position.set(0, 0.09, -0.10);
  tailPivot.add(tail);

  const legGeo = new THREE.BoxGeometry(0.09, 0.34, 0.09);
  const makeLeg = (x, z) => {
    const p = new THREE.Group();
    p.position.set(x, -0.06, z);
    const m = new THREE.Mesh(legGeo, furMat);
    m.position.y = -0.16;
    p.add(m);
    bodyPivot.add(p);
    return p;
  };
  const flLeg = makeLeg(-0.10, 0.22);
  const frLeg = makeLeg(0.10, 0.22);
  const blLeg = makeLeg(-0.10, -0.22);
  const brLeg = makeLeg(0.10, -0.22);

  root.userData.dogRig = { bodyPivot, headPivot, jawPivot, tailPivot, flLeg, frLeg, blLeg, brLeg };
  return enableShadows(root);
}

function createWitch() {
  const witch = createHumanoid({
    shirtColor: 0x3b0764,
    pantsColor: 0x1e1b4b,
    skinColor: 0x86efac,
    role: 'witch',
  });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.75 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x581c87, emissiveIntensity: 0.6 });
  const headGroup = witch.userData.rig?.headGroup;
  if (headGroup) {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.04, 14), hatMat);
    brim.position.y = 0.16;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.48, 14), hatMat);
    cone.position.y = 0.40;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.20, 0.06, 14), bandMat);
    band.position.y = 0.20;
    headGroup.add(brim, cone, band);
  }
  const rightArm = witch.userData.rig?.rightArmPivot;
  if (rightArm) {
    const staff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.03, 1.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 })
    );
    staff.position.set(0, -0.2, 0.26);
    staff.rotation.x = Math.PI / 5;
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.6 })
    );
    orb.position.set(0, 0.52, 0.54);
    rightArm.add(staff, orb);
  }
  return witch;
}

export function createProceduralModel(key, variant = {}) {
  switch (key) {
    case 'player':
      return createHumanoid({ shirtColor: 0x0284c7, pantsColor: 0x1e293b, role: 'player' });
    case 'dog':
      return createDog();
    case 'witch':
      return createWitch();
    case 'friendCompanion':
      return createHumanoid({
        shirtColor: variant.shirtColor ?? 0xd97706,
        pantsColor: 0x334155,
        role: 'friend',
      });
    case 'kidnappedFriend':
      return createHumanoid({ shirtColor: 0xeab308, pantsColor: 0x1f2937, role: 'kidnapped' });
    case 'wifeBoss':
      return createHumanoid({
        shirtColor: 0x991b1b,
        pantsColor: 0x450a0a,
        skinColor: 0xc28a63,
        role: 'wifeBoss',
      });
    case 'warrior':
      return createHumanoid({
        shirtColor: 0x7c2d12,
        pantsColor: 0x451a03,
        skinColor: 0xb97c54,
        role: 'warrior',
      });
    case 'bicycle':
      return createBicycle(variant.color ?? 0xef4444);
    case 'hut':
      return createHut({ isBossHut: Boolean(variant.isBossHut), scale: variant.scale ?? 1 });
    case 'medicine':
      return createMedicineCrate();
    case 'crucifix':
      return createCrucifixMesh();
    default:
      return new THREE.Group();
  }
}

/**
 * Construye un crucifijo 3D de madera oscura con incrustaciones doradas y aureola central.
 */
export function createCrucifixMesh({ scale = 1, emissiveIntensity = 0.45 } = {}) {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    roughness: 0.65,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity,
    roughness: 0.28,
    metalness: 0.85,
  });

  // Poste vertical de madera + lámina dorada central
  const vWood = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.065), woodMat);
  vWood.position.y = 0.36;
  const vGold = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.64, 0.078), goldMat);
  vGold.position.y = 0.36;

  // Travesaño horizontal de madera + lámina dorada
  const hWood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.065), woodMat);
  hWood.position.y = 0.48;
  const hGold = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.04, 0.078), goldMat);
  hGold.position.y = 0.48;

  // Remates dorados en las puntas y aro sagrado en la intersección
  const capGeo = new THREE.BoxGeometry(0.125, 0.04, 0.082);
  const topCap = new THREE.Mesh(capGeo, goldMat);
  topCap.position.y = 0.72;
  const botCap = new THREE.Mesh(capGeo, goldMat);
  botCap.position.y = 0.02;

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 8, 20), goldMat);
  halo.position.set(0, 0.48, 0.01);

  group.add(vWood, vGold, hWood, hGold, topCap, botCap, halo);
  group.scale.setScalar(scale);
  return group;
}
