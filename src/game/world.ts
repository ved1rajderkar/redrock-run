import * as THREE from 'three';
import {
  fbm2D,
  hash1,
  ridgedMultifractal2D,
  ridgedMultifractal3D,
  strataHardness,
  warpedRidged2D,
} from './fractalNoise';
import { LandmarkAssets } from './landmarks';
import { createGlowSpriteTexture } from './models';
import { createSandstonePBR, PBRTextureSet } from './pbrTextures';
import { SunRaySystem } from './sunRays';
import {
  BIOME_PALETTES,
  BiomeId,
  BiomePalette,
  CanyonWater,
  evalCanyonCenterX,
  evalCanyonSlopeX,
} from './water';

export type LandmarkKind = 'arch' | 'bridge' | 'tunnel_entry' | 'tunnel_exit';

export interface ArchData {
  id: number;
  kind: LandmarkKind;
  z: number;
  centerX: number;
  bottomY: number;
  passed: boolean;
  halfGap: number;
  bonus: number;
  label: string;
}

export interface PillarObstacle {
  x: number;
  localX: number;
  z: number;
  halfW: number;
  topY: number;
  halfD: number;
  segmentIndex: number;
}

type SegmentType = 'canyon' | 'arch' | 'bridge' | 'tunnel_entry' | 'tunnel' | 'tunnel_exit';

interface CanyonSegment {
  group: THREE.Group;
  z: number;
  type: SegmentType;
  biome: BiomeId;
  arch: ArchData | null;
  pillars: PillarObstacle[];
  customGeos: THREE.BufferGeometry[];
}

const SEGMENT_LENGTH = 36;
const SEGMENT_COUNT = 12;
const BASE_HALF_WIDTH = 22;

