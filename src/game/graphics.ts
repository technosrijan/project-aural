/**
 * The picture, in numbers: what each choice in Settings stands for, and what the renderer is given for it.
 * What the player picks stays as it is through a match. Only the auto-adjust switch (autoTune.ts) lets anything move.
 */

/** What the renderer draws with. */
export interface Graphics { dynamicResolution: boolean; renderScale: number; minScale: number; maxDpr: number; msaa: boolean; sharpen: number;
  /** the map drawn the lighter way (worldMesh.ts) */
  light?: boolean;
  /** without anti-aliasing: slanted edges smoothed in the last step, everything else still sharpened */
  smooth?: boolean;
  /** the same, but each slanted edge is followed to both its ends, so long shallow ones run as straight as with samples (EDGES in render/gameRenderer.ts) */
  edges?: boolean }

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY: Record<QualityName, { maxDpr: number; msaa: boolean; sharpen: number }> = {
  low: { maxDpr: 1.5, msaa: false, sharpen: 0.55 },
  medium: { maxDpr: 1.75, msaa: false, sharpen: 0.5 },
  high: { maxDpr: 2, msaa: true, sharpen: 0.45 },
  ultra: { maxDpr: 3, msaa: true, sharpen: 0.35 },
};

/** The steps auto-adjust goes down by, from High. (Ultra is one above the first: level -1.) */
export const LEVELS: { name: string; g: Graphics }[] = [
  { name: 'High', g: { dynamicResolution: true, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 } },
  { name: 'High', g: { dynamicResolution: true, renderScale: 1, minScale: 0.75, maxDpr: 2, msaa: false, sharpen: 0.45, light: true, smooth: true } },
  { name: 'Medium', g: { dynamicResolution: true, renderScale: 1, minScale: 0.6, maxDpr: 1.75, msaa: false, sharpen: 0.5, light: true, smooth: true } },
  { name: 'Low', g: { dynamicResolution: true, renderScale: 1, minScale: 0.6, maxDpr: 1.5, msaa: false, sharpen: 0.55, light: true, smooth: true } },
];

type Picked = Pick<Graphics, 'dynamicResolution' | 'renderScale' | 'minScale' | 'maxDpr' | 'msaa' | 'sharpen'>;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** The quality these numbers are, or null for numbers of the player's own. Anti-aliasing is a switch by itself. */
export function qualityOf(r: Picked): QualityName | null {
  return (Object.keys(QUALITY) as QualityName[]).find((k) => near(QUALITY[k].maxDpr, r.maxDpr) && near(QUALITY[k].sharpen, r.sharpen) && near(r.renderScale, 1)) ?? null;
}
/** Which step a pick stands on: auto-adjust never goes above it. */
export function levelOf(r: Pick<Picked, 'maxDpr' | 'msaa'>): number {
  return r.maxDpr > 2 ? -1 : r.maxDpr === 2 ? (r.msaa ? 0 : 1) : r.maxDpr >= 1.7 ? 2 : 3;
}
/** A step as the numbers Settings keeps. */
export function pickFor(level: number): { maxDpr: number; msaa: boolean; sharpen: number } {
  const { maxDpr, msaa, sharpen } = LEVELS[level].g;
  return { maxDpr, msaa, sharpen };
}
/**
 * The new edges, on trial (Settings, Graphics, Edges): High with anti-aliasing on is drawn without samples, everything else the
 * same, and its edges are followed in the last step. On an iPhone 15 the samples cost about 90 frames a minute, their trip
 * through memory alone (measured 30 Dec 2026 with game/waysTest.ts), and nothing else in the picture pays for that.
 */
export const edgesOn = (g: Graphics): Graphics => (g.msaa && g.maxDpr <= 2 ? { ...g, msaa: false, light: false, smooth: true, edges: true } : g);

/** What the renderer draws for a pick. Without anti-aliasing the map is painted the lighter way and edges are smoothed at the end. */
export function lookOf(r: Picked, adjust: boolean): Graphics {
  const { dynamicResolution, renderScale, minScale, maxDpr, msaa, sharpen } = r, plain = { maxDpr, msaa, sharpen, light: !msaa && maxDpr <= 2, smooth: !msaa };
  return adjust ? { ...plain, dynamicResolution: true, renderScale: 1, minScale: LEVELS[levelOf(r)]?.g.minScale ?? 0.9 } : { ...plain, dynamicResolution, renderScale, minScale };
}

/** the longest a picture may take to draw (ms) for a frame rate to be safe on it: a fight costs more than the lobby's street, and a phone gets warm */
export const roomAt = (fps: number): number => (1000 / fps - 1.5) / 1.25;
/**
 * The first pick for a new phone, by what a picture really costs on it: the best graphics that hold 60, and only if
 * none does, the next rate down. `rates`: what the screen can show; `from`: the first guess; `cost`: draws a few at a
 * step and says how long one took (ms).
 */
export async function firstPick(rates: number[], from: number, cost: (level: number) => Promise<number>): Promise<{ level: number; fps: number }> {
  const known: number[] = [], usual = rates.filter((r) => r <= 61);
  for (const fps of usual.length ? usual : rates.slice(-1)) for (let l = from; l < LEVELS.length; l++) if ((known[l] ??= await cost(l)) <= roomAt(fps)) return { level: l, fps };
  return { level: LEVELS.length - 1, fps: rates[rates.length - 1] };
}
