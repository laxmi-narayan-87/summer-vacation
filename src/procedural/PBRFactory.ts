import * as THREE from 'three';
import { clamp01, fbm2D, mulberry32, smoothstep, worleyCrack2D } from './noise';

export interface PBRSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
}

export interface PBRCatalog {
  earth: PBRSet;
  mudPlaster: PBRSet;
  khaprail: PBRSet;
  bark: PBRSet;
  wood: PBRSet;
  charpai: PBRSet;
  stone: PBRSet;
  foliageNeem: THREE.DataTexture;
  foliageMango: THREE.DataTexture;
  foliageBanyan: THREE.DataTexture;
  grassClump: THREE.DataTexture;
  pondNormal: THREE.DataTexture;
  marbleMaps: THREE.DataTexture[];
  dispose(): void;
}

type RGB = [number, number, number];

interface RecipeResult {
  albedo: Uint8Array<ArrayBuffer>;
  height: Float32Array;
  roughness: Uint8Array<ArrayBuffer>;
  ao: Uint8Array<ArrayBuffer>;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function mixRGB(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k
  ];
}

function makeDataTexture(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalRGBA(height: Float32Array, size: number, strength: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4);
  const idx = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return wy * size + wx;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = height[idx(x - 1, y - 1)];
      const t = height[idx(x, y - 1)];
      const tr = height[idx(x + 1, y - 1)];
      const l = height[idx(x - 1, y)];
      const r = height[idx(x + 1, y)];
      const bl = height[idx(x - 1, y + 1)];
      const b = height[idx(x, y + 1)];
      const br = height[idx(x + 1, y + 1)];

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (y * size + x) * 4;
      out[p] = Math.round((nx * 0.5 + 0.5) * 255);
      out[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[p + 3] = 255;
    }
  }
  return out;
}

function grayToRGBA(gray: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(gray.length * 4);
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    const p = i * 4;
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return out;
}

function buildPBRSet(
  size: number,
  normalStrength: number,
  repeatX: number,
  repeatY: number,
  gen: (u: number, v: number) => { color: RGB; height: number; rough: number; ao: number }
): PBRSet {
  const n = size * size;
  const res: RecipeResult = {
    albedo: new Uint8Array(n * 4),
    height: new Float32Array(n),
    roughness: new Uint8Array(n),
    ao: new Uint8Array(n)
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sample = gen(u, v);
      const i = y * size + x;
      const p = i * 4;
      res.albedo[p] = Math.round(clamp01(sample.color[0] / 255) * 255);
      res.albedo[p + 1] = Math.round(clamp01(sample.color[1] / 255) * 255);
      res.albedo[p + 2] = Math.round(clamp01(sample.color[2] / 255) * 255);
      res.albedo[p + 3] = 255;
      res.height[i] = sample.height;
      res.roughness[i] = Math.round(clamp01(sample.rough) * 255);
      res.ao[i] = Math.round(clamp01(sample.ao) * 255);
    }
  }

  const normalRGBA = heightToNormalRGBA(res.height, size, normalStrength);
  return {
    map: makeDataTexture(res.albedo, size, true, repeatX, repeatY),
    normalMap: makeDataTexture(normalRGBA, size, false, repeatX, repeatY),
    roughnessMap: makeDataTexture(grayToRGBA(res.roughness), size, false, repeatX, repeatY),
    aoMap: makeDataTexture(grayToRGBA(res.ao), size, false, repeatX, repeatY)
  };
}

