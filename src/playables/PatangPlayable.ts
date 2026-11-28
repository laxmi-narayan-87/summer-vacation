import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

export function evaluatePatangPench(
  tension: number,
  aligned: boolean
): 'CUT_RIVAL' | 'SNAP_PLAYER' | 'HOLD' {
  if (tension >= 0.94) return 'SNAP_PLAYER';
  if (aligned && tension >= 0.55 && tension <= 0.85) return 'CUT_RIVAL';
  return 'HOLD';
}

function makeKiteMesh(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.PlaneGeometry(0.65, 0.65);
  bodyGeo.rotateZ(Math.PI * 0.25);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    roughness: 0.6
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  const tailGeo = new THREE.ConeGeometry(0.1, 0.28, 3);
  const tail = new THREE.Mesh(tailGeo, bodyMat);
  tail.position.y = -0.52;
  g.add(body, tail);
  return g;
}

export class PatangPlayable implements PlayableActivity {
  public readonly id = 'patang';
  public readonly name = 'Patang (Kite Duel)';
  public readonly promptLabel = 'Fly Patang';
  public readonly anchor = new THREE.Vector3(6.9, getTerrainHeight(6.9, 10.2) + 0.5, 10.2);
  public readonly triggerRadius = 2.3;
  public readonly implementedInV1 = false;

  private readonly group = new THREE.Group();
  private readonly playerKite = makeKiteMesh(0xf97316);
  private readonly rivalKite = makeKiteMesh(0x22d3ee);
  private readonly playerLine: THREE.Line;
  private readonly rivalLine: THREE.Line;

  private playerX = 0;
  private rivalX = 1.6;
  private rivalDir = -1;
  private tension = 0.35;
  private roundState: 'DUEL' | 'WON' | 'SNAPPED' = 'DUEL';
  private resetTimer = 0;

  constructor(scene: THREE.Scene) {
    const lineMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.75 });
    const pGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 8, -10)]);
    const rGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(2, 0, 0), new THREE.Vector3(1, 8.2, -10.5)]);
    this.playerLine = new THREE.Line(pGeo, lineMat);
    this.rivalLine = new THREE.Line(rGeo, lineMat);

    this.group.position.copy(this.anchor);
    this.group.add(this.playerKite, this.rivalKite, this.playerLine, this.rivalLine);
    this.group.visible = false;
    scene.add(this.group);
  }

  public mount(ctx: PlayableContext): void {
    this.group.visible = true;
    this.resetRound();
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    if (this.roundState !== 'DUEL') {
      this.resetRound();
      this.updateHUD(ctx);
      return;
    }
    // Kheench (pull): spike tension into the sweet-spot
    this.tension = Math.min(1, this.tension + 0.16);
    ctx.audio.playGulelTwang();
  }

  public update(dt: number, elapsed: number, ctx: PlayableContext): void {
    const camTarget = new THREE.Vector3(
      this.anchor.x + this.playerX * 0.35,
      this.anchor.y + 6.8,
      this.anchor.z - 8.5
    );
    ctx.camera.position.lerp(
      new THREE.Vector3(this.anchor.x, this.anchor.y + 1.8, this.anchor.z + 2.4),
      Math.min(1, dt * 6)
    );
    ctx.camera.lookAt(camTarget);

    if (this.roundState !== 'DUEL') {
      this.resetTimer -= dt;
      if (this.roundState === 'WON') {
        this.rivalKite.position.y -= dt * 2.5;
        this.rivalKite.rotation.z += dt * 4;
      } else {
        this.playerKite.position.y -= dt * 2.5;
        this.playerKite.rotation.z += dt * 4;
      }
      if (this.resetTimer <= 0) this.resetRound();
      this.updateHUD(ctx);
      return;
    }

    const axes = ctx.input.getMovementAxes();
    this.playerX = THREE.MathUtils.clamp(this.playerX + axes.x * dt * 4.2, -3.5, 3.5);

    if (ctx.input.consumePress('Space')) {
      this.onActionPressed(ctx);
    }

    // Dheel: natural tension decay
    this.tension = Math.max(0.15, this.tension - dt * 0.24);

    // Rival AI kite sweeps across sky
    this.rivalX += this.rivalDir * dt * 1.8;
    if (this.rivalX > 3.2 || this.rivalX < -3.2) {
      this.rivalDir *= -1;
      this.rivalX = THREE.MathUtils.clamp(this.rivalX, -3.2, 3.2);
    }

    const pPos = new THREE.Vector3(this.playerX, 7.2 + Math.sin(elapsed * 2.6) * 0.35, -9.5);
    const rPos = new THREE.Vector3(this.rivalX, 7.35 + Math.cos(elapsed * 2.2) * 0.35, -9.7);
    this.playerKite.position.copy(pPos);
    this.playerKite.rotation.z = -axes.x * 0.35 + Math.sin(elapsed * 3) * 0.08;
    this.rivalKite.position.copy(rPos);
    this.rivalKite.rotation.z = this.rivalDir * 0.25 + Math.cos(elapsed * 2.8) * 0.08;

    this.updateLine(this.playerLine, new THREE.Vector3(0, 0.4, 0), pPos);
    this.updateLine(this.rivalLine, new THREE.Vector3(2.4, 0.2, -1), rPos);

    const aligned = Math.abs(this.playerX - this.rivalX) < 0.72;
    const outcome = evaluatePatangPench(this.tension, aligned);
    if (outcome === 'CUT_RIVAL') {
      this.roundState = 'WON';
      this.resetTimer = 2.0;
      ctx.audio.playSecretChime();
      ctx.progression.recordKiteCut();
      ctx.hud.showToast('Kai Po Che! Rival patang cut!', 2200);
    } else if (outcome === 'SNAP_PLAYER') {
      this.roundState = 'SNAPPED';
      this.resetTimer = 2.0;
      ctx.audio.playKiteSnap();
      ctx.hud.showToast('Manjha snapped! Ease off on Space.', 2000);
    }

    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.group.visible = false;
  }

  private resetRound(): void {
    this.roundState = 'DUEL';
    this.playerX = -1.2;
    this.rivalX = 1.6;
    this.tension = 0.35;
    this.playerKite.position.set(this.playerX, 7.2, -9.5);
    this.rivalKite.position.set(this.rivalX, 7.35, -9.7);
    this.playerKite.rotation.set(0, 0, 0);
    this.rivalKite.rotation.set(0, 0, 0);
  }

  private updateLine(line: THREE.Line, start: THREE.Vector3, end: THREE.Vector3): void {
    const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setXYZ(0, start.x, start.y, start.z);
    posAttr.setXYZ(1, end.x, end.y, end.z);
    posAttr.needsUpdate = true;
  }

  private updateHUD(ctx: PlayableContext): void {
    const cuts = ctx.progression.getSnapshot().kitesCut;
    const aligned = Math.abs(this.playerX - this.rivalX) < 0.72;
    const status =
      this.roundState === 'WON'
        ? 'KAI PO CHE!'
        : this.roundState === 'SNAPPED'
          ? 'SNAPPED!'
          : aligned
            ? 'PENCH! Pull in green zone'
            : 'Align kites with A / D';
    ctx.hud.showPlayableOverlay({
      title: 'Patang — Pench Duel',
      hint: 'A/D: Steer kite · Space: Kheench (Pull) · Keep tension in green zone during Pench',
      stats: `${status} · Kites Cut: ${cuts}`,
      showMeter: true,
      meterProgress: this.tension,
      sweetZoneStart: 0.55,
      sweetZoneWidth: 0.3,
      actionLabel: 'Kheench / Pull (Space)'
    });
  }
}
