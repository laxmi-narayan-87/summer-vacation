import * as THREE from 'three';
import type { PBRCatalog } from '../procedural/PBRFactory';
import { getTerrainHeight } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

export const DANDA_LENGTH = 0.72;

export function evaluateGilliStrike(cursorPos: number): {
  grade: 'PERFECT' | 'GOOD' | 'MISS';
  launchSpeed: number;
  pitchRad: number;
} {
  // Sweet spot centered around 0.62 .. 0.80
  if (cursorPos >= 0.62 && cursorPos <= 0.8) {
    return { grade: 'PERFECT', launchSpeed: 19.5, pitchRad: 0.56 };
  }
  if (cursorPos >= 0.45 && cursorPos <= 0.9) {
    return { grade: 'GOOD', launchSpeed: 11.5, pitchRad: 0.48 };
  }
  return { grade: 'MISS', launchSpeed: 0, pitchRad: 0 };
}

export class GilliDandaPlayable implements PlayableActivity {
  public readonly id = 'gilli-danda';
  public readonly name = 'Gilli-Danda';
  public readonly promptLabel = 'Play Gilli-Danda';
  public readonly anchor = new THREE.Vector3(6.6, getTerrainHeight(6.6, -22.5), -22.5);
  public readonly triggerRadius = 2.6;
  public readonly implementedInV1 = true;

  private readonly group = new THREE.Group();
  private readonly gilliMesh: THREE.Mesh;
  private readonly dandaPivot = new THREE.Group();
  private readonly gilliPos = new THREE.Vector3();
  private readonly gilliVel = new THREE.Vector3();

  private stage: 'READY' | 'TOSSING' | 'FLYING' | 'RESULT' = 'READY';
  private meterCursor = 0;
  private meterDir = 1;
  private lastDandaScore = 0;
  private lastGrade = '';

  constructor(pbr: PBRCatalog, scene: THREE.Scene) {
    const woodMat = new THREE.MeshStandardMaterial({
      map: pbr.wood.map,
      normalMap: pbr.wood.normalMap,
      roughness: 0.78
    });

    // Tapered wooden Gilli (two cones base-to-base + cylinder core)
    const gilliGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.16, 10);
    gilliGeo.rotateZ(Math.PI * 0.5);
    this.gilliMesh = new THREE.Mesh(gilliGeo, woodMat);
    this.gilliMesh.castShadow = true;

    // Danda stick
    const dandaGeo = new THREE.CylinderGeometry(0.022, 0.026, DANDA_LENGTH, 10);
    dandaGeo.translate(0, DANDA_LENGTH * 0.5, 0);
    const dandaMesh = new THREE.Mesh(dandaGeo, woodMat);
    dandaMesh.castShadow = true;
    this.dandaPivot.add(dandaMesh);

