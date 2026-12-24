import { describe, expect, it } from 'vitest';
import { paintShop } from '../../src/render/signMesh';
import { letters } from '../../src/world/signs';

describe('shop signs in the town\'s own writing', () => {
  it('draw Hindi as whole words, so vowel signs join their letters', () => {
    const drawn: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k === 'fillText' ? (s: string) => { drawn.push(s); } : k === 'measureText' ? (s: string) => ({ width: s.length * 10 }) : k in t ? t[k] : () => undefined),
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    paintShop(ctx, { text: 'JUTTIS', own: 'जूतियाँ', bg: 0xb3283a, fg: 0xffe9c8 }, 0, 0, 400, 80);
    expect(drawn).toContain('जूतियाँ');
    expect(drawn.join('')).toBe('जूतियाँJUTTIS');
  });
  it('count letters, not the marks on them', () => { expect(letters('मिठाई')).toBe(3); expect(letters('ラーメン')).toBe(4); });
});
