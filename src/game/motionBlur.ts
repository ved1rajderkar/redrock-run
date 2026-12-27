import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * Custom GLSL filmic shutter motion-blur pass (runs in linear HDR space before OutputPass):
 *  - Vanishing-point radial zoom smear radiating outward from the jet's nose corridor
 *  - Tangential roll smear when snapping into hard banks
 *  - Subtle directional whip smear during lateral strafes & dives
 *  - Gentle peripheral chromatic lens dispersion during afterburner boost
 */
const FilmicMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.52) },
    uStrength: { value: 0.0 },
    uRollVel: { value: 0.0 },
    uPan: { value: new THREE.Vector2(0, 0) },
    uBoost: { value: 0.0 },
    uAspect: { value: 1.77 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uStrength;
    uniform float uRollVel;
    uniform vec2 uPan;
    uniform float uBoost;
    uniform float uAspect;

    varying vec2 vUv;

    void main() {
      vec2 toEdge = vUv - uCenter;
      vec2 aspectDelta = vec2(toEdge.x * uAspect, toEdge.y);
      float dist = length(aspectDelta);
      float peripheral = smoothstep(0.14, 0.72, dist);

      vec2 radialVel = toEdge * (uStrength * 0.095);
      vec2 tangent = vec2(-toEdge.y, toEdge.x);
      vec2 rollVel = tangent * (uRollVel * 0.022);
      vec2 panVel = uPan * 0.012;

      vec2 blurVec = (radialVel + rollVel + panVel) * peripheral;
      float blurLen = length(blurVec);

      if (blurLen < 0.00055) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      float maxLen = 0.058 + uBoost * 0.026;
      if (blurLen > maxLen) {
        blurVec *= maxLen / blurLen;
      }

      vec3 accum = vec3(0.0);
      float totalWeight = 0.0;

      const int TAPS = 10;
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i) / float(TAPS - 1);
        float w = 1.0 - fi * 0.58;
        vec2 sampleUv = clamp(vUv - blurVec * fi, vec2(0.001), vec2(0.999));
        accum += texture2D(tDiffuse, sampleUv).rgb * w;
        totalWeight += w;
      }

      vec3 blurred = accum / totalWeight;

      if (uBoost > 0.02) {
        vec2 chromaShift = blurVec * (0.28 * uBoost);
        float r = texture2D(tDiffuse, clamp(vUv - chromaShift, vec2(0.001), vec2(0.999))).r;
        float b = texture2D(tDiffuse, clamp(vUv + chromaShift * 0.6, vec2(0.001), vec2(0.999))).b;
        blurred.r = mix(blurred.r, r, 0.45 * peripheral * uBoost);
        blurred.b = mix(blurred.b, b, 0.45 * peripheral * uBoost);
      }

      gl_FragColor = vec4(blurred, 1.0);
    }
  `,
};

/**
 * Unified 35mm theatrical color-grading pass (runs in display sRGB space after OutputPass):
 * One cohesive "Desert Teal & Amber" print look uniting cliffs, sky, turquoise river,
 * brushed titanium jets, volumetric smoke, vapor clouds, sparks, and golden sun rays.
 */
const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uBoost: { value: 0.0 },
    uAspect: { value: 1.77 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uBoost;
    uniform float uAspect;

    varying vec2 vUv;

    float filmHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec3 col = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0);

      // 1. Perceptual luminance for targeted split-toning
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // 2. Lift / Gamma / Gain — cohesive desert slate-teal shadows & warm Kodak amber highlights
      vec3 shadowTint = vec3(-0.014, 0.008, 0.032);
      vec3 highlightTint = vec3(1.048, 1.006, 0.922);
      vec3 invGamma = vec3(0.985, 1.0, 1.055);

      float shadowWeight = pow(1.0 - luma, 2.0);
      float highlightWeight = smoothstep(0.32, 0.96, luma);

      // Soft lifted 35mm film black toe so canyon crevices stay rich instead of crushed
      col = col * 0.965 + 0.018;
      col += shadowTint * shadowWeight;
      col = pow(max(col, 0.0), invGamma);
      col *= mix(vec3(1.0), highlightTint, highlightWeight);

      // 3. Gentle split-tone harmony lock (unifies rocks, sky, water, fire & smoke under one palette)
      vec3 tealShadow = vec3(0.08, 0.21, 0.28);
      vec3 amberHigh = vec3(1.0, 0.87, 0.66);
      vec3 splitTarget = mix(tealShadow, amberHigh, smoothstep(0.18, 0.84, luma));
      col = mix(col, splitTarget, 0.065);

      // 4. Unified filmic S-curve contrast print emulation
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, 0.32);

      // 5. Selective vibrance (lifts muted midtones slightly without neon clipping on fire/sunbeams)
      float newLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC - minC;
      float vibAmt = (1.0 - sat) * (0.14 + uBoost * 0.06);
      col = mix(vec3(newLuma), col, 1.0 + vibAmt);

      // 6. Subtle warm-edged optical anamorphic vignette drawing the eye down the canyon corridor
      vec2 centered = vUv - 0.5;
      centered.x *= (uAspect * 0.62);
      float vigDist = length(centered);
      float vignette = 1.0 - smoothstep(0.46, 1.18, vigDist) * (0.24 + uBoost * 0.05);
      col *= vignette;

      // 7. Ultra-fine luma-weighted 35mm celluloid grain (stronger in shadows/mids, zero banding)
      float grain = filmHash(vUv * 820.0 + fract(uTime * 7.3) * 19.0) - 0.5;
      float grainMask = smoothstep(0.95, 0.15, newLuma) * 0.017;
      col += grain * grainMask;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Hardware-GPU post-processing pipeline applying linear HDR filmic shutter motion blur,
 * ACESFilmic OutputPass tone mapping / sRGB output, and unified 35mm movie color grading.
 */
export class MotionBlurPipeline {
  private readonly composer: EffectComposer;
  private readonly blurPass: ShaderPass;
  private readonly outputPass: OutputPass;
  private readonly gradePass: ShaderPass;

  private elapsed = 0;
  private strength = 0;
  private rollVel = 0;
  private panX = 0;
  private panY = 0;
  private boost = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    const size = new THREE.Vector2();
    renderer.getSize(size);
    this.composer.setSize(size.x, size.y);

    const aspect = size.x / Math.max(1, size.y);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.blurPass = new ShaderPass(FilmicMotionBlurShader);
    this.blurPass.uniforms.uAspect.value = aspect;
    this.composer.addPass(this.blurPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(CinemaGradeShader);
    this.gradePass.uniforms.uAspect.value = aspect;
    this.composer.addPass(this.gradePass);
  }

  public update(
    dt: number,
    speedRatio: number,
    isBoosting: boolean,
    targetPanX: number,
    targetPanY: number,
    targetRollVel: number,
    active: boolean,
  ): void {
    this.elapsed += dt;
    const targetStrength = active
      ? THREE.MathUtils.clamp(0.18 + speedRatio * 0.34 + (isBoosting ? 0.56 : 0), 0, 1.05)
      : 0.08;
    const targetBoost = active && isBoosting ? 1.0 : 0.0;

    this.strength = THREE.MathUtils.damp(this.strength, targetStrength, 7.5, dt);
    this.boost = THREE.MathUtils.damp(this.boost, targetBoost, isBoosting ? 8.5 : 5.0, dt);
    this.rollVel = THREE.MathUtils.damp(this.rollVel, active ? targetRollVel : 0, 10, dt);
    this.panX = THREE.MathUtils.damp(this.panX, active ? targetPanX : 0, 8, dt);
    this.panY = THREE.MathUtils.damp(this.panY, active ? targetPanY : 0, 8, dt);

    const u = this.blurPass.uniforms;
    u.uStrength.value = this.strength;
    u.uBoost.value = this.boost;
    u.uRollVel.value = THREE.MathUtils.clamp(this.rollVel, -1.6, 1.6);
    u.uPan.value.set(
      THREE.MathUtils.clamp(this.panX, -1.4, 1.4),
      THREE.MathUtils.clamp(this.panY, -1.4, 1.4),
    );
    u.uCenter.value.set(0.5 + this.panX * 0.045, 0.51 + this.panY * 0.035);

    const gu = this.gradePass.uniforms;
    gu.uTime.value = this.elapsed;
    gu.uBoost.value = this.boost;
  }

  public resize(width: number, height: number): void {
    this.composer.setSize(width, height);
    const aspect = width / Math.max(1, height);
    this.blurPass.uniforms.uAspect.value = aspect;
    this.gradePass.uniforms.uAspect.value = aspect;
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.blurPass.material.dispose();
    this.outputPass.dispose();
    this.gradePass.material.dispose();
    this.composer.dispose();
  }
}
