import { describe, it, expect } from 'vitest';
import { PRESETS, CONTROL_IDS } from '../../src/hud/presets';
import { sanitizeLayout } from '../../src/config/tuning';

// iPhone 15 landscape safe area: 734 x 372 CSS px at 60.4 px/cm
const W = 734 / 60.4, H = 372 / 60.4;

describe('layout presets', () => {
  for (const p of PRESETS) {
    it(`${p.name}: has every control, nothing overlaps, everything on screen`, () => {
      expect(Object.keys(p.items).sort()).toEqual([...CONTROL_IDS].sort());
      const shown = Object.entries(p.items).filter(([, it]) => it.visible)
        .map(([id, it]) => ({ id, x: it.x * W, y: it.y * H, r: it.size / 2 }));
      for (const c of shown) {
        if (c.id === 'settings' || c.id === 'debug') continue; // corner buttons may tuck into the edge
        expect(c.x - c.r, `${c.id} left edge`).toBeGreaterThan(-0.05);
        expect(c.x + c.r, `${c.id} right edge`).toBeLessThan(W + 0.05);
        expect(c.y - c.r, `${c.id} top edge`).toBeGreaterThan(-0.05);
        expect(c.y + c.r, `${c.id} bottom edge`).toBeLessThan(H + 0.05);
      }
      for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
        const a = shown[i], b = shown[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} vs ${b.id}`).toBeGreaterThanOrEqual((a.r + b.r) * 0.97);
      }
    });
  }
  it('4-finger is the default and shows the left fire button', () => {
    expect(PRESETS[0].id).toBe('4f');
    expect(PRESETS[0].items.fireLeft.visible).toBe(true);
  });
});

describe('sanitizeLayout', () => {
  it('clamps bad values and fills missing controls', () => {
    const l = sanitizeLayout({ items: { fire: { x: 5, y: -1, size: 99, visible: false, opacity: 0 } }, scale: 9, opacity: 'x' })!;
    expect(l.items.fire).toEqual({ x: 1, y: 0, size: 5, visible: false, opacity: 0.1 });
    expect(l.items.jump.size).toBeGreaterThan(0);
    expect(l.scale).toBe(1.8);
    expect(l.joystickMode).toBe('floating');
  });
  it('rejects junk', () => {
    expect(sanitizeLayout(null)).toBeNull();
    expect(sanitizeLayout({ nope: 1 })).toBeNull();
  });
});
