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
  if (MODE !== 'chrome') { await go('webgpu-test.html'); } say('start'); await go('webgpu-test.html?lab'); say('opened'); await wait(1500); save('home.png', 'x,' + await picture());
  say('chips', JSON.stringify(await run(`const o={};if(!navigator.gpu)return 'none';for(const [k,v] of Object.entries({plain:undefined,high:{powerPreference:'high-performance'},low:{powerPreference:'low-power'},compat:{featureLevel:'compatibility'}})){const a=await navigator.gpu.requestAdapter(v).catch(e=>String(e));o[k]=a?(a.info?a.info.vendor+' '+a.info.architecture+' '+a.info.description:String(a)):null;}o.transient=typeof GPUTextureUsage!=='undefined'&&GPUTextureUsage.TRANSIENT_ATTACHMENT;o.ua=navigator.userAgent;return o`)));
  if (await until('return !!(window.__ready||window.__result)', 90000)) {
    await wait(4000); if (await js('return !!window.__result')) throw new Error(JSON.stringify(await js('return window.__result'))); say('ready', JSON.stringify(await js('return window.__ready'))); say('stopped?', JSON.stringify(await js('return window.__result||null')), JSON.stringify(await js("return window.__lab?{chip:__lab.gl.chip,err:__lab.gl.gl.getError(),tri:__lab.scene.triangles,parts:__lab.scene.parts.length}:0")));
    const PV=(on)=>`{const e=window.__lab.gl.gl.getExtension('WEBGL_provoking_vertex');if(e)e.provokingVertexWEBGL(${on?'e.FIRST_VERTEX_CONVENTION_WEBGL':'e.LAST_VERTEX_CONVENTION_WEBGL'});}`;
    say('extension', await js("return !!window.__lab.gl.gl.getExtension('WEBGL_provoking_vertex')"));
    const r = await run(`const L=window.__lab,out={},px={},c=document.createElement('canvas');c.width=1704;c.height=786;const x=c.getContext('2d');
      for(const t of [0,9]) { for(const w of L.WAYS){ if(!L.gpu&&w.id[1]==='p')continue; L.show(w.id); await new Promise(requestAnimationFrame); L.draw(w.id,t,t?96:0); const p=px[w.id]=await (w.id[1]==='l'?L.gl:L.gpu).shot(); const d=x.createImageData(1704,786);d.data.set(p);for(let i=3;i<d.data.length;i+=4)d.data[i]=255;x.putImageData(d,0,0); out[t+'-'+w.id]=c.toDataURL('image/jpeg',.9); }
        const d=(a,b)=>{if(!a||!b)return '-';let s=0,m=0;for(let i=0;i<a.length;i++){const e=Math.abs(a[i]-b[i]);s+=e;if(e>m)m=e;}return 'mean '+(s/a.length*4/3).toFixed(3)+' max '+m}; out['d'+t]=['gl4/gpu4 '+d(px.gl4,px.gpu4),'gl0/gpu0 '+d(px.gl0,px.gpu0),'gpu4/stored '+d(px.gpu4,px.gpu4Stored),'gl4/gl0 '+d(px.gl4,px.gl0)].join(' | '); }
      return out`);
    if (typeof r === 'string') say(r); else for (const [k, v] of Object.entries(r)) if (v.startsWith('data:')) save(k + '.jpg', v); else say('same picture?', k, v);
    for (const load of [0, 48, 96, 192, 288]) for (const on of [1]) say('ms a picture, load', load, on ? 'first vertex' : 'last vertex (as is)', JSON.stringify(await run(PV(on) + `const L=window.__lab;return L.timePictures(L.draw,L.show,L.gl,L.gpu,${load},7,10)`)));
  }
  for (let k = 0; k < (MODE === 'chrome' ? 1 : 6); k++) { await go('manifest.webmanifest'); await wait(1500); await go('webgpu-test.html?lab&' + k); await until('return !!(window.__ready||window.__result)', 90000); await wait(2500); say('load', k, JSON.stringify(await js('return [window.__result||null,window.__lab&&__lab.gl.trouble,window.__lab&&__lab.gl.gl.isContextLost(),window.__ready||null]'))); }
  if (MODE === 'chrome') {
  await go('webgpu-test.html?auto&part=5');
  const t = Date.now(); while (Date.now() - t < 280000) { const r = await js('return window.__result||null'); if (r) { say('full run', JSON.stringify(r)); break; } await wait(3000); }
  }
  save('result.png', 'x,' + await picture());
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