const hash = hash1;

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#62add9');
  grad.addColorStop(0.38, '#8ac4e0');
  grad.addColorStop(0.56, '#b7d7e6');
  grad.addColorStop(0.74, '#a6c4d4');
  grad.addColorStop(1.0, '#26a6d1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftFoamTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(235,246,248,0.65)');
  grad.addColorStop(0.75, 'rgba(220,236,240,0.22)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a rough, ridged-multifractal canyon cliff wall:
 * - Domain-warped Musgrave ridged multifractal vertical fins & deep rain-cut gullies
 * - Differential wind-carved sedimentary strata shelves & river-level basal undercut
 * - Multi-tier jagged canyon rim & back-ridge massif replacing the flat plateau slab
 * - Baked vertex ridge highlights & crevice ambient occlusion
 */
function buildCliffWallGeometry(
  side: -1 | 1,
  wallOffset: number,
  segLen: number,
  seedIndex: number,
  palette: BiomePalette,
): THREE.BufferGeometry {
  const segsZ = 24;
  const faceRows = 17; // 0..17 vertical cliff face
  const backRows = 3; // 18..20 receding terraced canyon rim & craggy back-ridges
  const segsY = faceRows + backRows;
  const worldZStart = -seedIndex * segLen;
  const sideOffset = side < 0 ? 0 : 213.7;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const colorWaterline = new THREE.Color(palette.cliffBase);
  const colorSand = new THREE.Color(palette.bankSand);
  const colorVarnish = new THREE.Color(palette.cliffVarnish);
  const colorDeepCrevice = new THREE.Color(palette.cliffVarnish).multiplyScalar(0.62);
  const colorTalus = new THREE.Color(palette.cliffMid).lerp(colorWaterline, 0.25);
  const colorMid = new THREE.Color(palette.cliffMid);
  const colorCap = new THREE.Color(palette.cliffCap);
  const colorRim = new THREE.Color(palette.cliffRim);
  const _c = new THREE.Color();

  const overlapLen = segLen + 4.4;

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY;
    for (let iz = 0; iz <= segsZ; iz++) {
      const u = iz / segsZ;
      const localZ = (u - 0.5) * overlapLen;
      const worldZ = worldZStart + localZ + sideOffset;

      // Ridged multifractal canyon skyline silhouette (sharp peaks + rain-cut saddles)
      const rimMacro = fbm2D(worldZ * 0.018, 4.7, 3);
      const rimCrag = ridgedMultifractal2D(worldZ * 0.048, 2.3, 4);
      const maxH = 34 + rimMacro * 24 + rimCrag * 16;

      let x: number;
      let y: number;
      let ridgeMask = 0.5;
      let creviceMask = 0;
      let hardness = 0.5;
      let talusMask = 0;

      if (iy > faceRows) {
        // Multi-tier rough ridged canyon rim stepping up into distant jagged rock ridges
        const backStep = iy - faceRows; // 1..3
        const backFrac = backStep / backRows;
        const distOut = 4.5 + Math.pow(backFrac, 1.55) * 56.0;
        const ridgeH = warpedRidged2D(worldZ * 0.046 + backStep * 1.1, backStep * 1.65, 5, 0.9);
        const subTerrace = ridgedMultifractal2D(worldZ * 0.09, backStep * 0.9, 4);

        x = side * (wallOffset + distOut + (1.0 - ridgeH) * 4.2);
        y = maxH + backFrac * 18.0 * (0.3 + ridgeH * 0.85) + (subTerrace - 0.4) * 5.8;
        ridgeMask = ridgeH;
        creviceMask = Math.pow(Math.max(0, 1.0 - subTerrace * 1.4), 1.8) * 0.7;
        hardness = 0.9;
      } else {
        const faceV = iy / faceRows;
        y = faceV * maxH - 2.8;

        // 1. Differential wind erosion: stepped hard caprock ledges vs soft recessed shale notches
        hardness = strataHardness(y, worldZ);
        const strataRecess = (1.0 - hardness) * 3.8;

        // 2. River + wind basal undercut hollow right above the waterline
        const undercut = Math.exp(-Math.pow((y - 3.0) / 3.0, 2)) * 2.1;

        // 3. Domain-warped ridged multifractal vertical fins & deep rain-carved gullies
        const broadButtress = warpedRidged2D(worldZ * 0.042, faceV * 0.82, 5, 1.2);
        const sharpCrag = ridgedMultifractal2D(worldZ * 0.115 + 7.2, faceV * 1.95 + 1.4, 4);
        const finProtrusion = (broadButtress * 0.68 + sharpCrag * 0.32);

        // Crevices carve deep INTO the cliff (+side), sharp ridges jut OUT (-side)
        const ridgeDisplace = (0.52 - finProtrusion) * (6.2 + faceV * 4.8);
        ridgeMask = finProtrusion;
        creviceMask = Math.pow(Math.max(0, 1.0 - broadButtress * 1.38), 1.95);
        const creviceCarve = creviceMask * (2.6 + faceV * 3.4);

        // 4. Alluvial sandy/talus debris apron fanning into the river
        talusMask = THREE.MathUtils.clamp(1.0 - faceV * 3.6, 0, 1);
        const talusOut = Math.pow(talusMask, 1.5) * (4.6 + finProtrusion * 3.4);

        // 5. Stepped outward canyon flare rising from river channel to jagged rim
        const canyonFlare = Math.pow(faceV, 1.2) * 6.4;

        // Resistant jutting caprock shelf near the cliff lip
        const lipOverhang = iy === faceRows ? -1.4 : 0;

        x =
          side *
          (wallOffset +
            canyonFlare +
            strataRecess +
            undercut +
            ridgeDisplace +
            creviceCarve -
            talusOut +
            lipOverhang);
      }

      positions.push(x, y, localZ);
      // Higher UV frequency pairs cleanly with the 512px ridged rock normal map
      uvs.push(u * 1.4, v * 2.1);

      // Sedimentary + ridged-fractal vertex shading (ridge highlights + crevice AO)
      if (iy > faceRows) {
        _c.lerpColors(colorCap, colorRim, Math.min(1, 0.35 + ridgeMask * 0.65));
        if (creviceMask > 0.15) {
          _c.lerp(colorVarnish, Math.min(0.55, creviceMask * 0.62));
        }
      } else if (y < 1.5) {
        _c.lerpColors(colorSand, colorTalus, THREE.MathUtils.clamp((y + 0.6) / 2.6, 0, 1));
      } else if (y < 3.4) {
        _c.lerpColors(colorWaterline, colorTalus, THREE.MathUtils.clamp((y - 1.4) / 2.0, 0, 1));
      } else {
        // Hard ledges & protruding fractal ridges catch warm sunlit sandstone/ochre
        const litMix = THREE.MathUtils.clamp(hardness * 0.56 + ridgeMask * 0.44, 0, 1);
        _c.lerpColors(colorMid, colorCap, litMix);

        // Slight rim glow right along the razor-sharp top cliff lip
        if (iy >= faceRows - 1) {
          _c.lerp(colorRim, 0.38);
        }
        // Soften lower slopes with deposited talus scree
        if (talusMask > 0.05) {
          _c.lerp(colorTalus, talusMask * 0.5);
        }
        // Deep gullies & fracture creases receive dark mineral varnish & ambient occlusion
        if (creviceMask > 0.12) {
          _c.lerp(colorDeepCrevice, THREE.MathUtils.clamp((creviceMask - 0.12) * 0.92, 0, 0.68));
        }
      }

      colors.push(_c.r, _c.g, _c.b);
    }
  }

  const row = segsZ + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let iz = 0; iz < segsZ; iz++) {
      const a = iy * row + iz;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      if (side < 0) {
        // Left cliff wall: inward normal (+X) and top plateau normal (+Y)
        indices.push(a, d, b, a, c, d);
      } else {
        // Right cliff wall: inward normal (-X) and top plateau normal (+Y)
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a rough, ridged-fractal natural rock arch:
 * - Thinned wind-worn center span expanding smoothly into heavy flared cliff buttresses
 * - 3D ridged multifractal displacement for chiseled underside alcoves & jagged rock crest
 * - Biome-matched vertex shading with dark underside AO and sunlit upper ridge highlight
 */
function buildNaturalArchGeometry(
  spanHalfW: number,
  clearanceY: number,
  seed: number,
  palette: BiomePalette,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(spanHalfW + 9), -2.5, 0),
    new THREE.Vector3(-(spanHalfW + 2.2), clearanceY * 0.62, (hash(seed + 1) - 0.5) * 1.4),
    new THREE.Vector3(-spanHalfW * 0.54, clearanceY + 2.6, (hash(seed + 2) - 0.5) * 1.6),
    new THREE.Vector3(0, clearanceY + 4.3, 0),
    new THREE.Vector3(spanHalfW * 0.54, clearanceY + 2.6, (hash(seed + 3) - 0.5) * 1.6),
    new THREE.Vector3(spanHalfW + 2.2, clearanceY * 0.62, (hash(seed + 4) - 0.5) * 1.4),
    new THREE.Vector3(spanHalfW + 9, -2.5, 0),
  ]);

  const tubSegs = 40;
  const radSegs = 14;
  const geo = new THREE.TubeGeometry(curve, tubSegs, 4.5, radSegs, false);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cUnder = new THREE.Color(palette.cliffVarnish).multiplyScalar(0.8);
  const cMid = new THREE.Color(palette.cliffMid);
  const cTop = new THREE.Color(palette.cliffCap);
  const cRim = new THREE.Color(palette.cliffRim);
  const _c = new THREE.Color();
  const _center = new THREE.Vector3();

  const ringStride = radSegs + 1;
  for (let tIdx = 0; tIdx <= tubSegs; tIdx++) {
    const t = tIdx / tubSegs;
    curve.getPointAt(t, _center);

    const edgeFactor = Math.abs(t * 2.0 - 1.0);
    const thicknessScale = 0.65 + Math.pow(edgeFactor, 1.75) * 0.88;

    for (let rIdx = 0; rIdx <= radSegs; rIdx++) {
      const i = tIdx * ringStride + rIdx;
      const ox = pos.getX(i) - _center.x;
      const oy = pos.getY(i) - _center.y;
      const oz = pos.getZ(i) - _center.z;

      const worldY = _center.y + oy * thicknessScale;
      const hHard = strataHardness(worldY, seed * 19 + _center.x * 0.8);
      const ridge = ridgedMultifractal3D(
        (_center.x + ox) * 0.17 + seed * 0.7,
        worldY * 0.22,
        (_center.z + oz) * 0.19,
        4,
      );
      const radMod = thicknessScale * (0.76 + hHard * 0.26 + (ridge - 0.35) * 0.48);

      const nx = _center.x + ox * radMod;
      const ny = _center.y + oy * radMod * 0.84;
      const nz = _center.z + oz * radMod * 1.24;

      pos.setXYZ(i, nx, ny, nz);

      const vShade = THREE.MathUtils.clamp((oy / 4.5 + 1.0) * 0.5, 0, 1);
      if (vShade < 0.42) {
        _c.lerpColors(cUnder, cMid, vShade / 0.42);
      } else {
        _c.lerpColors(cMid, cTop, (vShade - 0.42) / 0.58);
      }
      // Sharp sunlit mineral crests vs darkened fracture valleys
      if (ridge > 0.58) {
        _c.lerp(cRim, (ridge - 0.58) * 0.75);
      } else if (ridge < 0.28 || hHard < 0.35) {
        _c.lerp(cUnder, Math.min(0.65, (0.35 - Math.min(ridge, hHard)) * 1.4));
      }
      colors[i * 3] = _c.r;
      colors[i * 3 + 1] = _c.g;
      colors[i * 3 + 2] = _c.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a rough ridged-fractal desert hoodoo / eroded canyon spire:
 * sharp fluted vertical rock fins, overhanging jagged caprock slab, crevice AO shading.
 */
function buildErodedHoodoo(
  radius: number,
  height: number,
  seed: number,
  palette: BiomePalette,
): THREE.BufferGeometry {
  const radSegs = 16;
  const hSegs = 14;
  const geo = new THREE.CylinderGeometry(radius, radius, height, radSegs, hSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cBot = new THREE.Color(palette.cliffBase);
  const cNeck = new THREE.Color(palette.cliffMid);
  const cCap = new THREE.Color(palette.cliffCap);
  const cCrevice = new THREE.Color(palette.cliffVarnish).multiplyScalar(0.75);
  const _c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const v = THREE.MathUtils.clamp((y + height * 0.5) / height, 0, 1);

    // Real hoodoo profile: flared talus base, pinched wind-cut waist, jutting caprock
    let profile = 1.0;
    if (v < 0.24) {
      profile = 1.42 - v * 2.25;
    } else if (v < 0.72) {
      profile = 0.65 + Math.sin((v - 0.24) * Math.PI * 4.4 + seed) * 0.16;
    } else if (v < 0.93) {
      profile = 0.94 + (v - 0.72) * 1.18;
    } else {
      profile = 0.9;
    }

    // 3D ridged multifractal vertical fins & fractured strata ribs (seamless around seam!)
    const ridge = ridgedMultifractal3D(
      x * 0.42 + seed * 1.7,
      y * 0.24,
      z * 0.42 - seed * 1.1,
      4,
    );
    const hard = strataHardness(y + height * 0.5, seed * 13);
    const rMod = profile * (0.76 + ridge * 0.42 + (hard - 0.5) * 0.18);

    x *= rMod;
    z *= rMod;
    if (v > 0.95) {
      y += (ridgedMultifractal2D(x * 0.4 + seed, z * 0.4, 3) - 0.35) * 0.85;
    }

    pos.setXYZ(i, x, y, z);

    if (v < 0.24) _c.lerpColors(cBot, cNeck, v / 0.24);
    else if (v < 0.74) _c.lerpColors(cNeck, cCap, Math.min(1, ridge * 0.85));
    else _c.lerpColors(cCap, cNeck, (1.0 - ridge) * 0.35);

    if (ridge < 0.28) {
      _c.lerp(cCrevice, Math.min(0.6, (0.28 - ridge) * 2.0));
    }

    colors[i * 3] = _c.r;
    colors[i * 3 + 1] = _c.g;
    colors[i * 3 + 2] = _c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a rough fractured talus boulder using 3D ridged multifractal displacement
 * with baked crevice AO and sunlit upper rock facets.
 */
function buildBoulderGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cCrevice = new THREE.Color(0x5b4a42);
  const cBase = new THREE.Color(0xa6948a);
  const cCrest = new THREE.Color(0xf0dfd0);
  const _c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const invR = 1.0 / Math.max(0.001, Math.hypot(ox, oy, oz));
    const nx = ox * invR;
    const ny = oy * invR;
    const nz = oz * invR;

    const ridge = ridgedMultifractal3D(
      nx * 1.45 + seed * 3.1,
      ny * 1.65 + seed * 1.3,
      nz * 1.45 - seed * 2.7,
      4,
    );
    // Planar sandstone cleavage flattens top/bottom slightly like split cliff blocks
    const cleavage = 0.72 + ridge * 0.48;
    const ySquash = ny > 0.25 ? 0.56 : ny < -0.25 ? 0.48 : 0.74;

    pos.setXYZ(
      i,
      ox * cleavage * 1.18,
      Math.max(-radius * 0.3, oy * cleavage * ySquash),
      oz * cleavage,
    );

    const topShade = THREE.MathUtils.clamp((ny + 0.65) * 0.7, 0, 1);
    _c.lerpColors(cCrevice, cBase, THREE.MathUtils.clamp(ridge * 0.75 + topShade * 0.35, 0, 1));
    if (ridge > 0.58 && ny > -0.1) {
      _c.lerp(cCrest, (ridge - 0.58) * 1.15);
    }
    colors[i * 3] = _c.r;
    colors[i * 3 + 1] = _c.g;
    colors[i * 3 + 2] = _c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export class CanyonWorld {
  public readonly group = new THREE.Group();
  public readonly water: CanyonWater;
  public readonly sandstonePBR: PBRTextureSet;
  public readonly skyMesh: THREE.Mesh;
  public readonly riverHalfWidth = BASE_HALF_WIDTH;

  private readonly cliffMat: THREE.MeshStandardMaterial;
  private readonly boulderMat: THREE.MeshStandardMaterial;
  private readonly distantMesaMat: THREE.MeshStandardMaterial;
  private readonly foamMat: THREE.MeshBasicMaterial;
  private readonly beaconPostMat: THREE.MeshStandardMaterial;
  private readonly beaconBulbMat: THREE.MeshBasicMaterial;
  private readonly beaconGlowTex: THREE.CanvasTexture;
  private readonly beaconGlowMat: THREE.SpriteMaterial;
  private readonly beaconPostGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.5, 6);
  private readonly beaconBulbGeo = new THREE.SphereGeometry(0.42, 10, 8);
  private readonly sunRays = new SunRaySystem();
  private readonly dustPoints: THREE.Points;
  private readonly dustPositions: Float32Array;
  private readonly dustCount = 320;
  private readonly foamTex: THREE.CanvasTexture;
  private readonly bushGeo = new THREE.DodecahedronGeometry(0.95, 0);
  private readonly bushMat: THREE.MeshStandardMaterial;
  private readonly foamRingGeo = new THREE.PlaneGeometry(3.2, 3.2);
  private readonly landmarks: LandmarkAssets;
  private readonly segments: CanyonSegment[] = [];
  private readonly distantGroup = new THREE.Group();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private archIdCounter = 1;
  private spawnCounter = 0;

  // Dynamic surprise progression state
  private seedPhase = 0;
  private spawnBiome: BiomeId = 'redrock';
  private tunnelQueue: SegmentType[] = [];
  private segmentsUntilTunnel = 11;
  private lastBridgeSpawn = -10;
  private lastWaterfallSpawn = -10;
  private readonly biomeOrder: BiomeId[] = ['redrock', 'emerald', 'basalt', 'ice'];
  private readonly curDeep = new THREE.Color(BIOME_PALETTES.redrock.deepWater);
  private readonly curMid = new THREE.Color(BIOME_PALETTES.redrock.midWater);
  private readonly curShallow = new THREE.Color(BIOME_PALETTES.redrock.shallowWater);
  private readonly curCliffLow = new THREE.Color(BIOME_PALETTES.redrock.cliffLow);
  private readonly curCliffHigh = new THREE.Color(BIOME_PALETTES.redrock.cliffHigh);
  private readonly curSubsurface = new THREE.Color(BIOME_PALETTES.redrock.subsurface);
  private readonly curSkyTop = new THREE.Color(BIOME_PALETTES.redrock.skyTop);
  private readonly curSkyHorizon = new THREE.Color(BIOME_PALETTES.redrock.skyHorizon);
  private readonly curFog = new THREE.Color(BIOME_PALETTES.redrock.fogColor);
  private readonly targetColor = new THREE.Color();

  public travelDist = 0;
  public currentBiome: BiomeId = 'redrock';
  public tunnelFactor = 0;
  public rapidsFactor = 0;
  public currentWaveScale = 1.0;
  public pendingBiomeBanner: string | null = null;
  public activeArches: ArchData[] = [];
  public activePillars: PillarObstacle[] = [];

  public curveXAt(screenZ: number): number {
    const s = this.travelDist - screenZ;
    return (
      evalCanyonCenterX(s, this.seedPhase) -
      evalCanyonCenterX(this.travelDist, this.seedPhase) +
      screenZ * evalCanyonSlopeX(this.travelDist, this.seedPhase)
    );
  }

  public curveSlopeAt(screenZ: number): number {
    return (
      evalCanyonSlopeX(this.travelDist - screenZ, this.seedPhase) -
      evalCanyonSlopeX(this.travelDist, this.seedPhase)
    );
  }

  constructor(maxAnisotropy: number) {
    this.foamRingGeo.rotateX(-Math.PI / 2);

    this.sandstonePBR = createSandstonePBR(maxAnisotropy);

    // Full PBR canyon rock: 512px ridged multifractal micro-normal relief + matte dust vs desert-varnish sheen
    this.cliffMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.sandstonePBR.map,
      normalMap: this.sandstonePBR.normalMap,
      normalScale: new THREE.Vector2(1.85, 1.85),
      roughnessMap: this.sandstonePBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.72,
      flatShading: false,
    });

    this.boulderMat = new THREE.MeshStandardMaterial({
      color: BIOME_PALETTES.redrock.cliffMid,
      vertexColors: true,
      map: this.sandstonePBR.map,
      normalMap: this.sandstonePBR.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: this.sandstonePBR.roughnessMap,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.65,
      flatShading: false,
    });

    this.distantMesaMat = new THREE.MeshStandardMaterial({
      color: 0xd8c8be,
      vertexColors: true,
      map: this.sandstonePBR.map,
      normalMap: this.sandstonePBR.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: this.sandstonePBR.roughnessMap,
      roughness: 0.96,
      metalness: 0.02,
      envMapIntensity: 0.52,
      flatShading: false,
    });

    this.foamTex = createSoftFoamTexture();
    this.foamMat = new THREE.MeshBasicMaterial({
      map: this.foamTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.bushMat = new THREE.MeshStandardMaterial({
      color: 0x4e5e32,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    });

    // Self-luminous canyon arch aviation beacons framing the flight corridor ahead
    this.beaconPostMat = new THREE.MeshStandardMaterial({
      color: 0x242830,
      roughness: 0.55,
      metalness: 0.72,
    });
    this.beaconBulbMat = new THREE.MeshBasicMaterial({
      color: 0xffd06e,
    });
    this.beaconGlowTex = createGlowSpriteTexture();
    this.beaconGlowMat = new THREE.SpriteMaterial({
      map: this.beaconGlowTex,
      color: 0xff9e2c,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Real-time GLSL wave, caustic, Fresnel reflection, surf & jet-wake water simulation
    this.water = new CanyonWater(BASE_HALF_WIDTH);
    this.group.add(this.water.mesh);

    const skyTex = createSkyTexture();
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(this.skyMesh);
    this.group.add(this.sunRays.skyGlowMesh);

    // Subtle wind-blown redrock dust motes drifting across the sunlit canyon
    this.dustPositions = new Float32Array(this.dustCount * 3);
    for (let i = 0; i < this.dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 46;
      this.dustPositions[i * 3 + 1] = 1.5 + Math.random() * 24;
      this.dustPositions[i * 3 + 2] = 10 - Math.random() * 195;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xffe8c2,
      size: 0.38,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.group.add(this.dustPoints);

    this.landmarks = new LandmarkAssets(this.beaconGlowTex, this.foamTex);

    this.buildDistantMesas();
    this.group.add(this.distantGroup);

    this.initInitialSegments();
  }

  private pickNextBiome(current: BiomeId): BiomeId {
    const candidates = this.biomeOrder.filter((b) => b !== current);
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private initInitialSegments(): void {
    for (const seg of this.segments) {
      this.group.remove(seg.group);
      this.disposeSegmentGeos(seg);
    }
    this.segments.length = 0;
    this.tunnelQueue = [];
    this.spawnBiome = 'redrock';
    this.currentBiome = 'redrock';
    this.segmentsUntilTunnel = 12;
    this.lastBridgeSpawn = -10;
    this.lastWaterfallSpawn = -10;
    this.tunnelFactor = 0;
    this.rapidsFactor = 0;
    this.pendingBiomeBanner = null;

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      let type: SegmentType = 'canyon';
      if (i === 2) type = 'arch';
      else if (i === 6) type = 'bridge';
      else if (i === 9) type = 'tunnel_entry';
      else if (i === 10 || i === 11) type = 'tunnel';

      const seg: CanyonSegment = {
        group: new THREE.Group(),
        z: 24 - i * SEGMENT_LENGTH,
        type,
        biome: 'redrock',
        arch: null,
        pillars: [],
        customGeos: [],
      };
      this.populateSegment(seg, i, type, 'redrock');
      seg.group.position.set(this.curveXAt(seg.z), 0, seg.z);
      seg.group.rotation.y = -Math.atan(this.curveSlopeAt(seg.z));
      this.segments.push(seg);
      this.group.add(seg.group);
    }
    // Queue the remaining underwater tunnel segment + rising exit bridge into a surprise new biome!
    this.tunnelQueue = ['tunnel', 'tunnel_exit'];
    this.spawnCounter = SEGMENT_COUNT;
    this.syncWorldLists();
  }

  private buildDistantMesas(): void {
    const count = 18;
    const cValley = new THREE.Color(0x5d4c52);
    const cSlope = new THREE.Color(0x9b7f7c);
    const cRidge = new THREE.Color(0xe6cbb8);
    const _c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.85 + (i / (count - 1)) * Math.PI * 0.7;
      const dist = 330 + hash(i * 11.7) * 62;
      const x = Math.cos(angle) * dist * 0.88;
      const z = -Math.abs(Math.sin(angle) * dist) - 178;
      const r = 24 + hash(i * 5.3) * 30;
      const h = 48 + hash(i * 17.9) * 62;

      const geo = new THREE.CylinderGeometry(r * 0.34, r * 1.48, h, 22, 10, false);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);

      for (let k = 0; k < pos.count; k++) {
        const ox = pos.getX(k);
        const oy = pos.getY(k);
        const oz = pos.getZ(k);
        const yNorm = THREE.MathUtils.clamp((oy + h * 0.5) / h, 0, 1);
        const ang = Math.atan2(oz, ox);

        const ridge = ridgedMultifractal3D(
          ox * 0.06 + i * 2.1,
          yNorm * 2.2,
          oz * 0.06 - i * 1.3,
          4,
        );
        const spine = warpedRidged2D(ang * 2.4 + i * 1.7, yNorm * 1.8, 4, 0.8);
        const strata = strataHardness(oy + h * 0.5, i * 31);

        // Flared talus apron widening smoothly near the canyon floor, razor ribs above
        const apron = 1.0 + Math.pow(1.0 - yNorm, 2.2) * 0.42;
        const radScale = apron * (0.74 + ridge * 0.46 + (strata - 0.5) * 0.14);

        const ny =
          yNorm > 0.88
            ? oy + (spine * 0.65 + ridge * 0.35 - 0.35) * 14.0
            : oy;

        pos.setXYZ(k, ox * radScale, ny, oz * radScale);

        // Atmospheric ridge shading: dark canyon base -> cool mid slope -> sunlit peak crest
        if (yNorm < 0.32) {
          _c.lerpColors(cValley, cSlope, yNorm / 0.32);
        } else {
          _c.lerpColors(cSlope, cRidge, Math.min(1, (yNorm - 0.32) * 0.8 + ridge * 0.55));
        }
        if (spine < 0.25) {
          _c.lerp(cValley, (0.25 - spine) * 1.4);
        }
        colors[k * 3] = _c.r;
        colors[k * 3 + 1] = _c.g;
        colors[k * 3 + 2] = _c.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      this.sharedGeos.push(geo);

      const mesa = new THREE.Mesh(geo, this.distantMesaMat);
      mesa.position.set(x, h * 0.46 - 4, z);
      this.distantGroup.add(mesa);
    }
  }

  private disposeSegmentGeos(seg: CanyonSegment): void {
    for (const g of seg.customGeos) {
      g.dispose();
    }
    seg.customGeos = [];
  }

  private chooseNextSegmentSpec(seedIndex: number): { type: SegmentType; biome: BiomeId } {
    // 1. Continue active Bridge -> Underwater Tunnel -> Exit Bridge sequence
    if (this.tunnelQueue.length > 0) {
      const nextType = this.tunnelQueue.shift()!;
      if (nextType === 'tunnel_exit') {
        // Surprise! Reveal a brand-new landscape biome right out the exit portal!
        this.spawnBiome = this.pickNextBiome(this.spawnBiome);
      }
      return { type: nextType, biome: this.spawnBiome };
    }

    // 2. Schedule next Diving Bridge -> Underwater Tunnel sequence unpredictably
    this.segmentsUntilTunnel--;
    if (this.segmentsUntilTunnel <= 0) {
      const tunnelLen = 2 + Math.floor(Math.random() * 2); // 2-3 underwater glass segments
      this.tunnelQueue = [];
      for (let t = 0; t < tunnelLen; t++) this.tunnelQueue.push('tunnel');
      this.tunnelQueue.push('tunnel_exit');
      this.segmentsUntilTunnel = 11 + Math.floor(Math.random() * 7);
      return { type: 'tunnel_entry', biome: this.spawnBiome };
    }

    // 3. Surprise Steel Suspension Bridges spanning the gorge
    const roll = hash(seedIndex * 19.3 + this.seedPhase * 41.7);
    if (seedIndex - this.lastBridgeSpawn >= 5 && roll > 0.72) {
      this.lastBridgeSpawn = seedIndex;
      return { type: 'bridge', biome: this.spawnBiome };
    }

    // 4. Natural rock arches or open canyon with surprise obstacles/waterfalls
    if (roll < 0.24) {
      return { type: 'arch', biome: this.spawnBiome };
    }

    return { type: 'canyon', biome: this.spawnBiome };
  }

  private populateSegment(
    seg: CanyonSegment,
    seedIndex: number,
    type: SegmentType,
    biome: BiomeId,
  ): void {
    this.disposeSegmentGeos(seg);
    seg.group.clear();
    seg.type = type;
    seg.biome = biome;
    seg.arch = null;
    seg.pillars = [];

    const palette = BIOME_PALETTES[biome];
    const r = (offset: number) => hash(seedIndex * 31.7 + offset * 13.3 + this.seedPhase * 7.1);
    const wallOffset = BASE_HALF_WIDTH;

    // Submerged curved glass underwater tunnel segment
    if (type === 'tunnel') {
      this.landmarks.populateUnderwaterTunnel(seg.group);
      return;
    }

    // Cliff walls tinted to the active landscape biome
    for (const side of [-1, 1] as const) {
      const cliffGeo = buildCliffWallGeometry(side, wallOffset, SEGMENT_LENGTH, seedIndex, palette);
      seg.customGeos.push(cliffGeo);
      const cliffMesh = new THREE.Mesh(cliffGeo, this.cliffMat);
      cliffMesh.receiveShadow = true;
      seg.group.add(cliffMesh);

      // Talus / fallen boulders piled along the sandy banks
      const rockCount = 2 + Math.floor(r(side < 0 ? 15 : 45) * 3);
      for (let k = 0; k < rockCount; k++) {
        const rad = 1.6 + r(20 + k * 3 + side) * 2.9;
        const bGeo = buildBoulderGeometry(rad, seedIndex * 10 + k + (side < 0 ? 2 : 8));
        seg.customGeos.push(bGeo);
        const bx = side * (wallOffset - rad * 0.35 + (r(30 + k * 2) - 0.5) * 3.8);
        const bz = (r(40 + k * 3 + side) - 0.5) * (SEGMENT_LENGTH - 5);

        const boulder = new THREE.Mesh(bGeo, this.boulderMat);
        boulder.position.set(bx, rad * 0.2, bz);
        boulder.rotation.set((r(51 + k) - 0.5) * 0.25, r(50 + k) * Math.PI * 2, (r(52 + k) - 0.5) * 0.25);
        seg.group.add(boulder);

        const foam = new THREE.Mesh(this.foamRingGeo, this.foamMat);
        foam.position.set(bx, 0.14, bz);
        foam.scale.setScalar(rad * 0.92);
        seg.group.add(foam);
      }

      // Biome-appropriate riverbank props: desert scrub, oasis pines, magma vents, or ice crystals
      const bushCount = 3 + Math.floor(r(side < 0 ? 60 : 70) * 3);
      for (let b = 0; b < bushCount; b++) {
        const s = 0.72 + r(62 + b * 2 + side) * 0.85;
        const pz = (r(69 + b + side) - 0.5) * (SEGMENT_LENGTH - 3);
        const px = side * (wallOffset - 2.6 - r(65 + b) * 2.2);
        if (biome === 'ice' && b % 2 === 0) {
          this.landmarks.addIceSpire(seg.group, px, pz, 5.5 + s * 3.8);
        } else if (biome === 'basalt' && b === 0) {
          this.landmarks.addBasaltMagmaSpire(seg.group, px, pz, 7.5 + s * 4.5);
        } else {
          const bush = new THREE.Mesh(this.bushGeo, this.bushMat);
          bush.position.set(px, 0.55 + r(68 + b) * 0.65, pz);
          bush.scale.set(s * 1.25, s * (biome === 'emerald' ? 1.15 : 0.68), s * 1.15);
          bush.rotation.y = r(71 + b) * Math.PI * 2;
          seg.group.add(bush);
        }
      }
    }

    // Surprise animated cliffside waterfalls (abundant in Emerald Falls, occasional elsewhere!)
    const wfChance = biome === 'emerald' ? 0.35 : 0.78;
    if (
      (type === 'canyon' || type === 'arch') &&
      seedIndex >= 3 &&
      seedIndex - this.lastWaterfallSpawn >= 2 &&
      r(110) > wfChance
    ) {
      this.lastWaterfallSpawn = seedIndex;
      const side = r(111) > 0.5 ? 1 : -1;
      this.landmarks.addCliffWaterfall(seg.group, side, (r(112) - 0.5) * 10);
      if (biome === 'emerald' && r(113) > 0.45) {
        this.landmarks.addCliffWaterfall(seg.group, (side * -1) as -1 | 1, (r(114) - 0.5) * 10);
      }
    }

    if (type === 'tunnel_entry' || type === 'tunnel_exit') {
      const mode = type === 'tunnel_entry' ? 'entry' : 'exit';
      this.landmarks.populateDiveBridgePortal(seg.group, mode, seg.customGeos);
      seg.arch = {
        id: this.archIdCounter++,
        kind: type,
        z: seg.z,
        centerX: 0,
        bottomY: 19.0,
        passed: false,
        halfGap: wallOffset - 4.0,
        bonus: type === 'tunnel_entry' ? 200 : 400,
        label: type === 'tunnel_entry' ? 'DIVE TUNNEL' : 'TUNNEL CLEAR',
      };
      if (type === 'tunnel_exit') {
        seg.group.add(this.sunRays.createBeam(0, 22, -6, 9.5, 68));
      }
      return;
    }

    if (type === 'bridge') {
      const deckY = 14.5 + r(85) * 4.5;
      this.landmarks.populateSuspensionBridge(seg.group, deckY, seg.customGeos);
      seg.arch = {
        id: this.archIdCounter++,
        kind: 'bridge',
        z: seg.z,
        centerX: 0,
        bottomY: deckY - 0.8,
        passed: false,
        halfGap: wallOffset - 3.5,
        bonus: 250,
        label: 'BRIDGE',
      };
      seg.group.add(this.sunRays.createBeam(4.2, 24, -7.5, 6.2, 62));
      return;
    }

    if (type === 'arch') {
      const bridgeBottomY = 17.5 + r(81) * 7.5;
      const archGeo = buildNaturalArchGeometry(wallOffset, bridgeBottomY, seedIndex * 7, palette);
      seg.customGeos.push(archGeo);
      const archMesh = new THREE.Mesh(archGeo, this.cliffMat);
      archMesh.castShadow = true;
      archMesh.receiveShadow = true;
      seg.group.add(archMesh);

      for (const side of [-1, 1]) {
        const bx = side * (wallOffset - 4.8);
        const by = bridgeBottomY * 0.45;
        const post = new THREE.Mesh(this.beaconPostGeo, this.beaconPostMat);
        post.position.set(bx, by, 1.8);
        post.rotation.z = side * 0.42;
        seg.group.add(post);

        const bulb = new THREE.Mesh(this.beaconBulbGeo, this.beaconBulbMat);
        bulb.position.set(bx - side * 0.35, by + 0.65, 1.8);
        seg.group.add(bulb);

        const halo = new THREE.Sprite(this.beaconGlowMat);
        halo.position.set(bx - side * 0.35, by + 0.65, 1.8);
        halo.scale.setScalar(3.9);
        seg.group.add(halo);
      }

      seg.arch = {
        id: this.archIdCounter++,
        kind: 'arch',
        z: seg.z,
        centerX: 0,
        bottomY: bridgeBottomY - 0.4,
        passed: false,
        halfGap: wallOffset - 5.2,
        bonus: 150,
        label: 'ARCH',
      };

      seg.group.add(this.sunRays.createBeam(3.8, 22, -6.5, 6.4, 62));
      seg.group.add(this.sunRays.createBeam(-3.2, 20, -10.5, 4.4, 58));
      return;
    }

    // Open canyon segment: unpredictable single hoodoo / magma spire / ice crystal OR slalom twin gates!
    if (seedIndex >= 4 && r(90) > 0.42) {
      const isTwinGate = r(97) > 0.72;
      const placements = isTwinGate ? [-10.5, 10.5] : [(r(91) - 0.5) * 19];

      for (let pi = 0; pi < placements.length; pi++) {
        const isletX = placements[pi];
        const radius = isTwinGate ? 2.4 : 2.6 + r(92 + pi) * 1.9;
        const isSpire = isTwinGate || r(94 + pi) > 0.52;
        const isletH = isSpire ? 12.0 + r(95 + pi) * 7.0 : 4.2 + r(96 + pi) * 3.4;

        if (biome === 'basalt' && isSpire) {
          this.landmarks.addBasaltMagmaSpire(seg.group, isletX, 0, isletH);
        } else if (biome === 'ice' && isSpire) {
          this.landmarks.addIceSpire(seg.group, isletX, 0, isletH);
        } else {
          const spireGeo = buildErodedHoodoo(radius, isletH, seedIndex * 13 + pi * 5, palette);
          seg.customGeos.push(spireGeo);
          const spire = new THREE.Mesh(spireGeo, this.cliffMat);
          spire.position.set(isletX, isletH * 0.5 - 0.35, 0);
          spire.castShadow = true;
          spire.receiveShadow = true;
          seg.group.add(spire);
        }

        const foam = new THREE.Mesh(this.foamRingGeo, this.foamMat);
        foam.position.set(isletX, 0.14, 0);
        foam.scale.setScalar(radius * 1.08);
        seg.group.add(foam);

        seg.pillars.push({
          x: isletX,
          localX: isletX,
          z: seg.z,
          halfW: radius * 0.88,
          topY: isletH + 0.25,
          halfD: radius * 0.88,
          segmentIndex: seedIndex,
        });
      }
    }

    if (seedIndex === 0 || seedIndex === 2 || seedIndex === 3 || r(98) > 0.42) {
      const bx = (r(99) - 0.35) * 14;
      const bz = (r(101) - 0.5) * (SEGMENT_LENGTH * 0.65);
      const rad = 5.8 + r(102) * 4.4;
      seg.group.add(this.sunRays.createBeam(bx + 6, 22, bz, rad, 64));
    }
  }

  public reset(): void {
    this.seedPhase = Math.random() * Math.PI * 2;
    this.travelDist = 0;
    this.activeArches = [];
    this.activePillars = [];
    const red = BIOME_PALETTES.redrock;
    this.curDeep.setHex(red.deepWater);
    this.curMid.setHex(red.midWater);
    this.curShallow.setHex(red.shallowWater);
    this.curCliffLow.setHex(red.cliffLow);
    this.curCliffHigh.setHex(red.cliffHigh);
    this.curSubsurface.setHex(red.subsurface);
    this.curSkyTop.setHex(red.skyTop);
    this.curSkyHorizon.setHex(red.skyHorizon);
    this.curFog.setHex(red.fogColor);
    this.currentWaveScale = red.waveScale;
    this.initInitialSegments();
  }

  public update(
    dt: number,
    speed: number,
    jetX = 0,
    jetY = 4.2,
    jetZ = 0,
    boosting = false,
  ): void {
    this.travelDist += speed * dt;

    // Detect active biome & underwater tunnel proximity around the player plane (z = 0)
    let insideTunnel = false;
    let nearPortal = false;
    let playerSegBiome: BiomeId = this.currentBiome;
    let minPlayerDist = Infinity;

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const dz = Math.abs(seg.z - jetZ);
      if (dz < minPlayerDist) {
        minPlayerDist = dz;
        playerSegBiome = seg.biome;
      }
      if (seg.type === 'tunnel' && dz < SEGMENT_LENGTH * 0.72) {
        insideTunnel = true;
      }
      if ((seg.type === 'tunnel_entry' || seg.type === 'tunnel_exit') && dz < SEGMENT_LENGTH * 0.95) {
        nearPortal = true;
      }
    }

    if (playerSegBiome !== this.currentBiome) {
      this.currentBiome = playerSegBiome;
      this.pendingBiomeBanner = BIOME_PALETTES[playerSegBiome].label;
    }

    this.tunnelFactor = THREE.MathUtils.damp(this.tunnelFactor, insideTunnel ? 1 : 0, 5.5, dt);
    this.rapidsFactor = THREE.MathUtils.damp(this.rapidsFactor, nearPortal ? 1 : 0, 3.8, dt);

    // Smoothly blend water & atmospheric palette toward current biome
    const bp = BIOME_PALETTES[this.currentBiome];
    const blend = 1 - Math.exp(-1.6 * dt);
    this.curDeep.lerp(this.targetColor.setHex(bp.deepWater), blend);
    this.curMid.lerp(this.targetColor.setHex(bp.midWater), blend);
    this.curShallow.lerp(this.targetColor.setHex(bp.shallowWater), blend);
    this.curCliffLow.lerp(this.targetColor.setHex(bp.cliffLow), blend);
    this.curCliffHigh.lerp(this.targetColor.setHex(bp.cliffHigh), blend);
    this.curSubsurface.lerp(this.targetColor.setHex(bp.subsurface), blend);
    this.curSkyTop.lerp(this.targetColor.setHex(bp.skyTop), blend);
    this.curSkyHorizon.lerp(this.targetColor.setHex(bp.skyHorizon), blend);
    this.curFog.lerp(this.targetColor.setHex(bp.fogColor), blend);
    this.boulderMat.color.lerp(this.targetColor.setHex(bp.cliffMid), blend);
    this.distantMesaMat.color.lerp(
      this.targetColor.setHex(bp.cliffCap).lerp(this.curFog, 0.42),
      blend,
    );
    this.currentWaveScale = THREE.MathUtils.damp(this.currentWaveScale, bp.waveScale, 1.8, dt);

    this.water.update(dt, speed, this.travelDist, jetX, jetY, jetZ, boosting, {
      seedPhase: this.seedPhase,
      waveScale: this.currentWaveScale,
      rapidsBoost: this.rapidsFactor,
      tunnelFade: this.tunnelFactor * 0.96,
      deepColor: this.curDeep,
      midColor: this.curMid,
      shallowColor: this.curShallow,
      cliffLowColor: this.curCliffLow,
      cliffHighColor: this.curCliffHigh,
      subsurfaceColor: this.curSubsurface,
      skyZenithColor: this.curSkyTop,
      skyHorizonColor: this.curSkyHorizon,
      fogColor: this.curFog,
      fogNear: bp.fogNear,
      fogFar: bp.fogFar,
    });
    this.landmarks.update(dt, speed, this.curFog);
    this.sunRays.update(dt);

    // Cross-canyon desert wind carrying sunlit sandstone dust motes
    const posAttr = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustCount; i++) {
      const idx = i * 3;
      this.dustPositions[idx] += dt * (4.2 + (i % 3) * 1.2);
      this.dustPositions[idx + 1] -= dt * 0.65;
      this.dustPositions[idx + 2] += dt * speed * 0.68;

      if (this.dustPositions[idx] > 23) this.dustPositions[idx] = -23;
      if (this.dustPositions[idx + 1] < 1.2) this.dustPositions[idx + 1] = 24;
      if (this.dustPositions[idx + 2] > 18) this.dustPositions[idx + 2] = -185;
    }
    posAttr.needsUpdate = true;

    let minZ = Infinity;
    for (let i = 0; i < this.segments.length; i++) {
      if (this.segments[i].z < minZ) minZ = this.segments[i].z;
    }

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      seg.z += speed * dt;
      if (seg.z > 48) {
        minZ -= SEGMENT_LENGTH;
        seg.z = minZ;
        this.spawnCounter++;
        const spec = this.chooseNextSegmentSpec(this.spawnCounter);
        this.populateSegment(seg, this.spawnCounter, spec.type, spec.biome);
      }
      const cx = this.curveXAt(seg.z);
      seg.group.position.set(cx, 0, seg.z);
      seg.group.rotation.y = -Math.atan(this.curveSlopeAt(seg.z));
      if (seg.arch) {
        seg.arch.z = seg.z;
        seg.arch.centerX = cx;
      }
      for (let p = 0; p < seg.pillars.length; p++) {
        seg.pillars[p].z = seg.z;
        seg.pillars[p].x = cx + seg.pillars[p].localX;
      }
    }

    this.syncWorldLists();
  }

  public getCurrentPalette(): BiomePalette {
    return BIOME_PALETTES[this.currentBiome];
  }

  private syncWorldLists(): void {
    this.activeArches.length = 0;
    this.activePillars.length = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.arch) this.activeArches.push(seg.arch);
      for (let p = 0; p < seg.pillars.length; p++) {
        this.activePillars.push(seg.pillars[p]);
      }
    }
  }

  public dispose(): void {
    for (const seg of this.segments) {
      this.disposeSegmentGeos(seg);
    }
    this.sharedGeos.forEach((g) => g.dispose());
    this.foamRingGeo.dispose();
    this.foamTex.dispose();
    this.bushGeo.dispose();
    this.bushMat.dispose();
    this.cliffMat.dispose();
    this.boulderMat.dispose();
    this.distantMesaMat.dispose();
    this.foamMat.dispose();
    this.beaconPostMat.dispose();
    this.beaconBulbMat.dispose();
    this.beaconGlowMat.dispose();
    this.beaconGlowTex.dispose();
    this.beaconPostGeo.dispose();
    this.beaconBulbGeo.dispose();
    this.water.dispose();
    this.landmarks.dispose();
    this.sunRays.dispose();
    this.sandstonePBR.dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    (this.skyMesh.geometry as THREE.BufferGeometry).dispose();
    const skyMat = this.skyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map?.dispose();
    skyMat.dispose();
  }
}