function buildLeafCard(
  size: number,
  species: 'neem' | 'mango' | 'banyan' | 'grass'
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const rand = mulberry32(species.length * 911 + 17);

  // Pre-generate leaf cluster blades/leaflets in normalized UV space
  interface LeafInstance {
    cx: number;
    cy: number;
    angle: number;
    len: number;
    wid: number;
    tint: number;
  }
  const leaves: LeafInstance[] = [];
  if (species === 'grass') {
    for (let i = 0; i < 24; i++) {
      leaves.push({
        cx: 0.12 + (i / 23) * 0.76 + (rand() - 0.5) * 0.05,
        cy: 0.03,
        angle: Math.PI * 0.5 + (rand() - 0.5) * 0.52,
        len: 0.44 + rand() * 0.48,
        wid: 0.034 + rand() * 0.02,
        tint: rand()
      });
    }
  } else {
    const count = species === 'neem' ? 28 : species === 'mango' ? 14 : 11;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const dist = 0.08 + rand() * 0.24;
      leaves.push({
        cx: 0.5 + Math.cos(a) * dist * 0.65,
        cy: 0.5 + Math.sin(a) * dist * 0.65,
        angle: a + (rand() - 0.5) * 0.4,
        len: species === 'neem' ? 0.2 + rand() * 0.08 : species === 'mango' ? 0.32 + rand() * 0.1 : 0.28 + rand() * 0.1,
        wid: species === 'neem' ? 0.055 : species === 'mango' ? 0.085 : 0.16,
        tint: rand()
      });
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let alpha = 0;
      let bestColor: RGB = species === 'grass' ? [124, 148, 66] : [64, 108, 46];

      if (species === 'grass') {
        for (const lf of leaves) {
          const dx = u - lf.cx;
          const dy = v - lf.cy;
          const along = dx * Math.cos(lf.angle) + dy * Math.sin(lf.angle);
          const across = -dx * Math.sin(lf.angle) + dy * Math.cos(lf.angle);
          if (along >= 0 && along <= lf.len) {
            const t = along / lf.len;
            const curveBend = t * t * 0.075 * (lf.cx < 0.5 ? -1 : 1);
            const halfW = lf.wid * (1 - t * 0.9);
            if (Math.abs(across - curveBend) < halfW) {
              alpha = 255;
              const dry = mixRGB([96, 132, 52], [208, 176, 86], smoothstep(0.2, 0.95, t) * (0.35 + lf.tint * 0.65));
              bestColor = dry;
            }
          }
        }
      } else {
        for (const lf of leaves) {
          const dx = u - lf.cx;
          const dy = v - lf.cy;
          const along = dx * Math.cos(lf.angle) + dy * Math.sin(lf.angle);
          const across = -dx * Math.sin(lf.angle) + dy * Math.cos(lf.angle);
          if (along >= 0 && along <= lf.len) {
            const t = along / lf.len;
            const profile = species === 'banyan'
              ? Math.sin(Math.pow(t, 0.72) * Math.PI)
              : Math.sin(t * Math.PI) * (1 - 0.18 * t);
            const serration = species === 'neem' ? 1 + 0.14 * Math.sin(t * Math.PI * 12) : 1;
            const halfW = lf.wid * profile * serration;
            if (Math.abs(across) < halfW) {
              alpha = 255;
              const midrib = smoothstep(0.012, 0.0, Math.abs(across));
              const baseCol: RGB = species === 'neem'
                ? [52, 98, 42]
                : species === 'mango'
                  ? [42, 88, 36]
                  : [46, 94, 45];
              const sunCol: RGB = species === 'neem'
                ? [92, 138, 56]
                : species === 'mango'
                  ? [88, 128, 46]
                  : [82, 125, 55];
              const c = mixRGB(baseCol, sunCol, lf.tint * 0.7 + t * 0.3);
              bestColor = mixRGB(c, [145, 168, 86], midrib * 0.55);
            }
          }
        }
      }

      const p = (y * size + x) * 4;
      data[p] = Math.round(bestColor[0]);
      data[p + 1] = Math.round(bestColor[1]);
      data[p + 2] = Math.round(bestColor[2]);
      data[p + 3] = alpha;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildMarbleTexture(size: number, hueA: RGB, hueB: RGB, seed: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const swirl = Math.sin((u * 3 + Math.sin(v * Math.PI * 2 + seed) * 0.45) * Math.PI * 2);
      const ribbon = smoothstep(0.15, 0.72, Math.abs(swirl));
      const base = mixRGB(hueA, [238, 248, 245], 0.35 + 0.35 * fbm2D(u * 4, v * 4, 3, seed, 4));
      const col = mixRGB(base, hueB, ribbon);
      const p = (y * size + x) * 4;
      data[p] = Math.round(col[0]);
      data[p + 1] = Math.round(col[1]);
      data[p + 2] = Math.round(col[2]);
      data[p + 3] = 255;
    }
  }
  return makeDataTexture(data, size, true, 1, 1);
}

