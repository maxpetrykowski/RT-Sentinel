/* Same request and phase selection across each view. Spans tile one time axis. */
const selectedPhase=()=>substituteIndex??j.lead??j.spans.indexOf(Math.max(...j.spans));
const boundaries=['Scheduled release','Client start','Request submit','Service receipt','Work complete','Reply intent','Client return','Deadline','Receive intent'];
const rationale=[
  'From the scheduled release until the first client work mark. It may include carryover and wake-up delay.',
  'Time before submission. A wait in client code counts here, even while the thread is not running.',
  'Includes timeout setup and send-to-receive handoff. It does not isolate queueing.',
  'Receipt to processing complete. Elapsed time includes waits or preemption.',
  'From processing complete until the last mark before MsgReply. The service may be waiting.',
  'From reply intent to the first client mark after MsgSend returns. Includes both application boundaries.'
];
function picker(){
  const place=a.misses.indexOf(j);
  return `<div class="row picker">
    <div class="controls">
      <button class="mini" title="Previous valid request" aria-label="Previous valid request" data-do="back">‹</button>
      <label>Request <input id="pick" type="number" min="0" max="${a.m.count-1}" value="${j.id}"></label>
      <button class="mini" title="Next valid request" aria-label="Next valid request" data-do="forward">›</button>
      ${btn('nextMiss','Next miss')}${place>=0?'<small>'+(place+1)+' of '+a.misses.length+' misses</small>':''}
    </div>
    <div class="controls"><strong>${time(j.total)}</strong> / ${time(a.deadline)} ${badge(j.miss?time(j.over)+' late':time(j.slack)+' spare',j.miss)}</div>
  </div>`;
}
function records(){
  const ix=selectedPhase();
  const keys=j.listen===null?[0,1,2,3,4,5,6,7]:[0,1,2,8,3,4,5,6,7];
  keys.sort((x,y)=>j.marks[x]-j.marks[y]);
  return box('Event evidence',table(['Boundary','Raw mark','Monotonic timestamp (ns)','From release'],
    keys.map(i=>`<tr class="${i===ix||i===ix+1?'active':''}">
      <td>${boundaries[i]}</td><td class="mono">${S.events[i]||'listen'}</td>
      <td class="mono">${j.t[i]}</td><td>${time(j.marks[i])}</td></tr>`))+
    `<p class="foot">Request ${id(j.id)} · resolution ${time(Number(a.m.resolution))} · ${a.m.clock}. Release and deadline are calculated. Resolution alone cannot bound timestamp error.</p>`,btn('nav5','Report '+icon(9),'link'),'records');
}
function waveform(){
  const max=Math.max(a.deadline,j.total);
  const deadline=100*a.deadline/max;
  const selected=selectedPhase();
  const label=j.miss?'Late by '+time(j.over):'On time';
  const columns=S.phases.map((name,i)=>{
    const val=j.spans[i],delta=j.excess[i];
    const start=j.marks[i],end=j.marks[i+1],width=100*val/max;
    const hot=j.miss&&j.leaders.includes(i);
    const shade=hot?'var(--red)':colors[i];
    const title=boundaries[i]+' '+time(start)+' → '+boundaries[i+1]+' '+time(end)+' / budget '+time(a.budget[i]);
    return `<button data-do="phase${i}" class="wf line" aria-pressed="${selected===i}" title="${title}">
      <span class="stage">${dot(i,hot)}${name}</span>
      <span class="laneBar"><span style="left:${start/max*100}%;width:${width}%;background:${shade}" class="${val?'segment':'point'}"></span></span>
      <span>${time(val)}</span><span class="${delta>0?'red':''}">${signed(delta)}</span></button>`;
  }).join('');
  return `<div class="scroll"><div class="waterfall" style="--deadline:${deadline}%">
    <div class="wf wfhead"><span>Interval</span><span>From release</span><span>Elapsed</span><span>vs budget</span></div>
    <div class="wf wfscale"><span></span><span class="axis"><span>0</span>
    ${deadline>28&&deadline<85?'<span style="left:'+deadline+'%" class="mark">D '+time(a.deadline)+'</span>':''}
    <span>${time(max)}</span></span><span></span><span></span></div>
    ${columns}
    <div class="wf total"><span>Response</span><span class="laneBar"><span class="segment" style="left:0;width:${100*j.total/max}%;background:#314b67"></span></span>
    <span>${time(j.total)}</span><span class="${j.miss?'red':''}">${signed(-j.slack)}</span></div></div></div>
    <div class="wfkey"><span><b></b>Deadline · ${time(a.deadline)}</span><span>${label}</span>${btn('events','Raw events ↓','link')}</div>`;
}
function sensitivity(ix){
  if(!j.miss)return '';
  const bound=S.reduction(a,j,ix);
  const rule=bound.constraints.join(' and ');
  const result=bound.shortfall
    ?'<strong>'+time(bound.shortfall)+' still late</strong> even at the limit.'
    :'To meet the deadline, reduce this interval to <strong>'+time(bound.deadlineWidth)+'</strong> or less without violating the lower bound.';
  return `<div class="sensitivity">
    <div class="row"><strong>Could this interval alone close the gap?</strong>
    ${bound.shortfall?badge('Insufficient',true):'<span class="origin">Order allows it</span>'}</div>
    <div class="limits">
      <span>Cut needed<strong>${time(bound.needed)}</strong></span>
      <span>Maximum cut<strong>${time(bound.maximumCut)}</strong></span>
      <span>Lower bound<strong>${time(bound.minimumWidth)}</strong></span>
    </div>
    <div>${result}</div>
    <small>Limited by ${rule}. Other intervals and external marks stay fixed. ${bound.partial?'Some constraints are unknown. ':''}No claim of achievable savings.</small>
  </div>`;
}
function substitution(){
  const ix=selectedPhase();
  const matched=Boolean(c.rows&&usePair);
  const trial=S.substitute(a,j,ix,matched?c:null);
  return sensitivity(ix)+`<div class="sim"><div class="row"><strong>What if one interval changed?</strong><span class="origin">Hypothetical</span></div>
    <div class="controls"><select id="interval" aria-label="Interval to replace">${S.phases.map((p,i)=>'<option value="'+i+'" '+(i===ix?'selected':'')+'>'+p+'</option>').join('')}</select>
    <select id="replacement" aria-label="Substitute value"><option value="budget">Use budget</option>${c.rows?'<option value="after" '+(matched?'selected':'')+'>Use corrected run</option>':''}</select></div>
    <div aria-live="polite">Replace ${time(j.spans[ix])} with ${time(trial.replacement)}. Arithmetic result <strong>${time(trial.total)}</strong> · ${trial.conflicts.length?badge('Timing conflict',true):badge(trial.slack<0?time(-trial.slack)+' late':time(trial.slack)+' spare',trial.slack<0)}</div>
    ${trial.conflicts.length?'<p class="fact">'+trial.conflicts.join(' ')+'</p>':''}
    <small>${trial.partial?'Some constraints are unknown. ':''}Other intervals and adjacent records stay fixed. This cannot predict a rerun.</small></div>`;
}
function caseReview(){
  const ix=selectedPhase(),delta=j.excess[ix];
  const row=c.rows?.[j.id];
  const lead=j.leaders.includes(ix)&&j.miss;
  const info=S.evidence(j);
  const high=j.excess.reduce((n,x)=>n+Math.max(0,x),0);
  const low=j.excess.reduce((n,x)=>n-Math.min(0,x),0);
  if(Math.abs(j.slack)<=Number(a.m.resolution))info.push('Within one reported resolution of the deadline. Check uncertainty and repeat.');
  const firstCross=j.marks.slice(0,7).findIndex(n=>n>a.deadline);
  const crossed=firstCross<0?'No boundary past deadline':boundaries[firstCross];
  const recommendation=j.miss?j.next:'No completion overrun. Inspect variation across repeated captures.';
  return `<div class="evidence">
    <div class="row">${badge(lead?'Largest excess':delta>0?'Over allocation':'Within allocation',delta>0)}
    ${!lead&&j.miss?btn('phase'+j.lead,'Show largest','link'):''}</div>
    <h3>${S.phases[ix]}</h3>
    <div class="equation">${time(j.spans[ix])} − ${time(a.budget[ix])} = <strong class="${delta>0?'red':''}">${signed(delta)}</strong></div>
    <p>${rationale[ix]}</p>
    <div class="bounds"><span>${boundaries[ix]}<strong>${time(j.marks[ix])}</strong></span><span>→</span><span>${boundaries[ix+1]}<strong>${time(j.marks[ix+1])}</strong></span></div>
    ${j.miss?'<h4>Overrun accounting</h4><p>'+time(high)+' excess − '+time(low)+' offset = <strong>'+time(j.over)+'</strong></p>':''}
    <h4>First late mark</h4><p>${crossed}</p>
    ${info.map(f=>'<p class="fact">'+f+'</p>').join('')}
    <h4>Next check · ${j.miss?j.label:'On time'}</h4><p>${recommendation}</p>
    <small>Intervals are observed. CPU use and scheduling cause are unknown.</small>
    ${row?btn('nav4','After · '+time(row.other.total)+' '+icon(9),'wide'):btn('nav6','Load a corrected run','wide')}</div>`;
}
function incident(){
  const title=`Request waterfall <span class="quiet">/ ${id(j.id)}</span>`;
  return picker()+`<div class="grid investigation">${box(title,waveform()+substitution(),btn('nav3','IPC path '+icon(9),'link'))}
    ${box('Evidence & next check',caseReview())}</div>`+records();
}
