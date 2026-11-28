import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { AmbientLife } from '../entities/AmbientLife';
import { OUTFIT_PALETTES, PlayerCharacter } from '../entities/PlayerCharacter';
import { BVHCollider } from '../physics/BVHCollider';
import { AtlasCyclePlayable } from '../playables/AtlasCyclePlayable';
import { GilliDandaPlayable } from '../playables/GilliDandaPlayable';
import { GulelMangoPlayable } from '../playables/GulelMangoPlayable';
import { HandpumpPlayable } from '../playables/HandpumpPlayable';
import { KanchePlayable } from '../playables/KanchePlayable';
import { PatangPlayable } from '../playables/PatangPlayable';
import { PlayableManager } from '../playables/PlayableManager';
import { TransistorPlayable } from '../playables/TransistorPlayable';
import type { PlayableContext } from '../playables/types';
import { createProceduralPBRCatalog, type PBRCatalog } from '../procedural/PBRFactory';
import { createSkyAndLighting, type SkyLightingRig } from '../procedural/SkyAndLighting';
import { ProgressionStore } from '../state/ProgressionStore';
import { HUD } from '../ui/HUD';
import { createTerrainMesh, getSurfaceType, getTerrainHeight, getZoneName, WATER_LEVEL, WORLD_RADIUS } from '../world/Terrain';
import { buildVillageWorld, type WorldHandles } from '../world/VillageArchitecture';
import { InputManager } from './InputManager';
import { RenderPipeline } from './RenderPipeline';

const FIXED_DT = 1 / 60;
const PLAYER_RADIUS = 0.32;
const PLAYER_HEIGHT = 1.38;

