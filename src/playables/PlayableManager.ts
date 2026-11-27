import * as THREE from 'three';
import type { FuturePlayableAnchor, PlayableActivity, PlayableContext } from './types';

export type GameMode = 'EXPLORING' | 'PLAYABLE_ACTIVE';

export interface NearbyInteractable {
  label: string;
  trigger: () => void;
}

/**
 * Decoupled state machine & registry managing v1 playable activities
 * alongside pre-placed v2+ world anchors (Patang, Atlas Cycle, Handpump, 90s Props).
 */
export class PlayableManager {
  private readonly activities: PlayableActivity[] = [];
  private readonly futureAnchors: FuturePlayableAnchor[] = [];
  private activeActivity: PlayableActivity | null = null;
  private mode: GameMode = 'EXPLORING';

  public registerActivity(activity: PlayableActivity): void {
    this.activities.push(activity);
  }

  public registerFutureAnchor(anchor: FuturePlayableAnchor): void {
    this.futureAnchors.push(anchor);
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getActiveActivity(): PlayableActivity | null {
    return this.activeActivity;
  }

  public findNearbyInteractable(
    playerPos: THREE.Vector3,
    ctx: PlayableContext
  ): NearbyInteractable | null {
    if (this.mode !== 'EXPLORING') return null;

    let bestDist = Infinity;
    let best: NearbyInteractable | null = null;

    for (const act of this.activities) {
      const d = Math.hypot(playerPos.x - act.anchor.x, playerPos.z - act.anchor.z);
      if (d <= act.triggerRadius && d < bestDist) {
        bestDist = d;
        best = {
          label: act.promptLabel,
          trigger: () => this.startActivity(act, ctx)
        };
      }
    }

    for (const f of this.futureAnchors) {
      const d = Math.hypot(playerPos.x - f.anchor.x, playerPos.z - f.anchor.z);
      if (d <= f.radius && d < bestDist) {
        bestDist = d;
        best = {
          label: `${f.name} (${f.versionTag})`,
          trigger: () => ctx.hud.showToast(f.teaserToast, 3200)
        };
      }
    }

    return best;
  }

  public startActivity(activity: PlayableActivity, ctx: PlayableContext): void {
    if (this.activeActivity) return;
    this.mode = 'PLAYABLE_ACTIVE';
    this.activeActivity = activity;
    ctx.hud.setInteractPrompt(null);
    activity.mount(ctx);
  }

  public triggerActiveAction(ctx: PlayableContext): void {
    if (this.activeActivity?.onActionPressed) {
      this.activeActivity.onActionPressed(ctx);
    }
  }

  public exitActive(ctx: PlayableContext): void {
    if (!this.activeActivity) return;
    this.activeActivity.unmount(ctx);
    this.activeActivity = null;
    this.mode = 'EXPLORING';
    ctx.hud.hidePlayableOverlay();
  }

  public update(dt: number, elapsed: number, ctx: PlayableContext): void {
    if (this.mode === 'PLAYABLE_ACTIVE' && this.activeActivity) {
      this.activeActivity.update(dt, elapsed, ctx);
    }
  }
}
