/* Application format, independent of the historic demonstration modes.
   Functions stay inside the factory for the browser's isolated file worker. */
function makeApplications(helpers){
  'use strict';
  const {requireThat:need,integer,duration,stats}=helpers;
  const max=18446744073709551615n;
  const hour=3600000000000n;
  const token=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(x);
  const unsigned=x=>Number.isInteger(x)&&x>=0&&x<=4294967295;
  const small=s=>{const n=integer(s);need(n<=hour,'Duration above one hour.');return Number(n)};
  const ipc=['start','prepare','request','service','hold','return'];
  const sum=a=>a.reduce((x,y)=>x+y,0);
  function contract(row,epoch){
    need(Array.isArray(row)&&row.length>=12&&row.length<=24&&row.length%2===0,
      'Use 2 to 8 intervals per stream.');
    const [key,profile,count,offsetText,periodText,deadlineText,policy,priority]=row;
    need(token(key)&&['ipc','pipeline'].includes(profile),'Unsupported stream name or profile.');
    need(unsigned(policy)&&unsigned(priority)&&unsigned(count)&&count&&count<=10000,
      'Invalid scheduling fields or count in '+key+'.');
    const offset=small(offsetText),period=duration(periodText),deadline=duration(deadlineText);
    need(deadline<=period,'Deadline exceeds the period in '+key+'.');
    const names=[],budget=[];
    for(let i=8;i<row.length;i+=2){
      need(token(row[i])&&!names.includes(row[i]),'Invalid or repeated phase name in '+key+'.');
      names.push(row[i]);budget.push(small(row[i+1]));
    }
    need(names[0]==='start','First interval must be start.');
    need(profile!=='ipc'||names.join(',')===ipc.join(','),'Unexpected IPC boundaries.');
    need(sum(budget)===deadline,'Interval budgets must add up to the deadline for '+key+'.');
    const base=epoch+BigInt(offset);
    need(base+BigInt(count-1)*BigInt(period)+BigInt(deadline)<=max,'Release grid exceeds uint64.');
    return {key,profile,count,offset,period,deadline,policy,priority,names,budget,base};
  }
  const fields=['schema','origin','unit','clock','application','revision','run','environment',
    'workload','epoch','resolution','streams','events','written','dropped'];
  function parse(m){
    need(m.schema===3&&Object.keys(m).length===fields.length&&fields.every(k=>Object.hasOwn(m,k)),
      'Expected only the required schema 3 fields.');
    need(['synthetic','qnx'].includes(m.origin)&&m.clock==='CLOCK_MONOTONIC'&&m.unit==='ns',
      'Expected declared QNX or synthetic monotonic nanoseconds.');
    need([m.application,m.revision,m.run,m.workload,m.environment].every(token),'Invalid application identifiers.');
    const epoch=integer(m.epoch);
    duration(m.resolution);
    need(unsigned(m.written)&&Number.isSafeInteger(m.dropped)&&m.dropped>=0&&
      Array.isArray(m.events)&&m.events.length<=80000,'Invalid application event counts.');
    need(Array.isArray(m.streams)&&m.streams.length>=1&&m.streams.length<=32,'Expected 1 to 32 streams.');
    const streams=m.streams.map(s=>contract(s,epoch));
    const planned=sum(streams.map(s=>s.count));
    need(planned<=10000,'10,000 total scheduled jobs maximum.');
    const index=new Map();
    for(const s of streams){
      need(!index.has(s.key),'Duplicate stream identifier.');
      s.rows=Array.from({length:s.count},()=>({t:[]}));
      s.reordered=false;s.last=-1;
      index.set(s.key,s);
    }
    for(const e of m.events){
      need(Array.isArray(e)&&e.length===4,'Expected [stream, job, phase, timestamp].');
      const [key,id,k,value]=e,s=index.get(key);
      need(s&&unsigned(id)&&id<s.count&&unsigned(k)&&k<s.names.length,'Unknown stream, job or phase.');
      const row=s.rows[id],pos=id*s.names.length+k;
      if(pos<s.last)s.reordered=true;
      s.last=pos;
      if(row.t[k]!==undefined)row.problem='duplicate '+s.names[k];
      row.t[k]=integer(value);
    }
    const issues=[];
    for(const s of streams){
      const jobs=[],invalid=[];
      const {names,deadline,budget}=s;
      let previous=null;
      for(let id=0;id<s.count;id++){
        const row=s.rows[id],release=s.base+BigInt(id)*BigInt(s.period);
        const t=row.t;
        let why=row.problem;
        for(let k=0;k<names.length&&!why;k++){
          if(t[k]===undefined)why='missing '+names[k];
          else if(t[k]<(k?t[k-1]:release))why='reversed '+names[k];
          else if(t[k]-release>hour)why='response above one hour';
        }
        if(!why&&previous&&t[0]<previous.finish)why='overlapping work within serial stream';
        if(why){invalid.push({id,reason:why});continue;}
        const finish=t.at(-1),marks=[0,...t.map(x=>Number(x-release))];
        const spans=names.map((_,k)=>marks[k+1]-marks[k]);
        const total=marks.at(-1),slack=deadline-total,miss=slack<0;
        const excess=spans.map((n,k)=>n-budget[k]),high=Math.max(...excess);
        const leaders=names.filter((_,k)=>excess[k]===high&&high>0);
        const prior=previous&&previous.id===id-1?previous:null;
        const carry=prior?Math.max(0,prior.total-s.period):null;
        const jitter=prior?spans[0]-prior.spans[0]:null;
        const job={key:s.key,id,t,release,finish,due:release+BigInt(deadline),marks,spans,total,
          slack,miss,over:Math.max(0,-slack),leaders,excess,carry,jitter,
          ipc:s.profile==='ipc'?marks[6]-marks[2]:null};
        jobs.push(job);previous=job;
      }
      delete s.rows;delete s.last;
      const misses=jobs.filter(j=>j.miss).length;
      Object.assign(s,{jobs,invalid,misses,rate:jobs.length?misses/jobs.length:null,
        response:stats(jobs.map(j=>j.total)),ipc:s.profile==='ipc'?stats(jobs.map(j=>j.ipc)):null});
      if(invalid.length)issues.push(s.key+' excluded '+invalid.length+' jobs');
    }
    const valid=sum(streams.map(s=>s.jobs.length)),misses=sum(streams.map(s=>s.misses));
    if(m.written!==m.events.length||m.written!==sum(streams.map(s=>s.count*s.names.length))||m.dropped)
      issues.push('Event accounting mismatch or loss');
    return {schema:3,m,streams,planned,valid,misses,rate:valid?misses/valid:null,
      reordered:streams.some(s=>s.reordered),issues,complete:issues.length===0};
  }
  function compare(a,b,permit){
    if(a?.schema!==3||b?.schema!==3)return {reason:'Choose two application captures (schema 3).'};
    if(!a.complete||!b.complete)return {reason:'Incomplete captures cannot be paired.'};
    const A=a.m,B=b.m;
    const reasons=[];
    if(A.run===B.run)reasons.push('same run ID');
    for(const k of ['application','origin','environment','workload','resolution','clock','unit'])
      if(A[k]!==B[k])reasons.push(k);
    const pairs=[];
    if(a.streams.length!==b.streams.length)reasons.push('stream count');
    for(const s of a.streams){
      const other=b.streams.find(x=>x.key===s.key);
      if(!other){reasons.push('missing stream '+s.key);continue;}
      for(const k of ['profile','count','period','deadline','offset','policy','priority','budget','names'])
        if(JSON.stringify(s[k])!==JSON.stringify(other[k]))reasons.push(s.key+' '+k);
      pairs.push([s,other]);
    }
    if(reasons.length)return {reason:'Incompatible · '+reasons.join(', '),reasons};
    const transition=A.revision+':'+B.revision;
    if((A.revision!==B.revision||permit!==undefined)&&permit!==transition)
      return {reason:'Explicitly review the revision change '+transition+'.',required:transition};
    const streams=pairs.map(([s,other])=>{
      const rows=s.jobs.map((job,id)=>{
        const after=other.jobs[id];
        return {id,delta:after.total-job.total,changes:job.spans.map((v,i)=>after.spans[i]-v),
          recovered:job.miss&&!after.miss,regressed:!job.miss&&after.miss};
      });
      return {key:s.key,rows,recovered:rows.filter(r=>r.recovered).length,
        newMissIds:rows.filter(r=>r.regressed).map(r=>r.id)};
    });
    return {transition,streams,recovered:sum(streams.map(s=>s.recovered)),
      regressed:sum(streams.map(s=>s.newMissIds.length)),percentagePoints:100*(b.misses-a.misses)/a.valid};
  }
  function explain(s,j){
    const gross=sum(j.excess.filter(x=>x>0)),offset=gross+j.slack;
    const crossing=s.names.find((_,k)=>j.marks[k+1]>s.deadline);
    const advice=j.leaders.map(label=>{
      if(label==='start')return 'Check the release timer and preceding work in '+s.key+'.';
      if(s.profile==='ipc'&&label==='request')return 'Instrument receiver entry before attributing the request path to queueing.';
      if(s.profile==='ipc'&&label==='hold')return 'Check the path between work completion and reply intent.';
      return 'Add a boundary inside '+label+' and retest the same workload.';
    });
    const maxExcess=Math.max(...j.excess);
    const saving=Math.max(0,maxExcess);
    const remaining=Math.max(0,j.over-saving);
    const test=j.miss?'If one largest excess fell to budget with all other durations fixed, '+
      (remaining?remaining+' ns would still be late.':'the deadline would be met.')+
      ' This arithmetic ignores constraints such as prior work.':'';
    return {gross,offset,saving,remaining,test,crossing:crossing??null,
      conclusion:j.miss?'Largest positive deviation · '+j.leaders.join(' + '):'Met the recorded deadline.',
      next:j.miss?advice.join(' '):'Check other releases and tails before generalizing.',
      uncertainty:'Elapsed intervals do not identify CPU demand, blocking or scheduler cause.'};
  }
  function report(a,job,b,permit){
    const m=a.m;
    const lines=['RT SENTINEL / PRIVATE APPLICATION REPORT',m.origin==='qnx'?'DECLARED QNX · UNAUTHENTICATED':'SYNTHETIC EXAMPLE',
      m.application+' · '+m.revision+' · run '+m.run+' · '+m.environment+' · '+m.workload,
      'CLOCK_MONOTONIC · ns · resolution '+m.resolution,
      'Valid '+a.valid+'/'+a.planned+' · misses '+(a.valid?a.misses:'unknown')+' · dropped '+m.dropped,
      ...a.issues];
    for(const s of a.streams){
      lines.push('',s.key+' · '+s.profile+' · deadline '+s.deadline+' · period '+s.period+' · offset '+s.offset,
        'Valid '+s.jobs.length+' · missed '+(s.jobs.length?s.misses:'unknown')+' · p95 '+(s.response?.p95??'unavailable'));
      for(const x of s.invalid)lines.push('Excluded '+s.key+' #'+x.id+' · '+x.reason);
    }
    if(job){
      const s=a.streams.find(x=>x.key===job.key);
      need(s?.jobs.includes(job),'Mismatched request.');
      const e=explain(s,job);
      lines.push('',job.key+' #'+job.id+' · release '+job.release+' · due '+job.due,
        'Response '+job.total+' · slack '+job.slack+' · overrun '+job.over,
        'Interval / end / elapsed / budget / difference');
      s.names.forEach((n,i)=>lines.push([n,job.t[i],job.spans[i],s.budget[i],job.excess[i]].join(' / ')));
      lines.push(e.conclusion,e.next,e.test,e.uncertainty);
      if(job.ipc!==null)lines.push('Nested IPC '+job.ipc);
    }
    if(b){
      const c=compare(a,b,permit);
      lines.push('',b.m.revision+' · run '+b.m.run+' · declared '+b.m.origin+' · '+b.m.application+' · '+b.m.environment+' · '+b.m.workload);
      if(c.reason)lines.push(c.reason);
      else{
        lines.push('Reviewed pair '+c.transition+' · recovered '+c.recovered+' · new misses '+c.regressed);
        for(const s of c.streams)lines.push(s.key+' newly late IDs · '+(s.newMissIds.join(', ')||'none'));
        if(job){
          const selected=c.streams.find(s=>s.key===job.key).rows[job.id];
          const s=b.streams.find(s=>s.key===job.key);
          const other=s.jobs[job.id];
          lines.push('Selected response change '+selected.delta,'Candidate response '+other.total+' · slack '+other.slack);
          s.names.forEach((name,k)=>lines.push(name+' · candidate end '+other.t[k]+' · change '+selected.changes[k]));
        }
        lines.push('Equal declared conditions do not establish equal runtime load.');
      }
    }
    return lines.join('\n');
  }
  function overlaps(a,j){
    const result=[];
    a.streams.forEach((s,index)=>{
      if(s.key===j.key)return;
      for(const x of s.jobs){
        const left=j.t[0]>x.t[0]?j.t[0]:x.t[0];
        const right=j.finish<x.finish?j.finish:x.finish;
        if(right>left)result.push({index,key:s.key,id:x.id,ns:Number(right-left)});
      }
    });
    return result;
  }
  return {parse,contract,compare,explain,report,token,ipc,overlaps};
}
if(typeof module!=='undefined')module.exports=makeApplications;
