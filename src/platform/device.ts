import { rotated, vh, vw } from './viewport';
import type { Tuning } from '../config/tuning';

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/i.test(navigator.userAgent);
export const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
export const isTouch = navigator.maxTouchPoints > 0;
/** iOS Home Screen web app (or any display-mode: standalone PWA) */
export const isStandalone = (navigator as any).standalone === true ||
  window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

/**
 * CSS pixels per physical centimetre, so sensitivity and button sizes mean the
 * same thing on every phone. iPhones render CSS px at 1/dpr of the panel:
 * @3x panels are ~460 ppi (153.3 CSS px/in), @2x panels ~326 ppi (163 px/in).
 * The 5.4" minis are 476 ppi. iPads are 264 ppi at @2x (132 px/in).
 */
export function estimatePxPerCm(): { value: number; source: string } {
  const dpr = window.devicePixelRatio || 1;
  const sw = Math.min(screen.width, screen.height), sh = Math.max(screen.width, screen.height);
  let ppi: number, source: string;
  if (isIPhone) {
    if (dpr >= 3) {
      if (sw === 375 && sh === 812) { ppi = 476 / 3; source = 'iPhone 5.4" (mini) @3x'; }
      else { ppi = 460 / 3; source = 'iPhone @3x'; }
    } else { ppi = 326 / 2; source = 'iPhone @2x'; }
  } else if (isIOS) {
    ppi = 264 / 2; source = 'iPad @2x';
  } else if (isTouch) {
    ppi = 160; source = 'touch device (nominal 160 px/in)';
  } else {
    ppi = 96; source = 'desktop (nominal 96 px/in)';
  }
  return { value: ppi / 2.54, source };
}

let cached = estimatePxPerCm();
export function pxPerCm(t: Tuning): number {
  return t.device.pxPerCmOverride > 0 ? t.device.pxPerCmOverride : cached.value;
}
export function pxPerCmSource(t: Tuning): string {
  return t.device.pxPerCmOverride > 0 ? 'manual override' : cached.source;
}

/** Safe-area insets in CSS px, read from a probe element styled with env(). */
export interface SafeRect { left: number; top: number; width: number; height: number; }
let probe: HTMLDivElement | null = null;
export function safeRect(out: SafeRect): SafeRect {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding-left:var(--sa-l);padding-right:var(--sa-r);' +
      'padding-top:var(--sa-t);padding-bottom:var(--sa-b);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  // tests can stand in for a phone's insets: window.__safe = [left, top, right, bottom]
  const f = (window as any).__safe as number[] | undefined;
  const l = f ? f[0] : parseFloat(cs.paddingLeft) || 0, r = f ? f[2] : parseFloat(cs.paddingRight) || 0;
  const t = f ? f[1] : parseFloat(cs.paddingTop) || 0, b = f ? f[3] : parseFloat(cs.paddingBottom) || 0;
  out.left = l; out.top = t;
  out.width = Math.max(1, vw() - l - r);
  out.height = Math.max(1, vh() - t - b);
  return out;
}

/** Says when the phone's own margins change by themselves: Android's bars can come and go without the page changing size. */
export function watchInsets(onChange: () => void): void {
  safeRect({ left: 0, top: 0, width: 0, height: 0 });
  // (the probe is all padding, so its outer box is the margins; the first report is often just the size it already had)
  const size = (): string => `${probe!.offsetWidth} ${probe!.offsetHeight}`;
  let was = size();
  new ResizeObserver(() => { const now = size(); if (now !== was) { was = now; onChange(); } }).observe(probe!, { box: 'border-box' });
}

/**
 * The part of the screen a game should use. iOS reports the same big inset on both long
 * sides, but only one has the Dynamic Island; the other side and the home bar at the
 * bottom are safe to play into, the way native shooters do. So keep the full inset on
 * the island's side and only a few pixels on the other side and the bottom.
 */
export function playRect(out: SafeRect): SafeRect {
  safeRect(out);
  const W = vw(), H = vh();
  let l = out.left, r = W - out.left - out.width;
  const t = out.top, b = H - out.top - out.height;
  // iOS's window.orientation is 90 when the phone is turned counterclockwise, which puts
  // the top of the phone (the island) on the left; -90 puts it on the right
  const wo = (window as any).orientation;
  const ang = typeof wo === 'number' ? (wo + 360) % 360 : orientationAngle();
  // a turned page (phone upright, see viewport.ts): the island is on the left and the home bar on the right
  if (rotated()) r = Math.min(r, 10);
  else if (Math.abs(l - r) < 2) {
    if (ang === 90) r = Math.min(r, 8);
    else if (ang === 270) l = Math.min(l, 8);
  }
  const bb = Math.min(b, 6);
  out.left = l; out.top = t;
  out.width = Math.max(1, W - l - r);
  out.height = Math.max(1, H - t - bb);
  return out;
}

const PR: SafeRect = { left: 0, top: 0, width: 1, height: 1 };
/** Writes the play insets to :root as --pl --pr --pt --pb (px) for the CSS. */
export function applyPlayInsets(): void {
  playRect(PR);
  const st = document.documentElement.style;
  st.setProperty('--pl', `${PR.left}px`);
  st.setProperty('--pr', `${Math.max(0, vw() - PR.left - PR.width)}px`);
  st.setProperty('--pt', `${PR.top}px`);
  st.setProperty('--pb', `${Math.max(0, vh() - PR.top - PR.height)}px`);
}

/** Current landscape orientation angle: 90 (home button / Dynamic Island on the left) or 270, or 0/180. */
export function orientationAngle(): number {
  const so = (screen as any).orientation;
  if (so && typeof so.angle === 'number') return so.angle;
  const wo = (window as any).orientation;
  return typeof wo === 'number' ? (wo + 360) % 360 : 0;
}
