/**
 * Turns the game's own shaders, as three.js hands them to WebGL (GLSL ES 3.00), into WebGPU's language (WGSL), so
 * nothing the game paints with has to be written a second time. It reads what this game and the three.js materials it uses
 * need, and says so when it meets something else. Both parts of a pair share one block of numbers (`U`) and one row of
 * pictures; what neither of them uses is left out.
 */
export interface Field { name: string; type: string; /** 0: not a list */ count: number; offset: number; /** a list written into the shader itself */ values?: number[]; /** how it is written down (drawer.ts), worked out once */ way?: Way }
/** whole: whole numbers; wide: how many to a value; mat: 0, or how many columns; parts: a struct's own fields, `size` bytes apart */
export interface Way { whole: boolean; wide: number; mat: number; parts: Field[] | null; size: number }
export interface Picture { name: string; type: string; binding: number }
export interface Wgsl {
  vertex: string; fragment: string;
  uniforms: Field[]; /** bytes */ size: number; structs: Record<string, Field[]>;
  pictures: Picture[]; attributes: { name: string; type: string; location: number }[];
}
export interface Options {
  /** drawn as points: WebGPU has none of a size, so each becomes a square of two triangles */
  points?: boolean;
  /** pictures that were drawn, not loaded: theirs start at the top here and at the bottom in WebGL */
  flip?: string[];
}

type Tok = { k: 'id' | 'num' | 'op'; v: string };
type Expr = any;
type Stmt = any;

// ---------------------------------------------------------------- words, and the lines that start with #

function words(src: string): Tok[] {
  const out: Tok[] = [], re = /\s+|([A-Za-z_]\w*)|(0[xX][0-9a-fA-F]+[uU]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fFuU]?)|(<<=|>>=|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||\^\^|[-+*/%&|^]=|[-+*/%<>=!&|^~?:;,.(){}[\]#])|(.)/gy;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1]) out.push({ k: 'id', v: m[1] }); else if (m[2]) out.push({ k: 'num', v: m[2] }); else if (m[3]) out.push({ k: 'op', v: m[3] });
    else if (m[4]) throw new Error(`glsl: strange letter ${m[4]}`);
  }
  return out;
}
interface Macro { args: string[] | null; body: Tok[] }

function expand(t: Tok[], macros: Map<string, Macro>, hide: ReadonlySet<string> = new Set()): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < t.length; i++) {
    const w = t[i], m = w.k === 'id' && !hide.has(w.v) ? macros.get(w.v) : undefined;
    if (!m) { out.push(w); continue; }
    if (!m.args) { out.push(...expand(m.body, macros, new Set([...hide, w.v]))); continue; }
    if (t[i + 1]?.v !== '(') { out.push(w); continue; }
    const args: Tok[][] = [[]]; let deep = 0, j = i + 1;
    for (; j < t.length; j++) {
      const v = t[j].v;
      if (v === '(' && deep++ === 0) continue;
      if (v === ')' && --deep === 0) break;
      if (v === ',' && deep === 1) args.push([]); else args[args.length - 1].push(t[j]);
    }
    const full = args.map((a) => expand(a, macros, hide));
    out.push(...expand(m.body.flatMap((b) => { const at = b.k === 'id' ? m.args!.indexOf(b.v) : -1; return at < 0 ? [b] : full[at] ?? []; }), macros, new Set([...hide, w.v])));
    i = j;
  }
  return out;
}

function preprocess(src: string): Tok[] {
  src = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '').replace(/\\\r?\n/g, ' ');
  const macros = new Map<string, Macro>([['GL_ES', '1'], ['__VERSION__', '300'], ['GL_FRAGMENT_PRECISION_HIGH', '1']].map(([k, v]) => [k, { args: null, body: words(v) }]));
  const out: Tok[] = []; let part: string[] = [];
  const flush = () => { if (part.length) out.push(...expand(words(part.join('\n')), macros)); part = []; };
  // on: this branch counts; done: one of its kind already did; above: what it stands in counts
  const stack: { on: boolean; done: boolean; above: boolean }[] = [], live = () => !stack.length || stack[stack.length - 1].on;
  const truth = (s: string): boolean => {
    const t = expand(words(s.replace(/defined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (macros.has(a ?? b) ? '1' : '0'))), macros);
    return !!Function(`return (${t.map((w) => (w.k === 'id' ? '0' : w.v.replace(/[uU]$/, ''))).join(' ')})`)();
  };
  for (const line of src.split('\n')) {
    const d = /^\s*#\s*(\w+)\s*(.*?)\s*$/.exec(line);
    if (!d) { if (live()) part.push(line); continue; }
    flush();
    const [, what, rest] = d, top = stack[stack.length - 1];
    if (what === 'ifdef' || what === 'ifndef' || what === 'if') {
      const above = live(), on = above && (what === 'if' ? truth(rest) : macros.has(rest.split(/\s/)[0]) === (what === 'ifdef'));
      stack.push({ on, done: on, above });
    } else if (what === 'elif') { top.on = top.above && !top.done && truth(rest); top.done ||= top.on; }
    else if (what === 'else') { top.on = top.above && !top.done; top.done = true; }
    else if (what === 'endif') stack.pop();
    else if (live() && what === 'define') {
      const m = /^(\w+)(\(([^)]*)\))?\s*([\s\S]*)$/.exec(rest)!;
      macros.set(m[1], { args: m[2] ? m[3].split(',').map((a) => a.trim()).filter(Boolean) : null, body: words(m[4]) });
    } else if (live() && what === 'undef') macros.delete(rest);
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- the grammar

const SCALAR = new Set(['float', 'int', 'uint', 'bool']);
const TYPES = new Set([...SCALAR, 'void', ...['', 'i', 'u', 'b'].flatMap((p) => [2, 3, 4].map((n) => `${p}vec${n}`)), 'mat2', 'mat3', 'mat4',
  ...['', 'i', 'u'].flatMap((p) => ['sampler2D', 'sampler3D', 'samplerCube', 'sampler2DArray'].map((s) => p + s)), 'sampler2DShadow', 'samplerCubeShadow', 'sampler2DArrayShadow']);
const QUAL = new Set(['const', 'in', 'out', 'inout', 'uniform', 'flat', 'smooth', 'centroid', 'invariant', 'highp', 'mediump', 'lowp', 'layout']);
const LEVELS = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];

interface Param { n: string; t: string; q: string }
interface Fn { n: string; ret: string; params: Param[]; body: Stmt[] | null; id: string }
interface Global { n: string; t: string; q: string; flat: boolean; centroid: boolean; init: Expr | null }
interface Unit { fns: Map<string, Fn[]>; globals: Map<string, Global>; structs: Map<string, { n: string; t: string }[]> }