    this.group.add(this.gilliMesh, this.dandaPivot);
    scene.add(this.group);
    this.resetRound();
  }

  public mount(ctx: PlayableContext): void {
    this.resetRound();
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    if (this.stage === 'READY') {
      this.stage = 'TOSSING';
      this.meterCursor = 0.06;
      this.meterDir = 1;
      this.gilliVel.set(0, 4.9, 0);
      this.dandaPivot.rotation.z = -0.5;
      ctx.audio.playDandaHit(0.45);
    } else if (this.stage === 'TOSSING') {
      const hit = evaluateGilliStrike(this.meterCursor);
      this.lastGrade = hit.grade;
      this.dandaPivot.rotation.z = 1.15;

      if (hit.grade === 'MISS') {
        ctx.audio.playJump();
        this.gilliVel.set(0.8, 1.5, -0.5);
        this.stage = 'FLYING';
      } else {
        ctx.audio.playDandaHit(hit.grade === 'PERFECT' ? 1.0 : 0.7);
        const dirAngle = 0.25 + (Math.random() - 0.5) * 0.18;
        this.gilliVel.set(
          Math.cos(dirAngle) * Math.cos(hit.pitchRad) * hit.launchSpeed,
          Math.sin(hit.pitchRad) * hit.launchSpeed,
          Math.sin(dirAngle) * Math.cos(hit.pitchRad) * hit.launchSpeed
        );
        this.stage = 'FLYING';
      }
    } else if (this.stage === 'RESULT') {
      this.resetRound();
    }
    this.updateHUD(ctx);
  }

  public update(dt: number, _elapsed: number, ctx: PlayableContext): void {
    if (ctx.input.consumeJump()) {
      this.onActionPressed(ctx);
    }

    if (this.stage === 'TOSSING') {
      this.meterCursor += dt * 1.45 * this.meterDir;
      if (this.meterCursor >= 1) {
        this.meterCursor = 1;
        this.meterDir = -1;
      } else if (this.meterCursor <= 0) {
        this.meterCursor = 0;
        this.meterDir = 1;
      }

      this.gilliVel.y -= 9.8 * dt;
      this.gilliPos.addScaledVector(this.gilliVel, dt);
      this.gilliMesh.rotation.z += dt * 14;
      this.dandaPivot.rotation.z = THREE.MathUtils.lerp(this.dandaPivot.rotation.z, 0.15, dt * 8);

      const groundY = getTerrainHeight(this.gilliPos.x, this.gilliPos.z) + 0.03;
      if (this.gilliPos.y <= groundY && this.gilliVel.y < 0) {
        this.gilliPos.y = groundY;
        this.lastGrade = 'MISS';
        this.lastDandaScore = 0;
        this.stage = 'RESULT';
      }
    } else if (this.stage === 'FLYING') {
      this.gilliVel.y -= 11.5 * dt;
      this.gilliPos.addScaledVector(this.gilliVel, dt);
      this.gilliMesh.rotation.z += dt * 18;
      this.gilliMesh.rotation.y += dt * 7;

      const groundY = getTerrainHeight(this.gilliPos.x, this.gilliPos.z) + 0.03;
      if (this.gilliPos.y <= groundY) {
        this.gilliPos.y = groundY;
        if (Math.abs(this.gilliVel.y) > 1.2) {
          this.gilliVel.y = -this.gilliVel.y * 0.42;
          this.gilliVel.x *= 0.72;
          this.gilliVel.z *= 0.72;
          ctx.audio.playDandaHit(0.25);
        } else {
          this.gilliVel.y = 0;
          this.gilliVel.x *= Math.max(0, 1 - dt * 5.2);
          this.gilliVel.z *= Math.max(0, 1 - dt * 5.2);
          if (Math.hypot(this.gilliVel.x, this.gilliVel.z) < 0.15) {
            const distMeters = Math.hypot(
              this.gilliPos.x - this.anchor.x,
              this.gilliPos.z - this.anchor.z
            );
            this.lastDandaScore = Number((distMeters / DANDA_LENGTH).toFixed(1));
            const isRecord = ctx.progression.recordGilliScore(this.lastDandaScore);
            if (isRecord && this.lastDandaScore > 2) {
              ctx.audio.playSecretChime();
              ctx.hud.showToast(`New Gilli-Danda record: ${this.lastDandaScore} dandas!`);
            }
            this.stage = 'RESULT';
          }
        }
      }
    }

    this.gilliMesh.position.copy(this.gilliPos);

    // Camera framing tracks gilli smoothly when flying, or stays at guchchi pit
    const camTarget = this.stage === 'FLYING' || this.stage === 'RESULT'
      ? new THREE.Vector3(this.gilliPos.x - 1.5, this.gilliPos.y + 1.8, this.gilliPos.z + 3.4)
      : new THREE.Vector3(this.anchor.x - 1.8, this.anchor.y + 1.55, this.anchor.z + 2.8);
    ctx.camera.position.lerp(camTarget, Math.min(1, dt * 6));
    ctx.camera.lookAt(this.gilliPos.x + 0.6, this.gilliPos.y + 0.35, this.gilliPos.z);

    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.resetRound();
  }

  private resetRound(): void {
    this.stage = 'READY';
    this.lastGrade = '';
    this.gilliPos.set(this.anchor.x, this.anchor.y + 0.04, this.anchor.z);
    this.gilliVel.set(0, 0, 0);
    this.gilliMesh.position.copy(this.gilliPos);
    this.gilliMesh.rotation.set(0, 0.4, 0);

    this.dandaPivot.position.set(this.anchor.x - 0.35, this.anchor.y + 0.32, this.anchor.z + 0.25);
    this.dandaPivot.rotation.set(0.15, 0, -0.75);
  }

  private updateHUD(ctx: PlayableContext): void {
    const best = ctx.progression.getSnapshot().gilliBestDanda;
    let hint = 'Press Space or Tap button to flick the Gilli from the pit!';
    let actionLabel = 'Flick Gilli (Space)';
    if (this.stage === 'TOSSING') {
      hint = 'Strike NOW when the bar hits the green sweet spot!';
      actionLabel = 'STRIKE! (Space)';
    } else if (this.stage === 'FLYING') {
      hint = `${this.lastGrade} hit! Tracking Gilli flight…`;
      actionLabel = '';
    } else if (this.stage === 'RESULT') {
      hint = `${this.lastGrade}! Landed ${this.lastDandaScore} dandas away.`;
      actionLabel = 'Next Turn (Space)';
    }

    ctx.hud.showPlayableOverlay({
      title: 'Gilli-Danda',
      hint,
      stats: `Last: ${this.lastDandaScore} dandas  ·  Best: ${best} dandas`,
      showMeter: this.stage === 'TOSSING',
      meterProgress: this.meterCursor,
      sweetZoneStart: 0.62,
      sweetZoneWidth: 0.18,
      actionLabel: actionLabel || null
    });
  }
}
