/**
 * What phones send each other during a match, packed into small binary messages.
 *
 * Guest -> host, every tick on the fast channel: its last few inputs (repeated, so a
 * lost packet costs nothing) and the moment of the host's world it was looking at.
 * Host -> guest, every other tick on the fast channel: a world update. Round events,
 * the roster and lobby messages go on the reliable channel.
 */

export const enum Msg {
  Input = 1,
  Snap = 2,
  Events = 3,
  /** JSON on the reliable channel: lobby, roster, start, leave */
  Json = 4,
  Ping = 5,
  Pong = 6,
  /** nothing but "still here", so a quiet link means a dead one */
  Here = 7,
}

export interface NetInput {
  tick: number; moveX: number; moveY: number; yaw: number; pitch: number; buttons: number; buy: number;
  /** host only: the moment of the world they were looking at, and how far behind (ticks) they saw themselves */
  seenAt?: number; selfLag?: number;
}

const INPUT_BYTES = 4 + 1 + 1 + 2 + 2 + 2 + 1; // 13
const HEAD = 7;
export const INPUT_REDUNDANCY = 5;
/** most inputs sent again in one packet */
export const MAX_AGAIN = 18;

/** [Msg.Input][n][viewTick f32][selfLag u8, 1/64 ticks] then n inputs, newest last. */
export function encodeInputs(list: readonly NetInput[], viewTick: number, selfLag = 0): ArrayBuffer {
  const n = Math.min(list.length, 255);
  const buf = new ArrayBuffer(HEAD + n * INPUT_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, Msg.Input); v.setUint8(1, n); v.setFloat32(2, viewTick);
  v.setUint8(6, Math.max(0, Math.min(255, Math.round((selfLag || 0) * 64))));
  let o = HEAD;
  for (let i = list.length - n; i < list.length; i++) {
    const c = list[i];
    v.setUint32(o, c.tick); o += 4;
    v.setInt8(o++, Math.round(Math.max(-1, Math.min(1, c.moveX)) * 127));
    v.setInt8(o++, Math.round(Math.max(-1, Math.min(1, c.moveY)) * 127));
    v.setUint16(o, Math.round(((c.yaw % TAU) + TAU) % TAU / TAU * 65535)); o += 2;
    v.setInt16(o, Math.round(Math.max(-1.6, Math.min(1.6, c.pitch)) / 1.6 * 32767)); o += 2;
    v.setUint16(o, c.buttons & 0xffff); o += 2;
    v.setUint8(o++, c.buy & 0xff);
  }
  return buf;
}

const TAU = Math.PI * 2;

export function decodeInputs(buf: ArrayBuffer): { viewTick: number; selfLag: number; list: NetInput[] } | null {
  const v = new DataView(buf);
  if (v.byteLength < HEAD || v.getUint8(0) !== Msg.Input) return null;
  const n = v.getUint8(1);
  if (v.byteLength < HEAD + n * INPUT_BYTES) return null;
  const viewTick = v.getFloat32(2);
  const selfLag = v.getUint8(6) / 64;
  const list: NetInput[] = [];
  let o = HEAD;
  for (let i = 0; i < n; i++) {
    const tick = v.getUint32(o); o += 4;
    const moveX = v.getInt8(o++) / 127, moveY = v.getInt8(o++) / 127;
    let yaw = (v.getUint16(o) / 65535) * TAU; o += 2;
    if (yaw > Math.PI) yaw -= TAU;
    const pitch = (v.getInt16(o) / 32767) * 1.6; o += 2;
    const buttons = v.getUint16(o); o += 2;
    const buy = v.getUint8(o++);
    list.push({ tick, moveX, moveY, yaw, pitch, buttons, buy });
  }
  return { viewTick, selfLag, list };
}

/** A growable little writer/reader pair for the world update and event batches. */
export class Writer {
  buf = new ArrayBuffer(2048);
  v = new DataView(this.buf);
  o = 0;
  reset(): this { this.o = 0; return this; }
  private need(n: number): void {
    if (this.o + n <= this.buf.byteLength) return;
    const nb = new ArrayBuffer(Math.max(this.buf.byteLength * 2, this.o + n));
    new Uint8Array(nb).set(new Uint8Array(this.buf, 0, this.o));
    this.buf = nb; this.v = new DataView(nb);
  }
  u8(x: number): void { this.need(1); this.v.setUint8(this.o++, x & 0xff); }
  i8(x: number): void { this.need(1); this.v.setInt8(this.o++, Math.max(-128, Math.min(127, x | 0))); }
  u16(x: number): void { this.need(2); this.v.setUint16(this.o, Math.max(0, Math.min(65535, x | 0))); this.o += 2; }
  i16(x: number): void { this.need(2); this.v.setInt16(this.o, Math.max(-32768, Math.min(32767, x | 0))); this.o += 2; }
  u32(x: number): void { this.need(4); this.v.setUint32(this.o, x >>> 0); this.o += 4; }
  i32(x: number): void { this.need(4); this.v.setInt32(this.o, x | 0); this.o += 4; }
  f32(x: number): void { this.need(4); this.v.setFloat32(this.o, x); this.o += 4; }
  /** angle in radians as 16 bits */
  ang(x: number): void { this.u16(Math.round((((x % TAU) + TAU) % TAU) / TAU * 65535)); }
  /** a copy of what's written */
  bytes(): ArrayBuffer { return this.buf.slice(0, this.o); }
}

export class Reader {
  v: DataView;
  o = 0;
  constructor(buf: ArrayBuffer) { this.v = new DataView(buf); }
  get left(): number { return this.v.byteLength - this.o; }
  u8(): number { return this.v.getUint8(this.o++); }
  i8(): number { return this.v.getInt8(this.o++); }
  u16(): number { const x = this.v.getUint16(this.o); this.o += 2; return x; }
  i16(): number { const x = this.v.getInt16(this.o); this.o += 2; return x; }
  u32(): number { const x = this.v.getUint32(this.o); this.o += 4; return x; }
  i32(): number { const x = this.v.getInt32(this.o); this.o += 4; return x; }
  f32(): number { const x = this.v.getFloat32(this.o); this.o += 4; return x; }
  ang(): number { let a = (this.u16() / 65535) * TAU; if (a > Math.PI) a -= TAU; return a; }
}

