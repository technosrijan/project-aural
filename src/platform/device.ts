import type { Tuning } from '../config/tuning';

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
export const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
export const isTouch = navigator.maxTouchPoints > 0;
/** iOS Home Screen web app (or any display-mode: standalone PWA) */
export const isStandalone = (navigator as any).standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches;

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
      'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);' +
      'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
  const t = parseFloat(cs.paddingTop) || 0, b = parseFloat(cs.paddingBottom) || 0;
  out.left = l; out.top = t;
  out.width = Math.max(1, window.innerWidth - l - r);
  out.height = Math.max(1, window.innerHeight - t - b);
  return out;
}

/** Current landscape orientation angle: 90 (home button / Dynamic Island on the left) or 270, or 0/180. */
export function orientationAngle(): number {
  const so = (screen as any).orientation;
  if (so && typeof so.angle === 'number') return so.angle;
  const wo = (window as any).orientation;
  return typeof wo === 'number' ? (wo + 360) % 360 : 0;
}
