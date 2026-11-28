import * as THREE from 'three';
import { getTerrainHeight, getZoneName, WORLD_RADIUS } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

const CHECKPOINTS: Array<{ x: number; z: number; label: string }> = [
  { x: 0, z: -22, label: 'Bargad Chowk' },
  { x: 18, z: 8, label: 'Dhan ke Khet' },
  { x: -16, z: -12, label: 'Kalyani Ghat' },
  { x: 4.8, z: 7.2, label: "Nana's Aangan" }
];

function buildCycleMesh(): { root: THREE.Group; frontWheel: THREE.Mesh; rearWheel: THREE.Mesh } {
  const root = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.88 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });

  const wheelGeo = new THREE.TorusGeometry(0.32, 0.045, 8, 20);
  wheelGeo.rotateY(Math.PI * 0.5);
  const frontWheel = new THREE.Mesh(wheelGeo, tyreMat);
  frontWheel.position.set(0, 0.34, 0.55);
  const rearWheel = new THREE.Mesh(wheelGeo, tyreMat);
  rearWheel.position.set(0, 0.34, -0.55);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.08, 8), frameMat);
  bar.rotation.x = Math.PI * 0.48;
  bar.position.set(0, 0.68, 0);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), frameMat);
  fork.position.set(0, 0.64, 0.48);
  fork.rotation.x = -0.22;

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), frameMat);
  handle.rotation.z = Math.PI * 0.5;
  handle.position.set(0, 0.98, 0.42);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.24), seatMat);
  seat.position.set(0, 0.82, -0.22);

  root.add(frontWheel, rearWheel, bar, fork, handle, seat);
  return { root, frontWheel, rearWheel };
}

export class AtlasCyclePlayable implements PlayableActivity {
  public readonly id = 'atlas-cycle';
  public readonly name = 'Atlas Cycle Loop';
  public readonly promptLabel = 'Ride Atlas Cycle';
  public readonly anchor = new THREE.Vector3(4.8, getTerrainHeight(4.8, 7.2), 7.2);
  public readonly triggerRadius = 2.2;
  public readonly implementedInV1 = false;

  private readonly cycle = buildCycleMesh();
  private readonly gateMesh: THREE.Mesh;
  private readonly pos = new THREE.Vector3();

  private yaw = Math.PI;
  private speed = 0;
  private gateIdx = 0;
  private lapTime = 0;

  constructor(scene: THREE.Scene) {
    const gateGeo = new THREE.TorusGeometry(1.75, 0.09, 10, 28);
    const gateMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 });
    this.gateMesh = new THREE.Mesh(gateGeo, gateMat);
    this.gateMesh.visible = false;
    this.cycle.root.visible = false;
    scene.add(this.cycle.root, this.gateMesh);
  }

  public mount(ctx: PlayableContext): void {
    this.pos.copy(this.anchor);
    this.yaw = Math.PI;
    this.speed = 0;
    this.gateIdx = 0;
    this.lapTime = 0;
    this.cycle.root.visible = true;
    this.gateMesh.visible = true;
    this.syncGateMesh();
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    ctx.audio.playCycleBell();
  }

  public update(dt: number, elapsed: number, ctx: PlayableContext): void {
    this.lapTime += dt;
    const axes = ctx.input.getMovementAxes();

    if (ctx.input.consumePress('Space')) {
      this.onActionPressed(ctx);
    }

    const accel = axes.z > 0 ? 11.0 : axes.z < 0 ? -9.5 : 0;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * dt, -3.5, 11.8);
    if (axes.z === 0) {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 1.6));
    }

    const steerFactor = Math.min(1, Math.abs(this.speed) / 2.5);
    this.yaw -= axes.x * dt * 2.1 * steerFactor;

    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;

    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > WORLD_RADIUS - 8) {
      const s = (WORLD_RADIUS - 8) / r;
      this.pos.x *= s;
      this.pos.z *= s;
      this.speed *= 0.6;
    }

    this.pos.y = getTerrainHeight(this.pos.x, this.pos.z);
    this.cycle.root.position.copy(this.pos);
    this.cycle.root.rotation.set(0, this.yaw, -axes.x * 0.16 * steerFactor);
    this.cycle.frontWheel.rotation.x += this.speed * dt * 3.1;
    this.cycle.rearWheel.rotation.x += this.speed * dt * 3.1;

    this.gateMesh.position.y = getTerrainHeight(this.gateMesh.position.x, this.gateMesh.position.z) + 1.85 + Math.sin(elapsed * 3) * 0.12;
    this.gateMesh.rotation.y += dt * 1.4;

    const target = CHECKPOINTS[this.gateIdx];
    if (Math.hypot(this.pos.x - target.x, this.pos.z - target.z) < 2.6) {
      ctx.audio.playCycleBell();
      this.gateIdx += 1;
      if (this.gateIdx >= CHECKPOINTS.length) {
        const isBest = ctx.progression.recordCycleLap(this.lapTime);
        ctx.audio.playSecretChime();
        ctx.hud.showToast(
          isBest ? `New Atlas Cycle Record: ${this.lapTime.toFixed(1)}s!` : `Village Lap: ${this.lapTime.toFixed(1)}s`,
          2500
        );
        this.gateIdx = 0;
        this.lapTime = 0;
      }
      this.syncGateMesh();
    }

    // Chase camera
    const camPos = new THREE.Vector3(
      this.pos.x - Math.sin(this.yaw) * 4.8,
      this.pos.y + 2.4,
      this.pos.z - Math.cos(this.yaw) * 4.8
    );
    ctx.camera.position.lerp(camPos, Math.min(1, dt * 8));
    ctx.camera.lookAt(this.pos.x, this.pos.y + 1.0, this.pos.z);

    ctx.hud.setZone(getZoneName(this.pos.x, this.pos.z));
    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.cycle.root.visible = false;
    this.gateMesh.visible = false;
  }

  private syncGateMesh(): void {
    const cp = CHECKPOINTS[this.gateIdx];
    this.gateMesh.position.set(cp.x, getTerrainHeight(cp.x, cp.z) + 1.85, cp.z);
  }

  private updateHUD(ctx: PlayableContext): void {
    const best = ctx.progression.getSnapshot().cycleBestSec;
    const cp = CHECKPOINTS[this.gateIdx];
    ctx.hud.showPlayableOverlay({
      title: 'Atlas Cycle — Village Checkpoint Loop',
      hint: 'W/S: Pedal & Brake · A/D: Steer · Space: Ring Bell',
      stats: `Gate ${this.gateIdx + 1}/${CHECKPOINTS.length} (${cp.label}) · ${this.lapTime.toFixed(1)}s` +
        (best > 0 ? ` · Best: ${best}s` : ''),
      actionLabel: 'Ring Bell (Space)'
    });
  }
}