export async function createProceduralPBRCatalog(
  onProgress: (fraction: number, label: string) => void
): Promise<PBRCatalog> {
  const step = async (pct: number, label: string) => {
    onProgress(pct, label);
    await nextFrame();
  };

  await step(0.08, 'Baking sun-baked kuchcha earth & mud cracks…');
  const earth = buildPBRSet(384, 2.2, 22, 22, (u, v) => {
    const n1 = fbm2D(u * 6, v * 6, 4, 101, 6);
    const grit = fbm2D(u * 24, v * 24, 3, 202, 24);
    const crackDist = worleyCrack2D(u * 9, v * 9, 303, 9);
    const crack = 1 - smoothstep(0.02, 0.085, crackDist);
    let color = mixRGB([176, 134, 88], [148, 104, 65], n1);
    color = mixRGB(color, [202, 166, 118], grit * 0.32);
    color = mixRGB(color, [95, 65, 42], crack * 0.75);
    const height = n1 * 0.55 + grit * 0.25 - crack * 0.42;
    return {
      color,
      height,
      rough: 0.84 + grit * 0.12,
      ao: 1 - crack * 0.45
    };
  });

  await step(0.22, 'Painting lime-washed mitti walls…');
  const mudPlaster = buildPBRSet(384, 1.9, 2, 1, (u, v) => {
    const wash = fbm2D(u * 5, v * 5, 4, 404, 5);
    const fine = fbm2D(u * 18, v * 18, 3, 505, 18);
    // Lower edge (v near 0 with DataTexture flipY=false) shows warm mud-ochre splash band
    const mudBand = 1 - smoothstep(0.08, 0.30, v + (wash - 0.5) * 0.14);
    const flake = smoothstep(0.68, 0.74, fbm2D(u * 8, v * 8, 3, 606, 8));
    let color = mixRGB([234, 222, 198], [212, 196, 166], wash * 0.7 + fine * 0.3);
    color = mixRGB(color, [182, 130, 86], mudBand * 0.92);
    color = mixRGB(color, [164, 122, 84], flake * 0.32 * (1 - mudBand));
    const height = wash * 0.35 + fine * 0.25 - flake * 0.22;
    return {
      color,
      height,
      rough: 0.88 + fine * 0.1,
      ao: 0.88 + (1 - mudBand) * 0.12 - flake * 0.15
    };
  });

  await step(0.36, 'Firing terracotta khaprail roof tiles…');
  const khaprail = buildPBRSet(384, 3.2, 6, 4, (u, v) => {
    const cols = 6;
    const rows = 4;
    const cu = (u * cols) % 1;
    const cv = (v * rows) % 1;
    const tileId = Math.floor(u * cols) * 13 + Math.floor(v * rows) * 31;
    const arch = Math.sin(cu * Math.PI);
    const overlapShadow = smoothstep(0.0, 0.18, cv);
    const grit = fbm2D(u * 16, v * 16, 3, 707 + tileId, 16);
    const soot = smoothstep(0.55, 0.82, fbm2D(u * 4, v * 4, 3, 808, 4));
    let color = mixRGB([176, 82, 46], [136, 58, 30], grit * 0.65);
    color = mixRGB(color, [92, 45, 28], soot * 0.38);
    color = mixRGB([68, 34, 22], color, 0.35 + 0.65 * overlapShadow);
    const height = arch * 0.65 * (0.4 + 0.6 * cv) + grit * 0.12;
    return {
      color,
      height,
      rough: 0.76 + grit * 0.18,
      ao: 0.42 + 0.58 * overlapShadow * (0.35 + 0.65 * arch)
    };
  });

  await step(0.50, 'Carving banyan & mango bark…');
  const bark = buildPBRSet(256, 2.8, 2, 3, (u, v) => {
    const ridge = fbm2D(u * 14, v * 3, 4, 909, 14);
    const fissure = worleyCrack2D(u * 10, v * 4, 1010, 10);
    const lichen = smoothstep(0.68, 0.78, fbm2D(u * 8, v * 8, 3, 1111, 8));
    let color = mixRGB([84, 62, 44], [52, 38, 26], 1 - ridge);
    color = mixRGB(color, [118, 124, 82], lichen * 0.45);
    const height = ridge * 0.7 + fissure * 0.3;
    return {
      color,
      height,
      rough: 0.9 + (1 - ridge) * 0.08,
      ao: 0.55 + 0.45 * smoothstep(0.05, 0.4, fissure)
    };
  });

  await step(0.62, 'Weaving charpai ropes & sal timber…');
  const wood = buildPBRSet(256, 1.8, 1, 2, (u, v) => {
    const grain = Math.sin((u * 14 + fbm2D(u * 4, v * 4, 3, 1212, 4) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm2D(u * 24, v * 6, 3, 1313, 24);
    const color = mixRGB([112, 74, 42], [78, 49, 27], grain * 0.65 + fine * 0.35);
    return {
      color,
      height: grain * 0.5 + fine * 0.3,
      rough: 0.72 + fine * 0.2,
      ao: 0.78 + grain * 0.22
    };
  });

  const charpai = buildPBRSet(256, 2.5, 4, 7, (u, v) => {
    const wx = Math.sin(u * Math.PI * 16);
    const wy = Math.sin(v * Math.PI * 16);
    const weave = Math.max(Math.abs(wx), Math.abs(wy));
    const strand = fbm2D(u * 32, v * 32, 2, 1414, 32);
    const color = mixRGB([134, 102, 62], [204, 168, 108], weave * 0.75 + strand * 0.25);
    return {
      color,
      height: weave * 0.75 + strand * 0.2,
      rough: 0.92,
      ao: 0.45 + 0.55 * weave
    };
  });

  await step(0.74, 'Chiseling chabutra & talab sandstone…');
  const stone = buildPBRSet(256, 2.2, 3, 3, (u, v) => {
    const crack = worleyCrack2D(u * 5, v * 5, 1515, 5);
    const mortar = 1 - smoothstep(0.015, 0.055, crack);
    const speck = fbm2D(u * 16, v * 16, 4, 1616, 16);
    let color = mixRGB([164, 146, 122], [134, 118, 96], speck);
    color = mixRGB(color, [96, 84, 70], mortar * 0.72);
    return {
      color,
      height: speck * 0.45 - mortar * 0.4,
      rough: 0.85 + speck * 0.1,
      ao: 1 - mortar * 0.45
    };
  });

  await step(0.86, 'Growing neem, mango & banyan foliage…');
  const foliageNeem = buildLeafCard(256, 'neem');
  const foliageMango = buildLeafCard(256, 'mango');
  const foliageBanyan = buildLeafCard(256, 'banyan');
  const grassClump = buildLeafCard(256, 'grass');

  await step(0.94, 'Rippling talab water & glass kanche…');
  const rippleHeight = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const w1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.35;
      const w2 = Math.cos((u * 3 - v * 5) * Math.PI * 2) * 0.25;
      const n = fbm2D(u * 8, v * 8, 3, 1717, 8) * 0.4;
      rippleHeight[y * 256 + x] = w1 + w2 + n;
    }
  }
  const pondNormal = makeDataTexture(heightToNormalRGBA(rippleHeight, 256, 1.35), 256, false, 6, 6);

  const marbleMaps = [
    buildMarbleTexture(128, [26, 134, 86], [230, 248, 240], 11),
    buildMarbleTexture(128, [30, 102, 188], [220, 242, 255], 23),
    buildMarbleTexture(128, [196, 72, 42], [250, 224, 150], 37),
    buildMarbleTexture(128, [146, 56, 168], [244, 226, 252], 51)
  ];

  await step(1.0, 'Ready for the afternoon sun!');

  const allSets = [earth, mudPlaster, khaprail, bark, wood, charpai, stone];
  const singleTex = [foliageNeem, foliageMango, foliageBanyan, grassClump, pondNormal, ...marbleMaps];

  return {
    earth,
    mudPlaster,
    khaprail,
    bark,
    wood,
    charpai,
    stone,
    foliageNeem,
    foliageMango,
    foliageBanyan,
    grassClump,
    pondNormal,
    marbleMaps,
    dispose() {
      for (const s of allSets) {
        s.map.dispose();
        s.normalMap.dispose();
        s.roughnessMap.dispose();
        s.aoMap.dispose();
      }
      for (const t of singleTex) t.dispose();
    }
  };
}
