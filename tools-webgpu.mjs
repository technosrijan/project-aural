import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const B = 'http://localhost:4444', say = (...a) => console.log('PAINT', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' }); await wait(2500);
const call = async (m, p, b, ms = 60000) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(ms) }); const j = await r.json(); if (j.value?.error) throw new Error(JSON.stringify(j.value).slice(0, 900)); return j.value; };
const s = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari' } } }), S = `/session/${s.sessionId}`;
say('on', JSON.stringify(s.capabilities).slice(0, 300));
await call('POST', S + '/timeouts', { script: 280000, pageLoad: 100000 }); try { await call('POST', S + '/window/rect', { width: 1200, height: 760, x: 0, y: 0 }); } catch (e) { say('rect', e.message); }
const js = (script, ...args) => call('POST', S + '/execute/sync', { script, args });
const run = (body, ...args) => call('POST', S + '/execute/async', { script: `const done=arguments[arguments.length-1];(async()=>{${body}})().then((v)=>done(v),(e)=>done('ERR '+(e&&e.stack||e)))`, args }, 290000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => call('POST', S + '/url', { url: 'http://localhost:4173/project-aural/' + u }, 110000);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  await go('webgpu-test.html?lab'); await wait(1500); save('home.png', 'x,' + await call('GET', S + '/screenshot'));
  if (await until('return !!(window.__lab||window.__result)', 60000)) {
    await wait(4000); say('stopped?', JSON.stringify(await js('return window.__result||null')), JSON.stringify(await js("return window.__lab?{chip:__lab.gl.chip,info:__lab.gpu.adapter.info&&[__lab.gpu.adapter.info.vendor,__lab.gpu.adapter.info.architecture],onChip:__lab.gpu.onChipOnly,trouble:__lab.gpu.trouble,err:__lab.gl.gl.getError(),tri:__lab.scene.triangles,parts:__lab.scene.parts.length}:0")));
    const r = await run(`const L=window.__lab,c=document.createElement('canvas');c.width=1704;c.height=786;const x=c.getContext('2d',{willReadFrequently:true}),out={},px={};
      for(const t of [0,4,9]) { for(const w of L.WAYS){ L.show(w.id); await new Promise(requestAnimationFrame); L.draw(w.id,t,260); x.drawImage(w.id[1]==='l'?L.gl.canvas:L.gpu.canvas,0,0); px[w.id]=x.getImageData(0,0,1704,786).data; if(t!==4||w.id==='gl4'||w.id==='gpu4')out[t+'-'+w.id]=c.toDataURL('image/jpeg',.92); }
        const d=(a,b)=>{let s=0,m=0,n=0;for(let i=0;i<a.length;i++){const e=Math.abs(a[i]-b[i]);s+=e;if(e>m)m=e;if(e>24)n++;}return 'mean '+(s/a.length*4/3).toFixed(3)+' max '+m+' over24 '+(n/a.length*400/3).toFixed(2)+'%'}; out['d'+t]=['gl4/gpu4 '+d(px.gl4,px.gpu4),'gl0/gpu0 '+d(px.gl0,px.gpu0),'gpu4/stored '+d(px.gpu4,px.gpu4Stored),'gl4/gl0 '+d(px.gl4,px.gl0)].join(' | '); }
      return out`);
    if (typeof r === 'string') say(r); else for (const [k, v] of Object.entries(r)) if (v.startsWith('data:')) save(k + '.jpg', v); else say('same picture?', k, v);
    for (const load of [0, 130, 260, 520]) say('ms a picture, load', load, JSON.stringify(await run(`const L=window.__lab;return L.timePictures(L.draw,L.show,L.gl,L.gpu,${load},9,20)`)), await js('return window.__lab.gpu.trouble'));
  }
  await go('?autostart=match&mode=tdm&size=5&map=hanabi');
  if (await until('const a=window.__aural;return !!(a&&a.stats.totalFrames>5&&a.bakeMs()>=0&&a.texturesReady()&&a.bots().agents)', 120000)) {
    await wait(9000);
    say('game', JSON.stringify(await run(`const a=window.__aural,g=a.gfx,out={};Object.defineProperty(window,'devicePixelRatio',{get:()=>3});a.sim.you.godMode=true;const st=document.body.style;Object.defineProperty(window,'innerWidth',{get:()=>852});Object.defineProperty(window,'innerHeight',{get:()=>393});
      const base=g.look;const set=(m)=>{g.look={...base,maxDpr:2,msaa:m,light:false,smooth:!m};g.resize();};const t={};for(let k=0;k<8;k++)for(const m of [true,false]){set(m);g.timePicture(4);(t[m]??=[]).push(g.timePicture(20));}
      for(const m in t)out[m==='true'?'aa':'off']=t[m].sort((p,q)=>p-q)[4].toFixed(2);out.size=g.width+'x'+g.height;out.calls=g.drawCalls;out.tri=g.triangles;return out`)));
  }
  await go('webgpu-test.html?auto&part=2');
  const t = Date.now(); while (Date.now() - t < 280000) { const r = await js('return window.__result||null'); if (r) { say('full run', JSON.stringify(r)); break; } await wait(3000); }
  save('result.png', 'x,' + await call('GET', S + '/screenshot'));
} catch (e) { say('ERR', e.message); }
try { await call('DELETE', S); } catch {}
process.exit(0);
