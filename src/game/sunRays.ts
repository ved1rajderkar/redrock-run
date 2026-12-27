import * as THREE from 'three';

const RAY_AXIS = new THREE.Vector3(0, 1, 0);
// Aligned with the golden-hour key DirectionalLight (+38, +52, +24), angled slightly steeper
// across the canyon gorge so beams slice dramatically from the right rim onto the river.
const SUN_RAY_DIR = new THREE.Vector3(34, 48, 9).normalize();
const SUN_RAY_QUAT = new THREE.Quaternion().setFromUnitVectors(RAY_AXIS, SUN_RAY_DIR);

const SUN_RAY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPosition = viewMatrix * worldPosition;
    vViewPos = -mvPosition.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SUN_RAY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 viewDir = normalize(vViewPos);
    // Soft cylindrical edge falloff so beams never expose hard polygon silhouettes
    float fresnel = abs(dot(normalize(vNormalV), viewDir));
    float edgeFade = pow(clamp(fresnel, 0.0, 1.0), 1.85);

    // Brightest streaming over the sunlit cliff lip (vUv.y = 1), softening into humid river air
    float heightFade = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.72, vUv.y);

    // Distinct parallel light shafts + gently drifting sunlit dust motes inside the beam
    float beamStreak = 0.58 + 0.42 * sin(vUv.x * 18.8495 + vWorldPos.z * 0.25 + sin(uTime * 0.35));
    float fineStreak = 0.72 + 0.28 * noise2(vec2(vUv.x * 10.0 + vWorldPos.z * 0.12, uTime * 0.18));
    float dustWisp = noise2(vec2(vWorldPos.z * 0.14 + uTime * 0.28, vWorldPos.y * 0.12 - uTime * 0.22));
    float dustMask = 0.74 + 0.44 * dustWisp;

    // Fade gently when flying straight through a ray or very far in horizon fog
    float dist = length(vViewPos);
    float nearFade = smoothstep(4.0, 22.0, dist);
    float farFade = smoothstep(285.0, 62.0, dist);

    float alpha = edgeFade * heightFade * beamStreak * fineStreak * dustMask * nearFade * farFade * uIntensity;
    if (alpha < 0.002) discard;

    // Golden-hour Mie scatter: luminous cream-gold core fading to warm desert amber
    vec3 amberHaze = vec3(1.0, 0.68, 0.32);
    vec3 sunCore = vec3(1.0, 0.91, 0.68);
    vec3 col = mix(amberHaze, sunCore, clamp(edgeFade * 0.78 + vUv.y * 0.32, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RIM_GLOW_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIM_GLOW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;

    float ang = atan(p.y, p.x);
    // Subtle fanning crepuscular sky rays radiating over the upper-right canyon rim
    float rays = 0.55 + 0.45 * sin(ang * 9.0 + uTime * 0.12) * sin(ang * 5.0 - uTime * 0.08);
    float radial = pow(max(0.0, 1.0 - d), 2.6);
    float core = pow(max(0.0, 1.0 - d), 5.2);

    vec3 haloCol = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.94, 0.78), core);
    float alpha = (radial * rays * 0.22 + core * 0.34);

    gl_FragColor = vec4(haloCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Shared single-pass volumetric light system producing crepuscular golden-hour
 * sunbeams slicing diagonally between canyon cliffs and beneath sandstone arches.
 * All shafts share 1 tapered geometry + 1 GLSL ShaderMaterial with world-space
 * drifting dust striations so recycling canyon segments allocates zero shaders.
 */
export class SunRaySystem {
  public readonly skyGlowMesh: THREE.Mesh;
  private readonly beamGeo: THREE.CylinderGeometry;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly skyGlowGeo: THREE.PlaneGeometry;
  private readonly skyGlowMat: THREE.ShaderMaterial;
  private elapsed = 0;

  constructor() {
    // Shared unit tapered volumetric cone (narrow upper rim aperture -> wider lower river spread)
    this.beamGeo = new THREE.CylinderGeometry(0.42, 1.0, 1.0, 12, 1, true);
    this.beamMat = new THREE.ShaderMaterial({
      vertexShader: SUN_RAY_VERTEX,
      fragmentShader: SUN_RAY_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.16 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });

    // Subtle atmospheric sun-scatter glare & fanning rays above the upper-right canyon rim
    this.skyGlowGeo = new THREE.PlaneGeometry(240, 240);
    this.skyGlowMat = new THREE.ShaderMaterial({
      vertexShader: RIM_GLOW_VERTEX,
      fragmentShader: RIM_GLOW_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.skyGlowMesh = new THREE.Mesh(this.skyGlowGeo, this.skyGlowMat);
    this.skyGlowMesh.position.set(118, 92, -260);
    this.skyGlowMesh.lookAt(0, 8, 12);
    this.skyGlowMesh.renderOrder = 1;
  }

  /**
   * Spawns a diagonally angled volumetric sunbeam shaft anchored inside a canyon segment.
   */
  public createBeam(x: number, y: number, z: number, radius: number, length: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.beamGeo, this.beamMat);
    mesh.position.set(x, y, z);
    mesh.quaternion.copy(SUN_RAY_QUAT);
    mesh.scale.set(radius, length, radius);
    mesh.renderOrder = 2;
    return mesh;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.beamMat.uniforms.uTime.value = this.elapsed;
    this.skyGlowMat.uniforms.uTime.value = this.elapsed;
  }

  public dispose(): void {
    this.beamGeo.dispose();
    this.beamMat.dispose();
    this.skyGlowGeo.dispose();
    this.skyGlowMat.dispose();
  }
}
