import { HUD_DEFAULTS, mergeKnown, saveTuningSoon, type HudItem, type Tuning } from '../config/tuning';
import { pxPerCm, safeRect, type SafeRect } from '../platform/device';
import type { HudLike } from '../input/controls';

const LABELS: Record<string, string> = {
  fire: 'FIRE', fireLeft: 'FIRE', jump: 'JUMP', ads: 'AIM', walk: 'WALK', settings: '⚙', debug: 'ƒ',
};

interface Drag { id: string; mode: 'move' | 'size'; startX: number; startY: number; ox: number; oy: number; osize: number; }

/**
 * On-screen buttons, positioned inside the safe area and sized in centimetres.
 * The edit mode lets the player drag any button and resize it by its corner dot;
 * changes save to local storage through the tuning object.
 */
export class Hud implements HudLike {
  editing = false;
  private readonly root: HTMLDivElement;
  private readonly els = new Map<string, HTMLDivElement>();
  private readonly rect: SafeRect = { left: 0, top: 0, width: 1, height: 1 };
  private readonly drags = new Map<number, Drag>();
  private readonly editBar: HTMLDivElement;
  /** cached centre + radius (CSS px) of every visible button, for hit tests */
  private readonly hits: { id: string; x: number; y: number; r: number }[] = [];

  constructor(private readonly tuning: Tuning) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    document.body.appendChild(this.root);
    for (const id of Object.keys(HUD_DEFAULTS)) {
      const el = document.createElement('div');
      el.className = 'hud-btn hud-' + id;
      el.dataset.id = id;
      el.textContent = LABELS[id] ?? id;
      const handle = document.createElement('div');
      handle.className = 'hud-handle';
      el.appendChild(handle);
      this.root.appendChild(el);
      this.els.set(id, el);
    }
    this.editBar = document.createElement('div');
    this.editBar.className = 'hud-editbar';
    this.editBar.innerHTML = '<span>Drag a button to move it. Drag its corner dot to resize.</span>' +
      '<button data-a="reset">Reset layout</button><button data-a="done">Done</button>';
    this.editBar.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).dataset.a;
      if (a === 'done') this.setEditing(false);
      if (a === 'reset') {
        mergeKnown(this.tuning.hud, structuredClone(HUD_DEFAULTS));
        this.tuning.hud.fireLeft.visible = this.tuning.fire.leftFireButton;
        saveTuningSoon(this.tuning);
        this.layout();
      }
    });
    document.body.appendChild(this.editBar);
    this.layout();
  }

  setEditing(on: boolean): void {
    this.editing = on;
    document.body.classList.toggle('hud-editing', on);
    this.drags.clear();
    this.layout();
  }

  /** Recomputes every button's position. Call after resize, rotation or a tuning change. */
  layout(): void {
    safeRect(this.rect);
    const ppc = pxPerCm(this.tuning);
    this.tuning.hud.fireLeft.visible = this.tuning.fire.leftFireButton;
    this.hits.length = 0;
    for (const [id, el] of this.els) {
      const it: HudItem = this.tuning.hud[id] ?? HUD_DEFAULTS[id];
      const d = it.size * ppc;
      const cx = this.rect.left + it.x * this.rect.width, cy = this.rect.top + it.y * this.rect.height;
      el.style.width = el.style.height = d + 'px';
      el.style.fontSize = Math.max(9, d * 0.2) + 'px';
      el.style.transform = `translate(${cx - d / 2}px, ${cy - d / 2}px)`;
      const show = it.visible;
      el.style.display = show ? 'flex' : 'none';
      // a slightly larger touch target than the drawn circle
      if (show) this.hits.push({ id, x: cx, y: cy, r: (d / 2) * 1.15 });
    }
  }

  hitTest(x: number, y: number): string | null {
    let best: string | null = null, bestD = Infinity;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d <= h.r && d < bestD) { best = h.id; bestD = d; }
    }
    return best;
  }

  setPressed(id: string, on: boolean): void { this.els.get(id)?.classList.toggle('pressed', on); }
  setToggled(id: string, on: boolean): void { this.els.get(id)?.classList.toggle('on', on); }

  editDown(pointerId: number, x: number, y: number): void {
    // resize handle first: it sits on the lower-right edge of the circle
    const ppc = pxPerCm(this.tuning);
    for (const h of this.hits) {
      const hx = h.x + (h.r / 1.15) * 0.7071, hy = h.y + (h.r / 1.15) * 0.7071;
      if (Math.hypot(x - hx, y - hy) < 0.45 * ppc) {
        const it = this.tuning.hud[h.id];
        this.drags.set(pointerId, { id: h.id, mode: 'size', startX: x, startY: y, ox: it.x, oy: it.y, osize: it.size });
        return;
      }
    }
    const id = this.hitTest(x, y);
    if (!id) return;
    const it = this.tuning.hud[id];
    this.drags.set(pointerId, { id, mode: 'move', startX: x, startY: y, ox: it.x, oy: it.y, osize: it.size });
  }

  editMove(pointerId: number, x: number, y: number): void {
    const d = this.drags.get(pointerId);
    if (!d) return;
    const it = this.tuning.hud[d.id];
    if (d.mode === 'move') {
      it.x = Math.min(1, Math.max(0, d.ox + (x - d.startX) / this.rect.width));
      it.y = Math.min(1, Math.max(0, d.oy + (y - d.startY) / this.rect.height));
    } else {
      const ppc = pxPerCm(this.tuning);
      const grow = ((x - d.startX) + (y - d.startY)) / Math.SQRT2 / ppc * 2;
      it.size = Math.min(3, Math.max(0.5, d.osize + grow));
    }
    this.layout();
    saveTuningSoon(this.tuning);
  }

  editUp(pointerId: number): void { this.drags.delete(pointerId); }
}
