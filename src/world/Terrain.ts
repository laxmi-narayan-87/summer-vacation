import * as THREE from 'three';
import { fbm2D, smoothstep } from '../procedural/noise';
import type { PBRSet } from '../procedural/PBRFactory';

export const WATER_LEVEL = -0.55;
export const WORLD_RADIUS = 68;

export type SurfaceType = 'dust' | 'stone' | 'grass';

/**
 * Computes analytical + fBm terrain elevation (meters) for any (x, z).
 * Key zones:
 * - Nana's Aangan & House plinth: around (0, 6)
 * - Kuchcha Village Lane: x in [-4, 4], z in [-24, 14]
 * - Bargad Chowk (Banyan Square): around (0, -25)
 * - Aam ka Bagicha (Mango Orchard): around (28, -10)
 * - Talab Ghat (Village Pond): basin around (-26, -16)
 */
export function getTerrainHeight(x: number, z: number): number {
  const macroNoise = (fbm2D(x * 0.025 + 10, z * 0.025 + 10, 3, 777) - 0.5) * 1.1;
  const microNoise = (fbm2D(x * 0.11 + 40, z * 0.11 + 40, 2, 888) - 0.5) * 0.18;

  let h = 0.2 + macroNoise + microNoise;

  // Flatten Nana's Aangan courtyard & Kuchcha lane smoothly
  const aanganDist = Math.hypot(x - 0, z - 5);
  const aanganMask = 1 - smoothstep(7.5, 14.5, aanganDist);
  h = h * (1 - aanganMask) + 0.35 * aanganMask;

  // Central village lane from Aangan north to Bargad Chowk
  const laneDist = Math.abs(x) - (z < 6 && z > -28 ? 0 : 99);
  const laneMask = (1 - smoothstep(2.6, 6.2, Math.max(0, laneDist))) * (1 - smoothstep(22, 30, Math.abs(z + 9)));
  h = h * (1 - laneMask * 0.85) + 0.25 * (laneMask * 0.85);

  // Bargad Chowk gentle clearing around (0, -25)
  const chowkDist = Math.hypot(x - 0, z + 25);
  const chowkMask = 1 - smoothstep(8.5, 16, chowkDist);
  h = h * (1 - chowkMask) + 0.32 * chowkMask;

  // Mango orchard gentle rise east of village lane
  const orchardDist = Math.hypot(x - 28, z + 10);
  const orchardMask = 1 - smoothstep(10, 22, orchardDist);
  h += orchardMask * 0.45;

  // Talab (Village Pond) basin at (-26, -16)
  const pondDist = Math.hypot((x + 26) * 0.9, (z + 16) * 1.05);
  const pondMask = 1 - smoothstep(5.5, 14.5, pondDist);
  h -= pondMask * 2.05;

  // Outer perimeter earthen bunds / gentle hills beyond playable bounds
  const edgeDist = Math.hypot(x, z);
  const rim = smoothstep(52, 78, edgeDist);
  h += rim * 4.8;

  return h;
}

/**
 * Returns 0..1 lane/dust weight used for vertex tinting and footstep audio selection.
 */
export function getDustRoadMask(x: number, z: number): number {
  const laneX = 1 - smoothstep(2.2, 4.4, Math.abs(x));
  const laneZ = z <= 12 && z >= -28 ? 1 : 1 - smoothstep(0, 6, Math.min(Math.abs(z - 12), Math.abs(z + 28)));
  const aangan = 1 - smoothstep(5.5, 9.5, Math.hypot(x, z - 5));
  const chowk = 1 - smoothstep(6.5, 11.5, Math.hypot(x, z + 25));
  const branchToOrchard = (1 - smoothstep(1.8, 3.6, Math.abs(z + 11 - x * 0.1))) * (x > 0 && x < 24 ? 1 : 0);
  const branchToPond = (1 - smoothstep(1.8, 3.6, Math.abs(z + 17 + x * 0.05))) * (x < 0 && x > -18 ? 1 : 0);
  return Math.min(1, Math.max(laneX * laneZ, aangan, chowk, branchToOrchard, branchToPond));
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  // Chabutra stone platform around Bargad tree
  if (Math.hypot(x - 0, z + 26.5) < 4.5) return 'stone';
  // Pond ghat steps on east bank
  if (x > -17.5 && x < -13.2 && z > -19 && z < -13) return 'stone';
  if (getDustRoadMask(x, z) > 0.42) return 'dust';
  return 'grass';
}

export function getZoneName(x: number, z: number): string {
  if (Math.hypot(x - 0, z - 6) < 13) return "Nana's Aangan";
  if (Math.hypot(x - 0, z + 25) < 14) return 'Bargad Chowk';
  if (Math.hypot(x - 27, z + 10) < 18) return 'Aam ka Bagicha';
  if (Math.hypot(x + 25, z + 16) < 17) return 'Talab Ghat';
  return 'Village Kuchcha Lane';
}

export function createTerrainMesh(earthPBR: PBRSet): THREE.Mesh {
  const size = 152;
  const segs = 160;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // Duplicate UV to uv1 so Three.js aoMap reads it cleanly
  geo.setAttribute('uv1', uv.clone());

  const dustCol = new THREE.Color(0xdcb482);
  const grassDryCol = new THREE.Color(0x9a9c5a);
  const wetMudCol = new THREE.Color(0x6b4b32);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const road = getDustRoadMask(x, z);
    const grassMix = smoothstep(0.15, 0.75, fbm2D(x * 0.08, z * 0.08, 3, 555));
    tmp.copy(grassDryCol).lerp(dustCol, Math.max(road, 1 - grassMix * 0.65));

    // Darken wet clay near pond waterline
    const pondWet = 1 - smoothstep(WATER_LEVEL - 0.1, WATER_LEVEL + 0.45, y);
    tmp.lerp(wetMudCol, pondWet * 0.85);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: earthPBR.map,
    normalMap: earthPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: earthPBR.roughnessMap,
    aoMap: earthPBR.aoMap,
    aoMapIntensity: 0.75,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'village-terrain';
  return mesh;
}
