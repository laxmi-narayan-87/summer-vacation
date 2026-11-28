import * as THREE from 'three';
import { fbm2D, smoothstep } from '../procedural/noise';
import type { PBRCatalog } from '../procedural/PBRFactory';

export const WATER_LEVEL = -0.55;
export const WORLD_RADIUS = 68;

export type SurfaceType = 'dust' | 'stone' | 'grass';

/**
 * Checks whether (x, z) lies inside one of the two terraced Konkan paddy (dhan) fields.
 */
export function getPaddyFieldMask(x: number, z: number): number {
  const inEastPaddy =
    (1 - smoothstep(10.5, 11.4, Math.abs(x - 22.5))) *
    (1 - smoothstep(8.5, 9.4, Math.abs(z - 16)));
  const inWestPaddy =
    (1 - smoothstep(10.0, 10.9, Math.abs(x + 21.5))) *
    (1 - smoothstep(8.5, 9.4, Math.abs(z - 14)));
  return Math.max(inEastPaddy, inWestPaddy);
}

/**
 * Computes analytical + fBm terrain elevation (meters) for any (x, z).
 */
export function getTerrainHeight(x: number, z: number): number {
  const macroNoise = (fbm2D(x * 0.025 + 10, z * 0.025 + 10, 3, 777) - 0.5) * 0.95;
  const microNoise = (fbm2D(x * 0.11 + 40, z * 0.11 + 40, 2, 888) - 0.5) * 0.14;

  let h = 0.25 + macroNoise + microNoise;

  // Flatten Nana's Tharavadu courtyard around (0, 5)
  const aanganDist = Math.hypot(x, z - 5);
  const aanganMask = 1 - smoothstep(7.5, 14.5, aanganDist);
  h = h * (1 - aanganMask) + 0.35 * aanganMask;

  // Central laterite village lane north toward Bargad Chowk
  const laneDist = Math.abs(x) - (z < 6 && z > -28 ? 0 : 99);
  const laneMask = (1 - smoothstep(2.6, 6.2, Math.max(0, laneDist))) * (1 - smoothstep(22, 30, Math.abs(z + 9)));
  h = h * (1 - laneMask * 0.85) + 0.26 * (laneMask * 0.85);

  // Bargad Chowk clearing around (0, -25)
  const chowkDist = Math.hypot(x, z + 25);
  const chowkMask = 1 - smoothstep(8.5, 16, chowkDist);
  h = h * (1 - chowkMask) + 0.32 * chowkMask;

  // Mango orchard gentle rise east of lane
  const orchardDist = Math.hypot(x - 28, z + 10);
  const orchardMask = 1 - smoothstep(10, 22, orchardDist);
  h += orchardMask * 0.42;

  // Sunken terraced paddy (dhan) fields with flat fertile beds
  const paddyMask = getPaddyFieldMask(x, z);
  if (paddyMask > 0.001) {
    h = h * (1 - paddyMask) + 0.04 * paddyMask;
  }

  // Kalyani / Talab stepped village pond basin at (-26, -16)
  const pondDist = Math.hypot((x + 26) * 0.9, (z + 16) * 1.05);
  const pondMask = 1 - smoothstep(5.5, 14.5, pondDist);
  h -= pondMask * 2.05;

  // Gentle verdant Konkan hills along outer valley perimeter
  const edgeDist = Math.hypot(x, z);
  const rim = smoothstep(52, 78, edgeDist);
  h += rim * 5.2;

  return h;
}

/**
 * Returns 0..1 laterite footpath weight used for terrain splatting and footstep audio.
 */
export function getDustRoadMask(x: number, z: number): number {
  const laneX = 1 - smoothstep(1.9, 3.6, Math.abs(x));
  const laneZ = z <= 12 && z >= -28 ? 1 : 1 - smoothstep(0, 6, Math.min(Math.abs(z - 12), Math.abs(z + 28)));
  const aangan = 1 - smoothstep(5.8, 9.2, Math.hypot(x, z - 5));
  const chowk = 1 - smoothstep(4.5, 8.8, Math.hypot(x, z + 24.5));
  const branchToOrchard = (1 - smoothstep(1.5, 3.0, Math.abs(z + 11 - x * 0.1))) * (x > 0 && x < 24 ? 1 : 0);
  const branchToPond = (1 - smoothstep(1.5, 3.0, Math.abs(z + 17 + x * 0.05))) * (x < 0 && x > -18 ? 1 : 0);
  return Math.min(1, Math.max(laneX * laneZ, aangan, chowk, branchToOrchard, branchToPond));
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  if (Math.hypot(x, z + 26.5) < 4.5) return 'stone';
  if (x > -17.5 && x < -13.2 && z > -19 && z < -13) return 'stone';
  if (getDustRoadMask(x, z) > 0.42) return 'dust';
  return 'grass';
}

