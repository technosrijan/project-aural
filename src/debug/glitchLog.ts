/**
 * What the game was doing, for a glitch nobody can film: the last couple of minutes of screen changes, resizes, late
 * frames, things arriving, and anything the browser complained about. Kept in memory only, in a fixed number of lines;
 * nothing is sent, the player copies it from Settings. No names, no room codes: only what's written here by hand.
 */
const LINES = 160, KEEP_MS = 180_000;
const at = new Float64Array(LINES), what: string[] = new Array(LINES).fill('');
let n = 0, lateAt = -1e9, lateN = 0, lateMost = 0;

export function mark(line: string): void {
  at[n % LINES] = performance.now(); what[n % LINES] = line; n++;
}

/** a late frame. A run of them inside a second is one line, so a slow stretch doesn't push everything else out */
export function markLate(ms: number): void {
  const now = performance.now();
  if (now - lateAt < 1000) { lateN++; lateMost = Math.max(lateMost, ms); what[lateLine % LINES] = `late frames: ${lateN}, longest ${Math.round(lateMost)} ms`; return; }
  lateAt = now; lateN = 1; lateMost = ms; lateLine = n;
  mark(`late frame: ${Math.round(ms)} ms`);
}
let lateLine = 0;

/** oldest first, in seconds before now */
export function lines(): string[] {
  const now = performance.now(), out: string[] = [];
  for (let k = Math.max(0, n - LINES); k < n; k++) if (now - at[k % LINES] < KEEP_MS) out.push(`-${((now - at[k % LINES]) / 1000).toFixed(1)} s  ${what[k % LINES]}`);
  return out;
}

/** Listens to the page and the picture. The canvas tells when Android takes the GPU away and gives it back. */
export function watch(canvas: HTMLCanvasElement): void {
  mark('opened');
  canvas.addEventListener('webglcontextlost', () => mark('graphics context LOST'));
  canvas.addEventListener('webglcontextrestored', () => mark('graphics context restored'));
  document.addEventListener('visibilitychange', () => mark(document.hidden ? 'app in the background' : 'app in front'));
  document.addEventListener('fullscreenchange', () => mark(document.fullscreenElement ? 'full screen on' : 'full screen off'));
  // (smaller than the screen: one of the phone's own bars is taking room)
  window.addEventListener('resize', () => mark(`window ${innerWidth}x${innerHeight} of ${screen.width}x${screen.height}`));
  window.addEventListener('error', (e) => mark(`error: ${String(e.message).slice(0, 160)}`));
  // three.js reports shader trouble here; nothing else in the game writes names or codes to it, and only its own lines are taken
  for (const k of ['warn', 'error'] as const) {
    const was = console[k].bind(console);
    console[k] = (...a: unknown[]) => { if (/^THREE\./.test(String(a[0]))) mark(`${k}: ${a.map(String).join(' ').slice(0, 220)}`); was(...a); };
  }
}
