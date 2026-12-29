import dgram from 'node:dgram';
/** One phone's mobile network, between it and the relay: delay, jitter, loss in bursts, silences, and a new address. */
export interface Rough { delay: number; jitter: number; loss: number; burst: number; gaps?: [number, number][]; kbit?: number }
export function rough(to: { port: number; host: string }, r: Rough, seed0 = 7) {
  let seed = seed0; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const t0 = Date.now(), front = dgram.createSocket('udp4'), ups = new Map<string, dgram.Socket>();
  const st = { sent: 0, lost: 0 };
  let mute = 0;
  const lane = () => { let bad = 0, free = 0, last = 0; return (go: () => void, size: number) => {
    const t = Date.now() - t0; st.sent++;
    if (t < mute || r.gaps?.some(([a, b]) => t >= a && t < b)) { st.lost++; return; }
    if (bad > 0) { bad--; st.lost++; return; }
    if (rnd() < r.loss / r.burst) { bad = Math.floor(rnd() * r.burst * 2 - 0.5); st.lost++; return; }
    let at = t + r.delay + (r.jitter ? -Math.log(1 - rnd() * 0.98) * r.jitter : 0);
    if (r.kbit) { free = Math.max(free, t) + size * 8 / r.kbit; if (free - t > 1500) { st.lost++; return; } at = Math.max(at, free + r.delay); }
    at = Math.max(at, last); last = at; // a phone network keeps the order
    setTimeout(go, Math.max(0, at - t));
  }; };
  const up = lane(), down = lane();
  front.on('message', (m, from) => {
    const k = `${from.address}:${from.port}`; let u = ups.get(k);
    if (!u) { u = dgram.createSocket('udp4'); u.on('message', (b) => down(() => { try { front.send(b, from.port, from.address); } catch { /* closed */ } }, b.length)); u.on('error', () => {}); ups.set(k, u); }
    const s = u; up(() => { try { s.send(m, to.port, to.host); } catch { /* closed */ } }, m.length);
  });
  return new Promise<{ port: number; st: typeof st; move(): void; silent(ms: number): void; close(): void }>((ok) => front.bind(0, '0.0.0.0', () => ok({ port: front.address().port, st,
    move: () => { for (const [k, u] of ups) { ups.delete(k); setTimeout(() => u.close(), 300); } },
    silent: (ms) => { mute = Date.now() - t0 + ms; },
    close: () => { front.close(); for (const u of ups.values()) try { u.close(); } catch { /* */ } } })));
}
