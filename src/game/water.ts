import * as THREE from 'three';

export type BiomeId = 'redrock' | 'emerald' | 'basalt' | 'ice';

export interface BiomePalette {
  id: BiomeId;
  label: string;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  bgColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  rimColor: number;
  deepWater: number;
  midWater: number;
  shallowWater: number;
  cliffLow: number;
  cliffHigh: number;
  subsurface: number;
  waveScale: number;
  cliffBase: number;
  cliffMid: number;
  cliffCap: number;
  cliffVarnish: number;
  cliffRim: number;
  bankSand: number;
  bushColor: number;
  mesaColor: number;
  accentGlow: number;
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  redrock: {
    id: 'redrock',
    label: 'REDROCK GORGE',
    skyTop: 0x62add9,
    skyMid: 0x8ac4e0,
    skyHorizon: 0xb7d7e6,
    bgColor: 0x95c3d6,
    fogColor: 0x9ec0d1,
    fogNear: 78,
    fogFar: 340,
    hemiSky: 0xb4e3f5,
    hemiGround: 0x9c4c24,
    hemiIntensity: 0.86,
    sunColor: 0xffe2b0,
    sunIntensity: 2.3,
    rimColor: 0x6fc4e8,
    deepWater: 0x081825,
    midWater: 0x112a34,
    shallowWater: 0x3d3624,
    cliffLow: 0x522412,
    cliffHigh: 0x8f471e,
    subsurface: 0x1d7578,
    waveScale: 1.0,
    cliffBase: 0x522514,
    cliffMid: 0xb05329,
    cliffCap: 0xc9733f,
    cliffVarnish: 0x5d2e1f,
    cliffRim: 0xa6532c,
    bankSand: 0xc29e70,
    bushColor: 0x4e5e32,
    mesaColor: 0x8f8892,
    accentGlow: 0xffa62e,
  },
  emerald: {
    id: 'emerald',
    label: 'EMERALD FALLS',
    skyTop: 0x4c9bb8,
    skyMid: 0x88c9c7,
    skyHorizon: 0xc6e2d4,
    bgColor: 0x8ec3bc,
    fogColor: 0x96c7be,
    fogNear: 72,
    fogFar: 320,
    hemiSky: 0xc8f0e8,
    hemiGround: 0x436038,
    hemiIntensity: 0.92,
    sunColor: 0xfff0c4,
    sunIntensity: 2.15,
    rimColor: 0x69e0cb,
    deepWater: 0x062426,
    midWater: 0x0d4745,
    shallowWater: 0x2e4a38,
    cliffLow: 0x263826,
    cliffHigh: 0x5f6b47,
    subsurface: 0x29b394,
    waveScale: 1.18,
    cliffBase: 0x2e3b25,
    cliffMid: 0x6c6344,
    cliffCap: 0x828858,
    cliffVarnish: 0x32472d,
    cliffRim: 0x4c6e3b,
    bankSand: 0x8e9668,
    bushColor: 0x2f6b3a,
    mesaColor: 0x6d8e84,
    accentGlow: 0x46ffd6,
  },
  basalt: {
    id: 'basalt',
    label: 'BASALT CALDERA',
    skyTop: 0x3c2e4f,
    skyMid: 0x7c4a55,
    skyHorizon: 0xd17e52,
    bgColor: 0x6e4a4c,
    fogColor: 0x7a4e47,
    fogNear: 68,
    fogFar: 300,
    hemiSky: 0xd49680,
    hemiGround: 0x5c2314,
    hemiIntensity: 0.78,
    sunColor: 0xffaa62,
    sunIntensity: 2.4,
    rimColor: 0xff6e2e,
    deepWater: 0x0f1219,
    midWater: 0x241c24,
    shallowWater: 0x4a2a1e,
    cliffLow: 0x1e1820,
    cliffHigh: 0x8f3c1e,
    subsurface: 0xb8461a,
    waveScale: 1.32,
    cliffBase: 0x21191d,
    cliffMid: 0x3f363c,
    cliffCap: 0x594a4e,
    cliffVarnish: 0x1b1519,
    cliffRim: 0x4c3638,
    bankSand: 0x543c36,
    bushColor: 0x4a3425,
    mesaColor: 0x573b42,
    accentGlow: 0xff5a1f,
  },
  ice: {
    id: 'ice',
    label: 'GLACIAL RIFT',
    skyTop: 0x3a84bd,
    skyMid: 0x89c4e6,
    skyHorizon: 0xd9eef7,
    bgColor: 0xaad3e8,
    fogColor: 0xb7dbed,
    fogNear: 76,
    fogFar: 335,
    hemiSky: 0xdcf4ff,
    hemiGround: 0x5c8fa8,
    hemiIntensity: 1.0,
    sunColor: 0xfff8eb,
    sunIntensity: 2.25,
    rimColor: 0x80e6ff,
    deepWater: 0x092138,
    midWater: 0x164a6e,
    shallowWater: 0x5c8da6,
    cliffLow: 0x3b6c8c,
    cliffHigh: 0xa8d4e8,
    subsurface: 0x47c5e8,
    waveScale: 0.92,
    cliffBase: 0x3d6d8c,
    cliffMid: 0x7cb0cf,
    cliffCap: 0xd2ebf7,
    cliffVarnish: 0x4b7fa1,
    cliffRim: 0xe6f5fc,
    bankSand: 0xbdd8e6,
    bushColor: 0x567f8c,
    mesaColor: 0x9abfd4,
    accentGlow: 0x73ecff,
  },
};

