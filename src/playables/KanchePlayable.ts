import * as THREE from 'three';
import type { PBRCatalog } from '../procedural/PBRFactory';
import { getTerrainHeight } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

interface MarbleBody {
  mesh: THREE.Mesh;
  pos: THREE.Vector2;
  vel: THREE.Vector2;
  isStriker: boolean;
  knockedOut: boolean;
  active: boolean;
}

const MARBLE_RADIUS = 0.044;
const RING_RADIUS = 0.8;
const MAX_SHOTS = 6;

export function stepMarblePhysics(
  marbles: MarbleBody[],
  ringCenter: THREE.Vector2,
  ringRadius: number,
  dt: number,
  onImpact?: (speed: number) => void
): number {
  let newlyOut = 0;

  for (const m of marbles) {
    if (!m.active) continue;
    m.pos.addScaledVector(m.vel, dt);
    const speed = m.vel.length();
    if (speed > 0.001) {
      // Surface dirt drag
      const decel = Math.min(speed, (1.55 + speed * 0.45) * dt);
      m.vel.multiplyScalar(Math.max(0, (speed - decel) / speed));
    } else {
      m.vel.set(0, 0);
    }
  }

  // Pairwise elastic collisions
  for (let i = 0; i < marbles.length; i++) {
    const a = marbles[i];
    if (!a.active) continue;
    for (let j = i + 1; j < marbles.length; j++) {
      const b = marbles[j];
      if (!b.active) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.y - a.pos.y;
      const dist = Math.hypot(dx, dz);
      const minDist = MARBLE_RADIUS * 2;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.pos.x -= nx * overlap;
        a.pos.y -= nz * overlap;
        b.pos.x += nx * overlap;
        b.pos.y += nz * overlap;

        const rvx = b.vel.x - a.vel.x;
        const rvz = b.vel.y - a.vel.y;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const restitution = 0.9;
          const jImpulse = -(1 + restitution) * velAlongNormal * 0.5;
          a.vel.x -= jImpulse * nx;
          a.vel.y -= jImpulse * nz;
          b.vel.x += jImpulse * nx;
          b.vel.y += jImpulse * nz;
          if (onImpact) onImpact(Math.abs(velAlongNormal));
        }
      }
    }
  }

  // Check knocked-out target marbles leaving the ring
  for (const m of marbles) {
    if (m.isStriker || m.knockedOut || !m.active) continue;
    if (m.pos.distanceTo(ringCenter) > ringRadius + MARBLE_RADIUS * 0.6) {
      m.knockedOut = true;
      newlyOut++;
    }
  }

  return newlyOut;
}

export class KanchePlayable implements PlayableActivity {
  public readonly id = 'kanche';
  public readonly name = 'Kanche (Marbles)';
  public readonly promptLabel = 'Play Kanche (Marbles)';
  public readonly anchor = new THREE.Vector3(-3.2, getTerrainHeight(-3.2, -22.0), -22.0);
  public readonly triggerRadius = 2.6;
  public readonly implementedInV1 = true;

  private readonly pbr: PBRCatalog;
  private readonly group = new THREE.Group();
  private readonly marbles: MarbleBody[] = [];
  private readonly aimLine: THREE.Line;
  private readonly ringCenter = new THREE.Vector2(-3.2, -22.0);

  private shotsLeft = MAX_SHOTS;
  private knockedCount = 0;
  private phase: 'AIMING' | 'ROLLING' | 'ROUND_END' = 'AIMING';
  private aimAngle = 0;
  private aimPower = 0.55;
  private keyboardOscTime = 0;
  private strikerStart = new THREE.Vector2(-3.2, -20.65);

