import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial, NormalBlending, Points, ShaderMaterial, Vector2, type WebGLRenderer,
} from 'three';

/**
 * Festival night (MapLook.festival): paper lanterns on the strings over the lanes, cherry
 * petals drifting off the great tree, and fireworks bursting over the roofs. Three draw
 * calls in all, nothing that collides. The lanterns are lit from inside, so they draw
 * unlit; their light on the walls is the world shader's lantern pools (see lanternPools).
 */
type Line = readonly [number, number, number, number, number] | readonly [number, number, number, number, number, number];

const SAG = (len: number) => Math.min(1.4, 0.05 * len + 0.25);
const lineAt = (l: Line, t: number): [number, number, number] => {
  const [x0, z0, x1, z1, y] = l, y1 = l[5] ?? y, len = Math.hypot(x1 - x0, z1 - z0, y1 - y);
  return [x0 + (x1 - x0) * t, y + (y1 - y) * t - SAG(len) * 4 * t * (1 - t), z0 + (z1 - z0) * t];
};

/** a tiny seeded random, so everything hangs the same on every load */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return s / 4294967296; };
}

// linear-light colours of the paper: vermilion, warm white, and the odd pink one
const PAPER = [new Color(1.0, 0.24, 0.1), new Color(1.0, 0.82, 0.55), new Color(1.0, 0.3, 0.42)];

