import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/**
 * Surface detail for the world, drawn once at load on a canvas and packed into
 * one texture array (one bind, any layer per pixel). Every layer is a light,
 * mostly neutral detail map that the shader multiplies by a material tint, so a
 * single "blocks" layer can be sandstone, plaster or painted concrete.
 * All original procedural art; no image files.
 */
export const enum Layer {
  Pavers = 0,
  Blocks = 1,
  Crate = 2,
  Metal = 3,
  Concrete = 4,
  Tiles = 5,
  Facade = 6,
  Roof = 7,
}
export const LAYERS = 8;
const S = 256;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function noise(g: CanvasRenderingContext2D, amount: number, seed: number) {
  const img = g.getImageData(0, 0, S, S), d = img.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
}

/** soft blotches: big low-frequency variation so large surfaces don't look flat */
function blotches(g: CanvasRenderingContext2D, n: number, dark: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, rad = 20 + r() * 60;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      const a = (r() * 0.5 + 0.5) * dark;
      grd.addColorStop(0, `rgba(60,45,30,${a})`);
      grd.addColorStop(1, 'rgba(60,45,30,0)');
      g.fillStyle = grd;
      g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
}

function base(g: CanvasRenderingContext2D, v: number) {
  g.fillStyle = `rgb(${v},${v},${v})`;
  g.fillRect(0, 0, S, S);
}

