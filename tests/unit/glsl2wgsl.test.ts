import { describe, expect, it } from 'vitest';
import { translate } from '../../src/gpu/glsl2wgsl';

const V = '#version 300 es\n#define varying out\n#define attribute in\nattribute vec3 position; attribute float aMat; uniform mat4 m; varying vec2 vUv; flat varying int vMat; varying vec3 vUnread;\nvoid main() { vUv = position.xy; vMat = int(aMat + 0.5) & 31; vUnread = position; gl_Position = m * vec4(position, 1.0); }';
const F = (body: string, top = '') => `#version 300 es\n#define varying in\nprecision highp float;\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nvarying vec2 vUv; flat varying int vMat; varying vec3 vUnread;\n${top}\nvoid main() { ${body} }`;
const frag = (body: string, top = '') => translate(V, F(body, top)).fragment.replace(/\s+/g, ' ');

describe('the game’s shaders in WebGPU’s language', () => {
  it('both halves share their numbers, and what nobody reads is left out', () => {
    const w = translate(V, F('gl_FragColor = vec4(k[vMat] * c, 1.0);', 'uniform float k[8]; uniform vec3 c; uniform vec3 unused; float never(float x) { return x; }'));
    expect(w.uniforms.map((u) => [u.name, u.type, u.count, u.offset])).toEqual([['m', 'mat4', 0, 0], ['k', 'float', 8, 64], ['c', 'vec3', 0, 192], ['xView', 'vec4', 0, 208]]);
    expect(w.size).toBe(224); expect(w.attributes).toEqual([{ name: 'position', type: 'vec3', location: 0 }, { name: 'aMat', type: 'float', location: 1 }]);
    expect(w.fragment).toContain('U.k_[vMat_].x'); expect(w.fragment).toContain('@location(0) @interpolate(flat) i_vMat: i32'); expect(w.vertex + w.fragment).not.toContain('never'); expect(w.vertex).not.toContain('o.vUnread_');
    // depth runs from 0 here, and from -1 in WebGL
    expect(w.vertex).toContain('(gl_Position.z + gl_Position.w) * 0.5f');
  });
  it('lines that start with #, and words that stand for others', () => {
    const top = '#define PART 2\n#define SQ(a) ((a)*(a))\n#if PART == 1 || defined( NOPE )\nfloat f() { return 1.0; }\n#elif PART < 3 && !defined(NOPE)\nfloat f() { return SQ(vUv.x + 2.0); }\n#else\nbroken here\n#endif';
    expect(frag('gl_FragColor = vec4(f());', top)).toContain('return ((vUv_.x + 2.0f) * (vUv_.x + 2.0f));');
  });
  it('parts of a colour, choices that cost something, and what a function hands back', () => {
    const s = frag('vec4 t = vec4(0.0); t.rgb = vUv.xyx * 2.0; t.a += 1.0; float d = vMat > 1 ? far(vUv.x) : 0.0; float e = vMat > 2 ? 1.0 : 2.0; add(t.rgb, d); gl_FragColor = t * e;', 'float far(float x) { x *= 2.0; return x; } void add(inout vec3 c, float x) { c += x; }');
    expect(s).toContain('t_.x = t0.x; t_.y = t0.y; t_.z = t0.z;'); expect(s).toContain('t_.w = (t_.w + 1.0f);');
    expect(s).toMatch(/if \(\(vMat_ > 1i\)\) \{ t1 = far_\(vUv_\.x\); \} else \{ t1 = 0\.0f; \}/); expect(s).toContain('select(2.0f, 1.0f, (vMat_ > 2i))');
    expect(s).toContain('var t2: vec3f = t_.xyz; add_(&t2, d_);'); expect(s).toContain('fn far_(x_i: f32) -> f32 { var x_ = x_i;');
  });
  it('pictures: layers, shadows, and one that was drawn is upside down', () => {
    const s = translate(V, F('float a = texture(map, vUv).r + texture(arr, vec3(vUv, 3.0)).a + texture(sh, vec3(vUv, 0.5)); gl_FragColor = vec4(a + dFdy(vUv.x) + mod(vUv.x, 2.0) + atan(vUv.x, vUv.y));', 'uniform sampler2D map; uniform highp sampler2DArray arr; uniform highp sampler2DShadow sh;'), { flip: ['map'] });
    expect(s.pictures.map((p) => [p.name, p.binding])).toEqual([['map', 1], ['arr', 3], ['sh', 5]]);
    expect(s.fragment).toContain('vec2f(0.0f, 1.0f) + vUv_ * vec2f(1.0f, -1.0f)'); expect(s.fragment).toContain('i32(floor(t0.z + 0.5f))'); expect(s.fragment).toContain('textureSampleCompareLevel(sh_, sh_s, t1.xy, t1.z)');
    expect(s.fragment).toContain('(-dpdy(vUv_.x))'); expect(s.fragment).toContain('mod_float(vUv_.x, 2.0f)'); expect(s.fragment).toContain('atan2(vUv_.x, vUv_.y)');
  });
  it('functions of one name told apart, lists of numbers kept with the others, loops', () => {
    const w = translate(V, F('float s = 0.0; for (int i = 0; i < 3; i++) { if (i == 1) continue; s += g(L[i]); } gl_FragColor = vec4(g(vec3(s)), 1.0);', 'const float L[3] = float[3](1.0, -2.5, 1.0 / 4.0); float g(float x) { return x; } vec3 g(vec3 x) { return x.zyx; }'));
    expect(w.uniforms.find((u) => u.name === 'L')!.values).toEqual([1, -2.5, 0.25]); expect(w.fragment).toContain('g_(U.L_[i_].x)'); expect(w.fragment).toContain('g_1(vec3f(s_))'); expect(w.fragment.replace(/\s+/g, ' ')).toContain('continuing { i_ = i_ + 1i; }');
  });
  it('says so when it meets something it doesn’t know', () => { expect(() => frag('gl_FragColor = vec4(noise1(vUv.x));')).toThrow('no noise1()'); });
});