class Parser {
  private i = 0;
  readonly structs = new Map<string, { n: string; t: string }[]>();
  constructor(private readonly t: Tok[]) {}
  private get w(): string { return this.t[this.i]?.v ?? '<end>'; }
  private fail(m: string): never { throw new Error(`glsl: ${m} near "${this.t.slice(Math.max(0, this.i - 8), this.i + 6).map((w) => w.v).join(' ')}"`); }
  private eat(v: string): boolean { if (this.w !== v) return false; this.i++; return true; }
  private need(v: string): void { if (!this.eat(v)) this.fail(`wanted ${v}`); }
  private id(): string { const w = this.t[this.i]; if (w?.k !== 'id') this.fail('wanted a name'); this.i++; return w.v; }
  private isType(k = this.i): boolean { const w = this.t[k]; return !!w && w.k === 'id' && (TYPES.has(w.v) || this.structs.has(w.v)); }
  private num(e: Expr): number { if (e.k === 'num') return Number(e.v); if (e.k === 'bin') { const a = this.num(e.a), b = this.num(e.b); return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : Math.trunc(a / b); } this.fail('a list as long as something worked out'); }
  private list(t: string): string { while (this.eat('[')) { if (this.eat(']')) { t += '[]'; continue; } t += `[${this.num(this.expr())}]`; this.need(']'); } return t; }
  private quals(): string[] {
    const q: string[] = [];
    while (QUAL.has(this.w)) { const v = this.w; this.i++; if (v === 'layout') { this.need('('); while (!this.eat(')')) this.i++; } else q.push(v); }
    return q;
  }

  unit(): Unit {
    const u: Unit = { fns: new Map(), globals: new Map(), structs: this.structs };
    while (this.i < this.t.length) {
      if (this.eat(';')) continue;
      if (this.eat('precision')) { while (!this.eat(';')) this.i++; continue; }
      if (this.eat('struct')) { this.struct(); continue; }
      const q = this.quals();
      if (!this.isType()) this.fail('wanted a type');
      const t = this.list(this.id()), n = this.id();
      if (this.eat('(')) {
        const params: Param[] = [];
        if (this.w === 'void' && this.t[this.i + 1].v === ')') this.i++;
        while (!this.eat(')')) {
          const pq = this.quals(), pt = this.list(this.id()), named = this.t[this.i].k === 'id', pn = named ? this.id() : `p${params.length}`;
          params.push({ n: pn, t: this.list(pt), q: pq.includes('inout') ? 'inout' : pq.includes('out') ? 'out' : 'in' }); this.eat(',');
        }
        const all = u.fns.get(n) ?? []; u.fns.set(n, all);
        const same = all.find((f) => f.params.length === params.length && f.params.every((p, k) => p.t === params[k].t));
        const body = this.eat(';') ? null : this.block();
        if (same) { if (body) { same.body = body; same.params = params; } } else all.push({ n, ret: t, params, body, id: `${n}_${all.length ? all.length : ''}` });
        continue;
      }
      for (let name = n; ; name = this.id()) {
        const tt = this.list(t), init = this.eat('=') ? this.assign() : null;
        u.globals.set(name, { n: name, t: tt.endsWith('[]') ? tt.slice(0, -2) + `[${init.args.length}]` : tt, q: ['const', 'uniform', 'in', 'out'].find((x) => q.includes(x)) ?? '', flat: q.includes('flat'), centroid: q.includes('centroid'), init });
        if (!this.eat(',')) break;
      }
      this.need(';');
    }
    return u;
  }
  private struct(): void {
    const n = this.id(), f: { n: string; t: string }[] = []; this.need('{');
    while (!this.eat('}')) { this.quals(); const t = this.list(this.id()); do f.push({ n: this.id(), t: this.list(t) }); while (this.eat(',')); this.need(';'); }
    this.structs.set(n, f); this.need(';');
  }

  private block(): Stmt[] { this.need('{'); const s: Stmt[] = []; while (!this.eat('}')) s.push(this.stmt()); return s; }
  private body(): Stmt[] { return this.w === '{' ? this.block() : [this.stmt()]; }
  private stmt(): Stmt {
    if (this.w === '{') return { k: 'block', b: this.block() };
    if (this.eat(';')) return { k: 'block', b: [] };
    if (this.eat('if')) { this.need('('); const c = this.expr(); this.need(')'); const a = this.body(); return { k: 'if', c, a, b: this.eat('else') ? this.body() : null }; }
    if (this.eat('for')) {
      this.need('('); const init = this.eat(';') ? null : this.simple(); const c = this.w === ';' ? null : this.expr(); this.need(';'); const step = this.w === ')' ? null : this.expr(); this.need(')');
      return { k: 'for', init, c, step, b: this.body() };
    }
    if (this.eat('while')) { this.need('('); const c = this.expr(); this.need(')'); return { k: 'for', init: null, c, step: null, b: this.body() }; }
    if (this.eat('return')) { const e = this.w === ';' ? null : this.expr(); this.need(';'); return { k: 'return', e }; }
    for (const v of ['break', 'continue', 'discard']) if (this.eat(v)) { this.need(';'); return { k: v }; }
    if (this.w === 'do' || this.w === 'switch') this.fail('not done here');
    return this.simple();
  }
  private simple(): Stmt {
    const q = this.quals();
    if (this.isType() && (q.length || this.t[this.i + 1].k === 'id' || (this.t[this.i + 1].v === '[' && this.t[this.i + 3]?.v === ']' && this.t[this.i + 4]?.k === 'id'))) {
      const t = this.list(this.id()), v: { n: string; t: string; e: Expr | null }[] = [];
      do { const n = this.id(), tt = this.list(t); v.push({ n, t: tt, e: this.eat('=') ? this.assign() : null }); } while (this.eat(','));
      this.need(';'); return { k: 'var', c: q.includes('const'), v };
    }
    const e = this.expr(); this.need(';'); return { k: 'expr', e };
  }

