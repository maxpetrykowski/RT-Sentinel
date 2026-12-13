/* Offline progression by scheduled ID. No inference between stored samples. */
let slots=[],bins=[],cursor=-1,playing=false,replayTimer,stopAtMiss=true,speed=2;
function stopReplay(){
  playing=false;
  clearTimeout(replayTimer);
}
function indexRun(run){
  stopReplay();
  cursor=-1;
  slots=[];bins=[];
  if(!run||run.outcome)return;
  slots=Array(run.m.count).fill(null);
  for(const z of run.jobs)slots[z.id]=z;
  const block=Math.ceil(slots.length/36);
  for(let start=0;start<slots.length;start+=block){
    const group=slots.slice(start,start+block);
    const missing=group.filter(z=>!z).length;
    const misses=group.filter(z=>z?.miss).length;
    const end=start+group.length-1;
    const target=group.find(z=>z?.miss)?.id??start+Math.max(0,group.indexOf(null));
    bins.push({start,end,target,missing,misses});
  }
}
function seek(k){
  cursor=k;
  win=Math.floor(k/zoom)*zoom;
  if(slots[k])findJob(k);
  if(!slots[k]||stopAtMiss&&slots[k].miss||k===slots.length-1)stopReplay();
}
function queueReplay(){
  if(!playing)return;
  replayTimer=setTimeout(()=>{
    if(!playing||view!==1){stopReplay();return;}
    const focus=document.activeElement?.dataset?.do;
    seek(cursor+1);
    render();
    if(focus)root.querySelector('[data-do="'+focus+'"]')?.focus({preventScroll:true});
    queueReplay();
  },1000/speed);
}
function playback(key){
  if(key==='play'){
    if(playing){stopReplay();return;}
    if(cursor===slots.length-1)cursor=-1;
    playing=true;
    seek(cursor+1);
    queueReplay();
    return;
  }
  stopReplay();
  if(key==='step')seek((cursor+1)%slots.length);
  else if(key==='restart')seek(0);
  else if(key==='here')seek(j.id);
  else if(key.startsWith('jump'))seek(+key.slice(4));
}
function overviewStrip(){
  const marks=bins.map(({start,end,target,missing,misses})=>{
    const label=id(start)+(end!==start?' – '+id(end):'')+' · '+misses+' missed · '+missing+' excluded';
    const visible=start<win+zoom&&end>=win;
    return `<button aria-label="${label}" title="${label}" data-do="jump${target}" class="${visible?'scope ':''}${missing?'loss ':''}${misses?'late':''}">${misses?'!':''}${missing?'×':''}</button>`;
  }).join('');
  return `<div class="ruler"><div class="row"><small>All ${slots.length} planned requests · select a group to jump</small><small>! miss &nbsp; × excluded &nbsp; ━ in view</small></div><div class="strip"><div class="bins">${marks}</div></div></div>`;
}
function replayDeck(){
  const z=slots[cursor];
  const gap=cursor>=0&&!z;
  const title=playing?'Playing':cursor===-1?'Ready':gap?'Evidence gap':cursor===slots.length-1?'End of capture':'Paused';
  const status=cursor===-1?'Play from the first scheduled request.':id(cursor)+' · '+
    (gap?'Excluded. Review Data sources.':time(z.total)+' · '+(z.miss?time(z.over)+' late':'on time'));
  return box('Capture replay',`<div class="deck">
    <div class="row"><div class="controls">
    ${btn('play',playing?'Pause':cursor===slots.length-1?'Play again':'Play','primary')}${btn('step','Step')}${btn('restart','First')}${btn('here','Go to '+id(j.id))}
    <select aria-label="Requests per second" id="speed">${[1,2,4].map(n=>'<option value="'+n+'" '+(speed===n?'selected':'')+'>'+n+' / sec</option>').join('')}</select>
    <label><input type="checkbox" id="stopAtMiss" ${stopAtMiss?'checked':''}> Stop on miss</label></div>
    ${cursor>=0?(gap?btn('nav6','Review gaps','link'):btn('nav2','Investigate '+id(cursor)+' '+icon(9),'link')):''}</div>
    <progress aria-label="Replay position" value="${cursor+1}" max="${slots.length}"></progress>
    <div class="row"><strong role="status">${title} · ${status}</strong><small>Stored events · uniform steps · gaps pause replay</small></div>
  </div>`,btn('nextMiss','Next miss','link'));
}
function timeline(){
  return replayDeck()+box('Response by request',plot(),paging())+
    box('Request ledger',transactions(slots.slice(win,win+zoom).filter(z=>z&&(!filter||z.miss))),`<div class="controls">${btn('worst','Worst request')}${btn('filter',filter?'Show all':'Misses only')}</div>`);
}
