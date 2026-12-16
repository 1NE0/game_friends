import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { soundSystem } from '../core/SoundSystem.js';
import { createSpeakingSprite, updateCharacterAnimation } from './AnimationHelper.js';

const CAR_SEATS = [
  { label: 'Conductor', x: -0.52, y: -0.18, z: -0.10, scale: 0.72, camY: 1.44, camZ: -0.06, state: 'sitting' },
  { label: 'Copiloto', x: 0.50, y: -0.18, z: -0.06, scale: 0.72, camY: 1.44, camZ: -0.02, state: 'sitting' },
  { label: 'Atrás Izq.', x: -0.24, y: -0.08, z: 0.96, scale: 0.74, camY: 1.48, camZ: 0.96, state: 'sitAlbeiro' },
  { label: 'Atrás Der.', x: 0.46, y: -0.14, z: 0.96, scale: 0.72, camY: 1.44, camZ: 0.96, state: 'sitWilliam' },
];

const CHAR_META = {
  Sebas: { modelKey: 'player', prefSeat: 0 },
  Brayan: { modelKey: 'friendBrayan', prefSeat: 1 },
  Albeiro: { modelKey: 'friendAlbeiro', prefSeat: 2 },
  Wiliam: { modelKey: 'friendWiliam', prefSeat: 3 },
};

export class CarIntroScene {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.position.set(0, 300, 0);
    this.root.visible = false;

    this.cabinGroup = new THREE.Group();
    this.root.add(this.cabinGroup);

    this.animTime = 0;
    this.yaw = -0.18;
    this.pitch = 0.04;
    this.scrollingProps = [];
    this.roadDashes = [];
    this.actors = [];

    this.isDriver = true;
    this.localSeat = CAR_SEATS[0];
    this.carOffsetX = 0;
    this.carSpeed = 24;
    this.carSteer = 0;
    this.netTargetX = 0;
    this.netTargetSpeed = 24;
    this.netTargetSteer = 0;
    this.driveKeys = { left: false, right: false, forward: false, back: false };
    this.voiceTimers = new Map();

