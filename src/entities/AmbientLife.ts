import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';

interface VillageKidNPC {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  waypoints: THREE.Vector2[];
  targetIdx: number;
  speed: number;
  phase: number;
}

interface BirdAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  angularSpeed: number;
  angle: number;
  flapOffset: number;
}

interface ButterflyAgent {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  anchor: THREE.Vector3;
  phase: number;
}

/**
 * Local offline ambient life: neighborhood village kids with natural proportions,
 * flocks of birds overhead, and fluttering butterflies near Kalyani pond & orchard.
 */
export class AmbientLife {
  private readonly kids: VillageKidNPC[] = [];
  private readonly birds: BirdAgent[] = [];
  private readonly butterflies: ButterflyAgent[] = [];

  constructor(scene: THREE.Scene) {
    this.spawnVillageKids(scene);
    this.spawnBirds(scene);
    this.spawnButterflies(scene);
  }

  public update(dt: number, elapsed: number): void {
    for (const kid of this.kids) {
      const target = kid.waypoints[kid.targetIdx];
      const dx = target.x - kid.group.position.x;
      const dz = target.y - kid.group.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.7) {
        kid.targetIdx = (kid.targetIdx + 1) % kid.waypoints.length;
      } else {
        const vx = (dx / dist) * kid.speed;
        const vz = (dz / dist) * kid.speed;
        kid.group.position.x += vx * dt;
        kid.group.position.z += vz * dt;
        const groundY = getTerrainHeight(kid.group.position.x, kid.group.position.z);
        kid.group.position.y = groundY;
        kid.group.rotation.y = Math.atan2(vx, vz);

        kid.phase += dt * kid.speed * 2.8;
        const s = Math.sin(kid.phase) * 0.55;
        kid.leftLeg.rotation.x = s;
        kid.rightLeg.rotation.x = -s;
        kid.leftArm.rotation.x = -s * 0.75;
        kid.rightArm.rotation.x = s * 0.75;
      }
    }

    for (const b of this.birds) {
      b.angle += b.angularSpeed * dt;
      const nx = b.center.x + Math.cos(b.angle) * b.radius;
      const nz = b.center.z + Math.sin(b.angle) * b.radius;
      const ny = b.center.y + Math.sin(b.angle * 2 + b.flapOffset) * 1.1;
      const tx = -Math.sin(b.angle);
      const tz = Math.cos(b.angle);
      b.group.position.set(nx, ny, nz);
      b.group.rotation.y = Math.atan2(tx, tz);

      const flap = Math.sin(elapsed * 9.5 + b.flapOffset) * 0.52;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    for (const bf of this.butterflies) {
      const t = elapsed * 1.4 + bf.phase;
      bf.group.position.set(
        bf.anchor.x + Math.sin(t) * 1.6,
        bf.anchor.y + Math.sin(t * 2.3) * 0.38,
        bf.anchor.z + Math.cos(t * 0.85) * 1.6
      );
      bf.group.rotation.y = t + Math.PI * 0.5;
      const f = Math.sin(elapsed * 18 + bf.phase) * 0.85;
      bf.wingL.rotation.y = f;
      bf.wingR.rotation.y = -f;
    }
  }

