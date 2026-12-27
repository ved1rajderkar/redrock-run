import * as THREE from 'three';

const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _mirrorTarget = new THREE.Vector3();

/**
 * Real-time planar Screen-Space Reflection (SSR) render pass for the river surface (y = 0).
 * Mirrors the active camera across the water plane and renders the live 3D canyon—cliffs,
 * arches, steel suspension bridges, waterfalls, underwater tunnel portals, magma/ice spires,
 * burning enemy jets, volumetric smoke, explosions, and the player jet's glowing turbines—
 * into a linear half-resolution render target sampled by the water shader with wave distortion.
 */
export class WaterReflectionPass {
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly mirrorCamera: THREE.PerspectiveCamera;
  public readonly textureMatrix = new THREE.Matrix4();

  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.18);
  private readonly emptyPlanes: THREE.Plane[] = [];
  private readonly biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );

  constructor(width: number, height: number, isSoftwareGl: boolean) {
    const scale = isSoftwareGl ? 0.3 : 0.5;
    const rw = Math.max(128, Math.floor(width * scale));
    const rh = Math.max(72, Math.floor(height * scale));

    this.renderTarget = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: isSoftwareGl ? THREE.UnsignedByteType : THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.renderTarget.texture.generateMipmaps = false;

    this.mirrorCamera = new THREE.PerspectiveCamera();
  }

  public resize(width: number, height: number, isSoftwareGl: boolean): void {
    const scale = isSoftwareGl ? 0.3 : 0.5;
    const rw = Math.max(128, Math.floor(width * scale));
    const rh = Math.max(72, Math.floor(height * scale));
    this.renderTarget.setSize(rw, rh);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hideDuringPass: THREE.Object3D[],
  ): void {
    camera.updateMatrixWorld();
    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camDir);

    // Mirror camera position, look target, and roll across horizontal river plane y = 0
    _lookTarget.copy(_camPos).addScaledVector(_camDir, 48);
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    this.mirrorCamera.fov = camera.fov;
    this.mirrorCamera.aspect = camera.aspect;
    this.mirrorCamera.near = camera.near;
    this.mirrorCamera.far = camera.far;
    this.mirrorCamera.updateProjectionMatrix();

    this.mirrorCamera.position.set(_camPos.x, -_camPos.y, _camPos.z);
    // Preserve matching right-handed horizontal orientation & roll across the mirror plane
    this.mirrorCamera.up.set(-_camUp.x, _camUp.y, -_camUp.z);
    _mirrorTarget.set(_lookTarget.x, -_lookTarget.y, _lookTarget.z);
    this.mirrorCamera.lookAt(_mirrorTarget);
    this.mirrorCamera.updateMatrixWorld();

    // Precompute world-pos -> reflection RT UV projection matrix:
    // uv = bias * proj * view * worldPos
    this.textureMatrix.copy(this.biasMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.matrixWorldInverse);

    // Hide the water plane and self-shadow disc while capturing the mirror image
    const prevVis: boolean[] = [];
    for (let i = 0; i < hideDuringPass.length; i++) {
      prevVis.push(hideDuringPass[i].visible);
      hideDuringPass[i].visible = false;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevPlanes = renderer.clippingPlanes;

    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [this.clipPlane];

    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.mirrorCamera);

    // Restore renderer & object visibility cleanly
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevPlanes ?? this.emptyPlanes;
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    for (let i = 0; i < hideDuringPass.length; i++) {
      hideDuringPass[i].visible = prevVis[i];
    }
  }

  public dispose(): void {
    this.renderTarget.dispose();
  }
}