  constructor(pbr: PBRCatalog, scene: THREE.Scene) {
    this.pbr = pbr;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1)
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffe49e });
    this.aimLine = new THREE.Line(lineGeo, lineMat);
    this.aimLine.visible = false;
    this.group.add(this.aimLine);
    scene.add(this.group);
    this.spawnRoundMarbles();
  }

  public mount(ctx: PlayableContext): void {
    this.shotsLeft = MAX_SHOTS;
    this.knockedCount = 0;
    this.phase = 'AIMING';
    this.aimAngle = 0;
    this.spawnRoundMarbles();
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    if (this.phase === 'ROUND_END') {
      this.mount(ctx);
      return;
    }
    if (this.phase === 'AIMING') {
      this.fireStriker(ctx);
    }
  }

  public update(dt: number, _elapsed: number, ctx: PlayableContext): void {
    // Smooth top-down diagonal camera framing the shaded chabutra ring
    const desiredCamPos = new THREE.Vector3(this.ringCenter.x, this.anchor.y + 1.85, this.ringCenter.y + 2.45);
    ctx.camera.position.lerp(desiredCamPos, Math.min(1, dt * 6));
    ctx.camera.lookAt(this.ringCenter.x, this.anchor.y + 0.04, this.ringCenter.y - 0.15);

    if (this.phase === 'AIMING') {
      this.keyboardOscTime += dt * 2.1;
      if (ctx.input.isDown('KeyA') || ctx.input.isDown('ArrowLeft')) this.aimAngle += dt * 1.4;
      if (ctx.input.isDown('KeyD') || ctx.input.isDown('ArrowRight')) this.aimAngle -= dt * 1.4;
      this.aimAngle = THREE.MathUtils.clamp(this.aimAngle, -0.95, 0.95);

      if (ctx.input.drag.active && ctx.input.drag.totalDistance > 6) {
        const dx = ctx.input.drag.currentX - ctx.input.drag.startX;
        const dy = ctx.input.drag.currentY - ctx.input.drag.startY;
        const pull = Math.hypot(dx, dy);
        this.aimPower = THREE.MathUtils.clamp(pull / 135, 0.2, 1.0);
        // Pull-back slingshot vector: pulling down-right aims up-left
        this.aimAngle = THREE.MathUtils.clamp(Math.atan2(-dx, Math.max(20, dy)), -1.1, 1.1);
      } else {
        this.aimPower = 0.45 + 0.45 * (Math.sin(this.keyboardOscTime) * 0.5 + 0.5);
      }

      if (ctx.input.releasedDrag && ctx.input.releasedDrag.totalDistance > 14) {
        this.fireStriker(ctx);
      } else if (ctx.input.consumeJump()) {
        this.fireStriker(ctx);
      }

      this.updateAimLine();
      this.updateHUD(ctx);
    } else if (this.phase === 'ROLLING') {
      this.aimLine.visible = false;
      const subSteps = 6;
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const out = stepMarblePhysics(this.marbles, this.ringCenter, RING_RADIUS, subDt, (spd) => {
          if (spd > 0.35) ctx.audio.playMarbleClack(Math.min(1, spd / 4));
        });
        if (out > 0) {
          this.knockedCount += out;
          ctx.audio.playSecretChime();
        }
      }

      let anyMoving = false;
      for (const m of this.marbles) {
        if (!m.active) continue;
        const y = getTerrainHeight(m.pos.x, m.pos.y) + MARBLE_RADIUS;
        m.mesh.position.set(m.pos.x, y, m.pos.y);
        const speed = m.vel.length();
        if (speed > 0.04) {
          anyMoving = true;
          m.mesh.rotation.x -= (m.vel.y * dt) / MARBLE_RADIUS;
          m.mesh.rotation.z += (m.vel.x * dt) / MARBLE_RADIUS;
        }
      }

      this.updateHUD(ctx);

      if (!anyMoving) {
        if (this.knockedCount >= 7 || this.shotsLeft <= 0) {
          this.phase = 'ROUND_END';
          if (this.knockedCount >= 4) {
            ctx.progression.recordKancheWin();
            ctx.hud.showToast(`Shabaash! Won Kanche round (${this.knockedCount}/7 knocked out)!`);
          } else {
            ctx.hud.showToast(`Round finished: ${this.knockedCount}/7 knocked out.`);
          }
          this.updateHUD(ctx);
        } else {
          this.resetStriker();
          this.phase = 'AIMING';
        }
      }
    }
  }

  public unmount(_ctx: PlayableContext): void {
    this.aimLine.visible = false;
    this.spawnRoundMarbles();
  }

  private fireStriker(ctx: PlayableContext): void {
    const striker = this.marbles.find((m) => m.isStriker);
    if (!striker) return;
    const speed = 2.6 + this.aimPower * 5.6;
    striker.vel.set(-Math.sin(this.aimAngle) * speed, -Math.cos(this.aimAngle) * speed);
    this.shotsLeft -= 1;
    this.phase = 'ROLLING';
    ctx.audio.playMarbleClack(0.8);
  }

  private resetStriker(): void {
    const striker = this.marbles.find((m) => m.isStriker);
    if (!striker) return;
    striker.pos.copy(this.strikerStart);
    striker.vel.set(0, 0);
    const y = getTerrainHeight(striker.pos.x, striker.pos.y) + MARBLE_RADIUS;
    striker.mesh.position.set(striker.pos.x, y, striker.pos.y);
  }

  private updateAimLine(): void {
    const striker = this.marbles.find((m) => m.isStriker);
    if (!striker) return;
    this.aimLine.visible = true;
    const len = 0.45 + this.aimPower * 1.1;
    const positions = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
    positions.setXYZ(0, striker.mesh.position.x, striker.mesh.position.y + 0.01, striker.mesh.position.z);
    positions.setXYZ(
      1,
      striker.mesh.position.x - Math.sin(this.aimAngle) * len,
      striker.mesh.position.y + 0.01,
      striker.mesh.position.z - Math.cos(this.aimAngle) * len
    );
    positions.needsUpdate = true;
  }

  private spawnRoundMarbles(): void {
    for (const m of this.marbles) {
      this.group.remove(m.mesh);
      m.mesh.geometry.dispose();
      (m.mesh.material as THREE.Material).dispose();
    }
    this.marbles.length = 0;

    const geo = new THREE.SphereGeometry(MARBLE_RADIUS, 18, 16);
    const offsets: [number, number][] = [
      [0, 0],
      [-0.18, -0.14],
      [0.18, -0.14],
      [-0.24, 0.16],
      [0.24, 0.16],
      [0, -0.3],
      [0.02, 0.28]
    ];

    offsets.forEach(([ox, oz], i) => {
      const mat = new THREE.MeshPhysicalMaterial({
        map: this.pbr.marbleMaps[i % this.pbr.marbleMaps.length],
        roughness: 0.07,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        ior: 1.52,
        envMapIntensity: 1.4
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      const px = this.ringCenter.x + ox;
      const pz = this.ringCenter.y + oz;
      mesh.position.set(px, getTerrainHeight(px, pz) + MARBLE_RADIUS, pz);
      this.group.add(mesh);
      this.marbles.push({
        mesh,
        pos: new THREE.Vector2(px, pz),
        vel: new THREE.Vector2(),
        isStriker: false,
        knockedOut: false,
        active: true
      });
    });

    const strikerMat = new THREE.MeshPhysicalMaterial({
      map: this.pbr.marbleMaps[2],
      roughness: 0.05,
      clearcoat: 1.0,
      ior: 1.55,
      emissive: 0x3b1f05,
      emissiveIntensity: 0.25
    });
    const strikerMesh = new THREE.Mesh(geo, strikerMat);
    strikerMesh.castShadow = true;
    const sy = getTerrainHeight(this.strikerStart.x, this.strikerStart.y) + MARBLE_RADIUS;
    strikerMesh.position.set(this.strikerStart.x, sy, this.strikerStart.y);
    this.group.add(strikerMesh);
    this.marbles.push({
      mesh: strikerMesh,
      pos: this.strikerStart.clone(),
      vel: new THREE.Vector2(),
      isStriker: true,
      knockedOut: false,
      active: true
    });
  }

  private updateHUD(ctx: PlayableContext): void {
    const isRoundEnd = this.phase === 'ROUND_END';
    ctx.hud.showPlayableOverlay({
      title: 'Kanche (Marbles)',
      hint: isRoundEnd
        ? 'Round complete! Play again or press Esc to explore.'
        : 'Drag back from striker to aim & shoot (or A/D + Space)',
      stats: `Knocked Out: ${this.knockedCount}/7  ·  Shots Left: ${this.shotsLeft}`,
      showMeter: this.phase === 'AIMING',
      meterProgress: this.aimPower,
      actionLabel: isRoundEnd ? 'Play Another Round (Space)' : 'Flick Striker (Space)'
    });
  }
}