export function getZoneName(x: number, z: number): string {
  if (Math.hypot(x, z - 6) < 13) return "Nana's Aangan";
  if (Math.hypot(x, z + 25) < 14) return 'Bargad Chowk';
  if (Math.hypot(x - 27, z + 10) < 18) return 'Aam ka Bagicha';
  if (Math.hypot(x + 25, z + 16) < 17) return 'Kalyani Ghat';
  if (getPaddyFieldMask(x, z) > 0.3) return 'Dhan ke Khet';
  return 'Konkan Village Lane';
}

export function createTerrainMesh(pbr: PBRCatalog): THREE.Mesh {
  const size = 156;
  const segs = 168;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  geo.setAttribute('uv1', uv.clone());

  // aTerrainMix: x = lush grass weight, y = laterite trail weight, z = damp paddy/pond mud weight
  const mixWeights = new Float32Array(pos.count * 3);
  const colors = new Float32Array(pos.count * 3);

  const grassTint = new THREE.Color(0xdcf0d4);
  const pathTint = new THREE.Color(0xf4e3d2);
  const mudTint = new THREE.Color(0x6e5940);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const road = getDustRoadMask(x, z);
    const paddy = getPaddyFieldMask(x, z);
    const pondMud = 1 - smoothstep(WATER_LEVEL - 0.1, WATER_LEVEL + 0.55, y);

    const mudW = Math.min(1, Math.max(paddy * 0.9, pondMud));
    const pathW = road * (1 - mudW);
    const grassW = Math.max(0, 1 - pathW - mudW);

    mixWeights[i * 3] = grassW;
    mixWeights[i * 3 + 1] = pathW;
    mixWeights[i * 3 + 2] = mudW;

    colors[i * 3] = grassTint.r * grassW + pathTint.r * pathW + mudTint.r * mudW;
    colors[i * 3 + 1] = grassTint.g * grassW + pathTint.g * pathW + mudTint.g * mudW;
    colors[i * 3 + 2] = grassTint.b * grassW + pathTint.b * pathW + mudTint.b * mudW;
  }

  geo.setAttribute('aTerrainMix', new THREE.BufferAttribute(mixWeights, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // Splat lush emerald meadow over non-road areas while keeping damp red-ochre laterite on footpaths
  const mat = new THREE.MeshStandardMaterial({
    map: pbr.lushGrass.map,
    normalMap: pbr.lushGrass.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbr.lushGrass.roughnessMap,
    aoMap: pbr.lushGrass.aoMap,
    aoMapIntensity: 0.72,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPathMap = { value: pbr.earth.map };
    shader.uniforms.uPathNormal = { value: pbr.earth.normalMap };

    shader.vertexShader =
      `attribute vec3 aTerrainMix;\nvarying vec3 vTerrainMix;\nvarying vec2 vTileUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvTerrainMix = aTerrainMix;\nvTileUv = uv * 22.0;`
      );

    shader.fragmentShader =
      `uniform sampler2D uPathMap;\nuniform sampler2D uPathNormal;\nvarying vec3 vTerrainMix;\nvarying vec2 vTileUv;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         vec3 pathTex = texture2D(uPathMap, vTileUv).rgb;
         vec3 wetMud = vec3(0.24, 0.19, 0.13);
         diffuseColor.rgb = mix(diffuseColor.rgb, pathTex, clamp(vTerrainMix.y, 0.0, 1.0));
         diffuseColor.rgb = mix(diffuseColor.rgb, wetMud, clamp(vTerrainMix.z, 0.0, 1.0));`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'village-terrain';
  return mesh;
}
