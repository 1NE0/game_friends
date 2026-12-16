import * as THREE from 'three';
import { modelRegistry } from '../core/ModelRegistry.js';
import { soundSystem } from '../core/SoundSystem.js';
import { createSpeakingSprite, updateCharacterAnimation } from './AnimationHelper.js';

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
    this.yaw = -0.18; // Leve ángulo hacia el parabrisas y Brayan
    this.pitch = 0.04;
    this.scrollingProps = [];
    this.roadDashes = [];
    this.actors = [];

    this.buildCabinAndCrew();
    this.buildMovingRoad();
  }

  buildCabinAndCrew() {
    if (modelRegistry.hasCustomModel('carInterior')) {
      const interior = modelRegistry.spawn('carInterior');
      interior.group.scale.set(1.42, 1.32, 1.42);
      this.cabinGroup.add(interior.group);
    }

    // Luz interior cálida para ver bien a Brayan, Albeiro, Wiliam y el tablero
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

    // Protagonista Sebas (cámara en primera persona del piloto)
    const sebas = modelRegistry.spawn('player');
    sebas.group.scale.setScalar(0.72);
    sebas.group.position.set(-0.52, -0.18, -0.10);
    sebas.group.rotation.y = Math.PI;
    sebas.group.visible = false;
    this.cabinGroup.add(sebas.group);
    this.actors.push({ instance: sebas, state: 'sitting' });

    // Brayan de copiloto (adelante derecha, bien sentado en el asiento)
    const brayan = modelRegistry.spawn('friendBrayan');
    brayan.group.scale.setScalar(0.72);
    brayan.group.position.set(0.50, -0.18, -0.06);
    brayan.group.rotation.y = Math.PI;
    const brayanSpeak = createSpeakingSprite();
    brayanSpeak.position.set(0, 2.05, 0);
    brayan.group.add(brayanSpeak);
    this.cabinGroup.add(brayan.group);
    this.actors.push({ instance: brayan, state: 'sitting', name: 'Brayan', speakSprite: brayanSpeak });

    // Albeiro atrás izquierda (bien visible sobre el respaldo bajo)
    const albeiro = modelRegistry.spawn('friendAlbeiro');
    albeiro.group.scale.setScalar(0.74);
    albeiro.group.position.set(-0.24, -0.08, 0.96);
    albeiro.group.rotation.y = Math.PI;
    const albeiroSpeak = createSpeakingSprite();
    albeiroSpeak.position.set(0, 2.05, 0);
    albeiro.group.add(albeiroSpeak);
    this.cabinGroup.add(albeiro.group);
    this.actors.push({ instance: albeiro, state: 'sitAlbeiro', name: 'Albeiro', speakSprite: albeiroSpeak });

    // Wiliam atrás derecha
    const wiliam = modelRegistry.spawn('friendWiliam');
    wiliam.group.scale.setScalar(0.72);
    wiliam.group.position.set(0.46, -0.14, 0.96);
    wiliam.group.rotation.y = Math.PI;
    const wiliamSpeak = createSpeakingSprite();
    wiliamSpeak.position.set(0, 2.05, 0);
    wiliam.group.add(wiliamSpeak);
    this.cabinGroup.add(wiliam.group);
    this.actors.push({ instance: wiliam, state: 'sitWilliam', name: 'Wiliam', speakSprite: wiliamSpeak });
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

  start() {
    this.animTime = 0;
    this.yaw = 0.0;
    this.pitch = 0.08;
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

    // Vibración suave del motor y suspensión del carro
    const bounce = Math.sin(this.animTime * 16) * 0.008 + Math.sin(this.animTime * 5.5) * 0.014;
    this.cabinGroup.position.y = bounce;
    this.cabinGroup.rotation.z = Math.sin(this.animTime * 3.1) * 0.008;

    // Desplazar rayas, postes y árboles hacia atrás (+Z) simulando avance a ~85 km/h
    const speed = 24;
    for (const d of this.roadDashes) {
      d.position.z += speed * dt;
      if (d.position.z > 14) d.position.z -= 130;
    }
    for (const prop of this.scrollingProps) {
      prop.position.z += speed * dt;
      if (prop.position.z > 16) prop.position.z -= 132;
    }

    for (const a of this.actors) {
      updateCharacterAnimation(a.instance, { state: a.state, time: this.animTime, dt });
      if (a.speakSprite) {
        const speaking = soundSystem.activeSpeaker === a.name;
        a.speakSprite.visible = speaking;
        if (speaking) {
          const pulse = 0.34 + Math.sin(this.animTime * 9) * 0.04;
          a.speakSprite.scale.set(pulse, pulse, 1);
        }
      }
    }

    // Cámara centrada en el piloto (Sebas) mirando por el parabrisas y hacia Brayan/atrás con el ratón
    const camPos = new THREE.Vector3(-0.52, 300 + 1.44 + bounce, -0.06);
    this.camera.position.copy(camPos);
    const lookDir = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this.camera.lookAt(camPos.clone().add(lookDir));
  }
}
