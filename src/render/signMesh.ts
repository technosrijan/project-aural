import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, SRGBColorSpace,
} from 'three';
import { boardAspect, letters, type SignLook, type SignPlate } from '../world/signs';
import { drawIcon } from './signIcons';

/**
 * Every sign on the map as one mesh with one canvas texture, so one draw call: the callout plates in the
 * map's own colours, and the shops' signs, each with its picture. Each is a thin slab, painted on its
 * face, its edge colour round the sides. The same sign is painted once however often it hangs.
 */
export interface SignStyle { bg: number; fg: number; edge: number }

const PX = 96; // pixels per plate height
const PAD = 6;

const hex = (c: number) => `#${new Color(c).getHexString()}`;

/** glow: how much the shop signs light themselves (evening maps) */
export function buildSignMesh(plates: readonly SignPlate[], style: SignStyle, anisotropy = 4, glow = 0): Mesh | null {
  if (!plates.length || typeof document === 'undefined') return null;
  const W = 2048;
  // shelf-pack the pictures into the canvas, tallest first; a small square of edge colour sits top left for the slab sides
  interface Slot { p: SignPlate; x: number; y: number; w: number; h: number }
  const byKey = new Map<string, Slot>();
  const slots = plates.map((p) => {
    const l = p.look, ratio = l?.poster ? [1, 1.5, 2.4, 3.4].reduce((a, c) => (Math.abs(c - p.w / p.h) < Math.abs(a - p.w / p.h) ? c : a)) : l?.square ? 1 : l ? boardAspect(l) : p.w / p.h;
    const key = `${p.text}|${l ? `${l.icon}${l.bg}${l.square ? 's' : l.poster ? 'p' : ''}` : 'callout'}|${ratio.toFixed(2)}`;
    let s = byKey.get(key);
    if (!s) { const h = l?.poster ? 208 : l?.square ? 176 : PX; byKey.set(key, s = { p, x: 0, y: 0, w: Math.min(W - 2 * PAD, Math.round(ratio * h)), h }); }
    return s;
  });
  const all = [...byKey.values()].sort((a, c) => c.h - a.h || c.w - a.w);
  let x = 16 + PAD, y = 0, rowH = all[0].h;
  for (const s of all) {
    if (x + s.w + PAD > W) { x = PAD; y += rowH + PAD; rowH = s.h; }
    s.x = x; s.y = y; x += s.w + PAD;
  }
  const H = Math.ceil((y + rowH + PAD) / 128) * 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const paint = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = hex(style.edge); ctx.fillRect(0, 0, 16, 16);
    all.forEach((s) => {
      const p = s.p, r = 10;
      if (p.look) { paintShop(ctx, p.look, s.x, s.y, s.w, s.h); return; }
      ctx.fillStyle = hex(style.edge);
      roundRect(ctx, s.x, s.y, s.w, PX, r); ctx.fill();
      ctx.fillStyle = hex(style.bg);
      roundRect(ctx, s.x + 5, s.y + 5, s.w - 10, PX - 10, r - 4); ctx.fill();
      // a thin inner line, like an enamel plate
      ctx.strokeStyle = hex(style.fg); ctx.globalAlpha = 0.35; ctx.lineWidth = 2;
      roundRect(ctx, s.x + 11, s.y + 11, s.w - 22, PX - 22, r - 6); ctx.stroke();
      ctx.globalAlpha = 1;
      // the name; arrows are drawn as solid triangles so they never depend on the font
      ctx.fillStyle = hex(style.fg);
      ctx.font = `700 ${Math.round(PX * 0.52)}px "Chakra Petch", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      const parts = [...p.text];
      const arrows = new Set(['◀', '▶', '▲', '▼']);
      const aw = PX * 0.36, gap = PX * 0.12;
      const widths = parts.map((ch) => (arrows.has(ch) ? aw : ctx.measureText(ch).width + PX * 0.03));
      const total = widths.reduce((a, b) => a + b, 0);
      let cx = s.x + (s.w - total) / 2;
      const cy = s.y + PX / 2 + 1;
      parts.forEach((ch, k) => {
        if (arrows.has(ch)) {
          const t = aw - gap, h2 = aw * 0.42;
          ctx.beginPath();
          if (ch === '◀') { ctx.moveTo(cx + gap / 2, cy); ctx.lineTo(cx + t, cy - h2); ctx.lineTo(cx + t, cy + h2); }
          else if (ch === '▶') { ctx.moveTo(cx + t, cy); ctx.lineTo(cx + gap / 2, cy - h2); ctx.lineTo(cx + gap / 2, cy + h2); }
          else if (ch === '▲') { ctx.moveTo(cx + aw / 2, cy - h2); ctx.lineTo(cx + gap / 2, cy + h2); ctx.lineTo(cx + t, cy + h2); }
          else { ctx.moveTo(cx + aw / 2, cy + h2); ctx.lineTo(cx + gap / 2, cy - h2); ctx.lineTo(cx + t, cy - h2); }
          ctx.closePath(); ctx.fill();
        } else ctx.fillText(ch, cx, cy);
        cx += widths[k];
      });
    });
  };
  paint();
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  // the font arrives a moment after start: paint again once it has
  void document.fonts?.load(`700 ${Math.round(PX * 0.52)}px "Chakra Petch"`).then(() => { paint(); tex.needsUpdate = true; }).catch(() => {});

  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], u: number[][]) => {
    const base = pos.length / 3;
    for (const [i, p] of [a, b, c, d].entries()) { pos.push(...p); nor.push(...n); uv.push(u[i][0], u[i][1]); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const edgeUv = [[4 / W, 1 - 4 / H], [12 / W, 1 - 4 / H], [12 / W, 1 - 12 / H], [4 / W, 1 - 12 / H]];
  plates.forEach((p, i) => {
    const s = slots[i];
    // t runs to the right as you look at the plate
    const tx = p.nz, tz = -p.nx, hw = p.w / 2, hh = p.h / 2, th = 0.04;
    const P = (u: number, v: number, d: number) => [p.x + tx * u + p.nx * d, p.y + v, p.z + tz * u + p.nz * d];
    const u0 = s.x / W, u1 = (s.x + s.w) / W, v0 = 1 - (s.y + s.h) / H, v1 = 1 - s.y / H;
    quad(P(-hw, -hh, 0), P(hw, -hh, 0), P(hw, hh, 0), P(-hw, hh, 0), [p.nx, 0, p.nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    // slab sides
    quad(P(hw, -hh, 0), P(hw, -hh, -th), P(hw, hh, -th), P(hw, hh, 0), [tx, 0, tz], edgeUv);
    quad(P(-hw, -hh, -th), P(-hw, -hh, 0), P(-hw, hh, 0), P(-hw, hh, -th), [-tx, 0, -tz], edgeUv);
    quad(P(-hw, hh, 0), P(hw, hh, 0), P(hw, hh, -th), P(-hw, hh, -th), [0, 1, 0], edgeUv);
    quad(P(-hw, -hh, -th), P(hw, -hh, -th), P(hw, -hh, 0), P(-hw, -hh, 0), [0, -1, 0], edgeUv);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new Mesh(g, new MeshLambertMaterial({ map: tex, side: DoubleSide, emissive: new Color(glow, glow, glow), emissiveMap: glow ? tex : null }));
  mesh.matrixAutoUpdate = false;
  mesh.name = 'signs';
  return mesh;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const FONT = '"Chakra Petch", system-ui, sans-serif';
/** scripts whose letters join up or carry marks (Devanagari and its neighbours): only ever drawn as whole words */
const JOINED = /[\u0900-\u0dff]/;
/** words spread to fit a width: as big as they go up to a size, letters set a little apart (but never letters that join) */
function words(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, size: number): void {
  const sp = 0.05;
  ctx.font = `700 ${Math.round(size)}px ${FONT}`; ctx.textBaseline = 'middle';
  const ch = JOINED.test(text) ? [text] : [...text], width = () => ch.reduce((a, c) => a + ctx.measureText(c).width, 0) + sp * size * (ch.length - 1);
  let tw = width();
  if (tw > w) { size *= w / tw; ctx.font = `700 ${size.toFixed(1)}px ${FONT}`; tw = width(); }
  let x = cx - tw / 2;
  for (const c of ch) { ctx.fillText(c, x, cy); x += ctx.measureText(c).width + sp * size; }
}

/** one shop sign: a name board, a square hanging sign, or a poster */
export function paintShop(ctx: CanvasRenderingContext2D, l: SignLook, x: number, y: number, w: number, h: number): void {
  const bg = hex(l.bg), fg = hex(l.fg), dark = `#${new Color(l.bg).multiplyScalar(0.55).getHexString()}`, light = `#${new Color(l.bg).lerp(new Color(l.fg), 0.22).getHexString()}`;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.clip();
  ctx.fillStyle = dark; ctx.fillRect(x, y, w, h);
  if (l.poster) {
    // a flat, bold print: a low sun of rings behind the picture, the name along the foot
    ctx.fillStyle = bg; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
    const tall = w < h * 1.4, cx = tall ? x + w / 2 : x + h * 0.62, cy = y + h * (tall ? 0.42 : 0.46);
    for (const [r, c] of [[0.86, light], [0.62, bg], [0.5, light]] as const) { ctx.beginPath(); ctx.arc(cx, cy, h * r, 0, Math.PI * 2); ctx.fillStyle = c; ctx.save(); ctx.globalAlpha = 0.75; ctx.fill(); ctx.restore(); }
    ctx.fillStyle = dark; ctx.fillRect(x + 6, y + h * (tall ? 0.8 : 0.9), w - 12, h * (tall ? 0.2 : 0.1) - 6);
    drawIcon(ctx, l.icon ?? '', cx, cy, h * (tall ? 0.28 : 0.34), fg, bg);
    ctx.fillStyle = fg;
    if (tall) words(ctx, l.text, cx, y + h * 0.885, w - 36, h * 0.13);
    const tx0 = cx + h * 0.46, parts = l.text.split(' '), tw = x + w - 20 - tx0;
    if (!tall) parts.forEach((t, i) => words(ctx, t, tx0 + tw / 2, y + h * (0.46 + (i - (parts.length - 1) / 2) * 0.32), tw, h * 0.32));
  } else if (l.square) {
    ctx.fillStyle = bg; ctx.fillRect(x + 7, y + 7, w - 14, h - 14);
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.6; ctx.lineWidth = 3; ctx.strokeRect(x + 14, y + 14, w - 28, h - 28); ctx.globalAlpha = 1;
    drawIcon(ctx, l.icon ?? '', x + w / 2, y + h * 0.42, h * 0.25, fg, bg);
    ctx.fillStyle = fg; words(ctx, l.text, x + w / 2, y + h * 0.81, w - 40, h * 0.17);
  } else {
    ctx.fillStyle = bg; ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = light; ctx.fillRect(x + 5, y + 5, w - 10, 3);
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.45; ctx.lineWidth = 2; ctx.strokeRect(x + 11, y + 11, w - 22, h - 22); ctx.globalAlpha = 1;
    const ix = l.icon ? h * 0.95 : 0;
    if (l.icon) drawIcon(ctx, l.icon, x + h * 0.66, y + h / 2, h * 0.31, fg, bg);
    ctx.fillStyle = fg;
    const ow = l.own ? h * (letters(l.own) * 0.78 + 0.15) : 0;
    if (l.own) words(ctx, l.own, x + ix + ow / 2 + h * 0.08, y + h / 2 + 2, ow - h * 0.1, h * (JOINED.test(l.own) ? 0.52 : 0.6));
    words(ctx, l.text, x + ix + ow + (w - ix - ow) / 2 + (l.icon ? h * 0.04 : 0) - (ow ? h * 0.06 : 0), y + h / 2 + 2, w - ix - ow - h * 0.5, h * 0.58);
  }
  ctx.restore();
}
