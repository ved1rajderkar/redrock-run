import * as THREE from 'three';
import { periodicNoise2D, periodicRidged2D } from './fractalNoise';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  dispose: () => void;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Converts a scalar heightfield (Float32Array in [0..1]) into a seamless
 * tangent-space normal map (NoColorSpace / linear) using Sobel gradients.
 */
function heightToNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = (x + size) % size;
    const wy = (y + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Generates multi-channel PBR textures for aircraft skin:
 * brushed directional metal grain, recessed panel seams, tiny flush rivets,
 * panel-to-panel tonal shift, metallic vs dielectric seam contrast.
 */
export function createAircraftPBR(
  variant: 'silver' | 'stealth',
  maxAnisotropy: number,
): PBRTextureSet {
  const size = 256;
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const mctx = metalCanvas.getContext('2d')!;

  const isSilver = variant === 'silver';
  // Base panel tiles (4x4 grid with subtle individual sheet tone & roughness shift)
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      const seed = hash(py * 7.3 + px * 13.7);
      const x0 = px * 64;
      const y0 = py * 64;

      if (isSilver) {
        const lum = 194 + Math.round((seed - 0.5) * 26);
        actx.fillStyle = `rgb(${lum}, ${lum + 6}, ${lum + 14})`;
        const rVal = 66 + Math.round(seed * 38); // ~0.26..0.41 brushed aluminum
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        const mVal = 224 + Math.round(seed * 24); // ~0.88..0.97 metal
        mctx.fillStyle = `rgb(${mVal},${mVal},${mVal})`;
      } else {
        const lum = 36 + Math.round((seed - 0.5) * 14);
        actx.fillStyle = `rgb(${lum}, ${lum + 4}, ${lum + 10})`;
        const rVal = 92 + Math.round(seed * 46); // ~0.36..0.54 satin stealth RAM coating
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        const mVal = 172 + Math.round(seed * 34); // ~0.67..0.81 semi-metallic composite
        mctx.fillStyle = `rgb(${mVal},${mVal},${mVal})`;
      }
      actx.fillRect(x0, y0, 64, 64);
      rctx.fillRect(x0, y0, 64, 64);
      mctx.fillRect(x0, y0, 64, 64);
    }
  }

  // Brushed directional metal micro-grain
  for (let y = 0; y < size; y++) {
    const streak = (hash(y * 1.91) - 0.5) * 0.08;
    const baseA = streak > 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.035)';
    actx.fillStyle = baseA;
    actx.fillRect(0, y, size, 1);

    const rShift = streak > 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    rctx.fillStyle = rShift;
    rctx.fillRect(0, y, size, 1);

    for (let x = 0; x < size; x++) {
      height[y * size + x] = 0.55 + streak * 0.6;
    }
  }

  // Recessed panel seams (darker albedo, higher roughness, lower metalness)
  for (let i = 0; i < size; i += 64) {
    actx.fillStyle = isSilver ? 'rgba(32, 46, 62, 0.42)' : 'rgba(6, 8, 12, 0.72)';
    actx.fillRect(0, i, size, 2);
    actx.fillRect(i, 0, 2, size);

    rctx.fillStyle = 'rgb(168, 168, 168)'; // rougher seam grime
    rctx.fillRect(0, i, size, 2);
    rctx.fillRect(i, 0, 2, size);

    mctx.fillStyle = 'rgb(64, 64, 64)'; // dielectric sealant in seam
    mctx.fillRect(0, i, size, 2);
    mctx.fillRect(i, 0, 2, size);

    for (let t = 0; t < size; t++) {
      height[i * size + t] = 0.1;
      height[((i + 1) % size) * size + t] = 0.22;
      height[t * size + i] = 0.1;
      height[t * size + ((i + 1) % size)] = 0.22;
    }
  }

  // Flush aircraft rivets along panel borders
  for (let p = 0; p < size; p += 64) {
    for (let d = 10; d < size; d += 16) {
      const pts = [
        [d, (p + 6) % size],
        [d, (p + 58) % size],
        [(p + 6) % size, d],
        [(p + 58) % size, d],
      ];
      for (const [rx, ry] of pts) {
        actx.fillStyle = isSilver ? 'rgba(46, 60, 76, 0.35)' : 'rgba(10, 12, 16, 0.5)';
        actx.fillRect(rx, ry, 2, 2);
        rctx.fillStyle = 'rgb(132, 132, 132)';
        rctx.fillRect(rx, ry, 2, 2);
        height[ry * size + rx] = 0.88;
        height[ry * size + ((rx + 1) % size)] = 0.78;
      }
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  metalnessMap.colorSpace = THREE.NoColorSpace;
  metalnessMap.wrapS = metalnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightToNormalTexture(height, size, 2.2, maxAnisotropy);

  return {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
    },
  };
}

