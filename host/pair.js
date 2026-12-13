/* Transition counts are disjoint and exhaustive for a validated pair. */
function transition(row){
  if(row.regressed)return 'New miss';
  if(row.recovered)return 'Recovered';
  return row.other.miss?'Still late':'Both on time';
}
const groups=['New miss','Still late','Recovered','Both on time'];
function nextTransition(i){
  const group=groups[i];
  const matches=r=>transition(r)===group;
  const z=c.rows.find(r=>r.id>j.id&&matches(r))||c.rows.find(matches);
  if(z)findJob(z.id);
}
function flowMatrix(){
  const n=c.rows.length,late=a.misses.length-c.recovered;
  const counts=[c.regressed,late,c.recovered,n-a.misses.length-c.regressed];
  return '<div class="moves">'+counts.map((x,i)=>
    `<button data-do="move${i}" title="Jump to next matching request" ${x?'':'disabled'}>
      <span>${groups[i]}</span><strong class="${i<2&&x?'red':''}">${x}</strong>${x?icon(9):''}
    </button>`).join('')+'</div>';
}
function compare(){
  if(c.reason)return box('Pair unavailable','<p class="empty">'+c.reason+'</p>',btn('nav6','Choose files','primary'));
  const row=c.rows[j.id],other=row.other,max=Math.max(a.deadline,j.total,other.total)*1.04;
  const status=transition(row);
  const shifted=row.changes.filter(v=>v!==0).length;
  const bigger=row.changes.reduce((x,y)=>x+Math.max(0,y),0);
  const smaller=row.changes.reduce((x,y)=>x-Math.min(0,y),0);
  const prior=badge(status,other.miss);
  const selected=(title,z)=>`<div class="row"><strong>${title} · ${time(z.total)}</strong><small>${z.miss?time(z.over)+' late · '+z.label:time(z.slack)+' spare'}</small></div>${stack(z,max)}`;
  const summary=`<div class="matched">${selected('Before',j)}${selected('After',other)}
    <div class="row"><strong>After minus before · ${signed(row.delta)}</strong><small>${shifted} of 6 intervals changed</small></div>
    <p>${time(smaller)} shorter across intervals · ${time(bigger)} longer</p>
    ${other.miss?'<p class="fact">After · '+other.next+'</p>':''}
    <small>Both start at scheduled release. Marker at ${time(a.deadline)}. Matching metadata cannot ensure identical conditions.</small></div>`;
  const raw=j.listen===null?S.events:[...S.events,'listen'];
  return picker()+
    `<div class="grid paired">
      ${box('Matched request '+id(j.id),summary,prior)}
      ${box('Deadline transitions',`<div class="matched">
        <div class="row"><strong>${pct(a.rate)} → ${pct(b.rate)}</strong><small>${c.rateDelta.toFixed(2)} percentage points</small></div>
        ${flowMatrix()}<small>Choose a transition to cycle through its requests.</small></div>`,c.rows.length+' pairs')}
    </div>`+
    box('Interval changes',table(['Interval','Before','After','Change'],S.phases.map((p,i)=>`<tr class="${row.changes[i]!==0?'active':''}"><td>${dot(i,false)}${p}</td><td>${time(j.spans[i])}</td><td>${time(other.spans[i])}</td><td class="${row.changes[i]>0?'red':''}">${signed(row.changes[i])}</td></tr>`)),btn('nav2','Investigate baseline '+icon(9),'link'))+
    box('Run distribution',table(['Response','Minimum','Median','P95','Maximum'],[a,b].map(run=>`<tr><td>${run===a?'Before':'After'}</td>${['min','median','p95','max'].map(k=>'<td>'+time(run.response[k])+'</td>').join('')}</tr>`))+
      '<p class="foot">P95 uses nearest rank and is hidden below 20 requests. Observed maxima are sample values.</p>')+
    box('Matched evidence',table(['Mark','Before (ns)','After (ns)','Before from r','After from r'],raw.map((k,i)=>
      `<tr><td>${k}</td><td class="mono">${j.t[i]}</td><td class="mono">${other.t[i]}</td><td>${time(j.marks[i])}</td><td>${time(other.marks[i])}</td></tr>`))+
      '<p class="foot">Each column uses its own monotonic origin. Absolute timestamps must never be subtracted across runs.</p>',btn('nav5','Report','link'));
}
function exclusions(){
  const n=a?.invalid.length;
  if(!n)return '';
  const first=skipInvalid,end=Math.min(first+25,n);
  const pages=`<div class="controls"><button class="mini" data-do="older" ${first?'':'disabled'}>Previous</button>
    ${first+1}–${end} of ${n}<button class="mini" data-do="newer" ${end<n?'':'disabled'}>Next</button></div>`;
  return box('Excluded records',table(['Request','Reason'],a.invalid.slice(first,end).map(x=>'<tr><td>'+id(x.id)+'</td><td>'+x.reason+'</td></tr>')),pages);
}
function accounting(){
  if(!a)return '';
  return box('Event accounting',table(['Run','Planned IDs','Present events','Declared written','Declared dropped','Excluded IDs'],[a,b].filter(Boolean).map(run=>
    `<tr><td>${run===a?'Baseline':'Correction'}</td><td>${run.m.count}</td><td>${run.m.events.length}</td><td>${run.m.written}</td><td>${run.m.dropped}</td><td>${run.invalid.length}</td></tr>`))+
    '<p class="foot">Dropped counts are declarations. Even a structurally complete file cannot prove event authenticity.</p>')+exclusions();
}
