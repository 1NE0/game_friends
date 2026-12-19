import * as THREE from 'three';

const ONE_SHOT_STATES = new Set(['throw', 'death', 'hit', 'skill', 'bark', 'attack', 'scream']);

export function updateCharacterAnimation(instance, {
  state = 'idle', // 'idle' | 'walk' | 'run' | 'crouch' | 'crouchWalk' | 'attack' | 'sleeping' | 'carried' | 'throw' | 'carryIdle' | 'carryRun' | 'death'
  time = 0,
  dt = 0.016,
  actionToken = null,
  speedScale = 1,
} = {}) {
  if (instance.mixer) {
    const keys = Object.keys(instance.actions);
    const hasIdleClip = keys.some((k) => k.includes('idle') || k.includes('stand') || k.includes('breath'));
    const hasCrouchClip = keys.some((k) => k.includes('crouch') || k.includes('sneak'));

    if (state === 'abducted') {
      if (instance._activeState !== 'abducted') {
        instance.mixer.stopAllAction();
        const idleClip = findBestClip(instance.actions, 'idle');
        if (idleClip) {
          idleClip.reset().setEffectiveWeight(1).play();
          idleClip.time = 0.08;
          idleClip.paused = true;
          instance.mixer.update(0.001);
        }
        instance._activeAction = idleClip || null;
        instance._activeState = 'abducted';
      }
      if (instance.modelRoot) {
        instance.modelRoot.rotation.set(0.12, 0, 0);
        instance.modelRoot.position.set(0, instance.basePosY ?? 0, 0);
      }
      return;
    }

    if (state === 'sleeping' || state === 'carried') {
      const idleClip = findBestClip(instance.actions, 'idle');
      if (idleClip) {
        if (!idleClip.isRunning()) idleClip.play();
        idleClip.paused = true;
        idleClip.time = 0.1;
      }
      instance.mixer.update(0);

      if (instance.modelRoot) {
        instance.modelRoot.rotation.x = -Math.PI / 2;
        if (state === 'carried') {
          // Centrar el torso/cadera frente al jugador y posar huesos como cuerpo cargado en brazos
          instance.modelRoot.position.y = (instance.basePosY ?? 0) + 0.10;
          instance.modelRoot.position.z = -0.82;
          applyCarriedBonePose(instance.modelRoot, time);
        } else {
          instance.modelRoot.position.y = (instance.basePosY ?? 0) + 0.25;
          instance.modelRoot.position.z = 0;
        }
      }
      return;
    }

    if (state === 'death') {
      instance._deathElapsed = (instance._deathElapsed ?? 0) + dt;
      instance.group.scale.y = 1.0;

      const deathClip = instance.actions.death;
      if (deathClip) {
        if (instance._activeAction !== deathClip || instance._activeState !== 'death') {
          instance._activeAction?.fadeOut(0.1);
          deathClip.reset();
          deathClip.paused = false;
          deathClip.timeScale = 1.0;
          deathClip.setLoop(THREE.LoopOnce, 1);
          deathClip.clampWhenFinished = true;
          deathClip.setEffectiveWeight(1).play();
          instance._activeAction = deathClip;
          instance._activeState = 'death';
        }
        // Sword And Shield Death.fbx termina boca abajo sobre el suelo en ~3.15s (luego vuelve a levantarse en 3.9s)
        const fallEndTime = Math.min(3.15, Math.max(0.5, (deathClip.getClip()?.duration ?? 3.9) - 0.7));
        if (deathClip.time < fallEndTime) {
          instance.mixer.update(dt);
          if (deathClip.time >= fallEndTime) {
            deathClip.time = fallEndTime;
            deathClip.paused = true;
            instance.mixer.update(0);
          }
        }
        if (instance.modelRoot) {
          const dropStart = Math.max(0.5, fallEndTime - 1.35);
          const p = THREE.MathUtils.clamp((deathClip.time - dropStart) / Math.max(0.2, fallEndTime - dropStart), 0, 1);
          const dropEase = p * p * (3 - 2 * p);
          instance.modelRoot.rotation.set(0, 0, 0);
          instance.modelRoot.position.y = (instance.basePosY ?? 0) - dropEase * 0.80;
          instance.modelRoot.position.z = 0;
        }
        return;
      }

      const tFall = Math.min(1, instance._deathElapsed / 0.75);
      const ease = 1 - Math.pow(1 - tFall, 2);

      const isCrawl = !keys.some((k) => k.includes('idle')) && Boolean(instance.actions.walk);
      if (instance.modelRoot) {
        if (isCrawl) {
          // Para el cuadrúpedo: colapsa de pecho contra el suelo sin levantar patas ni hundirse
          instance.group.scale.y = 1.0 - ease * 0.72;
          instance.modelRoot.rotation.set(ease * 0.14, 0, ease * 0.25);
          instance.modelRoot.position.y = (instance.basePosY ?? 0);
        } else {
          instance.modelRoot.rotation.x = -ease * (Math.PI / 2);
          instance.modelRoot.position.y = (instance.basePosY ?? 0) + ease * 0.22;
        }
      }

      const idleClip = findBestClip(instance.actions, isCrawl ? 'walk' : 'idle');
      if (idleClip) {
        if (instance._activeAction !== idleClip || instance._activeState !== 'death') {
          instance._activeAction?.fadeOut(0.1);
          idleClip.reset().play();
          instance._activeAction = idleClip;
          instance._activeState = 'death';
        }
        idleClip.paused = true;
        idleClip.time = 0.08;
      }
      instance.mixer.update(0.001);
      return;
    }

    instance._deathElapsed = 0;
    if (instance.modelRoot) {
      instance.modelRoot.rotation.x = 0;
      instance.modelRoot.position.y = instance.basePosY ?? 0;
      instance.modelRoot.position.z = 0;
    }

    if (state === 'carryIdle') {
      const carry = findBestClip(instance.actions, 'carryRun');
      if (carry) {
        if (instance._activeAction !== carry) {
          instance._activeAction?.fadeOut(0.15);
          carry.reset().fadeIn(0.15).play();
          instance._activeAction = carry;
        }
        carry.paused = true;
        carry.time = 0.08;
      }
      instance.mixer.update(0);
      return;
    }

    if (state === 'gunIdle') {
      const gunClip =
        findBestClip(instance.actions, 'strafeGun') ||
        findBestClip(instance.actions, 'runGun') ||
        findBestClip(instance.actions, 'gunplay');
      if (gunClip) {
        if (instance._activeAction !== gunClip || instance._activeState !== 'gunIdle') {
          if (instance._activeAction && instance._activeAction !== gunClip) {
            instance._activeAction.stop();
          }
          gunClip.reset().setEffectiveWeight(1).play();
          instance._activeAction = gunClip;
          instance._activeState = 'gunIdle';
        }
        gunClip.setEffectiveWeight(1);
        gunClip.paused = true;
        gunClip.time = 0.08;
        instance.mixer.update(0);
        return;
      }
    }

    if (state === 'crouch') {
      if (hasCrouchClip) {
        const crouchClip = findBestClip(instance.actions, 'crouchWalk');
        if (crouchClip) {
          if (instance._activeAction !== crouchClip) {
            if (instance._activeAction && instance._activeAction !== crouchClip) {
              instance._activeAction.stop();
            }
            crouchClip.reset().setEffectiveWeight(1).play();
            instance._activeAction = crouchClip;
            instance._activeState = 'crouch';
          }
          crouchClip.setEffectiveWeight(1);
          crouchClip.paused = true;
          crouchClip.time = 0.08;
        }
        instance.mixer.update(0);
        instance.group.scale.y = 1.0;
        return;
      }
    }

    if ((state === 'idle' || state === 'crouch') && !hasIdleClip && keys.length > 0) {
      const action = findBestClip(instance.actions, 'walk') || instance._activeAction || instance.actions[keys[0]];
      if (action) {
        if (!action.isRunning()) action.play();
        action.paused = true;
        action.time = 0.15;
        instance._activeAction = action;
      }
      instance.mixer.update(0);
    } else {
      const desired = findBestClip(instance.actions, state);
      if (desired) {
        const isOneShot = ONE_SHOT_STATES.has(state);
        const isBack = state.endsWith('Back');
        const baseState = isBack ? state.slice(0, -4) : state;
        desired.paused = false;
        const baseScale =
          baseState === 'run' ? (instance.actions?.run ? 1.15 : 1.45) :
          baseState === 'carryRun' ? 1.1 :
          baseState === 'crouchWalk' ? 1.0 :
          baseState === 'runGun' ? 1.05 :
          baseState === 'throw' ? 1.25 :
          baseState === 'death' ? 1.0 :
          baseState === 'attack' || baseState === 'skill' ? 1.25 : 1.0;
        const motionScale =
          (baseState === 'walk' || baseState === 'run') ? THREE.MathUtils.clamp(speedScale, 0.4, 1.2) : 1;
        desired.timeScale = (isBack ? -baseScale : baseScale) * motionScale;

        if (isOneShot) {
          desired.setLoop(THREE.LoopOnce, 1);
          desired.clampWhenFinished = true;
        } else {
          desired.setLoop(THREE.LoopRepeat, Infinity);
          desired.clampWhenFinished = false;
        }

        const tokenChanged = isOneShot && actionToken !== null && instance._activeToken !== actionToken;
        if (instance._activeAction !== desired || instance._activeState !== state || tokenChanged) {
          const fadeDur = (state === 'attack' || state === 'hit') ? 0.08 : 0.15;
          if (instance._activeAction && instance._activeAction !== desired) {
            instance._activeAction.fadeOut(fadeDur);
            desired.reset().fadeIn(fadeDur).play();
          } else {
            // Mismo clip (ej. gunIdle -> strafeGun o golpe repetido): evitar fadeIn para no mostrar T-pose
            if (isOneShot) desired.reset();
            desired.setEffectiveWeight(1).play();
          }
          instance._activeAction = desired;
          instance._activeState = state;
          instance._activeToken = actionToken;
        } else if (!desired.isRunning() && !isOneShot) {
          desired.play();
        }
      }
      instance.mixer.update(dt);
    }

    if (instance.modelRoot && !hasCrouchClip) {
      const isCrouching = state === 'crouch' || state === 'crouchWalk';
      instance.group.scale.y = isCrouching ? 0.78 : 1.0;
    } else {
      instance.group.scale.y = 1.0;
    }
    return;
  }

  const dogRig = instance.group?.userData?.dogRig;
  if (dogRig) {
    const { bodyPivot, headPivot, jawPivot, tailPivot, flLeg, frLeg, blLeg, brLeg } = dogRig;
    tailPivot.rotation.y = Math.sin(time * (state === 'bark' || state === 'run' ? 16 : 6)) * 0.45;
    if (state === 'sit' || state === 'crouch') {
      bodyPivot.position.y = 0.28;
      bodyPivot.rotation.x = -0.38;
      headPivot.rotation.x = 0.35;
      jawPivot.rotation.x = 0;
      flLeg.rotation.x = 0.32;
      frLeg.rotation.x = 0.32;
      blLeg.rotation.x = -1.05;
      brLeg.rotation.x = -1.05;
    } else if (state === 'bark') {
      bodyPivot.position.y = 0.38;
      bodyPivot.rotation.x = -0.08;
      headPivot.rotation.x = -0.25 + Math.abs(Math.sin(time * 18)) * 0.18;
      jawPivot.rotation.x = Math.abs(Math.sin(time * 20)) * 0.55;
      flLeg.rotation.x = 0;
      frLeg.rotation.x = 0;
      blLeg.rotation.x = 0;
      brLeg.rotation.x = 0;
    } else if (state === 'run' || state === 'walk' || state === 'runBack' || state === 'walkBack') {
      const isBack = state.endsWith('Back');
      const isRun = state.startsWith('run');
      const freq = isRun ? 16 : 9;
      const amp = isRun ? 0.72 : 0.42;
      const p = (isBack ? -time : time) * freq;
      bodyPivot.position.y = 0.38 + Math.abs(Math.sin(p)) * (isRun ? 0.06 : 0.02);
      bodyPivot.rotation.x = Math.cos(p) * (isRun ? 0.09 : 0.03);
      headPivot.rotation.x = 0.05;
      jawPivot.rotation.x = 0.12;
      flLeg.rotation.x = Math.sin(p) * amp;
      frLeg.rotation.x = Math.sin(p + 0.4) * amp;
      blLeg.rotation.x = -Math.sin(p) * amp;
      brLeg.rotation.x = -Math.sin(p + 0.4) * amp;
    } else {
      bodyPivot.position.y = 0.38 + Math.sin(time * 2.5) * 0.015;
      bodyPivot.rotation.x = 0;
      headPivot.rotation.x = Math.sin(time * 1.5) * 0.05;
      jawPivot.rotation.x = 0;
      flLeg.rotation.x = 0;
      frLeg.rotation.x = 0;
      blLeg.rotation.x = 0;
      brLeg.rotation.x = 0;
    }
    return;
  }

  // Animación procedural de respaldo
  const rig = instance.rig;
  if (!rig) return;

  const { bodyPivot, torso, headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot } = rig;

  if (state === 'sleeping' || state === 'death') {
    bodyPivot.position.set(0, 0.25, 0);
    bodyPivot.rotation.set(-Math.PI / 2, 0, 0);
    leftArmPivot.rotation.set(0.1, 0, -0.25);
    rightArmPivot.rotation.set(0.1, 0, 0.25);
    leftLegPivot.rotation.set(0, 0, 0);
    rightLegPivot.rotation.set(0, 0, 0);
    return;
  }

  bodyPivot.rotation.set(0, 0, 0);

  const isBack = state.endsWith('Back');
  const baseState = isBack ? state.slice(0, -4) : state;

  if (baseState === 'crouch' || baseState === 'crouchWalk') {
    bodyPivot.position.y = -0.32;
    torso.rotation.x = 0.28;
    headGroup.rotation.x = -0.15;
  } else {
    bodyPivot.position.y = 0;
    torso.rotation.x = baseState === 'run' ? 0.16 : 0;
    headGroup.rotation.x = 0;
  }

  if (baseState === 'attack' || baseState === 'throw') {
    const swing = Math.sin(time * 14) * 0.9;
    rightArmPivot.rotation.x = -1.2 + swing;
    leftArmPivot.rotation.x = 0.3;
    leftLegPivot.rotation.x = 0.25;
    rightLegPivot.rotation.x = -0.25;
    return;
  }

  if (baseState === 'idle' || baseState === 'crouch' || baseState === 'carryIdle') {
    const breath = Math.sin(time * 2.2) * 0.03;
    leftArmPivot.rotation.x = baseState === 'carryIdle' ? -1.1 : breath;
    rightArmPivot.rotation.x = baseState === 'carryIdle' ? -1.1 : -breath;
    leftLegPivot.rotation.x = 0;
    rightLegPivot.rotation.x = 0;
    return;
  }

  const speed = baseState === 'run' || baseState === 'carryRun' ? 12 : baseState === 'crouchWalk' ? 6 : 8.5;
  const amp = baseState === 'run' || baseState === 'carryRun' ? 0.85 : baseState === 'crouchWalk' ? 0.38 : 0.58;
  const phase = (isBack ? -time : time) * speed;

  leftLegPivot.rotation.x = Math.sin(phase) * amp;
  rightLegPivot.rotation.x = -Math.sin(phase) * amp;
  leftArmPivot.rotation.x = baseState === 'carryRun' ? -1.1 : -Math.sin(phase) * amp * 0.75;
  rightArmPivot.rotation.x = baseState === 'carryRun' ? -1.1 : Math.sin(phase) * amp * 0.75;
}

