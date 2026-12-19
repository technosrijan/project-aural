import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, SRGBColorSpace,
} from 'three';
import type { SignPlate } from '../world/signs';

/**
 * The callout signs as one mesh with one canvas texture: one draw call for every
 * place name on the map. Each plate is a thin slab: the name on its face, its
 * edge colour round the sides.
 */
export interface SignStyle { bg: number; fg: number; edge: number }

const PX = 96; // pixels per plate height
const PAD = 6;

const hex = (c: number) => `#${new Color(c).getHexString()}`;

export function buildSignMesh(plates: readonly SignPlate[], style: SignStyle, anisotropy = 4): Mesh | null {
  if (!plates.length || typeof document === 'undefined') return null;
  const W = 1024;
  // shelf-pack the plates into the canvas; a small square of edge colour sits top left for the slab sides
  const slots: { x: number; y: number; w: number }[] = [];
  let x = 16 + PAD, y = 0, rowH = PX;
  for (const p of plates) {
    const w = Math.min(W - 2 * PAD, Math.round((p.w / p.h) * PX));
    if (x + w + PAD > W) { x = PAD; y += rowH + PAD; }
    slots.push({ x, y, w });
    x += w + PAD;
  }
  const H = 1 << Math.ceil(Math.log2(y + rowH + PAD));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const paint = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = hex(style.edge); ctx.fillRect(0, 0, 16, 16);
    plates.forEach((p, i) => {
      const s = slots[i];
      const r = 10;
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
    const u0 = s.x / W, u1 = (s.x + s.w) / W, v0 = 1 - (s.y + PX) / H, v1 = 1 - s.y / H;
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
  const mesh = new Mesh(g, new MeshLambertMaterial({ map: tex, side: DoubleSide }));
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
