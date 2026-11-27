import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';
import type { WorldHandles } from '../world/VillageArchitecture';
import type { PlayableActivity, PlayableContext } from './types';

interface FallingMango {
  group: THREE.Group;
  vel: THREE.Vector3;
  isRipe: boolean;
  settled: boolean;
}

interface PebbleProjectile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  active: boolean;
}

export class GulelMangoPlayable implements PlayableActivity {
  public readonly id = 'gulel-mango';
  public readonly name = 'Gulel & Aam Plucking';
  public readonly promptLabel = 'Aim Gulel at Mangoes';
  public readonly anchor = new THREE.Vector3(23.5, getTerrainHeight(23.5, -10.5), -10.5);
  public readonly triggerRadius = 3.0;
  public readonly implementedInV1 = true;

  private readonly world: WorldHandles;
  private readonly scene: THREE.Scene;
  private readonly gulelGroup = new THREE.Group();
  private readonly bandLine: THREE.Line;
  private readonly arcLine: THREE.Line;
  private readonly pebbles: PebbleProjectile[] = [];
  private readonly dropped: FallingMango[] = [];

  private aimYaw = -0.95;
  private aimPitch = 0.42;
  private pullTension = 0;
  private charging = false;
  private sessionScore = 0;

  constructor(world: WorldHandles, scene: THREE.Scene) {
    this.world = world;
    this.scene = scene;

    // Build visible Y-forked wooden Gulel held in bottom view
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x624024, roughness: 0.8 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.16, 8), woodMat);
    const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.14, 8), woodMat);
    forkL.position.set(-0.045, 0.12, 0);
    forkL.rotation.z = 0.48;
    const forkR = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.14, 8), woodMat);
    forkR.position.set(0.045, 0.12, 0);
    forkR.rotation.z = -0.48;
    this.gulelGroup.add(stem, forkL, forkR);

    const bandGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.075, 0.17, 0),
      new THREE.Vector3(0, 0.16, 0.04),
      new THREE.Vector3(0.075, 0.17, 0)
    ]);
    this.bandLine = new THREE.Line(bandGeo, new THREE.LineBasicMaterial({ color: 0x261d17 }));
    this.gulelGroup.add(this.bandLine);
    this.gulelGroup.visible = false;
    scene.add(this.gulelGroup);

    const arcPoints = Array.from({ length: 16 }, () => new THREE.Vector3());
    this.arcLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arcPoints),
      new THREE.LineBasicMaterial({ color: 0xffe49c, transparent: true, opacity: 0.72 })
    );
    this.arcLine.visible = false;
    scene.add(this.arcLine);

    const pebbleGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x7e766b, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(pebbleGeo, pebbleMat);
      m.visible = false;
      scene.add(m);
      this.pebbles.push({ mesh: m, vel: new THREE.Vector3(), active: false });
    }
  }

  public mount(ctx: PlayableContext): void {
    this.sessionScore = 0;
    this.pullTension = 0;
    this.charging = false;
    this.aimYaw = 1.92;
    this.aimPitch = 0.34;
    this.gulelGroup.visible = true;
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    this.pullTension = 0.85;
    this.firePebble(ctx);
  }

  public update(dt: number, elapsed: number, ctx: PlayableContext): void {
    // Aim controls via WASD/Arrows or pointer drag
    const turnSpeed = 1.25;
    if (ctx.input.isDown('KeyA') || ctx.input.isDown('ArrowLeft')) this.aimYaw += dt * turnSpeed;
    if (ctx.input.isDown('KeyD') || ctx.input.isDown('ArrowRight')) this.aimYaw -= dt * turnSpeed;
    if (ctx.input.isDown('KeyW') || ctx.input.isDown('ArrowUp')) this.aimPitch += dt * turnSpeed * 0.8;
    if (ctx.input.isDown('KeyS') || ctx.input.isDown('ArrowDown')) this.aimPitch -= dt * turnSpeed * 0.8;

    if (ctx.input.drag.active) {
      this.aimYaw -= ctx.input.lookDeltaX * 0.0045;
      this.aimPitch -= ctx.input.lookDeltaY * 0.004;
      this.charging = true;
      this.pullTension = Math.min(1, this.pullTension + dt * 1.15);
    } else if (this.charging) {
      this.firePebble(ctx);
      this.charging = false;
      this.pullTension = 0;
    }

    if (ctx.input.isDown('Space')) {
      this.charging = true;
      this.pullTension = Math.min(1, this.pullTension + dt * 1.2);
    } else if (this.charging && !ctx.input.drag.active) {
      this.firePebble(ctx);
      this.charging = false;
      this.pullTension = 0;
    }

    this.aimPitch = THREE.MathUtils.clamp(this.aimPitch, -0.05, 1.05);

    const eyePos = new THREE.Vector3(this.anchor.x, this.anchor.y + 1.45, this.anchor.z);
    const dir = this.getAimDirection();
    ctx.camera.position.lerp(eyePos, Math.min(1, dt * 10));
    ctx.camera.lookAt(eyePos.clone().add(dir));

    // Keep 3D gulel anchored in lower-front of camera view
    const camRight = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, dir).normalize();
    this.gulelGroup.position
      .copy(ctx.camera.position)
      .addScaledVector(dir, 0.55)
      .addScaledVector(camUp, -0.22);
    this.gulelGroup.lookAt(ctx.camera.position.clone().addScaledVector(dir, 2));

    const bandAttr = this.bandLine.geometry.attributes.position as THREE.BufferAttribute;
    bandAttr.setXYZ(1, 0, 0.16 - this.pullTension * 0.04, 0.03 + this.pullTension * 0.18);
    bandAttr.needsUpdate = true;

    // Update parabolic aim arc while charging
    if (this.pullTension > 0.08) {
      this.arcLine.visible = true;
      const launchVel = dir.clone().multiplyScalar(14 + this.pullTension * 16);
      const pAttr = this.arcLine.geometry.attributes.position as THREE.BufferAttribute;
      const start = ctx.camera.position.clone().addScaledVector(dir, 0.5).addScaledVector(camUp, -0.06);
      for (let i = 0; i < 16; i++) {
        const t = i * 0.055;
        pAttr.setXYZ(
          i,
          start.x + launchVel.x * t,
          start.y + launchVel.y * t - 0.5 * 9.8 * t * t,
          start.z + launchVel.z * t
        );
      }
      pAttr.needsUpdate = true;
    } else {
      this.arcLine.visible = false;
    }

    // Sway hanging orchard mangoes gently in hot loo breeze
    for (const m of this.world.mangoTargets) {
      if (!m.group.visible) continue;
      const swayX = Math.sin(elapsed * 2.1 + m.phase) * 0.08;
      const swayZ = Math.cos(elapsed * 1.7 + m.phase) * 0.06;
      m.group.position.set(m.anchorPos.x + swayX, m.anchorPos.y, m.anchorPos.z + swayZ);
    }

    // Step flying pebbles & test target hits
    for (const p of this.pebbles) {
      if (!p.active) continue;
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      if (p.mesh.position.y < getTerrainHeight(p.mesh.position.x, p.mesh.position.z)) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      for (const m of this.world.mangoTargets) {
        if (!m.group.visible) continue;
        if (p.mesh.position.distanceTo(m.group.position) < 0.34) {
          m.group.visible = false;
          p.active = false;
          p.mesh.visible = false;
          this.spawnDroppedMango(m.group.position, m.isRipe);
          const pts = m.isRipe ? 2 : 1;
          this.sessionScore += pts;
          ctx.progression.addPluckedMango(1);
          ctx.audio.playMangoThud();
          ctx.hud.showToast(m.isRipe ? 'Sweet Dussehri plucked! (+2)' : 'Tangy Kairi plucked! (+1)', 1600);
          break;
        }
      }

      if (!p.active) continue;
      for (const nest of this.world.hornetNests) {
        if (p.mesh.position.distanceTo(nest.anchorPos) < 0.42) {
          p.active = false;
          p.mesh.visible = false;
          this.sessionScore = Math.max(0, this.sessionScore - 1);
          ctx.audio.playJump();
          ctx.hud.showToast('Oops! Hit a bhirni (hornet) nest! (-1)', 1800);
          break;
        }
      }
    }

    // Step dropped mangoes bouncing on orchard floor
    for (const d of this.dropped) {
      if (d.settled) continue;
      d.vel.y -= 9.8 * dt;
      d.group.position.addScaledVector(d.vel, dt);
      const gy = getTerrainHeight(d.group.position.x, d.group.position.z) + 0.11;
      if (d.group.position.y <= gy) {
        d.group.position.y = gy;
        if (Math.abs(d.vel.y) > 1.2) {
          d.vel.y = -d.vel.y * 0.32;
          ctx.audio.playMangoThud();
        } else {
          d.settled = true;
        }
      }
    }

    // Respawn orchard fruit smoothly once all 15 are plucked
    if (this.world.mangoTargets.every((m) => !m.group.visible)) {
      this.world.mangoTargets.forEach((m) => { m.group.visible = true; });
      ctx.hud.showToast('Fresh batch of mangoes spotted higher on the branches!', 2200);
    }

    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.gulelGroup.visible = false;
    this.arcLine.visible = false;
    this.charging = false;
    this.pullTension = 0;
  }

  private getAimDirection(): THREE.Vector3 {
    const cp = Math.cos(this.aimPitch);
    return new THREE.Vector3(
      Math.sin(this.aimYaw) * cp,
      Math.sin(this.aimPitch),
      Math.cos(this.aimYaw) * cp
    ).normalize();
  }

  private firePebble(ctx: PlayableContext): void {
    const slot = this.pebbles.find((p) => !p.active) ?? this.pebbles[0];
    const dir = this.getAimDirection();
    slot.mesh.position.copy(ctx.camera.position).addScaledVector(dir, 0.5);
    slot.vel.copy(dir).multiplyScalar(14 + Math.max(0.35, this.pullTension) * 16);
    slot.active = true;
    slot.mesh.visible = true;
    ctx.audio.playGulelTwang();
  }

  private spawnDroppedMango(pos: THREE.Vector3, isRipe: boolean): void {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: isRipe ? 0xeba126 : 0x6ba836,
      roughness: 0.42
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), mat);
    m.scale.set(0.85, 1.25, 0.85);
    m.castShadow = true;
    g.add(m);
    g.position.copy(pos);
    this.scene.add(g);
    this.dropped.push({
      group: g,
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, -0.8, (Math.random() - 0.5) * 1.2),
      isRipe,
      settled: false
    });
  }

  private updateHUD(ctx: PlayableContext): void {
    const total = ctx.progression.getSnapshot().mangoesPlucked;
    ctx.hud.showPlayableOverlay({
      title: 'Gulel & Aam Plucking',
      hint: 'Drag/Hold Space to stretch Gulel, aim at green Kairi & yellow mangoes (avoid nests!)',
      stats: `Session: ${this.sessionScore} pts  ·  Total Plucked: ${total}`,
      showMeter: true,
      meterProgress: this.pullTension,
      actionLabel: 'Quick Snap Shot (Space)',
      showCrosshair: true
    });
  }
}