    this.buildCabinAndProps();
    this.configureSeats({ driverChar: 'Sebas', localChar: 'Sebas', isDriver: true });
    this.buildMovingRoad();
  }

  buildCabinAndProps() {
    if (modelRegistry.hasCustomModel('carInterior')) {
      const interior = modelRegistry.spawn('carInterior');
      interior.group.scale.set(1.42, 1.32, 1.42);
      this.cabinGroup.add(interior.group);
    }

    // Luz interior cálida para ver bien a todo el escuadrón y el tablero
    const domeLight = new THREE.PointLight(0xffdca8, 4.2, 8.0, 1.1);
    domeLight.position.set(0, 1.72, 0.2);
    this.cabinGroup.add(domeLight);

    // Faros delanteros iluminando la carretera nocturna
    for (const sx of [-0.75, 0.75]) {
      const hl = new THREE.SpotLight(0xfff4d2, 28, 78, Math.PI / 4.2, 0.5, 1.1);
      const target = new THREE.Object3D();
      hl.position.set(sx, 0.92, -2.4);
      target.position.set(sx * 0.6, 0.0, -34);
      this.cabinGroup.add(hl, target);
      hl.target = target;
    }
  }

  /**
   * Asigna al líder de la sala al puesto de conductor (asiento 0) y distribuye
   * a los demás cazadores en copiloto y asientos traseros según sus personajes.
   */
  configureSeats({ driverChar = 'Sebas', localChar = 'Sebas', isDriver = true } = {}) {
    for (const a of this.actors) {
      if (a.instance?.group) this.cabinGroup.remove(a.instance.group);
    }
    this.actors = [];
    this.isDriver = Boolean(isDriver);

    const safeDriver = CHAR_META[driverChar] ? driverChar : 'Sebas';
    const safeLocal = CHAR_META[localChar] ? localChar : safeDriver;

    const assigned = new Array(4).fill(null);
    assigned[0] = safeDriver;

    const remaining = Object.keys(CHAR_META).filter((c) => c !== safeDriver);
    // Colocar primero a los que coincidan con su asiento preferido libre
    for (const charId of [...remaining]) {
      const pref = CHAR_META[charId].prefSeat;
      if (pref > 0 && !assigned[pref]) {
        assigned[pref] = charId;
        remaining.splice(remaining.indexOf(charId), 1);
      }
    }
    // Rellenar cualquier asiento restante (ej. cuando Sebas pasa a copiloto)
    for (let i = 1; i < 4; i++) {
      if (!assigned[i] && remaining.length > 0) {
        assigned[i] = remaining.shift();
      }
    }

    let localSeat = CAR_SEATS[0];
    for (let seatIdx = 0; seatIdx < 4; seatIdx++) {
      const charId = assigned[seatIdx];
      if (!charId) continue;
      const seat = CAR_SEATS[seatIdx];
      const meta = CHAR_META[charId];
      const inst = modelRegistry.spawn(meta.modelKey);
      inst.group.scale.setScalar(seat.scale);
      inst.group.position.set(seat.x, seat.y, seat.z);
      inst.group.rotation.y = Math.PI;

      const isSelf = charId === safeLocal;
      inst.group.visible = !isSelf;
      if (isSelf) {
        localSeat = seat;
      }

      const speakSprite = createSpeakingSprite();
      speakSprite.position.set(0, 2.05, 0);
      inst.group.add(speakSprite);

      this.cabinGroup.add(inst.group);
      this.actors.push({
        instance: inst,
        state: seat.state,
        name: charId,
        seatIndex: seatIdx,
        speakSprite,
      });
    }

    this.localSeat = localSeat;
    return {
      driverChar: safeDriver,
      localChar: safeLocal,
      seatLabel: localSeat.label,
    };
  }

  buildMovingRoad() {
    // Suelo y carretera nocturna
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 160),
      new THREE.MeshStandardMaterial({ color: 0x0e1a10, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -55);
    this.root.add(ground);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 160),
      new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.0, -55);
    this.root.add(road);

    // Líneas blancas laterales
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xd1d5db });
    for (const sx of [-5.2, 5.2]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 160), edgeMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(sx, 0.015, -55);
      this.root.add(line);
    }

    // Rayas amarillas centrales que avanzan
    const dashGeo = new THREE.PlaneGeometry(0.2, 2.8);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let z = 10; z >= -120; z -= 6.5) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.02, z);
      this.root.add(dash);
      this.roadDashes.push(dash);
    }

    // Árboles y postes reflectivos pasando por ambos lados de la carretera
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x133819, roughness: 0.9 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
    const refMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    for (let i = 0; i < 22; i++) {
      const z = 12 - i * 6.0;
      for (const side of [-1, 1]) {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 3.6, 6), trunkMat);
        trunk.position.y = 1.8;
        const crown = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.8, 7), leafMat);
        crown.position.y = 4.6;
        tree.add(trunk, crown);
        tree.position.set(side * (9.5 + (i % 4) * 2.2), 0, z);
        this.root.add(tree);
        this.scrollingProps.push(tree);
      }

      if (i % 2 === 0) {
        for (const side of [-1, 1]) {
          const post = new THREE.Group();
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6), postMat);
          pole.position.y = 0.47;
          const ref = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.05), refMat);
          ref.position.set(0, 0.82, 0.04);
          post.add(pole, ref);
          post.position.set(side * 6.0, 0, z);
          this.root.add(post);
          this.scrollingProps.push(post);
        }
      }
    }
  }

  setDriveKey(code, pressed) {
    if (code === 'KeyA' || code === 'ArrowLeft') this.driveKeys.left = pressed;
    if (code === 'KeyD' || code === 'ArrowRight') this.driveKeys.right = pressed;
    if (code === 'KeyW' || code === 'ArrowUp') this.driveKeys.forward = pressed;
    if (code === 'KeyS' || code === 'ArrowDown') this.driveKeys.back = pressed;
  }

  applyNetDriveState(data) {
    if (!data) return;
    if (Number.isFinite(data.x)) this.netTargetX = data.x;
    if (Number.isFinite(data.s)) this.netTargetSpeed = data.s;
    if (Number.isFinite(data.st)) this.netTargetSteer = data.st;
  }

  getNetDriveState() {
    return {
      x: +this.carOffsetX.toFixed(3),
      s: +this.carSpeed.toFixed(2),
      st: +this.carSteer.toFixed(3),
    };
  }

  markCharSpeaking(charName, durationMs = 700) {
    if (!charName) return;
    this.voiceTimers.set(charName, performance.now() + durationMs);
  }

  start() {
    this.animTime = 0;
    this.yaw = 0.0;
    this.pitch = 0.08;
    this.carOffsetX = 0;
    this.carSpeed = 24;
    this.carSteer = 0;
    this.netTargetX = 0;
    this.netTargetSpeed = 24;
    this.netTargetSteer = 0;
    this.driveKeys = { left: false, right: false, forward: false, back: false };
    this.voiceTimers.clear();
    if (this.root.parent !== this.scene) this.scene.add(this.root);
    this.root.visible = true;
    this.update(0.016);
  }

  stop() {
    this.root.visible = false;
    if (this.root.parent === this.scene) this.scene.remove(this.root);
  }

  onMouseMove(dx, dy, sens = 1.0) {
    this.yaw -= dx * 0.0024 * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0018 * sens, -0.45, 0.55);
  }

  update(dt) {
    if (!this.root.visible) return;
    this.animTime += dt;

    // Control del conductor (solo líder en multijugador, o jugador local en solo)
    if (this.isDriver) {
      const steerInput = (this.driveKeys.right ? 1 : 0) - (this.driveKeys.left ? 1 : 0);
      this.carSteer += (steerInput - this.carSteer) * Math.min(1, dt * 8);
      this.carOffsetX = THREE.MathUtils.clamp(this.carOffsetX + this.carSteer * 3.8 * dt, -2.55, 2.55);

      const targetSpeed = this.driveKeys.forward ? 34 : this.driveKeys.back ? 13 : 24;
      this.carSpeed += (targetSpeed - this.carSpeed) * Math.min(1, dt * 3.2);
    } else {
      const k = Math.min(1, dt * 10);
      this.carOffsetX += (this.netTargetX - this.carOffsetX) * k;
      this.carSpeed += (this.netTargetSpeed - this.carSpeed) * k;
      this.carSteer += (this.netTargetSteer - this.carSteer) * k;
    }

    // Vibración suave del motor, dirección y suspensión del carro
    const bounce = Math.sin(this.animTime * 16) * 0.008 + Math.sin(this.animTime * 5.5) * 0.014;
    this.cabinGroup.position.set(this.carOffsetX, bounce, 0);
    this.cabinGroup.rotation.y = -this.carSteer * 0.09;
    this.cabinGroup.rotation.z = Math.sin(this.animTime * 3.1) * 0.008 - this.carSteer * 0.025;

    // Desplazar rayas, postes y árboles hacia atrás (+Z) según la velocidad actual
    const speed = this.carSpeed;
    for (const d of this.roadDashes) {
      d.position.z += speed * dt;
      if (d.position.z > 14) d.position.z -= 130;
    }
    for (const prop of this.scrollingProps) {
      prop.position.z += speed * dt;
      if (prop.position.z > 16) prop.position.z -= 132;
    }

    const nowMs = performance.now();
    for (const a of this.actors) {
      updateCharacterAnimation(a.instance, { state: a.state, time: this.animTime, dt });
      if (a.speakSprite) {
        const speaking =
          soundSystem.activeSpeaker === a.name ||
          (this.voiceTimers.get(a.name) || 0) > nowMs;
        a.speakSprite.visible = speaking;
        if (speaking) {
          const pulse = 0.34 + Math.sin(this.animTime * 9) * 0.04;
          a.speakSprite.scale.set(pulse, pulse, 1);
        }
      }
    }

    // Cámara posicionada en el asiento local dentro de la cabina móvil
    const seat = this.localSeat || CAR_SEATS[0];
    const camPos = new THREE.Vector3(
      this.carOffsetX + seat.x,
      300 + seat.camY + bounce,
      seat.camZ
    );
    this.camera.position.copy(camPos);
    const lookDir = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this.camera.lookAt(camPos.clone().add(lookDir));
  }
}
