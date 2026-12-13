'use strict';
const S=Sentinel, root=document.querySelector('#app');
const views=['overview','timeline','incidents','ipc','compare','report','sources','guide'];
const nav=['Overview','Timeline','Incidents','IPC transaction','Compare runs','Report','Data sources','Guided demo'];
const titles=['Deadline overview','Request timeline','Failure investigation','IPC transaction','Run comparison','Diagnostic report','Data sources','Guided investigation'];
const labs=['Normal operation','Client delay','Delayed start','Deferred reply','Mixed delays','Late receiver','IPC timeout'];
const modes='ABCDEQT';
const icons=[
'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
'M3 6h7m4 0h7M7 12h12M3 18h4m4 0h7M12 3v18',
'M12 3 2 20h20L12 3Zm0 6v5m0 3v.1',
'M4 3v18M20 3v18M4 8h15l-3-3m4 11H5l3 3',
'M4 19v-8h5v8zm11 0V5h5v14zM12 3v18',
'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h5',
'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM10 8l6 4-6 4Z',
'M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4',
'M5 12h14m-6-6 6 6-6 6',
'M12 20V8m-5 5 5-5 5 5M4 8V4h16v4'];
const colors=['#5279ac','#367bba','#8269bd','#168d89','#d49235','#57738d'];
const icon=n=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]}"/></svg>`;
const btn=(action,label,style='')=>`<button class="${style}" data-do="${action}">${label}</button>`;
const ms=(x,d=6)=>x==null?'—':Number((x/1e6).toFixed(d)).toString();
const time=x=>x==null?'—':x!==0&&Math.abs(x)<1000?x+' ns':ms(x,Number.isInteger(x)?6:7)+' ms';
const signed=x=>(x>0?'+':'')+time(x);
const pct=x=>x==null?'—':(100*x).toFixed(2)+'%';
const id=x=>'#'+String(x).padStart(3,'0');
const box=(title,body,right='',cls='')=>`<section class="panel ${cls}"><div class="bar"><h2>${title}</h2>${right}</div>${body}</section>`;
const badge=(label,bad=false)=>`<span class="tag ${bad?'bad':'ok'}">${label}</span>`;
const dot=(i,bad)=>`<i style="background:${bad?'var(--red)':colors[i]}"></i>`;
const table=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
let skipInvalid=0,substituteIndex=null, usePair=false;
const [initialView,initialDemo]=location.hash.slice(1).split('/');
let a,b,j,c,view=views.indexOf(initialView),demo=true,win=0,zoom=24,filter=false,step=0,notice='',focused=false;
if (view<0) view=0;
function selectRun(run,other) {
  skipInvalid=0;indexRun(run);
  substituteIndex=null;usePair=false;a=run;b=other;j=a?.worst;c=S.compare(a,b);zoom=24;filter=false;win=j?Math.floor(j.id/zoom)*zoom:0;
}
function loadDemo(k) {
  demo=true;notice='';selectRun(S.parse(S.fixture(k)),k==="T"?null:S.parse(S.fixture(k,true)));
}
loadDemo(initialDemo?.length===1&&modes.includes(initialDemo)?initialDemo:'E');
function statsStrip(items) {
  return '<div class="stats">'+items.map(([name,v,hint,cls])=>`<div><span>${name}</span><strong class="${cls||''}">${v}</strong><small>${hint}</small></div>`).join('')+'</div>';
}
function runControls(){
  return `<div class="controls">${demo?`<select aria-label="Synthetic scenario" id="scenario">${labs.map((name,i)=>`<option value="${modes[i]}" ${a.m.pair===modes[i]?'selected':''}>${modes[i]} · ${name}</option>`).join('')}</select>`:btn('demo','Load demo')}${btn('nav6',icon(10)+' Import','primary')}</div>`;
}
function plot(){
  const range=Math.min(zoom,a.m.count),n=Math.min(range,a.m.count-win);
  const max=Math.max(a.deadline,a.worst?.total||0);
  const unit=max>=1e9?'s':max>=1e6?'ms':max>=1000?'µs':'ns';
  const scale={s:1e9,ms:1e6,'µs':1000,ns:1}[unit];
  const magnitude=10**Math.floor(Math.log10(max/5));
  const step=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(v=>5*v*magnitude>=max)*magnitude;
  const top=step*5;
  const Y=x=>178-156*x/top;
  const width=912/n;

  const active=view===1&&cursor>=0?cursor:j?.id;
  const chart=Array.from({length:n},(_,i)=>{
    const k=win+i,z=slots[k],x=76+(i+.5)*width,w=Math.min(width*.53,48);
    const label=z?id(k)+' • '+time(z.total)+(z.miss?' • '+time(z.over)+' late':' • on time'):id(k)+' excluded';
    return `<g ${z?'data-do="pick'+k+'" tabindex="0" role="button" aria-label="'+label+'"':''} class="column" ${active===k?'data-current="true"':''}><title>${label}</title>
      <rect x="${x-width/2+1}" y="5" width="${width-2}" height="180" rx="5" fill="${active===k?'#e7edf6':'transparent'}"/>
      ${z?`<rect x="${x-w/2}" y="${Y(z.total)}" width="${w}" height="${Math.max(.7,178-Y(z.total))}" rx="3" fill="${z.miss?'#d7563d':'#218883'}"/>
      ${z.miss?`<path d="M${x-4} ${Y(z.total)-9}h8l-4 5Z" fill="#ae3c29"/>`:''}`:`<text x="${x}" y="150">×</text>`}
      <text x="${x}" y="202" fill="${active===k?'#14283b':'#536880'}">${k}</text></g>`;
  }).join('');
  return `<div class="legend"><span><i></i>On time</span><span><i class="coral"></i>Missed</span><span><b></b>Deadline · ${time(a.deadline)}</span><small>Response (${unit})</small></div>
    <div class="scroll"><div class="axisbox">${view===1?overviewStrip():''}<svg class="chart" viewBox="0 0 1000 214" aria-label="Response by request ID in ${unit}">
    ${[0,.2,.4,.6,.8,1].map(f=>`<path d="M76 ${Y(f*top)}H988" stroke="#e1e7ec"/><text x="36" y="${Y(f*top)+4}">${Number((f*top/scale).toPrecision(4))}</text>`).join('')}
    ${chart}<path d="M76 ${Y(a.deadline)}H988" stroke="#923d35" stroke-width="1.6" stroke-dasharray="6 5" pointer-events="none"/></svg></div></div>`;
}
function paging(){
  return `<div class="controls"><button data-do="prev" class="mini" aria-label="Previous page" ${win?'':'disabled'}>‹</button>${id(win)}–${id(Math.min(a.m.count,win+zoom)-1)}<button data-do="next" class="mini" aria-label="Next page" ${win+zoom<a.m.count?'':'disabled'}>›</button>${btn('zoom',zoom===24?'Zoom in':'Zoom out','mini')}</div>`;
}
function transactions(rows){
  return rows.length?table(['Request','Primary excess','Response','Overrun'],rows.map(z=>`<tr class="${z===j?'active':''}"><td>${btn('inspect'+z.id,id(z.id),'link')}</td><td>${z.label}</td><td>${time(z.total)}</td><td class="${z.miss?'red':''}">${z.miss?signed(z.over):'—'}</td></tr>`)):
    '<p class="empty">No matching requests here. Try another range or change the filter.</p>';
}
function preview(){
  const i=j.lead;
  return `<div class="preview"><div class="bar"><h3>${id(j.id)} · ${j.label}</h3>${badge(j.miss?'Late':'On time',j.miss)}</div>
  <p>${j.miss?`${time(j.spans[i])} elapsed against a ${time(a.budget[i])} allocation. The request finished <strong>${time(j.over)} late</strong>.`:time(j.slack)+' remaining at completion.'}</p>
  ${stack(j,a.deadline>j.total?a.deadline:j.total)}
  ${btn('nav2','Investigate request '+icon(9),'primary wide')}</div>`;
}
function overview(){
  return statsStrip([['Requests',a.jobs.length,a.m.count+' planned'],['Missed deadlines',a.misses.length,pct(a.rate)+' of valid requests',a.misses.length?'red':''],
    ['P95 response',time(a.response.p95),a.response.p95===null?'Requires 20 valid rows':'Median '+time(a.response.median)],
    ['Worst overrun',time(a.worst.over),'Request '+id(a.worst.id),a.worst.miss?'red':'']])+
    box('Response by request',plot(),paging())+
    `<div class="grid">${box('Deadline incidents',a.misses.length?transactions([...a.misses].sort((x,y)=>y.over-x.over).slice(0,5)):'<p class="empty">No observed misses in valid requests.</p>',btn('all','Show all '+icon(9),'link'))}
    ${box('Selected request',preview())}</div>`;
}
function stack(job,max){
  return `<div class="stack" role="img" aria-label="Six intervals in elapsed order">${job.spans.map((n,i)=>
    `<span title="${S.phases[i]} · ${time(n)}" style="width:${100*n/max}%;background:${job.miss&&job.leaders.includes(i)?'var(--red)':colors[i]}"></span>`).join('')}<em style="left:${100*a.deadline/max}%"></em></div>`;
}
function outcomeView(){
  const o=a.outcome;
  const title=view===4?'Unpaired timeout':'No successful reply';
  return box(title,`<div class="pad"><div class="bar"><h3>Request #000 · ETIMEDOUT</h3>${badge('Timeout',true)}</div>
    <p>The capture records a failed MsgSend. No completion timestamp exists. Response, completion slack and overrun cannot be calculated.</p>
    <p>The observation was ${o.afterDeadline?'at or after':'before'} the application deadline. A transport timeout has a separate budget. Do not treat this as an on-time result or a measured late completion.</p>
    <p>Inspect the receiver, timeout configuration and return status. The record alone cannot separate SEND from REPLY blocking.</p></div>`)+
    statsStrip([['Timer setting',time(o.limitNs),'Relative IPC guard'],['Submit to observation',time(o.waitSpan),'Includes setup and return'],['Application deadline',time(a.deadline),'From scheduled release'],['Completed responses','0','Miss rate unavailable']])+
    box('Outcome evidence',table(['Event','Monotonic time (ns)','From release'],o.keys.map((key,i)=>`<tr><td>${key}</td><td class="mono">${o.t[i]}</td><td>${time(Number(o.t[i]-o.t[0]))}</td></tr>`)),btn('nav5','Report','link'));
}
function ipc(){
  const x=p=>`<text x="${p}" y="28" class="lane">${p===180?'CLIENT':'SERVICE'}</text>`;
  const flow=[['MsgSend',2,180,650],['MsgReceive',3,650,650],['Processed',4,650,650],['MsgReply',5,650,180],['Client returns',6,180,180]];
  return picker()+statsStrip([['IPC round trip',time(j.ipc),'Submit → return'],['Request path',time(j.spans[2]),'Submit → receipt'],['Service residence',time(j.spans[3]+j.spans[4]),'Receipt → reply intent'],['Return path',time(j.spans[5]),'Reply intent → return']])+
    (j.listen===null?'':box('Receiver availability',`<div class="pad"><strong>Submission to receipt · ${time(j.spans[2])}</strong>
      <p>Before receive intent ${time(j.beforeListen)} + remaining path ${time(j.afterListen)}. These intervals are nested within the request path.</p><p>${S.evidence(j).join(' ')}</p></div>`))+
    box('Synchronous transaction',`<div class="scroll"><svg class="sequence" viewBox="0 0 840 326">${x(180)}${x(650)}
    <path d="M180 43V294M650 43V294" stroke="#c5d0db" stroke-dasharray="5 4"/>
    ${flow.map(([k,i,l,r],n)=>{
      const y=64+n*55,sign=r>l?1:-1;
      return `<circle cx="${l}" cy="${y}" r="5" fill="#156b69"/><text x="${l===180?165:665}" y="${y+4}" text-anchor="${l===180?'end':'start'}">${k}</text>
        <text x="${l===180?165:665}" y="${y+21}" text-anchor="${l===180?'end':'start'}" class="muted">+${time(j.marks[i])}</text>
        ${n===4?'':`<path d="M${l} ${y} L${r} ${y+55}" stroke="${j.leaders.includes(i)&&j.miss?'#c44935':'#187b78'}" stroke-width="3"/>
        ${r===l?'':`<path d="M${r} ${y+55} l${-sign*15} -8 v13Z" fill="#187b78"/>`}
        <rect x="282" y="${y+12}" width="270" height="28" rx="6" fill="#edf3f6"/><text x="417" y="${y+31}" text-anchor="middle">${S.phases[i]} · ${time(j.spans[i])}</text>`}`;
    }).join('')}</svg></div><p class="foot">Ordered events, vertical spacing schematic. Reply is stamped just before MsgReply. The submit mark includes timeout setup. Neither path isolates kernel execution.</p>`,btn('nav2','Inspect intervals','link'))+records();
}
const importer=makeImportController();
let selection=0;
function cancelLoad(){
  selection++;
  importer.stop();
  root.querySelector('#load')?.remove();
}
window.addEventListener('pagehide',()=>{stopReplay();cancelLoad()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){stopReplay();render();}});
function sources(){
  return box('Local capture files',`<div class="pad"><p>Import UTF-8 JSON from the application recorder. Files stay in this window. Opening a new baseline clears the previous correction.</p>
  ${['Baseline · A–E, Q or T','Corrected · F'].map((label,i)=>`<div class="file"><label>${label}<input type="file" id="file${i}" accept=".json,application/json"></label><div>${[a,b][i]?describe([a,b][i]):'No file loaded'}</div></div>`).join('')}
  <p>${c.reason||'Matched by task, request ID and contract. Source declarations are not authenticated.'}</p>
  <div class="controls">${btn('demo','Restore synthetic pair')}${btn('clear','Clear session')}${a?btn('export','Save baseline JSON'):''}${b?btn('after','Save correction JSON'):''}</div></div>`)+
    box('Connection settings','<div class="pad">Offline file mode · No target credentials or network connection. Maximum file size 5 MiB. Import both runs from the same lab setup. No automatic upload, persistence or live tracing.</div>')+
    accounting();
}
function describe(run){return `${run.m.origin==='qnx'?'Declared QNX':'Synthetic'} · ${run.m.scenario} / ${run.m.pair} · ${run.m.task} · ${run.m.environment} · ${run.m.revision} · ${run.outcome?'recorded timeout':run.jobs.length+' valid'}`;}
function report(){
  return (j?picker():'')+box('Private investigation record','<pre id="text"></pre>',btn('save',icon(8)+' Save text','primary'));
}
const guideSteps=[
  ['Find a miss','Open the mixed synthetic scenario. Choose a coral column above the dashed deadline. Each column is one request.'],
  ['Account for the overrun','Inspect the largest positive budget deviation. Compare it with total lateness. Shorter intervals can absorb part of an excess.'],
  ['Locate the delay','Follow the synchronous message path. The delayed reply follows the processed marker. No thread state is inferred.'],
  ['Check the correction','Compare the same request after removing the deliberate wait. Check new misses as well as recoveries.'],
  ['Keep the evidence','Review raw timestamps, uncertainties and suggested follow-up. The report is a local text file.']
];
function guide(){
  return box('Guided demo','<div class="pad"><p>Follow one synthetic service request through five steps. Starting the tour replaces the current session with the built-in mixed example.</p>'+
    guideSteps.map(([title,desc],i)=>`<p><strong>0${i+1} · ${title}</strong><br>${desc}</p>`).join('')+btn('tour','Start synthetic tour '+icon(9),'primary')+'</div>');
}
const studioBrand='<div class="brand"><svg viewBox="0 0 40 40" width="35" height="35" aria-hidden="true"><rect width="40" height="40" fill="#61e1c2" rx="10"/><path d="M7 22H14L18 10L23 30L27 18H34" fill="none" stroke="#10263b" stroke-width="3.4" stroke-linejoin="round"/></svg>RT Sentinel</div>';
let appMode=!views.includes(initialView);
const workspace=applicationWorkspace();
function nameScrollAreas(){
  for(const el of root.querySelectorAll('.scroll')){
    if(el.scrollWidth>el.clientWidth+1){
      const title=el.closest('.panel')?.querySelector('h2')?.textContent||'Evidence';
      el.tabIndex=0;el.setAttribute('role','region');
      el.setAttribute('aria-label',title+'. Use arrow keys to scroll horizontally.');
    }else if(el.hasAttribute('aria-label')){
      el.removeAttribute('aria-label');el.removeAttribute('role');el.removeAttribute('tabindex');
    }
  }
}
window.addEventListener('resize',nameScrollAreas);
function focusHeading(){
  window.scrollTo(0,0);
  root.querySelector('h1').focus({preventScroll:true});
}
function render(){
  if(appMode)return workspace.show();
  const status=a?(a.m.origin==='synthetic'?(demo?'Synthetic demo':'Synthetic file'):'Declared QNX lab'):'No data';
  const content=view===6?sources():view===7?guide():view===5&&a?report():a?.outcome?outcomeView():!a||!j?box('No valid request selected','<p class="empty">Choose a capture with complete event records or load a demonstration.</p>',btn('nav6','Data sources','primary')):[overview,timeline,incident,ipc,compare,report][view]();
  root.innerHTML=`<aside>${studioBrand}
    <nav aria-label="Studio views">${nav.map((name,i)=>(i===0?'<small>INVESTIGATE</small>':i===4?'<small>VALIDATE</small>':i===6?'<small>WORKSPACE</small>':'')+
      `<button data-do="nav${i}" ${view===i?'aria-current="page"':''} title="Alt + ${i+1}">${icon(i)}${name}</button>`).join('')}<button data-app="home">${icon(9)}Applications</button></nav>
    <div class="asidefoot"><span><i></i> Offline workspace</span><small>Laboratory · schemas 1 and 2</small></div></aside>
    <main><header><div><span class="origin">${status}</span><span class="crumb">${a?a.m.task+' &nbsp; / &nbsp; '+a.m.scenario+' · '+(a.m.scenario==='F'?'Correction':labs[modes.indexOf(a.m.scenario)]):'Local workspace'}</span></div>${runControls()}</header>
    <div class="canvas"><div class="row heading"><div><h1 tabindex="-1">${titles[view]}</h1>
    <small>${a?'Period '+time(a.period)+' &nbsp; / &nbsp; Deadline '+time(a.deadline)+' &nbsp; / &nbsp; Monotonic clock':'Offline file analysis'}</small></div>
    ${a&&view<5?btn('nav5',icon(5)+' View report'):''}</div>
    ${notice?'<div role="alert" class="warning" id="notice"></div>':''}
    ${a?.issues.length?'<div class="warning">Partial capture · '+a.issues.join(' · ')+'. Rates use valid requests only. '+btn('nav6','Review','link')+'</div>':''}
    ${a?.reordered?'<div class="warning">Input order changed. Events correlated by request ID and boundary.</div>':''}
    ${focused?`<div class="tour"><div><strong>${step+1}/5 · ${guideSteps[step][0]}</strong><br>${guideSteps[step][1]}</div>${btn('exit','Exit')}${btn('advance',step===4?'Finish':'Next','primary')}</div>`:''}
    ${content}<footer>${status} · Elapsed time only · No scheduler attribution</footer></div></main>`;
  if(notice)document.querySelector('#notice').textContent=notice;
  const current=root.querySelector('.chart [data-current]');
  if(current){
    const viewport=current.closest('.scroll');
    const panel=viewport.getBoundingClientRect(),area=current.getBoundingClientRect();
    const pos=area.left-panel.left+area.width/2;
    if(area.left<panel.left||area.right>panel.right)
      viewport.scrollLeft=Math.max(0,pos-panel.width/2);
  }
  nameScrollAreas();
  const statusLine=document.getElementById('status');
  statusLine.textContent=notice||view===1&&cursor>=0?'':titles[view]+(j&&view<6?' · '+id(j.id)+' · '+(j.miss?time(j.over)+' late':'on time'):'');
  if(document.querySelector('#text'))document.querySelector('#text').textContent=S.report(a,j,b,true);
}
function findJob(k) {
  const z=a?.jobs.find(x=>x.id===k);
  if(!z){notice='That request is missing or invalid. Review Data sources.';return;}
  if(cursor>=0&&cursor!==k)cursor=-1;
  j=z;substituteIndex=null;win=Math.floor(k/zoom)*zoom;
}
function save(filename,content){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type:filename.endsWith('.json')?'application/json':'text/plain;charset=utf-8'}));
  link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