const draw: Array<(g: CanvasRenderingContext2D) => void> = [
  // pavers: 2 m tile = four 1 m slabs in a running bond, with grout
  (g) => {
    base(g, 236); blotches(g, 10, 0.08, 1);
    const r = rng(2);
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? S / 4 : 0;
      for (let col = -1; col < 3; col++) {
        const x = col * S / 2 + off, y = row * S / 4;
        const v = 222 + r() * 30;
        g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.55)`;
        g.fillRect(x + 3, y + 3, S / 2 - 6, S / 4 - 6);
      }
      g.fillStyle = 'rgba(70,60,50,0.55)';
      g.fillRect(0, row * S / 4, S, 3);
      for (let col = -1; col < 3; col++) g.fillRect(col * S / 2 + off, row * S / 4, 3, S / 4);
    }
    noise(g, 18, 3);
  },
  // blocks: sandstone courses 0.5 m tall, 1 m long, staggered
  (g) => {
    base(g, 238); blotches(g, 8, 0.07, 4);
    const r = rng(5);
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? S / 4 : 0;
      for (let col = -1; col < 3; col++) {
        const x = col * S / 2 + off, y = row * S / 4, v = 228 + r() * 24;
        g.fillStyle = `rgba(${v},${v - 3},${v - 8},0.6)`;
        g.fillRect(x + 2, y + 2, S / 2 - 4, S / 4 - 4);
        // a lighter top edge, darker bottom edge: reads as chiselled
        g.fillStyle = 'rgba(255,250,240,0.25)'; g.fillRect(x + 2, y + 2, S / 2 - 4, 3);
        g.fillStyle = 'rgba(80,60,40,0.18)'; g.fillRect(x + 2, y + S / 4 - 5, S / 2 - 4, 3);
      }
      g.fillStyle = 'rgba(90,75,60,0.5)';
      g.fillRect(0, row * S / 4, S, 2);
      for (let col = -1; col < 3; col++) g.fillRect(col * S / 2 + off, row * S / 4, 2, S / 4);
    }
    noise(g, 16, 6);
  },
  // crate: frame, planks and a diagonal brace, mapped once per face
  (g) => {
    base(g, 215);
    const r = rng(7);
    for (let i = 0; i < 6; i++) {
      const v = 195 + r() * 40;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, i * S / 6, S, S / 6 - 2);
      g.fillStyle = 'rgba(60,40,20,0.12)';
      for (let k = 0; k < 6; k++) g.fillRect(r() * S, i * S / 6 + r() * (S / 6), 30 + r() * 60, 1);
    }
    g.strokeStyle = 'rgb(150,150,150)';
    g.lineWidth = 22;
    g.strokeRect(11, 11, S - 22, S - 22);
    g.beginPath(); g.moveTo(16, S - 16); g.lineTo(S - 16, 16); g.stroke();
    g.strokeStyle = 'rgba(40,25,10,0.5)'; g.lineWidth = 2;
    g.strokeRect(22, 22, S - 44, S - 44); g.strokeRect(1, 1, S - 2, S - 2);
    g.fillStyle = 'rgba(30,30,30,0.6)';
    for (const [x, y] of [[11, 11], [S - 11, 11], [11, S - 11], [S - 11, S - 11]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    noise(g, 14, 8);
  },
  // metal: panels with seams and rivets, a little brushed noise
  (g) => {
    base(g, 200);
    for (let i = 0; i < S; i += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + ((i * 7) % 5) * 0.01})`; g.fillRect(0, i, S, 1); }
    g.fillStyle = 'rgba(30,30,35,0.5)';
    g.fillRect(0, 0, S, 3); g.fillRect(0, S / 2, S, 3); g.fillRect(0, 0, 3, S); g.fillRect(S / 2, 0, 3, S);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = 12; x < S; x += S / 4) for (const y of [10, S / 2 + 10]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    noise(g, 12, 9);
  },
  // concrete / smooth stone: soft blotches, fine grain, form-tie dots
  (g) => {
    base(g, 236); blotches(g, 14, 0.07, 10); noise(g, 14, 11);
    g.fillStyle = 'rgba(80,70,60,0.18)';
    g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  },
  // tiles: small square tiles, 8 per tile (25 cm)
  (g) => {
    base(g, 220);
    const r = rng(12), n = 8, t = S / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 225 + r() * 28;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x * t + 1.5, y * t + 1.5, t - 3, t - 3);
    }
    noise(g, 10, 13);
  },
  // facade: plaster with a window every 2 m, lit or dark
  (g) => {
    base(g, 232); blotches(g, 6, 0.06, 14);
    g.fillStyle = 'rgb(70,82,96)'; g.fillRect(S * 0.3, S * 0.25, S * 0.4, S * 0.45);
    g.fillStyle = 'rgba(180,200,215,0.35)'; g.fillRect(S * 0.3, S * 0.25, S * 0.4, S * 0.12);
    g.fillStyle = 'rgb(200,190,170)'; g.fillRect(S * 0.27, S * 0.7, S * 0.46, S * 0.05);
    g.fillStyle = 'rgb(120,110,100)'; g.fillRect(S * 0.495, S * 0.25, S * 0.01, S * 0.45);
    noise(g, 12, 15);
  },
  // roof: clay tile rows
  (g) => {
    base(g, 225);
    for (let y = 0; y < S; y += S / 8) {
      g.fillStyle = 'rgba(70,40,30,0.35)'; g.fillRect(0, y, S, 4);
      for (let x = (y / (S / 8)) % 2 ? 0 : S / 16; x < S; x += S / 8) { g.fillStyle = 'rgba(70,40,30,0.25)'; g.fillRect(x, y, 3, S / 8); }
    }
    noise(g, 16, 16);
  },
];

export function makeWorldTextures(maxAnisotropy: number): DataArrayTexture {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const data = new Uint8Array(S * S * 4 * LAYERS);
  for (let i = 0; i < LAYERS; i++) {
    g.clearRect(0, 0, S, S);
    draw[i](g);
    const px = g.getImageData(0, 0, S, S).data;
    // canvas rows run top-down, texture rows bottom-up: flip so 'up' in the art is +v
    for (let y = 0; y < S; y++) data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), (i * S + y) * S * 4);
  }
  const t = new DataArrayTexture(data, S, S, LAYERS);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, maxAnisotropy);
  t.needsUpdate = true;
  return t;
}
