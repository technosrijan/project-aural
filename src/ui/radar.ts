import { rectOf, vh, vw, type GameRect } from '../platform/viewport';
import type { MapDef } from '../sim/mapTypes';
import { playRect, type SafeRect } from '../platform/device';

const SR: SafeRect = { left: 0, top: 0, width: 1, height: 1 };
const obs: GameRect[] = [];

type Rect = readonly [number, number, number, number];

/**
 * The minimap: a round radar in the top-left that turns with you (forward is always
 * up). The streets are drawn once into a picture; each frame only that picture is
 * turned under you and the dots are drawn on top. Redrawn at most 30 times a second.
 */
export class Radar {
  readonly el: HTMLDivElement;
  private readonly cv: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base: HTMLCanvasElement;
  private readonly x0: number;
  private readonly z0: number;
  /** picture pixels per metre */
  private readonly ppm = 4;
  private last = 0;
  private visible = true;
  /** metres from the centre to the rim */
  range = 34;

  constructor(map: MapDef) {
    this.el = document.createElement('div');
    this.el.className = 'radar';
    this.cv = document.createElement('canvas');
    this.el.appendChild(this.cv);
    const N = document.createElement('i'); N.className = 'radar-you'; this.el.appendChild(N);
    document.body.appendChild(this.el);
    this.ctx = this.cv.getContext('2d')!;

    const L = map.geom?.layout;
    const open: readonly Rect[] = L?.open ?? [];
    const a = map.arena;
    this.x0 = a.x0 - 4; this.z0 = a.z0 - 4;
    const W = (a.x1 - a.x0 + 8) * this.ppm, H = (a.z1 - a.z0 + 8) * this.ppm;
    this.base = document.createElement('canvas');
    this.base.width = Math.ceil(W); this.base.height = Math.ceil(H);
    const g = this.base.getContext('2d')!;
    const R = (r: Rect) => [(r[0] - this.x0) * this.ppm, (r[1] - this.z0) * this.ppm, (r[2] - r[0]) * this.ppm, (r[3] - r[1]) * this.ppm] as const;
    // streets: an outline pass then a fill pass, so joined rects read as one shape
    g.fillStyle = 'rgba(190, 215, 235, 0.55)';
    for (const r of open) { const [x, y, w, h] = R(r); g.fillRect(x - 3, y - 3, w + 6, h + 6); }
    g.fillStyle = 'rgba(28, 36, 48, 1)';
    for (const r of open) { const [x, y, w, h] = R(r); g.fillRect(x, y, w, h); }
    // covered passages a little darker
    g.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (const r of L?.roof ?? []) { const [x, y, w, h] = R(r); g.fillRect(x, y, w, h); }
    // landmarks (the tower, the fountain, the tram...) as solid blocks, so the map's compass shows here too
    g.fillStyle = 'rgba(120, 138, 160, 0.95)';
    for (const m of L?.landmarks ?? []) { const [x, y, w, h] = R(m.r); g.fillRect(x, y, w, h); }
    // the two sites, with their letters
    const site = (r: Rect | undefined, label: string) => {
      if (!r) return;
      const [x, y, w, h] = R(r);
      g.fillStyle = 'rgba(255, 196, 74, 0.16)'; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(255, 196, 74, 0.7)'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      g.fillStyle = 'rgba(255, 214, 120, 0.95)';
      g.font = `700 ${Math.round(this.ppm * 7)}px "Chakra Petch", system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label, x + w / 2, y + h / 2);
    };
    site(L?.siteA, 'A'); site(L?.siteB, 'B');
    // the letters are drawn with the font if it has loaded; redraw once it has
    void document.fonts?.ready.then(() => { site(L?.siteA, 'A'); site(L?.siteB, 'B'); });
    this.resize();
  }

  resize(): void {
    const px = Math.round(this.el.clientWidth * Math.min(2, window.devicePixelRatio || 1)) || 168;
    this.cv.width = this.cv.height = px;
    this.place();
  }

  /**
   * Finds a free spot for the radar inside the safe area: tries the top band first
   * (nearest its usual place), then down the left edge, skipping any spot that would
   * touch an on-screen button, the score bar, the status strip or the kill feed.
   */
  place(): void {
    const size = this.el.offsetWidth || 78;
    const s = playRect(SR), W = vw(), H = vh();
    const gap = 12;
    obs.length = 0;
    document.querySelectorAll<HTMLElement>(document.body.classList.contains('scoped') ? '.hud-btn, .m-bar, .c-feed' : '.hud-btn, .m-bar, .c-status, .c-feed').forEach((e) => {
      const r = rectOf(e);
      if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden') obs.push(r);
    });
    // how much a spot would cover of the buttons and bars (with a gap kept round them)
    const overlap = (x: number, y: number, g: number) => {
      let o = 0;
      for (const r of obs) {
        const w = Math.min(x + size, r.right + g) - Math.max(x, r.left - g), h = Math.min(y + size, r.bottom + g) - Math.max(y, r.top - g);
        if (w > 0 && h > 0) o += w * h;
      }
      return o;
    };
    // its home: top-left, just right of the stats button, inside the island's margin
    const x0 = s.left + 4, y0 = s.top + 4;
    const home = s.left + 52;
    let bx = home, by = y0;
    if (overlap(home, y0, gap) > 0) {
      // a custom layout put a button there: the nearest clear spot on the left of the top half, or failing
      // that the spot that covers the least (a tighter gap first, then any overlap at all)
      let best = Infinity;
      for (let y = y0; y <= Math.max(y0, H * 0.5 - size); y += 8) {
        for (let x = x0; x + size <= Math.max(x0 + size, W * 0.38); x += 6) {
          const d = (y - y0) * 2 + Math.abs(x - home);
          const o = overlap(x, y, gap), o2 = o > 0 ? overlap(x, y, 4) : 0;
          const score = (o > 0 ? 1e5 : 0) + (o2 > 0 ? 1e6 + o2 * 10 : 0) + d;
          if (score < best) { best = score; bx = x; by = y; }
        }
      }
    }
    const l = `${Math.round(bx)}px`, t = `${Math.round(by)}px`;
    if (this.el.style.left !== l) this.el.style.left = l;
    if (this.el.style.top !== t) this.el.style.top = t;
    // a layout that leaves it no room beside the sniper scope: it fades while scoped (style.css)
    this.el.classList.toggle('on-glass', Math.hypot(bx + size / 2 - W / 2, by + size / 2 - H / 2) - size / 2 < H * 0.455);
  }

  show(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    this.el.classList.toggle('off', !on);
  }

  /**
   * dots: x, z, kind per entry (0 ally, 1 enemy seen, 2 the charge, 3 enemy just heard)
   */
  update(now: number, x: number, z: number, yaw: number, dots: Float32Array, n: number): void {
    if (!this.visible || now - this.last < 33) return;
    this.last = now;
    const c = this.ctx, S = this.cv.width, k = S / 2 / this.range;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = 'rgba(8, 12, 18, 0.72)'; c.fillRect(0, 0, S, S);
    c.translate(S / 2, S / 2);
    c.rotate(yaw);
    c.scale(k / this.ppm, k / this.ppm);
    c.drawImage(this.base, -(x - this.x0) * this.ppm, -(z - this.z0) * this.ppm);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // dots in radar space: turned with the map, but drawn upright
    const cs = Math.cos(yaw), sn = Math.sin(yaw), r = Math.max(2.5, S * 0.035);
    for (let i = 0; i < n; i++) {
      const dx = dots[i * 3] - x, dz = dots[i * 3 + 1] - z, kind = dots[i * 3 + 2];
      let px = (dx * cs - dz * sn) * k, py = (dx * sn + dz * cs) * k;
      const d = Math.hypot(px, py), lim = S / 2 - r - 1;
      // teammates and the charge stay on the rim when out of range
      if (d > lim) { if (kind === 1 || kind === 3) continue; px *= lim / d; py *= lim / d; }
      px += S / 2; py += S / 2;
      c.beginPath();
      if (kind === 2) {
        c.fillStyle = '#ffb03a';
        c.rect(px - r, py - r * 0.7, r * 2, r * 1.4);
      } else {
        c.fillStyle = kind === 0 ? '#3fe0c8' : kind === 1 ? '#ff4d5a' : 'rgba(255, 77, 90, 0.45)';
        c.arc(px, py, r, 0, Math.PI * 2);
      }
      c.fill();
      c.lineWidth = Math.max(1, S * 0.008); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.stroke();
    }
    c.restore();
  }
}
