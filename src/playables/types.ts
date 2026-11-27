import * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import type { InputManager } from '../engine/InputManager';
import type { ProgressionStore } from '../state/ProgressionStore';
import type { HUD } from '../ui/HUD';

export interface PlayableContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  audio: AudioEngine;
  hud: HUD;
  progression: ProgressionStore;
  requestExit: () => void;
}

export interface PlayableActivity {
  readonly id: string;
  readonly name: string;
  readonly promptLabel: string;
  readonly anchor: THREE.Vector3;
  readonly triggerRadius: number;
  readonly implementedInV1: boolean;

  mount(ctx: PlayableContext): void;
  update(dt: number, elapsed: number, ctx: PlayableContext): void;
  onActionPressed?(ctx: PlayableContext): void;
  unmount(ctx: PlayableContext): void;
}

export interface FuturePlayableAnchor {
  id: string;
  name: string;
  versionTag: string;
  anchor: THREE.Vector3;
  radius: number;
  teaserToast: string;
}