  private spawnVillageKids(scene: THREE.Scene): void {
    const configs = [
      {
        shirt: 0xffe49c,
        shorts: 0x3b6289,
        speed: 2.3,
        waypoints: [
          new THREE.Vector2(-5.5, -16),
          new THREE.Vector2(5.5, -17),
          new THREE.Vector2(4.2, -28),
          new THREE.Vector2(-5.2, -27)
        ]
      },
      {
        shirt: 0xe69f7b,
        shorts: 0x3b5941,
        speed: 2.7,
        waypoints: [
          new THREE.Vector2(14, -8),
          new THREE.Vector2(24, -18),
          new THREE.Vector2(30, -5),
          new THREE.Vector2(17, 1)
        ]
      },
      {
        shirt: 0x9ac6c5,
        shorts: 0x7b4c39,
        speed: 2.0,
        waypoints: [
          new THREE.Vector2(-11, -10),
          new THREE.Vector2(-12, -22),
          new THREE.Vector2(-3, -18)
        ]
      }
    ];

    const skinMat = new THREE.MeshStandardMaterial({ color: 0x8f5b3d, roughness: 0.72 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1411, roughness: 0.88 });
    const torsoProfile = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.13, 0.02),
      new THREE.Vector2(0.15, 0.32),
      new THREE.Vector2(0.06, 0.42),
      new THREE.Vector2(0.01, 0.42)
    ];
    const chestGeo = new THREE.LatheGeometry(torsoProfile, 12);

    for (const cfg of configs) {
      const g = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirt, roughness: 0.84 });
      const shortsMat = new THREE.MeshStandardMaterial({ color: cfg.shorts, roughness: 0.84 });

      const hips = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), shortsMat);
      hips.scale.set(1.05, 0.72, 0.78);
      hips.position.y = 0.62;
      hips.castShadow = true;

      const chest = new THREE.Mesh(chestGeo, shirtMat);
      chest.scale.set(1.12, 1, 0.76);
      chest.position.y = 0.64;
      chest.castShadow = true;

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.09, 8), skinMat);
      neck.position.y = 1.09;

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 12, 10), skinMat);
      head.scale.set(0.95, 1.06, 1.0);
      head.position.y = 1.24;
      head.castShadow = true;

      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.145, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hair.position.set(0, 1.25, -0.015);
      hair.rotation.x = -0.25;

      const buildLimb = (x: number, y: number, rTop: number, rBot: number, len: number, sleeve: boolean): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(x, y, 0);
        if (sleeve) {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(rTop * 1.25, 8, 8), shirtMat);
          const s = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 1.25, rTop * 1.15, 0.11, 8), shirtMat);
          s.position.y = -0.05;
          pivot.add(cap, s);
        } else {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(rTop * 1.25, 8, 8), shortsMat);
          const s = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 1.25, rTop * 1.15, 0.18, 8), shortsMat);
          s.position.y = -0.08;
          pivot.add(cap, s);
        }
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 8), skinMat);
        bone.position.y = -len * 0.5;
        bone.castShadow = true;
        pivot.add(bone);
        return pivot;
      };

      const leftArm = buildLimb(-0.19, 1.01, 0.04, 0.032, 0.36, true);
      const rightArm = buildLimb(0.19, 1.01, 0.04, 0.032, 0.36, true);
      const leftLeg = buildLimb(-0.088, 0.58, 0.052, 0.038, 0.52, false);
      const rightLeg = buildLimb(0.088, 0.58, 0.052, 0.038, 0.52, false);

      g.add(hips, chest, neck, head, hair, leftArm, rightArm, leftLeg, rightLeg);
      const start = cfg.waypoints[0];
      g.position.set(start.x, getTerrainHeight(start.x, start.y), start.y);
      scene.add(g);

      this.kids.push({
        group: g,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        waypoints: cfg.waypoints,
        targetIdx: 1,
        speed: cfg.speed,
        phase: Math.random() * 6
      });
    }
  }

  private spawnBirds(scene: THREE.Scene): void {
    const birdMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.7 });
    const bodyGeo = new THREE.ConeGeometry(0.07, 0.34, 6);
    bodyGeo.rotateX(Math.PI * 0.5);
    const wingGeo = new THREE.PlaneGeometry(0.34, 0.14);
    wingGeo.rotateX(-Math.PI * 0.5);

    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, birdMat);
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.position.set(-0.18, 0, 0);
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      rightWing.position.set(0.18, 0, 0);
      g.add(body, leftWing, rightWing);
      scene.add(g);

      this.birds.push({
        group: g,
        leftWing,
        rightWing,
        center: new THREE.Vector3(i < 5 ? -4 : 22, 14 + (i % 3) * 2.5, i < 5 ? -20 : -12),
        radius: 12 + (i % 4) * 3.5,
        angularSpeed: 0.24 + (i % 3) * 0.07,
        angle: (i / 9) * Math.PI * 2,
        flapOffset: i * 1.1
      });
    }
  }

  private spawnButterflies(scene: THREE.Scene): void {
    const wingGeo = new THREE.PlaneGeometry(0.11, 0.08);
    const colors = [0xf6b93b, 0xf8e58c, 0xe57a3c];

    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide });
      const g = new THREE.Group();
      const wingL = new THREE.Mesh(wingGeo, mat);
      wingL.position.x = -0.055;
      const wingR = new THREE.Mesh(wingGeo, mat);
      wingR.position.x = 0.055;
      g.add(wingL, wingR);
      scene.add(g);

      const anchor = i < 6
        ? new THREE.Vector3(-15 + (i % 3) * 2.2, 1.3, -15 + i * 1.4)
        : new THREE.Vector3(21 + (i % 4) * 3, 1.6, -11 + (i % 3) * 2.8);

      this.butterflies.push({ group: g, wingL, wingR, anchor, phase: i * 0.9 });
    }
  }
}
