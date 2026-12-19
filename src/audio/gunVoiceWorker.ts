/**
 * Builds gun sounds off the main thread, so filling in the guns you don't start with
 * never costs a frame. Receives { id, sound, sampleRate }, answers with the raw
 * samples of three near takes and one far take (audio.ts turns them into buffers).
 */
import type { GunSound } from '../arsenal/catalog';
import { makeShot, type BufferMaker } from './gunVoice';

class Raw {
  readonly data: Float32Array[];
  constructor(n: number, readonly length: number) { this.data = Array.from({ length: n }, () => new Float32Array(length)); }
  get numberOfChannels(): number { return this.data.length; }
  getChannelData(ch: number): Float32Array { return this.data[ch]; }
}

self.onmessage = (e: MessageEvent<{ id: number; sound: GunSound; sampleRate: number }>) => {
  const { id, sound, sampleRate } = e.data;
  const maker: BufferMaker & { createBuffer(n: number, l: number, sr: number): Raw } = { sampleRate, createBuffer: (n, l) => new Raw(n, l) };
  const near = [0, 1, 2].map((k) => makeShot(maker, sound, 211 + id * 97 + k * 31).data);
  const far = makeShot(maker, sound, 503 + id * 13, true).data;
  const transfer = [...near.flat(), ...far].map((a) => a.buffer);
  (self as unknown as Worker).postMessage({ id, near, far }, transfer);
};
