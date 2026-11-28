import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BVHCollider } from '../src/physics/BVHCollider';
import { evaluateGilliStrike } from '../src/playables/GilliDandaPlayable';
import { stepMarblePhysics } from '../src/playables/KanchePlayable';
import { evaluatePatangPench } from '../src/playables/PatangPlayable';
import { ProgressionStore } from '../src/state/ProgressionStore';
import { fbm2D, worleyCrack2D } from '../src/procedural/noise';
import { getDustRoadMask, getPaddyFieldMask, getTerrainHeight, getZoneName, WATER_LEVEL } from '../src/world/Terrain';

describe('Procedural noise & 90s Indian village terrain', () => {
  it('produces deterministic bounded fBm and Worley values', () => {
    const a = fbm2D(1.25, 2.75, 4, 101, 4);
    const b = fbm2D(1.25, 2.75, 4, 101, 4);
    const c = worleyCrack2D(3.1, 4.4, 303, 8);

    expect(a).toBeCloseTo(b, 8);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThanOrEqual(1);
  });

  it('keeps Nana Aangan flat, Kalyani basin submerged, and resolves zone names', () => {
    const aanganY = getTerrainHeight(0, 5);
    const pondCenterY = getTerrainHeight(-26, -16);

    expect(aanganY).toBeGreaterThan(0.2);
    expect(pondCenterY).toBeLessThan(WATER_LEVEL);
    expect(getDustRoadMask(0, -10)).toBeGreaterThan(0.8);
    expect(getZoneName(0, 6)).toBe("Nana's Aangan");
    expect(getZoneName(0, -25)).toBe('Bargad Chowk');
    expect(getZoneName(27, -10)).toBe('Aam ka Bagicha');
    expect(getZoneName(-25, -16)).toBe('Kalyani Ghat');
    expect(getPaddyFieldMask(22.5, 16)).toBeGreaterThan(0.8);
    expect(getPaddyFieldMask(0, 5)).toBeLessThan(0.05);
    expect(getZoneName(22.5, 16)).toBe('Dhan ke Khet');
  });
});

describe('BVH spatial collision & playable physics', () => {
  it('clamps capsule onto merged ground box geometry', () => {
    const floor = new THREE.BoxGeometry(20, 1, 20);
    floor.translate(0, -0.5, 0);
    const collider = new BVHCollider([floor]);
    floor.dispose();

    const foot = new THREE.Vector3(0, -0.05, 0);
    const grounded = collider.resolveCapsule(foot, 0.3, 1.4, -2.0);
    expect(grounded).toBe(true);
    expect(foot.y).toBeGreaterThanOrEqual(-0.005);

    const hitY = collider.raycastDown(0, 5, 0);
    expect(hitY).toBeCloseTo(0, 3);
    collider.dispose();
  });

  it('transfers momentum in Kanche marble collisions and detects ring knockout', () => {
    const dummyMesh = new THREE.Mesh();
    const ringCenter = new THREE.Vector2(0, 0);
    const marbles = [
      {
        mesh: dummyMesh,
        pos: new THREE.Vector2(0, 0.25),
        vel: new THREE.Vector2(0, -5.0),
        isStriker: true,
        knockedOut: false,
        active: true
      },
      {
        mesh: dummyMesh,
        pos: new THREE.Vector2(0, 0),
        vel: new THREE.Vector2(0, 0),
        isStriker: false,
        knockedOut: false,
        active: true
      }
    ];

    let knocked = 0;
    for (let i = 0; i < 240; i++) {
      knocked += stepMarblePhysics(marbles, ringCenter, 0.5, 1 / 180);
    }

    expect(marbles[1].pos.y).toBeLessThan(-0.5);
    expect(knocked).toBe(1);
    expect(marbles[1].knockedOut).toBe(true);
  });

  it('evaluates Gilli-Danda timing sweet-spot cleanly', () => {
    expect(evaluateGilliStrike(0.71).grade).toBe('PERFECT');
    expect(evaluateGilliStrike(0.5).grade).toBe('GOOD');
    expect(evaluateGilliStrike(0.1).grade).toBe('MISS');
  });

  it('evaluates Patang pench duel tension and initializes v2 progress defaults', () => {
    expect(evaluatePatangPench(0.7, true)).toBe('CUT_RIVAL');
    expect(evaluatePatangPench(0.95, true)).toBe('SNAP_PLAYER');
    expect(evaluatePatangPench(0.7, false)).toBe('HOLD');

    const store = new ProgressionStore();
    const snap = store.getSnapshot();
    expect(snap.kitesCut).toBe(0);
    expect(snap.cycleBestSec).toBe(0);
    expect(snap.handpumpCooled).toBe(0);
    expect(snap.radioTuned).toBe(false);
  });
});
