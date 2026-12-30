import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2], B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
  await go('webgpu-test.html?lab'); await wait(9000); say('state', JSON.stringify(await js('return [!!window.__lab,window.__result||null,window.__ready||null]')));
  const look = `const L=window.__lab,g=L.gl.gl,o=[];const lit=(p)=>{let n=0;for(let i=0;i<p.length;i+=4)if(p[i]+p[i+1]+p[i+2]>60)n++;return (n*400/p.length).toFixed(0)+'%'};const read=()=>{const p=new Uint8Array(1704*786*4);g.readPixels(0,0,1704,786,g.RGBA,g.UNSIGNED_BYTE,p);return lit(p)};`;
  say('one', JSON.stringify(await run(look + `L.show('gl0');for(const w of ['gl0','gl4'])for(const l of [0,40,96]){await new Promise(requestAnimationFrame);g.getError();L.draw(w,0,l);const r=read();o.push(w+' '+l+' lit '+r+' err '+g.getError()+' lost '+g.isContextLost());}return o`)));
  say('two', JSON.stringify(await run(look + `for(const [cw,ch,f] of [[142,66,true],[142,66,false],[1704,786,true],[1704,786,false]]){const c=document.createElement('canvas');c.width=cw;c.height=ch;const x=c.getContext('2d',f?{willReadFrequently:true}:undefined);await new Promise(requestAnimationFrame);L.draw('gl4',0,40);x.drawImage(L.gl.canvas,0,0,cw,ch);o.push(cw+' '+f+' canvas '+lit(x.getImageData(0,0,cw,ch).data)+' then '+read()+' err '+g.getError()+' lost '+g.isContextLost());}return o`)));
  say('three', JSON.stringify(await run(look + `const b=await createImageBitmap(L.gl.canvas).catch(e=>String(e));o.push(String(b));o.push(await L.timePictures(L.draw,L.show,L.gl,null,96,5,20));L.draw('gl4',0,96);o.push(read());return o`)));
  save('page.png', 'x,' + await picture());
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
