import * as THREE from 'three';

function hash2(ix: number, iy: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createVaporNoiseTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const periodic = (x: number, y: number, period: number) => {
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
      val += periodic(u * 4, v * 4, 4) * 0.5;
      val += periodic(u * 8, v * 8, 8) * 0.28;
      val += periodic(u * 16, v * 16, 16) * 0.14;
      val += periodic(u * 32, v * 32, 32) * 0.08;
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

const RIBBON_VERTEX = /* glsl */ `
  attribute float aAge;
  varying vec2 vUv;
  varying float vAge;
  void main() {
    vUv = uv;
    vAge = aAge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vAge;

  void main() {
    // Distance from ribbon centerline (0 at core, 1 at soft feathered edge)
    float edgeDist = abs(vUv.y * 2.0 - 1.0);

    // Counter-scrolling turbulent wisps emulate humid air tearing into swirling vapor
    float n1 = texture2D(uNoiseTex, vec2(vUv.x * 2.8 - uTime * 2.2, vUv.y * 1.1 + uTime * 0.25)).r;
    float n2 = texture2D(uNoiseTex, vec2(vUv.x * 5.2 - uTime * 3.4, vUv.y * 1.8 - uTime * 0.18)).r;
    float wisp = n1 * 0.65 + n2 * 0.35;

    // Crisp condensed thread near wingtip dissolves into broad cottony wisps aft
    float edgeSoft = mix(0.45, 0.92, vAge);
    float core = smoothstep(1.0, 1.0 - edgeSoft, edgeDist + (wisp - 0.5) * mix(0.18, 0.62, vAge));

    float fadeIn = smoothstep(0.0, 0.04, vAge);
    float fadeOut = pow(1.0 - vAge, 1.55);
    float breakup = smoothstep(mix(0.05, 0.36, vAge), 0.78, wisp + (1.0 - edgeDist) * 0.55);

    float alpha = core * fadeIn * fadeOut * breakup * uOpacity;
    if (alpha < 0.008) discard;

    // Warm golden-hour sunlit ivory top vs cool sky-blue shadowed moisture rim
    vec3 coolMist = vec3(0.70, 0.86, 0.96);
    vec3 sunlitVapor = vec3(1.0, 0.97, 0.93);
    vec3 col = mix(coolMist, sunlitVapor, clamp(vUv.y * 0.75 + (1.0 - vAge) * 0.28 + n1 * 0.15, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WING_SHEET_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WING_SHEET_FRAGMENT = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    // vUv.x = chordwise (0 leading edge -> 1 trailing edge / wake)
    // vUv.y = spanwise (0 fuselage root -> 1 wingtip)
    float n1 = texture2D(uNoiseTex, vec2(vUv.x * 1.4 - uTime * 3.8, vUv.y * 2.2)).r;
    float n2 = texture2D(uNoiseTex, vec2(vUv.x * 2.9 - uTime * 5.6, vUv.y * 3.5 + 0.3)).r;
    float mist = n1 * 0.62 + n2 * 0.38;

    float chordMask = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.32, vUv.x);
    float spanMask = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    float streak = smoothstep(0.28, 0.78, mist + chordMask * 0.22);

    float alpha = chordMask * spanMask * streak * uOpacity;
    if (alpha < 0.008) discard;

    vec3 coolRim = vec3(0.76, 0.90, 0.98);
    vec3 warmCloud = vec3(1.0, 0.98, 0.94);
    vec3 col = mix(coolRim, warmCloud, smoothstep(0.2, 0.85, mist * 0.7 + vUv.y * 0.35));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const VAPOR_CONE_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalW;
  void main() {
    vUv = uv;
    // Rapid aft-travelling condensation pressure ripples along the shock collar
    vec3 pos = position;
    float skirt = smoothstep(0.15, 1.0, 1.0 - uv.y);
    float ripple = sin(uv.x * 37.699 + uTime * 11.0) * 0.08 + sin(uv.y * 22.0 + uTime * 28.0) * 0.05;
    pos += normal * ripple * skirt;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const VAPOR_CONE_FRAGMENT = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalW;

  void main() {
    // vUv.y: 1 at narrow leading shock apex (-Z), 0 at wide trailing torn cloud skirt (+Z)
    float lead = smoothstep(1.0, 0.76, vUv.y);
    float n1 = texture2D(uNoiseTex, vec2(vUv.x * 3.0, vUv.y * 1.4 - uTime * 4.2)).r;
    float n2 = texture2D(uNoiseTex, vec2(vUv.x * 6.0 + 0.4, vUv.y * 2.5 - uTime * 6.4)).r;
    float cloud = n1 * 0.6 + n2 * 0.4;

    float tail = smoothstep(0.0, 0.56, vUv.y + (cloud - 0.5) * 0.42);
    float density = smoothstep(0.24, 0.76, cloud + lead * 0.34);

    float alpha = lead * tail * density * uOpacity;
    if (alpha < 0.008) discard;

    // Golden-hour top sunlight vs cool cyan-tinted canyon mist underside
    float sunLight = smoothstep(-0.5, 0.85, vNormalW.y * 0.8 + vNormalW.x * 0.45);
    vec3 shadowMist = vec3(0.66, 0.86, 0.96);
    vec3 litCloud = vec3(1.0, 0.97, 0.93);
    vec3 col = mix(shadowMist, litCloud, sunLight);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RIBBON_SEGMENTS = 36;

interface RibbonTrail {
  side: -1 | 1;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  posAttr: THREE.BufferAttribute;
  ageAttr: THREE.BufferAttribute;
  points: Float32Array; // RIBBON_SEGMENTS * 3 world-space spine points
  swirlPhase: number;
  initialized: boolean;
}

// Pre-allocated helpers to eliminate per-frame allocations
const _tipLocal = new THREE.Vector3();
const _tipWorld = new THREE.Vector3();
const _pCur = new THREE.Vector3();
const _pPrev = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _sideVec = new THREE.Vector3();

/**
 * Aerodynamic condensation vapor system:
 *  - World-space wingtip vortex ribbons curving aft in swirling humid air
 *  - Over-wing LERX condensation cloud sheets during hard banks & low river skims
 *  - Transonic Prandtl-Glauert vapor cone blooming around the fuselage on boost
 */
export class VaporTrailSystem {
  public readonly group = new THREE.Group();    // world-space wingtip ribbons
  public readonly jetGroup = new THREE.Group(); // jet-attached wing sheets & vapor cone

  private readonly noiseTex: THREE.CanvasTexture;
  private readonly ribbons: RibbonTrail[] = [];
  private readonly wingSheets: THREE.Mesh[] = [];
  private readonly wingSheetMat: THREE.ShaderMaterial;
  private readonly vaporCone: THREE.Mesh;
  private readonly vaporConeMat: THREE.ShaderMaterial;

  private elapsed = 0;
  private ribbonOpacity = 0.25;
  private sheetOpacity = 0;
  private coneOpacity = 0;

  constructor() {
    this.noiseTex = createVaporNoiseTexture();

    // 1. Twin world-space wingtip vortex condensation ribbons
    for (const side of [-1, 1] as const) {
      const vertCount = RIBBON_SEGMENTS * 2;
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const ages = new Float32Array(vertCount);
      const indices: number[] = [];

      for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const u = i / (RIBBON_SEGMENTS - 1);
        uvs[i * 4] = u;
        uvs[i * 4 + 1] = 0;
        uvs[i * 4 + 2] = u;
        uvs[i * 4 + 3] = 1;
        ages[i * 2] = u;
        ages[i * 2 + 1] = u;

        if (i < RIBBON_SEGMENTS - 1) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const ageAttr = new THREE.BufferAttribute(ages, 1);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setAttribute('aAge', ageAttr);
      geo.setIndex(indices);

      const mat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERTEX,
        fragmentShader: RIBBON_FRAGMENT,
        uniforms: {
          uNoiseTex: { value: this.noiseTex },
          uTime: { value: 0 },
          uOpacity: { value: 0.25 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);

      this.ribbons.push({
        side,
        mesh,
        mat,
        posAttr,
        ageAttr,
        points: new Float32Array(RIBBON_SEGMENTS * 3),
        swirlPhase: side > 0 ? 0 : Math.PI,
        initialized: false,
      });
    }

    // 2. Curved over-wing LERX condensation cloud sheets
    this.wingSheetMat = new THREE.ShaderMaterial({
      vertexShader: WING_SHEET_VERTEX,
      fragmentShader: WING_SHEET_FRAGMENT,
      uniforms: {
        uNoiseTex: { value: this.noiseTex },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const side of [-1, 1] as const) {
      const sheetGeo = this.buildWingSheetGeometry(side);
      const sheet = new THREE.Mesh(sheetGeo, this.wingSheetMat);
      sheet.renderOrder = 3;
      sheet.visible = false;
      this.jetGroup.add(sheet);
      this.wingSheets.push(sheet);
    }

    // 3. Transonic Prandtl-Glauert vapor shock cone blooming during boost
    const coneGeo = new THREE.CylinderGeometry(0.56, 3.65, 2.55, 28, 10, true);
    // Align narrow leading shock apex (top +Y, uv.y=1) toward nose (-Z), flaring wide skirt aft (+Z)
    coneGeo.rotateX(-Math.PI / 2);
    this.vaporConeMat = new THREE.ShaderMaterial({
      vertexShader: VAPOR_CONE_VERTEX,
      fragmentShader: VAPOR_CONE_FRAGMENT,
      uniforms: {
        uNoiseTex: { value: this.noiseTex },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.vaporCone = new THREE.Mesh(coneGeo, this.vaporConeMat);
    this.vaporCone.position.set(0, 0.04, 0.85);
    this.vaporCone.renderOrder = 4;
    this.vaporCone.visible = false;
    this.jetGroup.add(this.vaporCone);
  }

  private buildWingSheetGeometry(side: -1 | 1): THREE.BufferGeometry {
    const segU = 10; // chordwise
    const segV = 6;  // spanwise
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 fuselage root -> 1 wingtip
      const x = side * THREE.MathUtils.lerp(0.95, 3.48, v);
      const zLead = THREE.MathUtils.lerp(-1.05, 0.56, v);
      const zTrail = THREE.MathUtils.lerp(2.25, 2.75, v);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const z = THREE.MathUtils.lerp(zLead, zTrail, u);
        // Gentle upper-camber lift curve hovering flush above the swept wing skin
        const y = 0.14 + Math.sin(u * Math.PI) * 0.18 * (1 - v * 0.45) + u * 0.16;
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }

    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  public reset(): void {
    for (const r of this.ribbons) {
      r.initialized = false;
    }
    this.coneOpacity = 0;
    this.sheetOpacity = 0;
    this.vaporCone.visible = false;
    for (const s of this.wingSheets) {
      s.visible = false;
    }
  }

  public update(
    dt: number,
    speed: number,
    playerGroup: THREE.Group,
    cameraPos: THREE.Vector3,
    roll: number,
    pitch: number,
    playerY: number,
    isBoosting: boolean,
    visible = true,
  ): void {
    this.elapsed += dt;
    this.group.visible = visible;
    this.jetGroup.visible = visible;
    if (!visible) return;

    playerGroup.updateMatrixWorld();

    // Humid canyon air directly over the turquoise river boosts condensation intensity
    const humidity = THREE.MathUtils.clamp(1.25 - (playerY - 2.0) / 14.0, 0.35, 1.0);
    const turnLoad = THREE.MathUtils.clamp(Math.abs(roll) * 2.2 + Math.abs(pitch) * 3.0, 0, 1);

    const targetRibbonOp = THREE.MathUtils.clamp(
      0.2 + humidity * 0.24 + turnLoad * 0.36 + (isBoosting ? 0.26 : 0),
      0.18,
      0.86,
    );
    this.ribbonOpacity = THREE.MathUtils.damp(this.ribbonOpacity, targetRibbonOp, 6.5, dt);

    const targetSheetOp = THREE.MathUtils.clamp(
      turnLoad * (0.48 + humidity * 0.24) + (isBoosting ? 0.32 : 0) - 0.14,
      0,
      0.66,
    );
    this.sheetOpacity = THREE.MathUtils.damp(this.sheetOpacity, targetSheetOp, 7.5, dt);

    const targetConeOp = isBoosting ? 0.72 : 0;
    this.coneOpacity = THREE.MathUtils.damp(this.coneOpacity, targetConeOp, isBoosting ? 8.5 : 5.5, dt);

    // Update over-wing condensation sheets
    this.wingSheetMat.uniforms.uTime.value = this.elapsed;
    this.wingSheetMat.uniforms.uOpacity.value = this.sheetOpacity;
    const showSheets = this.sheetOpacity > 0.015;
    for (const s of this.wingSheets) {
      s.visible = showSheets;
    }

    // Update transonic Prandtl-Glauert vapor cone
    this.vaporConeMat.uniforms.uTime.value = this.elapsed;
    this.vaporConeMat.uniforms.uOpacity.value = this.coneOpacity;
    this.vaporCone.visible = this.coneOpacity > 0.015;
    if (this.vaporCone.visible) {
      const pulse = 1.0 + Math.sin(this.elapsed * 26) * 0.045;
      this.vaporCone.scale.set(pulse, pulse, 0.92 + this.coneOpacity * 0.3);
    }

    // Update world-space wingtip vortex ribbons
    for (const r of this.ribbons) {
      r.mat.uniforms.uTime.value = this.elapsed;
      r.mat.uniforms.uOpacity.value = this.ribbonOpacity;

      // Exact sculpted cobalt wingtip navigation lens coordinates
      _tipLocal.set(r.side * 4.08, 0.04, 0.8);
      _tipWorld.copy(_tipLocal).applyMatrix4(playerGroup.matrixWorld);

      const pts = r.points;
      if (!r.initialized) {
        for (let i = 0; i < RIBBON_SEGMENTS; i++) {
          pts[i * 3] = _tipWorld.x;
          pts[i * 3 + 1] = _tipWorld.y;
          pts[i * 3 + 2] = _tipWorld.z + i * 0.4;
        }
        r.initialized = true;
      } else {
        // Shift history aft and advect through moving canyon air with subtle wingtip vortex swirl
        const swirlSpeed = 5.5;
        for (let i = RIBBON_SEGMENTS - 1; i >= 1; i--) {
          const dst = i * 3;
          const src = (i - 1) * 3;
          const frac = i / (RIBBON_SEGMENTS - 1);
          const swirlAngle = this.elapsed * swirlSpeed - i * 0.42 + r.swirlPhase;
          const swirlMag = (0.35 + turnLoad * 0.95) * (0.3 + frac * 0.7) * dt;
          pts[dst] = pts[src] + Math.cos(swirlAngle) * swirlMag * r.side + r.side * 0.25 * dt;
          pts[dst + 1] = pts[src + 1] + Math.sin(swirlAngle) * swirlMag + 0.15 * dt;
          pts[dst + 2] = pts[src + 2] + speed * dt * 0.72;
        }
        pts[0] = _tipWorld.x;
        pts[1] = _tipWorld.y;
        pts[2] = _tipWorld.z;
      }

      // Build camera-facing ribbon cross-section so trails stay volumetric from every bank angle
      const posArr = r.posAttr.array as Float32Array;
      for (let i = 0; i < RIBBON_SEGMENTS; i++) {
        const u = i / (RIBBON_SEGMENTS - 1);
        _pCur.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
        if (i < RIBBON_SEGMENTS - 1) {
          _pPrev.set(pts[(i + 1) * 3], pts[(i + 1) * 3 + 1], pts[(i + 1) * 3 + 2]);
          _tangent.subVectors(_pPrev, _pCur);
        } else {
          _pPrev.set(pts[(i - 1) * 3], pts[(i - 1) * 3 + 1], pts[(i - 1) * 3 + 2]);
          _tangent.subVectors(_pCur, _pPrev);
        }
        if (_tangent.lengthSq() < 1e-6) _tangent.set(0, 0, 1);
        _tangent.normalize();

        _toCam.subVectors(cameraPos, _pCur).normalize();
        _sideVec.crossVectors(_tangent, _toCam);
        if (_sideVec.lengthSq() < 1e-6) _sideVec.set(1, 0, 0);
        _sideVec.normalize();

        // Start crisp & tight at wingtip, bloom smoothly into wide soft mist aft
        const halfW = THREE.MathUtils.lerp(0.085, 0.56 + (isBoosting ? 0.18 : 0), Math.pow(u, 0.72));
        const vi = i * 6;
        posArr[vi] = _pCur.x - _sideVec.x * halfW;
        posArr[vi + 1] = _pCur.y - _sideVec.y * halfW;
        posArr[vi + 2] = _pCur.z - _sideVec.z * halfW;
        posArr[vi + 3] = _pCur.x + _sideVec.x * halfW;
        posArr[vi + 4] = _pCur.y + _sideVec.y * halfW;
        posArr[vi + 5] = _pCur.z + _sideVec.z * halfW;
      }

      r.posAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const r of this.ribbons) {
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    for (const s of this.wingSheets) {
      s.geometry.dispose();
    }
    this.wingSheetMat.dispose();
    this.vaporCone.geometry.dispose();
    this.vaporConeMat.dispose();
    this.noiseTex.dispose();
  }
}