function act(key) {
  if(key!=='play')stopReplay();
  if(key==='abort'){cancelLoad();notice='Import cancelled. The previous selection is unchanged.';render();return;}
  cancelLoad();
  const previous=view;notice='';
  if(key==='events'){
    const el=root.querySelector('.records');
    el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView({block:'start'});return;
  }
  if(['step','restart','play','here'].includes(key)||key.startsWith('jump')) playback(key);
  else if(key.startsWith('move'))nextTransition(Number(key.slice(4)));
  else if(key==='older')skipInvalid=Math.max(0,skipInvalid-25);
  else if(key==='newer'&&skipInvalid+25<a.invalid.length)skipInvalid+=25;
  else if(key.startsWith('phase'))substituteIndex=Number(key.slice(5));
  else if(key.startsWith('nav')) {view=Number(key.slice(3));focused=false;}
  else if(key.startsWith('pick')){findJob(+key.slice(4));view=2;}
  else if(key.startsWith('inspect')){findJob(+key.slice(7));view=2;}
  else if(key==='worst') seek(a.worst.id);
  else if(key==='nextMiss') {
    const z=a.misses.find(x=>x.id>j.id)||a.misses[0];
    if(z){if(view===1)seek(z.id);else findJob(z.id);}else notice='No misses in the valid requests.';
  }
  else if(key==='forward'||key==='back') {
    const n=a.jobs.length;findJob(a.jobs[(a.jobs.indexOf(j)+(key==='back'?n-1:1))%n].id);
  }
  else if(key==='next'&&win+zoom<a.m.count)win+=zoom;
  else if(key==='prev')win=Math.max(0,win-zoom);
  else if(key==='zoom'){zoom=zoom===24?8:24;win=Math.floor((view===1&&cursor>=0?cursor:j.id)/zoom)*zoom;}
  else if(key==='filter')filter=!filter;
  else if(key==='all'){view=1;filter=true;}
  else if(key==='save')return save('sentinel-report.txt',S.report(a,j,b));
  else if(key==='export'||key==='after')return save('sentinel-'+key+'.json',JSON.stringify((key==='export'?a:b).m));
  else if(key==='demo'){loadDemo('E');view=0;focused=false;}
  else if(key==='clear'){selectRun(null,null);demo=false;focused=false;}
  else if(key==='tour'){loadDemo('E');step=0;focused=true;view=0;}
  else if(key==='advance'){if(++step===5){focused=false;view=7;}else view=[0,2,3,4,5][step];}
  else if(key==='exit')focused=false;
  render();
  if(previous!==view){window.scrollTo(0,0);root.querySelector('h1').focus({preventScroll:true});}
  else root.querySelector('[data-do="'+key+'"]')?.focus({preventScroll:true});
}
root.addEventListener('click',e=>{const el=e.target.closest('[data-do]');if(el){if(appMode)workspace.action(el.dataset.do);else act(el.dataset.do);}});
document.addEventListener('keydown',e=>{
  if(appMode)return;
  if(e.key==='Escape'&&playing){act('play');return;}
  if(e.altKey && /^[1-8]$/.test(e.key)){e.preventDefault();act('nav'+(+e.key-1));}
  else if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-do]')){e.preventDefault();act(e.target.dataset.do);}
  else if(e.key==='Escape'&&focused)act('exit');
});
async function importFile(file,corrected) {
  if(!file)return;
  stopReplay();cancelLoad();
  const token=selection;
  root.querySelector('.heading')?.insertAdjacentHTML('afterend',
    '<div id="load" role="status" class="tour"><div>Checking capture structure and timestamps…</div>'+btn('abort','Cancel')+'</div>');
  try{
    const run=await importer.start(file);
    if(token!==selection)return;
    if(run.schema===3){
      if(corrected&&!appMode)throw Error('Choose a matching laboratory file.');
      workspace.accept(run,corrected);render();focusHeading();return;
    }
    if(appMode){
      if(corrected)throw Error('Choose a schema 3 candidate.');
      appMode=false;view=0;
    }
    if(corrected){
      if(!a||run.m.scenario!=='F')throw Error('Select a baseline first and choose a corrected F capture.');
      const result=S.compare(a,run);
      if(result.reason)throw Error(result.reason);
      b=run;c=result;
    } else {selectRun(run,null);demo=false;}
    focused=false;notice='';
  }catch(e){
    if(token!==selection||e.name==='AbortError')return;
    notice='Import failed. '+e.message+' Previous selection retained.';
    if(appMode)workspace.error(notice);
  }
  render();focusHeading();
}
root.addEventListener('change',e=>{
  if(e.target.id==='speed'||e.target.id==='stopAtMiss'){
    stopReplay();
    if(e.target.id==='speed')speed=Number(e.target.value);
    else stopAtMiss=e.target.checked;
    render();document.getElementById(e.target.id).focus({preventScroll:true});return;
  }
  if(e.target.id==='scenario')cancelLoad();
  if(['interval','replacement'].includes(e.target.id)){
    if(e.target.id==='interval')substituteIndex=+e.target.value;else usePair=e.target.value==='after';
    render();document.getElementById(e.target.id).focus({preventScroll:true});return;
  }
  if(e.target.id==='scenario'){loadDemo(e.target.value);focused=false;render();root.querySelector('#scenario')?.focus({preventScroll:true});}
  if(e.target.id==='pick'){notice='';findJob(e.target.valueAsNumber);render();root.querySelector('#pick')?.focus({preventScroll:true});}
  if(e.target.id.startsWith('file'))importFile(e.target.files[0],e.target.id==='file1');
});
render();
