import * as THREE from 'three';

const VOLUMETRIC_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const VOLUMETRIC_FRAGMENT = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uAge;        // 0..1 normalized lifetime
  uniform float uSeed;
  uniform float uMode;       // 0 = fireball->smoke, 1 = billowing smoke, 2 = river mist
  uniform float uSunBias;    // direction of golden-hour key light in view space X
  uniform float uRot;        // billboard Z roll in radians so sun shading stays world-up coherent
  uniform vec3 uFogColor;

  varying vec2 vUv;

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float dist = length(centered);
    if (dist > 1.0) discard;

    // Two counter-scrolling turbulent fBM samples for organic swirling internal billows
    vec2 uv1 = vUv * 0.72 + vec2(uSeed * 0.37, uAge * 0.22 + uSeed * 0.19);
    vec2 uv2 = vUv * 1.18 + vec2(-uAge * 0.18 + uSeed * 0.61, uAge * 0.14);
    float n1 = texture2D(uNoiseTex, uv1).r;
    float n2 = texture2D(uNoiseTex, uv2).r;
    float turb = n1 * 0.62 + n2 * 0.38;

    // Soft spherical density envelope eroded organically as puff cools & dissipates
    float erode = mix(0.18, 0.76, uAge * uAge);
    float baseShape = smoothstep(1.0, 0.15, dist + (turb - 0.52) * 0.68);
    float density = smoothstep(erode, erode + 0.42, baseShape * (0.55 + turb * 0.75));
    if (density < 0.01) discard;

    // Rotate centered coordinate back into screen space so sun always hits top-right rim
    float cs = cos(uRot);
    float sn = sin(uRot);
    vec2 screenPos = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);

    // Fake 3D spherical volumetric normal for self-shadowing across the puff
    float zSphere = sqrt(max(0.0, 1.0 - min(1.0, dist * dist)));
    // Sunlit top-right rim vs cool shadowed underside (approximating key sun at (+38,+52,+24))
    float lightDir = clamp(screenPos.x * uSunBias * 0.42 + screenPos.y * 0.62 + zSphere * 0.36, -0.35, 1.0);
    float sunFactor = smoothstep(-0.35, 0.95, lightDir + (n1 - 0.5) * 0.42);

    vec3 col;
    float alpha = density;

    if (uMode < 0.5) {
      // Mode 0: True volumetric fireball cooling through blackbody heat into dark smoke!
      float coreHeat = clamp((1.0 - dist * 0.85) * (1.28 - uAge * 1.65) + (n2 - 0.45) * 0.45, 0.0, 1.0);

      vec3 smokeShadow = vec3(0.075, 0.078, 0.095);
      vec3 smokeLit = vec3(0.32, 0.25, 0.22);
      vec3 smokeCol = mix(smokeShadow, smokeLit, sunFactor);

      vec3 deepFire = vec3(0.76, 0.14, 0.02);
      vec3 midFire = vec3(1.15, 0.46, 0.06);
      vec3 hotCore = vec3(1.45, 1.18, 0.65);

      vec3 fireCol = mix(deepFire, midFire, smoothstep(0.18, 0.58, coreHeat));
      fireCol = mix(fireCol, hotCore, smoothstep(0.62, 0.96, coreHeat));

      float fireMix = smoothstep(0.14, 0.46, coreHeat);
      col = mix(smokeCol, fireCol, fireMix);

      float fadeIn = smoothstep(0.0, 0.07, uAge);
      float fadeOut = smoothstep(1.0, 0.38, uAge);
      alpha = density * fadeIn * fadeOut * mix(0.92, 0.68, uAge);
    } else if (uMode < 1.5) {
      // Mode 1: Volumetric self-shadowed grey/charcoal smoke (missile contrail & damage trail)
      vec3 shadowCol = mix(vec3(0.28, 0.31, 0.37), vec3(0.09, 0.095, 0.115), uSeed > 0.5 ? 0.82 : 0.0);
      vec3 litCol = mix(vec3(0.84, 0.87, 0.90), vec3(0.38, 0.32, 0.29), uSeed > 0.5 ? 0.72 : 0.0);
      col = mix(shadowCol, litCol, sunFactor);
      float fadeIn = smoothstep(0.0, 0.1, uAge);
      float fadeOut = smoothstep(1.0, 0.22, uAge);
      alpha = density * fadeIn * fadeOut * 0.72;
    } else {
      // Mode 2: Soft low-altitude river spray / vapor mist
      vec3 mistShadow = vec3(0.42, 0.72, 0.84);
      vec3 mistLit = vec3(0.90, 0.97, 1.0);
      col = mix(mistShadow, mistLit, sunFactor);
      float fadeIn = smoothstep(0.0, 0.12, uAge);
      float fadeOut = smoothstep(1.0, 0.25, uAge);
      alpha = density * fadeIn * fadeOut * 0.52;
    }

    col = mix(col, uFogColor, clamp(uAge * 0.18, 0.0, 0.2));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function hash2(ix: number, iy: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates a tileable seamless fBM turbulence noise texture (linear) for volumetric smoke.
 */
function createSeamlessNoiseTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const periodicNoise = (x: number, y: number, period: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const x0 = ((ix % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((iy % period) + period) % period;
    const y1 = (y0 + 1) % period;

    const a = hash2(x0, y0);
    const b = hash2(x1, y0);
    const c = hash2(x0, y1);
    const d = hash2(x1, y1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let val = 0;
      val += periodicNoise(u * 4, v * 4, 4) * 0.5;
      val += periodicNoise(u * 8, v * 8, 8) * 0.28;
      val += periodicNoise(u * 16, v * 16, 16) * 0.14;
      val += periodicNoise(u * 32, v * 32, 32) * 0.08;
      const b = Math.round(THREE.MathUtils.clamp(val, 0, 1) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = b;
      data[idx + 1] = b;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Builds an angular flattened metal/rock shard geometry for instanced debris flakes.
 */
function createShardFlakeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.TetrahedronGeometry(0.34, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Flatten into a jagged plate/chip that catches sunlight boldly as it tumbles
    const jitter = 0.85 + Math.sin(i * 4.13) * 0.24;
    pos.setXYZ(i, x * 1.45 * jitter, y * 0.36 * jitter, z * 1.1 * jitter);
  }
  geo.computeVertexNormals();
  return geo;
}

interface PuffParticle {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  drag: number;
  buoyancy: number;
  isBillboard: boolean;
}

interface SpeedStreak {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

/**
 * Struct-of-arrays GPU-instanced particle pool: zero GC, 1 draw call per layer,
 * hundreds of tiny flying sparks, tumbling metallic/rock flakes, and water droplets.
 */
class InstancedParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly velocityAligned: boolean;
  private readonly coolsToEmber: boolean;
  private readonly bounceOnWater: boolean;

  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly rx: Float32Array;
  private readonly ry: Float32Array;
  private readonly rz: Float32Array;
  private readonly avx: Float32Array;
  private readonly avy: Float32Array;
  private readonly avz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly baseScale: Float32Array;
  private readonly drag: Float32Array;
  private readonly gravity: Float32Array;
  private readonly cr: Float32Array;
  private readonly cg: Float32Array;
  private readonly cb: Float32Array;

  private cursor = 0;
  private activeCount = 0;
  private colorDirty = false;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    options: { velocityAligned?: boolean; coolsToEmber?: boolean; bounceOnWater?: boolean } = {},
  ) {
    this.capacity = capacity;
    this.velocityAligned = Boolean(options.velocityAligned);
    this.coolsToEmber = Boolean(options.coolsToEmber);
    this.bounceOnWater = Boolean(options.bounceOnWater);

    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);

    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.rx = new Float32Array(capacity);
    this.ry = new Float32Array(capacity);
    this.rz = new Float32Array(capacity);
    this.avx = new Float32Array(capacity);
    this.avy = new Float32Array(capacity);
    this.avz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseScale = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.cr = new Float32Array(capacity);
    this.cg = new Float32Array(capacity);
    this.cb = new Float32Array(capacity);

    this.clear();
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    maxLife: number,
    r: number,
    g: number,
    b: number,
    drag: number,
    gravity: number,
    spinRate = 12,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.maxLife[i] <= 0) {
      this.activeCount++;
    }

    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.rx[i] = Math.random() * Math.PI * 2;
    this.ry[i] = Math.random() * Math.PI * 2;
    this.rz[i] = Math.random() * Math.PI * 2;
    this.avx[i] = (Math.random() - 0.5) * spinRate;
    this.avy[i] = (Math.random() - 0.5) * spinRate;
    this.avz[i] = (Math.random() - 0.5) * spinRate;
    this.life[i] = 0;
    this.maxLife[i] = maxLife;
    this.baseScale[i] = scale;
    this.drag[i] = drag;
    this.gravity[i] = gravity;
    this.cr[i] = r;
    this.cg[i] = g;
    this.cb[i] = b;

    _color.setRGB(r, g, b);
    this.mesh.setColorAt(i, _color);
    this.colorDirty = true;
  }

  public update(dt: number): void {
    if (this.activeCount === 0 && !this.colorDirty) return;

    let matDirty = false;
    let remaining = 0;

    for (let i = 0; i < this.capacity; i++) {
      const maxL = this.maxLife[i];
      if (maxL <= 0) continue;

      const l = this.life[i] + dt;
      if (l >= maxL) {
        this.maxLife[i] = 0;
        this.mesh.setMatrixAt(i, _zeroMatrix);
        matDirty = true;
        continue;
      }

      remaining++;
      this.life[i] = l;
      const t = l / maxL;

      const d = this.drag[i] > 0 ? Math.exp(-this.drag[i] * dt) : 1;
      let vx = this.vx[i] * d;
      let vy = this.vy[i] * d - this.gravity[i] * dt;
      let vz = this.vz[i] * d;

      let px = this.px[i] + vx * dt;
      let py = this.py[i] + vy * dt;
      let pz = this.pz[i] + vz * dt;

      if (this.bounceOnWater && py < 0.22 && vy < 0) {
        py = 0.22;
        vy = -vy * 0.34;
        vx *= 0.72;
        vz *= 0.72;
        // Skip extra bouncing once energy is gone so pieces settle cleanly
        if (Math.abs(vy) < 1.2) {
          this.life[i] = Math.max(l, maxL * 0.85);
        }
      }

      this.px[i] = px;
      this.py[i] = py;
      this.pz[i] = pz;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;

      const fade = Math.max(0.01, 1 - t * t);
      const s = this.baseScale[i] * fade;

      _pos.set(px, py, pz);
      if (this.velocityAligned) {
        const spd = Math.hypot(vx, vy, vz);
        if (spd > 0.01) {
          _dir.set(vx / spd, vy / spd, vz / spd);
          _quat.setFromUnitVectors(_yUp, _dir);
          // Stretch tiny flying sparks along velocity vector for crisp fiery streaks
          const stretch = Math.min(5.8, 1.4 + spd * 0.11);
          _scale.set(s * 0.55, s * stretch, s * 0.55);
        } else {
          _quat.identity();
          _scale.setScalar(s);
        }
      } else {
        this.rx[i] += this.avx[i] * dt;
        this.ry[i] += this.avy[i] * dt;
        this.rz[i] += this.avz[i] * dt;
        _euler.set(this.rx[i], this.ry[i], this.rz[i]);
        _quat.setFromEuler(_euler);
        _scale.setScalar(s);
      }

      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
      matDirty = true;

      if (this.coolsToEmber) {
        // Cool glowing white-gold sparks down through orange to deep crimson embers
        const heat = Math.max(0, 1 - t * 1.15);
        _color.setRGB(
          this.cr[i] * (0.35 + heat * 0.95),
          this.cg[i] * Math.pow(heat, 1.45),
          this.cb[i] * Math.pow(heat, 2.8),
        );
        this.mesh.setColorAt(i, _color);
        this.colorDirty = true;
      }
    }

    this.activeCount = remaining;
    if (matDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.colorDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
      this.colorDirty = false;
    }
  }

  public clear(): void {
    this.maxLife.fill(0);
    this.life.fill(0);
    this.activeCount = 0;
    this.cursor = 0;
    for (let i = 0; i < this.capacity; i++) {
      this.mesh.setMatrixAt(i, _zeroMatrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.colorDirty = false;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const _camQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _yUp = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

/**
 * Combined volumetric fire & smoke billboard system + GPU-instanced particle pools
 * capable of rendering over a thousand tiny flying sparks, tumbling metallic/rock
 * flakes, and shimmering river droplets in just 3 draw calls.
 */
export class VoxelEffects {
  public readonly group = new THREE.Group();
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1);
  private readonly speedStreakGeo = new THREE.ConeGeometry(0.11, 10.5, 5);
  private readonly noiseTex: THREE.CanvasTexture;
  private readonly fogColor = new THREE.Color(0xa3c5d9);

  private readonly speedLineMat = new THREE.MeshBasicMaterial({
    color: 0xe6f8ff,
    transparent: true,
    opacity: 0.48,
  });

  // 3 GPU-instanced particle layers = 1,060 tiny flying pieces in 3 draw calls!
  private readonly sparkPool: InstancedParticlePool;
  private readonly debrisPool: InstancedParticlePool;
  private readonly dropletPool: InstancedParticlePool;

  private readonly puffs: PuffParticle[] = [];
  private readonly speedStreaks: SpeedStreak[] = [];
  private readonly maxPuffs = 155;
  private readonly maxStreaks = 24;

  constructor() {
    this.speedStreakGeo.rotateX(Math.PI / 2);
    this.noiseTex = createSeamlessNoiseTexture();

    // 1. Velocity-stretched incandescent sparks & cooling embers (420 pieces, 1 draw call)
    const sparkGeo = new THREE.OctahedronGeometry(0.18, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkPool = new InstancedParticlePool(sparkGeo, sparkMat, 420, {
      velocityAligned: true,
      coolsToEmber: true,
      bounceOnWater: true,
    });
    this.sparkPool.mesh.renderOrder = 6;
    this.group.add(this.sparkPool.mesh);

    // 2. Tumbling jagged metal plates, charred soot flakes & sandstone chips (360 pieces, 1 draw call)
    const debrisGeo = createShardFlakeGeometry();
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.65,
      flatShading: true,
    });
    this.debrisPool = new InstancedParticlePool(debrisGeo, debrisMat, 360, {
      bounceOnWater: true,
    });
    this.group.add(this.debrisPool.mesh);

    // 3. Sunlit turquoise river droplets & crystal pickup bursts (280 pieces, 1 draw call)
    const dropletGeo = new THREE.OctahedronGeometry(0.19, 0);
    const dropletMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.1,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    this.dropletPool = new InstancedParticlePool(dropletGeo, dropletMat, 280);
    this.group.add(this.dropletPool.mesh);
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    mode: 0 | 1 | 2,
    seed: number,
    drag = 2.0,
    buoyancy = 1.6,
  ): void {
    let mat: THREE.ShaderMaterial;
    let mesh: THREE.Mesh;

    if (this.puffs.length >= this.maxPuffs) {
      const oldest = this.puffs.shift()!;
      mesh = oldest.mesh;
      mat = oldest.mat;
      mat.uniforms.uAge.value = 0;
      mat.uniforms.uSeed.value = seed;
      mat.uniforms.uMode.value = mode;
      mesh.renderOrder = mode === 0 ? 5 : 4;
    } else {
      mat = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_VERTEX,
        fragmentShader: VOLUMETRIC_FRAGMENT,
        uniforms: {
          uNoiseTex: { value: this.noiseTex },
          uAge: { value: 0 },
          uSeed: { value: seed },
          uMode: { value: mode },
          uSunBias: { value: 0.85 },
          uRot: { value: 0 },
          uFogColor: { value: this.fogColor },
        },
        transparent: true,
        depthWrite: false,
      });
      mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.renderOrder = mode === 0 ? 5 : 4;
      this.group.add(mesh);
    }

    const angle = Math.random() * Math.PI * 2;
    mat.uniforms.uRot.value = angle;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);

    this.puffs.push({
      mesh,
      mat,
      vx,
      vy,
      vz,
      angle,
      spin: (Math.random() - 0.5) * 1.4,
      life: 0,
      maxLife,
      startScale,
      endScale,
      drag,
      buoyancy,
      isBillboard: true,
    });
  }

  /**
   * Volumetric explosion + dense burst of ~85–130 tiny flying pieces
   * (streaking white-gold sparks cooling to embers + tumbling hull plates & red-trim chips).
   */
  public spawnExplosion(x: number, y: number, z: number, scale = 1.0): void {
    // 1. Dense cooling fireball core billows (Mode 0)
    const fireCount = Math.round(9 * Math.max(0.75, scale));
    for (let i = 0; i < fireCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 6.5) * scale;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 2.2 * scale,
        y + (Math.random() - 0.5) * 2.0 * scale,
        z + (Math.random() - 0.5) * 1.8 * scale,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd * 0.65 + 1.8,
        8 + Math.random() * 7,
        (2.4 + Math.random() * 1.4) * scale,
        (6.8 + Math.random() * 3.4) * scale,
        0.95 + Math.random() * 0.45,
        0,
        Math.random(),
        2.3,
        3.2,
      );
    }

    // 2. Outer rolling dark smoke billows (Mode 1, dark seed > 0.5)
    const smokeCount = Math.round(6 * Math.max(0.75, scale));
    for (let i = 0; i < smokeCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 7.5) * scale;
      this.spawnPuff(
        x + Math.cos(angle) * 1.4 * scale,
        y - Math.random() * 1.2 * scale,
        z + (Math.random() - 0.5) * 2.2 * scale,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd * 0.5 + 1.2,
        11 + Math.random() * 6,
        (2.8 + Math.random() * 1.4) * scale,
        (8.6 + Math.random() * 3.2) * scale,
        1.25 + Math.random() * 0.48,
        1,
        0.65 + Math.random() * 0.35,
        1.7,
        3.8,
      );
    }

    // 3. Dozens of velocity-stretched fiery sparks & cooling embers
    const sparkCount = Math.round(48 * Math.max(0.8, scale));
    for (let i = 0; i < sparkCount; i++) {
      const spd = (14 + Math.random() * 34) * Math.sqrt(scale);
      const theta = Math.random() * Math.PI * 2;
      const cosPhi = Math.random() * 2 - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const hot = Math.random() > 0.35;
      this.sparkPool.spawn(
        x + (Math.random() - 0.5) * 1.2 * scale,
        y + (Math.random() - 0.5) * 1.2 * scale,
        z + (Math.random() - 0.5) * 1.2 * scale,
        Math.cos(theta) * sinPhi * spd,
        cosPhi * spd * 0.85 + 4.5,
        Math.sin(theta) * sinPhi * spd + 12,
        (0.55 + Math.random() * 0.72) * Math.min(1.4, Math.max(0.8, scale)),
        0.48 + Math.random() * 0.72,
        hot ? 1.5 : 1.35,
        hot ? 1.22 : 0.62,
        hot ? 0.65 : 0.14,
        1.35,
        14.5,
      );
    }

    // 4. Dozens of tumbling jagged hull flakes, charred steel, bright rivets & red trim chips
    const debrisCount = Math.round(42 * Math.max(0.8, scale));
    for (let i = 0; i < debrisCount; i++) {
      const spd = (9 + Math.random() * 26) * Math.sqrt(scale);
      const theta = Math.random() * Math.PI * 2;
      const cosPhi = Math.random() * 2 - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

      const roll = Math.random();
      let r: number;
      let g: number;
      let b: number;
      if (roll < 0.42) {
        // Charred gunmetal hull shard
        const shade = 0.08 + Math.random() * 0.1;
        r = shade;
        g = shade * 1.05;
        b = shade * 1.2;
      } else if (roll < 0.68) {
        // Sun-glinting bare titanium/aluminum flake
        const shade = 0.42 + Math.random() * 0.35;
        r = shade;
        g = shade * 1.02;
        b = shade * 1.08;
      } else if (roll < 0.85) {
        // Interceptor crimson/orange painted wing chip
        r = 0.72 + Math.random() * 0.28;
        g = 0.12 + Math.random() * 0.18;
        b = 0.08;
      } else {
        // White-hot glowing shrapnel fragment
        r = 1.15;
        g = 0.48 + Math.random() * 0.38;
        b = 0.08;
      }

      this.debrisPool.spawn(
        x + (Math.random() - 0.5) * 1.6 * scale,
        y + (Math.random() - 0.5) * 1.4 * scale,
        z + (Math.random() - 0.5) * 1.4 * scale,
        Math.cos(theta) * sinPhi * spd,
        cosPhi * spd * 0.75 + 5.0,
        Math.sin(theta) * sinPhi * spd + 14,
        (0.42 + Math.random() * 1.12) * Math.min(1.45, Math.max(0.75, scale)),
        0.72 + Math.random() * 0.95,
        r,
        g,
        b,
        0.75,
        17.5,
        18,
      );
    }
  }

  /**
   * Volumetric swirling smoke puff (missile contrail or damaged aircraft trail).
   */
  public spawnSmokePuff(x: number, y: number, z: number, scale = 0.65, dark = false): void {
    this.spawnPuff(
      x + (Math.random() - 0.5) * 0.25,
      y + (Math.random() - 0.5) * 0.25,
      z,
      (Math.random() - 0.5) * 1.4,
      0.8 + Math.random() * 1.1,
      14,
      scale * 1.25,
      scale * 4.4,
      0.82 + Math.random() * 0.3,
      1,
      dark ? 0.6 + Math.random() * 0.35 : Math.random() * 0.42,
      1.3,
      2.4,
    );
  }

  /**
   * Tiny glowing embers & charred metal flecks shed by damaged enemy aircraft.
   */
  public spawnDamageFleck(x: number, y: number, z: number): void {
    this.sparkPool.spawn(
      x + (Math.random() - 0.5) * 0.9,
      y + (Math.random() - 0.5) * 0.5,
      z,
      (Math.random() - 0.5) * 7,
      (Math.random() - 0.3) * 5,
      22 + Math.random() * 12,
      0.48 + Math.random() * 0.35,
      0.38 + Math.random() * 0.28,
      1.4,
      0.72,
      0.16,
      1.2,
      9.0,
    );
    if (Math.random() > 0.4) {
      this.debrisPool.spawn(
        x + (Math.random() - 0.5) * 0.8,
        y + (Math.random() - 0.5) * 0.4,
        z,
        (Math.random() - 0.5) * 9,
        1 + Math.random() * 4,
        24 + Math.random() * 10,
        0.42 + Math.random() * 0.36,
        0.55 + Math.random() * 0.35,
        0.12,
        0.13,
        0.15,
        0.7,
        14.0,
        16,
      );
    }
  }

  /**
   * High-velocity ricochet spark spray & tiny sheared metal chips on bullet impact.
   */
  public spawnHitSparks(x: number, y: number, z: number): void {
    this.spawnPuff(x, y, z, 0, 0.8, 10, 1.1, 2.8, 0.3, 0, Math.random(), 3.0, 1.2);
    for (let i = 0; i < 24; i++) {
      const spd = 12 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      this.sparkPool.spawn(
        x,
        y,
        z,
        Math.cos(theta) * Math.cos(phi) * spd,
        Math.sin(phi) * spd + 2.0,
        Math.sin(theta) * Math.cos(phi) * spd + 14,
        0.42 + Math.random() * 0.45,
        0.24 + Math.random() * 0.28,
        1.45,
        1.15,
        0.58,
        2.1,
        12.0,
      );
    }
    for (let i = 0; i < 8; i++) {
      this.debrisPool.spawn(
        x,
        y,
        z,
        (Math.random() - 0.5) * 20,
        2 + Math.random() * 12,
        10 + Math.random() * 16,
        0.38 + Math.random() * 0.42,
        0.46 + Math.random() * 0.38,
        0.55 + Math.random() * 0.3,
        0.56 + Math.random() * 0.28,
        0.6 + Math.random() * 0.25,
        0.9,
        16.5,
        22,
      );
    }
  }

  /**
   * Terracotta sandstone chips & sparks when scraping a canyon arch or rock pillar.
   */
  public spawnRockImpact(x: number, y: number, z: number): void {
    for (let i = 0; i < 30; i++) {
      const shade = 0.72 + Math.random() * 0.35;
      this.debrisPool.spawn(
        x + (Math.random() - 0.5) * 1.4,
        y + (Math.random() - 0.5) * 1.0,
        z,
        (Math.random() - 0.5) * 26,
        2 + Math.random() * 16,
        14 + Math.random() * 20,
        0.48 + Math.random() * 0.82,
        0.7 + Math.random() * 0.75,
        0.62 * shade,
        0.26 * shade,
        0.14 * shade,
        0.6,
        19.5,
        19,
      );
    }
    for (let i = 0; i < 16; i++) {
      this.sparkPool.spawn(
        x,
        y,
        z,
        (Math.random() - 0.5) * 22,
        2 + Math.random() * 14,
        16 + Math.random() * 18,
        0.5 + Math.random() * 0.42,
        0.28 + Math.random() * 0.32,
        1.5,
        0.95,
        0.38,
        2.0,
        14.0,
      );
    }
  }

  /**
   * Sparkling crystalline shard burst when grabbing a repair or boost pickup.
   */
  public spawnPickupBurst(x: number, y: number, z: number, isRepair: boolean): void {
    for (let i = 0; i < 32; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 18;
      const lift = (Math.random() - 0.25) * 14;
      const r = isRepair ? 0.16 : 0.25;
      const g = isRepair ? 0.96 : 0.88;
      const b = isRepair ? 0.52 : 1.0;
      this.dropletPool.spawn(
        x + (Math.random() - 0.5) * 0.8,
        y + (Math.random() - 0.5) * 0.8,
        z,
        Math.cos(angle) * spd,
        lift + 3.5,
        Math.sin(angle) * spd + 14,
        0.52 + Math.random() * 0.65,
        0.48 + Math.random() * 0.42,
        r,
        g,
        b,
        1.4,
        7.5,
        14,
      );
    }
  }

  /**
   * River mist puffs plus sparkling flying turquoise & white spray droplets.
   */
  public spawnWaterWake(x: number, z: number): void {
    const spread = 0.9 + Math.random() * 1.2;
    for (const side of [-1, 1]) {
      this.spawnPuff(
        x + side * spread,
        0.55,
        z + 1.5,
        side * (3.2 + Math.random() * 2.8),
        1.4 + Math.random() * 1.6,
        24 + Math.random() * 9,
        1.1 + Math.random() * 0.4,
        3.2 + Math.random() * 1.2,
        0.48 + Math.random() * 0.2,
        2,
        Math.random(),
        1.9,
        0.4,
      );

      for (let d = 0; d < 5; d++) {
        const bright = Math.random() > 0.45;
        this.dropletPool.spawn(
          x + side * (spread + Math.random() * 0.9),
          0.35 + Math.random() * 0.35,
          z + 0.8 + Math.random() * 1.8,
          side * (4.5 + Math.random() * 7.5),
          3.4 + Math.random() * 6.5,
          26 + Math.random() * 16,
          0.32 + Math.random() * 0.45,
          0.48 + Math.random() * 0.38,
          bright ? 0.88 : 0.28,
          bright ? 0.97 : 0.78,
          bright ? 1.0 : 0.9,
          0.75,
          16.5,
          10,
        );
      }
    }
  }

  public spawnSpeedLine(worldZ: number): void {
    const side = Math.random() > 0.5 ? 1 : -1;
    const x = side * (9 + Math.random() * 14);
    const y = 3 + Math.random() * 16;
    if (this.speedStreaks.length >= this.maxStreaks) {
      const oldest = this.speedStreaks.shift()!;
      this.group.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.speedStreakGeo, this.speedLineMat);
    mesh.position.set(x, y, worldZ);
    this.group.add(mesh);

    this.speedStreaks.push({
      mesh,
      life: 0,
      maxLife: 0.45,
    });
  }

  public update(dt: number, cameraQuat?: THREE.Quaternion): void {
    if (cameraQuat) {
      _camQuat.copy(cameraQuat);
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        p.mat.dispose();
        this.puffs.splice(i, 1);
        continue;
      }

      const age = p.life / p.maxLife;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.buoyancy * dt;
      p.vz *= damp;

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      const grow = 1 - Math.pow(1 - age, 2.2);
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, grow));

      p.angle += p.spin * dt;
      p.mat.uniforms.uRot.value = p.angle;
      if (p.isBillboard && cameraQuat) {
        _rollQuat.setFromAxisAngle(_zAxis, p.angle);
        p.mesh.quaternion.copy(_camQuat).multiply(_rollQuat);
      }

      p.mat.uniforms.uAge.value = age;
    }

    this.sparkPool.update(dt);
    this.debrisPool.update(dt);
    this.dropletPool.update(dt);

    for (let i = this.speedStreaks.length - 1; i >= 0; i--) {
      const s = this.speedStreaks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.group.remove(s.mesh);
        this.speedStreaks.splice(i, 1);
        continue;
      }
      s.mesh.position.z += 145 * dt;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.puffs.length; i++) {
      this.group.remove(this.puffs[i].mesh);
      this.puffs[i].mat.dispose();
    }
    this.puffs.length = 0;

    for (let i = 0; i < this.speedStreaks.length; i++) {
      this.group.remove(this.speedStreaks[i].mesh);
    }
    this.speedStreaks.length = 0;

    this.sparkPool.clear();
    this.debrisPool.clear();
    this.dropletPool.clear();
  }

  public dispose(): void {
    this.clear();
    this.quadGeo.dispose();
    this.speedStreakGeo.dispose();
    this.noiseTex.dispose();
    this.speedLineMat.dispose();
    this.sparkPool.dispose();
    this.debrisPool.dispose();
    this.dropletPool.dispose();
  }
}