function findBestClip(actions, state) {
  const keys = Object.keys(actions);
  if (keys.length === 0) return null;

  const aliases = {
    idle: ['idle', 'stand', 'breath'],
    walk: ['walk', 'trot', 'move', 'mixamo'],
    walkBack: ['walk', 'trot', 'move', 'mixamo'],
    run: ['run', 'trot', 'sprint', 'walk', 'mixamo'],
    runBack: ['run', 'trot', 'sprint', 'walk', 'mixamo'],
    crouch: ['crouchwalk', 'crouch', 'sneak', 'idle'],
    crouchWalk: ['crouchwalk', 'sneak', 'crouch', 'walk', 'mixamo'],
    crouchWalkBack: ['crouchwalk', 'sneak', 'crouch', 'walk', 'mixamo'],
    attack: ['attack', 'golpe', 'hit', 'slash', 'skill', 'run'],
    skill: ['skill', 'attack'],
    combatIdle: ['combatidle', 'idle_pelea', 'idle'],
    lookAround: ['lookingaround', 'combatidle', 'idle'],
    hit: ['hit', 'recibir_golpe', 'idle'],
    sleeping: ['sleep', 'lie', 'down', 'idle'],
    throw: ['throw', 'launch_rock', 'launch'],
    gunplay: ['gunplay', 'throw', 'idle'],
    runGun: ['rungun', 'run'],
    runGunBack: ['rungun', 'run'],
    strafeGun: ['strafegun', 'rungun', 'walk'],
    sitting: ['sitting', 'idle'],
    sitWilliam: ['sitwilliam', 'sitting', 'idle'],
    sitAlbeiro: ['sitalbeiro', 'sitting', 'idle'],
    sit: ['sit', 'sitting', 'idle'],
    bark: ['bark', 'ladrar', 'idle'],
    carry: ['carry', 'carryrun', 'run_carry'],
    carryRun: ['carry', 'carryrun', 'run_carry'],
    carryRunBack: ['carryrun', 'run_carry', 'carry'],
    carryIdle: ['carryrun', 'run_carry', 'carry'],
    scream: ['scream', 'hit', 'attack'],
    eat: ['eat', 'biting', 'attack'],
    death: ['death', 'die'],
  };

  const terms = aliases[state] ?? ['idle'];
  for (const term of terms) {
    const exact = keys.find((k) => k === term);
    if (exact) return actions[exact];
  }
  for (const term of terms) {
    const match = keys.find((k) => k.includes(term));
    if (match) return actions[match];
  }
  return actions[keys[0]];
}

