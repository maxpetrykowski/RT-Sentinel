/* Local application workspace. All interpolated data is validated by the analyzer.
   Editable form inputs and errors are set via DOM properties. */
function applicationWorkspace(){
  const button=(k,label,cls='')=>'<button type="button" data-app="'+k+'" class="'+cls+'">'+label+'</button>';
  const conf={key:'tiles',count:'4',profile:'pipeline',offset:'0',period:'150000000',deadline:'100000000',
    stages:'start=20000000 render=50000000 average=30000000'};
  let before=null,after=null,pair=null,permit,stream,job,screen='home',warning='',preview='',narrow=false;
  const status=x=>x.m.origin==='synthetic'?'Synthetic example':'Declared QNX · unverified';
  const reportText=()=>S.applications.report(before,job,after,permit);
  function choose(s,id){
    stream=s;
    job=id===undefined?s.jobs.reduce((best,z)=>!best||z.over>best.over||z.over===best.over&&z.total>best.total?z:best,null):
      s.jobs.find(x=>x.id===id);
  }
  function accept(run,second){
    if(second){
      if(!before||run.schema!==3)throw Error('Choose two application captures.');
      after=run;permit=undefined;pair=S.compare(before,after);screen='pair';
    }else{
      before=run;after=pair=null;permit=undefined;narrow=false;
      choose(run.streams.find(s=>s.misses)||run.streams.find(s=>s.jobs.length)||run.streams[0]);
      screen='inspect';
    }
    appMode=true;warning='';
  }
  function demoPair(tile=false){
    accept(S.parse(exampleApplication(tile?'tiles':'v1')),false);
    if(!tile)accept(S.parse(exampleApplication('v2')),true);
    screen='inspect';
  }
  function filePicker(second){
    return '<label class="ap-import">'+(second?'Load candidate':'Open capture')+
      '<input type="file" accept=".json,application/json" id="'+(second?'candidate':'baseline')+'"></label>';
  }
  function home(){
    const audio=button('audio','Inspect audio example '+icon(9),'primary');
    return '<div class="ap-intro">'+box('Start with a transaction',
      '<div class="pad"><p>Choose the point where work must finish. Divide the time from the scheduled release to that point into named intervals.</p>'+
      '<div class="ap-flow"><div>Release</div><span>start</span><span>render</span><span>average</span><div>Due</div></div>'+
      '<small>Illustrative pipeline · each mark ends one interval</small>'+
      '<div class="ap-step"><b>1</b><div><strong>Define your timing contract</strong><p>Set the release grid, deadline and allocations. Generate a checked C initializer.</p>'+button('contract','Design a contract '+icon(9),'link')+'</div></div>'+
      '<div class="ap-step"><b>2</b><div><strong>Record in your application</strong><p>Link librts3.a. Use one recorder per serial client. Mark work boundaries and write JSON after the threads stop.</p>'+button('tiles','Explore a custom pipeline','link')+'</div></div>'+
      '<div class="ap-step"><b>3</b><div><strong>Review before comparing</strong><p>Open a private file below. Check the recorded workload and review any revision change.</p>'+filePicker(false)+'</div></div></div>')+
      box('Try a two-client investigation','<div class="pad"><small>SYNTHETIC &nbsp; / &nbsp; AUDIO INDEXER</small><h3>Which block ran late?</h3>'+
      '<p>Trace two clients through a shared QNX service. Follow one request from release to reply, then compare an edited client.</p>'+
      '<div class="ap-mini"><span>left</span><div>prepare</div><span>right</span><div>prepare</div><strong>IPC<br>service</strong></div>'+
      '<small>Conceptual flow · no timing scale</small><div class="controls">'+audio+'</div>'+
      '<hr><strong>Already using the lab?</strong><p>Open a schema 1 or 2 file here, or return to the original guided scenarios.</p>'+button('lab','Open laboratory','link')+'</div>')+'</div>';
  }
  function design(){
    const field=(k,l)=>'<label>'+l+'<input data-conf="'+k+'" maxlength="64" spellcheck="false"></label>';
    return '<div class="ap-intro">'+box('Stream definition','<div class="pad">'+
      '<div class="controls">'+button('preset','Pipeline preset')+button('native','IPC preset')+'</div>'+
      '<div class="ap-fields">'+field('key','Stream key')+field('count','Scheduled jobs')+
      field('period','Period · ns')+field('deadline','Deadline · ns')+field('offset','Offset · ns')+
      '<label>Profile<select data-conf="profile"><option>pipeline</option><option>ipc</option></select></label></div>'+
      '<label>Intervals in order · name=nanoseconds<textarea rows="4" maxlength="480" spellcheck="false" data-conf="stages"></textarea></label>'+
      '<p>Use 2–8 unique intervals. Start with <code>start</code>. Allocate the exact deadline, at most one period. IPC requires the six preset names. Use short ASCII IDs.</p>'+
      button('generate','Validate and generate','primary')+'</div>')+
      box('C integration','<div class="pad"><p>Build the library with <code>tools&#92;application.cmd</code> in the private source tree. Include the generated declarations once per translation unit.</p>'+
      (preview?'<pre id="snippet"></pre>'+button('download','Save capture_spec.h'):'<p class="muted">Your checked initializer will appear here.</p>')+
      '<hr><p>Call <code>rts3_init</code> with a common future monotonic epoch. Use <code>rts3_release</code> before each wait. End each interval with <code>rts3_mark</code> or <code>rts3_mark_at</code>. Check every return code.</p>'+
      '<p>After joining writers, call <code>rts3_write</code> once. See docs/INTEGRATION.md and target/audio_index.c for the complete example.</p></div>')+'</div>';
  }
  function selectionBar(){
    const s=stream;
    return '<div class="panel row ap-pick"><div class="controls"><label>Stream <select id="track">'+before.streams.map(z=>
      '<option '+(s===z?'selected':'')+'>'+z.key+'</option>').join('')+'</select></label>'+
      (job?button('prev','Previous')+'<label>Job <input type="number" id="jobId" min="0" max="'+(s.count-1)+'" value="'+job.id+'"></label>'+
        button('next','Next')+button('late','Next miss','link'):'No valid jobs')+'</div>'+
      '<small>'+s.profile+' &nbsp; / &nbsp; '+time(s.period)+' period &nbsp; / &nbsp; '+time(s.deadline)+' deadline</small></div>';
  }
  function timeline(){
    const p=BigInt(stream.period),j=job;
    const start=narrow?j.release:j.release-p;
    const end=narrow?(j.finish>j.due?j.finish:j.due):j.finish>j.release+2n*p?j.finish:j.release+2n*p;
    const pos=t=>Math.max(0,Math.min(100,Number(t-start)/Number(end-start)*100));
    const lanes=before.streams.map((s,i)=>{
      // A zero-width lifetime is a point. Count either boundary and draw a marker
      // inside the viewport without changing the positive-overlap calculation.
      const visible=s.jobs.filter(z=>z.t[0]===z.finish?
        z.finish>=start&&z.finish<=end:z.t[0]<end&&z.finish>start);
      const bars=visible.slice(0,48);
      if(s===stream&&!bars.includes(j)&&visible.includes(j))bars.push(j);
      return '<div class="ap-lane">'+button('track-'+i,s.key,'link')+
        '<div class="ap-track"><div class="ap-ref" style="left:'+pos(j.release)+'%;width:'+(pos(j.due)-pos(j.release))+'%"></div>'+
        bars.map(z=>'<button data-app="open-'+i+'-'+z.id+'" aria-label="'+s.key+' '+id(z.id)+' '+(z.miss?'late':'met')+'" title="'+s.key+' '+id(z.id)+' · '+time(z.total)+(z.miss?' · late':' · met')+
          '" aria-pressed="'+(j===z)+'" class="ap-bar '+(z.miss?'late ':'')+(j===z?'active':'')+'" style="left:min('+pos(z.t[0])+'%,calc(100% - 3px));width:'+Math.max(.08,pos(z.finish)-pos(z.t[0]))+'%"><span>'+id(z.id)+'</span></button>').join('')+
        '</div><small>'+visible.length+(visible.length>48?' · clipped':'')+'</small></div>';
    }).join('');
    const concurrent=S.applications.overlaps(before,j);
    return box('Shared clock · start to finish','<div class="pad">'+lanes+
      '<div class="ap-axis"><span>'+signed(Number(start-j.release))+'</span><span>Relative to '+j.key+' '+id(j.id)+'</span><span>'+signed(Number(end-j.release))+'</span></div>'+
      '<p class="muted">Shading runs from release to deadline. A red bar with a striped edge means late. Lane counts refer to the window. Up to 48 jobs plus the selection per lane. Zero-length jobs use point markers. Widths have a visual minimum.</p>'+
      '<strong>'+concurrent.length+' overlapping job'+(concurrent.length===1?'':'s')+'</strong> · positive intersections of observed lifetimes only'+
      '<div class="controls">'+concurrent.slice(0,6).map(x=>button('open-'+x.index+'-'+x.id,x.key+' '+id(x.id)+' · '+time(x.ns),'mini')).join('')+'</div></div>',
      button('zoom',narrow?'Show context':'Focus request','mini'));
  }
  function streams(){
    return box('Capture inventory',table(['Stream','Valid / planned','Missed','Min','Median','p95','Max','Policy / priority'],
      before.streams.map((s,i)=>'<tr><td>'+button('track-'+i,s.key,'link')+'</td><td>'+s.jobs.length+' / '+s.count+
        '</td><td>'+(s.jobs.length?s.misses:'—')+'</td>'+['min','median','p95','max'].map(k=>'<td>'+time(s.response?.[k])+'</td>').join('')+
        '<td>'+s.policy+' / '+s.priority+'</td></tr>'))+
        '<div class="pad muted">Response statistics use valid jobs. p95 requires 20 samples per stream. Missed '+(before.valid?before.misses:'unknown')+
        ' across '+before.valid+' valid jobs ('+pct(before.rate)+'). Dropped marks · '+before.m.dropped+'.</div>');
  }
  function inspect(){
    const s=stream,z=job;
    if(!z)return selectionBar()+streams()+box('Excluded jobs','<p class="pad">No complete evidence in this stream. See the full report for details.</p>');
    const e=S.applications.explain(s,z);
    const stats=statsStrip([['Response',time(z.total),s.key+' · '+id(z.id)],['Signed slack',signed(z.slack),z.miss?time(z.over)+' late':'Deadline met',z.miss?'red':''],
      ['Start delay',time(z.spans[0]),'Carry-in '+time(z.carry)],[s.profile==='ipc'?'Nested IPC':'Start to finish',time(z.ipc??(z.total-z.spans[0])),s.profile==='ipc'?'Send marker to return':'Excludes start delay']]);
    const w=Math.max(s.deadline,z.total);
    const evidence=box('Interval evidence',table(['Interval','Elapsed','Budget','Excess','End mark · ns'],
      s.names.map((n,i)=>'<tr'+(z.leaders.includes(n)?' class="ap-lead"':'')+'><td>'+n+'</td><td>'+time(z.spans[i])+
        '</td><td>'+time(s.budget[i])+'</td><td>'+signed(z.excess[i])+'</td><td>'+z.t[i]+'</td></tr>'))+
      '<div class="pad muted">Release '+z.release+' · due '+z.due+' ns · resolution '+before.m.resolution+' ns<br>'+
      'Positive deviations '+time(e.gross)+' · unused allocation '+time(e.offset)+' · first late mark '+(e.crossing??'none')+'</div>');
    const summary=box('Investigation','<div class="pad"><h3>'+e.conclusion+'</h3><p>'+e.next+'</p>'+
      '<div class="ap-stack">'+s.names.map((n,k)=>'<span style="width:'+(100*z.spans[k]/w)+'%;background:'+colors[k%colors.length]+'" title="'+n+' · '+time(z.spans[k])+'"></span>').join('')+
      '<b style="left:'+(100*s.deadline/w)+'%"></b></div><small>Release to finish · vertical line marks deadline</small>'+
      (z.miss?'<p>'+e.test+'</p>':'')+
      '<p>Direct timing evidence. '+e.uncertainty+'</p>'+button('pair','Review revisions '+icon(9),'link')+'</div>');
    return selectionBar()+stats+timeline()+'<div class="ap-intro">'+evidence+summary+'</div>'+streams();
  }
  function compareView(){
    const m=before.m;
    const head=box('Compatibility review','<div class="pad"><div class="row"><strong>'+m.revision+' / '+m.run+
      (after?' → '+after.m.revision+' / '+after.m.run:'')+'</strong>'+filePicker(true)+'</div>'+
      (after?'<p>Candidate · '+status(after)+' / '+after.m.application+' / '+after.m.environment+' / '+after.m.workload+' / '+after.m.resolution+' ns resolution</p>':'')+
      '<p>Baseline · '+m.application+' / '+m.environment+' / '+m.workload+' / '+m.resolution+' ns resolution</p>'+
      (!pair?'<p>Choose another capture of the same workload.</p>':pair.reason?'<div class="warning">'+pair.reason+
       (pair.required?'<p>Declared conditions match. Confirm equivalent inputs, instrumentation boundaries and runtime setup before comparing.</p>'+button('approve','Compare '+pair.required,'primary'):'')+'</div>':
       '<p>Matched by stream and scheduled job. Equal declarations cannot establish equal external load or prove a causal effect.</p>')+'</div>',
       after?button('remove','Remove candidate','mini'):'');
    if(!pair||pair.reason)return head+streams();
    const match=pair.streams.find(s=>s.key===stream.key);
    const other=after.streams.find(s=>s.key===stream.key);
    const z=other.jobs[job.id],change=match.rows[job.id];
    return head+statsStrip([['Misses',before.misses+' → '+after.misses,before.valid+' matched jobs'],
      ['Recovered',pair.recovered,'All streams'],['New misses',pair.regressed,'All streams',pair.regressed?'red':''],
      ['Miss rate change',Number(pair.percentagePoints.toFixed(3))+' pp','Candidate minus baseline']])+selectionBar()+
      box(stream.key+' '+id(job.id)+' · '+time(job.total)+' → '+time(z.total),
        table(['Interval','Baseline','Candidate','Change'],stream.names.map((n,k)=>'<tr><td>'+n+'</td><td>'+time(job.spans[k])+'</td><td>'+
          time(z.spans[k])+'</td><td>'+signed(change.changes[k])+'</td></tr>')),'Δ '+signed(change.delta))+
      box('Transitions by stream',table(['Stream','Recovered','New misses','First new IDs'],pair.streams.map((s,i)=>
        '<tr><td>'+button('track-'+i,s.key,'link')+'</td><td>'+s.recovered+'</td><td>'+s.newMissIds.length+'</td><td><div class="controls">'+
          (s.newMissIds.slice(0,8).map(n=>button('jump-'+i+'-'+n,id(n),'mini')).join('')||'—')+'</div></td></tr>')));
  }
  function show(){
    const tabs=[['home','Get started',7],['contract','Contract builder',6],['inspect','Investigation',1],['pair','Revision review',4],['report','Evidence report',5]];
    const title=screen==='home'?'Instrument your application':tabs.find(t=>t[0]===screen)[1];
    const m=before?.m;
    const content=screen==='home'?home():screen==='contract'?design():!before?
      box('Choose a baseline','<div class="pad"><p>No application capture loaded.</p>'+filePicker(false)+button('audio','Try the audio example','link')+'</div>'):
      screen==='inspect'?inspect():screen==='pair'?compareView():
      box('Private report','<pre id="appReport"></pre>',button('save','Save full report','primary'));
    root.innerHTML='<aside>'+studioBrand+'<nav aria-label="Application views"><small>APPLICATION</small>'+
      tabs.map(([k,label,i])=>'<button data-app="'+k+'" '+(screen===k?'aria-current="page"':'')+'>'+icon(i)+label+'</button>').join('')+
      '<small>EXAMPLES</small>'+button('audio',icon(3)+'Audio indexer')+button('tiles',icon(0)+'Tile pipeline')+
      button('lab',icon(7)+'Laboratory')+'</nav><div class="asidefoot"><span><i></i> Offline workspace</span><small>Application · schema 3</small></div></aside>'+
      '<main class="ap"><header><div><span class="origin">'+(before?status(before):'Local files only')+'</span><span class="crumb">'+(before?m.application+' / '+m.revision+' / '+m.run:'RT Sentinel &nbsp; / &nbsp; Application integration')+
      '</span></div><div class="controls">'+(before?button('export','Save baseline')+button('clear','Clear'):'')+filePicker(false).replace('baseline','topFile')+'</div></header>'+
      '<div class="canvas"><div class="row heading"><div><h1 tabindex="-1">'+title+'</h1><small>'+
      (before?m.environment+' · '+m.workload+' · CLOCK_MONOTONIC':'A private workflow for application deadlines on QNX 8')+'</small></div>'+
      (screen==='home'&&before?button('inspect','Return to capture','primary'):'')+'</div>'+
      (warning?'<div id="apWarning" class="warning" role="alert"></div>':'')+
      (before?.issues.length?'<div class="warning">Partial · '+before.issues.join(' · ')+'. No comparison. See report for exclusions.</div>':'')+
      (before?.reordered?'<div class="warning">Records reordered by stream, job and interval.</div>':'')+
      content+'<footer>Private prototype · No network · Elapsed intervals only · Origin is self-declared</footer></div></main>';
    if(warning)root.querySelector('#apWarning').textContent=warning;
    for(const el of root.querySelectorAll('[data-conf]'))el.value=conf[el.dataset.conf];
    if(root.querySelector('#snippet'))root.querySelector('#snippet').textContent=preview;
    if(root.querySelector('#appReport')){
      const full=reportText();
      root.querySelector('#appReport').textContent=full.length>20000?full.slice(0,20000)+'\nPreview limited. Save full report for all exclusions.':full;
    }
    nameScrollAreas();
    document.getElementById('status').textContent=warning||title+(job?' · '+job.key+' '+id(job.id):'');
  }
  function action(k){
    stopReplay();cancelLoad();warning='';
    const old=screen;
    appMode=true;
    if(k==='lab'){appMode=false;focused=false;view=0;loadDemo('E');render();focusHeading();return;}
    if(k==='audio'||k==='tiles')demoPair(k==='tiles');
    else if(k==='clear'){selectRun(null,null);before=after=job=stream=pair=null;permit=undefined;screen='home';}
    else if(k==='remove'){after=pair=null;permit=undefined;}
    else if(k==='approve'&&pair?.required){permit=pair.required;pair=S.compare(before,after,permit);}
    else if(k==='save')return save('application-report.txt',reportText());
    else if(k==='export')return save('application-baseline.json',JSON.stringify(before.m));
    else if(k==='download'&&preview)return save('capture_spec.h',preview);
    else if(k==='native'||k==='preset'){
      const row=JSON.parse(exampleApplication(k==='native'?'v1':'tiles')).streams[0];
      Object.assign(conf,{key:row[0],profile:row[1],count:String(row[2]),offset:row[3],period:row[4],deadline:row[5],
        stages:row.slice(8).reduce((str,x,i)=>str+(i%2?'=':' ')+x,'').trim()});
      preview='';
    }else if(k==='generate'){
      try{preview=contractSource(S,conf)}catch(err){preview='';warning=err.message;}
    }else if(k==='prev'||k==='next'||k==='late'){
      const list=stream.jobs;
      if(k==='late'){
        const miss=list.find(x=>x.miss&&x.id>job.id)||list.find(x=>x.miss);
        if(!miss)warning='No missed jobs in this stream.';else job=miss;
      }else job=list[(list.indexOf(job)+(k==='next'?1:-1)+list.length)%list.length];
    }else if(k==='zoom')narrow=!narrow;
    else if(k.includes('-')){
      const [op,i,n]=k.split('-');
      choose(before.streams[+i],n===undefined?undefined:+n);
      if(op==='open')screen='inspect';
    }else if(['home','contract','inspect','pair','report'].includes(k))screen=k;
    else if(k==='abort')warning='Import cancelled. Selection retained.';
    show();
    const next=root.querySelector('[data-app="'+k+'"]');
    if(old!==screen||warning||k==='home'||!next)focusHeading();
    else next.focus({preventScroll:true});
  }
  root.addEventListener('click',e=>{
    const el=e.target.closest('[data-app]');if(el)action(el.dataset.app);
  });
  root.addEventListener('input',e=>{
    if(e.target.dataset.conf){
      conf[e.target.dataset.conf]=e.target.value;
      preview='';root.querySelector('#snippet')?.remove();root.querySelector('[data-app="download"]')?.remove();
    }
  });
  root.addEventListener('change',e=>{
    const el=e.target;
    if(['baseline','topFile','candidate'].includes(el.id))importFile(el.files[0],el.id==='candidate');
    if(!['track','jobId'].includes(el.id))return;
    cancelLoad();warning='';
    if(el.id==='track')choose(before.streams[el.selectedIndex]);
    else{
      const found=stream.jobs.find(x=>x.id===el.valueAsNumber);
      if(found)job=found;else warning='No complete job at this position.';
    }
    show();root.querySelector('#'+el.id)?.focus({preventScroll:true});
  });
  if(initialView==='audio'||initialView==='review'){demoPair();if(initialView==='review')screen='pair';}
  if(initialView==='contract')screen='contract';
  return {show,accept,action,error:msg=>{warning=msg;}};
}
