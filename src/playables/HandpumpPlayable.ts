import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

interface WaterDrop {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export class HandpumpPlayable implements PlayableActivity {
  public readonly id = 'chabakal-handpump';
  public readonly name = 'Chabakal Handpump';
  public readonly promptLabel = 'Pump Cool Water';
  public readonly anchor = new THREE.Vector3(-6.2, getTerrainHeight(-6.2, 3.4), 3.4);
  public readonly triggerRadius = 2.2;
  public readonly implementedInV1 = false;

  private readonly group = new THREE.Group();
  private readonly handlePivot = new THREE.Group();
  private readonly drops: WaterDrop[] = [];

  private fill = 0;
  private handleAngle = 0;

  constructor(scene: THREE.Scene) {
    const dropGeo = new THREE.SphereGeometry(0.045, 6, 6);
    const dropMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.visible = false;
      this.group.add(m);
      this.drops.push({ mesh: m, vel: new THREE.Vector3(), life: 0 });
    }

    const lever = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 })
    );
    lever.rotation.z = Math.PI * 0.42;
    lever.position.set(0.28, 0, 0);
    this.handlePivot.position.set(0, 0.95, 0);
    this.handlePivot.add(lever);

    this.group.position.copy(this.anchor);
    this.group.add(this.handlePivot);
    this.group.visible = false;
    scene.add(this.group);
  }

  public mount(ctx: PlayableContext): void {
    this.fill = 0;
    this.handleAngle = 0;
    this.group.visible = true;
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    this.fill = Math.min(1, this.fill + 0.18);
    this.handleAngle = -0.55;
    ctx.audio.playWaterSplash();
    this.spawnSplash();

    if (this.fill >= 1) {
      ctx.progression.recordHandpumpCooled();
      ctx.audio.playSecretChime();
      ctx.hud.showToast('Thanda Paani! Cool-down complete & Kulfi bell rings!', 2400);
      this.fill = 0;
    }
    this.updateHUD(ctx);
  }

  public update(dt: number, _elapsed: number, ctx: PlayableContext): void {
    ctx.camera.position.lerp(
      new THREE.Vector3(this.anchor.x + 2.4, this.anchor.y + 1.5, this.anchor.z + 2.2),
      Math.min(1, dt * 7)
    );
    ctx.camera.lookAt(this.anchor.x, this.anchor.y + 0.75, this.anchor.z);

    if (ctx.input.consumePress('Space')) {
      this.onActionPressed(ctx);
    }

    this.fill = Math.max(0, this.fill - dt * 0.08);
    this.handleAngle = THREE.MathUtils.lerp(this.handleAngle, 0.18, Math.min(1, dt * 8));
    this.handlePivot.rotation.z = this.handleAngle;

    for (const d of this.drops) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vel.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.life <= 0) d.mesh.visible = false;
    }

    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.group.visible = false;
    for (const d of this.drops) d.mesh.visible = false;
  }

  private spawnSplash(): void {
    for (const d of this.drops) {
      if (d.life > 0) continue;
      d.life = 0.55 + Math.random() * 0.25;
      d.mesh.visible = true;
      d.mesh.position.set(-0.22, 0.72, 0);
      d.vel.set(-0.8 - Math.random() * 0.7, 0.6 + Math.random() * 0.9, (Math.random() - 0.5) * 0.8);
    }
  }

  private updateHUD(ctx: PlayableContext): void {
    const cooled = ctx.progression.getSnapshot().handpumpCooled;
    ctx.hud.showPlayableOverlay({
      title: 'Chabakal Handpump & Kulfi Cart',
      hint: 'Tap Space or Pump button to fill the cool-down matka',
      stats: `Matka Fill: ${Math.round(this.fill * 100)}% · Cool-downs: ${cooled}`,
      showMeter: true,
      meterProgress: this.fill,
      sweetZoneStart: 0.85,
      sweetZoneWidth: 0.15,
      actionLabel: 'Pump Water (Space)'
    });
  }
}
