const q=new URLSearchParams(location.search),L=q.get('look')||'a',P=q.get('page')||'sens';
const IC={sens:'<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',ctl:'<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 10v4M6 12h4"/><circle cx="16" cy="12" r="1.2"/>',xh:'<circle cx="12" cy="12" r="7"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',gfx:'<rect x="3" y="5" width="18" height="12"/><path d="M8 20h8M7 13l3-3 3 3 2-2 2 2"/>',aud:'<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',game:'<path d="M5 21V4h11l-2 4 2 4H5"/>',help:'<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 114 2.3c-1 .7-1.6 1.2-1.6 2.3M12 17v.1"/>'};
const CATS=[['sens','Sensitivity'],['ctl','Controls'],['xh','Crosshair'],['gfx','Graphics'],['aud','Audio'],['game','Gameplay'],['help','Help']];
const X='<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',RS='<svg viewBox="0 0 24 24"><path d="M5 5v5h5"/><path d="M5.5 10a7.5 7.5 0 111 6.5"/></svg>';
const sl=(f,v)=>`<div class="sl" style="--f:${f}%"><i></i><b>${v}</b></div>`,sw=(o)=>`<div class="sw ${o?'on':''}"></div>`,sg=(l,on,c='',off=[])=>`<div class="sg ${c}">${l.map((x,i)=>`<u class="${i===on?'on':''} ${off.includes(i)?'no':''}">${x}</u>`).join('')}</div>`;
const COL=['#6cf2a2','#d4ff4a','#4ff0ff','#ffffff','#ff6ad5','#ffd166'],cols=`<div class="sws">${COL.map((c,i)=>`<span class="${i?'':'on'}"><i style="--c:${c}"></i></span>`).join('')}</div>`;
const inf='<span class="i">i</span>',rs=`<span class="rs">${RS}Reset</span>`;
const row=(n,c,w,extra='',small='')=>`<div class="row ${extra}"><div class="n">${n}${small?`<small>${small}</small>`:''}</div><div ${w?`style="width:${w}px"`:''}>${c}</div></div>`;
const xh=(k=1)=>{const g=4*k,l=6*k,t=2*k;return `<div class="xh"><i style="left:${-t/2}px;top:${-g-l}px;width:${t}px;height:${l}px"></i><i style="left:${-t/2}px;top:${g}px;width:${t}px;height:${l}px"></i><i style="top:${-t/2}px;left:${-g-l}px;height:${t}px;width:${l}px"></i><i style="top:${-t/2}px;left:${g}px;height:${t}px;width:${l}px"></i></div>`};
const FOUR=['Low','Medium','High','Ultra'],FPS=['30','60','90','120'];
let h='<div class="isle"></div>';
if(P!=='match'&&L==='a'){
  document.body.className='A';
  const nm=CATS.find(c=>c[0]===P)[1];
  h+=`<div class="bg"></div><div class="cap gl" style="left:var(--L);width:150px;padding-left:16px;font:700 14px/1 CP"><span class="up">Settings</span></div>
  <div class="cap gl" style="right:var(--R)"><span style="padding:0 15px;font:600 12px/1 CP;color:#dbe2ec">Reset ${nm.toLowerCase()}</span><span class="x" style="width:44px;height:34px;display:grid;place-items:center;border-left:1px solid var(--line)">${X}</span></div>
  <nav class="rail gl">${CATS.map(c=>`<a class="${c[0]===P?'on':''}"><svg viewBox="0 0 24 24">${IC[c[0]]}</svg>${c[1]}</a>`).join('')}</nav><div class="main gl">`;
  if(P==='sens') h+=`<section class="sheet"><div class="tb"><div class="h"></div><div class="h">Swipe</div><div class="h">Gyro${sg(['Off','Always','Aiming'],1)}</div>
    ${[['Camera',sl(26,'22'),sl(21,'1.00')],['Aiming',sl(43,'70%'),sl(46,'75%')],['Sniper scope',sl(22,'30%'),sl(26,'35%')],['Up and down',sl(46,'85%'),sl(44,'100%')]].map(r=>`<div class="ln"></div><div class="n">${r[0]}</div><div>${r[1]}</div><div>${r[2]}</div>`).join('')}</div></section>
    <section class="sheet">${row('While firing'+inf,sl(41,'100%'),222)}${row('Acceleration'+inf,sg(['Off','Low','Medium','High'],0))}${row('Invert up and down',sg(['Off','Swipe','Gyro','Both'],0))}</section>`;
  if(P==='xh') h+=`<div class="two" style="display:flex"><section style="position:relative;width:210px;height:118px;margin:10px 0 6px 14px;clip-path:var(--cs);background:url(img/jantar.jpg) 30% 62%/210% auto">${xh(2)}</section>
    <section class="sheet" style="flex:1">${row('Style',sg(['Classic','T','Dot','Circle'],0))}${row('Colour',cols)}${row('Size',sl(33,'100%'),190)}</section></div>
    <section class="sheet">${row('Length',sl(33,'6'),222)}${row('Thickness',sl(25,'2'),222)}${row('Gap',sl(33,'4'),222)}${row('Centre dot',sw(0))}${row('Outline',sw(1))}</section>`;
  if(P==='gfx') h+=`<section class="sheet">${row('Quality',sg(FOUR,2,'four'))}${row('Frame rate',sg(FPS,1,'four',[2,3]))}${row('Anti-aliasing'+inf,sw(1))}${row('Auto-adjust',sw(0),0,'','Lowers the picture when a phone can’t keep up')}</section>
    <section class="sheet">${row('Field of view'+rs,sl(70,'105°'),222)}${row('Show your gun',sw(1))}${row('Screen shake',sg(['Off','Reduced','Full'],2))}${row('Head bob',sw(1))}</section>`;
  h+='</div>';
}
if(P!=='match'&&L==='b'){
  document.body.className='B';
  const G={sens:['img/jantar.jpg','Camera','How far one centimetre of swipe turns you when you aren’t aiming. Raise it if you can’t turn round in one swipe.','As it came: 22','62%'],xh:['img/jantar.jpg','Colour','Pick one that stands out from the walls. Lime and cyan show best on sunlit maps.','As it came: Green','22%'],gfx:['img/jantar.jpg','Quality','How sharp the picture is. High is crisp. Ultra is sharper still, and the heaviest for the phone.','As it came: High','62%']}[P];
  h+=`<div class="ink"></div><div class="pic" style="--p:url(${G[0]});--px:${G[4]}"></div><nav class="tabs">${CATS.map(c=>`<a class="${c[0]===P?'on':''}">${c[1]}</a>`).join('')}</nav><div class="x">${X}</div><div class="list">`;
  if(P==='sens') h+='<div class="hd" style="height:20px">Swipe</div>'+row('Camera',sl(26,'22'),232,'sel')+row('Aiming',sl(43,'70%'),232)+row('Sniper scope',sl(22,'30%'),232)+row('While firing',sl(41,'100%'),232)+'<div class="hd">Gyro</div>'+row('Gyro aim',sg(['Off','Always','Aiming'],1))+row('Camera',sl(21,'1.00'),232)+row('Aiming',sl(46,'75%'),232)+row('Sniper scope',sl(26,'35%'),232);
  if(P==='xh') h+=row('Style',sg(['Classic','T','Dot','Circle'],0))+row('Colour',cols,0,'sel')+row('Size',sl(33,'100%'),232)+row('Gap',sl(33,'4'),232)+row('Length',sl(33,'6'),232)+row('Thickness',sl(25,'2'),232)+row('Centre dot',sw(0))+row('Outline',sw(1))+row('Spreads as you move and fire',sw(1));
  if(P==='gfx') h+=row('Quality',sg(FOUR,2,'four'),0,'sel')+row('Frame rate',sg(FPS,1,'four',[2,3]))+row('Anti-aliasing',sw(1))+row('Auto-adjust',sw(0))+'<div class="hd">View</div>'+row('Field of view',sl(70,'105°'),232)+row('Show your gun',sw(1))+row('Screen shake',sg(['Off','Reduced','Full'],2))+row('Head bob',sw(1));
  h+=`</div>`;
  if(P==='xh') h+=`<div style="position:fixed;right:137px;top:150px">${xh(2.2)}</div>`;
  if(P==='sens'){const a=44*Math.PI/180,cx=0,cy=0,r=104,x=Math.sin(a/2)*r,y=-Math.cos(a/2)*r;
    h+=`<svg style="position:fixed;right:24px;top:82px;width:226px;height:140px" viewBox="-113 -122 226 140"><path d="M0 0L${-x} ${y}A${r} ${r} 0 0 1 ${x} ${y}Z" fill="rgba(255,201,74,.3)" stroke="#ffc94a" stroke-width="2"/><path d="M0 0L${-x} ${y}" stroke="#fff" stroke-width="2.5"/><circle r="6" fill="#fff"/><text x="0" y="-64" fill="#fff" text-anchor="middle" style="font:700 21px CP;paint-order:stroke;stroke:rgba(8,12,19,.55);stroke-width:4px">44°</text><text x="0" y="15" fill="#fff" text-anchor="middle" style="font:600 11.5px CP;paint-order:stroke;stroke:rgba(8,12,19,.7);stroke-width:3px">a 2 cm swipe</text></svg>`}
  h+=`<div class="guide"><h3>${G[1]}</h3><p>${G[2]}</p><div class="ft"><span>${G[3]}</span></div></div>`;
}
const EMB={strike:'<path d="M32 6 54 19v26L32 58 10 45V19z" fill="none" stroke="currentColor" stroke-width="5"/><path d="M35 16 24 35h9l-4 14 12-20h-9z" fill="currentColor"/>',retake:'<path d="M32 10a22 22 0 1 1-19.4 11.6" fill="none" stroke="currentColor" stroke-width="5"/><path d="M6 14l8 9 9-6" fill="none" stroke="currentColor" stroke-width="5"/><path d="M32 22l10 10-10 10-10-10z" fill="currentColor"/>',duel:'<path d="M8 14l18 18L8 50M56 14 38 32l18 18" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="32" cy="32" r="4" fill="currentColor"/>',tdm:'<path d="M8 12h20v20c0 10-10 18-10 18S8 42 8 32z" fill="currentColor" opacity=".55"/><path d="M36 12h20v20c0 10-10 18-10 18S36 42 36 32z" fill="currentColor"/>',ffa:'<circle cx="32" cy="32" r="16" fill="none" stroke="currentColor" stroke-width="5"/><path d="M32 4v14M32 46v14M4 32h14M46 32h14" stroke="currentColor" stroke-width="5"/>',ladder:'<path d="M12 50 32 36l20 14M12 36 32 22l20 14M12 22 32 8l20 14" fill="none" stroke="currentColor" stroke-width="6"/>',practice:'<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="32" cy="32" r="13" fill="none" stroke="currentColor" stroke-width="5"/>'};
const MO=[['strike','Strike'],['retake','Retake'],['duel','Duel'],['tdm','Team Deathmatch'],['ffa','Deathmatch'],['ladder','Gun Ladder'],['practice','Practice']],MA=[['piazza','Piazza'],['bazaar','Bazaar'],['relay','Relay'],['kora','Kora'],['cayo','Cayo'],['hanabi','Hanabi'],['jantar','Jantar'],['taj','Taj']],PX={relay:'78%',cayo:'26%',hanabi:'66%',kora:'40%',bazaar:'72%',jantar:'52%'};
const emb=(k)=>`<svg class="emb" viewBox="0 0 64 64">${EMB[k]}</svg>`,th=(x)=>MA.map(m=>`<div class="th ${m[0]==='jantar'?'on':''}" style="--p:url(img/${m[0]}.jpg);--px:${PX[m[0]]||'50%'}"><b>${m[1]}</b>${x&&m[0]==='jantar'?x:''}</div>`).join('');
if(P==='match'&&L==='a'){
  document.body.className='A mt Am';
  h+=`<div class="bgp" style="--p:url(img/jantar.jpg)"></div><div class="scr"></div><div class="cap gl" style="left:var(--L);padding:0 18px 0 16px;font:700 14px/1 CP"><span class="up">Choose your match</span></div><div class="cap gl" style="right:var(--R)"><span class="x" style="width:44px;height:34px;display:grid;place-items:center">${X}</span></div>
  <nav class="modes gl">${MO.map((m,i)=>`<a class="${i?'':'on'}">${emb(m[0])}${m[1]}</a>`).join('')}</nav>
  <div class="big" style="right:28px;top:54px;text-align:right"><div style="font:700 32px/1 CP;letter-spacing:.03em" class="up">Jantar</div><div style="margin-top:4px;font:600 12.5px/1 CP">Pink city, Jaipur · 9 am</div></div>
  <div class="card gl"><div class="in"><h2>Strike</h2><p>Plant the charge or stop it. Sides swap at half. About 9 minutes.</p><div class="o">${sg(['3 v 3','5 v 5'],1)}${sg(['To 4','To 7'],0)}</div></div><div class="play gold">PLAY</div></div><div class="strip">${th()}</div>`;
}
if(P==='match'&&L==='b'){
  document.body.className='B mt Bm';
  h+=`<div class="ink"></div><div style="position:fixed;left:var(--L);top:8px;height:38px;display:flex;align-items:center;font:700 17px/1 CP" class="up">Choose your match</div><div class="x">${X}</div><nav class="bar">${MO.map((m,i)=>`<a class="${i?'':'on'}">${emb(m[0])}${m[1]}</a>`).join('')}</nav>
  <div class="post">${th('<small>Pink city, Jaipur · 9 am</small>')}</div>
  <div class="foot"><div class="d"><b>Strike</b><p>Plant the charge or stop it. Sides swap at half.<br>About 9 minutes.</p></div><div><div class="lab">Teams</div>${sg(['3 v 3','5 v 5'],1)}</div><div><div class="lab">Length</div>${sg(['To 4','To 7'],0)}</div><div class="play gold">PLAY</div></div>`;
}
document.body.innerHTML=h;

for(const e of document.querySelectorAll('.gl')){const r=e.getBoundingClientRect();e.style.setProperty('--fx',-r.left+'px');e.style.setProperty('--fy',-r.top+'px')}
