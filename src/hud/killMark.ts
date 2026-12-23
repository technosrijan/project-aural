/**
 * The mark a kill leaves under the crosshair, drawn on its own small canvas while it plays and not at
 * all otherwise. Aural is about sound, so a kill rings: a flash, a circle of bars that jumps like a
 * loud note and settles, and in it the figure you brought down, cut in two (a headshot takes the head
 * clean off). Each kill of a streak lights one more segment round the rim and throws more sparks.
 * Everything runs off the moment of the kill, so sound, picture and the fall stay together:
 *   0 ms flash and knock, 45 ms the bars at full height, 70 to 130 ms the cut, 350 ms settled, then it leaves.
 */
export const MARK = 96;                    // css px, square
const BARS = 44, R = 23;
const HOT = '#ff5964', GOLD = '#ffcb52', PALE = '#ffffff', COOL = '#46f0dc';
const TAU = Math.PI * 2;
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const out3 = (x: number) => 1 - (1 - clamp(x)) ** 3;
/** past its end by a tenth, then back: a stamp landing */
const back = (x: number) => { const t = clamp(x) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };

export class KillMark {
  readonly el: HTMLCanvasElement;
  private readonly c: CanvasRenderingContext2D | null;
  private readonly k: number;
  private at = -1; private life = 1100;
  private head = false; private n = 1;
  private readonly wave = new Float32Array(BARS);
  private readonly bits = new Float32Array(26 * 4);  // angle, speed, size, spin

  constructor() {
    this.el = document.createElement('canvas');
    this.el.className = 'c-mark';
    this.k = Math.min(3, window.devicePixelRatio || 2);
    this.el.width = this.el.height = Math.round(MARK * this.k);
    this.c = this.el.getContext('2d');
  }

  get playing(): boolean { return this.at >= 0; }

  hit(now: number, head: boolean, streak: number): void {
    this.at = now; this.head = head; this.n = Math.max(1, Math.min(5, streak)); this.life = this.n >= 2 ? 1500 : 1100;
    // the shape of the ring: two slow waves and a little chance, never the same twice
    const a = Math.random() * TAU, b = Math.random() * TAU;
    for (let i = 0; i < BARS; i++) { const u = (i / BARS) * TAU; this.wave[i] = 0.25 + 0.45 * Math.abs(Math.sin(u * 2.5 + a) * Math.cos(u * 1.5 + b)) + 0.3 * Math.random(); }
    for (let i = 0; i < 26; i++) { this.bits[i * 4] = Math.random() * TAU; this.bits[i * 4 + 1] = 0.35 + 0.65 * Math.random(); this.bits[i * 4 + 2] = 1.4 + 2.4 * Math.random(); this.bits[i * 4 + 3] = (Math.random() - 0.5) * 9; }
    this.el.style.visibility = 'visible';
  }

  update(now: number): void {
    if (this.at < 0) return;
    const t = now - this.at;
    if (t > this.life) { this.at = -1; this.el.style.visibility = 'hidden'; return; }
    this.draw(t);
  }

  stop(): void { this.at = -1; this.el.style.visibility = 'hidden'; }