/**
 * Generates high-resolution (512px) multi-channel PBR textures for the hero fighter jet:
 * - Authentic low-visibility naval ghost-grey tactical paint (dielectric satin coat)
 * - Chipped bare-aluminum wear along high-speed panel edges (high metalness + shiny roughness)
 * - Recessed panel seams, flush rivet rows, inspection hatches, exhaust/oil weathering streaks
 */
export function createHeroNavalPaintPBR(maxAnisotropy: number): PBRTextureSet {
  const size = 512;
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const mctx = metalCanvas.getContext('2d')!;

  // 8x4 asymmetric aircraft skin panels with subtle squadron repainted tonal shifts
  const cols = 4;
  const rows = 8;
  const pw = size / cols;
  const ph = size / rows;

  for (let py = 0; py < rows; py++) {
    for (let px = 0; px < cols; px++) {
      const seed = hash(py * 11.3 + px * 17.9 + 2.1);
      const x0 = px * pw;
      const y0 = py * ph;
      // Ghost-grey naval paint (#b9c4cf .. #cdd6df)
      const base = 186 + Math.round((seed - 0.5) * 28);
      actx.fillStyle = `rgb(${base}, ${base + 7}, ${base + 14})`;
      actx.fillRect(x0, y0, pw, ph);

      // Satin painted clearcoat roughness (~0.32..0.46)
      const rv = 82 + Math.round(seed * 36);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x0, y0, pw, ph);

      // Painted aluminum composite skin: metallic flake paint base (~0.24..0.38)
      const mv = 62 + Math.round(seed * 34);
      mctx.fillStyle = `rgb(${mv},${mv},${mv})`;
      mctx.fillRect(x0, y0, pw, ph);

      // Occasional darker tactical access hatch
      if (seed > 0.72) {
        actx.fillStyle = 'rgba(116, 128, 142, 0.38)';
        actx.fillRect(x0 + 18, y0 + 14, pw * 0.42, ph * 0.52);
        rctx.fillStyle = 'rgb(126,126,126)';
        rctx.fillRect(x0 + 18, y0 + 14, pw * 0.42, ph * 0.52);
        actx.strokeStyle = 'rgba(42, 52, 64, 0.55)';
        actx.lineWidth = 1.5;
        actx.strokeRect(x0 + 18, y0 + 14, pw * 0.42, ph * 0.52);
      }
    }
  }

  // Subtle brushed aluminum grain beneath paint + micro-surface height
  for (let y = 0; y < size; y++) {
    const streak = (hash(y * 2.31) - 0.5) * 0.06;
    actx.fillStyle = streak > 0 ? 'rgba(255,255,255,0.032)' : 'rgba(18,28,38,0.028)';
    actx.fillRect(0, y, size, 1);
    for (let x = 0; x < size; x++) {
      height[y * size + x] = 0.56 + streak * 0.55;
    }
  }

  // High-speed airflow oil / soot weathering streaks running backward (+Y)
  for (let i = 0; i < 64; i++) {
    const sx = Math.floor(hash(i * 19.7) * size);
    const sy = Math.floor(hash(i * 7.1) * size * 0.75);
    const len = 34 + Math.floor(hash(i * 23.3) * 96);
    const alpha = 0.06 + hash(i * 31.1) * 0.14;
    const grad = actx.createLinearGradient(0, sy, 0, sy + len);
    grad.addColorStop(0.0, `rgba(42, 38, 34, ${alpha})`);
    grad.addColorStop(1.0, 'rgba(42, 38, 34, 0)');
    actx.fillStyle = grad;
    actx.fillRect(sx, sy, 2 + (i % 3), len);

    // Oil sheen raises/lowers roughness slightly
    rctx.fillStyle = `rgba(148, 148, 148, ${alpha * 1.4})`;
    rctx.fillRect(sx, sy, 2 + (i % 3), len * 0.7);
  }

  // Recessed panel seams + chipped bare-metal edges right beside seams!
  for (let y = 0; y < size; y += ph) {
    actx.fillStyle = 'rgba(24, 32, 42, 0.55)';
    actx.fillRect(0, y, size, 2);
    rctx.fillStyle = 'rgb(178,178,178)';
    rctx.fillRect(0, y, size, 2);
    mctx.fillStyle = 'rgb(28,28,28)';
    mctx.fillRect(0, y, size, 2);

    // Subtle bare-aluminum paint wear specks along leading seam edge
    for (let x = 0; x < size; x += 6) {
      if (hash(x * 1.7 + y * 3.1) > 0.58) {
        actx.fillStyle = 'rgba(232, 238, 245, 0.62)';
        actx.fillRect(x, y + 2, 4, 2);
        rctx.fillStyle = 'rgb(46,46,46)'; // bare polished aluminum glint!
        rctx.fillRect(x, y + 2, 4, 2);
        mctx.fillStyle = 'rgb(238,238,238)'; // full metallic reflection!
        mctx.fillRect(x, y + 2, 4, 2);
      }
      height[y * size + x] = 0.08;
      if (y + 1 < size) height[(y + 1) * size + x] = 0.2;
    }
  }
  for (let x = 0; x < size; x += pw) {
    actx.fillStyle = 'rgba(24, 32, 42, 0.52)';
    actx.fillRect(x, 0, 2, size);
    rctx.fillStyle = 'rgb(178,178,178)';
    rctx.fillRect(x, 0, 2, size);
    mctx.fillStyle = 'rgb(28,28,28)';
    mctx.fillRect(x, 0, 2, size);

    for (let y = 0; y < size; y++) {
      height[y * size + x] = 0.08;
      if (x + 1 < size) height[y * size + x + 1] = 0.2;
    }
  }

  // Fine flush rivet rows flanking every panel seam
  for (let py = 0; py < size; py += ph) {
    for (let d = 8; d < size; d += 12) {
      const pts = [
        [d, (py + 6) % size],
        [d, (py + ph - 6) % size],
      ];
      for (const [rx, ry] of pts) {
        actx.fillStyle = 'rgba(34, 44, 56, 0.42)';
        actx.fillRect(rx, ry, 2, 2);
        rctx.fillStyle = 'rgb(118,118,118)';
        rctx.fillRect(rx, ry, 2, 2);
        mctx.fillStyle = 'rgb(185,185,185)'; // tiny bare metal fastener head
        mctx.fillRect(rx, ry, 2, 2);
        height[ry * size + rx] = 0.88;
      }
    }
  }

  // Crisp subtle tactical warning stencils along skin panels
  actx.fillStyle = 'rgba(38, 46, 56, 0.45)';
  actx.fillRect(pw + 22, ph * 2 + 20, 22, 3);
  actx.fillRect(pw * 2 + 16, ph * 5 + 18, 28, 3);
  actx.fillStyle = 'rgba(208, 128, 38, 0.55)';
  actx.fillRect(pw + 22, ph * 2 + 26, 12, 2);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  metalnessMap.colorSpace = THREE.NoColorSpace;
  metalnessMap.wrapS = metalnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightToNormalTexture(height, size, 2.5, maxAnisotropy);

  return {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
    },
  };
}