  expr(): Expr { let e = this.assign(); while (this.eat(',')) e = { k: 'comma', a: e, b: this.assign() }; return e; }
  private assign(): Expr {
    const a = this.ternary();
    if (/^([-+*/%&|^]|<<|>>)?=$/.test(this.w)) { const op = this.w; this.i++; return { k: 'as', op, a, b: this.assign() }; }
    return a;
  }
  private ternary(): Expr { const c = this.binary(0); if (!this.eat('?')) return c; const a = this.assign(); this.need(':'); return { k: 'ter', c, a, b: this.assign() }; }
  private binary(l: number): Expr {
    if (l === LEVELS.length) return this.unary();
    let a = this.binary(l + 1);
    while (this.t[this.i]?.k === 'op' && LEVELS[l].includes(this.w)) { const op = this.w; this.i++; a = { k: 'bin', op, a, b: this.binary(l + 1) }; }
    return a;
  }
  private unary(): Expr {
    for (const op of ['-', '+', '!', '~', '++', '--']) if (this.t[this.i]?.k === 'op' && this.eat(op)) return { k: 'un', op, e: this.unary() };
    let e = this.primary();
    for (;;) {
      if (this.eat('[')) { e = { k: 'idx', o: e, i: this.expr() }; this.need(']'); } else if (this.eat('.')) { const m = this.id(); if (this.eat('(')) { this.need(')'); e = { k: 'len', o: e }; } else e = { k: 'mem', o: e, m }; }
      else if (this.w === '++' || this.w === '--') { e = { k: 'un', op: this.w, e }; this.i++; } else return e;
    }
  }
  private primary(): Expr {
    const w = this.t[this.i];
    if (this.eat('(')) { const e = this.expr(); this.need(')'); return e; }
    if (!w) this.fail('the end came early');
    this.i++;
    if (w.k === 'num') {
      if (/^0x/i.test(w.v)) return { k: 'num', t: /u$/i.test(w.v) ? 'uint' : 'int', v: String(parseInt(w.v, 16)) };
      if (/[uU]$/.test(w.v)) return { k: 'num', t: 'uint', v: w.v.slice(0, -1) };
      return /[.eEfF]/.test(w.v) ? { k: 'num', t: 'float', v: w.v.replace(/[fF]$/, '') } : { k: 'num', t: 'int', v: w.v };
    }
    if (w.k !== 'id') { this.i--; this.fail('wanted a value'); }
    if (w.v === 'true' || w.v === 'false') return { k: 'bool', v: w.v };
    let f = w.v; if (this.isType(this.i - 1)) f = this.list(f);
    if (this.eat('(')) { const args: Expr[] = []; if (!this.eat(')')) { do args.push(this.assign()); while (this.eat(',')); this.need(')'); } return { k: 'call', f, args }; }
    return { k: 'id', n: w.v };
  }
}

// ---------------------------------------------------------------- writing it out

const BASE: Record<string, string> = { float: 'f32', int: 'i32', uint: 'u32', bool: 'bool', mat2: 'mat2x2f', mat3: 'mat3x3f', mat4: 'mat4x4f', void: '' };
const PRE: Record<string, string> = { '': 'f', i: 'i', u: 'u', b: '' };
const vecOf = (t: string): { n: number; el: string } | null => { const m = /^([iub]?)vec([234])$/.exec(t); return m ? { n: +m[2], el: { '': 'float', i: 'int', u: 'uint', b: 'bool' }[m[1]]! } : null; };
const vec = (el: string, n: number): string => (n === 1 ? el : `${{ float: '', int: 'i', uint: 'u', bool: 'b' }[el]}vec${n}`);
const elOf = (t: string): string => vecOf(t)?.el ?? t;
const sizeOf = (t: string): number => vecOf(t)?.n ?? 1;
const listOf = (t: string): { t: string; n: number } | null => { const m = /^(.*)\[(\d+)\]$/.exec(t); return m ? { t: m[1], n: +m[2] } : null; };
const isMat = (t: string): number => (/^mat[234]$/.test(t) ? +t[3] : 0);
const isPicture = (t: string): boolean => /sampler/.test(t);
function ty(t: string): string {
  const l = listOf(t); if (l) return `array<${ty(l.t)}, ${l.n}>`;
  const v = /^([iub]?)vec([234])$/.exec(t); if (v) return v[1] === 'b' ? `vec${v[2]}<bool>` : `vec${v[2]}${PRE[v[1]]}`;
  return BASE[t] ?? `${t}_`;
}
const PICS: Record<string, [string, string]> = {
  sampler2D: ['texture_2d<f32>', 'sampler'], sampler2DArray: ['texture_2d_array<f32>', 'sampler'], samplerCube: ['texture_cube<f32>', 'sampler'], sampler3D: ['texture_3d<f32>', 'sampler'],
  sampler2DShadow: ['texture_depth_2d', 'sampler_comparison'], usampler2D: ['texture_2d<u32>', 'sampler'], isampler2D: ['texture_2d<i32>', 'sampler'],
};
const zero = (t: string): string => `${ty(t)}()`;

interface Val { s: string; t: string }
interface Sym { s: string; t: string; ptr?: boolean; fixed?: boolean }
const BUILT: Record<string, { t: string; s: string }> = {
  gl_Position: { t: 'vec4', s: 'gl_Position' }, gl_PointSize: { t: 'float', s: 'gl_PointSize' }, gl_FragCoord: { t: 'vec4', s: 'gl_FragCoord' }, gl_FrontFacing: { t: 'bool', s: 'gl_FrontFacing' },
  gl_PointCoord: { t: 'vec2', s: 'gl_PointCoord' }, gl_VertexID: { t: 'int', s: 'gl_VertexID' }, gl_InstanceID: { t: 'int', s: 'gl_InstanceID' },
};
/** functions that go by the same name, or nearly, and take what they are given as it is */
const SAME: Record<string, string> = Object.fromEntries(['abs', 'sign', 'floor', 'ceil', 'fract', 'sqrt', 'exp', 'exp2', 'log', 'log2', 'sin', 'cos', 'tan', 'asin', 'acos', 'sinh', 'cosh', 'tanh', 'trunc', 'round', 'radians', 'degrees', 'normalize', 'reflect', 'refract', 'cross', 'pow', 'transpose', 'fwidth', 'faceForward']
  .map((n) => [n, n]).concat([['inversesqrt', 'inverseSqrt'], ['dFdx', 'dpdx'], ['roundEven', 'round'], ['faceforward', 'faceForward']]));