export interface WaterEnvState {
  seedPhase?: number;
  waveScale?: number;
  deepColor?: THREE.Color;
  midColor?: THREE.Color;
  shallowColor?: THREE.Color;
  cliffLowColor?: THREE.Color;
  cliffHighColor?: THREE.Color;
  subsurfaceColor?: THREE.Color;
  skyZenithColor?: THREE.Color;
  skyHorizonColor?: THREE.Color;
  fogColor?: THREE.Color;
  fogNear?: number;
  fogFar?: number;
  tunnelActive?: number;
  tunnelFade?: number;
  rapidsBoost?: number;
}

/**
 * Shared canyon centerline function so cliffs, river, bridges, underwater tunnels,
 * enemies, and the player jet all curve seamlessly through unpredictable sweeping bends.
 */
export function evalCanyonCenterX(s: number, seedPhase = 0): number {
  return (
    Math.sin(s * 0.0072 + seedPhase) * 18.0 +
    Math.sin(s * 0.0155 + 1.15 + seedPhase * 1.7) * 8.2 +
    Math.sin(s * 0.0034 + seedPhase * 0.55) * 9.0
  );
}

export function evalCanyonSlopeX(s: number, seedPhase = 0): number {
  return (
    Math.cos(s * 0.0072 + seedPhase) * 18.0 * 0.0072 +
    Math.cos(s * 0.0155 + 1.15 + seedPhase * 1.7) * 8.2 * 0.0155 +
    Math.cos(s * 0.0034 + seedPhase * 0.55) * 9.0 * 0.0034
  );
}

const SWELL_COUNT = 12;
const CHOP_COUNT = 18;
const TOTAL_WAVE_BANDS = SWELL_COUNT + CHOP_COUNT; // 30 distinct wave sizes summed together

interface WaveSpectrumTables {
  swellDirFreqAmp: THREE.Vector4[];
  swellSpeedSteep: THREE.Vector2[];
  chopDirFreqAmp: THREE.Vector4[];
  chopSpeedSeed: THREE.Vector2[];
}

/**
 * Generates a deterministic 30-wave Ocean Wave Spectrum (JONSWAP/Phillips-inspired):
 * - Geometric wavelengths spanning ~48m rolling swells down to ~0.16m capillary ripples
 * - Deep-water dispersion relation omega = sqrt(g * k) so big waves outrun small ripples
 * - Golden-angle directional spreading around the prevailing canyon wind/current axis
 * - Normalized spectral energy so summing all 30 sizes produces rich, organic interference
 */
