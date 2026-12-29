import { chromium, test } from '@playwright/test';
import { rough, type Rough } from './rough';
test('queue lab', async () => {
  test.setTimeout(400_000);
  const [host, port] = process.env.RELAY_TEST!.split(':');
  const nets: Record<string, Rough> = {
    calm: { delay: 40, jitter: 8, loss: 0.005, burst: 1 },
    busy: { delay: 60, jitter: 25, loss: 0.04, burst: 4 },
    slow: { delay: 60, jitter: 20, loss: 0.02, burst: 3, kbit: 160 },
    gaps: { delay: 45, jitter: 10, loss: 0.01, burst: 2, gaps: [[14000, 15000], [24000, 26000], [36000, 39000], [50000, 50600]] },
  };
  const ways = { now: { ch: { maxRetransmits: 0 }, gate: 65536 }, life: { ch: { maxPacketLifeTime: 150 }, gate: 65536 }, gate: { ch: { maxRetransmits: 0 }, gate: 1000 }, both: { ch: { maxPacketLifeTime: 150 }, gate: 1000 } };
  const jobs = [] as any[], ps = [] as any[];
  for (const [n, r] of Object.entries(nets)) for (const [w, c] of Object.entries(ways)) { const p = await rough({ host, port: +port }, r, 11); ps.push(p); jobs.push({ n, w, port: p.port, host, ...c, gaps: r.gaps ?? [] }); }
  const b = await chromium.launch({ channel: 'chrome', args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const page = await b.newPage(); await page.goto('http://localhost:4173/project-aural/net-test.html');
  const out = await page.evaluate(async (jobs) => {
    const run = async (j: any) => {
      const ice = [{ urls: `turn:${j.host}:${j.port}?transport=udp`, username: 'aural', credential: 'aural' }];
      const g = new RTCPeerConnection({ iceServers: ice, iceTransportPolicy: 'relay' }), h = new RTCPeerConnection();
      g.onicecandidate = (e) => { if (e.candidate) h.addIceCandidate(e.candidate); }; h.onicecandidate = (e) => { if (e.candidate) g.addIceCandidate(e.candidate); };
      const mk = (pc: RTCPeerConnection) => { const u = pc.createDataChannel('u', { negotiated: true, id: 0, ordered: false, ...j.ch }), r = pc.createDataChannel('r', { negotiated: true, id: 1 }); u.binaryType = r.binaryType = 'arraybuffer'; return { u, r }; };
      const G = mk(g), H = mk(h);
      const o = await g.createOffer(); await g.setLocalDescription(o); await h.setRemoteDescription(o); const a = await h.createAnswer(); await h.setLocalDescription(a); await g.setRemoteDescription(a);
      await Promise.race([new Promise((r) => { G.r.onopen = r; }), new Promise((r) => setTimeout(r, 12000))]);
      if (G.r.readyState !== 'open') return `${j.n} ${j.w} NEVER OPEN`;
      const side = (from: any, to: any, every: number, size: number) => {
        const s = { lat: [] as number[], n: 0, sent: 0, skip: 0, last: performance.now(), sil: [] as number[], stale: 0, look: 0, newest: 0, maxBuf: 0 };
        to.u.onmessage = (e: MessageEvent) => { const t = new DataView(e.data).getFloat64(0), now = performance.now(); s.lat.push(now - t); s.newest = Math.max(s.newest, t); if (now - s.last > 500) s.sil.push(Math.round(now - s.last)); s.last = now; };
        const id = setInterval(() => { s.n++; s.maxBuf = Math.max(s.maxBuf, from.u.bufferedAmount); if (from.u.bufferedAmount > j.gate) { s.skip++; return; } const b = new ArrayBuffer(size); new DataView(b).setFloat64(0, performance.now()); s.sent++; from.u.send(b); }, every);
        const lk = setInterval(() => { s.look++; if (s.newest && performance.now() - s.newest > 300) s.stale++; }, 20);
        return { s, stop: () => { clearInterval(id); clearInterval(lk); } };
      };
      const d = side(H, G, 1000 / 30, 420), u = side(G, H, 1000 / 60, 72);
      const ev = setInterval(() => H.r.send(new Uint8Array(150)), 120); G.r.onmessage = () => {};
      await new Promise((r) => setTimeout(r, 62000 - 0)); d.stop(); u.stop(); clearInterval(ev);
      const q = (l: number[], f: number) => { const x = [...l].sort((a, b) => a - b); return Math.round(x[Math.min(x.length - 1, Math.floor(f * x.length))] ?? -1); };
      const say = (k: string, x: any) => `${k} ms p50 ${q(x.s.lat, .5)} p95 ${q(x.s.lat, .95)} p99 ${q(x.s.lat, .99)} max ${q(x.s.lat, 1)} got ${x.s.lat.length}/${x.s.n} skip ${x.s.skip} old>300ms ${(100 * x.s.stale / x.s.look).toFixed(1)}% buf ${x.s.maxBuf} silences ${x.s.sil.join(',')}`;
      g.close(); h.close();
      return `${j.n.padEnd(5)} ${j.w.padEnd(5)} | ${say('down', d)} | ${say('up', u)}`;
    };
    return Promise.all(jobs.map((j: any) => run(j).catch((e) => `${j.n} ${j.w} ERR ${e}`)));
  }, jobs);
  console.log('LAB\n' + out.join('\n') + '\n' + ps.map((p, i) => `${jobs[i].n} ${jobs[i].w} ${p.st.lost}/${p.st.sent}`).join('; '));
  for (const p of ps) p.close(); await b.close();
});
