import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { VoxelEffects } from './effects';
import { buildMissileGeometry, EnemyModelRig, PlayerJetRig, SharedModelAssets } from './models';
import { MotionBlurPipeline } from './motionBlur';
import { GamePhase, HudSnapshot } from './types';
import { VaporTrailSystem } from './vapor';
import { WaterReflectionPass } from './waterReflections';
import { CanyonWorld } from './world';

type EnemyKind = 'interceptor' | 'heavy' | 'drone';

interface EnemyEntity {
  kind: EnemyKind;
  rig: EnemyModelRig;
  x: number;
  y: number;
  z: number;
  baseX: number;
  baseY: number;
  hp: number;
  maxHp: number;
  radius: number;
  phase: number;
  swayAmp: number;
  swaySpeed: number;
  relSpeed: number; // speed approaching player
  fireTimer: number;
  flashTimer: number;
  points: number;
  hoverHoldZ: number | null; // interceptors can pace ahead briefly before peeling off
  holdTimer: number;
}

interface ProjectileEntity {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromPlayer: boolean;
  isMissile: boolean;
  target: EnemyEntity | null;
  life: number;
  smokeTimer: number;
}

interface PickupEntity {
  group: THREE.Group;
  kind: 'repair' | 'boost';
  x: number;
  y: number;
  z: number;
  life: number;
}

export interface TargetReticlePos {
  visible: boolean;
  x: number; // 0..100 vw percent
  y: number; // 0..100 vh percent
}

const STORAGE_HIGH_SCORE = 'redrock_run_best_v1';
const STORAGE_MUTED = 'redrock_run_muted_v1';

const PLAY_X_LIMIT = 15.8;
const PLAY_Y_MIN = 1.65;
const PLAY_Y_MAX = 15.5;
const PLAYER_Z = 0;

