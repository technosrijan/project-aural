import { defineConfig } from 'vite';
import game from './vite.config';

/**
 * The WebGPU test (webgpu-test.html) is built on its own, after the game and next to it, so the game's files, their size
 * and the copy saved for playing offline are the same as without it.
 */
const { base, define } = game as any;
export default defineConfig({
  base, define, publicDir: false,
  build: { target: 'es2022', emptyOutDir: false, rollupOptions: { input: { webgputest: 'webgpu-test.html' } } },
});