function buildOceanWaveSpectrum(): WaveSpectrumTables {
  const swellDirFreqAmp: THREE.Vector4[] = [];
  const swellSpeedSteep: THREE.Vector2[] = [];
  const chopDirFreqAmp: THREE.Vector4[] = [];
  const chopSpeedSeed: THREE.Vector2[] = [];

  const g = 9.81;
  const minFreq = 0.13; // ~48m primary swell wavelength
  const ratio = 1.21; // geometric frequency step across 30 distinct wave sizes
  const peakFreq = 0.24; // JONSWAP-style energy peak around medium canyon swells
  const goldenAngle = 2.399963229728653;

  // Deterministic pseudo-random helper
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  for (let i = 0; i < TOTAL_WAVE_BANDS; i++) {
    const t = i / (TOTAL_WAVE_BANDS - 1);
    const freq = minFreq * Math.pow(ratio, i) * (0.94 + h(i * 3.7) * 0.12);

    // JONSWAP-inspired spectral peak envelope * high-frequency Phillips decay
    const logRatio = Math.log(freq / peakFreq);
    const peakBoost = 1.0 + 0.65 * Math.exp(-(logRatio * logRatio) / 0.36);
    const decay = Math.pow(peakFreq / Math.max(peakFreq, freq), 0.98);
    const lowRoll = Math.min(1.0, Math.pow(freq / peakFreq, 0.85));
    const jitter = 0.84 + h(i * 7.3) * 0.34;
    const rawAmp = peakBoost * decay * lowRoll * jitter;

    // Directional spread: big swells align loosely down the canyon (+Z), smaller ripples spread wider
    const spreadRad = 0.38 + t * 1.15;
    const baseAngle = Math.sin(i * goldenAngle + 0.45) * spreadRad;
    const dirX = Math.sin(baseAngle);
    const dirZ = Math.cos(baseAngle) * (i % 5 === 2 ? -0.65 : 1.0); // subtle reflected canyon cross-wave
    const invLen = 1.0 / Math.hypot(dirX, dirZ);
    const dx = dirX * invLen;
    const dz = dirZ * invLen;

    // Deep-water dispersion phase speed (normalized into pleasant game-scale motion)
    const omega = Math.sqrt(g * freq) * (0.92 + h(i * 11.1) * 0.18);
    const seedPhase = h(i * 19.7) * Math.PI * 2.0;

    if (i < SWELL_COUNT) {
      // Waves 1..12: vertex-displaced Gerstner swells & mid-chop
      const amp = rawAmp * 0.068;
      // Steepness budget distributed safely across 12 waves so crests sharpen without looping
      const steepness = Math.min(0.62, 0.12 + 0.28 * (1.0 - i / SWELL_COUNT));
      swellDirFreqAmp.push(new THREE.Vector4(dx, dz, freq, amp));
      swellSpeedSteep.push(new THREE.Vector2(omega, steepness));
    } else {
      // Waves 13..30: per-pixel peaked wavelets & capillary ripples
      const ci = i - SWELL_COUNT;
      const amp = rawAmp * (0.145 * Math.pow(0.92, ci));
      chopDirFreqAmp.push(new THREE.Vector4(dx, dz, freq, amp));
      chopSpeedSeed.push(new THREE.Vector2(omega * 1.08, seedPhase));
    }
  }

  return { swellDirFreqAmp, swellSpeedSteep, chopDirFreqAmp, chopSpeedSeed };
}