// Pre-allocated math helpers to keep render loop allocation-free
const _projVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RedrockGameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly onReticleUpdate: (pos: TargetReticlePos) => void;

  private readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private world!: CanyonWorld;
  private assets!: SharedModelAssets;
  private playerRig!: PlayerJetRig;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private readonly envTargetColor = new THREE.Color();
  private readonly tunnelFogColor = new THREE.Color(0x0b3948);
  private readonly tunnelSkyColor = new THREE.Color(0x082a38);
  private readonly tunnelHemiSky = new THREE.Color(0x4be3f2);
  private readonly tunnelHemiGround = new THREE.Color(0x0d2d3a);
  private readonly tunnelSunColor = new THREE.Color(0x88f0ff);
  private playerEngineLight!: THREE.PointLight;
  private explosionFlashLight!: THREE.PointLight;
  private explosionFlashIntensity = 0;
  private contactShadow!: THREE.Mesh;
  private effects!: VoxelEffects;
  private vapor!: VaporTrailSystem;
  private motionBlur: MotionBlurPipeline | null = null;
  private waterReflections: WaterReflectionPass | null = null;
  private reflHideList: THREE.Object3D[] = [];
  private sound: SoundEngine;
  private timer = new THREE.Timer();

  // Shared sculpted projectile geometries & materials
  private readonly bulletGeo = new THREE.OctahedronGeometry(0.24, 0);
  private readonly enemyBulletGeo = new THREE.ConeGeometry(0.32, 2.0, 6);
  private readonly missileGeo = buildMissileGeometry();
  private readonly playerBulletMat = new THREE.MeshBasicMaterial({ color: 0x7ef2ff });
  private readonly enemyBulletMat = new THREE.MeshBasicMaterial({ color: 0xff4938 });
  private readonly missileMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaf0,
    emissive: 0xff6b1a,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.4,
  });

  // Dynamic entities
  private readonly entitiesGroup = new THREE.Group();
  private enemies: EnemyEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private pickups: PickupEntity[] = [];

  // Game state
  private phase: GamePhase = 'title';
  private score = 0;
  private highScore = 0;
  private newRecord = false;
  private distance = 0;
  private kills = 0;
  private hull = 3;
  private readonly maxHull = 3;
  private combo = 1;
  private comboTimer = 0;
  private readonly maxComboTime = 4.2;
  private missiles = 3;
  private readonly maxMissiles = 3;
  private missileRecharge = 0;
  private readonly missileRechargeTime = 5.5;
  private boost = 1;
  private isBoosting = false;
  private baseSpeed = 54;
  private currentSpeed = 54;
  private elapsed = 0;
  private invulnTimer = 0;
  private fireCooldown = 0;
  private missileCooldown = 0;
  private spawnTimer = 0.8;
  private pickupTimer = 7.5;
  private wakeTimer = 0;
  private speedLineTimer = 0;
  private shakeIntensity = 0;
  private demoExplosionTimer = 1.6;
  private calloutId = 0;
  private activeCallout: HudSnapshot['callout'] = null;
  private calloutClearTimer = 0;
  private hitFlashId = 0;
  private hudEmitTimer = 0;
  private webglError = false;

  // Player kinematics
  private playerX = 0;
  private playerY = 4.2;
  private playerVelX = 0;
  private playerVelY = 0;
  private playerRoll = 0;
  private playerPitch = 0;
  private camX = 0;
  private camY = 7.2;
  private camRoll = 0;
  private prevCamRoll = 0;
  private camFov = 58;

  // Input state
  private readonly keys = new Set<string>();
  private pointerActive = false;
  private pointerFiring = false;
  private pointerTargetX = 0;
  private pointerTargetY = 4.2;
  private lockedTarget: EnemyEntity | null = null;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onReticleUpdate: (pos: TargetReticlePos) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onReticleUpdate = onReticleUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    try {
      this.highScore = Number(localStorage.getItem(STORAGE_HIGH_SCORE) || '0') || 0;
    } catch {
      this.highScore = 0;
    }

    let initialMuted = false;
    try {
      initialMuted = localStorage.getItem(STORAGE_MUTED) === '1';
    } catch {
      initialMuted = false;
    }
    this.sound = new SoundEngine(initialMuted);

    this.initScene();
    if (!this.webglError) {
      this.bindEvents();
      this.spawnTitleShowcase();
      this.emitHud();
      this.timer.reset();
      this.tick();
    } else {
      this.emitHud();
    }
  }

  private initScene(): void {
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.webglError = true;
      return;
    }

    const renderer = this.renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    renderer.setSize(w, h);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    this.container.innerHTML = '';
    this.container.appendChild(renderer.domElement);

    // Scene & bright atmospheric canyon horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x95c3d6);
    this.scene.fog = new THREE.Fog(0x9ec0d1, 78, 340);

    // Studio environment map for crisp metallic glints on jets
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera framed slightly behind and above the player jet so the turquoise river
    // dominates the lower foreground and the rock arch frames the horizon.
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.4, 650);
    this.camera.position.set(0, 7.2, 13.8);
    this.camera.lookAt(0, 4.4, -40);

    // Warm golden-hour key light against cool teal-sky / terracotta-ground hemisphere fill
    const hemi = new THREE.HemisphereLight(0xb4e3f5, 0x9c4c24, 0.86);
    hemi.position.set(0, 60, 0);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe2b0, 2.3);
    sun.position.set(38, 52, 24);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 180;
      const d = 42;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.sunLight = sun;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x6fc4e8, 0.88);
    rim.position.set(-28, 22, -45);
    this.rimLight = rim;
    this.scene.add(rim);

    // World, models, player jet, and particles
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.world = new CanyonWorld(maxAniso);
    this.scene.add(this.world.group);

    this.assets = new SharedModelAssets(maxAniso);
    this.playerRig = this.assets.createPlayerJet();
    this.playerRig.group.position.set(this.playerX, this.playerY, PLAYER_Z);
    this.scene.add(this.playerRig.group);

    // Real dynamic point light emitted by the jet's glowing afterburners
    this.playerEngineLight = new THREE.PointLight(0x5eeeff, 8.0, 26, 1.5);
    this.playerEngineLight.position.set(0, 0, 2.7);
    this.playerRig.group.add(this.playerEngineLight);

    // Pooled transient point light flashed inside explosions to illuminate cliffs & arches
    this.explosionFlashLight = new THREE.PointLight(0xff8c24, 0, 75, 1.4);
    this.scene.add(this.explosionFlashLight);

    // Soft contact shadow ellipse skimming on the river directly beneath the jet
    this.contactShadow = this.createContactShadow();
    this.scene.add(this.contactShadow);

    this.scene.add(this.entitiesGroup);

    this.effects = new VoxelEffects();
    this.scene.add(this.effects.group);

    this.vapor = new VaporTrailSystem();
    this.scene.add(this.vapor.group);
    this.playerRig.group.add(this.vapor.jetGroup);

    this.bulletGeo.scale(0.75, 0.75, 8.6);
    this.enemyBulletGeo.rotateX(Math.PI / 2);

    this.reflHideList = [this.world.water.mesh, this.contactShadow];

    if (!this.isSoftwareGl) {
      renderer.compile(this.scene, this.camera);
      this.waterReflections = new WaterReflectionPass(w, h, false);
      this.world.water.setReflection(
        this.waterReflections.renderTarget.texture,
        this.waterReflections.textureMatrix,
      );
      this.motionBlur = new MotionBlurPipeline(renderer, this.scene, this.camera);
    }
  }

  private createContactShadow(): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(8, 48, 72, 0.45)');
    grad.addColorStop(0.55, 'rgba(8, 48, 72, 0.18)');
    grad.addColorStop(1, 'rgba(8, 48, 72, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    const geo = new THREE.PlaneGeometry(8.5, 6.2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0.05, 0);
    return mesh;
  }

  private spawnTitleShowcase(): void {
    this.clearDynamicEntities();
    // Place one dramatic enemy interceptor framed dead ahead under the canyon arch
    const rig = this.assets.createEnemyInterceptor();
    rig.group.position.set(4.5, 9.6, -54);
    this.entitiesGroup.add(rig.group);
    this.enemies.push({
      kind: 'interceptor',
      rig,
      x: 4.5,
      y: 9.6,
      z: -54,
      baseX: 4.5,
      baseY: 9.6,
      hp: 2,
      maxHp: 2,
      radius: 3.1,
      phase: 0.4,
      swayAmp: 5.5,
      swaySpeed: 0.85,
      relSpeed: 0,
      fireTimer: 999,
      flashTimer: 0,
      points: 200,
      hoverHoldZ: -54,
      holdTimer: 999,
    });

    // Place a crisp initial voxel fireball & smoke trail on the upper-left for immediate eye-candy
    this.effects.spawnExplosion(-10.5, 11.2, -38, 1.35);
    for (let i = 0; i < 6; i++) {
      this.effects.spawnSmokePuff(-15.5 + i * 0.9, 14.5 - i * 0.55, -36 - i * 0.4, 0.48);
    }
  }

  public startGame(): void {
    this.sound.unlock();
    this.clearDynamicEntities();
    this.effects.clear();
    this.vapor.reset();
    this.world.reset();

    this.phase = 'playing';
    this.score = 0;
    this.newRecord = false;
    this.distance = 0;
    this.kills = 0;
    this.hull = this.maxHull;
    this.combo = 1;
    this.comboTimer = 0;
    this.missiles = this.maxMissiles;
    this.missileRecharge = 0;
    this.boost = 1;
    this.isBoosting = false;
    this.baseSpeed = 54;
    this.currentSpeed = 54;
    this.invulnTimer = 0;
    this.fireCooldown = 0;
    this.missileCooldown = 0;
    this.spawnTimer = 0.7;
    this.pickupTimer = 6.5;
    this.shakeIntensity = 0;
    this.activeCallout = null;
    this.calloutClearTimer = 0;

    this.playerX = 0;
    this.playerY = 4.2;
    this.playerVelX = 0;
    this.playerVelY = 0;
    this.playerRoll = 0;
    this.playerPitch = 0;
    this.playerRig.group.visible = true;

    // Immediately spawn a first enemy interceptor ahead so action begins on frame 1
    this.spawnEnemy('interceptor', 3.5, 7.6, -125);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.sound.updateEngine(false, 0, false);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.timer.update(); // consume paused delta
      this.timer.getDelta();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.sound.updateEngine(false, 0, false);
    this.world.reset();
    this.spawnTitleShowcase();
    this.onReticleUpdate({ visible: false, x: 50, y: 50 });
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    try {
      localStorage.setItem(STORAGE_MUTED, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    this.emitHud();
  }

  public fireMissileAction(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.tryFireMissile();
  }

  private clearDynamicEntities(): void {
    for (const e of this.enemies) {
      this.entitiesGroup.remove(e.rig.group);
      e.rig.flashMaterials.forEach((m) => m.dispose());
    }
    this.enemies = [];

    for (const p of this.projectiles) {
      this.entitiesGroup.remove(p.mesh);
    }
    this.projectiles = [];

    for (const item of this.pickups) {
      this.entitiesGroup.remove(item.group);
    }
    this.pickups = [];
    this.lockedTarget = null;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer!.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    if (!this.disposed) {
      this.timer.update();
      this.timer.getDelta();
      this.tick();
    }
  };

  private handleResize = (): void => {
    if (!this.renderer || this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.motionBlur?.resize(w, h);
    this.waterReflections?.resize(w, h, this.isSoftwareGl);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keys.add(code);
      return;
    }

    this.keys.add(code);

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if ((this.phase === 'title' || this.phase === 'gameover') && (code === 'Enter' || code === 'Space')) {
      this.startGame();
      return;
    }

    if (this.phase === 'playing') {
      this.sound.unlock();
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
        this.tryFireMissile();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private updatePointerCoords(clientX: number, clientY: number): void {
    const rect = this.container.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
    this.pointerTargetX = THREE.MathUtils.clamp(nx * (PLAY_X_LIMIT + 1.5), -PLAY_X_LIMIT, PLAY_X_LIMIT);
    this.pointerTargetY = THREE.MathUtils.clamp(
      PLAY_Y_MIN + ((ny + 1) * 0.5) * (PLAY_Y_MAX - PLAY_Y_MIN),
      PLAY_Y_MIN,
      PLAY_Y_MAX,
    );
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (e.button === 2) {
      this.tryFireMissile();
      return;
    }
    this.pointerActive = true;
    this.pointerFiring = true;
    this.updatePointerCoords(e.clientX, e.clientY);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerActive || this.phase !== 'playing') return;
    this.updatePointerCoords(e.clientX, e.clientY);
  };

  private handlePointerUp = (): void => {
    this.pointerActive = false;
    this.pointerFiring = false;
  };

  private showCallout(text: string, tone: 'bonus' | 'kill' | 'warn' | 'heal'): void {
    this.calloutId++;
    this.activeCallout = { id: this.calloutId, text, tone };
    this.calloutClearTimer = 0.95;
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number, z: number): void {
    let rig: EnemyModelRig;
    let hp = 2;
    let radius = 3.2;
    let points = 200;
    let swayAmp = 5.5;
    let swaySpeed = 1.0;
    let relSpeed = 18;
    let hoverHoldZ: number | null = null;
    let holdTimer = 0;

    if (kind === 'interceptor') {
      rig = this.assets.createEnemyInterceptor();
      hp = 2;
      radius = 3.3;
      points = 200;
      swayAmp = 6.5 + Math.random() * 4;
      swaySpeed = 1.15 + Math.random() * 0.4;
      relSpeed = 24;
      hoverHoldZ = -48 - Math.random() * 28;
      holdTimer = 3.2 + Math.random() * 2.5;
    } else if (kind === 'heavy') {
      rig = this.assets.createEnemyHeavy();
      hp = 5;
      radius = 4.3;
      points = 500;
      swayAmp = 3.2;
      swaySpeed = 0.6;
      relSpeed = 15;
      hoverHoldZ = -62 - Math.random() * 20;
      holdTimer = 4.2 + Math.random() * 2.0;
    } else {
      rig = this.assets.createEnemyDrone();
      hp = 1;
      radius = 2.6;
      points = 120;
      swayAmp = 2.4;
      swaySpeed = 1.9;
      relSpeed = this.currentSpeed * 0.78;
    }

    rig.group.position.set(x, y, z);
    this.entitiesGroup.add(rig.group);

    this.enemies.push({
      kind,
      rig,
      x,
      y,
      z,
      baseX: x,
      baseY: y,
      hp,
      maxHp: hp,
      radius,
      phase: Math.random() * Math.PI * 2,
      swayAmp,
      swaySpeed,
      relSpeed,
      fireTimer: kind === 'drone' ? 999 : 1.5 + Math.random() * 1.8,
      flashTimer: 0,
      points,
      hoverHoldZ,
      holdTimer,
    });
  }

  private spawnPickup(kind: 'repair' | 'boost'): void {
    const group = kind === 'repair' ? this.assets.createRepairPickup() : this.assets.createBoostPickup();
    const x = (Math.random() - 0.5) * 20;
    const y = 3.5 + Math.random() * 7.5;
    const z = -195;
    group.position.set(x, y, z);
    this.entitiesGroup.add(group);
    this.pickups.push({ group, kind, x, y, z, life: 0 });
  }

  private tryFireCannons(): void {
    if (this.fireCooldown > 0) return;
    this.fireCooldown = this.isBoosting ? 0.085 : 0.115;

    // Twin wing-mounted laser bolts with mild soft aim assist toward locked target
    for (const side of [-1, 1]) {
      const startX = this.playerX + side * 2.05;
      const startY = this.playerY - 0.12;
      const startZ = PLAYER_Z - 1.2;

      let vx = 0;
      let vy = 0;
      const vz = -225;

      if (this.lockedTarget) {
        const dx = this.lockedTarget.x - startX;
        const dy = this.lockedTarget.y - startY;
        const dz = this.lockedTarget.z - startZ;
        if (dz < -8) {
          const timeToHit = Math.abs(dz / vz);
          vx = THREE.MathUtils.clamp(dx / Math.max(0.08, timeToHit), -32, 32);
          vy = THREE.MathUtils.clamp(dy / Math.max(0.08, timeToHit), -24, 24);
        }
      }

      const mesh = new THREE.Mesh(this.bulletGeo, this.playerBulletMat);
      mesh.position.set(startX, startY, startZ);
      this.entitiesGroup.add(mesh);
      this.projectiles.push({
        mesh,
        x: startX,
        y: startY,
        z: startZ,
        vx,
        vy,
        vz,
        fromPlayer: true,
        isMissile: false,
        target: null,
        life: 0,
        smokeTimer: 0,
      });
    }

    this.sound.playLaser();
  }

  private tryFireMissile(): void {
    if (this.missiles <= 0 || this.missileCooldown > 0) return;
    this.missiles--;
    this.missileCooldown = 0.28;

    const side = this.missiles % 2 === 0 ? -1 : 1;
    const startX = this.playerX + side * 1.45;
    const startY = this.playerY - 0.25;
    const startZ = PLAYER_Z - 0.9;

    const mesh = new THREE.Mesh(this.missileGeo, this.missileMat);
    mesh.position.set(startX, startY, startZ);
    const flare = new THREE.Sprite(this.assets.orangeGlowMat);
    flare.position.set(0, 0, 1.05);
    flare.scale.setScalar(2.4);
    mesh.add(flare);
    this.entitiesGroup.add(mesh);

    this.projectiles.push({
      mesh,
      x: startX,
      y: startY,
      z: startZ,
      vx: side * 8,
      vy: 3.5,
      vz: -115,
      fromPlayer: true,
      isMissile: true,
      target: this.lockedTarget,
      life: 0,
      smokeTimer: 0,
    });

    this.sound.playMissile();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
  }

  private findLockTarget(): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const e of this.enemies) {
      if (e.z > -12 || e.z < -170) continue;
      const dx = Math.abs(e.x - this.playerX);
      const dy = Math.abs(e.y - this.playerY);
      const distBias = Math.abs(e.z) * 0.08;
      if (dx > 16 || dy > 11) continue;
      const score = dx + dy * 1.2 + distBias;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private applyEnemyDamage(idx: number, dmg: number, hitX: number, hitY: number, hitZ: number): void {
    const enemy = this.enemies[idx];
    if (!enemy) return;

    enemy.hp -= dmg;
    enemy.flashTimer = 0.09;
    this.effects.spawnHitSparks(hitX, hitY, hitZ);

    if (enemy.hp <= 0) {
      const scale = enemy.kind === 'heavy' ? 1.65 : enemy.kind === 'drone' ? 0.95 : 1.25;
      this.effects.spawnExplosion(enemy.x, enemy.y, enemy.z, scale);
      this.triggerExplosionFlash(enemy.x, enemy.y, enemy.z, scale * 22);
      this.sound.playExplosion(scale * 0.85);

      const gained = enemy.points * this.combo;
      this.score += gained;
      this.kills++;
      this.combo = Math.min(8, this.combo + 1);
      this.comboTimer = this.maxComboTime;
      this.boost = Math.min(1, this.boost + 0.14);
      this.shakeIntensity = Math.max(this.shakeIntensity, enemy.kind === 'heavy' ? 0.65 : 0.42);
      this.showCallout(this.combo >= 3 ? `+${gained}  ×${this.combo}` : `+${gained}`, 'kill');

      this.entitiesGroup.remove(enemy.rig.group);
      enemy.rig.flashMaterials.forEach((m) => m.dispose());
      this.enemies.splice(idx, 1);
      if (this.lockedTarget === enemy) {
        this.lockedTarget = null;
      }
    } else {
      this.sound.playHitEnemy();
    }
  }

  private damagePlayer(reason: string): void {
    if (this.invulnTimer > 0 || this.phase !== 'playing') return;
    this.hull = Math.max(0, this.hull - 1);
    this.invulnTimer = 1.65;
    this.combo = 1;
    this.comboTimer = 0;
    this.shakeIntensity = 0.88;
    this.hitFlashId++;
    this.sound.playPlayerHit();
    this.effects.spawnExplosion(this.playerX, this.playerY, PLAYER_Z - 0.5, 0.9);
    this.showCallout(reason, 'warn');

    if (this.hull <= 0) {
      this.phase = 'gameover';
      this.playerRig.group.visible = false;
      this.vapor.reset();
      this.vapor.group.visible = false;
      this.sound.updateEngine(false, 0, false);
      if (this.score > this.highScore) {
        this.highScore = Math.floor(this.score);
        this.newRecord = true;
        try {
          localStorage.setItem(STORAGE_HIGH_SCORE, String(this.highScore));
        } catch {
          // ignore
        }
      }
      this.onReticleUpdate({ visible: false, x: 50, y: 50 });
      this.emitHud();
    }
  }

  private triggerExplosionFlash(x: number, y: number, z: number, intensity: number): void {
    this.explosionFlashLight.position.set(x, y, z);
    this.explosionFlashIntensity = Math.max(this.explosionFlashIntensity, intensity);
    this.explosionFlashLight.intensity = this.explosionFlashIntensity;
    this.world.water.triggerBlast(x, y, z, intensity / 22);
  }

  private updateExplosionFlash(dt: number): void {
    if (this.explosionFlashIntensity > 0.1) {
      this.explosionFlashIntensity *= Math.exp(-6.5 * dt);
      this.explosionFlashLight.intensity = this.explosionFlashIntensity;
    } else {
      this.explosionFlashIntensity = 0;
      this.explosionFlashLight.intensity = 0;
    }
  }

  private updateTitleScene(dt: number): void {
    this.world.update(dt, 44, this.playerX, this.playerY, PLAYER_Z, false);
    this.updateExplosionFlash(dt);

    // Graceful banking figure-eight flight over the turquoise river
    this.playerX = Math.sin(this.elapsed * 0.55) * 3.8;
    this.playerY = 3.9 + Math.sin(this.elapsed * 0.9) * 0.65;
    this.playerRoll = THREE.MathUtils.damp(this.playerRoll, -Math.cos(this.elapsed * 0.55) * 0.32, 4, dt);
    this.playerPitch = THREE.MathUtils.damp(this.playerPitch, Math.cos(this.elapsed * 0.9) * 0.06, 4, dt);

    this.playerRig.group.position.set(this.playerX, this.playerY, PLAYER_Z);
    this.playerRig.group.rotation.set(this.playerPitch, this.playerRoll * 0.16, this.playerRoll);
    this.contactShadow.position.set(this.playerX, 0.34, PLAYER_Z);

    // Realistic glowing golden-orange concentric turbine flame & soft afterburner pulse
    const flicker = 0.86 + Math.sin(this.elapsed * 36) * 0.14;
    this.assets.turbineCoreMat.color.setHex(0xffd28a);
    this.assets.playerAfterburner.color.setHex(0xffd98a);
    this.assets.playerPlumeOuter.color.setHex(0xff7e24);
    this.assets.cyanGlowMat.color.setHex(0xff9f38);
    this.playerRig.afterburners.forEach((ab) => {
      ab.scale.set(0.95, 0.95, flicker * 0.78);
      ab.position.z = 2.0 + flicker * 0.45;
    });
    this.playerRig.outerPlumes.forEach((pl) => {
      pl.scale.set(0.98, 0.98, flicker * 0.96);
      pl.position.z = 2.08 + flicker * 0.72;
    });
    this.playerRig.engineGlows.forEach((g) => {
      g.scale.setScalar(2.15 + (flicker - 0.86) * 1.9);
    });
    this.playerEngineLight.color.setHex(0xff9c36);
    this.playerEngineLight.intensity = 9.0 + (flicker - 0.86) * 9;

    // Gently weave showcase interceptor inside the curving canyon frame ahead
    for (const e of this.enemies) {
      e.phase += dt * e.swaySpeed;
      e.x = this.world.curveXAt(e.z) + 3.0 + Math.sin(e.phase) * 4.4;
      e.y = 8.4 + Math.cos(e.phase * 0.7) * 1.2;
      e.rig.group.position.set(e.x, e.y, e.z);
      e.rig.group.rotation.z = -Math.cos(e.phase) * 0.26;
    }

    // Periodic dramatic volumetric explosion & smoke trail in the upper canyon sky
    this.demoExplosionTimer -= dt;
    if (this.demoExplosionTimer <= 0) {
      this.demoExplosionTimer = 3.4;
      const side = Math.random() > 0.35 ? -1 : 1;
      const ez = -42 - Math.random() * 24;
      const ex = this.world.curveXAt(ez) + side * (9.5 + Math.random() * 3.5);
      const ey = 10.5 + Math.random() * 3.5;
      this.effects.spawnExplosion(ex, ey, ez, 1.25);
      this.triggerExplosionFlash(ex, ey, ez, 24);
      for (let i = 0; i < 6; i++) {
        this.effects.spawnSmokePuff(ex + side * (5 - i * 0.85), ey + (3 - i * 0.5), ez + 1, 0.48);
      }
    }

    this.updateEnvironmentAtmosphere(dt);

    // Steady low water wake spray when outside the submerged tunnel
    this.wakeTimer -= dt;
    if (this.wakeTimer <= 0 && this.playerY < 5.0 && this.world.tunnelFactor < 0.4) {
      this.wakeTimer = 0.09;
      this.effects.spawnWaterWake(this.playerX, PLAYER_Z);
    }

    // Match the iconic low heroic chase framing looking smoothly around the sweeping bend
    const titleBendX = this.world.curveXAt(-46) * 0.42;
    this.camera.position.set(
      THREE.MathUtils.damp(this.camera.position.x, this.playerX * 0.35, 3, dt),
      THREE.MathUtils.damp(this.camera.position.y, 6.2 + (this.playerY - 3.9) * 0.3, 3, dt),
      13.6,
    );
    this.camera.lookAt(this.playerX * 0.25 + titleBendX, 5.2, -46);
    this.camera.rotation.z = THREE.MathUtils.damp(
      this.camera.rotation.z,
      this.playerRoll * 0.1 - this.world.curveSlopeAt(-36) * 0.18,
      3,
      dt,
    );
    if (Math.abs(this.camera.fov - 56) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56, 3, dt);
      this.camera.updateProjectionMatrix();
    }
    this.effects.update(dt, this.camera.quaternion);
    this.vapor.update(
      dt,
      44,
      this.playerRig.group,
      this.camera.position,
      this.playerRoll,
      this.playerPitch,
      this.playerY,
      false,
      true,
    );
    this.motionBlur?.update(dt, 0.15, false, this.playerRoll * 0.18, 0, 0, false);
  }

  private updatePlaying(dt: number): void {
    // 1. Speed ramp & boost
    this.baseSpeed = Math.min(90, 54 + this.distance * 0.011);
    const wantsBoost = this.keys.has('KeyF') || this.keys.has('KeyB');
    this.isBoosting = wantsBoost && this.boost > 0.05;
    if (this.isBoosting) {
      this.boost = Math.max(0, this.boost - dt * 0.42);
    } else {
      this.boost = Math.min(1, this.boost + dt * 0.095);
    }
    const targetSpeed = this.baseSpeed * (this.isBoosting ? 1.62 : 1.0);
    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 5.5, dt);

    const distDelta = this.currentSpeed * dt;
    this.distance += distDelta;
    this.score += distDelta * (this.isBoosting ? 0.55 : 0.32);

    // Sound hum
    const speedRatio = THREE.MathUtils.clamp((this.currentSpeed - 54) / 48, 0, 1);
    this.sound.updateEngine(true, speedRatio, this.isBoosting);

    // 2. Steering input (keyboard overrides or blends smoothly with pointer)
    let inputX = 0;
    let inputY = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) inputX -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) inputX += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) inputY += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) inputY -= 1;

    if (inputX !== 0 || inputY !== 0) {
      const targetVx = inputX * 26;
      const targetVy = inputY * 18.5;
      this.playerVelX = THREE.MathUtils.damp(this.playerVelX, targetVx, 11, dt);
      this.playerVelY = THREE.MathUtils.damp(this.playerVelY, targetVy, 11, dt);
      this.playerX += this.playerVelX * dt;
      this.playerY += this.playerVelY * dt;
    } else if (this.pointerActive) {
      const prevX = this.playerX;
      const prevY = this.playerY;
      this.playerX = THREE.MathUtils.damp(this.playerX, this.pointerTargetX, 10, dt);
      this.playerY = THREE.MathUtils.damp(this.playerY, this.pointerTargetY, 10, dt);
      this.playerVelX = (this.playerX - prevX) / Math.max(0.001, dt);
      this.playerVelY = (this.playerY - prevY) / Math.max(0.001, dt);
    } else {
      this.playerVelX = THREE.MathUtils.damp(this.playerVelX, 0, 9, dt);
      this.playerVelY = THREE.MathUtils.damp(this.playerVelY, 0, 9, dt);
      this.playerX += this.playerVelX * dt;
      this.playerY += this.playerVelY * dt;
    }

    this.playerX = THREE.MathUtils.clamp(this.playerX, -PLAY_X_LIMIT, PLAY_X_LIMIT);
    this.playerY = THREE.MathUtils.clamp(this.playerY, PLAY_Y_MIN, PLAY_Y_MAX);

    // Dynamic banking roll & climb pitch
    const targetRoll = THREE.MathUtils.clamp(-this.playerVelX * 0.025, -0.62, 0.62);
    const targetPitch = THREE.MathUtils.clamp(this.playerVelY * 0.018, -0.28, 0.28);
    this.playerRoll = THREE.MathUtils.damp(this.playerRoll, targetRoll, 11, dt);
    this.playerPitch = THREE.MathUtils.damp(this.playerPitch, targetPitch, 10, dt);

    this.playerRig.group.position.set(this.playerX, this.playerY, PLAYER_Z);
    this.playerRig.group.rotation.set(this.playerPitch, this.playerRoll * 0.16, this.playerRoll);

    // Invulnerability blink after damage
    if (this.invulnTimer > 0) {
      this.invulnTimer -= dt;
      this.playerRig.group.visible = Math.floor(this.invulnTimer * 18) % 2 === 0;
    } else {
      this.playerRig.group.visible = true;
    }

    // Contact shadow tracks jet cleanly on the rolling river surface
    this.contactShadow.position.set(this.playerX, 0.34, PLAYER_Z);
    const shadowScale = THREE.MathUtils.clamp(1.25 - (this.playerY - 1.5) * 0.045, 0.55, 1.2);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
      0.72 - (this.playerY - 1.5) * 0.038,
      0.18,
      0.72,
    );

    // Dual-layer sculpted afterburner turbine flare + dynamic emissive light & halo surge on Turbo
    const abScale = (this.isBoosting ? 2.15 : 0.82) + Math.sin(this.elapsed * 46) * (this.isBoosting ? 0.22 : 0.12);
    this.assets.turbineCoreMat.color.setHex(this.isBoosting ? 0xfff6d2 : 0xffcc7e);
    this.assets.playerAfterburner.color.setHex(this.isBoosting ? 0xfff3b8 : 0xffd078);
    this.assets.playerPlumeOuter.color.setHex(this.isBoosting ? 0xff6b14 : 0xff8a2c);
    this.assets.cyanGlowMat.color.setHex(this.isBoosting ? 0xffa62e : 0xff9b38);
    this.playerEngineLight.color.setHex(this.isBoosting ? 0xff8e1e : 0xff9c36);
    this.playerEngineLight.intensity = this.isBoosting ? 22.0 : 9.0;
    this.playerRig.afterburners.forEach((ab) => {
      ab.scale.set(this.isBoosting ? 1.32 : 0.92, this.isBoosting ? 1.32 : 0.92, abScale);
      ab.position.z = 2.0 + abScale * 0.64;
    });
    this.playerRig.outerPlumes.forEach((pl) => {
      pl.scale.set(this.isBoosting ? 1.38 : 0.95, this.isBoosting ? 1.38 : 0.95, abScale * 1.24);
      pl.position.z = 2.08 + abScale * 1.06;
    });
    this.playerRig.engineGlows.forEach((g) => {
      g.scale.setScalar(this.isBoosting ? 3.85 : 2.15 + Math.sin(this.elapsed * 42) * 0.18);
    });

    // 3. Scroll canyon world & live water simulation + smooth biome/tunnel lighting blend
    this.world.update(dt, this.currentSpeed, this.playerX, this.playerY, PLAYER_Z, this.isBoosting);
    this.updateExplosionFlash(dt);
    this.updateEnvironmentAtmosphere(dt);

    // Surprise new biome announcement right as the player emerges from an underwater tunnel
    if (this.world.pendingBiomeBanner && this.world.tunnelFactor < 0.35) {
      this.showCallout(this.world.pendingBiomeBanner, 'bonus');
      this.world.pendingBiomeBanner = null;
    }

    for (const arch of this.world.activeArches) {
      if (!arch.passed && arch.z > PLAYER_Z + 1.5) {
        arch.passed = true;
        if (this.playerY < arch.bottomY - 0.6 && Math.abs(this.playerX - arch.centerX) < arch.halfGap + 2.5) {
          const bonus = arch.bonus * this.combo;
          this.score += bonus;
          this.boost = Math.min(1, this.boost + (arch.kind === 'tunnel_exit' ? 0.32 : 0.18));
          this.sound.playBonus(this.combo);
          this.showCallout(`${arch.label} +${bonus}`, 'bonus');
          if (arch.kind === 'tunnel_entry' || arch.kind === 'tunnel_exit') {
            this.world.water.triggerBlast(this.playerX, 0.5, PLAYER_Z, 0.9);
            this.effects.spawnWaterWake(this.playerX, PLAYER_Z);
          }
        }
      }
      // Check hitting overhead arch or suspension bridge underside if flying too high
      if (
        (arch.kind === 'arch' || arch.kind === 'bridge') &&
        Math.abs(arch.z - PLAYER_Z) < 4.5 &&
        this.playerY > arch.bottomY - 0.8
      ) {
        this.effects.spawnRockImpact(this.playerX, this.playerY + 0.6, PLAYER_Z - 1.2);
        this.damagePlayer(arch.kind === 'bridge' ? 'BRIDGE HIT' : 'ARCH HIT');
      }
    }

    for (const pillar of this.world.activePillars) {
      if (
        Math.abs(pillar.z - PLAYER_Z) < pillar.halfD + 1.5 &&
        Math.abs(this.playerX - pillar.x) < pillar.halfW + 1.65 &&
        this.playerY < pillar.topY + 0.3
      ) {
        this.effects.spawnRockImpact(this.playerX, this.playerY, PLAYER_Z - 1.4);
        this.damagePlayer('ROCK HIT');
      }
    }

    // 4. Weapons & recharge timers
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);

    if (this.missiles < this.maxMissiles) {
      this.missileRecharge += dt;
      if (this.missileRecharge >= this.missileRechargeTime) {
        this.missileRecharge = 0;
        this.missiles++;
      }
    } else {
      this.missileRecharge = 0;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }

    if (this.calloutClearTimer > 0) {
      this.calloutClearTimer -= dt;
      if (this.calloutClearTimer <= 0) {
        this.activeCallout = null;
      }
    }

    this.lockedTarget = this.findLockTarget();

    if (this.keys.has('Space') || this.keys.has('KeyJ') || this.pointerFiring) {
      this.tryFireCannons();
    }

    // 5. Wave spawning
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < 7) {
      const difficulty = THREE.MathUtils.clamp(this.distance / 2800, 0, 1);
      const roll = Math.random();
      const x = (Math.random() - 0.5) * 20;
      const y = 3.8 + Math.random() * 8.5;

      if (roll < 0.24 && this.distance > 180) {
        this.spawnEnemy('heavy', x * 0.65, Math.min(11.5, y + 1.2), -210);
      } else if (roll < 0.55) {
        // Pair or single canyon defense drone
        this.spawnEnemy('drone', x, y, -200);
        if (difficulty > 0.35 && Math.random() > 0.5) {
          this.spawnEnemy('drone', -x * 0.75, 4.0 + Math.random() * 6.5, -218);
        }
      } else {
        this.spawnEnemy('interceptor', x, y, -205);
      }

      this.spawnTimer = Math.max(0.85, 2.0 - difficulty * 0.95) + Math.random() * 0.65;
    }

    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.pickupTimer = 9.0 + Math.random() * 4.5;
      const needsRepair = this.hull < this.maxHull && Math.random() < 0.55;
      this.spawnPickup(needsRepair ? 'repair' : 'boost');
    }

    // 6. Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.phase += dt * e.swaySpeed;

      if (e.hoverHoldZ !== null && e.z >= e.hoverHoldZ && e.holdTimer > 0) {
        // Pace ahead of the player so dogfights feel intense & iconic!
        e.holdTimer -= dt;
        e.z = THREE.MathUtils.damp(e.z, e.hoverHoldZ, 4, dt);
      } else {
        e.z += (e.relSpeed + (this.isBoosting ? 24 : 0)) * dt;
      }

      const laneX = THREE.MathUtils.clamp(
        e.baseX + Math.sin(e.phase) * e.swayAmp,
        -PLAY_X_LIMIT + 1.5,
        PLAY_X_LIMIT - 1.5,
      );
      const targetX = this.world.curveXAt(e.z) + laneX;
      const targetY = THREE.MathUtils.clamp(
        e.baseY + Math.cos(e.phase * 0.75) * (e.kind === 'drone' ? 1.2 : 1.9),
        PLAY_Y_MIN + 1.2,
        PLAY_Y_MAX - 1.2,
      );
      const prevX = e.x;
      e.x = THREE.MathUtils.damp(e.x, targetX, 5, dt);
      e.y = THREE.MathUtils.damp(e.y, targetY, 5, dt);
      const bank = THREE.MathUtils.clamp((prevX - e.x) * 0.09, -0.55, 0.55);

      e.rig.group.position.set(e.x, e.y, e.z);
      if (e.kind === 'drone') {
        e.rig.group.rotation.z += dt * 1.8;
        e.rig.group.rotation.y += dt * 1.1;
      } else {
        e.rig.group.rotation.z = THREE.MathUtils.damp(e.rig.group.rotation.z, bank, 7, dt);
      }

      // Flash white briefly on damage
      if (e.flashTimer > 0) {
        e.flashTimer -= dt;
        const flashing = e.flashTimer > 0;
        for (const m of e.rig.flashMaterials) {
          m.emissive.setHex(flashing ? 0xffffff : 0x000000);
          m.emissiveIntensity = flashing ? 0.85 : 0;
        }
      }

      // Emit dark volumetric smoke trail & shedding embers/flakes from damaged aircraft
      if (e.hp < e.maxHp && e.z < 12) {
        if (Math.random() < dt * (e.kind === 'heavy' ? 18 : 13)) {
          this.effects.spawnSmokePuff(
            e.x + (Math.random() - 0.5) * 0.6,
            e.y + (Math.random() - 0.5) * 0.4,
            e.z + (e.kind === 'heavy' ? 2.4 : 1.6),
            e.kind === 'heavy' ? 0.95 : 0.68,
            true,
          );
        }
        if (Math.random() < dt * (e.kind === 'heavy' ? 22 : 15)) {
          this.effects.spawnDamageFleck(
            e.x,
            e.y,
            e.z + (e.kind === 'heavy' ? 2.1 : 1.3),
          );
        }
      }

      // Enemy shots aimed loosely toward player
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && e.z < -22 && e.z > -130) {
        e.fireTimer = e.kind === 'heavy' ? 1.45 : 2.1 + Math.random() * 0.9;
        const dz = PLAYER_Z - e.z;
        const speed = 78;
        const time = dz / speed;
        const bMesh = new THREE.Mesh(this.enemyBulletGeo, this.enemyBulletMat);
        bMesh.position.set(e.x, e.y - 0.1, e.z + 2.2);
        this.entitiesGroup.add(bMesh);
        this.projectiles.push({
          mesh: bMesh,
          x: e.x,
          y: e.y - 0.1,
          z: e.z + 2.2,
          vx: THREE.MathUtils.clamp((this.playerX - e.x) / Math.max(0.2, time), -14, 14),
          vy: THREE.MathUtils.clamp((this.playerY - e.y) / Math.max(0.2, time), -10, 10),
          vz: speed,
          fromPlayer: false,
          isMissile: false,
          target: null,
          life: 0,
          smokeTimer: 0,
        });
      }

      // Player-enemy ramming collision
      if (
        Math.abs(e.z - PLAYER_Z) < 2.8 &&
        Math.hypot(e.x - this.playerX, e.y - this.playerY) < e.radius + 1.05
      ) {
        this.damagePlayer('MIDAIR HIT');
        this.applyEnemyDamage(i, 99, e.x, e.y, e.z);
        continue;
      }

      if (e.z > 28) {
        this.entitiesGroup.remove(e.rig.group);
        e.rig.flashMaterials.forEach((m) => m.dispose());
        this.enemies.splice(i, 1);
      }
    }

    // 7. Update projectiles & missiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += dt;

      if (p.isMissile) {
        // Re-acquire closest alive enemy if original target destroyed
        if (p.target && !this.enemies.includes(p.target)) {
          p.target = this.findLockTarget();
        }
        if (p.target) {
          const dx = p.target.x - p.x;
          const dy = p.target.y - p.y;
          const dz = p.target.z - p.z;
          const dist = Math.max(0.01, Math.hypot(dx, dy, dz));
          const speed = 135;
          p.vx = THREE.MathUtils.damp(p.vx, (dx / dist) * speed, 9.5, dt);
          p.vy = THREE.MathUtils.damp(p.vy, (dy / dist) * speed, 9.5, dt);
          p.vz = THREE.MathUtils.damp(p.vz, (dz / dist) * speed, 9.5, dt);
        }
        // Leave iconic chunky grey voxel smoke trail
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.028;
          this.effects.spawnSmokePuff(p.x, p.y, p.z + 0.9, 0.58, false);
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.isMissile) {
        // Point sculpted missile nose (-Z) along its live curved velocity vector
        p.mesh.lookAt(p.x - p.vx, p.y - p.vy, p.z - p.vz);
      }

      let removed = false;
      if (p.fromPlayer) {
        const hitPad = p.isMissile ? 2.2 : 1.05;
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (
            Math.abs(p.z - e.z) < (p.isMissile ? 4.4 : 3.2) &&
            Math.hypot(p.x - e.x, p.y - e.y) < e.radius + hitPad
          ) {
            if (p.isMissile) {
              this.effects.spawnExplosion(p.x, p.y, p.z, 1.35);
            }
            this.applyEnemyDamage(ei, p.isMissile ? 4 : 1, p.x, p.y, p.z);
            removed = true;
            break;
          }
        }
      } else {
        if (
          Math.abs(p.z - PLAYER_Z) < 2.1 &&
          Math.hypot(p.x - this.playerX, p.y - this.playerY) < 1.9
        ) {
          this.damagePlayer('ENEMY FIRE');
          removed = true;
        }
      }

      if (removed || p.life > 3.2 || p.z < -250 || p.z > 30) {
        this.entitiesGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 8. Update pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.life += dt;
      item.z += this.currentSpeed * 0.72 * dt;
      const itemWorldX = this.world.curveXAt(item.z) + item.x;
      item.group.position.set(itemWorldX, item.y + Math.sin(item.life * 3.5) * 0.45, item.z);
      item.group.rotation.y += dt * 2.2;

      if (
        Math.abs(item.z - PLAYER_Z) < 3.0 &&
        Math.hypot(itemWorldX - this.playerX, item.y - this.playerY) < 3.4
      ) {
        if (item.kind === 'repair') {
          this.hull = Math.min(this.maxHull, this.hull + 1);
          this.score += 150;
          this.sound.playHeal();
          this.effects.spawnPickupBurst(itemWorldX, item.y, item.z, true);
          this.showCallout('HULL +1', 'heal');
        } else {
          this.boost = 1.0;
          this.missiles = Math.min(this.maxMissiles, this.missiles + 1);
          this.score += 250;
          this.sound.playBonus(3);
          this.effects.spawnPickupBurst(itemWorldX, item.y, item.z, false);
          this.showCallout('TURBO +250', 'bonus');
        }
        this.entitiesGroup.remove(item.group);
        this.pickups.splice(i, 1);
        continue;
      }

      if (item.z > 24) {
        this.entitiesGroup.remove(item.group);
        this.pickups.splice(i, 1);
      }
    }

    // 9. Environmental effects: low-altitude water wake (when outside dry glass tunnel) & speed streaks
    this.wakeTimer -= dt;
    if (this.wakeTimer <= 0 && this.playerY < 5.6 && this.world.tunnelFactor < 0.4) {
      this.wakeTimer = this.isBoosting ? 0.045 : 0.08;
      this.effects.spawnWaterWake(this.playerX, PLAYER_Z);
    }

    // Ambient high-speed wind-smear streaks intensify dramatically when boosting
    this.speedLineTimer -= dt;
    const streakInterval = this.isBoosting ? 0.032 : 0.14;
    if (this.speedLineTimer <= 0) {
      this.speedLineTimer = streakInterval;
      this.effects.spawnSpeedLine(-140);
    }

    // 10. Camera choreography (lag, curve lean, FOV surge, Turbo buffet, decaying shake)
    const bendLookX = this.world.curveXAt(-46) * 0.42;
    const bendBank = -this.world.curveSlopeAt(-34) * 0.24;
    this.camX = THREE.MathUtils.damp(this.camX, this.playerX * 0.52, 6.2, dt);
    this.camY = THREE.MathUtils.damp(this.camY, Math.max(4.6, this.playerY * 0.65 + 3.4), 5.8, dt);
    this.prevCamRoll = this.camRoll;
    this.camRoll = THREE.MathUtils.damp(this.camRoll, this.playerRoll * 0.14 + bendBank, 6, dt);
    const rollVel = dt > 1e-4 ? (this.camRoll - this.prevCamRoll) / dt : 0;
    this.motionBlur?.update(
      dt,
      speedRatio,
      this.isBoosting,
      this.playerVelX * 0.035,
      this.playerVelY * 0.035,
      rollVel * 1.15,
      this.phase === 'playing',
    );
    const targetFov = this.isBoosting ? 70 : 58 + speedRatio * 3.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.shakeIntensity *= Math.exp(-9.5 * dt);
    } else {
      this.shakeIntensity = 0;
    }
    if (this.isBoosting) {
      shakeX += (Math.random() - 0.5) * 0.085;
      shakeY += (Math.random() - 0.5) * 0.085;
    }

    this.camera.position.set(this.camX + shakeX, this.camY + shakeY, 13.6);
    this.camera.lookAt(this.playerX * 0.34 + bendLookX, Math.max(3.6, this.playerY * 0.72 + 1.2), -44);
    this.camera.rotation.z = this.camRoll;

    this.effects.update(dt, this.camera.quaternion);
    this.vapor.update(
      dt,
      this.currentSpeed,
      this.playerRig.group,
      this.camera.position,
      this.playerRoll,
      this.playerPitch,
      this.playerY,
      this.isBoosting,
      this.phase === 'playing',
    );

    // 11. Project locked enemy reticle to viewport percentage
    if (this.phase === 'playing' && this.lockedTarget) {
      _projVec.set(this.lockedTarget.x, this.lockedTarget.y, this.lockedTarget.z);
      _projVec.project(this.camera);
      if (_projVec.z < 1 && _projVec.z > -1) {
        this.onReticleUpdate({
          visible: true,
          x: (_projVec.x * 0.5 + 0.5) * 100,
          y: (-_projVec.y * 0.5 + 0.5) * 100,
        });
      } else {
        this.onReticleUpdate({ visible: false, x: 50, y: 50 });
      }
    } else {
      this.onReticleUpdate({ visible: false, x: 50, y: 50 });
    }
  }

  private updateEnvironmentAtmosphere(dt: number): void {
    const bp = this.world.getCurrentPalette();
    const tf = this.world.tunnelFactor;
    const lBlend = 1 - Math.exp(-2.2 * dt);

    const fog = this.scene.fog as THREE.Fog;
    this.envTargetColor.setHex(bp.fogColor).lerp(this.tunnelFogColor, tf);
    fog.color.lerp(this.envTargetColor, lBlend);
    fog.near = THREE.MathUtils.damp(fog.near, THREE.MathUtils.lerp(bp.fogNear, 46, tf), 2.2, dt);
    fog.far = THREE.MathUtils.damp(fog.far, THREE.MathUtils.lerp(bp.fogFar, 220, tf), 2.2, dt);

    this.envTargetColor.setHex(bp.bgColor).lerp(this.tunnelSkyColor, tf);
    (this.scene.background as THREE.Color).lerp(this.envTargetColor, lBlend);
    (this.world.skyMesh.material as THREE.MeshBasicMaterial).color.lerp(
      this.envTargetColor.setHex(0xffffff).lerp(this.tunnelSkyColor, tf * 0.72),
      lBlend,
    );

    this.envTargetColor.setHex(bp.hemiSky).lerp(this.tunnelHemiSky, tf);
    this.hemiLight.color.lerp(this.envTargetColor, lBlend);
    this.envTargetColor.setHex(bp.hemiGround).lerp(this.tunnelHemiGround, tf);
    this.hemiLight.groundColor.lerp(this.envTargetColor, lBlend);
    this.hemiLight.intensity = THREE.MathUtils.damp(
      this.hemiLight.intensity,
      THREE.MathUtils.lerp(bp.hemiIntensity, 1.05, tf),
      2.2,
      dt,
    );

    this.envTargetColor.setHex(bp.sunColor).lerp(this.tunnelSunColor, tf);
    this.sunLight.color.lerp(this.envTargetColor, lBlend);
    this.sunLight.intensity = THREE.MathUtils.damp(
      this.sunLight.intensity,
      THREE.MathUtils.lerp(bp.sunIntensity, 1.15, tf),
      2.2,
      dt,
    );
    this.envTargetColor.setHex(bp.rimColor).lerp(this.tunnelHemiSky, tf * 0.8);
    this.rimLight.color.lerp(this.envTargetColor, lBlend);
  }

  private emitHud(): void {
    this.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.score),
      highScore: Math.max(this.highScore, Math.floor(this.score)),
      distance: Math.floor(this.distance),
      kills: this.kills,
      hull: this.hull,
      maxHull: this.maxHull,
      combo: this.combo,
      comboTimer: this.combo > 1 ? THREE.MathUtils.clamp(this.comboTimer / this.maxComboTime, 0, 1) : 0,
      missiles: this.missiles,
      maxMissiles: this.maxMissiles,
      missileRecharge:
        this.missiles < this.maxMissiles
          ? THREE.MathUtils.clamp(this.missileRecharge / this.missileRechargeTime, 0, 1)
          : 1,
      boost: this.boost,
      isBoosting: this.isBoosting,
      speedKnots: Math.round(this.currentSpeed * 7.8),
      lockedTarget: Boolean(this.lockedTarget),
      callout: this.activeCallout,
      hitFlashId: this.hitFlashId,
      muted: this.sound.isMuted(),
      webglError: this.webglError,
      newRecord: this.newRecord,
    });
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer || this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || !this.renderer) return;

    this.timer.update();
    const rawDt = this.timer.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.phase === 'title') {
      this.updateTitleScene(dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    } else if (this.phase === 'gameover') {
      // Keep waves rolling and explosions settling softly on game over
      this.world.update(dt, 24, 0, 40, PLAYER_Z, false);
      this.effects.update(dt, this.camera.quaternion);
      this.updateExplosionFlash(dt);
      this.motionBlur?.update(dt, 0, false, 0, 0, 0, false);
    }

    // Update real-time planar Screen-Space Reflection pass when river is visible
    if (this.waterReflections && this.world.tunnelFactor < 0.92) {
      this.waterReflections.render(this.renderer, this.scene, this.camera, this.reflHideList);
      this.world.water.setReflection(
        this.waterReflections.renderTarget.texture,
        this.waterReflections.textureMatrix,
      );
    }

    if (this.motionBlur && !this.isSoftwareGl) {
      this.motionBlur.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Emit HUD at ~15Hz during play so React stays buttery and zero-jank
    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0 && (this.phase === 'playing' || this.phase === 'title')) {
      this.hudEmitTimer = 0.066;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('contextmenu', this.handleContextMenu);
      dom.removeEventListener('webglcontextlost', this.handleContextLost);
      dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }

    this.clearDynamicEntities();
    this.world?.dispose();
    this.assets?.dispose();
    this.effects?.dispose();
    this.vapor?.dispose();
    this.motionBlur?.dispose();
    this.waterReflections?.dispose();
    this.waterReflections = null;
    this.bulletGeo.dispose();
    this.enemyBulletGeo.dispose();
    this.missileGeo.dispose();
    this.playerBulletMat.dispose();
    this.enemyBulletMat.dispose();
    this.missileMat.dispose();
    if (this.contactShadow) {
      (this.contactShadow.geometry as THREE.BufferGeometry).dispose();
      const mat = this.contactShadow.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.sound.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
