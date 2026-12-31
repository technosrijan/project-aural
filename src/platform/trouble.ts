import { mark } from '../debug/glitchLog';

/**
 * When something goes wrong. One error on its own is written down for the glitch report and the game goes on; only when the
 * game is really stuck (it never got to start, it fails on every frame, or the phone took the graphics chip away) does the
 * player get a card, in plain words, with a button that starts it again. A blank or frozen screen always says why.
 */
let up = false, whys: string[] = [], again: () => void = () => location.reload();

function card(title: string, say: string, on = false): void {
  if (up) return;
  up = true; mark(`card: ${title}`);
  const el = document.createElement('div'), h = document.createElement('h2'), p = document.createElement('p'), row = document.createElement('div');
  el.className = 'bench-modal oops'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', title); el.style.zIndex = '10001';
  h.textContent = title; p.textContent = say;
  const button = (text: string, act: (b: HTMLButtonElement) => void, main = false) => { const b = document.createElement('button'); b.textContent = text; if (main) b.className = 'primary'; b.addEventListener('click', () => act(b)); row.appendChild(b); };
  button('Start again', () => again(), true);
  if (whys.length) button('Copy details', (b) => { void navigator.clipboard?.writeText(`${__BUILD_ID__}\n${navigator.userAgent}\n${whys.join('\n\n')}`).then(() => { b.textContent = 'Copied'; }, () => { p.textContent = whys[0]; }); });
  if (on) button('Carry on', () => { el.remove(); up = false; });
  el.append(h, p, row); document.body.appendChild(el);
}

/** started: the loading screen has gone, or will. restart: how to begin again (a friend's room is found again) */
export function watchTrouble(started: () => boolean, restart: () => void): void {
  let since = 0, run = 0, waiting = false;
  again = restart;
  const oops = (what: string) => {
    // (Safari's own chatter, and a script that isn't ours)
    if (/ResizeObserver loop|^Script error/.test(what)) return;
    if (whys.length < 5 && !whys.includes(what)) { whys.push(what); mark(what.split('\n').slice(0, 3).join(' < ').slice(0, 300)); }
    if (!started() && /WebGL/.test(what)) { card('This browser can’t draw Aural', 'It needs WebGL 2: an iPhone on iOS 15 or newer, or a current Chrome, Edge or Firefox.'); return; }
    if (!started()) {
      if (!waiting) { waiting = true; setTimeout(() => { if (!started()) card('Aural couldn’t start', 'Start it again. If that doesn’t help, close Aural, check that the phone has some free space and internet, and open it once more.'); }, 10_000); }
      return;
    }
    const now = performance.now();
    if (now - since > 3000) { since = now; run = 0; }
    if (++run >= 60) card('The game has stopped', 'Something went wrong and it can’t go on by itself. Your progress is saved.');
  };
  addEventListener('error', (e) => { if (e.error || e.message) oops(String(e.error?.stack || e.message)); });
  addEventListener('unhandledrejection', (e) => oops(String((e.reason as Error)?.stack || e.reason)));
}

/**
 * A phone short of memory can take the graphics chip away and give it back empty. Light, shadows and skins were painted on
 * it, so the game starts again: by itself in the lobby (once in a while: never over and over), with a word in a match.
 */
export function watchGraphics(canvas: HTMLCanvasElement, lost: () => boolean, drawnElsewhere: () => boolean, quiet: () => boolean): () => void {
  const KEY = 'aural:lostAt';
  const deal = () => {
    if (drawnElsewhere() || up) return;
    let last = 0; try { last = Number(sessionStorage.getItem(KEY)) || 0; sessionStorage.setItem(KEY, String(Date.now())); } catch { last = Date.now(); }
    if (quiet() && Date.now() - last > 60_000) { again(); return; }
    card('The picture was lost', 'The phone took the graphics chip away for a moment, which happens when it runs low on memory. Your progress is saved.' + (lost() ? '' : ' You can carry on, but parts of the picture may look wrong until you start again.'), !lost());
  };
  // (in the background nothing is drawn, and the phone often gives it back with the app; dealt with once someone is looking)
  const soon = () => setTimeout(() => { if (document.hidden) document.addEventListener('visibilitychange', () => { if (!document.hidden) deal(); }, { once: true }); else deal(); }, 600);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); soon(); });
  return deal;
}
