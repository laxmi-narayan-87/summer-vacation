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
  lushGrass: PBRSet;
  laterite: PBRSet;
  mudPlaster: PBRSet;
  khaprail: PBRSet;
  bark: PBRSet;
  wood: PBRSet;
  charpai: PBRSet;
  stone: PBRSet;
  foliageNeem: THREE.DataTexture;
  foliageMango: THREE.DataTexture;
  foliageBanyan: THREE.DataTexture;
  foliageBanana: THREE.DataTexture;
  foliagePalm: THREE.DataTexture;
  grassClump: THREE.DataTexture;
  paddyClump: THREE.DataTexture;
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
  species: 'neem' | 'mango' | 'banyan' | 'grass' | 'paddy' | 'banana' | 'palm'
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const rand = mulberry32(species.length * 911 + 41);

  interface LeafInstance {
    cx: number;
    cy: number;
    angle: number;
    len: number;
    wid: number;
    tint: number;
  }
  const leaves: LeafInstance[] = [];
  if (species === 'grass' || species === 'paddy') {
    const count = species === 'paddy' ? 20 : 26;
    for (let i = 0; i < count; i++) {
      leaves.push({
        cx: 0.1 + (i / (count - 1)) * 0.8 + (rand() - 0.5) * 0.04,
        cy: 0.02,
        angle: Math.PI * 0.5 + (rand() - 0.5) * (species === 'paddy' ? 0.28 : 0.52),
        len: species === 'paddy' ? 0.65 + rand() * 0.3 : 0.48 + rand() * 0.45,
        wid: species === 'paddy' ? 0.024 + rand() * 0.012 : 0.032 + rand() * 0.018,
        tint: rand()
      });
    }
  } else if (species !== 'banana' && species !== 'palm') {
    const count = species === 'neem' ? 28 : species === 'mango' ? 16 : 13;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const dist = 0.06 + rand() * 0.24;
      leaves.push({
        cx: 0.5 + Math.cos(a) * dist * 0.65,
        cy: 0.5 + Math.sin(a) * dist * 0.65,
        angle: a + (rand() - 0.5) * 0.4,
        len: species === 'neem' ? 0.21 + rand() * 0.09 : species === 'mango' ? 0.32 + rand() * 0.1 : 0.28 + rand() * 0.1,
        wid: species === 'neem' ? 0.06 : species === 'mango' ? 0.09 : 0.16,
        tint: rand()
      });
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let alpha = 0;
      let bestColor: RGB = species === 'grass' || species === 'paddy'
        ? [72, 138, 48]
        : [54, 118, 46];

      if (species === 'banana') {
        // Broad sweeping tropical banana leaf growing upward from v=0.04
        const dy = v - 0.04;
        if (dy >= 0 && dy <= 0.92) {
          const t = dy / 0.92;
          const halfW = 0.34 * Math.sin(Math.pow(t, 0.68) * Math.PI);
          const dx = u - 0.5;
          // Natural wind tear slits near leaf edges
          const slit = (Math.abs(v - 0.48) < 0.015 || Math.abs(v - 0.72) < 0.014) && Math.abs(dx) > 0.11;
          if (!slit && Math.abs(dx) < halfW) {
            alpha = 255;
            const rib = smoothstep(0.022, 0, Math.abs(dx));
            const vein = Math.sin((dy * 24 - Math.abs(dx) * 14) * Math.PI) * 0.5 + 0.5;
            const leafBase = mixRGB([52, 126, 38], [108, 168, 56], t * 0.65 + vein * 0.2);
            bestColor = mixRGB(leafBase, [154, 190, 88], rib * 0.65);
          }
        }
      } else if (species === 'palm') {
        // Pinnate feathery coconut palm frond along central stem (u = 0.5, v = 0.02..0.98)
        const dy = v - 0.02;
        if (dy >= 0 && dy <= 0.96) {
          const t = dy / 0.96;
          const dx = Math.abs(u - 0.5);
          // Central rachis
          if (dx < 0.018 * (1 - t * 0.5)) {
            alpha = 255;
            bestColor = [96, 136, 48];
          }
          // Angled leaflets
          const segFreq = 26;
          const proj = v * segFreq - dx * 18;
          const phase = proj - Math.floor(proj);
          const maxReach = 0.44 * Math.sin(Math.pow(t, 0.75) * Math.PI);
          if (dx >= 0.012 && dx <= maxReach && phase > 0.25 && phase < 0.78) {
            alpha = 255;
            bestColor = mixRGB([46, 114, 38], [102, 160, 58], dx / Math.max(0.05, maxReach));
          }
        }
      } else if (species === 'grass' || species === 'paddy') {
        for (const lf of leaves) {
          const dx = u - lf.cx;
          const dy = v - lf.cy;
          const along = dx * Math.cos(lf.angle) + dy * Math.sin(lf.angle);
          const across = -dx * Math.sin(lf.angle) + dy * Math.cos(lf.angle);
          if (along >= 0 && along <= lf.len) {
            const t = along / lf.len;
            const curveBend = t * t * 0.065 * (lf.cx < 0.5 ? -1 : 1);
            const halfW = lf.wid * (1 - t * 0.88);
            if (Math.abs(across - curveBend) < halfW) {
              alpha = 255;
              const baseGreen: RGB = species === 'paddy' ? [44, 128, 44] : [54, 122, 42];
              const tipGreen: RGB = species === 'paddy' ? [124, 178, 58] : [126, 172, 62];
              bestColor = mixRGB(baseGreen, tipGreen, smoothstep(0.15, 0.95, t) * (0.4 + lf.tint * 0.6));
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
                ? [42, 108, 38]
                : species === 'mango'
                  ? [36, 98, 34]
                  : [38, 102, 40];
              const sunCol: RGB = species === 'neem'
                ? [92, 152, 54]
                : species === 'mango'
                  ? [88, 146, 48]
                  : [82, 142, 54];
              const c = mixRGB(baseCol, sunCol, lf.tint * 0.65 + t * 0.35);
              bestColor = mixRGB(c, [144, 178, 86], midrib * 0.55);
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

  await step(0.08, 'Blending damp coastal laterite footpath…');
  // Rich damp coastal red-ochre Konkan earth (zero parched desert cracks)
  const earth = buildPBRSet(384, 1.7, 22, 22, (u, v) => {
    const n1 = fbm2D(u * 6, v * 6, 4, 101, 6);
    const grit = fbm2D(u * 24, v * 24, 3, 202, 24);
    const pebble = smoothstep(0.68, 0.85, fbm2D(u * 18, v * 18, 2, 311, 18));
    let color = mixRGB([164, 98, 62], [134, 76, 48], n1);
    color = mixRGB(color, [186, 124, 82], grit * 0.35);
    color = mixRGB(color, [118, 86, 68], pebble * 0.38);
    const height = n1 * 0.45 + grit * 0.3 + pebble * 0.25;
    return {
      color,
      height,
      rough: 0.78 + grit * 0.14,
      ao: 0.82 + n1 * 0.18
    };
  });

  await step(0.18, 'Spreading lush emerald doob meadow…');
  const lushGrass = buildPBRSet(384, 1.6, 24, 24, (u, v) => {
    const patch = fbm2D(u * 5, v * 5, 4, 412, 5);
    const blades = fbm2D(u * 28, v * 28, 3, 419, 28);
    let color = mixRGB([52, 114, 40], [88, 152, 56], patch * 0.6 + blades * 0.4);
    color = mixRGB(color, [68, 92, 42], smoothstep(0.74, 0.9, patch) * 0.22);
    return {
      color,
      height: blades * 0.65 + patch * 0.35,
      rough: 0.82 + blades * 0.12,
      ao: 0.74 + blades * 0.26
    };
  });

  await step(0.28, 'Quarrying porous red laterite stone…');
  const laterite = buildPBRSet(384, 2.8, 3, 2, (u, v) => {
    const cols = 3;
    const rows = 4;
    const rowIdx = Math.floor(v * rows);
    const staggeredU = (u * cols + (rowIdx % 2) * 0.5) % 1;
    const blockV = (v * rows) % 1;
    const mortar =
      staggeredU < 0.04 || staggeredU > 0.96 || blockV < 0.06 || blockV > 0.94 ? 1 : 0;
    const pores = smoothstep(0.55, 0.78, fbm2D(u * 22, v * 22, 3, 523, 22));
    const tone = fbm2D(u * 6, v * 6, 3, 541, 6);
    const moss = smoothstep(0.68, 0.88, fbm2D(u * 9, v * 9, 3, 557, 9)) * (1 - smoothstep(0.1, 0.5, v));
    let color = mixRGB([154, 66, 42], [116, 46, 30], tone * 0.7 + pores * 0.3);
    color = mixRGB(color, [82, 36, 26], pores * 0.42);
    color = mixRGB(color, [62, 108, 44], moss * 0.65);
    color = mixRGB(color, [196, 182, 156], mortar * 0.72);
    const height = (1 - mortar) * (0.6 - pores * 0.42 + tone * 0.2);
    return {
      color,
      height,
      rough: 0.88 - moss * 0.08,
      ao: mortar ? 0.58 : 0.62 + (1 - pores) * 0.38
    };
  });

  await step(0.38, 'Lime-washing Tharavadu walls & geru plinth…');
  const mudPlaster = buildPBRSet(384, 1.8, 2, 1, (u, v) => {
    const wash = fbm2D(u * 5, v * 5, 4, 404, 5);
    const fine = fbm2D(u * 18, v * 18, 3, 505, 18);
    // Warm red geru plinth border along lower wall edge (v near 0)
    const geruBand = 1 - smoothstep(0.12, 0.28, v + (wash - 0.5) * 0.08);
    let color = mixRGB([244, 236, 218], [226, 214, 190], wash * 0.65 + fine * 0.35);
    color = mixRGB(color, [164, 68, 42], geruBand * 0.94);
    const height = wash * 0.35 + fine * 0.25;
    return {
      color,
      height,
      rough: 0.84 + fine * 0.1,
      ao: 0.9 + (1 - geruBand) * 0.1
    };
  });

  await step(0.48, 'Firing Mangalore terracotta roof tiles…');
  const khaprail = buildPBRSet(384, 3.2, 6, 4, (u, v) => {
    const cols = 6;
    const rows = 4;
    const cu = (u * cols) % 1;
    const cv = (v * rows) % 1;
    const tileId = Math.floor(u * cols) * 13 + Math.floor(v * rows) * 31;
    const arch = Math.sin(cu * Math.PI);
    const overlapShadow = smoothstep(0.0, 0.18, cv);
    const grit = fbm2D(u * 16, v * 16, 3, 707 + tileId, 16);
    const moss = smoothstep(0.72, 0.86, fbm2D(u * 6, v * 6, 3, 809, 6));
    let color = mixRGB([184, 74, 38], [138, 52, 26], grit * 0.65);
    color = mixRGB(color, [66, 102, 44], moss * 0.32);
    color = mixRGB([74, 32, 18], color, 0.38 + 0.62 * overlapShadow);
    const height = arch * 0.65 * (0.4 + 0.6 * cv) + grit * 0.12;
    return {
      color,
      height,
      rough: 0.74 + grit * 0.18,
      ao: 0.42 + 0.58 * overlapShadow * (0.35 + 0.65 * arch)
    };
  });

  await step(0.58, 'Carving teakwood, banyan bark & charpai weave…');
  const bark = buildPBRSet(256, 2.8, 2, 3, (u, v) => {
    const ridge = fbm2D(u * 14, v * 3, 4, 909, 14);
    const fissure = worleyCrack2D(u * 10, v * 4, 1010, 10);
    const moss = smoothstep(0.64, 0.78, fbm2D(u * 8, v * 8, 3, 1111, 8));
    let color = mixRGB([86, 62, 42], [52, 38, 26], 1 - ridge);
    color = mixRGB(color, [74, 118, 52], moss * 0.45);
    return {
      color,
      height: ridge * 0.7 + fissure * 0.3,
      rough: 0.88,
      ao: 0.55 + 0.45 * smoothstep(0.05, 0.4, fissure)
    };
  });

  const wood = buildPBRSet(256, 1.8, 1, 2, (u, v) => {
    const grain = Math.sin((u * 14 + fbm2D(u * 4, v * 4, 3, 1212, 4) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm2D(u * 24, v * 6, 3, 1313, 24);
    const color = mixRGB([112, 70, 38], [72, 42, 22], grain * 0.65 + fine * 0.35);
    return {
      color,
      height: grain * 0.5 + fine * 0.3,
      rough: 0.68 + fine * 0.18,
      ao: 0.78 + grain * 0.22
    };
  });

  const charpai = buildPBRSet(256, 2.5, 4, 7, (u, v) => {
    const wx = Math.sin(u * Math.PI * 16);
    const wy = Math.sin(v * Math.PI * 16);
    const weave = Math.max(Math.abs(wx), Math.abs(wy));
    const strand = fbm2D(u * 32, v * 32, 2, 1414, 32);
    const color = mixRGB([142, 106, 64], [212, 174, 112], weave * 0.75 + strand * 0.25);
    return {
      color,
      height: weave * 0.75 + strand * 0.2,
      rough: 0.9,
      ao: 0.45 + 0.55 * weave
    };
  });

  await step(0.68, 'Dressing mossy Kalyani ghat stone…');
  const stone = buildPBRSet(256, 2.2, 3, 3, (u, v) => {
    const crack = worleyCrack2D(u * 5, v * 5, 1515, 5);
    const mortar = 1 - smoothstep(0.015, 0.055, crack);
    const speck = fbm2D(u * 16, v * 16, 4, 1616, 16);
    const moss = smoothstep(0.65, 0.85, fbm2D(u * 7, v * 7, 3, 1699, 7));
    let color = mixRGB([152, 136, 116], [122, 108, 92], speck);
    color = mixRGB(color, [68, 108, 48], moss * 0.42);
    color = mixRGB(color, [88, 78, 66], mortar * 0.7);
    return {
      color,
      height: speck * 0.45 - mortar * 0.4,
      rough: 0.84,
      ao: 1 - mortar * 0.45
    };
  });

  await step(0.82, 'Growing coconut palms, banana groves & paddy stalks…');
  const foliageNeem = buildLeafCard(256, 'neem');
  const foliageMango = buildLeafCard(256, 'mango');
  const foliageBanyan = buildLeafCard(256, 'banyan');
  const foliageBanana = buildLeafCard(256, 'banana');
  const foliagePalm = buildLeafCard(256, 'palm');
  const grassClump = buildLeafCard(256, 'grass');
  const paddyClump = buildLeafCard(256, 'paddy');

  await step(0.94, 'Rippling Kalyani pond & glass kanche…');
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

  await step(1.0, 'Ready for a lush Konkan afternoon!');

  const allSets = [earth, lushGrass, laterite, mudPlaster, khaprail, bark, wood, charpai, stone];
  const singleTex = [
    foliageNeem, foliageMango, foliageBanyan, foliageBanana, foliagePalm,
    grassClump, paddyClump, pondNormal, ...marbleMaps
  ];

  return {
    earth,
    lushGrass,
    laterite,
    mudPlaster,
    khaprail,
    bark,
    wood,
    charpai,
    stone,
    foliageNeem,
    foliageMango,
    foliageBanyan,
    foliageBanana,
    foliagePalm,
    grassClump,
    paddyClump,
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
