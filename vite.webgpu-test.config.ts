import { defineConfig } from 'vite';
import game from './vite.config';

/**
 * The WebGPU tests (webgpu-test.html, and webgpu-test-hanabi.html with the game's own map) are built on their own, after the game and next to it, so the game's files, their size
 * and the copy saved for playing offline are the same as without them. Every file of theirs starts with its name.
 */
const { base, define } = game as any;
const names = { entryFileNames: 'assets/webgpu-test-[name]-[hash].js', chunkFileNames: 'assets/webgpu-test-[name]-[hash].js', assetFileNames: 'assets/webgpu-test-[name]-[hash][extname]' };
export default defineConfig({
  base, define, publicDir: false, worker: { format: 'es', rollupOptions: { output: names } },
  build: { target: 'es2022', emptyOutDir: false, rollupOptions: { input: { scene: 'webgpu-test.html', hanabi: 'webgpu-test-hanabi.html' }, output: names } },
});