const _carryEuler = new THREE.Euler();
const _carryQuat = new THREE.Quaternion();

function applyCarriedBonePose(modelRoot, time = 0) {
  const sway = Math.sin(time * 2.4) * 0.045;
  modelRoot.traverse((obj) => {
    if (!obj.isBone) return;
    const bn = (obj.name || '').replace(/^mixamorig\d*:?/i, '').toLowerCase();

    let rx = 0;
    let ry = 0;
    let rz = 0;
    if (bn === 'spine' || bn === 'spine1' || bn === 'spine2') {
      rx = 0.14;
    } else if (bn === 'neck') {
      rx = 0.14;
      ry = 0.12;
    } else if (bn === 'head') {
      rx = 0.18;
      ry = 0.18;
      rz = 0.12 + sway * 0.4;
    } else if (bn === 'leftarm') {
      rx = 0.35;
      rz = 0.45 + sway;
    } else if (bn === 'rightarm') {
      rx = 0.35;
      rz = -0.45 - sway;
    } else if (bn === 'leftforearm' || bn === 'rightforearm') {
      rx = 0.55;
    } else if (bn === 'leftupleg') {
      rx = -0.42;
      rz = 0.08;
    } else if (bn === 'rightupleg') {
      rx = -0.48;
      rz = -0.08;
    } else if (bn === 'leftleg' || bn === 'rightleg') {
      rx = 0.85 + sway;
    } else {
      return;
    }

    _carryEuler.set(rx, ry, rz, 'XYZ');
    _carryQuat.setFromEuler(_carryEuler);
    obj.quaternion.multiply(_carryQuat);
  });
}

