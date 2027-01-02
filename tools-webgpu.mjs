import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu','--disable-features=WebRtcHideLocalIpsWithMdns'] }), pg = await br.newPage({ deviceScaleFactor: 2, viewport: { width: 852, height: 393 } });
  globalThis.__pg = pg; pg.setDefaultTimeout(280000); pg.on('console', (m) => { if (m.type() !== 'log') say('CON', m.text().slice(0, 700)); }); pg.on('pageerror', (e) => say('PAGE', e.message));
  const cap = (p, ms, w) => Promise.race([p, wait(ms).then(() => { throw new Error('no answer to ' + w.slice(0, 80)); })]);
  js = (script) => cap(pg.evaluate(`(()=>{${script}})()`), 40000, script); run = (body) => cap(pg.evaluate(`(async()=>{${body}})()`), 100000, body).catch((e) => 'ERR ' + e.message); open = (u) => pg.goto(u); picture = async () => (await cap(pg.screenshot(), 30000, 'picture')).toString('base64'); end = () => br.close();
} else {
  spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' }); for (let i = 0; i < 60; i++) { try { await fetch(B + '/status'); break; } catch { await wait(2000); } }
  const call = async (m, p, b, ms = 60000) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(ms) }); const j = await r.json(); if (j.value?.error) throw new Error(JSON.stringify(j.value).slice(0, 900)); return j.value; };
  let s; for (let i = 0; i < 6 && !s; i++) try { s = await call('POST', '/session', { capabilities: { alwaysMatch: MODE === 'sim' ? { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': process.argv[3] } : { browserName: 'Safari' } } }, 110000); } catch (e) { say('session', e.message); await wait(5000); }
  const S = `/session/${s.sessionId}`; say('on', s.capabilities.browserVersion, s.capabilities['safari:platformVersion']);
  await call('POST', S + '/timeouts', { script: 280000, pageLoad: 100000 });
  js = (script) => call('POST', S + '/execute/sync', { script, args: [] });
  run = (body) => call('POST', S + '/execute/async', { script: `const done=arguments[arguments.length-1];(async()=>{${body}})().then((v)=>done(v),(e)=>done('ERR '+(e&&e.stack||e)))`, args: [] }, 290000);
  open = (u) => call('POST', S + '/url', { url: u }, 110000); size = async (w, h) => { for (let i = 0, W2 = w, H2 = h + 60; i < 3; i++) { await call('POST', S + '/window/rect', { width: W2, height: H2, x: 0, y: 40 }).catch((e) => say(e.message)); await wait(500); const [a, b] = await js('return [innerWidth,innerHeight]'); say('window', a, b); W2 += w - a; H2 += h - b; } }; picture = () => call('GET', S + '/screenshot'); end = () => call('DELETE', S);
}
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 21 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  const VERS = process.env.VERS.split(' '), at = (v, u) => open(`http://localhost:${4173 + VERS.indexOf(v)}/project-aural/${u}`), V = VERS[VERS.length - 1], W = process.env.WHAT, pg = globalThis.__pg;
  await pg.addInitScript(() => { localStorage.setItem('aural.setup', '1'); window.__raf = []; const go = () => { window.__raf.push(performance.now()); requestAnimationFrame(go); }; requestAnimationFrame(go); window.__cover = []; const t = setInterval(() => { const c = document.getElementById('changing'); if (!c) return; clearInterval(t); new MutationObserver(() => window.__cover.push([Math.round(performance.now()), c.hidden ? 'hidden' : c.className || 'shown'])).observe(c, { attributes: true }); }, 50); });
  const st = () => js('const A=window.__aural;return JSON.stringify({...A.gpuState(),drawn:A.gfx.rendererName,made:A.gfx.gpu&&A.gfx.gpu.made,took:A.gfx.gpu&&A.gfx.gpu.took,late:A.gfx.gpu&&A.gfx.gpu.late,waiting:A.gfx.waiting&&A.gfx.waiting.count})');
  const up = () => until('return !!(window.__aural&&window.__aural.bootDone()&&window.__aural.gpuState().ready)', 90000), log = () => js('return JSON.stringify(window.__aural.log().filter(l=>/GPU|WebGL|engine|card|sharp|level|first pick/.test(l)).slice(-12))');
  const gaps = () => js('const r=window.__raf;let w=0;for(let i=1;i<r.length;i++)w=Math.max(w,r[i]-r[i-1]);return Math.round(w)');
  if (W.includes('state')) { for (const u of ['?map=hanabi', '?map=hanabi&webgpu=0', '?map=taj']) { await at(V, u); await up(); await wait(5000); say(u, await st()); say(u, await log()); save(`lobby-${u.replace(/\W/g, '')}.png`, 'x,' + await picture()); } }
  // the same places, drawn by each engine alone: nobody about, no wind
  if (W.includes('same')) for (const map of ['hanabi', 'jantar', 'taj', 'piazza', 'cayo', 'kora', 'relay', 'bazaar']) {
    const shots = {};
    for (const g of [0, 1]) {
      await at(V, `?map=${map}&webgpu=${g}&autostart=match&mode=practice`); await until('return !!(window.__aural&&window.__aural.gpuState().ready&&window.__aural.texturesReady())', 90000); await js("window.__aural.startBench&&0"); await wait(g ? 7000 : 7000);
      shots[g] = await run(`const A=window.__aural,g=A.gfx;A.stepFrames(1);const keep=g.scene.children.filter(c=>c.isLight||c===g.scene.children[2]||c===g.scene.children[3]||(c.isGroup&&c.children.length>20));g.scene.children.forEach(c=>{if(!keep.includes(c))c.visible=false});g.scene.traverse(o=>{for(const m of [o.material].flat())if(m&&m.uniforms)for(const k in m.uniforms)if(/time/i.test(k)&&typeof m.uniforms[k].value==='number')m.uniforms[k].value=0});
        const now=performance.now;performance.now=()=>1000;const out=[];for(let i=0;i<4;i++){const c=g.camera;c.position.set(i*7-10,1.7+i*1.2,10-i*9);c.rotation.set(-0.12,i*1.7,0);c.fov=60;c.updateProjectionMatrix();c.updateMatrixWorld();let p;const fov=c.fov;g.vignette=0;if(g.gpu){g.render(null);p=await g.gpu.read(to=>g.gpu.whole(()=>g.gpuFrame(g.gpu,null,to)))}else{g.render(null);const G=g.renderer.getContext(),w=g.width,h=g.height,raw=new Uint8Array(w*h*4);p=new Uint8Array(w*h*4);G.bindFramebuffer(G.FRAMEBUFFER,null);G.readPixels(0,0,w,h,G.RGBA,G.UNSIGNED_BYTE,raw);for(let y=0;y<h;y++)p.set(raw.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4)}
        const k=document.createElement('canvas');k.width=g.width;k.height=g.height;k.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.buffer),g.width,g.height),0,0);out.push(k.toDataURL('image/png'))}performance.now=now;return out`);
      if (typeof shots[g] === 'string') { say(map, g, shots[g].slice(0, 400)); break; }
    }
    if (!shots[1] || typeof shots[1] === 'string' || typeof shots[0] === 'string') continue;
    const r = await pg.evaluate(async ([a, b]) => { const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; }; const res = []; for (let k = 0; k < a.length; k++) { const x = await px(a[k]), y = await px(b[k]); let d = 0, far = 0; for (let i = 0; i < x.length; i += 4) { let m = 0; for (let c = 0; c < 3; c++) { const e = Math.abs(x[i + c] - y[i + c]); d += e; if (e > m) m = e; } if (m > 24) far++; } res.push([+(d / x.length * 4 / 3).toFixed(3), +(400 * far / x.length).toFixed(3)]); } return res; }, [shots[0], shots[1]]);
    say('same', map, 'mean difference, % of pixels far off:', JSON.stringify(r)); save(`${map}-gl.png`, shots[0][0]); save(`${map}-gpu.png`, shots[1][0]); save(`${map}-gl2.png`, shots[0][2]); save(`${map}-gpu2.png`, shots[1][2]);
  }
  if (W.includes('fail')) for (const rate of [1, 4]) {
    const cdp = await pg.context().newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    // while it starts
    await js('localStorage.removeItem("aural:webgpu")').catch(() => {}); const t = Date.now(); await at(V, '?map=hanabi&breakAt=start'); await until('return !!(window.__aural&&(window.__aural.gpuState().busy||window.__aural.gpuState().ready))', 30000); await js('0'); 
    await up(); say('slowed', rate, 'clean start', await js('return Math.round(performance.now())'), await st());
    // in the lobby
    await wait(4000); await js('window.__cover.length=0;window.__raf.length=0;window.__aural.gfx.gpu.device.destroy()'); await wait(300); save(`fail-lobby-${rate}-cover.png`, 'x,' + await picture()); await until('const s=window.__aural.gpuState();return !s.busy&&!s.holding&&!s.on', 60000); await wait(1500); say('slowed', rate, 'lost in the lobby', await js('return JSON.stringify(window.__cover)'), 'worst gap', await gaps(), await st()); save(`fail-lobby-${rate}.png`, 'x,' + await picture()); say(await log());
    await js('window.__raf.length=0'); await wait(4000); say('slowed', rate, 'after it, worst gap', await gaps());
    // in a match
    await js('localStorage.removeItem("aural:webgpu")'); await at(V, '?map=hanabi&autostart=match&mode=tdm&size=5'); await until('return !!(window.__aural&&window.__aural.gpuState().ready)', 90000); await wait(6000);
    await js('window.__cover.length=0;window.__t=[window.__aural.sim.tick];window.__aural.gfx.gpu.device.destroy();setTimeout(()=>window.__t.push(window.__aural.sim.tick),60);setTimeout(()=>window.__t.push(window.__aural.sim.tick),260)'); await wait(300); save(`fail-match-${rate}-cover.png`, 'x,' + await picture()); await until('const s=window.__aural.gpuState();return !s.busy&&!s.holding&&!s.on', 60000); await wait(5000); say('slowed', rate, 'lost in a match', await js('const o=(window.__cover.find(c=>c[1]==="out")||[0])[0],r=window.__raf;let w=0,n=0;for(let i=1;i<r.length;i++)if(r[i]>o+16){w=Math.max(w,r[i]-r[i-1]);if(r[i]-r[i-1]>25)n++}return JSON.stringify([window.__cover,window.__t,window.__aural.sim.tick,"worst gap once it is gone",Math.round(w),"over 25:",n])'), await st()); save(`fail-match-${rate}.png`, 'x,' + await picture());
    // picked in Settings, there and back
    await js('localStorage.removeItem("aural:webgpu")'); await at(V, '?map=hanabi'); await up(); await wait(3000); for (const gl of [true, false, true]) { await js(`window.__cover.length=0;const A=window.__aural;A.tuning.render.webgl=${gl};A.drawSystem()`); await wait(200); await until('const s=window.__aural.gpuState();return !s.busy&&!s.holding', 60000); await wait(1200); say('slowed', rate, 'picked', gl ? 'WebGL' : 'WebGPU', await js('return JSON.stringify(window.__cover)'), await st()); save(`picked-${gl ? 'gl' : 'gpu'}-${rate}.png`, 'x,' + await picture()); }
    await js('const A=window.__aural;A.tuning.render.webgl=false;localStorage.removeItem("aural.tuning.v2")');
    // a start that fails: the chip goes while it is made ready
    await pg.addInitScript(() => { if (!/breakAt=go/.test(location.search)) return; const P = GPUDevice.prototype, was = P.createRenderPipelineAsync; let n = 0; P.createRenderPipelineAsync = function (d) { if (++n === 20) this.destroy(); return was.call(this, d); }; });
    await at(V, '?map=hanabi&breakAt=go'); await up(); say('slowed', rate, 'failed start', await js('return Math.round(performance.now())'), await st(), await log()); save(`fail-start-${rate}.png`, 'x,' + await picture());
    await js('localStorage.removeItem("aural:webgpu")'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  if (W.includes('new')) { // a phone nobody has played on
    await at(V, '?map=hanabi'); await js('localStorage.clear();sessionStorage.clear()'); await pg.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); }); await at(V, '?map=hanabi'); await up(); say('new phone', await js('return Math.round(performance.now())'), await st(), await log(), await js('return JSON.stringify(window.__aural.tuning.render)')); await wait(2500); save('new.png', 'x,' + await picture()); }
  if (W.includes('friends')) for (const who of ['host', 'guest']) {
    const ctx = await pg.context().browser().newContext({ deviceScaleFactor: 2, viewport: { width: 852, height: 393 } }), host = await ctx.newPage(), guest = await ctx.newPage(), base = `http://localhost:4173/project-aural/`;
    for (const p of [host, guest]) { await p.addInitScript(() => localStorage.setItem('aural.setup', '1')); p.on('pageerror', (e) => say('PAGE', e.message)); }
    await host.goto(base + '?map=hanabi&sig=local'); await host.waitForFunction(() => window.__aural?.bootDone(), null, { timeout: 60000 }); await host.locator('.ss-act[data-a="friends"]').click(); await host.locator('.fr button[data-a="host"]').click();
    const code = (await host.locator('.fr-code').textContent({ timeout: 20000 })).trim(); await host.locator('.fr button[data-a="mode"][data-v="tdm"]').click();
    await guest.goto(base + `?map=hanabi&sig=local&join=${code}`); await host.locator('.fr-p', { hasNotText: 'host' }).filter({ hasText: /Player/ }).first().waitFor({ timeout: 60000 });
    await host.locator('.fr button[data-a="menu"]').click(); await wait(2000); await host.locator('.lobby .play').click(); await guest.waitForFunction(() => window.__aural?.sim?.net === 'client' && window.__aural.sim.actors.length >= 2, null, { timeout: 60000 }); await wait(8000);
    const one = who === 'host' ? host : guest, other = who === 'host' ? guest : host, see = () => { const A = window.__aural; return { tick: A.sim.tick, ...A.gpuState(), cover: !document.getElementById('changing').hidden, alive: A.sim.actors[0].alive, remote: A.sim.actors.filter((a) => a.remote).length, ping: document.getElementById('net-ping').textContent, drawn: A.gfx.rendererName }; };
    say('friends', who, 'before', JSON.stringify([await one.evaluate(see), await other.evaluate(see)]));
    await one.evaluate(() => window.__aural.gfx.gpu.device.destroy()); for (let i = 0; i < 9; i++) { await wait(350); say('friends', who, (i + 1) * 350, JSON.stringify((await Promise.all([one.evaluate(see), other.evaluate(see)])).map((s) => [s.tick, s.cover ? 'covered' : 'open', s.drawn, s.ping]))); }
    await wait(4000); say('friends', who, 'after', JSON.stringify([await one.evaluate(see), await other.evaluate(see)])); save(`friends-${who}.png`, 'x,' + (await one.screenshot()).toString('base64')); await ctx.close();
  }
  if (W.includes('look')) { const shot = async (n) => save(`look-${n}.png`, 'x,' + await picture());
    await at(V, '?map=hanabi'); await up(); await wait(4500); await shot('lobby'); await js("document.querySelector('.lb-tabs [data-tab=armory]').click()"); await wait(3500); await shot('armory'); await js("document.querySelector('.lb-tabs [data-tab=agents]').click()"); await wait(2500); await shot('agents'); await js("document.querySelector('.lb-tabs [data-tab=play]').click();window.__aural.lobbyParty([1,2,3])"); await wait(3000); await shot('party'); say('lobby', await st());
    for (const [map, gun] of [['hanabi', 0], ['taj', 3], ['cayo', 6], ['jantar', 9]]) { await at(V, `?map=${map}&autostart=match&mode=tdm&size=5&gun=${gun}`); await until('return !!(window.__aural&&window.__aural.gpuState().ready)', 90000); await wait(5500); const A = 'const A=window.__aural;';
      await js(A + "const s=A.sim,y=s.you.s,f=[-Math.sin(A.viewNow().yaw),-Math.cos(A.viewNow().yaw)];let k=0;for(const a of s.actors){if(a.index===0||!a.alive)continue;const d=3+k*0.8,o=(k%2?1:-1)*(0.7+k*0.25);a.s.pos.set(y.pos.x+f[0]*d-f[1]*o,y.pos.y,y.pos.z+f[1]*d+f[0]*o);a.s.prevPos.copy(a.s.pos);if(++k>5)break}"); await wait(80); await shot(map + '-agents');
      await js(A + "A.controls.fireHeld=true"); await wait(600); await shot(map + '-fire'); await js(A + "A.controls.fireHeld=false;A.controls.ads=true;const s=A.sim,y=s.you.s.pos,v=A.viewNow().yaw,f=[-Math.sin(v),-Math.cos(v)];s.smokes.cast(0,s.tick,y.x,y.y+1.5,y.z,y.x+f[0]*6,y.y,y.z+f[1]*6)"); await wait(1500); await shot(map + '-aim'); say(map, await st()); }
  }
  if (W.includes('hitch')) for (let n = 0; n < 6; n++) { await js('localStorage.removeItem("aural:webgpu")').catch(() => {}); await at(V, '?map=hanabi&autostart=match&mode=tdm&size=5'); await until('return !!(window.__aural&&window.__aural.gpuState().ready)', 90000); await wait(6000); await js("window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__lt.push([Math.round(e.startTime),Math.round(e.duration)]))).observe({type:'longtask'});window.__cover.length=0;window.__aural.gfx.gpu.device.destroy()"); await wait(300); await until('const s=window.__aural.gpuState();return !s.busy&&!s.holding&&!s.on', 60000); await wait(6000);
    say('hitch', n, await js('const o=(window.__cover.find(c=>c[1]==="out")||[0])[0],r=window.__raf,b=[];let k=0;for(let i=1;i<r.length;i++)if(r[i]>o+16&&r[i]-r[i-1]>25){k++;b.push(Math.round(r[i]-o)+":"+Math.round(r[i]-r[i-1]))}return JSON.stringify([window.__cover,"late",k,b.slice(0,14),"long",window.__lt.filter(x=>x[0]>o-2000).map(x=>Math.round(x[0]-o)+":"+x[1])])')); }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
