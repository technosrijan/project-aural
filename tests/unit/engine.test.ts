import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from '../../src/gpu/engine';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); (globalThis as any).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }; });
const open = (build = 'a') => new Engine(build, true);
const chip = (more: object = {}) => ({ requestAdapter: async () => ({ limits: { maxTextureDimension2D: 16384 }, requestDevice: async () => ({ destroy() {} }), ...more }) });

describe('which engine a phone draws with', () => {
  it('WebGPU where there is one, WebGL where there is none', async () => {
    expect(open().wanted).toBe(true); expect(new Engine('a', false).wanted).toBe(false);
    const e = open(); expect(!!(await e.ask(chip()))).toBe(true); expect(e.why).toBe('');
  });
  it('a browser that has the word but no chip, or only pretends one, gets WebGL', async () => {
    for (const [nav, why] of [[{ requestAdapter: async () => null }, 'no WebGPU chip'], [chip({ isFallbackAdapter: true }), 'without a chip'], [chip({ limits: { maxTextureDimension2D: 2048 } }), 'too small'], [{ requestAdapter: () => new Promise(() => {}) }, 'answer']] as const) {
      const e = open(); expect(await e.ask(nav, 20)).toBe(null); expect(e.why).toContain(why);
    }
  });
  it('a start that took the page down: WebGL once, then one more try, then WebGL for this version', () => {
    open().starting(); // (and the page is gone)
    expect(open().wanted).toBe(false);
    const third = open(); expect(third.wanted).toBe(true); third.starting();
    expect(open().wanted).toBe(false); expect(open().wanted).toBe(false); expect(open().given).toBe(true);
    expect(open('b').wanted).toBe(true);
  });
  it('a page that goes down while it draws may try again once; one that is put away in order counts for nothing', () => {
    let e = open(); e.starting(); e.drawing(1000); e = open(); expect(e.wanted).toBe(true); e.starting(); e.drawing(1000); expect(open().wanted).toBe(false);
    e = open('b'); e.starting(); e.put(true, 2000, false); expect(open('b').wanted).toBe(true); expect(open('b').given).toBe(false);
    for (let i = 0; i < 4; i++) { e = open('b'); e.starting(); e.drawing(1000); e.put(true, 5000, true); e.put(false, 9000, true); e.put(true, 9500, true); } expect(open('b').wanted).toBe(true);
  });
  it('a minute of good drawing makes up for what went wrong before', () => {
    let e = open(); e.failed('x'); e = open(); expect(e.wanted).toBe(true); e.starting(); e.drawing(1000); e.put(true, 70_000, true);
    e = open(); e.failed('y'); expect(open().wanted).toBe(true);
  });
  it('the player can always ask for it again', () => { let e = open(); e.failed('x'); e = open(); e.failed('y'); e = open(); expect(e.wanted).toBe(false); e.again(); expect(e.wanted).toBe(true); expect(open().wanted).toBe(true); });
  it('an older version’s note, or a damaged one, is no reason', () => { kept.set('aural:webgpu', '1'); expect(open().wanted).toBe(true); kept.set('aural:webgpu', '{'); expect(open().wanted).toBe(true); });
});
