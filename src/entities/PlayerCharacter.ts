import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';

export interface OutfitPalette {
  name: string;
  shorts: number;
  accent: number;
  cssHex: string;
}

export const OUTFIT_PALETTES: OutfitPalette[] = [
  { name: 'Terracotta Nikkar', shorts: 0xb9542b, accent: 0xdf9b32, cssHex: '#b9542b' },
  { name: 'Neem Olive', shorts: 0x4b6b45, accent: 0xd9a84e, cssHex: '#4b6b45' },
  { name: 'School Slate Blue', shorts: 0x3b6289, accent: 0xe28a46, cssHex: '#3b6289' },
  { name: 'Jamun Mauve', shorts: 0x7c536d, accent: 0xe6b55c, cssHex: '#7c536d' },
  { name: 'Khaki Safari', shorts: 0x8f744c, accent: 0xc24c2c, cssHex: '#8f744c' }
];

/**
 * Natural cap-free 90s Indian kid avatar: sculpted dark hair, ears, neck, facial features,
 * LatheGeometry collared cotton shirt & shorts, and two-segment articulated elbow/knee limbs
 * wearing classic hawai chappals.
 */
export class PlayerCharacter {
  public readonly root = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly shortsMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;

  private readonly dustParticles: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
  }[] = [];
  private dustAccum = 0;

  private walkPhase = 0;
  private wasInAir = false;

  constructor(scene: THREE.Scene) {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x946042, roughness: 0.68, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1411, roughness: 0.85 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x181310, roughness: 0.25 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.82 });
    const chappalSoleMat = new THREE.MeshStandardMaterial({ color: 0x2d4f6e, roughness: 0.88 });
    this.shortsMat = new THREE.MeshStandardMaterial({ color: OUTFIT_PALETTES[0].shorts, roughness: 0.84 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: OUTFIT_PALETTES[0].accent, roughness: 0.72 });

    // Sculpted Hips / Shorts Pelvis (natural curved oval)
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), this.shortsMat);
    pelvis.scale.set(1.06, 0.74, 0.78);
    pelvis.position.y = 0.68;
    pelvis.castShadow = true;
    this.root.add(pelvis);

    // Tapered LatheGeometry Collared Cotton Shirt Torso
    this.torsoGroup.position.set(0, 0.7, 0);
    const torsoProfile = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.15, 0.01),
      new THREE.Vector2(0.138, 0.14),
      new THREE.Vector2(0.168, 0.34),
      new THREE.Vector2(0.16, 0.43),
      new THREE.Vector2(0.068, 0.48),
      new THREE.Vector2(0.01, 0.48)
    ];
    const chestGeo = new THREE.LatheGeometry(torsoProfile, 16);
    const chest = new THREE.Mesh(chestGeo, shirtMat);
    chest.scale.set(1.16, 1.0, 0.76);
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    // Crisp 90s Shirt Collar + Pocket + Placket Accent
    const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, 0.09), shirtMat);
    collarL.position.set(-0.045, 0.465, 0.04);
    collarL.rotation.set(0.28, 0.25, -0.35);
    const collarR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, 0.09), shirtMat);
    collarR.position.set(0.045, 0.465, 0.04);
    collarR.rotation.set(0.28, -0.25, 0.35);
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.015), this.accentMat);
    placket.position.set(0, 0.35, 0.125);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.015), this.accentMat);
    pocket.position.set(0.085, 0.3, 0.122);
    this.torsoGroup.add(collarL, collarR, placket, pocket);

    // Neck connecting torso to head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.066, 0.11, 12), skinMat);
    neck.position.set(0, 0.51, 0);
    neck.castShadow = true;
    this.torsoGroup.add(neck);

    // Cap-Free Sculpted Head with Natural 90s Hair, Ears & Facial Features
    this.headGroup.position.set(0, 0.55, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.152, 18, 16), skinMat);
    head.scale.set(0.95, 1.07, 1.0);
    head.position.y = 0.145;
    head.castShadow = true;
    this.headGroup.add(head);

    // Thick Dark Hair Volume (Upper/Back dome + natural side-swept fringe)
    const hairMain = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairMain.scale.set(0.97, 1.08, 1.04);
    hairMain.position.set(0, 0.155, -0.016);
    hairMain.rotation.x = -0.28;
    hairMain.castShadow = true;
    this.headGroup.add(hairMain);

    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    hairBack.position.set(0, 0.12, -0.032);
    hairBack.rotation.x = -1.25;
    this.headGroup.add(hairBack);

    // Soft Side-Parted Forehead Locks
    for (const [fx, fy, fz, rz] of [
      [-0.045, 0.255, 0.11, 0.26],
      [0.035, 0.262, 0.115, -0.22],
      [0.085, 0.23, 0.095, -0.45]
    ] as const) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), hairMat);
      lock.scale.set(1.25, 0.65, 0.72);
      lock.position.set(fx, fy, fz);
      lock.rotation.z = rz;
      this.headGroup.add(lock);
    }

    // Ears, Eyes, Brows, Nose
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), skinMat);
      ear.scale.set(0.55, 1.1, 0.85);
      ear.position.set(side * 0.148, 0.14, -0.005);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), eyeMat);
      eye.position.set(side * 0.054, 0.16, 0.138);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.009, 0.012), hairMat);
      brow.position.set(side * 0.054, 0.19, 0.14);
      brow.rotation.z = -side * 0.06;

      this.headGroup.add(ear, eye, brow);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), skinMat);
    nose.scale.set(0.85, 1.0, 1.15);
    nose.position.set(0, 0.132, 0.152);
    this.headGroup.add(nose);

    this.torsoGroup.add(this.headGroup);

    // Two-Segment Articulated Arms (Shoulder -> Sleeve -> UpperArm -> Elbow -> Forearm -> Hand)
    const buildArm = (side: -1 | 1, shoulder: THREE.Group, elbow: THREE.Group): void => {
      shoulder.position.set(side * 0.215, 0.41, 0);

      const sleeveSphere = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), shirtMat);
      sleeveSphere.castShadow = true;
      const sleeveCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.14, 12), shirtMat);
      sleeveCyl.position.y = -0.065;
      sleeveCyl.castShadow = true;

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.041, 0.16, 10), skinMat);
      upperArm.position.y = -0.17;
      upperArm.castShadow = true;

      elbow.position.set(0, -0.245, 0);
      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), skinMat);
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.21, 10), skinMat);
      forearm.position.y = -0.105;
      forearm.castShadow = true;

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skinMat);
      hand.scale.set(0.75, 1.15, 0.95);
      hand.position.set(0, -0.22, 0.01);
      hand.castShadow = true;

      elbow.add(elbowJoint, forearm, hand);
      shoulder.add(sleeveSphere, sleeveCyl, upperArm, elbow);
      this.torsoGroup.add(shoulder);
    };
    buildArm(-1, this.leftShoulder, this.leftElbow);
    buildArm(1, this.rightShoulder, this.rightElbow);
    this.root.add(this.torsoGroup);

    // Two-Segment Articulated Legs (Hip -> Shorts -> Thigh -> Knee -> Calf -> Foot + Hawai Chappal)
    const buildLeg = (side: -1 | 1, hip: THREE.Group, knee: THREE.Group): void => {
      hip.position.set(side * 0.098, 0.64, 0);

      const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), this.shortsMat);
      const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.22, 12), this.shortsMat);
      shortLeg.position.y = -0.1;
      shortLeg.castShadow = true;

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 10), skinMat);
      thigh.position.y = -0.24;
      thigh.castShadow = true;

      knee.position.set(0, -0.31, 0);
      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skinMat);
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.26, 10), skinMat);
      calf.position.y = -0.13;
      calf.castShadow = true;

      // Bare foot & classic 90s blue-strap Hawai Chappal
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.048, 0.16), skinMat);
      foot.position.set(0, -0.28, 0.025);
      foot.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.02, 0.185), chappalSoleMat);
      sole.position.set(0, -0.305, 0.028);
      sole.castShadow = true;
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.008, 6, 10, Math.PI), chappalSoleMat);
      strap.position.set(0, -0.265, 0.05);
      strap.rotation.y = Math.PI * 0.5;

      knee.add(kneeJoint, calf, foot, sole, strap);
      hip.add(hipJoint, shortLeg, thigh, knee);
      this.root.add(hip);
    };
    buildLeg(-1, this.leftHip, this.leftKnee);
    buildLeg(1, this.rightHip, this.rightKnee);

    this.root.name = 'player-character';
    scene.add(this.root);

    const dustGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xd0a27a,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(dustGeo, dustMat.clone());
      m.visible = false;
      scene.add(m);
      this.dustParticles.push({ mesh: m, vel: new THREE.Vector3(), life: 0 });
    }
  }

  public setOutfitPalette(paletteIndex: number): void {
    const p = OUTFIT_PALETTES[paletteIndex % OUTFIT_PALETTES.length];
    this.shortsMat.color.setHex(p.shorts);
    this.accentMat.color.setHex(p.accent);
  }

  public update(
    dt: number,
    elapsed: number,
    speed: number,
    grounded: boolean,
    isDustySurface: boolean
  ): void {
    const moveFactor = Math.min(1, speed / 5.2);

    if (!grounded) {
      this.wasInAir = true;
      this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, -0.08, dt * 10);
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, 0, dt * 10);
      this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, 0.72, dt * 12);
      this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, -0.72, dt * 12);
      this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, -0.35, dt * 12);
      this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, -0.35, dt * 12);
      this.leftElbow.rotation.x = THREE.MathUtils.lerp(this.leftElbow.rotation.x, -0.45, dt * 10);
      this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, -0.45, dt * 10);

      this.leftHip.rotation.x = THREE.MathUtils.lerp(this.leftHip.rotation.x, -0.55, dt * 10);
      this.rightHip.rotation.x = THREE.MathUtils.lerp(this.rightHip.rotation.x, 0.25, dt * 10);
      this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, 0.85, dt * 10);
      this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, 0.32, dt * 10);
    } else {
      if (this.wasInAir) {
        this.wasInAir = false;
        if (isDustySurface) {
          this.spawnDustPuff(this.root.position, 4);
        }
      }

      if (moveFactor > 0.08) {
        this.walkPhase += dt * (7.2 + moveFactor * 5.2);
        const s = Math.sin(this.walkPhase);
        const bob = Math.abs(s) * 0.048 * moveFactor;

        this.torsoGroup.position.y = 0.7 + bob;
        this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.14 * moveFactor, dt * 10);
        this.torsoGroup.rotation.y = s * 0.09 * moveFactor;
        this.headGroup.rotation.y = -s * 0.05 * moveFactor;

        // Natural two-joint hip & knee stride
        this.leftHip.rotation.x = s * 0.68 * moveFactor;
        this.rightHip.rotation.x = -s * 0.68 * moveFactor;
        this.leftKnee.rotation.x = Math.max(0.06, -s * 0.85 + 0.18) * moveFactor;
        this.rightKnee.rotation.x = Math.max(0.06, s * 0.85 + 0.18) * moveFactor;

        // Natural two-joint arm swing with bent elbows
        this.leftShoulder.rotation.x = -s * 0.62 * moveFactor;
        this.rightShoulder.rotation.x = s * 0.62 * moveFactor;
        this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, 0.09, dt * 10);
        this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, -0.09, dt * 10);
        this.leftElbow.rotation.x = (-0.42 - Math.max(0, s) * 0.55) * moveFactor;
        this.rightElbow.rotation.x = (-0.42 - Math.max(0, -s) * 0.55) * moveFactor;

        if (isDustySurface) {
          this.dustAccum += dt * moveFactor;
          if (this.dustAccum > 0.24) {
            this.dustAccum = 0;
            this.spawnDustPuff(this.root.position, 1);
          }
        }
      } else {
        // Relaxed standing idle with subtle breathing & gentle head glance
        this.torsoGroup.position.y = 0.7 + Math.sin(elapsed * 2.1) * 0.01;
        this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.02, dt * 8);
        this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, 0, dt * 8);
        this.headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.13;

        this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, 0.04, dt * 8);
        this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, -0.04, dt * 8);
        this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, 0.06, dt * 8);
        this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, -0.06, dt * 8);
        this.leftElbow.rotation.x = THREE.MathUtils.lerp(this.leftElbow.rotation.x, -0.14, dt * 8);
        this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, -0.14, dt * 8);

        this.leftHip.rotation.x = THREE.MathUtils.lerp(this.leftHip.rotation.x, 0, dt * 10);
        this.rightHip.rotation.x = THREE.MathUtils.lerp(this.rightHip.rotation.x, 0, dt * 10);
        this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, 0.04, dt * 10);
        this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, 0.04, dt * 10);
      }
    }

    for (const p of this.dustParticles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const scale = 1 + (0.6 - p.life) * 2.1;
      p.mesh.scale.setScalar(scale);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life * 0.55);
    }
  }

  private spawnDustPuff(origin: THREE.Vector3, count: number): void {
    let spawned = 0;
    const groundY = getTerrainHeight(origin.x, origin.z);
    for (const p of this.dustParticles) {
      if (p.life > 0) continue;
      p.life = 0.42 + Math.random() * 0.2;
      p.mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.3,
        Math.max(origin.y, groundY) + 0.07,
        origin.z + (Math.random() - 0.5) * 0.3
      );
      p.vel.set((Math.random() - 0.5) * 0.6, 0.45 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6);
      p.mesh.scale.setScalar(0.8);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }
}
