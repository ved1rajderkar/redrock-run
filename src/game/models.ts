import * as THREE from 'three';
import {
  createAircraftPBR,
  createHeroNavalPaintPBR,
  createTitaniumNozzlePBR,
  PBRTextureSet,
} from './pbrTextures';

export interface PlayerJetRig {
  group: THREE.Group;
  afterburners: THREE.Mesh[];
  outerPlumes: THREE.Mesh[];
  engineGlows: THREE.Sprite[];
  navLights: THREE.Mesh[];
  dispose: () => void;
}

export interface EnemyModelRig {
  group: THREE.Group;
  flashMaterials: THREE.MeshStandardMaterial[];
  thrusters: THREE.Mesh[];
}

/**
 * Generates a soft radial glow texture for additive emissive halos (zero post-processing cost).
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.2, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to create a swept airfoil wing/stabilizer using ExtrudeGeometry with bevels.
 * Built flat in the XZ plane (centered on Y=0) or vertical in the YZ plane depending on rotation.
 */
function buildSweptFinGeometry(
  rootChord: number,
  tipChord: number,
  span: number,
  sweep: number,
  thickness: number,
  bevel = 0.035,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // 2D shape in XY where X = chord (leading edge at +rootChord*0.5), Y = span (outward from 0)
  shape.moveTo(-rootChord * 0.5, 0);
  shape.lineTo(rootChord * 0.5, 0);
  shape.lineTo(rootChord * 0.5 - sweep, span);
  shape.lineTo(rootChord * 0.5 - sweep - tipChord, span);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Center thickness around Z=0 so rotations are symmetric
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek ogive fighter nosecone via LatheGeometry (aligned nose-forward to -Z).
 */
function buildNoseconeGeometry(radius: number, length: number, segments = 16): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = base, 1 = tip
    // Ogive aerodynamic curve
    const r = radius * Math.pow(1 - t * t, 0.62);
    pts.push(new THREE.Vector2(Math.max(0.008, r), t * length));
  }
  const geo = new THREE.LatheGeometry(pts, segments);
  // Lathe grows along +Y; rotate -PI/2 around X so tip points forward toward -Z
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a tapered engine exhaust nozzle ring via LatheGeometry (hollow-looking bell facing +Z).
 */
function buildNozzleGeometry(frontR: number, rearR: number, len: number, segments = 16): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(frontR * 0.72, 0),
    new THREE.Vector2(frontR, 0),
    new THREE.Vector2(frontR * 1.04, len * 0.35),
    new THREE.Vector2(rearR, len),
    new THREE.Vector2(rearR * 0.76, len),
    new THREE.Vector2(rearR * 0.62, len * 0.25),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  // Rotate +PI/2 around X so nozzle exit faces +Z (toward chase camera)
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sculpted elongated chined fuselage cross-section using ExtrudeGeometry with bevels.
 */
function buildChinedFuselage(
  halfW: number,
  halfH: number,
  length: number,
  bevel = 0.08,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Stealth/modern jet cross-section with crisp side chines
  shape.moveTo(-halfW, -halfH * 0.15);
  shape.lineTo(-halfW * 0.68, -halfH * 0.9);
  shape.lineTo(halfW * 0.68, -halfH * 0.9);
  shape.lineTo(halfW, -halfH * 0.15);
  shape.lineTo(halfW * 0.82, halfH * 0.45);
  shape.lineTo(halfW * 0.42, halfH);
  shape.lineTo(-halfW * 0.42, halfH);
  shape.lineTo(-halfW * 0.82, halfH * 0.45);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic sculpted missile geometry (cylindrical body + pointed ogive nose + fins).
 */
export function buildMissileGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.01, -0.9),
    new THREE.Vector2(0.16, -0.9),
    new THREE.Vector2(0.16, 0.45),
    new THREE.Vector2(0.11, 0.78),
    new THREE.Vector2(0.01, 1.05),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  // Point nose toward -Z
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a glowing concentric turbine-ring & radial flameholder texture
 * recessed inside fighter jet exhaust nozzles for realistic F/A-18 style afterburners.
 */
function createTurbineCoreTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  grad.addColorStop(0.0, '#fffce6');
  grad.addColorStop(0.28, '#ffcf6b');
  grad.addColorStop(0.58, '#ff6a14');
  grad.addColorStop(0.84, '#6b1a06');
  grad.addColorStop(1.0, '#140806');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Concentric glowing flameholder rings
  ctx.strokeStyle = 'rgba(255, 240, 175, 0.72)';
  ctx.lineWidth = 4;
  for (const r of [18, 32, 46]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radial afterburner spraybar spokes
  ctx.strokeStyle = 'rgba(40, 10, 4, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
    ctx.lineTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SharedModelAssets {
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private readonly pbrSets: PBRTextureSet[] = [];

  // Shared sculpted geometries
  public readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  public readonly canopyDomeGeo = new THREE.SphereGeometry(0.46, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  public readonly intakeLipGeo: THREE.BufferGeometry;
  public readonly playerFuselageGeo: THREE.BufferGeometry;
  public readonly playerSpineGeo: THREE.BufferGeometry;
  public readonly playerNoseGeo: THREE.BufferGeometry;
  public readonly playerLerxGeo: THREE.BufferGeometry;
  public readonly playerShroudGeo: THREE.BufferGeometry;
  public readonly playerWingGeo: THREE.BufferGeometry;
  public readonly playerWingTrimGeo: THREE.BufferGeometry;
  public readonly playerHStabGeo: THREE.BufferGeometry;
  public readonly playerVFinGeo: THREE.BufferGeometry;
  public readonly playerTailCapGeo: THREE.BufferGeometry;
  public readonly playerNozzleGeo: THREE.BufferGeometry;
  public readonly plumeInnerGeo: THREE.BufferGeometry;
  public readonly plumeOuterGeo: THREE.BufferGeometry;
  public readonly pylonGeo: THREE.BufferGeometry;
  public readonly underwingMissileGeo: THREE.BufferGeometry;
  public readonly railGeo = new THREE.BoxGeometry(0.11, 0.1, 1.55);
  public readonly fairingGeo = new THREE.BoxGeometry(0.1, 0.12, 0.82);
  public readonly finBandGeo = new THREE.BoxGeometry(0.1, 0.08, 0.34);
  public readonly navLensGeo = new THREE.SphereGeometry(0.085, 8, 8);
  public readonly turbineDiscGeo = new THREE.CircleGeometry(0.32, 18);

  public readonly enemyFuselageGeo: THREE.BufferGeometry;
  public readonly enemyNoseGeo: THREE.BufferGeometry;
  public readonly enemyWingGeo: THREE.BufferGeometry;
  public readonly enemyTipStripeGeo: THREE.BufferGeometry;
  public readonly enemyHStabGeo: THREE.BufferGeometry;
  public readonly enemyVFinGeo: THREE.BufferGeometry;
  public readonly enemyNozzleGeo: THREE.BufferGeometry;

  public readonly heavyFuselageGeo: THREE.BufferGeometry;
  public readonly heavyNoseGeo: THREE.BufferGeometry;
  public readonly heavyWingGeo: THREE.BufferGeometry;
  public readonly heavyNacelleGeo: THREE.BufferGeometry;
  public readonly heavyVFinGeo: THREE.BufferGeometry;

  public readonly droneRingGeo = new THREE.TorusGeometry(1.45, 0.24, 10, 18);
  public readonly droneCoreGeo = new THREE.IcosahedronGeometry(0.88, 1);
  public readonly droneStrutGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.9, 8);
  public readonly droneEyeGeo = new THREE.SphereGeometry(0.42, 12, 10);

  public readonly pickupCrossGeo: THREE.BufferGeometry;
  public readonly pickupRingGeo = new THREE.TorusGeometry(1.22, 0.11, 8, 24);
  public readonly boostCoreGeo: THREE.BufferGeometry;

  // Multi-channel PBR materials with clear metal/enamel/glass/matte contrast
  public readonly playerHull: THREE.MeshPhysicalMaterial;
  public readonly playerWing: THREE.MeshPhysicalMaterial;
  public readonly playerTrim: THREE.MeshPhysicalMaterial;
  public readonly playerTailFin: THREE.MeshPhysicalMaterial;
  public readonly playerTailBand: THREE.MeshPhysicalMaterial;
  public readonly playerDark: THREE.MeshStandardMaterial;
  public readonly playerTitanium: THREE.MeshPhysicalMaterial;
  public readonly playerCanopy: THREE.MeshPhysicalMaterial;
  public readonly missileBodyMat: THREE.MeshPhysicalMaterial;
  public readonly turbineTex: THREE.CanvasTexture;
  public readonly turbineCoreMat: THREE.MeshBasicMaterial;
  public readonly playerAfterburner: THREE.MeshBasicMaterial;
  public readonly playerPlumeOuter: THREE.MeshBasicMaterial;
  public readonly navRed: THREE.MeshBasicMaterial;
  public readonly navGreen: THREE.MeshBasicMaterial;
  public readonly cockpitGlowMat: THREE.MeshBasicMaterial;
  public readonly glowTex: THREE.CanvasTexture;
  public readonly cyanGlowMat: THREE.SpriteMaterial;
  public readonly redGlowMat: THREE.SpriteMaterial;
  public readonly greenGlowMat: THREE.SpriteMaterial;
  public readonly orangeGlowMat: THREE.SpriteMaterial;
  public readonly amberGlowMat: THREE.SpriteMaterial;
  public readonly emeraldGlowMat: THREE.SpriteMaterial;

  public readonly enemyBlack: THREE.MeshPhysicalMaterial;
  public readonly enemySlate: THREE.MeshPhysicalMaterial;
  public readonly enemyRed: THREE.MeshPhysicalMaterial;
  public readonly enemyAmber: THREE.MeshPhysicalMaterial;
  public readonly enemyOlive: THREE.MeshPhysicalMaterial;
  public readonly enemyThruster: THREE.MeshBasicMaterial;
  public readonly repairMat: THREE.MeshPhysicalMaterial;
  public readonly boostMat: THREE.MeshPhysicalMaterial;
  public readonly whiteMat: THREE.MeshBasicMaterial;

  constructor(maxAnisotropy = 4) {
    const heroPaintPBR = createHeroNavalPaintPBR(maxAnisotropy);
    const stealthPBR = createAircraftPBR('stealth', maxAnisotropy);
    const titaniumPBR = createTitaniumNozzlePBR(maxAnisotropy);
    this.pbrSets.push(heroPaintPBR, stealthPBR, titaniumPBR);

    // Sculpted player jet geometries
    this.playerFuselageGeo = buildChinedFuselage(0.84, 0.37, 3.25, 0.085);
    this.playerSpineGeo = buildChinedFuselage(0.48, 0.2, 1.98, 0.055);
    this.playerNoseGeo = buildNoseconeGeometry(0.56, 2.6, 18);
    this.intakeLipGeo = buildChinedFuselage(0.34, 0.28, 1.85, 0.05);
    this.playerLerxGeo = buildSweptFinGeometry(2.35, 0.85, 0.72, 1.48, 0.08, 0.025);
    this.playerShroudGeo = new THREE.CylinderGeometry(0.4, 0.44, 1.05, 16);
    this.playerShroudGeo.rotateX(Math.PI / 2);
    this.playerWingGeo = buildSweptFinGeometry(2.1, 0.68, 3.35, 1.18, 0.12, 0.035);
    this.playerWingTrimGeo = buildSweptFinGeometry(0.68, 0.56, 0.45, 0.18, 0.15, 0.02);
    this.playerHStabGeo = buildSweptFinGeometry(1.18, 0.44, 1.72, 0.72, 0.09, 0.025);
    this.playerVFinGeo = buildSweptFinGeometry(1.28, 0.48, 1.56, 0.58, 0.085, 0.028);
    this.playerTailCapGeo = buildSweptFinGeometry(0.54, 0.46, 0.18, 0.07, 0.105, 0.015);
    this.playerNozzleGeo = buildNozzleGeometry(0.34, 0.28, 0.72, 18);
    this.plumeInnerGeo = new THREE.ConeGeometry(0.22, 1.3, 12);
    this.plumeInnerGeo.rotateX(Math.PI / 2);
    this.plumeOuterGeo = new THREE.ConeGeometry(0.3, 2.1, 12);
    this.plumeOuterGeo.rotateX(Math.PI / 2);
    this.pylonGeo = buildSweptFinGeometry(0.88, 0.65, 0.26, 0.12, 0.07, 0.015);
    this.underwingMissileGeo = buildMissileGeometry();

    // Sculpted enemy interceptor geometries
    this.enemyFuselageGeo = buildChinedFuselage(0.68, 0.28, 2.95, 0.06);
    this.enemyNoseGeo = buildNoseconeGeometry(0.46, 2.15, 12);
    this.enemyWingGeo = buildSweptFinGeometry(1.72, 0.52, 2.95, 1.05, 0.1, 0.03);
    this.enemyTipStripeGeo = buildSweptFinGeometry(0.55, 0.44, 0.38, 0.16, 0.125, 0.018);
    this.enemyHStabGeo = buildSweptFinGeometry(0.95, 0.36, 1.25, 0.52, 0.08, 0.02);
    this.enemyVFinGeo = buildSweptFinGeometry(1.15, 0.38, 1.36, 0.62, 0.08, 0.022);
    this.enemyNozzleGeo = buildNozzleGeometry(0.26, 0.22, 0.52, 12);

    // Sculpted heavy gunship geometries
    this.heavyFuselageGeo = buildChinedFuselage(1.25, 0.56, 3.85, 0.1);
    this.heavyNoseGeo = buildNoseconeGeometry(0.92, 1.95, 12);
    this.heavyWingGeo = buildSweptFinGeometry(2.15, 1.05, 3.65, 0.65, 0.22, 0.045);
    this.heavyNacelleGeo = buildNozzleGeometry(0.48, 0.38, 2.15, 14);
    this.heavyVFinGeo = buildSweptFinGeometry(1.42, 0.68, 1.55, 0.45, 0.14, 0.03);

    // Sculpted beveled medical cross pickup
    const cross = new THREE.Shape();
    const w = 0.26;
    const L = 0.78;
    cross.moveTo(-w, L);
    cross.lineTo(w, L);
    cross.lineTo(w, w);
    cross.lineTo(L, w);
    cross.lineTo(L, -w);
    cross.lineTo(w, -w);
    cross.lineTo(w, -L);
    cross.lineTo(-w, -L);
    cross.lineTo(-w, -w);
    cross.lineTo(-L, -w);
    cross.lineTo(-L, w);
    cross.lineTo(-w, w);
    cross.closePath();
    this.pickupCrossGeo = new THREE.ExtrudeGeometry(cross, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    this.pickupCrossGeo.translate(0, 0, -0.16);
    this.pickupCrossGeo.computeVertexNormals();

    // Sculpted turbine boost core pickup (LatheGeometry hourglass/capacitor)
    const boostPts = [
      new THREE.Vector2(0.01, -0.95),
      new THREE.Vector2(0.32, -0.68),
      new THREE.Vector2(0.56, -0.35),
      new THREE.Vector2(0.42, 0),
      new THREE.Vector2(0.56, 0.35),
      new THREE.Vector2(0.32, 0.68),
      new THREE.Vector2(0.01, 0.95),
    ];
    this.boostCoreGeo = new THREE.LatheGeometry(boostPts, 10);
    this.boostCoreGeo.computeVertexNormals();

    this.disposableGeos.push(
      this.unitBox,
      this.canopyDomeGeo,
      this.intakeLipGeo,
      this.playerFuselageGeo,
      this.playerSpineGeo,
      this.playerNoseGeo,
      this.playerLerxGeo,
      this.playerShroudGeo,
      this.playerWingGeo,
      this.playerWingTrimGeo,
      this.playerHStabGeo,
      this.playerVFinGeo,
      this.playerTailCapGeo,
      this.playerNozzleGeo,
      this.plumeInnerGeo,
      this.plumeOuterGeo,
      this.pylonGeo,
      this.underwingMissileGeo,
      this.railGeo,
      this.fairingGeo,
      this.finBandGeo,
      this.navLensGeo,
      this.enemyFuselageGeo,
      this.enemyNoseGeo,
      this.enemyWingGeo,
      this.enemyTipStripeGeo,
      this.enemyHStabGeo,
      this.enemyVFinGeo,
      this.enemyNozzleGeo,
      this.heavyFuselageGeo,
      this.heavyNoseGeo,
      this.heavyWingGeo,
      this.heavyNacelleGeo,
      this.heavyVFinGeo,
      this.droneRingGeo,
      this.droneCoreGeo,
      this.droneStrutGeo,
      this.droneEyeGeo,
      this.pickupCrossGeo,
      this.pickupRingGeo,
      this.boostCoreGeo,
    );

    // Multi-channel PBR materials: authentic clearcoated naval paint, bare chipped aluminum,
    // heat-blued anisotropic titanium engine shrouds, charcoal stealth fins & gold optical canopy
    this.playerHull = new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fb,
      map: heroPaintPBR.map,
      normalMap: heroPaintPBR.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: heroPaintPBR.roughnessMap,
      metalnessMap: heroPaintPBR.metalnessMap,
      roughness: 1.0, // satin paint (~0.34..0.46) vs bare metal chips (~0.18) vs seam grime (~0.7)
      metalness: 1.0, // painted skin (~0.24..0.38) vs exposed bare-aluminum chips (~0.93)
      clearcoat: 0.56,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.45,
    });
    this.playerWing = new THREE.MeshPhysicalMaterial({
      color: 0xdce4ed,
      map: heroPaintPBR.map,
      normalMap: heroPaintPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: heroPaintPBR.roughnessMap,
      metalnessMap: heroPaintPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.52,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.38,
    });
    this.playerTrim = new THREE.MeshPhysicalMaterial({
      color: 0x224c8c, // deep naval squadron blue clearcoat enamel
      roughness: 0.22,
      metalness: 0.22,
      clearcoat: 0.96,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.28,
    });
    this.playerTailFin = new THREE.MeshPhysicalMaterial({
      color: 0x242930, // stealth charcoal tactical tail paint with clearcoat sheen
      map: stealthPBR.map,
      normalMap: stealthPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: stealthPBR.roughnessMap,
      metalnessMap: stealthPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.25,
    });
    this.playerTailBand = new THREE.MeshPhysicalMaterial({
      color: 0xf0ad2e, // crisp metallic amber-gold squadron stripe on tail tips
      roughness: 0.26,
      metalness: 0.55,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.35,
    });
    this.playerDark = new THREE.MeshStandardMaterial({
      color: 0x161c24,
      roughness: 0.74,
      metalness: 0.32,
    });
    this.playerTitanium = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: titaniumPBR.map,
      normalMap: titaniumPBR.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: titaniumPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.96,
      anisotropy: 0.88,
      iridescence: 0.85,
      iridescenceIOR: 1.48,
      envMapIntensity: 1.75,
    });
    this.playerCanopy = new THREE.MeshPhysicalMaterial({
      color: 0x122b42,
      roughness: 0.05,
      metalness: 0.26,
      ior: 1.54,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.78,
      iridescenceIOR: 1.42,
      reflectivity: 1.0,
      envMapIntensity: 2.0,
    });
    this.missileBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xebeff4,
      roughness: 0.28,
      metalness: 0.14,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    });
    this.turbineTex = createTurbineCoreTexture();
    this.turbineCoreMat = new THREE.MeshBasicMaterial({
      map: this.turbineTex,
      color: 0xffd28a,
    });
    this.playerAfterburner = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
    });
    this.playerPlumeOuter = new THREE.MeshBasicMaterial({
      color: 0xff7e24,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.navRed = new THREE.MeshBasicMaterial({ color: 0xff4545 });
    this.navGreen = new THREE.MeshBasicMaterial({ color: 0x34f5a0 });
    this.cockpitGlowMat = new THREE.MeshBasicMaterial({ color: 0x52f2d0 });

    this.glowTex = createGlowSpriteTexture();
    const makeGlow = (hex: number, opacity: number) =>
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: hex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    this.cyanGlowMat = makeGlow(0xff9f38, 0.85);
    this.redGlowMat = makeGlow(0xff3838, 0.8);
    this.greenGlowMat = makeGlow(0x2cf59c, 0.78);
    this.orangeGlowMat = makeGlow(0xff7d1f, 0.82);
    this.amberGlowMat = makeGlow(0xffc038, 0.75);
    this.emeraldGlowMat = makeGlow(0x2ff0a4, 0.75);

    // Enemy stealth radar-absorbent satin coating contrasting glossy crimson/amber enamel fins
    this.enemyBlack = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: stealthPBR.map,
      normalMap: stealthPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: stealthPBR.roughnessMap,
      metalnessMap: stealthPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42,
      envMapIntensity: 1.15,
    });
    this.enemySlate = new THREE.MeshPhysicalMaterial({
      color: 0x454e5d,
      roughness: 0.28,
      metalness: 0.86,
      anisotropy: 0.65,
      envMapIntensity: 1.35,
    });
    this.enemyRed = new THREE.MeshPhysicalMaterial({
      color: 0xd92a21,
      roughness: 0.22,
      metalness: 0.16,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.25,
    });
    this.enemyAmber = new THREE.MeshPhysicalMaterial({
      color: 0xe69524,
      roughness: 0.24,
      metalness: 0.22,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.2,
    });
    this.enemyOlive = new THREE.MeshPhysicalMaterial({
      color: 0x434b3d,
      normalMap: stealthPBR.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.62,
      metalness: 0.42,
      clearcoat: 0.12,
      clearcoatRoughness: 0.48,
    });
    this.enemyThruster = new THREE.MeshBasicMaterial({
      color: 0xff8a29,
    });
    this.repairMat = new THREE.MeshPhysicalMaterial({
      color: 0x2be39c,
      emissive: 0x0c7a50,
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    this.boostMat = new THREE.MeshPhysicalMaterial({
      color: 0xffbe38,
      emissive: 0xa85b00,
      emissiveIntensity: 0.68,
      roughness: 0.16,
      metalness: 0.78,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    this.whiteMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });

    this.disposableMats.push(
      this.playerHull,
      this.playerWing,
      this.playerTrim,
      this.playerTailFin,
      this.playerTailBand,
      this.playerDark,
      this.playerTitanium,
      this.playerCanopy,
      this.missileBodyMat,
      this.turbineCoreMat,
      this.playerAfterburner,
      this.playerPlumeOuter,
      this.navRed,
      this.navGreen,
      this.cockpitGlowMat,
      this.cyanGlowMat,
      this.redGlowMat,
      this.greenGlowMat,
      this.orangeGlowMat,
      this.amberGlowMat,
      this.emeraldGlowMat,
      this.enemyBlack,
      this.enemySlate,
      this.enemyRed,
      this.enemyAmber,
      this.enemyOlive,
      this.enemyThruster,
      this.repairMat,
      this.boostMat,
      this.whiteMat,
    );
  }

  /**
   * Builds the sculpted twin-tail fighter jet (ExtrudeGeometry wings/fins,
   * LatheGeometry ogive nose & titanium nozzles, clearcoated bubble canopy).
   */
  public createPlayerJet(): PlayerJetRig {
    const group = new THREE.Group();
    const afterburners: THREE.Mesh[] = [];
    const outerPlumes: THREE.Mesh[] = [];
    const engineGlows: THREE.Sprite[] = [];
    const navLights: THREE.Mesh[] = [];

    // Sculpted chined fuselage body
    const hull = new THREE.Mesh(this.playerFuselageGeo, this.playerHull);
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    // Dorsal spine fairing & raised airbrake panel behind canopy
    const spine = new THREE.Mesh(this.playerSpineGeo, this.playerWing);
    spine.position.set(0, 0.35, 0.46);
    spine.castShadow = true;
    spine.receiveShadow = true;
    group.add(spine);

    const brake = new THREE.Mesh(this.unitBox, this.playerTitanium);
    brake.scale.set(0.46, 0.045, 0.78);
    brake.position.set(0, 0.56, 0.88);
    group.add(brake);

    // Smooth LatheGeometry ogive nosecone + metallic pitot probe
    const nose = new THREE.Mesh(this.playerNoseGeo, this.playerHull);
    nose.position.set(0, -0.02, -1.56);
    nose.scale.set(1.12, 0.72, 1.0);
    nose.castShadow = true;
    group.add(nose);

    const pitot = new THREE.Mesh(this.underwingMissileGeo, this.playerTitanium);
    pitot.scale.set(0.32, 0.32, 0.5);
    pitot.position.set(0, -0.02, -4.22);
    group.add(pitot);

    // Clearcoated gold-iridescent bubble canopy with bow frame rib & glowing HUD glass
    const hudStrip = new THREE.Mesh(this.unitBox, this.cockpitGlowMat);
    hudStrip.scale.set(0.36, 0.08, 0.14);
    hudStrip.position.set(0, 0.42, -1.25);
    group.add(hudStrip);

    const canopy = new THREE.Mesh(this.canopyDomeGeo, this.playerCanopy);
    canopy.scale.set(0.86, 0.92, 2.42);
    canopy.position.set(0, 0.3, -0.95);
    canopy.castShadow = true;
    group.add(canopy);

    const canopyArch = new THREE.Mesh(this.unitBox, this.playerTailFin);
    canopyArch.scale.set(0.76, 0.06, 0.09);
    canopyArch.position.set(0, 0.63, -0.95);
    group.add(canopyArch);

    // Side intakes, LERX strakes, titanium engine shrouds, quad pylons & painted weapons
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(this.intakeLipGeo, this.playerHull);
      intake.position.set(side * 0.96, -0.04, -0.45);
      intake.castShadow = true;
      intake.receiveShadow = true;
      group.add(intake);

      const stripe = new THREE.Mesh(this.unitBox, this.playerTrim);
      stripe.scale.set(0.64, 0.06, 1.38);
      stripe.position.set(side * 0.96, 0.27, -0.42);
      group.add(stripe);

      const duct = new THREE.Mesh(this.unitBox, this.playerDark);
      duct.scale.set(0.48, 0.34, 0.14);
      duct.position.set(side * 0.96, -0.04, -1.36);
      group.add(duct);

      // Leading-Edge Root Extension (LERX) blending intake shoulder into swept wing
      const lerx = new THREE.Mesh(this.playerLerxGeo, this.playerHull);
      lerx.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      lerx.position.set(side * 0.56, 0.12, -1.08);
      group.add(lerx);

      // Bare brushed heat-blued titanium engine nacelle shroud cradling each exhaust nozzle
      const shroud = new THREE.Mesh(this.playerShroudGeo, this.playerTitanium);
      shroud.position.set(side * 0.42, -0.01, 1.15);
      shroud.castShadow = true;
      shroud.receiveShadow = true;
      group.add(shroud);

      // Sculpted swept beveled main wings
      const wing = new THREE.Mesh(this.playerWingGeo, this.playerWing);
      wing.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      wing.position.set(side * 0.78, 0.03, 0.05);
      wing.castShadow = true;
      wing.receiveShadow = true;
      group.add(wing);

      // Raised flap actuator fairings beneath trailing wing edge
      for (const fx of [1.55, 2.75]) {
        const fair = new THREE.Mesh(this.fairingGeo, this.playerTitanium);
        fair.position.set(side * fx, -0.09, 0.85);
        group.add(fair);
      }

      // Wingtip missile launch rail + painted AIM-9 Sidewinder + navigation lens
      const rail = new THREE.Mesh(this.railGeo, this.playerDark);
      rail.position.set(side * 4.12, 0.03, 0.72);
      group.add(rail);

      const tipMissile = new THREE.Mesh(this.underwingMissileGeo, this.missileBodyMat);
      tipMissile.position.set(side * 4.24, 0.03, 0.66);
      tipMissile.scale.set(0.68, 0.68, 0.85);
      group.add(tipMissile);

      const tip = new THREE.Mesh(this.playerWingTrimGeo, this.playerTrim);
      tip.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      tip.position.set(side * 3.72, 0.03, 0.62);
      group.add(tip);

      const nav = new THREE.Mesh(this.navLensGeo, side < 0 ? this.navRed : this.navGreen);
      nav.position.set(side * 4.14, 0.07, 0.1);
      group.add(nav);
      navLights.push(nav);

      const navHalo = new THREE.Sprite(side < 0 ? this.redGlowMat : this.greenGlowMat);
      navHalo.position.set(side * 4.14, 0.07, 0.1);
      navHalo.scale.setScalar(0.8);
      group.add(navHalo);

      // Dual under-wing weapon pylons + sculpted painted missiles
      for (const px of [1.85, 2.95]) {
        const pylon = new THREE.Mesh(this.pylonGeo, this.playerTitanium);
        pylon.rotation.order = 'ZYX';
        pylon.rotation.set(0, Math.PI / 2, Math.PI);
        pylon.position.set(side * px, -0.02, px > 2.5 ? 0.34 : 0.06);
        group.add(pylon);

        const missile = new THREE.Mesh(this.underwingMissileGeo, this.missileBodyMat);
        missile.position.set(side * px, -0.34, px > 2.5 ? 0.25 : -0.02);
        missile.scale.setScalar(px > 2.5 ? 0.72 : 0.88);
        group.add(missile);

        const band = new THREE.Mesh(this.finBandGeo, this.playerTrim);
        band.scale.set(1.9, 1.8, 0.65);
        band.position.set(side * px, -0.34, px > 2.5 ? 0.08 : -0.2);
        group.add(band);
      }

      // Horizontal rear stabilators (beveled swept airfoil)
      const hStab = new THREE.Mesh(this.playerHStabGeo, this.playerWing);
      hStab.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      hStab.position.set(side * 0.7, -0.02, 1.4);
      hStab.castShadow = true;
      hStab.receiveShadow = true;
      group.add(hStab);

      // Iconic outward-canted dark charcoal vertical tail stabilizers with metallic amber-gold tip band
      const vFin = new THREE.Mesh(this.playerVFinGeo, this.playerTailFin);
      vFin.rotation.order = 'ZYX';
      vFin.rotation.set(0, Math.PI / 2, side > 0 ? -0.31 : 0.31);
      vFin.position.set(side * 0.72, 0.2, 1.18);
      vFin.castShadow = true;
      vFin.receiveShadow = true;
      group.add(vFin);

      const tailBand = new THREE.Mesh(this.finBandGeo, this.playerTailBand);
      tailBand.rotation.order = 'ZYX';
      tailBand.rotation.set(0, 0, side > 0 ? -0.31 : 0.31);
      tailBand.position.set(side * 1.14, 1.42, 1.48);
      tailBand.scale.set(1.0, 1.35, 1.65);
      group.add(tailBand);

      // Twin sculpted heat-blued titanium turkey-feather exhaust nozzles
      const nozzle = new THREE.Mesh(this.playerNozzleGeo, this.playerTitanium);
      nozzle.position.set(side * 0.42, -0.01, 1.5);
      nozzle.castShadow = true;
      group.add(nozzle);

      // Glowing concentric turbine flameholder ring inside the nozzle throat
      const turbine = new THREE.Mesh(this.turbineDiscGeo, this.turbineCoreMat);
      turbine.position.set(side * 0.42, -0.01, 1.9);
      group.add(turbine);

      // Inner diamond core + soft additive outer afterburner plume + radial emissive glow halo
      const innerPlume = new THREE.Mesh(this.plumeInnerGeo, this.playerAfterburner);
      innerPlume.position.set(side * 0.42, -0.01, 2.57);
      group.add(innerPlume);
      afterburners.push(innerPlume);

      const outerPlume = new THREE.Mesh(this.plumeOuterGeo, this.playerPlumeOuter);
      outerPlume.position.set(side * 0.42, -0.01, 2.87);
      group.add(outerPlume);
      outerPlumes.push(outerPlume);

      const glow = new THREE.Sprite(this.cyanGlowMat);
      glow.position.set(side * 0.42, -0.01, 2.18);
      glow.scale.setScalar(2.15);
      group.add(glow);
      engineGlows.push(glow);
    }

    return {
      group,
      afterburners,
      outerPlumes,
      engineGlows,
      navLights,
      dispose: () => {},
    };
  }

  /**
   * Builds a dark sculpted stealth interceptor with crimson-red canted swept tail fins.
   */
  public createEnemyInterceptor(): EnemyModelRig {
    const group = new THREE.Group();
    const hullMat = this.enemyBlack.clone();
    const slateMat = this.enemySlate.clone();
    const redMat = this.enemyRed.clone();
    const thrusters: THREE.Mesh[] = [];

    const hull = new THREE.Mesh(this.enemyFuselageGeo, hullMat);
    hull.castShadow = true;
    group.add(hull);

    const nose = new THREE.Mesh(this.enemyNoseGeo, hullMat);
    nose.position.set(0, -0.02, -1.42);
    nose.scale.set(1.08, 0.65, 1.0);
    group.add(nose);

    const canopy = new THREE.Mesh(this.canopyDomeGeo, this.playerCanopy);
    canopy.scale.set(0.72, 0.72, 2.05);
    canopy.position.set(0, 0.22, -0.82);
    group.add(canopy);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(this.enemyWingGeo, hullMat);
      wing.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      wing.position.set(side * 0.58, 0.02, 0.08);
      wing.castShadow = true;
      group.add(wing);

      const stripe = new THREE.Mesh(this.enemyTipStripeGeo, redMat);
      stripe.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      stripe.position.set(side * 3.16, 0.02, 0.65);
      group.add(stripe);

      const hStab = new THREE.Mesh(this.enemyHStabGeo, slateMat);
      hStab.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      hStab.position.set(side * 0.52, 0.0, 1.25);
      group.add(hStab);

      // Iconic outward-canted crimson swept tail fins
      const vFin = new THREE.Mesh(this.enemyVFinGeo, redMat);
      vFin.rotation.order = 'ZYX';
      vFin.rotation.set(0, Math.PI / 2, side > 0 ? -0.32 : 0.32);
      vFin.position.set(side * 0.54, 0.16, 1.05);
      vFin.castShadow = true;
      group.add(vFin);

      const nozzle = new THREE.Mesh(this.enemyNozzleGeo, slateMat);
      nozzle.position.set(side * 0.32, -0.02, 1.38);
      group.add(nozzle);

      const flame = new THREE.Mesh(this.plumeInnerGeo, this.enemyThruster);
      flame.scale.set(0.75, 0.75, 0.65);
      flame.position.set(side * 0.32, -0.02, 2.08);
      group.add(flame);
      thrusters.push(flame);

      const eGlow = new THREE.Sprite(this.orangeGlowMat);
      eGlow.position.set(side * 0.32, -0.02, 1.9);
      eGlow.scale.setScalar(1.65);
      group.add(eGlow);
    }

    return {
      group,
      flashMaterials: [hullMat, slateMat, redMat],
      thrusters,
    };
  }

  /**
   * Builds a heavy armored canyon gunship with underslung turbofan nacelles & amber swept fins.
   */
  public createEnemyHeavy(): EnemyModelRig {
    const group = new THREE.Group();
    const hullMat = this.enemyOlive.clone();
    const darkMat = this.enemyBlack.clone();
    const accentMat = this.enemyAmber.clone();
    const thrusters: THREE.Mesh[] = [];

    const hull = new THREE.Mesh(this.heavyFuselageGeo, hullMat);
    hull.castShadow = true;
    group.add(hull);

    const nose = new THREE.Mesh(this.heavyNoseGeo, darkMat);
    nose.position.set(0, -0.04, -1.85);
    nose.scale.set(1.15, 0.62, 1.0);
    group.add(nose);

    const canopy = new THREE.Mesh(this.canopyDomeGeo, this.playerCanopy);
    canopy.scale.set(1.3, 0.9, 1.85);
    canopy.position.set(0, 0.42, -1.35);
    group.add(canopy);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(this.heavyWingGeo, hullMat);
      wing.rotation.set(side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
      wing.position.set(side * 1.15, 0.14, 0.02);
      wing.castShadow = true;
      group.add(wing);

      // Underslung LatheGeometry turbofan nacelle
      const nacelle = new THREE.Mesh(this.heavyNacelleGeo, darkMat);
      nacelle.position.set(side * 2.4, -0.35, -0.82);
      nacelle.castShadow = true;
      group.add(nacelle);

      const flame = new THREE.Mesh(this.plumeInnerGeo, this.enemyThruster);
      flame.scale.set(1.25, 1.25, 0.85);
      flame.position.set(side * 2.4, -0.35, 1.65);
      group.add(flame);
      thrusters.push(flame);

      const nGlow = new THREE.Sprite(this.orangeGlowMat);
      nGlow.position.set(side * 2.4, -0.35, 1.38);
      nGlow.scale.setScalar(2.4);
      group.add(nGlow);

      const vFin = new THREE.Mesh(this.heavyVFinGeo, accentMat);
      vFin.rotation.order = 'ZYX';
      vFin.rotation.set(0, Math.PI / 2, side > 0 ? -0.14 : 0.14);
      vFin.position.set(side * 0.92, 0.34, 1.38);
      vFin.castShadow = true;
      group.add(vFin);
    }

    const centerFlame = new THREE.Mesh(this.plumeInnerGeo, this.enemyThruster);
    centerFlame.scale.set(1.4, 1.1, 0.72);
    centerFlame.position.set(0, -0.04, 2.25);
    group.add(centerFlame);
    thrusters.push(centerFlame);

    const cGlow = new THREE.Sprite(this.orangeGlowMat);
    cGlow.position.set(0, -0.04, 2.05);
    cGlow.scale.setScalar(2.6);
    group.add(cGlow);

    return {
      group,
      flashMaterials: [hullMat, darkMat, accentMat],
      thrusters,
    };
  }

  /**
   * Builds a sculpted armored ring defense drone with radial struts and crimson sensor dome.
   */
  public createEnemyDrone(): EnemyModelRig {
    const group = new THREE.Group();
    const ringMat = this.enemySlate.clone();
    const coreMat = this.enemyRed.clone();

    const ring = new THREE.Mesh(this.droneRingGeo, ringMat);
    group.add(ring);

    const strutH = new THREE.Mesh(this.droneStrutGeo, ringMat);
    strutH.rotation.z = Math.PI / 2;
    group.add(strutH);

    const strutV = new THREE.Mesh(this.droneStrutGeo, ringMat);
    group.add(strutV);

    const core = new THREE.Mesh(this.droneCoreGeo, ringMat);
    group.add(core);

    const eyeFront = new THREE.Mesh(this.droneEyeGeo, coreMat);
    eyeFront.position.set(0, 0, 0.72);
    group.add(eyeFront);

    const eyeGlowF = new THREE.Sprite(this.redGlowMat);
    eyeGlowF.position.set(0, 0, 1.05);
    eyeGlowF.scale.setScalar(2.6);
    group.add(eyeGlowF);

    const eyeBack = new THREE.Mesh(this.droneEyeGeo, coreMat);
    eyeBack.position.set(0, 0, -0.72);
    group.add(eyeBack);

    coreMat.emissive.setHex(0xff2a1f);
    coreMat.emissiveIntensity = 1.6;

    return {
      group,
      flashMaterials: [ringMat, coreMat],
      thrusters: [],
    };
  }

  public createRepairPickup(): THREE.Group {
    const group = new THREE.Group();
    const cross = new THREE.Mesh(this.pickupCrossGeo, this.repairMat);
    group.add(cross);
    const ring = new THREE.Mesh(this.pickupRingGeo, this.whiteMat);
    ring.rotation.x = Math.PI * 0.18;
    group.add(ring);
    const halo = new THREE.Sprite(this.emeraldGlowMat);
    halo.scale.setScalar(3.6);
    group.add(halo);
    return group;
  }

  public createBoostPickup(): THREE.Group {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.boostCoreGeo, this.boostMat);
    group.add(core);
    const ringA = new THREE.Mesh(this.pickupRingGeo, this.whiteMat);
    ringA.scale.setScalar(0.88);
    ringA.rotation.x = Math.PI * 0.35;
    group.add(ringA);
    const ringB = new THREE.Mesh(this.pickupRingGeo, this.boostMat);
    ringB.scale.setScalar(1.06);
    ringB.rotation.y = Math.PI * 0.5;
    group.add(ringB);
    const halo = new THREE.Sprite(this.amberGlowMat);
    halo.scale.setScalar(3.8);
    group.add(halo);
    return group;
  }

  public dispose(): void {
    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.pbrSets.forEach((s) => s.dispose());
    this.turbineDiscGeo.dispose();
    this.turbineTex.dispose();
    this.glowTex.dispose();
  }
}
