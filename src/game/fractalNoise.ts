/**
 * Procedural noise & Musgrave ridged multifractal utilities for canyon terrain.
 * Deterministic and GC-free so segments stitch seamlessly across boundaries.
 */

export function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function hash2(ix: number, iy: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function hash3(ix: number, iy: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smooth(t: number): number {
  // Quintic Hermite interpolation removes grid-aligned crease artifacts
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Smooth 2D value noise in [0, 1]. */
export function noise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Smooth 3D value noise in [0, 1] for seamless rock faces without planar stretching. */
export function noise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * fx;
  const nx10 = n010 + (n110 - n010) * fx;
  const nx01 = n001 + (n101 - n001) * fx;
  const nx11 = n011 + (n111 - n011) * fx;

  const nxy0 = nx00 + (nx10 - nx00) * fy;
  const nxy1 = nx01 + (nx11 - nx01) * fy;

  return nxy0 + (nxy1 - nxy0) * fz;
}

/** Tileable 2D value noise with integer period (px, py) for seamless PBR textures. */
export function periodicNoise2D(x: number, y: number, px: number, py: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);

  const wrap = (v: number, p: number) => ((v % p) + p) % p;
  const x0 = wrap(ix, px);
  const x1 = wrap(ix + 1, px);
  const y0 = wrap(iy, py);
  const y1 = wrap(iy + 1, py);

  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);

  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Multi-octave fractional Brownian motion in [0, 1]. */
export function fbm2D(x: number, y: number, octaves = 4, lacunarity = 2.04, gain = 0.48): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2D(x * freq, y * freq) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return value / norm;
}

/**
 * Musgrave Ridged Multifractal 2D in [0, 1]:
 * Produces razor-sharp rock ridges separated by deep carved gullies.
 * Each successive octave is weighted by the previous ridge signal so flat valleys
 * remain smooth while protruding crests sprout craggy sub-ridges and fractured fins.
 */
export function ridgedMultifractal2D(
  x: number,
  y: number,
  octaves = 5,
  lacunarity = 2.12,
  gain = 0.54,
  offset = 1.0,
): number {
  let sum = 0;
  let weight = 1.0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;

  // Rotate coordinates slightly each octave to eliminate axis-aligned grid lines
  const cosR = 0.8;
  const sinR = 0.6;
  let px = x;
  let py = y;

  for (let i = 0; i < octaves; i++) {
    const n = noise2D(px * freq, py * freq) * 2.0 - 1.0;
    let signal = offset - Math.abs(n);
    signal = signal < 0 ? 0 : signal;
    signal *= signal; // sharpen crests into craggy ridges
    signal *= weight;

    weight = signal * 2.0;
    if (weight > 1.0) weight = 1.0;
    if (weight < 0.0) weight = 0.0;

    sum += signal * amp;
    norm += amp;

    // Subtle rotation + frequency jump
    const nx = cosR * px - sinR * py;
    const ny = sinR * px + cosR * py;
    px = nx;
    py = ny;
    freq *= lacunarity;
    amp *= gain;
  }

  return Math.min(1.0, Math.max(0.0, sum / norm));
}

/**
 * Domain-warped ridged multifractal 2D: bends fracture lines organically like
 * sedimentary sandstone twisted by wind, rain, and tectonic shear.
 */
export function warpedRidged2D(
  x: number,
  y: number,
  octaves = 5,
  warpStrength = 1.15,
): number {
  const wx = (fbm2D(x * 0.65 + 3.1, y * 0.65 + 7.4, 2) - 0.5) * 2.0 * warpStrength;
  const wy = (fbm2D(x * 0.65 + 11.7, y * 0.65 + 2.3, 2) - 0.5) * 2.0 * warpStrength;
  return ridgedMultifractal2D(x + wx, y + wy, octaves);
}

/**
 * Musgrave Ridged Multifractal 3D in [0, 1] for uniform fractured rock on
 * boulders, hoodoos, arches, and mesa flanks without UV stretching.
 */
export function ridgedMultifractal3D(
  x: number,
  y: number,
  z: number,
  octaves = 4,
  lacunarity = 2.08,
  gain = 0.52,
): number {
  let sum = 0;
  let weight = 1.0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const n = noise3D(x * freq, y * freq, z * freq) * 2.0 - 1.0;
    let signal = 1.0 - Math.abs(n);
    signal = signal < 0 ? 0 : signal;
    signal *= signal;
    signal *= weight;

    weight = signal * 2.0;
    if (weight > 1.0) weight = 1.0;
    if (weight < 0.0) weight = 0.0;

    sum += signal * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }

  return Math.min(1.0, Math.max(0.0, sum / norm));
}

/**
 * Seamless periodic ridged multifractal 2D in [0, 1] for tiling PBR normal/roughness maps.
 * basePeriod must be an integer; each octave scales the period by integer factor 2.
 */
export function periodicRidged2D(
  u: number,
  v: number,
  basePeriod: number,
  octaves = 5,
): number {
  let sum = 0;
  let weight = 1.0;
  let amp = 0.54;
  let period = basePeriod;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const n = periodicNoise2D(u * period, v * period, period, period) * 2.0 - 1.0;
    let signal = 1.0 - Math.abs(n);
    signal = signal < 0 ? 0 : signal;
    signal *= signal;
    signal *= weight;

    weight = Math.min(1.0, Math.max(0.0, signal * 2.0));
    sum += signal * amp;
    norm += amp;
    period *= 2;
    amp *= 0.52;
  }

  return Math.min(1.0, Math.max(0.0, sum / norm));
}

/**
 * Hard/soft sedimentary layer resistance profile (0 = recessed soft shale notch,
 * 1 = protruding resistant caprock ledge) with subtle geological tilt & stepped shelves.
 */
export function strataHardness(heightY: number, worldZ: number): number {
  const dip =
    Math.sin(worldZ * 0.011) * 2.9 +
    (fbm2D(worldZ * 0.025, 3.1, 2) - 0.5) * 3.4;
  const h = heightY + dip;
  const broad = Math.sin(h * 0.34) * 0.45 + 0.5;
  const fine = Math.sin(h * 0.94 + 1.4) * 0.3 + 0.5;
  const sharp = Math.pow(Math.sin(h * 2.15 + 0.6) * 0.5 + 0.5, 0.7);
  // Subtle terraced shelf compression so hard beds form crisp rock steps
  const raw = broad * 0.52 + fine * 0.3 + sharp * 0.18;
  const terraced = raw + Math.sin(raw * Math.PI * 3.0) * 0.045;
  return Math.min(1.0, Math.max(0.0, terraced));
}