function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export class GameApp {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: RenderPipeline;
  private readonly input: InputManager;
  private readonly audio = new AudioEngine();
  private readonly progression = new ProgressionStore();
  private readonly playableManager = new PlayableManager();
  private readonly hud: HUD;

  private pbr: PBRCatalog | null = null;
  private skyRig: SkyLightingRig | null = null;
  private world: WorldHandles | null = null;
  private bvhCollider: BVHCollider | null = null;
  private player: PlayerCharacter | null = null;
  private ambientLife: AmbientLife | null = null;

  private readonly playerPos = new THREE.Vector3(0, getTerrainHeight(0, 2.0) + 0.05, 2.0);
  private readonly playerVel = new THREE.Vector3();
  private playerYaw = Math.PI;
  private grounded = true;

  private camYaw = Math.PI;
  private camPitch = 0.32;
  private readonly camFocus = new THREE.Vector3();

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private elapsed = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      400
    );
    this.pipeline = new RenderPipeline(canvas, this.scene, this.camera);
    this.input = new InputManager(canvas);

    this.hud = new HUD({
      onToggleSound: () => {
        const nextMuted = !this.audio.isMuted();
        this.audio.setMuted(nextMuted);
        this.progression.setMuted(nextMuted);
      },
      onCycleColor: () => {
        const snap = this.progression.getSnapshot();
        const next = (snap.outfitColorIndex + 1) % OUTFIT_PALETTES.length;
        this.progression.setOutfitColorIndex(next);
        this.player?.setOutfitPalette(next);
        this.hud.showToast(`Outfit: ${OUTFIT_PALETTES[next].name}`, 1400);
      },
      onToggleQuality: () => {
        const next = this.pipeline.getQuality() === 'high' ? 'balanced' : 'high';
        this.pipeline.setQuality(next);
        this.world?.setGrassDensity(next === 'high');
        this.hud.setQuality(next);
        this.hud.showToast(`Graphics: ${next === 'high' ? 'High PBR + Bloom' : 'Balanced 60 FPS'}`, 1400);
      },
      onInteract: () => this.tryInteract(),
      onExitPlayable: () => this.playableManager.exitActive(this.createPlayableContext()),
      onPlayableAction: () => this.playableManager.triggerActiveAction(this.createPlayableContext()),
      onTouchJump: () => this.input.triggerVirtualJump()
    });

    this.progression.subscribe((snap) => this.hud.syncProgress(snap));
    window.addEventListener('resize', this.onResize);
  }

  public async start(): Promise<void> {
    this.pbr = await createProceduralPBRCatalog((pct, label) => {
      this.hud.setLoadingProgress(pct * 0.9, label);
    });
    if (this.disposed) return;

    this.hud.setLoadingProgress(0.94, 'Igniting golden 4:30 PM sunlight…');
    this.skyRig = createSkyAndLighting(this.scene, this.pipeline.renderer);

    const terrainMesh = createTerrainMesh(this.pbr);
    this.scene.add(terrainMesh);

    const snap = this.progression.getSnapshot();
    const foundSet = new Set(snap.secretsFound);
    this.world = buildVillageWorld(this.scene, this.pbr, foundSet);

    this.hud.setLoadingProgress(0.98, 'Indexing village BVH colliders…');
    this.bvhCollider = new BVHCollider([terrainMesh.geometry, ...this.world.colliderGeometries]);

    this.player = new PlayerCharacter(this.scene);
    this.player.setOutfitPalette(snap.outfitColorIndex);
    this.player.root.position.copy(this.playerPos);
    this.player.root.rotation.y = this.playerYaw;

    this.ambientLife = new AmbientLife(this.scene);

    // Register v1 & v2 playables
    this.playableManager.registerActivity(new KanchePlayable(this.pbr, this.scene));
    this.playableManager.registerActivity(new GilliDandaPlayable(this.pbr, this.scene));
    this.playableManager.registerActivity(new GulelMangoPlayable(this.world, this.scene));
    this.playableManager.registerActivity(new PatangPlayable(this.scene));
    this.playableManager.registerActivity(new AtlasCyclePlayable(this.scene));
    this.playableManager.registerActivity(new HandpumpPlayable(this.scene));
    this.playableManager.registerActivity(new TransistorPlayable(this.scene));
    for (const anchor of this.world.futureAnchors) {
      this.playableManager.registerFutureAnchor(anchor);
    }

    this.camFocus.copy(this.playerPos).add(new THREE.Vector3(0, 1.2, 0));
    this.updateFollowCamera(1);

    this.hud.setLoadingProgress(1.0, 'Welcome to summer vacation!');
    this.hud.revealScene();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.input.dispose();
    this.audio.dispose();
    this.bvhCollider?.dispose();
    this.world?.dispose();
    this.skyRig?.dispose();
    this.pbr?.dispose();
    this.pipeline.dispose();
  }

  private readonly onResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pipeline.resize(w, h);
  };

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.0001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += rawDt;

    if (this.input.consumePress('KeyM')) {
      const nextMuted = !this.audio.isMuted();
      this.audio.setMuted(nextMuted);
      this.progression.setMuted(nextMuted);
    }

    const ctx = this.createPlayableContext();

    if (this.playableManager.getMode() === 'PLAYABLE_ACTIVE') {
      if (this.input.consumePress('Escape')) {
        this.playableManager.exitActive(ctx);
      } else {
        this.playableManager.update(rawDt, this.elapsed, ctx);
      }
      const activeId = this.playableManager.getActiveActivity()?.id;
      if (this.player) this.player.root.visible = activeId !== 'gulel-mango' && activeId !== 'atlas-cycle';
    } else {
      if (this.player) this.player.root.visible = true;
      this.accumulator += rawDt;
      while (this.accumulator >= FIXED_DT) {
        this.stepExploration(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }

      this.updateFollowCamera(rawDt);
      this.checkSecretsAndPrompts(ctx);

      if (this.input.consumePress('KeyE')) {
        this.tryInteract();
      }
    }

    this.world?.update(this.elapsed);
    this.ambientLife?.update(rawDt, this.elapsed);

    const nearOrchard = this.playerPos.x > 14 ? 1 : 0.45;
    const nearPond = Math.hypot(this.playerPos.x + 26, this.playerPos.z + 16) < 18;
    this.audio.update(rawDt, nearOrchard, nearPond);
    this.skyRig?.update(this.elapsed, this.playerPos);

    this.pipeline.render(this.elapsed);
    this.input.endFrame();
  };

  private stepExploration(dt: number): void {
    if (!this.bvhCollider || !this.player) return;

    // Orbit camera via pointer drag
    if (this.input.drag.active) {
      this.camYaw -= this.input.lookDeltaX * 0.0055;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + this.input.lookDeltaY * 0.0032, 0.14, 0.72);
    }

    const axes = this.input.getMovementAxes();
    const fwdX = Math.sin(this.camYaw);
    const fwdZ = Math.cos(this.camYaw);
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);

    const moveX = fwdX * axes.z + rightX * axes.x;
    const moveZ = fwdZ * axes.z + rightZ * axes.x;
    const moveMag = Math.hypot(moveX, moveZ);

    const runSpeed = 5.4;
    if (moveMag > 0.05) {
      const dirX = moveX / moveMag;
      const dirZ = moveZ / moveMag;
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, dirX * runSpeed, dt * 10);
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, dirZ * runSpeed, dt * 10);

      const targetYaw = Math.atan2(dirX, dirZ);
      this.playerYaw += shortestAngleDelta(this.playerYaw, targetYaw) * Math.min(1, dt * 12);

      // Gentle camera auto-follow when steering with keyboard A/D
      if (!this.input.drag.active && Math.abs(axes.x) > 0.1) {
        this.camYaw -= axes.x * dt * 0.65;
      }
    } else {
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, 0, dt * 12);
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, 0, dt * 12);
    }

    if (this.grounded && this.input.consumeJump()) {
      this.playerVel.y = 6.2;
      this.grounded = false;
      this.audio.playJump();
    }

    this.playerVel.y -= 17.5 * dt;

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Keep within village valley perimeter & shallow pond wading rim
    const r = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (r > WORLD_RADIUS - 6) {
      const s = (WORLD_RADIUS - 6) / r;
      this.playerPos.x *= s;
      this.playerPos.z *= s;
    }

    this.grounded = this.bvhCollider.resolveCapsule(
      this.playerPos,
      PLAYER_RADIUS,
      PLAYER_HEIGHT,
      this.playerVel.y
    );

    if (this.grounded && this.playerVel.y < 0) {
      this.playerVel.y = 0;
    }

    // Prevent wading into deep Talab center
    const groundAtFoot = getTerrainHeight(this.playerPos.x, this.playerPos.z);
    if (groundAtFoot < WATER_LEVEL - 0.18) {
      const pondCenter = new THREE.Vector2(-26, -16);
      const outDir = new THREE.Vector2(this.playerPos.x, this.playerPos.z).sub(pondCenter).normalize();
      this.playerPos.x += outDir.x * dt * 4.5;
      this.playerPos.z += outDir.y * dt * 4.5;
    }

    this.player.root.position.copy(this.playerPos);
    this.player.root.rotation.y = this.playerYaw;

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const surface = getSurfaceType(this.playerPos.x, this.playerPos.z);
    if (this.grounded && horizSpeed > 1.4) {
      this.audio.playFootstep(surface);
    }

    this.player.update(dt, this.elapsed, horizSpeed, this.grounded, surface === 'dust');
    this.hud.setZone(getZoneName(this.playerPos.x, this.playerPos.z));
  }

  private updateFollowCamera(dt: number): void {
    const targetLook = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.15, this.playerPos.z);
    this.camFocus.lerp(targetLook, Math.min(1, dt * 11));

    const dist = 5.1;
    const horizDist = Math.cos(this.camPitch) * dist;
    const height = Math.sin(this.camPitch) * dist + 0.45;
    const desiredCamPos = new THREE.Vector3(
      this.camFocus.x - Math.sin(this.camYaw) * horizDist,
      this.camFocus.y + height,
      this.camFocus.z - Math.cos(this.camYaw) * horizDist
    );

    // Keep camera smoothly above terrain and pull forward if occluded by walls/pillars
    const camGround = getTerrainHeight(desiredCamPos.x, desiredCamPos.z) + 0.55;
    if (desiredCamPos.y < camGround) desiredCamPos.y = camGround;

    if (this.bvhCollider) {
      const hitDist = this.bvhCollider.raycastSegment(this.camFocus, desiredCamPos);
      if (hitDist !== null && hitDist > 0.6) {
        const pullDir = new THREE.Vector3().subVectors(desiredCamPos, this.camFocus).normalize();
        desiredCamPos.copy(this.camFocus).addScaledVector(pullDir, Math.max(0.9, hitDist - 0.35));
      }
    }

    this.camera.position.lerp(desiredCamPos, Math.min(1, dt * 10));
    this.camera.lookAt(this.camFocus);
  }

  private checkSecretsAndPrompts(ctx: PlayableContext): void {
    if (this.world) {
      for (const secret of this.world.secrets) {
        if (secret.collected) continue;
        const dist = this.playerPos.distanceTo(secret.position);
        if (dist < 1.55) {
          secret.collected = true;
          secret.mesh.visible = false;
          this.progression.markSecretFound(secret.id);
          this.audio.playSecretChime();
          const count = this.progression.getSnapshot().secretsFound.length;
          this.hud.showToast(`Found Secret (${count}/5): ${secret.title} — ${secret.hint}`, 3600);
        }
      }
    }

    const nearby = this.playableManager.findNearbyInteractable(this.playerPos, ctx);
    this.hud.setInteractPrompt(nearby ? nearby.label : null);
  }

  private tryInteract(): void {
    const ctx = this.createPlayableContext();
    const nearby = this.playableManager.findNearbyInteractable(this.playerPos, ctx);
    if (nearby) {
      nearby.trigger();
    }
  }

  private createPlayableContext(): PlayableContext {
    return {
      scene: this.scene,
      camera: this.camera,
      input: this.input,
      audio: this.audio,
      hud: this.hud,
      progression: this.progression,
      requestExit: () => this.playableManager.exitActive(this.createPlayableContext())
    };
  }
}
