import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Spatial BVH collider built by merging terrain geometry and static world colliders
 * into a single MeshBVH tree for sub-millisecond capsule collision & raycasting.
 */
export class BVHCollider {
  private readonly bvh: MeshBVH;
  private readonly mergedGeometry: THREE.BufferGeometry;
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpSeg = new THREE.Line3();
  private readonly tmpTriPt = new THREE.Vector3();
  private readonly tmpSegPt = new THREE.Vector3();
  private readonly tmpDelta = new THREE.Vector3();

  constructor(geometries: THREE.BufferGeometry[]) {
    const normalized: THREE.BufferGeometry[] = [];
    for (const src of geometries) {
      const g = src.index ? src.toNonIndexed() : src.clone();
      // Keep only position so attribute schemas match uniformly before merging
      for (const key of Object.keys(g.attributes)) {
        if (key !== 'position') {
          g.deleteAttribute(key);
        }
      }
      normalized.push(g);
    }

    const merged = mergeGeometries(normalized, false);
    for (const g of normalized) g.dispose();

    if (!merged) {
      throw new Error('Failed to merge geometries for BVHCollider');
    }
    this.mergedGeometry = merged;
    this.bvh = new MeshBVH(this.mergedGeometry);
  }

  /**
   * Resolves a vertical capsule (segment [foot..head], radius) against the BVH mesh.
   * Mutates `footPos` in place and returns whether the capsule is supported on ground.
   */
  public resolveCapsule(
    footPos: THREE.Vector3,
    radius: number,
    height: number,
    velocityY: number
  ): boolean {
    let grounded = false;
    const segBottom = new THREE.Vector3(footPos.x, footPos.y + radius, footPos.z);
    const segTop = new THREE.Vector3(footPos.x, footPos.y + height - radius, footPos.z);
    this.tmpSeg.set(segBottom, segTop);

    // 2 solver passes eliminate corner jitter between adjacent walls & slopes
    for (let pass = 0; pass < 2; pass++) {
      this.tmpBox.makeEmpty();
      this.tmpBox.expandByPoint(this.tmpSeg.start);
      this.tmpBox.expandByPoint(this.tmpSeg.end);
      this.tmpBox.expandByScalar(radius + 0.05);

      const pushTotal = new THREE.Vector3();

      this.bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(this.tmpBox),
        intersectsTriangle: (tri) => {
          const dist = tri.closestPointToSegment(this.tmpSeg, this.tmpTriPt, this.tmpSegPt);
          if (dist < radius) {
            const depth = radius - dist;
            this.tmpDelta.subVectors(this.tmpSegPt, this.tmpTriPt);
            const len = this.tmpDelta.length();
            if (len > 1e-6) {
              this.tmpDelta.multiplyScalar(1 / len);
            } else {
              tri.getNormal(this.tmpDelta);
            }

            // Detect ground support when contact normal points predominantly upward
            if (this.tmpDelta.y > 0.55 && velocityY <= 0.5) {
              grounded = true;
            }
            pushTotal.addScaledVector(this.tmpDelta, depth);
          }
        }
      });

      if (pushTotal.lengthSq() > 1e-8) {
        this.tmpSeg.start.add(pushTotal);
        this.tmpSeg.end.add(pushTotal);
      } else {
        break;
      }
    }

    footPos.set(this.tmpSeg.start.x, this.tmpSeg.start.y - radius, this.tmpSeg.start.z);
    return grounded;
  }

  public raycastDown(x: number, y: number, z: number, maxDist = 20): number | null {
    const ray = new THREE.Ray(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0));
    const hit = this.bvh.raycastFirst(ray, THREE.DoubleSide, 0, maxDist);
    return hit ? hit.point.y : null;
  }

  /**
   * Checks line-of-sight from `origin` toward `target` and returns the hit distance if occluded.
   */
  public raycastSegment(origin: THREE.Vector3, target: THREE.Vector3): number | null {
    const dir = new THREE.Vector3().subVectors(target, origin);
    const dist = dir.length();
    if (dist < 1e-4) return null;
    dir.multiplyScalar(1 / dist);
    const hit = this.bvh.raycastFirst(new THREE.Ray(origin, dir), THREE.DoubleSide, 0.15, dist);
    return hit ? hit.distance : null;
  }

  public dispose(): void {
    this.mergedGeometry.dispose();
  }
}
