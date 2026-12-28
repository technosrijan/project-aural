const l = await (await fetch('http://127.0.0.1:9222/json')).json();
const t = l.filter((x) => x.type === 'page' && /project-aural/.test(x.url)); 
const out = [];
for (const p of t) await new Promise((r) => { const w = new WebSocket(p.webSocketDebuggerUrl); const q = setTimeout(() => { out.push('no answer'); r(); }, 8000);
  w.onopen = () => w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2], returnByValue: true } }));
  w.onerror = (e) => { out.push('ws ' + (e.message ?? 'error')); clearTimeout(q); r(); };
  w.onmessage = (m) => { out.push(JSON.stringify(JSON.parse(m.data).result?.result?.value)); clearTimeout(q); w.close(); r(); }; });
console.log(out.join(' || '));