/**
 * Generates high-detail (256px) heat-blued ribbed titanium exhaust nozzle & shroud PBR maps.
 */
export function createTitaniumNozzlePBR(maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Authentic thermal temper oxidation gradient: bright titanium -> bronze-gold -> violet-blue -> soot lip
  const grad = actx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#727b86');
  grad.addColorStop(0.28, '#8a725c');
  grad.addColorStop(0.54, '#50648a');
  grad.addColorStop(0.76, '#433e52');
  grad.addColorStop(0.92, '#24252c');
  grad.addColorStop(1.0, '#14161a');
  actx.fillStyle = grad;
  actx.fillRect(0, 0, size, size);

  const rGrad = rctx.createLinearGradient(0, 0, 0, size);
  rGrad.addColorStop(0.0, 'rgb(42,42,42)'); // mirror-brushed machined titanium
  rGrad.addColorStop(0.62, 'rgb(68,68,68)');
  rGrad.addColorStop(1.0, 'rgb(196,196,196)'); // matte carbon soot exhaust lip
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, size, size);

  // Machined turkey-feather petal overlapping plates & actuator hinges
  const ribs = 16;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x0 = i * ribW;
    actx.fillStyle = 'rgba(10, 12, 16, 0.65)';
    actx.fillRect(x0, 0, 2, size);
    actx.fillStyle = 'rgba(218, 232, 250, 0.28)';
    actx.fillRect(x0 + 3, 0, 2, size);

    // Small raised actuator rivet ring mid-nozzle
    actx.fillStyle = 'rgba(24, 28, 34, 0.6)';
    actx.fillRect(x0 + ribW * 0.35, size * 0.42, 4, 8);

    for (let y = 0; y < size; y++) {
      for (let x = Math.floor(x0); x < Math.floor(x0 + ribW); x++) {
        const u = (x - x0) / ribW;
        height[y * size + (x % size)] = 0.22 + Math.sin(u * Math.PI) * 0.7;
      }
    }
  }

  // Circumferential lock collar ring
  actx.fillStyle = 'rgba(18, 22, 28, 0.65)';
  actx.fillRect(0, size * 0.24, size, 5);
  for (let x = 0; x < size; x++) {
    height[Math.floor(size * 0.24) * size + x] = 0.96;
    height[(Math.floor(size * 0.24) + 1) * size + x] = 0.96;
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightToNormalTexture(height, size, 3.2, maxAnisotropy);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates high-resolution (512px) seamless multi-channel PBR textures for rough,
 * ridged-fractal canyon rock:
 * - Periodic Musgrave ridged multifractal micro-height (razor fracture ribs & deep crevices)
 * - Sedimentary cross-bedded strata notches blended with vertical fracture seams
 * - Matte dry rock dust (~0.94) vs slightly glossy manganese desert-varnish rain streaks (~0.44)
 * - Crevice ambient darkening + quartz/mica mineral shimmer flecks
 */
export function createSandstonePBR(maxAnisotropy: number): PBRTextureSet {
  const size = 512;
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;
  const albedoImg = actx.createImageData(size, size);
  const aData = albedoImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  const roughImg = rctx.createImageData(size, size);
  const rData = roughImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const strataMacro = Math.sin(v * Math.PI * 2 * 4) * 0.5 + 0.5;
    const strataMid = Math.sin(v * Math.PI * 2 * 11 + 0.8) * 0.5 + 0.5;
    const strataFine = Math.sin(v * Math.PI * 2 * 23 + 2.1) * 0.5 + 0.5;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      // Mild domain warp so fracture lines curve naturally across sedimentary beds
      const warpX = (periodicNoise2D(u * 4, v * 4, 4, 4) - 0.5) * 0.08;
      const warpY = (periodicNoise2D(u * 4 + 1.7, v * 4 + 3.3, 4, 4) - 0.5) * 0.05;

      // Primary angular ridged rock ribs (anisotropic vertical emphasis for cliff cleavage)
      const ridgeBroad = periodicRidged2D(u + warpX, v + warpY, 4, 5);
      // Fine gritty sandstone fracture grain
      const ridgeFine = periodicRidged2D(u * 2 + 0.37, v * 2 + 0.61, 6, 4);
      // Deep jagged crack network (low troughs = dark crevices)
      const crackField = periodicRidged2D(u - warpX * 1.4, v + warpY * 0.6, 5, 3);
      const crackCrevice = Math.pow(Math.max(0, 1.0 - crackField * 1.55), 2.2);

      // Stepped horizontal sedimentary bedding displaced slightly by warp
      const strataDip = Math.sin((v + warpY * 1.2) * Math.PI * 2 * 7 + warpX * 8.0) * 0.5 + 0.5;
      const strata = strataMacro * 0.36 + strataMid * 0.28 + strataFine * 0.14 + strataDip * 0.22;

      // Combine ridged heightfield
      const h =
        ridgeBroad * 0.44 +
        ridgeFine * 0.24 +
        strata * 0.32 -
        crackCrevice * 0.34;
      const hClamped = Math.min(1.0, Math.max(0.0, h + 0.08));
      height[idx] = hClamped;

      // Baked cavity AO: ridges catch brighter sunlit dust, deep cracks stay dark
      const cavity = Math.min(1.0, Math.max(0.0, 0.56 + ridgeBroad * 0.26 + strata * 0.22 - crackCrevice * 0.46));
      const grain = (hash(y * 71.3 + x * 37.9) - 0.5) * 0.05;
      const lum = Math.min(255, Math.max(84, Math.round((cavity + grain) * 255)));

      aData[p4] = lum;
      aData[p4 + 1] = Math.min(255, Math.max(78, lum - 4));
      aData[p4 + 2] = Math.min(255, Math.max(72, lum - 9));
      aData[p4 + 3] = 255;

      // Matte dry rock dust (0.86..0.97) with slightly crisper fractured ridge edges (0.68..0.78)
      const rVal = Math.min(
        248,
        Math.max(152, Math.round((0.94 - ridgeBroad * 0.16 - ridgeFine * 0.07 + crackCrevice * 0.1) * 255)),
      );
      rData[p4] = rVal;
      rData[p4 + 1] = rVal;
      rData[p4 + 2] = rVal;
      rData[p4 + 3] = 255;
    }
  }

  actx.putImageData(albedoImg, 0, 0);
  rctx.putImageData(roughImg, 0, 0);

  // Winding dark manganese rain-runoff "desert varnish" — notably smoother & glossier (~0.42..0.56)
  for (let i = 0; i < 64; i++) {
    const x = Math.floor(hash(i * 5.7) * size);
    const w = 3 + Math.floor(hash(i * 9.3) * 10);
    const startY = Math.floor(hash(i * 3.1) * size * 0.35);
    const len = Math.floor(size * (0.4 + hash(i * 11.7) * 0.6));
    const alpha = 0.07 + hash(i * 17.3) * 0.18;

    const grad = actx.createLinearGradient(0, startY, 0, startY + len);
    grad.addColorStop(0, `rgba(38, 22, 16, ${alpha})`);
    grad.addColorStop(0.65, `rgba(48, 28, 18, ${alpha * 0.6})`);
    grad.addColorStop(1, 'rgba(48, 28, 18, 0)');
    actx.fillStyle = grad;
    actx.fillRect(x, startY, w, len);

    const rGrad = rctx.createLinearGradient(0, startY, 0, startY + len);
    rGrad.addColorStop(0, 'rgba(108, 108, 108, 0.72)');
    rGrad.addColorStop(1, 'rgba(232, 232, 232, 0)');
    rctx.fillStyle = rGrad;
    rctx.fillRect(x, startY, w, len);

    for (let dy = 0; dy < len; dy++) {
      const py = (startY + dy) % size;
      const fade = 1 - dy / len;
      for (let dx = 0; dx < w; dx++) {
        const px = (x + dx) % size;
        height[py * size + px] = Math.max(0, height[py * size + px] - 0.11 * fade);
      }
    }
  }

  // Tiny sunlit mineral quartz/mica flecks glinting on fractured rock crests
  for (let i = 0; i < 360; i++) {
    const cx = Math.floor(hash(i * 19.1) * size);
    const cy = Math.floor(hash(i * 23.9) * size);
    actx.fillStyle = 'rgba(255, 246, 228, 0.58)';
    actx.fillRect(cx, cy, 2, 1);
    rctx.fillStyle = 'rgb(72, 72, 72)';
    rctx.fillRect(cx, cy, 2, 1);
    height[cy * size + cx] = Math.min(1, height[cy * size + cx] + 0.16);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  // Stronger Sobel normal map accentuates razor-sharp fractured micro-ridges under golden sunlight
  const normalMap = heightToNormalTexture(height, size, 4.6, maxAnisotropy);
  normalMap.repeat.set(2, 2);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates multi-channel PBR maps for the bright turquoise canyon river:
 * smooth caustic troughs + ripple normal map + roughness variation.
 */
export function createWaterPBR(maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  actx.fillStyle = '#25a5cf';
  actx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(38, 38, 38)'; // crisp glossy water base (~0.15)
  rctx.fillRect(0, 0, size, size);

  // Seamless periodic harmonic wave heightfield
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const w1 = Math.sin(u * 2 + v * 3) * 0.3;
      const w2 = Math.sin(u * 5 - v * 2 + 1.2) * 0.22;
      const w3 = Math.cos(u * 3 + v * 7 + 0.7) * 0.14;
      const w4 = Math.sin(u * 8 - v * 5) * 0.08;
      height[y * size + x] = 0.5 + (w1 + w2 + w3 + w4) * 0.65;
    }
  }

  // Caustic light mottling & subtle foam crest streaks
  for (let i = 0; i < 42; i++) {
    const cx = hash(i * 3.1) * size;
    const cy = hash(i * 7.3) * size;
    const rx = 24 + hash(i * 5.7) * 32;
    const ry = 8 + hash(i * 11.1) * 14;
    const bright = hash(i * 13.7) > 0.42;
    actx.fillStyle = bright ? 'rgba(136, 232, 255, 0.14)' : 'rgba(12, 118, 158, 0.14)';
    actx.beginPath();
    actx.ellipse(cx, cy, rx, ry, (hash(i * 2.3) - 0.5) * 0.2, 0, Math.PI * 2);
    actx.fill();

    if (bright) {
      rctx.fillStyle = 'rgba(110, 110, 110, 0.28)'; // slightly rougher aerated crest
      rctx.beginPath();
      rctx.ellipse(cx, cy, rx * 0.7, ry * 0.5, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  for (let i = 0; i < 24; i++) {
    const x = hash(i * 19.3) * size;
    const y = hash(i * 23.7) * size;
    const len = 30 + hash(i * 29.1) * 58;
    actx.strokeStyle = 'rgba(222, 250, 255, 0.22)';
    actx.lineWidth = 1.5;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.quadraticCurveTo(x + (hash(i) - 0.5) * 10, y + len * 0.5, x, y + len);
    actx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 14);
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 14);

  const normalMap = heightToNormalTexture(height, size, 2.2, maxAnisotropy);
  normalMap.repeat.set(5, 16);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
