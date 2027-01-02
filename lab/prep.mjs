// node lab/prep.mjs: dist-old (main as it is live), dist-new and dist-next, each with a probe in its page
import { cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { versionOf } from '../scripts/version.ts';
const probe = (tag) => `<script>(()=>{const id=Math.random().toString(36).slice(2,7);setInterval(()=>{const a=document.querySelector('.ro-anyway');if(a&&a.getBoundingClientRect().width)a.click();const b=document.getElementById('boot'),q=document.querySelector('#boot.up #up-title'),u=window.__update;fetch('/__r',{method:'POST',body:JSON.stringify({tag:'${tag}',id,boot:!!b,q:q?q.textContent:'',ctl:!!(navigator.serviceWorker||{}).controller,saved:u?u.state().saved:null,match:!!document.querySelector('.hud-fire,#hud,.mh')&&!document.querySelector('.start-screen'),up:Math.round(performance.now())})}).then(r=>r.text()).then(t=>{if(t==='tap'){const g=document.getElementById('up-go');if(g&&!g.hidden)g.click()}}).catch(()=>{})},300)})()</script>`;
for (const tag of ['old', 'new', 'next']) {
  const d = `dist-${tag}`; if (tag === 'next') { rmSync(d, { recursive: true, force: true }); cpSync('dist-new', d, { recursive: true }); }
  let h = readFileSync(`${d}/index.html`, 'utf8').replace(/<script>\(\(\)=>\{const id=.*?<\/script>/, '').replace('<body>', `<body>${probe(tag)}`);
  let at = Number(/__build=\{at:(\d+)\}/.exec(h)?.[1] ?? 0);
  if (tag === 'next') { at += 1000; h = h.replace(/__build=\{at:\d+\}/, `__build={at:${at}}`); }
  writeFileSync(`${d}/index.html`, h);
  if (tag !== 'old') writeFileSync(`${d}/version.json`, JSON.stringify(versionOf(d, at, tag)));
}
