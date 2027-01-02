import {
  DepthFormat, DepthTexture, DoubleSide, LessEqualCompare, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, type Material,
  Object3D, OrthographicCamera, Scene, UnsignedShortType, Vector3, WebGLRenderTarget, type WebGLRenderer,
} from 'three';

/**
 * Sun shadows for the static world: the map never moves, so its depth from the sun
 * is drawn once into a shadow map and every frame only reads it (hardware 2x2 PCF
 * plus a few taps in the world shader). Costs one depth pass at load, nothing per frame.
 */
export class SunShadow {
  readonly target: WebGLRenderTarget;
  readonly camera: OrthographicCamera;
  /** world -> shadow map uv and depth, all 0..1 */
  readonly matrix = new Matrix4();
  /** metres per shadow texel, for the shader's filter radius */
  readonly texel: number;

  constructor(readonly size: number, sunDir: Vector3, bounds: { min: Vector3; max: Vector3 }) {
    const depth = new DepthTexture(size, size, UnsignedShortType);
    depth.format = DepthFormat;
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter });

    const centre = bounds.min.clone().add(bounds.max).multiplyScalar(0.5);
    const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    cam.position.copy(centre).addScaledVector(sunDir.clone().normalize(), 300);
    cam.up.set(0, 1, 0);
    cam.lookAt(centre);
    cam.updateMatrixWorld(true);
    // fit the frustum to the bounds' corners in light space
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const p = new Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      z0 = Math.min(z0, -p.z); z1 = Math.max(z1, -p.z);
    }
    cam.left = x0; cam.right = x1; cam.bottom = y0; cam.top = y1; cam.near = Math.max(0.1, z0 - 5); cam.far = z1 + 5;
    cam.updateProjectionMatrix();
    this.camera = cam;
    this.texel = Math.max(x1 - x0, y1 - y0) / size;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  private readonly flat = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
  /** WebGL's two shaders for it, built beside everything else: drawing straight away would hold the page up until they are there */
  async ready(renderer: WebGLRenderer, one: Mesh, cutout: { mesh: Mesh; depth: Material }): Promise<void> {
    const s = new Scene(); s.add(new Mesh(one.geometry, this.flat), new Mesh(cutout.mesh.geometry, cutout.depth));
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(this.target); const done = renderer.compileAsync(s, this.camera); renderer.setRenderTarget(prev); await done;
  }

  /** how WebGL draws it */
  private through(renderer: WebGLRenderer, scene: Scene, first: boolean): void {
    const prev = renderer.getRenderTarget(), ac = renderer.autoClear;
    renderer.setRenderTarget(this.target);
    if (first) renderer.clear(false, true, false); else renderer.autoClear = false;
    renderer.render(scene, this.camera);
    renderer.autoClear = ac;
    renderer.setRenderTarget(prev);
  }

  /** draws the depth of the given static meshes from the sun (once, or when they change). by: WebGL, or how WebGPU does it (a scene, and whether it is the first) */
  render(by: WebGLRenderer | ((scene: Scene, camera: OrthographicCamera, first: boolean) => void), meshes: readonly Object3D[], cutout?: { mesh: Mesh; depth: Material }): void {
    const draw = (scene: Scene, first: boolean) => { if (typeof by === 'function') by(scene, this.camera, first); else this.through(by, scene, first); };
    const scene = new Scene();
    const parents = meshes.map((m) => m.parent);
    scene.overrideMaterial = this.flat;
    for (const m of meshes) scene.add(m);
    // (the meshes go back whatever happens)
    try { draw(scene, true); } finally { meshes.forEach((m, i) => { scene.remove(m); parents[i]?.add(m); }); }
    if (cutout) {
      // alpha-cut foliage with its own depth material, so leaves cast leaf-shaped shadows
      const { mesh, depth } = cutout, parent = mesh.parent, own = mesh.material;
      scene.overrideMaterial = null;
      mesh.material = depth;
      scene.add(mesh);
      try { draw(scene, false); } finally { scene.remove(mesh); mesh.material = own; parent?.add(mesh); }
    }
  }
}

