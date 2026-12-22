/**
 * Builds sounds off the main thread, so filling in the guns you don't start with and the
 * map's background never costs a frame. Receives { id, sound, sampleRate } for a gun and
 * answers with the raw samples of three near takes and one far take, or { ambience: map }
 * and answers with the background loop's two channels (audio.ts turns them into buffers).
 */
import type { GunSound } from '../arsenal/catalog';
import { makeShot, type BufferMaker } from './gunVoice';
import { makeAmbience } from './worldVoice';

class Raw {
  readonly data: Float32Array[];
  constructor(n: number, readonly length: number) { this.data = Array.from({ length: n }, () => new Float32Array(length)); }
  get numberOfChannels(): number { return this.data.length; }
  getChannelData(ch: number): Float32Array { return this.data[ch]; }
}

export type SoundJob = { id: number; sound: GunSound; sampleRate: number } | { ambience: string };
self.onmessage = (e: MessageEvent<SoundJob>) => {
  const post = (m: unknown, a: Float32Array[]) => (self as unknown as Worker).postMessage(m, a.map((x) => x.buffer));
  if ('ambience' in e.data) { const loop = makeAmbience(e.data.ambience); post({ loop }, loop); return; }
  const { id, sound, sampleRate } = e.data;
  const maker: BufferMaker & { createBuffer(n: number, l: number, sr: number): Raw } = { sampleRate, createBuffer: (n, l) => new Raw(n, l) };
  const near = [0, 1, 2].map((k) => makeShot(maker, sound, 211 + id * 97 + k * 31).data);
  const far = makeShot(maker, sound, 503 + id * 13, true).data;
  post({ id, near, far }, [...near.flat(), ...far]);
};
