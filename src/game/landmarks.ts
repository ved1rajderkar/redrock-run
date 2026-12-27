import * as THREE from 'three';

const TUNNEL_CANOPY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const TUNNEL_CANOPY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;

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

  void main() {
    // Overhead refracted water dome viewed from INSIDE the submerged glass tunnel
    vec2 p = vec2(vUv.x * 7.5, vUv.y * 5.0 - uScroll * 0.055);
    float c1 = 1.0 - abs(vnoise(p + vec2(uTime * 0.35, uTime * 0.22)) * 2.0 - 1.0);
    float c2 = 1.0 - abs(vnoise(p * 1.65 - vec2(uTime * 0.28, -uTime * 0.41)) * 2.0 - 1.0);
    float caustic = pow(c1 * c2, 1.75);

    // Subtle rolling wave shadows passing across the glass arch
    float waveBand = 0.5 + 0.5 * sin(p.y * 3.1 + sin(p.x * 1.8) * 1.2 + uTime * 2.1);

    // Overhead skylight glowing down through ocean surface above the tunnel crown
    float archCrown = sin(vUv.x * 3.14159);
    float overheadSun = pow(max(archCrown, 0.0), 1.6);

    vec3 deepTeal = vec3(0.03, 0.19, 0.28);
    vec3 midAqua = vec3(0.07, 0.42, 0.52);
    vec3 sunAqua = vec3(0.32, 0.85, 0.92);
    vec3 causticCol = vec3(0.75, 0.98, 1.0);

    vec3 col = mix(deepTeal, midAqua, overheadSun * 0.85 + waveBand * 0.22);
    col += sunAqua * overheadSun * (0.28 + waveBand * 0.25);
    col += causticCol * caustic * (0.45 + overheadSun * 0.9);

    // Tiny glittering rising bubbles along glass walls
    float b = vnoise(vec2(vUv.x * 26.0, vUv.y * 12.0 + uTime * 1.8));
    float bubble = smoothstep(0.91, 0.97, b) * (1.0 - overheadSun * 0.45);
    col += vec3(0.85, 0.98, 1.0) * bubble * 0.85;

    float fog = smoothstep(70.0, 290.0, vFogDepth);
    col = mix(col, vec3(0.05, 0.28, 0.36), fog * 0.72);

    gl_FragColor = vec4(col, 0.94);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WATERFALL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const WATERFALL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  varying vec2 vUv;
  varying float vFogDepth;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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

  void main() {
    vec2 p1 = vec2(vUv.x * 7.5, vUv.y * 3.8 + uTime * 2.9);
    vec2 p2 = vec2(vUv.x * 13.0, vUv.y * 7.2 + uTime * 4.4);
    float streak = vnoise(p1) * 0.62 + vnoise(p2) * 0.38;
    float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float topFade = smoothstep(1.0, 0.9, vUv.y);
    float bottomFoam = smoothstep(0.24, 0.0, vUv.y);

    vec3 waterTint = vec3(0.46, 0.78, 0.82);
    vec3 whiteFoam = vec3(0.95, 0.98, 1.0);
    vec3 col = mix(waterTint, whiteFoam, smoothstep(0.32, 0.78, streak) * 0.78 + bottomFoam * 0.55);

    float alpha = (0.48 + streak * 0.42 + bottomFoam * 0.3) * edgeFade * topFade;
    float fog = smoothstep(85.0, 320.0, vFogDepth);
    col = mix(col, uFogColor, fog);

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class LandmarkAssets {
  public readonly steelMat: THREE.MeshStandardMaterial;
  public readonly darkSteelMat: THREE.MeshStandardMaterial;
  public readonly concreteMat: THREE.MeshStandardMaterial;
  public readonly roadDeckMat: THREE.MeshStandardMaterial;
  public readonly cableMat: THREE.MeshStandardMaterial;
  public readonly cyanGuideMat: THREE.MeshBasicMaterial;
  public readonly amberGuideMat: THREE.MeshBasicMaterial;
  public readonly redWarnMat: THREE.MeshBasicMaterial;
  public readonly lavaMat: THREE.MeshBasicMaterial;
  public readonly iceMat: THREE.MeshStandardMaterial;
  public readonly tunnelCanopyMat: THREE.ShaderMaterial;
  public readonly waterfallMat: THREE.ShaderMaterial;
  public readonly glowTex: THREE.CanvasTexture;
  public readonly cyanHaloMat: THREE.SpriteMaterial;
  public readonly amberHaloMat: THREE.SpriteMaterial;
  public readonly foamSprayTex: THREE.CanvasTexture;
  public readonly foamSprayMat: THREE.MeshBasicMaterial;

  // Shared reusable geometries
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly towerColGeo = new THREE.BoxGeometry(1.6, 34, 1.6);
  private readonly towerCrossGeo = new THREE.BoxGeometry(6.2, 1.1, 1.1);
  private readonly deckGeo = new THREE.BoxGeometry(46, 1.35, 6.4);
  private readonly girderGeo = new THREE.BoxGeometry(46, 1.9, 0.55);
  private readonly rampDeckGeo = new THREE.BoxGeometry(18, 1.1, 36);
  private readonly rampRailGeo = new THREE.BoxGeometry(0.65, 2.2, 36);
  private readonly rampSupportGeo = new THREE.BoxGeometry(1.2, 16, 1.2);
  private readonly bulbGeo = new THREE.SphereGeometry(0.45, 8, 6);
  private readonly tunnelArchGeo: THREE.CylinderGeometry;
  private readonly tunnelRibGeo: THREE.TorusGeometry;
  private readonly portalRingGeo: THREE.TorusGeometry;
  private readonly railTubeGeo = new THREE.BoxGeometry(0.55, 0.55, 36);
  private readonly waterfallGeo = new THREE.PlaneGeometry(7.2, 42, 4, 8);
  private readonly splashDiscGeo = new THREE.PlaneGeometry(14, 14);
  private readonly floorSlabGeo = new THREE.PlaneGeometry(52, 36.6);
  private readonly iceCrystalGeo = new THREE.ConeGeometry(1.8, 11, 5);
  private readonly basaltColGeo = new THREE.CylinderGeometry(1.4, 1.7, 13, 6);
  private readonly magmaCoreGeo = new THREE.CylinderGeometry(1.44, 1.74, 2.2, 6);
  private elapsed = 0;
  private scroll = 0;

  constructor(glowTex: THREE.CanvasTexture, foamSprayTex: THREE.CanvasTexture) {
    this.glowTex = glowTex;
    this.foamSprayTex = foamSprayTex;

    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0xb64b2e, // Golden-Gate / canyon weathered oxide steel
      roughness: 0.46,
      metalness: 0.72,
    });
    this.darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x26313c,
      roughness: 0.42,
      metalness: 0.82,
    });
    this.concreteMat = new THREE.MeshStandardMaterial({
      color: 0x9b958a,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.roadDeckMat = new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.82,
      metalness: 0.12,
    });
    this.cableMat = new THREE.MeshStandardMaterial({
      color: 0x454f59,
      roughness: 0.35,
      metalness: 0.88,
    });
    this.cyanGuideMat = new THREE.MeshBasicMaterial({ color: 0x56f5ff });
    this.amberGuideMat = new THREE.MeshBasicMaterial({ color: 0xffc65c });
    this.redWarnMat = new THREE.MeshBasicMaterial({ color: 0xff4938 });
    this.lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6b1c });
    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0xbef0ff,
      roughness: 0.18,
      metalness: 0.15,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
    });

    this.tunnelCanopyMat = new THREE.ShaderMaterial({
      vertexShader: TUNNEL_CANOPY_VERTEX,
      fragmentShader: TUNNEL_CANOPY_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uScroll: { value: 0 },
      },
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
    });

    this.waterfallMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERTEX,
      fragmentShader: WATERFALL_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uFogColor: { value: new THREE.Color(0x96c7be) },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.cyanHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x33e8ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.amberHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff9f2e,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.foamSprayMat = new THREE.MeshBasicMaterial({
      map: foamSprayTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });

    // Semi-cylindrical underwater tunnel glass shell aligned along Z
    this.tunnelArchGeo = new THREE.CylinderGeometry(21.2, 21.2, 37.2, 22, 1, true, 0, Math.PI);
    this.tunnelArchGeo.rotateZ(Math.PI / 2);
    this.tunnelArchGeo.rotateY(Math.PI / 2);

    this.tunnelRibGeo = new THREE.TorusGeometry(20.6, 0.78, 8, 22, Math.PI);
    this.portalRingGeo = new THREE.TorusGeometry(20.6, 1.35, 10, 24, Math.PI);
    this.splashDiscGeo.rotateX(-Math.PI / 2);
    this.floorSlabGeo.rotateX(-Math.PI / 2);

    this.geos.push(
      this.towerColGeo,
      this.towerCrossGeo,
      this.deckGeo,
      this.girderGeo,
      this.rampDeckGeo,
      this.rampRailGeo,
      this.rampSupportGeo,
      this.bulbGeo,
      this.tunnelArchGeo,
      this.tunnelRibGeo,
      this.portalRingGeo,
      this.railTubeGeo,
      this.waterfallGeo,
      this.splashDiscGeo,
      this.floorSlabGeo,
      this.iceCrystalGeo,
      this.basaltColGeo,
      this.magmaCoreGeo,
    );
  }

  public update(dt: number, speed: number, fogColor?: THREE.Color): void {
    this.elapsed += dt;
    this.scroll += speed * dt;
    this.tunnelCanopyMat.uniforms.uTime.value = this.elapsed;
    this.tunnelCanopyMat.uniforms.uScroll.value = this.scroll;
    this.waterfallMat.uniforms.uTime.value = this.elapsed;
    if (fogColor) {
      this.waterfallMat.uniforms.uFogColor.value.copy(fogColor);
    }
  }

  /**
   * Towering steel suspension canyon bridge spanning the river with twin towers,
   * catenary cables, vertical suspenders, girders, and aviation beacon lights.
   */
  public populateSuspensionBridge(
    target: THREE.Group,
    deckY: number,
    customGeos: THREE.BufferGeometry[],
  ): void {
    const deck = new THREE.Mesh(this.deckGeo, this.roadDeckMat);
    deck.position.set(0, deckY, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    target.add(deck);

    for (const gz of [-3.1, 3.1]) {
      const girder = new THREE.Mesh(this.girderGeo, this.steelMat);
      girder.position.set(0, deckY + 0.55, gz);
      target.add(girder);
    }

    // Twin red-oxide steel suspension towers seated into the riverbanks
    for (const side of [-1, 1]) {
      const tx = side * 19.6;
      for (const tz of [-2.4, 2.4]) {
        const col = new THREE.Mesh(this.towerColGeo, this.steelMat);
        col.position.set(tx, 16.5, tz);
        target.add(col);
      }
      for (const cy of [deckY + 7.5, deckY + 14.5]) {
        const cross = new THREE.Mesh(this.towerCrossGeo, this.steelMat);
        cross.position.set(tx, cy, 0);
        cross.rotation.y = Math.PI / 2;
        target.add(cross);
      }

      // Flashing aviation warning beacon atop each bridge tower
      const bulb = new THREE.Mesh(this.bulbGeo, this.redWarnMat);
      bulb.position.set(tx, 34, 0);
      target.add(bulb);
      const halo = new THREE.Sprite(this.amberHaloMat);
      halo.position.set(tx, 34, 0);
      halo.scale.setScalar(3.8);
      target.add(halo);
    }

    // Main catenary cables + vertical suspenders across the span
    for (const cz of [-2.6, 2.6]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-26, deckY + 1.2, cz),
        new THREE.Vector3(-19.6, 33.2, cz),
        new THREE.Vector3(-9.5, deckY + 7.5, cz),
        new THREE.Vector3(0, deckY + 3.2, cz),
        new THREE.Vector3(9.5, deckY + 7.5, cz),
        new THREE.Vector3(19.6, 33.2, cz),
        new THREE.Vector3(26, deckY + 1.2, cz),
      ]);
      const cableGeo = new THREE.TubeGeometry(curve, 22, 0.24, 6, false);
      customGeos.push(cableGeo);
      target.add(new THREE.Mesh(cableGeo, this.cableMat));

      for (let i = -3; i <= 3; i++) {
        const x = i * 4.6;
        const t = (x + 26) / 52;
        const pt = curve.getPointAt(THREE.MathUtils.clamp(t, 0.05, 0.95));
        const len = Math.max(0.5, pt.y - deckY);
        const suspGeo = new THREE.CylinderGeometry(0.08, 0.08, len, 4);
        customGeos.push(suspGeo);
        const susp = new THREE.Mesh(suspGeo, this.cableMat);
        susp.position.set(x, deckY + len * 0.5, cz);
        target.add(susp);
      }
    }

    // Subtle underside guide lights showing safe fly-under corridor
    for (const lx of [-10, 0, 10]) {
      const lamp = new THREE.Mesh(this.bulbGeo, this.amberGuideMat);
      lamp.position.set(lx, deckY - 0.85, 3.0);
      lamp.scale.setScalar(0.75);
      target.add(lamp);
    }
  }

  /**
   * Massive sloping bridge diving straight down into the river mouth of an underwater tunnel.
   * mode = 'entry' slopes down from sky toward river (-Z); 'exit' rises back up out of the river.
   */
  public populateDiveBridgePortal(
    target: THREE.Group,
    mode: 'entry' | 'exit',
    customGeos: THREE.BufferGeometry[],
  ): void {
    // Twin dramatic sloping viaduct bridge ramps descending right down into the river tunnel mouth,
    // flanking the central flight lane so the jet dives cleanly between them without clipping solid concrete.
    const dir = mode === 'entry' ? 1 : -1;
    const slope = 0.48;

    for (const side of [-1, 1]) {
      const ramp = new THREE.Mesh(this.rampDeckGeo, this.roadDeckMat);
      ramp.scale.set(0.52, 1, 1);
      ramp.position.set(side * 14.5, 9.6, 0);
      ramp.rotation.x = -dir * slope;
      ramp.castShadow = true;
      ramp.receiveShadow = true;
      target.add(ramp);

      const rail = new THREE.Mesh(this.rampRailGeo, this.steelMat);
      rail.position.set(side * 10.2, 10.4, 0);
      rail.rotation.x = -dir * slope;
      target.add(rail);

      // Concrete bridge piers anchored into the riverbanks
      for (const sz of [-10, 4]) {
        const strut = new THREE.Mesh(this.rampSupportGeo, this.concreteMat);
        strut.position.set(side * 14.5, 5.2, sz);
        strut.rotation.z = side * -0.18;
        target.add(strut);
      }

      // Glowing diving approach lamps leading eye straight into the tunnel portal
      for (let i = -2; i <= 2; i++) {
        const z = i * 6.5;
        const y = 9.8 + dir * z * Math.tan(slope);
        const lamp = new THREE.Mesh(this.bulbGeo, mode === 'entry' ? this.cyanGuideMat : this.amberGuideMat);
        lamp.position.set(side * 10.2, y + 1.5, z);
        lamp.scale.setScalar(0.85);
        target.add(lamp);
      }
    }

    // Overhead steel cross-bridge span right above the dive mouth
    const portalZ = mode === 'entry' ? -15.5 : 15.5;
    const overheadDeck = new THREE.Mesh(this.deckGeo, this.roadDeckMat);
    overheadDeck.position.set(0, 19.6, mode === 'entry' ? 12 : -12);
    target.add(overheadDeck);
    const overheadGirder = new THREE.Mesh(this.girderGeo, this.steelMat);
    overheadGirder.position.set(0, 20.1, mode === 'entry' ? 15 : -15);
    target.add(overheadGirder);

    // Massive waterproof steel & glass portal arch framing the plunge beneath the waves
    const portalRing = new THREE.Mesh(this.portalRingGeo, this.darkSteelMat);
    portalRing.position.set(0, 0.2, portalZ);
    target.add(portalRing);

    const glowRingGeo = new THREE.TorusGeometry(19.3, 0.48, 8, 24, Math.PI);
    customGeos.push(glowRingGeo);
    const glowRing = new THREE.Mesh(
      glowRingGeo,
      mode === 'entry' ? this.cyanGuideMat : this.amberGuideMat,
    );
    glowRing.position.set(0, 0.2, portalZ + (mode === 'entry' ? 0.5 : -0.5));
    target.add(glowRing);

    // Churning whitewater plunge foam & splash mist right where bridge dives under the river
    for (const sx of [-11, 0, 11]) {
      const foam = new THREE.Mesh(this.splashDiscGeo, this.foamSprayMat);
      foam.position.set(sx, 0.24, portalZ + (mode === 'entry' ? 4 : -4));
      foam.scale.setScalar(sx === 0 ? 1.55 : 1.05);
      target.add(foam);
    }

    // Dramatic portal beacon halos
    for (const side of [-1, 1]) {
      const halo = new THREE.Sprite(mode === 'entry' ? this.cyanHaloMat : this.amberHaloMat);
      halo.position.set(side * 16.5, 11.5, portalZ);
      halo.scale.setScalar(7.5);
      target.add(halo);
    }
  }

  /**
   * Submerged curved glass underwater tunnel segment:
   * animated refracted ocean water dome overhead, riveted dark steel arch ribs,
   * glowing aqua guide rails, and sandy riverbed floor below.
   */
  public populateUnderwaterTunnel(target: THREE.Group): void {
    // Overhead translucent ocean-ceiling shader dome (caustics, waves, bubbles)
    const canopy = new THREE.Mesh(this.tunnelArchGeo, this.tunnelCanopyMat);
    canopy.position.set(0, -0.5, 0);
    target.add(canopy);

    // Dark sandy/wet concrete seabed floor inside tunnel
    const floor = new THREE.Mesh(this.floorSlabGeo, this.concreteMat);
    floor.position.set(0, -0.35, 0);
    floor.receiveShadow = true;
    target.add(floor);

    // Riveted steel structural arch ribs framing speed sensation inside the tunnel
    for (const rz of [-12, 0, 12]) {
      const rib = new THREE.Mesh(this.tunnelRibGeo, this.darkSteelMat);
      rib.position.set(0, -0.5, rz);
      target.add(rib);

      // Glowing underwater floodlights mounted along each rib
      for (const ang of [0.38, 0.9, 1.57, 2.24, 2.76]) {
        const lx = Math.cos(ang) * 19.6;
        const ly = Math.sin(ang) * 19.6 - 0.5;
        const bulb = new THREE.Mesh(this.bulbGeo, this.cyanGuideMat);
        bulb.position.set(lx, ly, rz);
        bulb.scale.setScalar(0.62);
        target.add(bulb);
      }
    }

    // Continuous glowing runway rails along the tunnel floor shoulders
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(this.railTubeGeo, this.cyanGuideMat);
      rail.position.set(side * 16.5, 1.2, 0);
      target.add(rail);
    }
  }

  /**
   * Towering animated cliffside waterfall plunging into whitewater mist spray.
   */
  public addCliffWaterfall(target: THREE.Group, side: -1 | 1, z: number): void {
    const fall = new THREE.Mesh(this.waterfallGeo, this.waterfallMat);
    fall.position.set(side * 20.6, 20.5, z);
    fall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    target.add(fall);

    const splash = new THREE.Mesh(this.splashDiscGeo, this.foamSprayMat);
    splash.position.set(side * 18.8, 0.22, z);
    splash.scale.setScalar(1.3);
    target.add(splash);
  }

  /**
   * Dramatic basalt column cluster veined with glowing magma cracks.
   */
  public addBasaltMagmaSpire(target: THREE.Group, x: number, z: number, height: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const main = new THREE.Mesh(this.basaltColGeo, this.darkSteelMat);
    main.scale.set(1.2, height / 13, 1.2);
    main.position.y = height * 0.5 - 0.4;
    g.add(main);

    const lava = new THREE.Mesh(this.magmaCoreGeo, this.lavaMat);
    lava.scale.set(1.21, 0.8 + (height / 20) * 0.4, 1.21);
    lava.position.y = height * 0.36;
    g.add(lava);

    const halo = new THREE.Sprite(this.amberHaloMat);
    halo.position.y = height * 0.36;
    halo.scale.setScalar(6.5);
    g.add(halo);
    target.add(g);
  }

  /**
   * Shimmering frosted glacial ice crystal spire.
   */
  public addIceSpire(target: THREE.Group, x: number, z: number, height: number): void {
    const cone = new THREE.Mesh(this.iceCrystalGeo, this.iceMat);
    cone.scale.set(1.15, height / 11, 1.15);
    cone.position.set(x, height * 0.45, z);
    cone.rotation.z = (x > 0 ? -1 : 1) * 0.08;
    target.add(cone);
  }

  public dispose(): void {
    this.geos.forEach((g) => g.dispose());
    this.steelMat.dispose();
    this.darkSteelMat.dispose();
    this.concreteMat.dispose();
    this.roadDeckMat.dispose();
    this.cableMat.dispose();
    this.cyanGuideMat.dispose();
    this.amberGuideMat.dispose();
    this.redWarnMat.dispose();
    this.lavaMat.dispose();
    this.iceMat.dispose();
    this.tunnelCanopyMat.dispose();
    this.waterfallMat.dispose();
    this.cyanHaloMat.dispose();
    this.amberHaloMat.dispose();
    this.foamSprayMat.dispose();
  }
}