let _sharedSpeakTexture = null;

export function createSpeakingSprite() {
  if (!_sharedSpeakTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    // Fondo circular estilo HUD de juego
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 24, 15, 0.88)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#4ade80';
    ctx.stroke();

    // Ícono de altavoz + ondas de sonido (estilo Lucide volume-2)
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(30, 52);
    ctx.lineTo(44, 52);
    ctx.lineTo(62, 36);
    ctx.lineTo(62, 92);
    ctx.lineTo(44, 76);
    ctx.lineTo(30, 76);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#4ade80';
    ctx.lineCap = 'round';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(66, 64, 14, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(66, 64, 26, -0.75, 0.75);
    ctx.stroke();

    _sharedSpeakTexture = new THREE.CanvasTexture(canvas);
    _sharedSpeakTexture.colorSpace = THREE.SRGBColorSpace;
  }

  const mat = new THREE.SpriteMaterial({
    map: _sharedSpeakTexture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.42, 0.42, 1);
  sprite.visible = false;
  return sprite;
}

const _tmpWorldR = new THREE.Vector3();
const _tmpWorldL = new THREE.Vector3();
const _tmpLocalR = new THREE.Vector3();
const _tmpLocalL = new THREE.Vector3();

/**
 * Adjunta la escopeta 3D (`shotgunAlone`) al grupo del personaje y devuelve su estado de huesos.
 */
export function attachShotgunToGroup(group, modelRegistry) {
  if (!group || !modelRegistry?.hasCustomModel('shotgunAlone')) return null;
  let rightHand = null;
  let leftHand = null;
  group.traverse((obj) => {
    if (obj.isBone) {
      const bn = obj.name.replace(/^mixamorig\d*:?/i, '').replace(/[:_\s]/g, '').toLowerCase();
      if (bn === 'righthand' && !rightHand) rightHand = obj;
      if (bn === 'lefthand' && !leftHand) leftHand = obj;
    }
  });
  if (!rightHand || !leftHand) return null;

  const gunInst = modelRegistry.spawn('shotgunAlone');
  // En shotgun_alone.glb el cañón apunta a +X; rotamos -90° en Y para que apunte recto a +Z.
  // Bajamos -0.145m para que la empuñadura quede en la mano derecha y el guardamano apoye en la palma izquierda.
  gunInst.group.rotation.set(0, -Math.PI / 2, 0);
  gunInst.group.position.set(0, -0.145, 0.14);

  const wrapper = new THREE.Group();
  wrapper.rotation.order = 'YXZ';
  wrapper.add(gunInst.group);
  wrapper.visible = false;
  group.add(wrapper);

  return { wrapper, rightHand, leftHand };
}

/**
 * Alinea la escopeta desde la palma derecha hasta la palma izquierda del personaje.
 */
export function updateGroupGunTransform(group, gunData) {
  if (!group || !gunData?.wrapper || !gunData.wrapper.visible || !gunData.rightHand || !gunData.leftHand) return;
  group.updateMatrixWorld(true);
  gunData.rightHand.getWorldPosition(_tmpWorldR);
  gunData.leftHand.getWorldPosition(_tmpWorldL);
  _tmpLocalR.copy(_tmpWorldR);
  _tmpLocalL.copy(_tmpWorldL);
  group.worldToLocal(_tmpLocalR);
  group.worldToLocal(_tmpLocalL);

  const rx = _tmpLocalR.x + 0.035;
  const ry = _tmpLocalR.y;
  const rz = _tmpLocalR.z + 0.025;
  gunData.wrapper.position.set(rx, ry, rz);

  const lx = _tmpLocalL.x - 0.035;
  const ly = _tmpLocalL.y;
  const lz = _tmpLocalL.z + 0.02;
  const dz = lz - rz;

  if (dz > 0.12) {
    const pitch = THREE.MathUtils.clamp(-Math.atan2(ly - ry, dz), -0.25, 0.25);
    const yaw = THREE.MathUtils.clamp(Math.atan2(lx - rx, dz), -0.28, 0.28);
    gunData.wrapper.rotation.set(pitch, yaw, 0);
  } else {
    gunData.wrapper.rotation.set(-0.04, 0, 0);
  }
}

/**
 * Adjunta un arco 3D ligero en la mano izquierda del personaje para 3ra persona y multijugador.
 */
export function attachBowToGroup(group) {
  if (!group) return null;
  let leftHand = null;
  group.traverse((obj) => {
    if (obj.isBone) {
      const bn = obj.name.replace(/^mixamorig\d*:?/i, '').replace(/[:_\s]/g, '').toLowerCase();
      if (bn === 'lefthand' && !leftHand) leftHand = obj;
    }
  });
  if (!leftHand) return null;

  const wrapper = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.65 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xe5e7eb });

  const limb = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 6, 16, Math.PI * 0.92), woodMat);
  limb.rotation.z = -Math.PI * 0.46;
  limb.rotation.y = Math.PI / 2;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), gripMat);
  grip.position.z = 0.45;
  const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.86, 5), stringMat);
  stringMesh.position.z = 0.04;

  wrapper.add(limb, grip, stringMesh);
  wrapper.rotation.set(0.08, 0, 0.15);
  wrapper.visible = false;
  group.add(wrapper);
  return { wrapper, leftHand };
}

export function updateGroupBowTransform(group, bowData) {
  if (!group || !bowData?.wrapper || !bowData.wrapper.visible || !bowData.leftHand) return;
  group.updateMatrixWorld(true);
  bowData.leftHand.getWorldPosition(_tmpWorldL);
  _tmpLocalL.copy(_tmpWorldL);
  group.worldToLocal(_tmpLocalL);
  bowData.wrapper.position.set(_tmpLocalL.x, _tmpLocalL.y, _tmpLocalL.z + 0.08);
}
