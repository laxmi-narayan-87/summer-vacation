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
  { name: 'School Slate Blue', shorts: 0x446688, accent: 0xe28a46, cssHex: '#446688' },
  { name: 'Jamun Mauve', shorts: 0x7c536d, accent: 0xe6b55c, cssHex: '#7c536d' },
  { name: 'Khaki Safari', shorts: 0x8f744c, accent: 0xc24c2c, cssHex: '#8f744c' }
];

/**
 * Articulated 90s Indian village kid avatar with procedural IK/FK gait,
 * airborne pose, outfit swatch customization, and dust-puff footstep VFX.
 */
export class PlayerCharacter {
  public readonly root = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();

  private readonly shortsMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;

  // Footstep dust particles
  private readonly dustParticles: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
  }[] = [];
  private dustAccum = 0;

  private walkPhase = 0;
  private wasInAir = false;

  constructor(scene: THREE.Scene) {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x8c593c, roughness: 0.72, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.88 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd6, roughness: 0.84 });
    this.shortsMat = new THREE.MeshStandardMaterial({ color: OUTFIT_PALETTES[0].shorts, roughness: 0.86 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: OUTFIT_PALETTES[0].accent, roughness: 0.78 });
    const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4e3627, roughness: 0.9 });

    // Hips / Shorts base
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), this.shortsMat);
    hips.position.y = 0.64;
    hips.castShadow = true;
    this.root.add(hips);

    // Torso (cotton half-sleeve summer tee with softly rounded shoulders)
    this.torsoGroup.position.set(0, 0.74, 0);
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.17, 0.44, 12), shirtMat);
    chest.scale.set(1.08, 1, 0.68);
    chest.position.y = 0.22;
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    // Collar trim & pocket stripe
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.02), this.accentMat);
    pocket.position.set(0.08, 0.28, 0.125);
    this.torsoGroup.add(pocket);

    // Head + messy 90s hair + solid domed cotton sun cap
    this.headGroup.position.set(0, 0.48, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), skinMat);
    head.position.y = 0.15;
    head.castShadow = true;
    this.headGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.171, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    hair.position.set(0, 0.16, -0.01);
    hair.rotation.x = -0.22;
    hair.castShadow = true;
    this.headGroup.add(hair);

    // Solid domed summer cap sitting cleanly above the hairline
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      shirtMat
    );
    capCrown.position.set(0, 0.2, 0);
    capCrown.castShadow = true;
    const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.181, 0.183, 0.028, 16), this.accentMat);
    capBand.position.set(0, 0.205, 0);
    const capVisor = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.195, 0.018, 12, 1, false, -0.9, 1.8), this.accentMat);
    capVisor.position.set(0, 0.195, 0.075);
    capVisor.rotation.x = 0.12;
    this.headGroup.add(capCrown, capBand, capVisor);

    this.torsoGroup.add(this.headGroup);

    // Arms with spherical shoulder joints so swinging hides cylinder seams
    const buildArm = (side: -1 | 1, group: THREE.Group): void => {
      group.position.set(side * 0.215, 0.39, 0);
      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), shirtMat);
      shoulderCap.castShadow = true;
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.15, 10), shirtMat);
      sleeve.position.y = -0.07;
      sleeve.castShadow = true;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.33, 10), skinMat);
      forearm.position.y = -0.27;
      forearm.castShadow = true;
      group.add(shoulderCap, sleeve, forearm);
      this.torsoGroup.add(group);
    };
    buildArm(-1, this.leftArm);
    buildArm(1, this.rightArm);
    this.root.add(this.torsoGroup);

    // Legs
    const buildLeg = (side: -1 | 1, group: THREE.Group): void => {
      group.position.set(side * 0.1, 0.56, 0);
      const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.07, 0.2, 10), this.shortsMat);
      shortLeg.position.y = -0.08;
      shortLeg.castShadow = true;
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.042, 0.34, 10), skinMat);
      calf.position.y = -0.32;
      calf.castShadow = true;
      const chappal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.19), sandalMat);
      chappal.position.set(0, -0.51, 0.03);
      chappal.castShadow = true;
      group.add(shortLeg, calf, chappal);
      this.root.add(group);
    };
    buildLeg(-1, this.leftLeg);
    buildLeg(1, this.rightLeg);

    this.root.name = 'player-character';
    scene.add(this.root);

    // Pre-allocate small dust puff pool for running/landing on kuchcha paths
    const dustGeo = new THREE.SphereGeometry(0.09, 6, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xe3c396,
      transparent: true,
      opacity: 0.45,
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
      // Joyful Summer Afternoon mid-air pose: arms spread out, knees slightly tucked
      this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, -0.1, dt * 10);
      this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, 0.85, dt * 12);
      this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.85, dt * 12);
      this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, -0.35, dt * 12);
      this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, -0.35, dt * 12);
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0.42, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, -0.32, dt * 10);
    } else {
      if (this.wasInAir) {
        this.wasInAir = false;
        if (isDustySurface) {
          this.spawnDustPuff(this.root.position, 4);
        }
      }

      if (moveFactor > 0.08) {
        this.walkPhase += dt * (7.5 + moveFactor * 5.2);
        const swing = Math.sin(this.walkPhase) * 0.72 * moveFactor;
        const bob = Math.abs(Math.sin(this.walkPhase)) * 0.055 * moveFactor;

        this.torsoGroup.position.y = 0.74 + bob;
        this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.14 * moveFactor, dt * 10);
        this.headGroup.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.05;

        this.leftLeg.rotation.x = swing;
        this.rightLeg.rotation.x = -swing;
        this.leftArm.rotation.x = -swing * 0.85;
        this.rightArm.rotation.x = swing * 0.85;
        this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, 0.12, dt * 10);
        this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.12, dt * 10);

        if (isDustySurface) {
          this.dustAccum += dt * moveFactor;
          if (this.dustAccum > 0.22) {
            this.dustAccum = 0;
            this.spawnDustPuff(this.root.position, 1);
          }
        }
      } else {
        // Relaxed summer afternoon idle breathing & slight look-around
        this.torsoGroup.position.y = 0.74 + Math.sin(elapsed * 2.1) * 0.012;
        this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0, dt * 8);
        this.headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.14;
        this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, 0.04, dt * 8);
        this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, -0.04, dt * 8);
        this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, 0.08, dt * 8);
        this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.08, dt * 8);
        this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
        this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
      }
    }

    // Update dust particles
    for (const p of this.dustParticles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const scale = 1 + (0.6 - p.life) * 2.4;
      p.mesh.scale.setScalar(scale);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life * 0.65);
    }
  }

  private spawnDustPuff(origin: THREE.Vector3, count: number): void {
    let spawned = 0;
    const groundY = getTerrainHeight(origin.x, origin.z);
    for (const p of this.dustParticles) {
      if (p.life > 0) continue;
      p.life = 0.45 + Math.random() * 0.2;
      p.mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.3,
        Math.max(origin.y, groundY) + 0.08,
        origin.z + (Math.random() - 0.5) * 0.3
      );
      p.vel.set((Math.random() - 0.5) * 0.7, 0.55 + Math.random() * 0.45, (Math.random() - 0.5) * 0.7);
      p.mesh.scale.setScalar(0.8);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }
}