  draw(t: number): void {
    const c = this.c; if (!c) return;
    const hue = this.head ? GOLD : HOT, leave = clamp((t - (this.life - 190)) / 190);
    c.setTransform(this.k, 0, 0, this.k, 0, 0);
    c.clearRect(0, 0, MARK, MARK);
    c.translate(MARK / 2, MARK / 2);
    c.globalAlpha = 1 - leave * leave;
    const land = back(t / 120) * (1 + leave * 0.18);
    c.save();
    c.scale(land, land);
    // a dark seat, so it reads over a bright street
    c.fillStyle = 'rgba(7, 10, 16, 0.62)';
    c.beginPath(); c.arc(0, 0, R - 2.5, 0, TAU); c.fill();
    // the ring of bars: up at once, ringing down
    const loud = Math.exp(-Math.max(0, t - 45) / 95), up = out3(t / 45);
    c.lineWidth = 1.7; c.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = pass && this.n >= 5 ? COOL : hue;
      c.beginPath();
      for (let i = pass; i < BARS; i += 2) {
        const u = (i / BARS) * TAU, x = Math.cos(u), y = Math.sin(u);
        const len = 2.4 + up * loud * this.wave[i] * (15 + this.n * 1.5) * (0.75 + 0.25 * Math.cos(t * 0.09 + i * 1.3));
        c.moveTo(x * R, y * R); c.lineTo(x * (R + len), y * (R + len));
      }
      c.stroke();
    }
    this.figure(c, t, hue);
    c.restore();
    // one more segment for each kill of the streak, the newest one flaring
    if (this.n >= 2) {
      const gap = 0.36, from = -Math.PI / 2 - ((this.n - 1) * gap) / 2; // over the top, clear of the words below
      for (let i = 0; i < this.n; i++) {
        const last = i === this.n - 1, on = last ? back((t - 90) / 130) : 1; if (on <= 0) continue;
        c.lineWidth = last ? 3 + 4 * Math.exp(-Math.max(0, t - 90) / 90) : 3;
        c.strokeStyle = last && t < 230 ? PALE : GOLD; c.lineCap = 'butt';
        const mid = from + i * gap;
        c.beginPath(); c.arc(0, 0, R + 11 + leave * 3, mid - 0.14 * on, mid + 0.14 * on); c.stroke();
      }
    }
    // sparks thrown off the cut
    const q = clamp((t - 60) / 420), many = Math.min(26, (this.head ? 13 : 8) + this.n * 3);
    if (q > 0 && q < 1) {
      const fly = out3(q);
      for (let i = 0; i < many; i++) {
        const a = this.bits[i * 4], d = R - 4 + fly * 27 * this.bits[i * 4 + 1], s = this.bits[i * 4 + 2] * (1 - q), w = a + this.bits[i * 4 + 3] * q;
        const x = Math.cos(a) * d, y = Math.sin(a) * d + 9 * q * q;
        c.fillStyle = i % 3 ? hue : PALE;
        c.beginPath(); c.moveTo(x + Math.cos(w) * s * 1.7, y + Math.sin(w) * s * 1.7); c.lineTo(x + Math.cos(w + 2.3) * s, y + Math.sin(w + 2.3) * s); c.lineTo(x + Math.cos(w - 2.3) * s, y + Math.sin(w - 2.3) * s); c.fill();
      }
    }
    // the first instant: light
    if (t < 90) {
      const f = 1 - t / 90, g = c.createRadialGradient(0, 0, 0, 0, 0, 44);
      g.addColorStop(0, `rgba(255,255,255,${(0.95 * f).toFixed(3)})`); g.addColorStop(0.4, `rgba(255,236,210,${(0.55 * f).toFixed(3)})`); g.addColorStop(1, 'rgba(255,200,160,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 44, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }

  /** head and shoulders, whole until the cut, then sliding apart along it */
  private figure(c: CanvasRenderingContext2D, t: number, hue: string): void {
    const cut = out3((t - 80) / 110), body = () => { c.beginPath(); c.moveTo(-11.5, 14); c.bezierCurveTo(-11.5, 5, -7, 1.6, 0, 1.6); c.bezierCurveTo(7, 1.6, 11.5, 5, 11.5, 14); c.closePath(); c.fill(); };
    const skull = (x: number, y: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill(); c.restore(); };
    c.save();
    c.beginPath(); c.arc(0, 0, R - 2.5, 0, TAU); c.clip();
    c.fillStyle = PALE;
    if (this.head) {
      // the head breaks into rings of a struck note and is gone; the shoulders stay
      body();
      if (cut < 1) { c.globalAlpha *= 1 - cut; skull(cut * 5, -6.4 - cut * 7, 0); c.globalAlpha /= Math.max(1e-3, 1 - cut); }
      c.strokeStyle = hue; c.lineWidth = 2;
      for (let i = 0; i < 2; i++) { const r = 6 * Math.min(1, cut * 1.4) - i * 3.4 * cut; if (r > 0.4) { c.beginPath(); c.arc(0, -6.4, r, 0, TAU); c.stroke(); } }
    } else {
      for (const side of [-1, 1]) {
        c.save();
        // the two halves either side of a line from upper right to lower left
        c.beginPath(); c.moveTo(26, -20); c.lineTo(-26, 20); c.lineTo(-26 * 1, 20 + side * 60); c.lineTo(26, -20 + side * 60); c.closePath(); c.clip();
        c.translate(side * 3.2 * cut, side * 2.1 * cut);
        if (side > 0 && cut > 0) c.globalAlpha *= 1 - 0.45 * cut;
        body(); skull(0, -6.4, 0);
        c.restore();
      }
    }
    // the cut itself: a bright line that crosses in a few hundredths of a second
    const w = clamp((t - 66) / 46);
    if (w > 0 && t < 260) {
      c.strokeStyle = this.head ? GOLD : PALE; c.lineWidth = 2.6 * (1 - clamp((t - 112) / 148)); c.lineCap = 'round';
      if (c.lineWidth > 0.05 && t < 258) { c.beginPath(); c.moveTo(24, -18.5); c.lineTo(24 - 48 * w, -18.5 + 37 * w); c.stroke(); }
    }
    c.restore();
  }
}
