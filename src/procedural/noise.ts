/**
 * Deterministic seeded PRNG + 2D value/gradient noise, fBm, and Worley cellular noise
 * used across both terrain heightfields and procedural PBR texture synthesis.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function valueNoise2D(x: number, y: number, seed = 1337, period = 0): number {
  const ix0 = Math.floor(x);
  const iy0 = Math.floor(y);
  const fx = x - ix0;
  const fy = y - iy0;

  const wrap = (v: number, p: number): number => {
    if (p <= 0) return v;
    const m = v % p;
    return m < 0 ? m + p : m;
  };

  const x0 = wrap(ix0, period);
  const y0 = wrap(iy0, period);
  const x1 = wrap(ix0 + 1, period);
  const y1 = wrap(iy0 + 1, period);

  const u = fade(fx);
  const v = fade(fy);

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x1, y0, seed);
  const n01 = hash2D(x0, y1, seed);
  const n11 = hash2D(x1, y1, seed);

  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
}

/**
 * Tileable (when period > 0) multi-octave fractal Brownian motion in [0, 1].
 */
export function fbm2D(
  x: number,
  y: number,
  octaves = 4,
  seed = 1337,
  period = 0
): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, y * freq, seed + i * 97, period > 0 ? period * freq : 0);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }

  return value / norm;
}

/**
 * Tileable Worley F2-F1 cellular crack distance in [0, ~1].
 * Low values trace mud cracks, stone mortar, or bark fissures.
 */
export function worleyCrack2D(x: number, y: number, seed = 42, period = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);

  const wrap = (v: number, p: number): number => {
    if (p <= 0) return v;
    const m = v % p;
    return m < 0 ? m + p : m;
  };

  let d1 = 99;
  let d2 = 99;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = wrap(ix + ox, period);
      const cy = wrap(iy + oy, period);
      const px = ix + ox + hash2D(cx, cy, seed);
      const py = iy + oy + hash2D(cx, cy, seed + 7919);
      const dx = px - x;
      const dy = py - y;
      const dist = Math.hypot(dx, dy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }

  return Math.max(0, Math.min(1, d2 - d1));
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
