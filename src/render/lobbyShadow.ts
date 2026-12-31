import { type Camera, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type Object3D, type Texture } from 'three';

/**
 * The lobby squad's own shadow. The town's shadows are drawn once and never again (sunShadow.ts), so in the lobby
 * whoever stands there is drawn a second time, small, from where the sun is, and that outline darkens the paving
 * round them: only the paving the sun reaches, so it joins the shadows of the houses instead of doubling them.
 * A third look, straight up from under the paving, finds the soles: in the shade too the floor is dark where a boot meets it.
 */
const SIZE = 768, REACH = 3.2, SOLES = 512;

export class LobbyShadow {
  readonly mesh: Mesh;
  private readonly rt = new WebGLRenderTarget(SIZE, SIZE, { depthBuffer: true, generateMipmaps: false });
  private readonly cam = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.1, 40);
  private readonly soles = new WebGLRenderTarget(SOLES, SOLES, { depthBuffer: false, generateMipmaps: false });
  private readonly under = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.9, 1.13);
  private readonly solesView = new Matrix4();
  private readonly scene = new Scene();
  private readonly mat: ShaderMaterial;
  private readonly sunView = new Matrix4();
  private turn = false;
  // an outline needs no light. One for what bends and one for what doesn't: a material that goes back and forth between
  // the two has its shader looked up again each time (three.js builds a long name for it, every frame)
  private readonly bends = new MeshBasicMaterial(); private readonly stiff = new MeshBasicMaterial();
  private readonly drawn: Mesh[] = []; private readonly own: Mesh['material'][] = [];
  private readonly dress = (o: Object3D): void => {
    const m = o as Mesh & { isSkinnedMesh?: boolean }; if (!m.isMesh) return;
    if (!Array.isArray(m.material) && !m.material.visible) return;
    this.drawn.push(m); this.own.push(m.material); m.material = m.isSkinnedMesh ? this.bends : this.stiff;
  };

  constructor(private readonly sunDir: Vector3, town: { uShadow: { value: Texture | null }; uShadowM: { value: Matrix4 | null }; uShBias: { value: number } }) {
    this.under.up.set(0, 0, 1);
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uMask: { value: this.rt.texture }, uView: { value: this.sunView }, uSoles: { value: this.soles.texture }, uUnder: { value: this.solesView }, uShadow: town.uShadow, uShadowM: town.uShadowM, uShBias: town.uShBias },
      vertexShader: /* glsl */ `
        uniform mat4 uView, uUnder, uShadowM;
        varying vec3 vMask, vTown;
        varying vec2 vAt, vSole;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vMask = (uView * w).xyz; vTown = (uShadowM * w).xyz; vAt = uv * 2.0 - 1.0; vSole = (uUnder * w).xy;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMask, uSoles;
        uniform highp sampler2DShadow uShadow;
        uniform float uShBias;
        varying vec3 vMask, vTown;
        varying vec2 vAt, vSole;
        void main() {
          float s = 0.0, k = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(uMask, vMask.xy + vec2(x, y) * ${(1.4 / SIZE).toFixed(6)}).a;
          s *= 0.1111 * texture(uShadow, vec3(vTown.xy, vTown.z - uShBias)) * (1.0 - smoothstep(0.8, 1.0, length(vAt)));
          // two rings and the middle: darkest under the sole, gone a hand's width from it
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7854;
            vec2 o = vec2(cos(a), sin(a));
            k += texture2D(uSoles, vSole + o * ${(0.05 / (2 * REACH)).toFixed(6)}).a + texture2D(uSoles, vSole + o.yx * vec2(1.0, -1.0) * ${(0.14 / (2 * REACH)).toFixed(6)}).a * 0.6;
          }
          k = min(1.0, (k + texture2D(uSoles, vSole).a * 2.0) * 0.2);
          float d = 1.0 - (1.0 - s * 0.55) * (1.0 - k * 0.72);
          if (d < 0.004) discard;
          gl_FragColor = vec4(0.05, 0.04, 0.08, d);
        }`,
    });
    this.mesh = new Mesh(new PlaneGeometry(9, 9).rotateX(-Math.PI / 2), this.mat);
    this.mesh.name = 'lobby-shadow'; this.mesh.renderOrder = 1; this.mesh.visible = false;
  }

  /** draws the squad from the sun; x, y, z: the floor under the one in front */
  update(gfx: { paint(rt: WebGLRenderTarget, scene: Scene, camera: Camera): void }, squad: Object3D, x: number, y: number, z: number, turns = false): void {
    // the two pictures take turns when friends are there: people standing hardly move from one frame to the next
    this.turn = !this.turn;
    const first = !this.mesh.visible, sun = first || !turns || this.turn, soles = first || !turns || !this.turn;
    const c = this.cam, u = this.under;
    if (sun) {
      c.position.set(x, y + 1, z).addScaledVector(this.sunDir, 20);
      c.lookAt(x, y + 1, z); c.updateMatrixWorld(true);
      this.sunView.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    }
    if (soles) {
      u.position.set(x, y - 1, z); u.lookAt(x, y, z); u.updateMatrixWorld(true);
      this.solesView.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(u.projectionMatrix).multiply(u.matrixWorldInverse);
    }
    this.mesh.position.set(x, y + 0.012, z);
    const home = squad.parent;
    this.scene.add(squad);
    squad.traverseVisible(this.dress);
    try {
      if (sun) gfx.paint(this.rt, this.scene, c);
      if (soles) gfx.paint(this.soles, this.scene, u);
    } finally {
      for (let i = 0; i < this.drawn.length; i++) this.drawn[i].material = this.own[i];
      this.drawn.length = this.own.length = 0; home?.add(squad);
    }
    this.mesh.visible = true;
  }
}