const MIXED = new Set(['min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'mod']);
const COMPARE: Record<string, string> = { lessThan: '<', lessThanEqual: '<=', greaterThan: '>', greaterThanEqual: '>=', equal: '==', notEqual: '!=' };

class Writer {
  readonly fields = new Set<string>();
  readonly pictures = new Set<string>();
  readonly inputs = new Set<string>();
  /** globals of its own that are written or read */
  private readonly own = new Set<string>();
  private readonly consts = new Set<string>();
  readonly lists = new Map<string, number[]>();
  readonly builtins = new Set<string>();
  private readonly mods = new Set<string>();
  private readonly usedStructs = new Set<string>();
  private readonly queue: Fn[] = [];
  private readonly done = new Set<Fn>();
  private scopes: Map<string, Sym>[] = [];
  private out: string[] = [];
  private n = 0;
  private canLift = true;
  private pad = '';

  constructor(readonly u: Unit, private readonly stage: 'vertex' | 'fragment', private readonly flip: ReadonlySet<string>) {}

  run(): string {
    const main = this.u.fns.get('main')?.[0]; if (!main) throw new Error('glsl: no main');
    this.queue.push(main); const code: string[] = [];
    while (this.queue.length) { const f = this.queue.shift()!; if (this.done.has(f)) continue; this.done.add(f); code.push(this.fn(f)); }
    // fixed values, in the order they were written (each may use the ones before it)
    const fixed: string[] = [], seen = new Set<string>();
    for (let again = true; again;) { again = false; for (const n of [...this.consts]) if (!seen.has(n)) { again = true; seen.add(n); const g = this.u.globals.get(n)!; this.scopes = [new Map()]; this.out = []; this.canLift = false; fixed.push(`const ${n}_: ${ty(g.t)} = ${this.e(g.init).s};`); } }
    const order = [...this.u.globals.keys()]; fixed.sort((a, b) => order.indexOf(/const (\w+)_:/.exec(a)![1]) - order.indexOf(/const (\w+)_:/.exec(b)![1]));
    const mods = [...this.mods].map((t) => `fn mod_${t}(x: ${ty(t)}, y: ${ty(t)}) -> ${ty(t)} { return x - y * floor(x / y); }`);
    const priv = [...this.own].map((n) => { const g = this.u.globals.get(n)!; return `var<private> ${n}_: ${ty(g.t)};`; });
    return [...fixed, ...mods, ...priv, ...code].join('\n');
  }
  get structNames(): ReadonlySet<string> { return this.usedStructs; }
  useStruct(t: string): void { const b = t.replace(/\[.*$/, ''), s = this.u.structs.get(b); if (s && !this.usedStructs.has(b)) { this.usedStructs.add(b); for (const f of s) this.useStruct(f.t); } }

  private say(s: string): void { this.out.push(this.pad + s); }
  private find(n: string): Sym {
    for (let i = this.scopes.length - 1; i >= 0; i--) { const s = this.scopes[i].get(n); if (s) return s; }
    const b = BUILT[n]; if (b) { this.builtins.add(n); return b; }
    const g = this.u.globals.get(n); if (!g) throw new Error(`glsl: who is ${n}?`);
    this.useStruct(g.t);
    if (isPicture(g.t)) { this.pictures.add(n); return { s: `${n}_`, t: g.t, fixed: true }; }
    if (g.q === 'uniform') { this.fields.add(n); return { s: `U.${n}_`, t: g.t, fixed: true }; }
    if (g.q === 'const') {
      const l = listOf(g.t); if (!l) { this.consts.add(n); return { s: `${n}_`, t: g.t, fixed: true }; }
      if (!this.lists.has(n)) this.lists.set(n, g.init.args.flatMap((a: Expr) => this.number(a, sizeOf(l.t))));
      return { s: `U.${n}_`, t: g.t, fixed: true };
    }
    if (g.q === 'in') this.inputs.add(n);
    this.own.add(n); return { s: `${n}_`, t: g.t };
  }
  /** a plain number, or a few, written out in a list */
  private number(e: Expr, n: number): number[] {
    if (e.k === 'num') return Array(n).fill(Number(e.v));
    if (e.k === 'un' && e.op === '-') return this.number(e.e, n).map((x) => -x);
    if (e.k === 'bin') { const a = this.number(e.a, n), b = this.number(e.b, n); return a.map((x, i) => (e.op === '+' ? x + b[i] : e.op === '-' ? x - b[i] : e.op === '*' ? x * b[i] : x / b[i])); }
    if (e.k === 'call' && vecOf(e.f)) return e.args.length === 1 ? this.number(e.args[0], n) : e.args.flatMap((a: Expr) => this.number(a, a.k === 'call' ? sizeOf(a.f) : 1));
    if (e.k === 'id' && this.u.globals.get(e.n)?.q === 'const') return this.number(this.u.globals.get(e.n)!.init, n);
    throw new Error('glsl: a list of more than numbers');
  }

  // ---- functions and statements

  private fn(f: Fn): string {
    if (!f.body) throw new Error(`glsl: ${f.n} is never written`);
    this.scopes = [new Map()]; this.out = []; this.pad = '  '; this.canLift = true;
    const written = new Set<string>(); this.writes(f.body, written);
    const params = f.params.map((p) => {
      this.useStruct(p.t); const s = `${p.n}_`;
      if (isPicture(p.t)) { this.scopes[0].set(p.n, { s, t: p.t, fixed: true }); return `${s}: ${PICS[p.t][0]}, ${s}s: ${PICS[p.t][1]}`; }
      if (p.q !== 'in') { this.scopes[0].set(p.n, { s: `(*${s})`, t: p.t, ptr: true }); return `${s}: ptr<function, ${ty(p.t)}>`; }
      this.scopes[0].set(p.n, { s, t: p.t, fixed: !written.has(p.n) });
      if (written.has(p.n)) { this.say(`var ${s} = ${s}i;`); return `${s}i: ${ty(p.t)}`; }
      return `${s}: ${ty(p.t)}`;
    });
    this.useStruct(f.ret);
    this.scopes.push(new Map()); for (const s of f.body) this.stmt(s);
    // every way out has to hand something back here, though GLSL lets the end go without
    if (f.ret !== 'void' && !this.ends(f.body)) this.say(`return ${zero(f.ret)};`);
    return `fn ${f.id}(${params.join(', ')})${f.ret === 'void' ? '' : ` -> ${ty(f.ret)}`} {\n${this.out.join('\n')}\n}`;
  }
  private ends(b: Stmt[]): boolean { const l = b[b.length - 1]; return !!l && (l.k === 'return' || (l.k === 'block' && this.ends(l.b)) || (l.k === 'if' && l.b && this.ends(l.a) && this.ends(l.b))); }
  /** names something is put into, anywhere in there */
  private writes(x: any, to: Set<string>): void {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { for (const y of x) this.writes(y, to); return; }
    const root = (e: Expr): void => { while (e.k === 'idx' || e.k === 'mem') e = e.o; if (e.k === 'id') to.add(e.n); };
    if (x.k === 'as') root(x.a); if (x.k === 'un' && (x.op === '++' || x.op === '--')) root(x.e);
    if (x.k === 'call') for (const f of this.u.fns.get(x.f) ?? []) f.params.forEach((p, i) => { if (p.q !== 'in' && x.args[i]) root(x.args[i]); });
    for (const k in x) if (k !== 'k') this.writes(x[k], to);
  }
  private inside(b: Stmt[], names?: Map<string, Sym>): void { const p = this.pad; this.pad += '  '; this.scopes.push(names ?? new Map()); for (const s of b) this.stmt(s); this.scopes.pop(); this.pad = p; }
  private stmt(s: Stmt): void {
    switch (s.k) {
      case 'block': this.say('{'); this.inside(s.b); this.say('}'); return;
      case 'var': for (const v of s.v) this.local(v, s.c); return;
      case 'expr': this.effect(s.e); return;
      case 'return': if (!s.e) this.say('return;'); else { const e = this.e(s.e); this.say(`return ${e.s};`); } return;
      case 'break': case 'continue': case 'discard': this.say(`${s.k};`); return;
      case 'if': {
        const c = this.e(s.c); this.say(`if (${c.s}) {`); this.inside(s.a);
        if (s.b) { this.say('} else {'); this.inside(s.b); }
        this.say('}'); return;
      }
      case 'for': {
        this.say('{'); const p = this.pad; this.pad += '  '; this.scopes.push(new Map());
        if (s.init) this.stmt(s.init);
        this.say('loop {'); this.pad += '  ';
        if (s.c) { const c = this.e(s.c); this.say(`if (!(${c.s})) { break; }`); }
        this.inside(s.b);
        if (s.step) { this.say('continuing {'); const q = this.pad; this.pad += '  '; this.effect(s.step); this.pad = q; this.say('}'); }
        this.pad = this.pad.slice(2); this.say('}'); this.scopes.pop(); this.pad = p; this.say('}'); return;
      }
      default: throw new Error(`glsl: ${s.k}`);
    }
  }
  private local(v: { n: string; t: string; e: Expr | null }, fixed: boolean): void {
    let t = v.t; const e = v.e ? this.e(v.e) : null; if (t.endsWith('[]')) t = e!.t;
    this.useStruct(t); this.say(`${fixed ? 'let' : 'var'} ${v.n}_: ${ty(t)}${e ? ` = ${e.s}` : ''};`);
    this.scopes[this.scopes.length - 1].set(v.n, { s: `${v.n}_`, t, fixed });
  }
  private tmp(): string { return `t${this.n++}`; }

  // ---- things that change something

  private place(e: Expr): { s: string; t: string; at?: string[] } {
    if (e.k === 'id') { const v = this.find(e.n); return { s: v.s, t: v.t }; }
    if (e.k === 'idx') { const o = this.place(e.o), i = this.e(e.i); return { s: `${o.s}[${i.s}]`, t: this.item(o.t) }; }
    if (e.k === 'mem') {
      const o = this.place(e.o), v = vecOf(o.t);
      if (!v) return { s: `${o.s}.${e.m}_`, t: this.member(o.t, e.m) };
      const at = [...swizzle(e.m)]; return at.length === 1 ? { s: `${o.s}.${at[0]}`, t: v.el } : { s: o.s, t: vec(v.el, at.length), at };
    }
    throw new Error('glsl: can’t put anything there');
  }
  private put(p: { s: string; t: string; at?: string[] }, v: string): void {
    if (!p.at) { this.say(`${p.s} = ${v};`); return; }
    const t = this.tmp(); this.say(`let ${t} = ${v};`); p.at.forEach((c, i) => this.say(`${p.s}.${c} = ${t}.${'xyzw'[i]};`));
  }
  private read(p: { s: string; t: string; at?: string[] }): Val { return { s: p.at ? `${p.s}.${p.at.join('')}` : p.s, t: p.t }; }
  private effect(e: Expr): void {
    if (e.k === 'comma') { this.effect(e.a); this.effect(e.b); return; }
    if (e.k === 'as') { this.assign(e); return; }
    if (e.k === 'un' && (e.op === '++' || e.op === '--')) { const p = this.place(e.e); this.say(`${p.s} = ${p.s} ${e.op[0]} ${elOf(p.t) === 'float' ? '1.0f' : elOf(p.t) === 'uint' ? '1u' : '1i'};`); return; }
    if (e.k === 'call') { const v = this.e(e); if (v.t === 'void') this.say(`${v.s};`); else if (/\(/.test(v.s)) this.say(`_ = ${v.s};`); return; }
    this.e(e);
  }
  private assign(e: Expr): Val {
    // what goes in is worked out before the place is looked at, as neither changes the other in these shaders
    const b = this.e(e.b), p = this.place(e.a);
    this.put(p, e.op === '=' ? b.s : this.bin(e.op.slice(0, -1), this.read(p), b).s);
    return this.read(p);
  }

  // ---- values

  private item(t: string): string { const l = listOf(t); if (l) return l.t; const m = isMat(t); if (m) return `vec${m}`; return elOf(t); }
  private member(t: string, m: string): string { const f = this.u.structs.get(t)?.find((x) => x.n === m); if (!f) throw new Error(`glsl: no ${m} in ${t}`); return f.t; }
  /** something in there calls one of the game's own functions or reads a picture: worth not working out for nothing */
  private costly(e: Expr): boolean {
    if (!e || typeof e !== 'object') return false; if (Array.isArray(e)) return e.some((x) => this.costly(x));
    if (e.k === 'as' || (e.k === 'un' && e.op.length === 2) || (e.k === 'call' && (this.u.fns.has(e.f) || /^texture|^texel/.test(e.f)))) return true;
    return Object.values(e).some((x) => typeof x === 'object' && this.costly(x));
  }

  e(e: Expr): Val {
    switch (e.k) {
      case 'num': return { s: e.t === 'float' ? `${e.v}f` : e.t === 'uint' ? `${e.v}u` : `${e.v}i`, t: e.t };
      case 'bool': return { s: e.v, t: 'bool' };
      case 'id': {
        const v = this.find(e.n);
        if (v.t === 'bool' && v.s.startsWith('U.')) return { s: `(${v.s} != 0u)`, t: 'bool' };
        return { s: v.s, t: v.t };
      }
      case 'comma': this.effect(e.a); return this.e(e.b);
      case 'len': return { s: `${listOf(this.e(e.o).t)!.n}i`, t: 'int' };
      case 'mem': {
        const o = this.e(e.o), v = vecOf(o.t); if (!v) return { s: `${o.s}.${e.m}_`, t: this.member(o.t, e.m) };
        const c = swizzle(e.m); return { s: `${o.s}.${c}`, t: vec(v.el, c.length) };
      }
      case 'idx': {
        const o = this.e(e.o), i = this.e(e.i), t = this.item(o.t);
        // (a list among the numbers is laid out four wide)
        if (o.s.startsWith('U.') && listOf(o.t) && sizeOf(t) < 4 && !isMat(t) && !this.u.structs.has(t)) return { s: `${o.s}[${i.s}].${'xyzw'.slice(0, sizeOf(t))}`, t };
        return { s: `${o.s}[${i.s}]`, t };
      }
      case 'as': return this.assign(e);
      case 'un': {
        if (e.op === '++' || e.op === '--') { this.effect(e); return this.read(this.place(e.e)); }
        const v = this.e(e.e); return e.op === '+' ? v : { s: `(${e.op}${v.s})`, t: v.t };
      }
      case 'bin': {
        const a = this.e(e.a);
        // the right side of && and || is only looked at when it matters
        if (e.op === '&&' || e.op === '||') { const was = this.canLift; this.canLift = false; const b = this.e(e.b); this.canLift = was; return { s: `(${a.s} ${e.op} ${b.s})`, t: 'bool' }; }
        return this.bin(e.op, a, this.e(e.b));
      }
      case 'ter': return this.choose(e);
      case 'call': return this.call(e);
      default: throw new Error(`glsl: ${e.k}`);
    }
  }
  private choose(e: Expr): Val {
    const c = this.e(e.c);
    if (this.canLift && (this.costly(e.a) || this.costly(e.b))) {
      const t = this.tmp(), at = this.out.length; this.say('');
      const side = (x: Expr): Val => { const p = this.pad; this.pad += '  '; const v = this.e(x); this.say(`${t} = ${v.s};`); this.pad = p; return v; };
      this.say(`if (${c.s}) {`); const a = side(e.a); this.say('} else {'); side(e.b); this.say('}');
      this.out[at] = `${this.pad}var ${t}: ${ty(a.t)};`; return { s: t, t: a.t };
    }
    const a = this.e(e.a), b = this.e(e.b); return { s: `select(${b.s}, ${a.s}, ${c.s})`, t: a.t };
  }
  private bin(op: string, a: Val, b: Val): Val {
    if (op === '^^') return { s: `(${a.s} != ${b.s})`, t: 'bool' };
    if (op === '==' || op === '!=') { const s = `(${a.s} ${op} ${b.s})`; return { s: vecOf(a.t) ? `${op === '==' ? 'all' : 'any'}${s}` : s, t: 'bool' }; }
    if (/^[<>]=?$/.test(op)) return { s: `(${a.s} ${op} ${b.s})`, t: 'bool' };
    if (op === '<<' || op === '>>') return { s: `(${a.s} ${op} ${sizeOf(a.t) > 1 ? ty(vec('uint', sizeOf(a.t))) : 'u32'}(${b.s}))`, t: a.t };
    const ma = isMat(a.t), mb = isMat(b.t);
    if (op === '*' && (ma || mb)) return { s: `(${a.s} * ${b.s})`, t: ma && mb ? a.t : ma ? (vecOf(b.t) ? b.t : a.t) : vecOf(a.t) ? a.t : b.t };
    if (op === '/' && ma && !mb) return { s: `(${a.s} * (1.0f / ${b.s}))`, t: a.t };
    return { s: `(${a.s} ${op} ${b.s})`, t: sizeOf(a.t) >= sizeOf(b.t) ? a.t : b.t };
  }

  private call(e: Expr): Val {
    const { f } = e;
    if (TYPES.has(f.replace(/\[.*$/, '')) || this.u.structs.has(f.replace(/\[.*$/, ''))) return this.make(f, e.args.map((a: Expr) => this.e(a)));
    const own = this.u.fns.get(f); if (own) return this.user(f, own, e.args);
    if (/^texture|^texel/.test(f)) return this.picture(f, e.args);
    const a: Val[] = e.args.map((x: Expr) => this.e(x)), t = a[0].t, all = a.map((x) => x.s).join(', ');
    if (f === 'mod' || MIXED.has(f)) {
      const wide = a.reduce((m, x) => (sizeOf(x.t) > sizeOf(m) ? x.t : m), t), fit = (x: Val) => (x.t === 'bool' || vecOf(x.t)?.el === 'bool' || sizeOf(x.t) === sizeOf(wide) ? x.s : `${ty(wide)}(${x.s})`);
      if (f === 'mod') { this.mods.add(wide); return { s: `mod_${wide}(${a.map(fit).join(', ')})`, t: wide }; }
      if (f === 'mix' && elOf(a[2].t) === 'bool') return { s: `select(${all})`, t };
      return { s: `${f}(${a.map(fit).join(', ')})`, t: wide };
    }
    if (f === 'atan') return a.length === 2 ? { s: `atan2(${all})`, t } : { s: `atan(${all})`, t };
    // rows count the other way
    if (f === 'dFdy') return { s: `(-dpdy(${all}))`, t };
    if (SAME[f]) return { s: `${SAME[f]}(${all})`, t };
    if (f === 'length' || f === 'distance' || f === 'dot' || f === 'determinant') return { s: `${f}(${all})`, t: 'float' };
    if (f === 'any' || f === 'all') return { s: `${f}(${all})`, t: 'bool' };
    if (f === 'not') return { s: `(!${all})`, t };
    if (COMPARE[f]) return { s: `(${a[0].s} ${COMPARE[f]} ${a[1].s})`, t: vec('bool', sizeOf(t)) };
    if (f === 'floatBitsToUint') return { s: `bitcast<${ty(vec('uint', sizeOf(t)))}>(${all})`, t: vec('uint', sizeOf(t)) };
    if (f === 'floatBitsToInt') return { s: `bitcast<${ty(vec('int', sizeOf(t)))}>(${all})`, t: vec('int', sizeOf(t)) };
    if (f === 'uintBitsToFloat' || f === 'intBitsToFloat') return { s: `bitcast<${ty(vec('float', sizeOf(t)))}>(${all})`, t: vec('float', sizeOf(t)) };
    throw new Error(`glsl: no ${f}() here`);
  }
  /** a value of some type made out of others */
  private make(f: string, a: Val[]): Val {
    const l = /^(.*)\[(\d*)\]$/.exec(f);
    if (l) { this.useStruct(l[1]); const t = `${l[1]}[${a.length}]`; return { s: `${ty(t)}(${a.map((x) => x.s).join(', ')})`, t }; }
    if (this.u.structs.has(f)) { this.useStruct(f); return { s: `${ty(f)}(${a.map((x) => x.s).join(', ')})`, t: f }; }
    const m = isMat(f);
    if (m) {
      const from = a.length === 1 ? isMat(a[0].t) : 0;
      if (from === m) return a[0];
      if (from > m) return { s: `${ty(f)}(${[0, 1, 2, 3].slice(0, m).map((i) => `${a[0].s}[${i}].${'xyzw'.slice(0, m)}`).join(', ')})`, t: f };
      if (from || (a.length === 1 && vecOf(a[0].t))) throw new Error('glsl: a matrix from a smaller one');
      if (a.length === 1) return { s: `${ty(f)}(${Array.from({ length: m * m }, (_, i) => (i % (m + 1) ? '0.0f' : a[0].s)).join(', ')})`, t: f };
      return { s: `${ty(f)}(${a.map((x) => x.s).join(', ')})`, t: f };
    }
    const n = sizeOf(f), el = elOf(f);
    if (n === 1) { const x = sizeOf(a[0].t) > 1 ? { s: `${a[0].s}.x`, t: elOf(a[0].t) } : a[0]; return x.t === f ? x : { s: `${ty(f)}(${x.s})`, t: f }; }
    if (a.length === 1) {
      if (a[0].t === f) return a[0];
      const k = sizeOf(a[0].t), same = elOf(a[0].t) === el, s = k > n ? `${a[0].s}.${'xyzw'.slice(0, n)}` : a[0].s;
      if (k > 1) return { s: same ? s : `${ty(f)}(${s})`, t: f };
      return { s: `${ty(f)}(${same ? s : `${ty(el)}(${s})`})`, t: f };
    }
    let left = n; const parts: string[] = [];
    for (const x of a) { const k = sizeOf(x.t); if (left <= 0) break; let s = k > left ? `${x.s}.${'xyzw'.slice(0, left)}` : x.s; if (elOf(x.t) !== el) s = `${ty(vec(el, Math.min(k, left)))}(${s})`; parts.push(s); left -= k; }
    return { s: `${ty(f)}(${parts.join(', ')})`, t: f };
  }
  private user(name: string, all: Fn[], args: Expr[]): Val {
    const types = args.map((a) => this.typeOf(a)), f = all.length === 1 ? all[0] : all.find((x) => x.params.length === args.length && x.params.every((p, i) => p.t === types[i]));
    if (!f) throw new Error(`glsl: no ${name}(${types.join(', ')})`);
    if (!this.done.has(f)) this.queue.push(f);
    const back: (() => void)[] = [];
    const s = args.map((a, i) => {
      const p = f.params[i];
      if (isPicture(p.t)) { const v = this.find(a.n); return `${v.s}, ${v.s}s`; }
      if (p.q === 'in') return this.e(a).s;
      if (!this.canLift) throw new Error(`glsl: ${name}() hands something back where nothing can`);
      const at = this.place(a), t = this.tmp(); this.say(`var ${t}: ${ty(p.t)}${p.q === 'inout' ? ` = ${this.read(at).s}` : ''};`); back.push(() => this.put(at, t)); return `&${t}`;
    });
    const call = `${f.id}(${s.join(', ')})`; if (!back.length) return { s: call, t: f.ret };
    if (f.ret === 'void') { this.say(`${call};`); for (const b of back) b(); return { s: '0', t: 'nothing' }; }
    const t = this.tmp(); this.say(`let ${t} = ${call};`); for (const b of back) b(); return { s: t, t: f.ret };
  }
  /** a value's type without writing anything */
  private typeOf(e: Expr): string { const o = this.out, n = this.n; this.out = []; const t = this.e(e).t; this.out = o; this.n = n; return t; }
  private picture(f: string, args: Expr[]): Val {
    const p = this.find(args[0].n), a: Val[] = args.slice(1).map((x: Expr) => this.e(x)), t = p.t, S = `${p.s}, ${p.s}s`, whole = /^[iu]/.test(t) ? `${t[0]}vec4` : 'vec4';
    if (f === 'textureSize') return { s: `vec${t.endsWith('Array') ? 3 : 2}i(textureDimensions(${p.s}, ${a[0].s}))`, t: t.endsWith('Array') ? 'ivec3' : 'ivec2' };
    if (f === 'texelFetch') return { s: t.endsWith('Array') ? `textureLoad(${p.s}, ${a[0].s}.xy, ${a[0].s}.z, ${a[1].s})` : `textureLoad(${p.s}, ${a[0].s}, ${a[1].s})`, t: whole };
    let at = a[0].s; if (!/^\w+$/.test(at) && (t === 'sampler2DArray' || t === 'sampler2DShadow')) { if (this.canLift) { const n = this.tmp(); this.say(`let ${n} = ${at};`); at = n; } }
    if (this.flip.has(args[0].n)) at = `(vec2f(0.0f, 1.0f) + ${at} * vec2f(1.0f, -1.0f))`;
    if (t === 'sampler2DShadow') return { s: `textureSampleCompareLevel(${S}, ${at}.xy, ${at}.z)`, t: 'float' };
    if (t === 'sampler2DArray') at = `${at}.xy, i32(floor(${at}.z + 0.5f))`;
    if (f === 'textureLod' || (f === 'texture' && this.stage === 'vertex')) return { s: `textureSampleLevel(${S}, ${at}, ${f === 'texture' ? '0.0f' : a[1].s})`, t: whole };
    if (f === 'textureGrad') return { s: `textureSampleGrad(${S}, ${at}, ${a[1].s}, ${a[2].s})`, t: whole };
    if (f === 'texture') return a[1] ? { s: `textureSampleBias(${S}, ${at}, ${a[1].s})`, t: whole } : { s: `textureSample(${S}, ${at})`, t: whole };
    throw new Error(`glsl: no ${f}() here`);
  }
}
const swizzle = (m: string): string => [...m].map((c) => { const i = 'rgba'.indexOf(c), j = 'stpq'.indexOf(c); return i >= 0 ? 'xyzw'[i] : j >= 0 ? 'xyzw'[j] : c; }).join('');

// ---------------------------------------------------------------- the block of numbers

const up16 = (n: number): number => (n + 15) & ~15;
/** everything starts on a new row of four numbers: simple, and what lists and structs need anyway */
function layout(list: { n: string; t: string }[], structs: Map<string, { n: string; t: string }[]>, made: Record<string, Field[]>): { fields: Field[]; size: number } {
  let at = 0; const fields: Field[] = [];
  for (const f of list) {
    const l = listOf(f.t), t = l?.t ?? f.t; let one = isMat(t) ? (t === 'mat2' ? 16 : isMat(t) * 16) : 16;
    if (structs.has(t)) { const s = layout(structs.get(t)!, structs, made); made[t] = s.fields; one = s.size; }
    fields.push({ name: f.n, type: t, count: l?.n ?? 0, offset: at }); at += up16(one) * (l?.n ?? 1);
  }
  return { fields, size: Math.max(16, at) };
}
function fieldType(f: Field, structs: Map<string, unknown>): string {
  const plain = !isMat(f.type) && !structs.has(f.type), el = elOf(f.type);
  if (f.count) return `array<${plain ? `vec4${el === 'int' ? 'i' : el === 'float' ? 'f' : 'u'}` : ty(f.type)}, ${f.count}>`;
  return el === 'bool' ? (sizeOf(f.type) > 1 ? `vec${sizeOf(f.type)}u` : 'u32') : ty(f.type);
}

/** Both halves of one shader. */
export function translate(vs: string, fs: string, opt: Options = {}): Wgsl {
  const flip = new Set(opt.flip ?? []), V = new Parser(preprocess(vs)).unit(), F = new Parser(preprocess(fs)).unit();
  const f = new Writer(F, 'fragment', flip), fBody = f.run(), v = new Writer(V, 'vertex', flip), vBody = v.run();

  const names = new Map<string, string>(), values = new Map<string, number[]>();
  for (const w of [v, f]) for (const n of w.fields) names.set(n, w.u.globals.get(n)!.t);
  // (each half may have a list of the same name)
  for (const w of [v, f]) for (const [n, a] of w.lists) { names.set(n, w.u.globals.get(n)!.t); values.set(n, a); }
  names.set('xView', 'vec4');
  const structs = new Map([...V.structs, ...F.structs]), made: Record<string, Field[]> = {};
  const { fields, size } = layout([...names].map(([n, t]) => ({ n, t })), structs, made);
  for (const x of fields) if (values.has(x.name)) x.values = values.get(x.name);

  const pictures: Picture[] = []; for (const w of [v, f]) for (const n of w.pictures) if (!pictures.some((p) => p.name === n)) pictures.push({ name: n, type: w.u.globals.get(n)!.t, binding: 1 + pictures.length * 2 });
  const attributes: Wgsl['attributes'] = []; let loc = 0;
  for (const n of v.inputs) { const t = V.globals.get(n)!.t; attributes.push({ name: n, type: t, location: loc }); loc += isMat(t) || 1; }
  const passed = [...f.inputs].filter((n) => V.globals.get(n)?.q === 'out').map((n, i) => ({ n, t: F.globals.get(n)!.t, i, how: F.globals.get(n)!.flat || V.globals.get(n)!.flat ? ' @interpolate(flat)' : F.globals.get(n)!.centroid ? ' @interpolate(perspective, centroid)' : '' }));

  const need = (w: Writer) => new Set([...w.structNames, ...Object.keys(made)]);
  const head = (w: Writer) => {
    const s = [...structs].filter(([n]) => need(w).has(n)).map(([n, x]) => `struct ${n}_ { ${(made[n] ? made[n].map((y) => `@align(16) ${y.name}_: ${fieldType(y, structs)}`) : x.map((y) => `${y.n}_: ${ty(y.t)}`)).join(', ')} }`);
    const pics = pictures.filter((p) => w.pictures.has(p.name)).map((p) => { const k = PICS[p.type]; if (!k) throw new Error(`glsl: ${p.type}`); return `@group(0) @binding(${p.binding}) var ${p.name}_: ${k[0]};\n@group(0) @binding(${p.binding + 1}) var ${p.name}_s: ${k[1]};`; });
    const b = [...w.builtins].map((n) => `var<private> ${n}: ${ty(BUILT[n].t)};`);
    return ['diagnostic(off, derivative_uniformity);', ...s, `struct Numbers { ${fields.map((x) => `@align(16) ${x.name}_: ${fieldType(x, structs)}`).join(', ')} }`, '@group(0) @binding(0) var<uniform> U: Numbers;', ...pics, ...b].join('\n');
  };
  const point = f.builtins.has('gl_PointCoord');
  const between = passed.map((p) => `@location(${p.i})${p.how} ${p.n}_: ${ty(p.t)}`).concat(point ? [`@location(${passed.length}) xPoint: vec2f`] : []);
  const ins = attributes.flatMap((a) => (isMat(a.type) ? Array.from({ length: isMat(a.type) }, (_, k) => `@location(${a.location + k}) i_${a.name}${k}: vec${isMat(a.type)}f`) : [`@location(${a.location}) i_${a.name}: ${ty(a.type)}`]));
  const take = attributes.map((a) => `${a.name}_ = ${isMat(a.type) ? `${ty(a.type)}(${Array.from({ length: isMat(a.type) }, (_, k) => `i_${a.name}${k}`).join(', ')})` : `i_${a.name}`};`);
  if (v.builtins.has('gl_VertexID') || opt.points) ins.push('@builtin(vertex_index) xV: u32');
  if (v.builtins.has('gl_InstanceID')) ins.push('@builtin(instance_index) xI: u32');
  const vertex = `${head(v)}
struct Out { @builtin(position) at: vec4f${between.map((b) => `, ${b}`).join('')} }
${vBody}
@vertex fn vertexMain(${ins.join(', ')}) -> Out {
  ${v.builtins.has('gl_VertexID') ? 'gl_VertexID = i32(xV); ' : ''}${v.builtins.has('gl_InstanceID') ? 'gl_InstanceID = i32(xI); ' : ''}${take.join(' ')}
  main_();
  var o: Out; o.at = vec4f(gl_Position.xy, (gl_Position.z + gl_Position.w) * 0.5f, gl_Position.w);
  ${passed.map((p) => `o.${p.n}_ = ${p.n}_;`).join(' ')}
  ${opt.points ? `let xq = vec2f(select(-1.0f, 1.0f, xV == 1u || xV == 2u || xV == 4u), select(-1.0f, 1.0f, xV == 2u || xV == 4u || xV == 5u));
  if (gl_Position.w <= 0.0f) { o.at = vec4f(2.0f, 2.0f, 2.0f, 1.0f); } else { o.at = vec4f(o.at.xy + xq * gl_PointSize / U.xView_.xy * o.at.w, o.at.zw); }
  ${point ? 'o.xPoint = vec2f(xq.x * 0.5f + 0.5f, 0.5f - xq.y * 0.5f);' : ''}` : ''}
  return o;
}`;
  const outName = [...F.globals.values()].find((g) => g.q === 'out')!.n;
  const fIn = [...between, ...(f.builtins.has('gl_FragCoord') ? ['@builtin(position) xAt: vec4f'] : []), ...(f.builtins.has('gl_FrontFacing') ? ['@builtin(front_facing) xFront: bool'] : [])];
  const fragment = `${head(f)}
${fBody}
@fragment fn fragmentMain(${fIn.map((s) => s.replace(/(\w+)_: /, 'i_$1: ')).join(', ')}) -> @location(0) vec4f {
  ${f.builtins.has('gl_FragCoord') ? 'gl_FragCoord = vec4f(xAt.x, U.xView_.y - xAt.y, xAt.zw); ' : ''}${f.builtins.has('gl_FrontFacing') ? 'gl_FrontFacing = xFront; ' : ''}${point ? 'gl_PointCoord = xPoint; ' : ''}${passed.map((p) => `${p.n}_ = i_${p.n};`).join(' ')}
  main_();
  return ${outName}_;
}`;
  return { vertex, fragment, uniforms: fields, size: up16(size), structs: made, pictures, attributes };
}
