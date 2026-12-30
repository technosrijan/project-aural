import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] }), pg = await br.newPage({ deviceScaleFactor: 2, viewport: { width: 852, height: 393 } });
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
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 20 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  await globalThis.__pg.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  const MAPS = ('piazza bazaar relay kora').split(' ');
  const both = async (name, keep = true) => {
    const r = await run(`const A=window.__aural;if(!A.gfx.gpu)return 'no gpu: '+A.gpuState().why;const r=await A.gfx.bothWays();let d=0,far=0,lit=0;const n=r.gl.length/4;const x=new Uint8Array(r.gl.length);for(let i=0;i<r.gl.length;i+=4){let m=0;for(let k=0;k<3;k++){const y=Math.abs(r.gl[i+k]-r.gpu[i+k]);d+=y;if(y>m)m=y;x[i+k]=Math.min(255,y*6)}x[i+3]=255;if(m>24)far++;if(r.gpu[i]+r.gpu[i+1]+r.gpu[i+2]>60)lit++}
      const pic=(p)=>{const c=document.createElement('canvas');c.width=r.w;c.height=r.h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p),r.w,r.h),0,0);return c.toDataURL('image/jpeg',0.9)};window.__p=${keep}?[pic(r.gl),pic(r.gpu),pic(x)]:null;return {mean:+(d/n/3).toFixed(3),farPct:+(100*far/n).toFixed(3),litPct:+(100*lit/n).toFixed(1),draws:A.gfx.gpu&&A.gfx.gpu.draws,w:r.w,h:r.h}`);
    say(name, JSON.stringify(r)); if (keep && r && r.w) for (const [k, n] of [[0, 'gl'], [1, 'gpu'], [2, 'diff']]) save(`${name}-${n}.jpg`, await js(`return window.__p[${k}]`));
  };
  const state = () => js('const A=window.__aural;return JSON.stringify({...A.gpuState(),made:A.gfx.gpu&&A.gfx.gpu.made,late:A.gfx.gpu&&A.gfx.gpu.late})');
  for (const map of MAPS) {
    say('MAP', map);
    // the lobby
    await go(`?map=${map}&webgpu=1`); await until('return !!(window.__aural&&(window.__aural.gpuState().on||window.__aural.gpuState().why))', 60000); await js("const g=window.__aural.gfx,p=g.paint.bind(g);g.paint=(...a)=>{p(...a);const d=g.gpu;if(!d)return;g.gpu=null;try{p(...a)}finally{g.gpu=d}}"); await wait(5000); say(map, 'lobby', await state()); save(`${map}-page.png`, 'x,' + await picture());
    await both(`${map}-lobby`); if (map === MAPS[0]) { await js('window.__aural.lobbyParty([1,2,3])'); await wait(2500); await both(`${map}-party`); }
    // a match, five a side
    await js("document.title='';window.__aural.menu&&0"); await go(`?map=${map}&webgpu=1&autostart=match&mode=tdm&size=5`); await until('return !!(window.__aural&&(window.__aural.gpuState().on||window.__aural.gpuState().why))', 60000); await wait(6000); say(map, 'match', await state());
    await js("const A=window.__aural;A.controls.releaseAll();"); for (const i of [1, 2, 3, 4]) { await both(`${map}-m${i}`); await wait(2500); }
    say(map, 'after', await state(), await js('return JSON.stringify(window.__aural.draws())'));
  }
  if (globalThis.EXTRA) await globalThis.EXTRA(both, state);
  if (MAPS.includes('hanabi')) {
    const A = 'const A=window.__aural;';
    await go('?map=hanabi&webgpu=1&autostart=match&mode=tdm&size=5'); await until('return !!(window.__aural&&(window.__aural.gpuState().on||window.__aural.gpuState().why))', 60000); await wait(5000);
    // what a fight has: enemies in front, shots, marks, smoke, a scope, hurt, low on resolution
    await js(A + "const s=A.sim,y=s.you.s,f=[-Math.sin(A.viewNow().yaw),-Math.cos(A.viewNow().yaw)];let k=0;for(const a of s.actors){if(a.index===0||!a.alive)continue;const d=3+k*0.8,o=(k%2?1:-1)*(0.7+k*0.25);a.s.pos.set(y.pos.x+f[0]*d-f[1]*o,y.pos.y,y.pos.z+f[1]*d+f[0]*o);a.s.prevPos.copy(a.s.pos);if(++k>5)break}"); await wait(60); await both('agents');
    await js(A + "A.controls.fireHeld=true"); await wait(700); await both('firing'); await wait(400); await both('firing2'); await js(A + "A.controls.fireHeld=false");
    await js(A + "A.ability()"); await wait(1500); await both('ability');
    await js(A + "A.gfx.hurt=0.8;A.gfx.look={...A.gfx.look,renderScale:0.7}"); await wait(300); await both('scale70'); await js(A + "A.gfx.look={...A.gfx.look,renderScale:1}");
    await js(A + "A.controls.ads=true"); await wait(900); await both('aim'); await js(A + "A.controls.ads=false");
    await js(A + "const s=A.sim,y=s.you.s,f=[-Math.sin(A.viewNow().yaw),-Math.cos(A.viewNow().yaw)];for(let i=0;i<Math.min(3,s.smokes.cap);i++){}A.fx&&0"); say('fight', await state());
    say('code ms a frame, WebGPU then WebGL', JSON.stringify(await run(A + "const g=A.gfx,o=g.lastOverlay,t=(n)=>{const a=performance.now();for(let i=0;i<n;i++)g.render(o);return +((performance.now()-a)/n).toFixed(3)};const r=[];for(let k=0;k<3;k++){r.push(t(60));await g.gpu.done()}return r")));
    for (const gun of [3, 4, 6, 9]) { await go(`?map=hanabi&webgpu=1&autostart=match&mode=tdm&size=3&gun=${gun}`); await until('return !!(window.__aural&&window.__aural.gpuState().on)', 60000); await wait(4000); await js(A + "const s=A.sim;if(s.smokes.throwAt)0;A.controls.ads=true;A.controls.fireHeld=true"); await wait(900); await both('gun' + gun); }
    await js(A + "A.tuning.render.msaa=false;A.lookAs(1)"); await wait(1500); await both('noaa'); say('noaa', await state()); await js(A + 'A.lookAs(-1)');
    // back and forth, and a chip that is taken away
    say('ms a picture', JSON.stringify(await run(A + "const g=[];for(let i=0;i<3;i++)g.push(+(await A.gfx.timePicture(40)).toFixed(2));A.gfx.leaveGpu();const o=A.gfx.lastOverlay,cw=(()=>{const a=performance.now();for(let i=0;i<60;i++)A.gfx.render(o);return +((performance.now()-a)/60).toFixed(3)})();const w=[];for(let i=0;i<3;i++)w.push(+A.gfx.timePicture(40).toFixed(2));A.tuning.render.webgpu=true;await A.drawSystem();const again=A.gpuState();A.gfx.gpu.device.destroy();await new Promise(r=>setTimeout(r,1500));return {gpu:g,gl:w,glCode:cw,again,then:A.gpuState(),canvas:document.querySelectorAll('canvas#game').length,drawn:A.gfx.rendererName}")));
    save('after-lost.png', 'x,' + await picture());
    await go('?map=hanabi&webgpu=1'); await until('return !!(window.__aural&&window.__aural.gpuState().on)', 60000); await wait(3000); await js("[...document.querySelectorAll('button,[data-tab]')].find(b=>/armory/i.test(b.textContent))?.click()"); await wait(3500); save('armory.png', 'x,' + await picture()); say('armory', await state());
  }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
