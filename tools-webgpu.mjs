import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] }), pg = await br.newPage({ viewport: { width: 1200, height: 700 } });
  pg.setDefaultTimeout(280000); pg.on('console', (m) => { if (m.type() !== 'log') say('CON', m.text().slice(0, 700)); }); pg.on('pageerror', (e) => say('PAGE', e.message));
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
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 12 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  await go('webgpu-test.html'); await wait(800); save('home.png', 'x,' + await picture());
  if (MODE === 'chrome') {
    await go('webgpu-test.html?auto=delay&part=2.5');
    await until("return !!window.__result||!!document.querySelector('.bar.on')", 200000); say('stopped?', JSON.stringify(await js('return window.__result||null')));
    for (const i of [0, 1, 2]) { await js(`document.querySelectorAll('.bar button')[${i}].click()`); await wait(1500); save('eyes-' + i + '.png', 'x,' + await picture()); }
    await js("document.querySelectorAll('.bar button')[3].click()"); await wait(700); save('ask.png', 'x,' + await picture());
    await js("document.querySelector('.pick button').click();document.getElementById('done').click()"); await wait(700);
    say('delay', JSON.stringify(await js('return window.__result'))); save('result.png', 'x,' + await picture());
  } else {
    // no WebGPU here: WebGL as it is against drawn a turn early
    await go('webgpu-test.html?lab'); await until('return !!(window.__ready||window.__result)', 90000); await wait(2000); say('ready', JSON.stringify(await js('return [window.__result||null,window.__ready||null]')));
    say('fences', JSON.stringify(await run(`const L=window.__lab,g=L.gl.gl,F=L.frameAt,out={};const next=()=>new Promise(requestAnimationFrame);
      for(const early of [0,1,0,1]) for(const load of [96,280]) { const age=[],aft=[],dt=[];let pend=[],prev=null,last=await next(),asking=false;const ch=new MessageChannel(),lt=new MessageChannel();let later=()=>{};lt.port1.onmessage=()=>later();
        ch.port1.onmessage=()=>{const t=performance.now();while(pend.length&&(g.getSyncParameter(pend[0].s,g.SYNC_STATUS)===g.SIGNALED||t-pend[0].turn>400)){const p=pend.shift();age.push(t-p.read);aft.push(t-p.turn);}if(pend.length)ch.port2.postMessage(0);else asking=false;};
        const fence=(read,turn)=>{const s=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);g.flush();pend.push({s,read,turn});if(!asking){asking=true;ch.port2.postMessage(0);}};
        L.show('gl4');for(let i=0;i<240;i++){const now=await next();dt.push(now-last);last=now;const at=performance.now();if(early){if(prev!==null){L.gl.present(-1);fence(prev,now);}later=()=>{const r=performance.now();L.gl.world(F(i/60,load,L.scene.movers,false),true);g.flush();prev=r;};lt.port2.postMessage(0);}else{L.gl.draw(F(i/60,load,L.scene.movers,false),true);fence(at,now);}}
        await new Promise(r=>setTimeout(r,200));const q=(a,p)=>+[...a].sort((x,y)=>x-y)[Math.floor(a.length*p)].toFixed(1);(out[(early?'early ':'now ')+load]??=[]).push({n:age.length,age:[q(age,.5),q(age,.95)],after:[q(aft,.5),q(aft,.95)],dt95:q(dt,.95),late:dt.filter(x=>x>25).length}); }
      return out`)));
  }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