export function buildLanternGeometry(lines: readonly Line[]): BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const R = rng(9001);
  const vert = (x: number, y: number, z: number, c: Color, k: number) => { pos.push(x, y, z); col.push(c.r * k, c.g * k, c.b * k); return pos.length / 3 - 1; };
  const cord = new Color(0.05, 0.04, 0.04);
  for (const l of lines) {
    const len = Math.hypot(l[2] - l[0], l[3] - l[1]);
    if (len < 1) continue;
    const tx = (l[2] - l[0]) / len, tz = (l[3] - l[1]) / len;
    // the cord: a thin dark ribbon
    const SEG = Math.max(4, Math.round(len / 1.5));
    for (let k = 0; k < SEG; k++) {
      const p = lineAt(l, k / SEG), q = lineAt(l, (k + 1) / SEG), h = 0.02;
      const a = vert(p[0], p[1] + h, p[2], cord, 1), b = vert(q[0], q[1] + h, q[2], cord, 1);
      const c = vert(q[0], q[1] - h, q[2], cord, 1), d = vert(p[0], p[1] - h, p[2], cord, 1);
      idx.push(a, b, c, a, c, d, a, c, b, a, d, c);
    }
    void tx; void tz;
    // lanterns about every 1.3 m: an eight-sided barrel, ribbed, brightest round its middle
    const n = Math.max(1, Math.round(len / 1.3));
    for (let k = 0; k < n; k++) {
      const p = lineAt(l, (k + 0.5) / n);
      const paper = PAPER[R() < 0.12 ? 2 : k % 2], big = R() < 0.15 ? 1.35 : 1;
      const top = p[1] - 0.06, hgt = 0.42 * big, r = 0.17 * big;
      const prof: [number, number, number][] = [[0.55, 0, 0.0], [0.85, 0.12, 0.7], [1.0, 0.5, 1.15], [0.85, 0.88, 0.7], [0.55, 1.0, 0.0]];
      const N = 8, rings: number[][] = [];
      for (const [rr, v, glow] of prof) {
        const ring: number[] = [];
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const c = glow > 0 ? paper : cord;
          ring.push(vert(p[0] + Math.cos(a) * r * rr, top - hgt * v, p[2] + Math.sin(a) * r * rr, c, glow > 0 ? glow * (0.85 + 0.15 * Math.cos(a * 2)) : 1));
        }
        rings.push(ring);
      }
      for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < N; i++) {
        const a = rings[j][i], b = rings[j][(i + 1) % N], c = rings[j + 1][(i + 1) % N], d = rings[j + 1][i];
        idx.push(a, b, c, a, c, d);
      }
      // black caps top and bottom
      for (const j of [0, rings.length - 1]) {
        const y = top - hgt * prof[j][1], c0 = vert(p[0], y, p[2], cord, 1);
        for (let i = 0; i < N; i++) {
          const a = vert(pos[rings[j][i] * 3], y, pos[rings[j][i] * 3 + 2], cord, 1);
          const b = vert(pos[rings[j][(i + 1) % N] * 3], y, pos[rings[j][(i + 1) % N] * 3 + 2], cord, 1);
          idx.push(c0, a, b, c0, b, a);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
  g.setAttribute('color', new BufferAttribute(Float32Array.from(col), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function buildLanternMesh(lines: readonly Line[]): Mesh {
  const m = new Mesh(buildLanternGeometry(lines), new MeshBasicMaterial({ vertexColors: true, fog: true }));
  m.name = 'lanterns';
  m.matrixAutoUpdate = false;
  return m;
}

/**
 * Where the lanterns' warm light falls, for the world shader: a handful of points spread
 * over the strings (nearest the middle of the map first, at least 7 m apart), each with a
 * strength; plus whatever else glows (the great tree, the stone lanterns).
 */
export function lanternPools(lines: readonly Line[], extra: readonly [number, number, number, number][], max: number, centre: [number, number]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [...extra];
  const cand: [number, number, number][] = [];
  for (const l of lines) {
    const len = Math.hypot(l[2] - l[0], l[3] - l[1]);
    if (len < 1) continue;
    for (const t of len > 9 ? [0.25, 0.75] : [0.5]) cand.push(lineAt(l, t));
  }
  cand.sort((a, b) => Math.hypot(a[0] - centre[0], a[2] - centre[1]) - Math.hypot(b[0] - centre[0], b[2] - centre[1]));
  for (const c of cand) {
    if (out.length >= max) break;
    if (out.some((o) => Math.hypot(o[0] - c[0], o[2] - c[2]) < 7)) continue;
    out.push([c[0], c[1] - 0.5, c[2], 1.0]);
  }
  while (out.length < max) out.push([0, -100, 0, 0]);
  return out;
}

// ---------------------------------------------------------------- fireworks

const BURSTS = 7, PER = 150;

/**
 * Fireworks over the roofs: each of a few launch points sends a shell up every few seconds
 * that bursts into a sphere of sparks, which fall, flicker and fade. All the motion is in the
 * vertex shader from one time value; every burst picks its own colour and drift from its count.
 */
export function buildFireworks(centre: [number, number]): Points {
  const n = BURSTS * PER;
  const burst = new Float32Array(n), dir = new Float32Array(n * 3), rnd = new Float32Array(n);
  const R = rng(1234);
  for (let i = 0; i < n; i++) {
    burst[i] = Math.floor(i / PER);
    // an even-ish sphere of directions
    const u = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    dir.set([Math.cos(a) * s, u, Math.sin(a) * s], i * 3);
    rnd[i] = R();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aBurst', new BufferAttribute(burst, 1));
  g.setAttribute('aDir', new BufferAttribute(dir, 3));
  g.setAttribute('aRnd', new BufferAttribute(rnd, 1));
  // launch points round the town, out past the walls, where the sky shows over the roofs
  const sites: number[] = [];
  for (let k = 0; k < BURSTS; k++) {
    const a = (k / BURSTS) * Math.PI * 2 + 0.3, d = 70 + (k % 3) * 22;
    sites.push(centre[0] + Math.cos(a) * d, centre[1] + Math.sin(a) * d * 1.15, 4.2 + (k * 1.37) % 2.6, (k * 0.83) % 4.2);
  }
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 400 }, uSite: { value: sites } },
    vertexShader: /* glsl */ `
      attribute float aBurst;
      attribute vec3 aDir;
      attribute float aRnd;
      uniform float uTime, uPx;
      uniform float uSite[${BURSTS * 4}];
      varying vec3 vCol;
      varying float vA;
      float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
      void main() {
        int b = int(aBurst + 0.5);
        vec2 site = vec2(uSite[b * 4], uSite[b * 4 + 1]);
        float period = uSite[b * 4 + 2], ph = uSite[b * 4 + 3];
        float tt = uTime + ph, cyc = floor(tt / period), age = tt - cyc * period;
        float seed = cyc * 7.13 + aBurst * 3.7;
        // each shell drifts off its site a little, bursts at its own height
        vec3 c = vec3(site.x + (h11(seed) - 0.5) * 40.0, 48.0 + h11(seed + 1.0) * 26.0, site.y + (h11(seed + 2.0) - 0.5) * 40.0);
        // colours: pink, gold, cyan, red, white, violet, green
        float pick = floor(h11(seed + 3.0) * 7.0);
        vec3 col = pick < 1.0 ? vec3(1.0, 0.35, 0.7) : pick < 2.0 ? vec3(1.0, 0.72, 0.25) : pick < 3.0 ? vec3(0.3, 0.9, 1.0)
          : pick < 4.0 ? vec3(1.0, 0.25, 0.18) : pick < 5.0 ? vec3(1.0, 0.95, 0.85) : pick < 6.0 ? vec3(0.7, 0.4, 1.0) : vec3(0.4, 1.0, 0.5);
        // a second colour some shells change to as they fade
        vec3 col2 = h11(seed + 4.0) > 0.5 ? vec3(1.0, 0.9, 0.6) : col;
        float rise = 1.1;
        vec3 p; float size, a;
        if (age < rise) {
          // the shell going up: a short bright trail of a few sparks, the rest hidden
          float k = age / rise;
          float lag = aRnd * 0.12;
          vec3 base = vec3(c.x, 8.0, c.z);
          p = mix(base, c, clamp(k - lag, 0.0, 1.0) * (2.0 - clamp(k - lag, 0.0, 1.0)));
          size = aRnd < 0.08 ? 1.3 - lag * 4.0 : 0.0;
          a = aRnd < 0.08 ? 0.9 : 0.0;
          col = vec3(1.0, 0.8, 0.5);
        } else {
          float t = age - rise, life = 2.4 + aRnd * 0.8;
          float speed = 15.0 + aRnd * 4.0;
          // fast out, slowing in the air, then falling
          float out = speed * (1.0 - exp(-t * 1.9)) / 1.9;
          p = c + aDir * out - vec3(0.0, 2.2 * t * t, 0.0);
          float f = clamp(1.0 - t / life, 0.0, 1.0);
          // sparks twinkle as they go
          float tw = 0.6 + 0.4 * sin(t * 30.0 + aRnd * 60.0);
          a = f * f * mix(1.0, tw, smoothstep(0.3, 1.4, t)) * (t < 0.06 ? t / 0.06 : 1.0);
          size = (1.2 + 0.6 * f);
          col = mix(col2, col, f);
          // a white flash at the very start
          col = mix(col, vec3(1.0), exp(-t * 9.0));
        }
        vCol = col; vA = a;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = a > 0.001 ? max(1.5, size * uPx / -mv.z) : 0.0;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = dot(q, q) * 4.0;
        float k = exp(-d * 3.0);
        if (k < 0.02) discard;
        gl_FragColor = vec4(vCol * k * vA * 1.6, 1.0);
      }`,
  });
  const pts = new Points(g, mat);
  pts.frustumCulled = false;
  pts.name = 'fireworks';
  pts.renderOrder = 1001; // after the sky
  const size = new Vector2();
  pts.onBeforeRender = (renderer: WebGLRenderer, _s, camera) => {
    mat.uniforms.uTime.value = performance.now() / 1000;
    renderer.getDrawingBufferSize(size);
    const fov = (camera as { fov?: number }).fov ?? 70;
    mat.uniforms.uPx.value = size.y / 2 / Math.tan((fov * Math.PI) / 360);
  };
  return pts;
}

// ---------------------------------------------------------------- petals

const PETALS = 260;

/** cherry petals drifting down off the great tree and out over the court, looping for ever */
export function buildPetals(cx: number, cz: number, base: number): Points {
  const R = rng(555);
  const home = new Float32Array(PETALS * 3), rnd = new Float32Array(PETALS * 2);
  for (let i = 0; i < PETALS; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (i < PETALS * 0.7 ? 7.5 : 13);
    home.set([cx + Math.cos(a) * r, base + 5 + R() * 5, cz + Math.sin(a) * r], i * 3);
    rnd.set([R(), R()], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(home, 3));
  g.setAttribute('aRnd', new BufferAttribute(rnd, 2));
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending, fog: true,
    uniforms: { uTime: { value: 0 }, uPx: { value: 400 }, fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
    vertexShader: /* glsl */ `
      attribute vec2 aRnd;
      uniform float uTime, uPx;
      varying float vA;
      varying float vRot;
      #include <fog_pars_vertex>
      void main() {
        float fall = 0.55 + aRnd.x * 0.35, top = position.y;
        float span = top - 0.05;
        float t = mod(uTime * fall + aRnd.y * 40.0, span);
        vec3 p = vec3(position.x, top - t, position.z);
        // flutter and a slow drift on the breeze
        p.x += sin(uTime * 1.7 + aRnd.y * 31.0) * 0.45 + t * 0.35;
        p.z += cos(uTime * 1.3 + aRnd.x * 17.0) * 0.35 + t * 0.15;
        vA = smoothstep(0.0, 0.6, t) * (1.0 - smoothstep(span - 0.4, span, t));
        vRot = uTime * (1.5 + aRnd.x * 2.0) + aRnd.y * 6.28;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(0.11 * uPx / -mvPosition.z, 0.0, 28.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying float vRot;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
        // a petal: an ellipse with a notch at one end, catching the light as it turns
        float d = (q.x * q.x) / 0.06 + (q.y * q.y) / 0.16;
        if (d > 1.0 || (q.y > 0.3 && abs(q.x) < 0.05)) discard;
        float shade = 0.75 + 0.25 * c;
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.82) * shade, vA * 0.95);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new Points(g, mat);
  pts.frustumCulled = false;
  pts.name = 'petals';
  const size = new Vector2();
  pts.onBeforeRender = (renderer: WebGLRenderer, _s, camera) => {
    mat.uniforms.uTime.value = performance.now() / 1000;
    renderer.getDrawingBufferSize(size);
    const fov = (camera as { fov?: number }).fov ?? 70;
    mat.uniforms.uPx.value = size.y / 2 / Math.tan((fov * Math.PI) / 360);
  };
  return pts;
}