const WATER_VERTEX_SHADER = /* glsl */ `
  #define SWELL_COUNT 12

  uniform float uTime;
  uniform float uScroll;
  uniform float uTravelDist;
  uniform float uCurvePhase;
  uniform float uCurveZero;
  uniform float uCurveSlope;
  uniform float uWaveScale;
  uniform float uRapidsBoost;
  uniform mat4 uReflMatrix;
  uniform vec3 uJetPos;
  uniform vec3 uBlastPos;
  uniform float uBlastAge;
  uniform float uBlastStrength;
  uniform vec4 uSwellData[SWELL_COUNT];   // xy = dir, z = freq, w = amp
  uniform vec2 uSwellParams[SWELL_COUNT]; // x = dispersion omega, y = steepness

  varying vec3 vWorldPos;
  varying float vLocalRiverX;
  varying float vWaveHeight;
  varying vec2 vWaveGrad;
  varying float vCrestPinch;
  varying float vFogDepth;
  varying float vSlopeSteep;
  varying vec4 vReflCoord;

  float canyonCenter(float s) {
    return (
      sin(s * 0.0072 + uCurvePhase) * 18.0 +
      sin(s * 0.0155 + 1.15 + uCurvePhase * 1.7) * 8.2 +
      sin(s * 0.0034 + uCurvePhase * 0.55) * 9.0
    );
  }

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    float localRiverX = worldPosition.x;
    float z = worldPosition.z;

    // Bend the entire river sheet along the exact same sweeping S-curve as the cliffs
    float s = uTravelDist - z;
    float rawCurve = canyonCenter(s) - uCurveZero;
    float curveOffset = rawCurve + z * uCurveSlope;
    float bentX = localRiverX + curveOffset;

    vec3 disp = vec3(0.0);
    vec2 grad = vec2(0.0);
    float jacobianCompress = 0.0;
    float ampMul = uWaveScale * (1.0 + uRapidsBoost * 0.72);

    // Waves 1..12 of the 30-wave Ocean Wave Spectrum (Gerstner swells + Jacobian crest pinch)
    vec2 basePos = vec2(localRiverX, z - uScroll);
    for (int i = 0; i < SWELL_COUNT; i++) {
      vec4 w = uSwellData[i];
      vec2 wp = uSwellParams[i];
      vec2 d = w.xy;
      float freq = w.z;
      float amp = w.w * ampMul;
      float omega = wp.x;
      float steep = wp.y;

      float phase = dot(d, basePos) * freq + uTime * omega + float(i) * 1.17;
      float sn = sin(phase);
      float cs = cos(phase);

      // Horizontal orbital motion pinches crests sharper and widens troughs
      float q = steep * amp;
      disp.x += d.x * q * cs;
      disp.z += d.y * q * cs;
      disp.y += amp * sn;

      // Exact partial slope + Jacobian compression cue for breaking whitecaps
      float slope = amp * freq;
      grad += d * (slope * cs);
      jacobianCompress += steep * slope * sn;
    }

    // Calm water beside rocky sandy banks, livelier swells in the center channel
    float channelFactor = smoothstep(23.8, 12.0, abs(localRiverX));
    disp *= mix(0.28, 1.0, channelFactor);
    grad *= mix(0.36, 1.0, channelFactor);
    jacobianCompress *= mix(0.22, 1.0, channelFactor);

    // Dynamic air-cushion depression & radial ripple directly beneath low-flying jet
    vec2 jetDelta = vec2(bentX - uJetPos.x, z - uJetPos.z);
    float jetDist = length(jetDelta);
    float jetLow = smoothstep(9.5, 1.3, uJetPos.y);
    float trough = exp(-jetDist * jetDist * 0.085) * 0.19 * jetLow;
    float downwashRing = sin(jetDist * 2.2 - uTime * 13.0) * exp(-jetDist * 0.19) * 0.075 * jetLow;
    disp.y += downwashRing - trough;
    if (jetDist > 0.1) {
      grad += (jetDelta / jetDist) * cos(jetDist * 2.2 - uTime * 13.0) * exp(-jetDist * 0.19) * 0.11 * jetLow;
    }

    // Concentric blast ripple wave when explosions detonate near the river
    if (uBlastStrength > 0.01 && uBlastAge < 2.2) {
      vec2 bDelta = vec2(bentX - uBlastPos.x, z - uBlastPos.z);
      float bDist = length(bDelta);
      float ringRadius = uBlastAge * 26.0;
      float ringBand = exp(-pow((bDist - ringRadius) * 0.3, 2.0));
      float blastProx = smoothstep(26.0, 2.0, uBlastPos.y) * smoothstep(2.2, 0.1, uBlastAge);
      disp.y += sin((bDist - ringRadius) * 1.45) * ringBand * blastProx * 0.28;
      if (bDist > 0.1) {
        grad += (bDelta / bDist) * cos((bDist - ringRadius) * 1.45) * ringBand * blastProx * 0.34;
      }
    }

    vec4 finalWorld = vec4(bentX + disp.x, worldPosition.y + disp.y, z + disp.z, 1.0);
    vWorldPos = finalWorld.xyz;
    vLocalRiverX = localRiverX;
    vWaveHeight = disp.y;
    vWaveGrad = grad;
    vCrestPinch = clamp(jacobianCompress * 1.65, 0.0, 1.0);
    vSlopeSteep = clamp(length(grad), 0.0, 1.25);
    // Project flat mirror-plane world point through the mirrored camera for exact SSR alignment
    vReflCoord = uReflMatrix * vec4(bentX, worldPosition.y, z, 1.0);

    vec4 mvPos = viewMatrix * finalWorld;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  #define CHOP_COUNT 18

  uniform float uTime;
  uniform float uScroll;
  uniform vec3 uJetPos;
  uniform vec3 uJetLightColor;
  uniform float uJetLightStrength;
  uniform vec3 uBlastPos;
  uniform float uBlastStrength;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uHalfWidth;
  uniform float uRapidsBoost;
  uniform float uTunnelFade;
  uniform vec4 uChopData[CHOP_COUNT];   // xy = dir, z = freq, w = amp
  uniform vec2 uChopParams[CHOP_COUNT]; // x = dispersion omega, y = seed phase

  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uShallowColor;
  uniform vec3 uCliffLowColor;
  uniform vec3 uCliffHighColor;
  uniform vec3 uSubsurfaceColor;
  uniform vec3 uSkyZenithColor;
  uniform vec3 uSkyHorizonColor;
  uniform sampler2D tReflection;
  uniform float uHasReflTex;

  varying vec3 vWorldPos;
  varying float vLocalRiverX;
  varying float vWaveHeight;
  varying vec2 vWaveGrad;
  varying float vCrestPinch;
  varying float vFogDepth;
  varying float vSlopeSteep;
  varying vec4 vReflCoord;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Cellular / webbed foam lace pattern for realistic curling whitecaps & froth trails
  float foamLace(vec2 uv, float t) {
    float a = vnoise(uv * 1.15 + vec2(t * 0.24, -t * 0.42));
    float b = vnoise(uv * 2.65 + vec2(-t * 0.36, -t * 0.68));
    float c = vnoise(uv * 5.2 + vec2(t * 0.55, -t * 1.05));
    float ridge1 = 1.0 - abs(a * 2.0 - 1.0);
    float ridge2 = 1.0 - abs(b * 2.0 - 1.0);
    return clamp(ridge1 * 0.45 + ridge2 * 0.35 + c * 0.28, 0.0, 1.0);
  }

  // Waves 13..30 of the 30-wave Ocean Wave Spectrum:
  // Sums 18 progressively smaller exponentially peaked trochoidal waves (exp(sin(x)-1))
  // with domain warp between octaves + distance damping so the horizon stays shimmer-free!
  void evalChopSpectrum(vec2 uv, float t, float dist, out vec2 grad, out float heightSum) {
    vec2 p = uv;
    grad = vec2(0.0);
    heightSum = 0.0;
    float chopBoost = 1.0 + uRapidsBoost * 0.52;

    for (int i = 0; i < CHOP_COUNT; i++) {
      vec4 w = uChopData[i];
      vec2 wp = uChopParams[i];
      vec2 d = w.xy;
      float freq = w.z;
      float amp = w.w * chopBoost;

      // Attenuate tiny high-frequency capillary bands gracefully in the distance to stop aliasing
      float maxDist = clamp(290.0 / max(freq * 0.55, 0.65), 26.0, 320.0);
      float aa = smoothstep(maxDist, maxDist * 0.32, dist);
      if (aa < 0.01) continue;

      float x = dot(d, p) * freq + t * wp.x + wp.y;
      float peak = exp(sin(x) - 1.0); // sharper wave crests, broader rounded troughs
      float deriv = peak * cos(x) * freq * amp * aa;
      vec2 gVec = d * deriv;

      grad += gVec;
      heightSum += (peak - 0.38) * amp * aa;
      // Domain warp next wave slightly by current slope for authentic ocean wave interference
      p -= gVec * 0.42;
    }
  }

  void main() {
    // Seamlessly open/fade river plane during deep underwater glass tunnel descent
    float alpha = 1.0 - uTunnelFade;
    if (alpha < 0.02) discard;

    vec2 flowUv = vec2(vLocalRiverX, vWorldPos.z - uScroll);

    vec2 chopGrad;
    float chopHeight;
    evalChopSpectrum(flowUv, uTime, vFogDepth, chopGrad, chopHeight);

    vec2 micro = chopGrad * 0.72;
    vec3 N = normalize(vec3(-(vWaveGrad.x + micro.x), 1.0, -(vWaveGrad.y + micro.y)));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float NdotV = max(dot(N, V), 0.0);
    float combinedHeight = vWaveHeight + chopHeight * 0.55;
    float combinedSteep = clamp(vSlopeSteep + length(chopGrad) * 0.35, 0.0, 1.45);

    // Biome-adaptive water palette: deep channel -> mid wave slopes -> sandy pebble shallows
    float shoreDist = uHalfWidth - abs(vLocalRiverX);
    float shallowFactor = smoothstep(8.5, 0.2, shoreDist);

    vec3 waterCol = mix(uDeepColor, uMidColor, smoothstep(-0.24, 0.28, combinedHeight));
    // Pebble & sand riverbed visible near shallow canyon banks
    float pebbles = vnoise(flowUv * 1.9) * 0.58 + vnoise(flowUv * 4.5) * 0.42;
    vec3 shallowCol = uShallowColor * (0.76 + pebbles * 0.48);
    // Subtle shimmering shallow caustics dancing on riverbed pebbles
    float c1 = 1.0 - abs(vnoise(flowUv * 1.35 + vec2(uTime * 0.45, -uTime * 0.35)) * 2.0 - 1.0);
    float c2 = 1.0 - abs(vnoise(flowUv * 2.1 - vec2(uTime * 0.32, uTime * 0.52)) * 2.0 - 1.0);
    float caustics = pow(c1 * c2, 1.8) * 0.42;
    shallowCol += vec3(0.95, 0.88, 0.68) * caustics * shallowFactor;

    waterCol = mix(waterCol, shallowCol, shallowFactor * 0.72);

    // Subsurface light scatter glowing inside thin sunlit wave crests
    float sss = pow(clamp(dot(V, -L + N * 0.48), 0.0, 1.0), 3.2);
    float crestThin = smoothstep(-0.04, 0.32, combinedHeight + combinedSteep * 0.14);
    waterCol += uSubsurfaceColor * sss * crestThin * 0.72;

    // Mirror-rich Fresnel reflection of sky, sunlit canyon mist & biome cliffs
    vec3 R = reflect(-V, N);
    float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 2.55);

    vec3 envColor = mix(uSkyHorizonColor, uSkyZenithColor, clamp(R.y * 1.35, 0.0, 1.0));

    // Sunlit canyon corridor glow reflecting down the middle of the river ahead
    float downCorridor = exp(-pow(R.x * 2.2, 2.0)) * smoothstep(0.65, 0.0, abs(R.y - 0.14));
    envColor = mix(envColor, mix(uSkyHorizonColor, vec3(0.96, 0.85, 0.68), 0.55), downCorridor * 0.55);

    // Stratified cliff walls reflected vividly near both riverbanks (analytic baseline / fallback)
    float wallRefl = smoothstep(0.08, 0.82, abs(R.x)) * (1.0 - clamp(R.y * 1.85, 0.0, 1.0));
    float nearWall = smoothstep(2.0, 20.0, abs(vLocalRiverX));
    float strataRefl = 0.72 + 0.28 * sin(R.y * 44.0 + vnoise(flowUv * 0.35) * 4.2);
    vec3 cliffBounce = mix(uCliffLowColor, uCliffHighColor, strataRefl);
    envColor = mix(envColor, cliffBounce, wallRefl * (0.28 + nearWall * 0.64));

    // Warm sun haze scatter reflection
    float sunHaze = pow(max(dot(R, L), 0.0), 9.0);
    envColor += vec3(0.98, 0.82, 0.58) * sunHaze * 0.42;

    // Live Screen-Space / Planar Scene Reflection: mirrors actual cliffs, arches, suspension bridges,
    // waterfalls, underwater tunnel portals, magma/ice spires, burning enemies, smoke & jet turbines!
    if (uHasReflTex > 0.5 && vReflCoord.w > 0.001) {
      vec2 baseUv = vReflCoord.xy / vReflCoord.w;
      float distAtten = clamp(1.0 / (1.0 + vFogDepth * 0.012), 0.16, 1.0);
      vec2 rippleUv = (vWaveGrad * 0.042 + micro * 0.048) * distAtten;
      vec2 rUv = baseUv + rippleUv;

      // Soft edge fade only when UV approaches viewport borders so there are never hard seams
      float edgeX = smoothstep(0.0, 0.055, rUv.x) * smoothstep(1.0, 0.945, rUv.x);
      float edgeY = smoothstep(0.0, 0.07, rUv.y) * smoothstep(1.0, 0.92, rUv.y);
      float validMask = edgeX * edgeY * smoothstep(320.0, 50.0, vFogDepth);

      if (validMask > 0.01) {
        // 5-tap vertically stretched anisotropic blur mimics glistening water-ripple reflections
        vec2 cUv = clamp(rUv, vec2(0.002), vec2(0.998));
        float blurY = (0.004 + vSlopeSteep * 0.014) * distAtten;
        float blurX = (0.0015 + vSlopeSteep * 0.0045) * distAtten;
        vec3 ssr =
          texture2D(tReflection, cUv).rgb * 0.34 +
          texture2D(tReflection, clamp(cUv + vec2(0.0, blurY), vec2(0.002), vec2(0.998))).rgb * 0.21 +
          texture2D(tReflection, clamp(cUv - vec2(0.0, blurY), vec2(0.002), vec2(0.998))).rgb * 0.21 +
          texture2D(tReflection, clamp(cUv + vec2(blurX, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.12 +
          texture2D(tReflection, clamp(cUv - vec2(blurX, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.12;

        // Slightly deepen shadow contrast in reflections so glowing lights & bright rock pop crisply
        ssr = mix(ssr, ssr * 1.06, 0.45);
        envColor = mix(envColor, ssr, validMask * 0.94);
      }
    }

    vec3 color = mix(waterCol, envColor, clamp(fresnel * 0.92 + uHasReflTex * 0.12, 0.0, 0.94));

    // Crisp sun specular glitter sparks dancing over rippling facets
    vec3 H = normalize(L + V);
    float specFine = pow(max(dot(N, H), 0.0), 280.0);
    float specBroad = pow(max(dot(N, H), 0.0), 40.0);
    color += vec3(1.0, 0.94, 0.80) * specFine * 2.15;
    color += vec3(0.92, 0.82, 0.68) * specBroad * 0.24;

    // Realistic layered cellular foam:
    // 1. Shoreline backwash froth ribbon
    // 2. Steep crest whitecaps & rapids streaks
    // 3. Low-altitude jet V-wake & downwash ring
    float lace = foamLace(flowUv, uTime);
    float fineFroth = vnoise(flowUv * 4.2 + vec2(-uTime * 0.38, uTime * 0.58));
    float froth = smoothstep(0.42, 0.84, lace * 0.72 + fineFroth * 0.28);

    float lap = sin(flowUv.y * 0.42 + uTime * 2.4) * 0.55 + (lace - 0.5) * 1.1;
    float shoreFoam = smoothstep(2.2, 0.12, shoreDist + lap) * (0.36 + froth * 0.62);

    float rapidStreak = smoothstep(0.58, 0.92, foamLace(vec2(flowUv.x * 1.6, flowUv.y * 0.35), uTime * 1.4));
    // Breaking whitecap foam triggered where crossing swells pinch together (Jacobian) + sharp chop height
    float crestEnergy = combinedHeight + combinedSteep * 0.22 + vCrestPinch * 0.24 + (lace - 0.5) * 0.11;
    float crestFoam = smoothstep(0.18, 0.42, crestEnergy) * froth * (0.52 + uRapidsBoost * 0.48);
    crestFoam = max(crestFoam, rapidStreak * uRapidsBoost * 0.42 * smoothstep(21.0, 6.0, abs(vLocalRiverX)));

    // Low-altitude jet downwash mist & twin V-wake foam arms
    float jetLow = smoothstep(9.5, 1.4, uJetPos.y);
    float behindZ = vWorldPos.z - uJetPos.z;
    float wakeFoam = 0.0;
    if (behindZ > -0.6 && behindZ < 36.0 && jetLow > 0.01) {
      float absDx = abs(vWorldPos.x - uJetPos.x);
      float zFade = smoothstep(36.0, 1.1, behindZ) * smoothstep(-0.6, 1.2, behindZ);
      float armX = 1.0 + behindZ * 0.32;
      float arm = exp(-pow((absDx - armX) / (0.45 + behindZ * 0.045), 2.0)) * zFade * (0.45 + froth * 0.5);
      float center = exp(-pow(absDx / (1.15 + behindZ * 0.095), 2.0)) * zFade * froth * 0.42;
      wakeFoam = clamp((arm + center) * jetLow, 0.0, 0.85);
    }

    float totalFoam = clamp(max(max(shoreFoam * 0.72, crestFoam), wakeFoam), 0.0, 0.84);
    vec3 foamCol = mix(vec3(0.68, 0.75, 0.78), vec3(0.95, 0.97, 0.98), froth);
    color = mix(color, foamCol, totalFoam);

    // Warm fiery orange afterburner / turbo glow shimmering directly underneath the jet nozzles
    vec2 lightDelta = vec2(vWorldPos.x - uJetPos.x, vWorldPos.z - (uJetPos.z + 2.6));
    float jetProx = exp(-dot(lightDelta, lightDelta) * 0.075) * smoothstep(9.5, 1.2, uJetPos.y);
    float waveCatch = 0.65 + clamp(vWaveGrad.y * 3.0 + 0.5, 0.0, 1.0) * 0.85;
    color += uJetLightColor * jetProx * waveCatch * uJetLightStrength;

    // Warm orange explosion fire reflection across nearby rolling ripples
    if (uBlastStrength > 0.01) {
      vec2 bDelta = vec2(vWorldPos.x - uBlastPos.x, vWorldPos.z - uBlastPos.z);
      float bProx = exp(-dot(bDelta, bDelta) * 0.0085) * smoothstep(32.0, 2.0, uBlastPos.y);
      float rippleCatch = 0.5 + clamp(dot(N.xz, normalize(bDelta + vec2(0.001))) * 1.9 + 0.5, 0.0, 1.0) * 1.0;
      color += vec3(1.0, 0.48, 0.14) * bProx * rippleCatch * uBlastStrength * 0.78;
    }

    // Seamless biome atmospheric fog matching scene.fog
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Realistic multi-biome canyon river water simulation with synchronized sweeping S-curve bends,
 * a 30-wave ocean wave spectrum (12 vertex Gerstner swells + 18 fragment peaked chop/capillary bands),
 * Jacobian crest whitecaps, subsurface scattering, live planar SSR reflections, jet V-wake, and blast waves.
 */
export class CanyonWater {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private elapsed = 0;
  private scroll = 0;
  private blastAge = 10;
  private blastStrength = 0;

  constructor(riverHalfWidth: number) {
    this.geometry = new THREE.PlaneGeometry(58, 480, 76, 172);
    this.geometry.rotateX(-Math.PI / 2);

    const p = BIOME_PALETTES.redrock;
    const spectrum = buildOceanWaveSpectrum();
    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uScroll: { value: 0 },
        uTravelDist: { value: 0 },
        uCurvePhase: { value: 0 },
        uCurveZero: { value: 0 },
        uCurveSlope: { value: 0 },
        uWaveScale: { value: 1.0 },
        uRapidsBoost: { value: 0.0 },
        uTunnelFade: { value: 0.0 },
        uSwellData: { value: spectrum.swellDirFreqAmp },
        uSwellParams: { value: spectrum.swellSpeedSteep },
        uChopData: { value: spectrum.chopDirFreqAmp },
        uChopParams: { value: spectrum.chopSpeedSeed },
        uReflMatrix: { value: new THREE.Matrix4() },
        tReflection: { value: null },
        uHasReflTex: { value: 0.0 },
        uJetPos: { value: new THREE.Vector3(0, 4.2, 0) },
        uJetLightColor: { value: new THREE.Color(0xff9a38) },
        uJetLightStrength: { value: 0.42 },
        uBlastPos: { value: new THREE.Vector3(0, 10, -40) },
        uBlastAge: { value: 10 },
        uBlastStrength: { value: 0 },
        uSunDir: { value: new THREE.Vector3(38, 52, 24) },
        uFogColor: { value: new THREE.Color(p.fogColor) },
        uFogNear: { value: p.fogNear },
        uFogFar: { value: p.fogFar },
        uHalfWidth: { value: riverHalfWidth },
        uDeepColor: { value: new THREE.Color(p.deepWater) },
        uMidColor: { value: new THREE.Color(p.midWater) },
        uShallowColor: { value: new THREE.Color(p.shallowWater) },
        uCliffLowColor: { value: new THREE.Color(p.cliffLow) },
        uCliffHighColor: { value: new THREE.Color(p.cliffHigh) },
        uSubsurfaceColor: { value: new THREE.Color(p.subsurface) },
        uSkyZenithColor: { value: new THREE.Color(p.skyTop) },
        uSkyHorizonColor: { value: new THREE.Color(p.skyHorizon) },
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.set(0, 0, -170);
    this.mesh.frustumCulled = false;
  }

  public setReflection(texture: THREE.Texture | null, matrix?: THREE.Matrix4): void {
    const u = this.material.uniforms;
    u.tReflection.value = texture;
    u.uHasReflTex.value = texture ? 1.0 : 0.0;
    if (matrix) {
      u.uReflMatrix.value.copy(matrix);
    }
  }

  public triggerBlast(x: number, y: number, z: number, intensity = 1.0): void {
    this.material.uniforms.uBlastPos.value.set(x, y, z);
    this.blastAge = 0;
    this.blastStrength = Math.max(this.blastStrength, Math.min(1.35, intensity));
  }

  public update(
    dt: number,
    speed: number,
    travelDist: number,
    jetX: number,
    jetY: number,
    jetZ: number,
    boosting = false,
    env?: WaterEnvState,
  ): void {
    this.elapsed += dt;
    this.scroll += speed * dt;
    this.blastAge += dt;
    this.blastStrength = this.blastStrength > 0.005 ? this.blastStrength * Math.exp(-1.9 * dt) : 0;

    const u = this.material.uniforms;
    const seedPhase = env?.seedPhase ?? 0;
    u.uTime.value = this.elapsed;
    u.uScroll.value = this.scroll;
    u.uTravelDist.value = travelDist;
    u.uCurvePhase.value = seedPhase;
    u.uCurveZero.value = evalCanyonCenterX(travelDist, seedPhase);
    u.uCurveSlope.value = evalCanyonSlopeX(travelDist, seedPhase);

    if (env) {
      if (env.waveScale !== undefined) u.uWaveScale.value = env.waveScale;
      if (env.rapidsBoost !== undefined) u.uRapidsBoost.value = env.rapidsBoost;
      if (env.tunnelFade !== undefined) u.uTunnelFade.value = env.tunnelFade;
      if (env.deepColor) u.uDeepColor.value.copy(env.deepColor);
      if (env.midColor) u.uMidColor.value.copy(env.midColor);
      if (env.shallowColor) u.uShallowColor.value.copy(env.shallowColor);
      if (env.cliffLowColor) u.uCliffLowColor.value.copy(env.cliffLowColor);
      if (env.cliffHighColor) u.uCliffHighColor.value.copy(env.cliffHighColor);
      if (env.subsurfaceColor) u.uSubsurfaceColor.value.copy(env.subsurfaceColor);
      if (env.skyZenithColor) u.uSkyZenithColor.value.copy(env.skyZenithColor);
      if (env.skyHorizonColor) u.uSkyHorizonColor.value.copy(env.skyHorizonColor);
      if (env.fogColor) u.uFogColor.value.copy(env.fogColor);
      if (env.fogNear !== undefined) u.uFogNear.value = env.fogNear;
      if (env.fogFar !== undefined) u.uFogFar.value = env.fogFar;
    }

    u.uJetPos.value.set(jetX, jetY, jetZ);
    u.uJetLightColor.value.setHex(boosting ? 0xff8a1e : 0xffaa4d);
    u.uJetLightStrength.value = boosting ? 1.15 : 0.42;
    u.uBlastAge.value = this.blastAge;
    u.uBlastStrength.value = this.blastStrength;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
