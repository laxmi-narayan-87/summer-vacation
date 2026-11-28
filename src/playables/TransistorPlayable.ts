import * as THREE from 'three';
import { getTerrainHeight } from '../world/Terrain';
import type { PlayableActivity, PlayableContext } from './types';

const TARGET_STATIONS = [
  { freq: 0.34, label: '94.8 MHz — Vividh Bharati' },
  { freq: 0.72, label: '102.4 MHz — Doordarshan Chitrahaar' }
];

export class TransistorPlayable implements PlayableActivity {
  public readonly id = 'transistor-90s';
  public readonly name = '90s Transistor & TV Antenna';
  public readonly promptLabel = 'Tune 90s Radio';
  public readonly anchor = new THREE.Vector3(2.8, getTerrainHeight(2.8, 9.55) + 0.5, 9.55);
  public readonly triggerRadius = 2.0;
  public readonly implementedInV1 = false;

  private readonly group = new THREE.Group();
  private readonly needle: THREE.Mesh;
  private dial = 0.15;
  private audioCooldown = 0;

  constructor(scene: THREE.Scene) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 })
    );
    const dialFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    dialFace.position.set(0, 0.04, 0.072);

    this.needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.075, 0.01),
      new THREE.MeshBasicMaterial({ color: 0xdc2626 })
    );
    this.needle.position.set(0, 0.04, 0.078);

    this.group.position.set(this.anchor.x, this.anchor.y + 0.45, this.anchor.z);
    this.group.add(body, dialFace, this.needle);
    this.group.visible = false;
    scene.add(this.group);
  }

  public mount(ctx: PlayableContext): void {
    this.group.visible = true;
    this.audioCooldown = 0;
    this.updateHUD(ctx);
  }

  public onActionPressed(ctx: PlayableContext): void {
    // Jump toward nearest target station slightly
    this.dial = (this.dial + 0.12) % 1;
    ctx.audio.playRadioTune(this.findStation() !== null);
  }

  public update(dt: number, _elapsed: number, ctx: PlayableContext): void {
    ctx.camera.position.lerp(
      new THREE.Vector3(this.anchor.x + 0.35, this.anchor.y + 0.85, this.anchor.z + 1.25),
      Math.min(1, dt * 8)
    );
    ctx.camera.lookAt(this.group.position);

    const axes = ctx.input.getMovementAxes();
    const prevDial = this.dial;
    this.dial = THREE.MathUtils.clamp(this.dial + axes.x * dt * 0.32, 0, 1);

    if (ctx.input.consumePress('Space')) {
      this.onActionPressed(ctx);
    }

    this.needle.position.x = (this.dial - 0.5) * 0.28;

    const station = this.findStation();
    this.audioCooldown -= dt;
    if (Math.abs(this.dial - prevDial) > 0.002 && this.audioCooldown <= 0) {
      ctx.audio.playRadioTune(station !== null);
      this.audioCooldown = 0.18;
    }

    if (station && ctx.progression.markRadioTuned()) {
      ctx.audio.playSecretChime();
      ctx.hud.showToast(`Locked onto ${station.label}!`, 2400);
    }

    this.updateHUD(ctx);
  }

  public unmount(_ctx: PlayableContext): void {
    this.group.visible = false;
  }

  private findStation(): { freq: number; label: string } | null {
    for (const s of TARGET_STATIONS) {
      if (Math.abs(this.dial - s.freq) < 0.04) return s;
    }
    return null;
  }

  private updateHUD(ctx: PlayableContext): void {
    const station = this.findStation();
    const mhz = (88 + this.dial * 20).toFixed(1);
    ctx.hud.showPlayableOverlay({
      title: '90s Transistor & TV Antenna',
      hint: 'A/D: Sweep FM Dial · Lock onto Vividh Bharati (94.8) or Chitrahaar (102.4)',
      stats: `${mhz} MHz · ${station ? station.label : 'Static… keep tuning'}`,
      showMeter: true,
      meterProgress: this.dial,
      sweetZoneStart: 0.3,
      sweetZoneWidth: 0.08,
      actionLabel: 'Nudge Dial (Space)'
    });
  }
}
