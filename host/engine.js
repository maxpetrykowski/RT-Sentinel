/* Pure analysis and serialization. No browser or QNX dependency. */
function createAnalyzer(makeApplications) {
  'use strict';
  const events = ['release','start','send','receive','processed','reply','return','deadline'];
  const phases = ['Start delay','Client work','Send to receipt','Service work','Reply hold','Return path'];
  const actions = [
    'Check the release timer, previous job and wake-up path. Correlate READY and RUNNING events in Momentics.',
    'Inspect pre-send preparation. Add a marker around conversion or validation and rerun.',
    'Check whether the receiver was waiting. Inspect queue occupancy and receiver scheduling in a matching trace.',
    'Split the handler into phases. Compare elapsed time with thread CPU time before blaming computation.',
    'Check deferred reply logic and waits after processing. Mark the final handoff before MsgReply.',
    'Inspect the reply boundary and client resumption with matching thread-state evidence.'
  ];
  const limit=5*1024*1024;
  const sum = xs => xs.reduce((a,b)=>a+b,0);
  function requireThat(ok,message) { if(!ok) throw new Error(message); }
  function integer(s) {
    requireThat(typeof s==='string' && /^(0|[1-9][0-9]{0,19})$/.test(s) &&
      BigInt(s)<=18446744073709551615n,'Expected an unsigned 64-bit nanosecond string.');
    return BigInt(s);
  }
  function duration(s) {
    const n=integer(s);
    requireThat(n>0n && n<=3600000000000n,'Duration out of range (0–1 h).');
    return Number(n);
  }
  // JSON.parse rounds number tokens and discards earlier duplicate member names.
  // Each schema has a single root object and only shallow arrays. Check those limits
  // before constructing arbitrary input trees. Leave JSON syntax to JSON.parse.
  function checkTokens(text) {
    const keys=new Set();
    let depth=0,braces=0,values=0,arrays=0;
    for(let k=0;k<text.length;k++) {
      const ch=text[k];
      if(ch==='"') {
        const start=k;
        while(++k<text.length && text[k]!=='"') {
          if(text[k]==='\\')k++;
          requireThat(k-start<=310,'String token exceeds schema limit.');
        }
        requireThat(k<text.length,'Unterminated JSON string.');
        let next=k+1;
        while(next<text.length && /\s/.test(text[next]))next++;
        if(text[next]===':') {
          const key=JSON.parse(text.slice(start,k+1));
          requireThat(!keys.has(key),'Duplicate capture property.');
          keys.add(key);
          requireThat(keys.size<=32,'Too many header fields.');
        }
        values++;
      } else if(ch==='{') {
        requireThat(++braces===1 && depth===0,'Unexpected nested object.');
      } else if(ch==='[') {
        requireThat(++arrays<=90002,'Too many capture arrays.');
        requireThat(++depth<=2,'Unsupported array nesting.');
      } else if(ch===']') {
        requireThat(--depth>=0,'Invalid array.');
      } else if(ch>='0'&&ch<='9') {
        const start=k;
        while(text[k+1]>='0'&&text[k+1]<='9')k++;
        requireThat(k-start<16,'Numeric token too large.');
        values++;
      } else if(!' \t\r\n,:}'.includes(ch)) {
        throw new Error('Only unsigned decimal integers, strings and arrays are allowed.');
      }
      requireThat(values<=325000,'Too many capture values.');
    }
  }
  function stats(xs) {
    if(!xs.length)return null;
    const a=xs.slice().sort((x,y)=>x-y),n=a.length;
    let total=0n,squares=0n;
    for(const value of a) {
      requireThat(Number.isSafeInteger(value),'Expected integral samples.');
      const x=BigInt(value);
      total+=x;
      squares+=x*x;
    }
    const varianceNumerator=BigInt(n)*squares-total*total;
    const varianceDenominator=n*n;
    return {min:a[0],median:(a[(n-1)>>1]+a[n>>1])/2,max:a[n-1],
      p95:n>=20?a[Math.floor((95*n+99)/100)-1]:null,
      // Divide before conversion so large integer sums retain their low bits.
      count:n,sum:String(total),mean:Number(total/BigInt(n))+Number(total%BigInt(n))/n,
      varianceNumerator:String(varianceNumerator),varianceDenominator,
      sd:Math.sqrt(Number(varianceNumerator)/varianceDenominator)};
  }
  function diagnose(spans,budget) {
    const total=sum(spans),slack=sum(budget)-total;
    const excess=spans.map((v,i)=>v-budget[i]);
    const biggest=Math.max(...excess);
    const leaders=excess.map((v,i)=>v===biggest && v>0?i:-1).filter(i=>i>=0);
    const lead=leaders[0];
    const over=Math.max(0,-slack);
    return {total,slack,over,miss:slack<0,excess,leaders,lead,
      label:over?leaders.map(i=>phases[i]).join(' + '):'Within deadline',
      note:over ? 'Direct timing evidence. The largest positive budget deviation is shown. Other intervals can offset it. The cause is unverified.' :
        'The transaction met its deadline. Individual intervals may still exceed their allocations.',
      next:over?leaders.map(i=>actions[i]).join(' '):'Keep a matched reference run. Inspect variation across repeated captures.'};
  }
  function parseTimeout(m,budget,period,first,deadline) {
    requireThat(m.outcome==='ETIMEDOUT' && m.count===1 && m.written===5 &&
      m.events.length===5 && m.dropped===0,'Incomplete timeout evidence. Keep the original recording.');
    const allowed=['release','start','send','timeout','deadline'];
    const limitNs=duration(m.timeoutLimit);
    const t=[];
    let reordered=false;
    for(const e of m.events) {
      requireThat(Array.isArray(e)&&e.length===3&&e[0]===0,'Expected one timeout probe.');
      const i=allowed.indexOf(e[1]);
      requireThat(i>=0 && t[i]===undefined,'Invalid or duplicate timeout boundary.');
      if(i!==t.length)reordered=true;
      t[i]=integer(e[2]);
    }
    requireThat(t[0]===first && t[4]===first+BigInt(deadline) && t[0]<=t[1] &&
      t[1]<=t[2] && t[2]<=t[3] && t[3]-first<=3600000000000n,'Invalid timeout chronology.');
    const outcome={code:'ETIMEDOUT',id:0,keys:allowed,t,limitNs,
      observed:Number(t[3]-first),waitSpan:Number(t[3]-t[2]),afterDeadline:t[3]>=t[4]};
    return {m,budget,period,deadline,outcome,jobs:[],misses:[],invalid:[],issues:[],
      response:null,ipc:null,rate:null,worst:null,complete:true,reordered};
  }
  function evidence(job) {
    const facts=[];
    if(job.marks[1]>job.total+job.slack)facts.push('Already past the deadline at start. Later work cannot explain that first crossing.');
    if(job.carry>0)facts.push('The previous return follows this release. Its overlap is part of start delay, never an additional interval.');
    if(job.listen!==null)facts.push(job.beforeListen>0?
      'The client submitted before the service marked receive intent. That portion precedes receiver entry. Kernel queue residence is unknown.':
      'The receiver marked intent by submission. The mark does not prove the thread was blocked inside MsgReceive.');
    if(job.leaders.length>1)facts.push('Several intervals tie for the largest budget excess.');
    if(job.miss&&job.excess.filter(x=>x>0).length>1)facts.push('More than one allocation was exceeded. A single change may be insufficient.');
    return facts;
  }
  const applications=makeApplications({requireThat,integer,duration,stats});
  function parse(text) {
    requireThat(typeof text==='string' && text.length<=limit && new TextEncoder().encode(text).length<=limit,'Select a JSON capture up to 5 MiB.');
    checkTokens(text);
    let m;
    try {m=JSON.parse(text);} catch {throw new Error('Invalid JSON. Check encoding and the end of the file.');}
    if(m?.schema===3)return applications.parse(m);
    requireThat(m && [1,2].includes(m.schema) && m.unit==='ns' && m.clock==='CLOCK_MONOTONIC','Expected RT Sentinel schema 1 or 2, monotonic nanoseconds.');
    const fields=['schema','origin','unit','clock','task','environment','revision','scenario','pair','count','period','budget','start','resolution','policy','priority','events','written','dropped'];
    const gate=m.schema===2&&m.pair==='Q'&&['Q','F'].includes(m.scenario);
    const timeout=m.schema===2&&m.pair==='T'&&m.scenario==='T';
    if(timeout)fields.push('outcome','timeoutLimit');
    requireThat(Object.keys(m).every(k=>fields.includes(k)),'Unsupported header field.');
    requireThat(['qnx','synthetic'].includes(m.origin) && [m.task,m.environment,m.revision].every(x=>typeof x==='string' && /^[A-Za-z0-9._-]{1,48}$/.test(x)),'Invalid origin or task metadata.');
    requireThat(gate||timeout||(m.schema===1 && typeof m.scenario==='string' && /^[A-F]$/.test(m.scenario) &&
      typeof m.pair==='string' && /^[A-E]$/.test(m.pair) && (m.scenario==='F'||m.scenario===m.pair)),'Invalid scenario pair.');
    requireThat([m.count,m.written,m.dropped,m.policy,m.priority].every(x=>Number.isSafeInteger(x)&&x>=0) &&
      m.count>0 && m.count<=10000 && Array.isArray(m.events) && m.events.length<=90000,'Invalid capture counts or scheduling metadata.');
    requireThat(Array.isArray(m.budget) && m.budget.length===6,'Six interval budgets required.');
    const budget=m.budget.map(duration), deadline=sum(budget),period=duration(m.period);
    const first=integer(m.start);
    duration(m.resolution);
    requireThat(deadline<=period,'Deadline exceeds period.');
    requireThat(first+BigInt(m.count-1)*BigInt(period)+BigInt(deadline)<=18446744073709551615n,
      'Scheduled grid exceeds uint64.');
    if(timeout)return parseTimeout(m,budget,period,first,deadline);
    const keys=gate?[...events,'listen']:events;
    const table=Array.from({length:m.count},()=>({t:[],issues:new Set()}));
    let prev=-1,reordered=false;
    for(const e of m.events) {
      requireThat(Array.isArray(e)&&e.length===3,'Expected an event triple.');
      const [id,key,time]=e,j=keys.indexOf(key);
      requireThat(Number.isInteger(id)&&id>=0&&id<m.count&&j>=0,'Unknown event or out-of-range correlation ID.');
      const row=table[id];
      const pos=j===8?m.count*8+id:id*8+j;
      if(pos<prev)reordered=true;
      prev=pos;
      if(row.t[j]!==undefined) row.issues.add('duplicate '+key);
      row.t[j]=integer(time);
    }
    const jobs=[],invalid=[];
    let priorFinish=null;
    table.forEach(({t,issues},id)=>{
      keys.forEach((k,j)=>{if(t[j]===undefined) issues.add('missing '+k);});
      const r=first+BigInt(id)*BigInt(period);
      if(!issues.size) {
        if(gate && (t[8]>t[3] || t[0]-t[8]>3600000000000n))issues.add('invalid receive intent');
        if(t[0]!==r || t[7]!==r+BigInt(deadline)) issues.add('contract mismatch');
        for(let j=1;j<=6;++j) if(t[j]<t[j-1]) issues.add('reversed timestamps');
        if(t[6]-t[0]>3600000000000n) issues.add('response above 1 h');
      }
      if(issues.size) {invalid.push({id,reason:[...issues].join(', ')});return;}
      // A later nominal release may precede the previous return. Actual work
      // cannot overlap a previous synchronous transaction in this schema.
      if(priorFinish!==null && t[1]<priorFinish) {
        invalid.push({id,reason:'overlapping work in a serial stream'});
        return;
      }
      if(gate && jobs.length && t[8]<jobs.at(-1).t[5]){
        invalid.push({id,reason:'receive intent precedes prior reply on a serial service'});
        return;
      }
      priorFinish=t[6];
      const marks=t.map(x=>Number(x-r));
      const spans=phases.map((_,j)=>marks[j+1]-marks[j]);
      const prior=jobs.at(-1);
      const jitter=prior && prior.id===id-1?marks[1]-prior.marks[1]:null;
      const carry=jitter===null ? null : Math.max(0,prior.total-period);
      const afterPrior=carry===null?null:spans[0]-carry;
      const listen=gate?marks[8]:null;
      const beforeListen=gate?Math.max(0,listen-marks[2]):null;
      const afterListen=gate?spans[2]-beforeListen:null;
      jobs.push({id,t,marks,spans,jitter,carry,afterPrior,listen,beforeListen,afterListen,ipc:marks[6]-marks[2],work:spans[1]+spans[3],
        ...diagnose(spans,budget)});
    });
    const issues=[];
    if(m.written!==m.events.length || m.written!==m.count*keys.length || m.dropped) issues.push('event accounting mismatch or loss');
    if(invalid.length) issues.push(invalid.length+' transactions excluded');
    const misses=jobs.filter(j=>j.miss);
    const worst=jobs.reduce((a,b)=>!a||b.total>a.total?b:a,null);
    return {m,jobs,misses,invalid,issues,reordered,budget,period,deadline,worst,
      complete:!issues.length,rate:jobs.length?misses.length/jobs.length:null,
      response:stats(jobs.map(j=>j.total)),ipc:stats(jobs.map(j=>j.ipc))};
  }
  function compare(a,b,revisionPermit) {
    if(a?.schema===3||b?.schema===3)return applications.compare(a,b,revisionPermit);
    if(!a||!b) return {reason:'Load both captures to compare.'};
    if(a.outcome||b.outcome)return {reason:'An IPC timeout is not a completed response.'};
    if(!a.complete||!b.complete) return {reason:'Incomplete captures cannot be paired.'};
    for(const k of ['schema','origin','task','environment','revision','count','period','budget','clock','unit','pair','policy','priority','resolution'])
      if(JSON.stringify(a.m[k])!==JSON.stringify(b.m[k])) return {reason:'Incompatible '+k+'.'};
    if(a.m.scenario==='F'||b.m.scenario!=='F') return {reason:'Use A–E or Q as baseline and its F run as the correction.'};
    const rows=a.jobs.map((job,i)=>{
      const other=b.jobs[i];
      return {id:job.id,other,delta:other.total-job.total,changes:other.spans.map((n,j)=>n-job.spans[j]),
        recovered:job.miss&&!other.miss,regressed:!job.miss&&other.miss};
    });
    return {rows,source:a,rateDelta:100*(b.misses.length-a.misses.length)/a.jobs.length,recovered:rows.filter(x=>x.recovered).length,
      regressed:rows.filter(x=>x.regressed).length};
  }
  function fixture(pair='E',fixed=false) {
    if(pair==='T'){
      requireThat(!fixed,'No correction for a timeout probe.');
      const m=JSON.parse(fixture('A'));
      const r=BigInt(m.start);
      return JSON.stringify({...m,schema:2,scenario:'T',pair:'T',count:1,task:'no-receiver',
        outcome:'ETIMEDOUT',timeoutLimit:'12000000',written:5,
        events:['release','start','send','timeout','deadline'].map((k,i)=>
          [0,k,String(r+BigInt([0,1,2,15,30][i])*1000000n)])});
    }
    requireThat(typeof pair==='string'&&/^[A-EQ]$/.test(pair),'Unknown synthetic scenario.');
    const start=9820164400000000n, count=24;
    const m={schema:1,origin:'synthetic',unit:'ns',clock:'CLOCK_MONOTONIC',task:'sample-service',
      environment:'offline-demo',revision:'ipc1',scenario:fixed?'F':pair,pair,count,period:'60000000',
      budget:[4,8,2,8,5,3].map(x=>String(x*1e6)),start:String(start),resolution:'1',
      policy:0,priority:0,events:[],written:count*8,dropped:0};
    for(let i=0;i<count;i++){
      const r=start+BigInt(i)*60000000n;
      const s=[1200+i*379%1450,4100+i*611%2050,660+i*97%530,5100+i*367%1550,1590+i*191%1430,920+i*113%630];
      if(!fixed && i%6===2) {
        const f=pair==='E'?'BCDX'[i/6|0]:pair;
        if(f==='B') s[1]+=17720;
        if(f==='C') s[0]+=20630;
        if(f==='D') s[4]+=25380;
        if(f==='Q') s[2]+=24600;
        if(f==='X') {s[1]+=9040;s[4]+=11530;}
      }
      let t=r;
      events.forEach((k,j)=>{
        if(j>0&&j<=6)t+=BigInt(s[j-1])*1000n;
        m.events.push([i,k,String(j===7?r+30000000n:t)]);
      });
    }
    if(pair==='Q'){
      m.schema=2;m.revision='gate-demo';m.written=count*9;
      for(let i=0;i<count;i++){
        const t=BigInt(m.events[8*i+3][2]);
        const intent=!fixed&&i%6===2?t-500000n:BigInt(m.events[8*i][2])-1000000n;
        m.events.push([i,'listen',String(intent)]);
      }
    }
    return JSON.stringify(m);
  }
  // Upper bound on an isolated reduction, with other durations, independent
  // receiver intent and exterior records held fixed. No CPU cost model.
  function reduction(a,job,index) {
    requireThat(Number.isInteger(index)&&index>=0&&index<phases.length,'Unknown interval.');
    const pos=a.jobs[job.id]===job?job.id:a.jobs.indexOf(job);
    requireThat(pos>=0,'Request is not in this capture.');
    const prev=a.jobs[pos-1];
    const width=job.spans[index];
    let cap=width;
    let constraints=['nonnegative duration'];
    const bound=(gap,reason)=>{
      if(gap>BigInt(cap))return;
      if(gap<BigInt(cap))constraints=[];
      cap=Number(gap);
      constraints.push(reason);
    };
    if(index===0&&prev)bound(job.t[1]-prev.t[6],'prior client return');
    if(index<=2&&job.listen!==null)bound(job.t[3]-job.t[8],'receive intent');
    return {index,needed:job.over,maximumCut:cap,minimumWidth:width-cap,
      bestSlack:job.slack+cap,shortfall:Math.max(0,job.over-cap),
      deadlineWidth:job.miss&&cap>=job.over?width-job.over:null,
      constraints,partial:!a.complete};
  }
  function substitute(a,job,index,pair=null) {
    requireThat(a.jobs[job.id]===job || a.jobs.includes(job),'Request is not in this capture.');
    requireThat(Number.isInteger(index)&&index>=0&&index<6,'Unknown interval.');
    if(pair)requireThat(pair.source===a && pair.rows?.[job.id]?.id===job.id,'No compatible correction for this request.');
    const replacement=pair?pair.rows[job.id].other.spans[index]:a.budget[index];
    const delta=replacement-job.spans[index];
    const total=job.total+delta;
    // Shift end and later marks by delta, freezing external records.
    const conflicts=[];
    const pos=a.jobs[job.id]===job?job.id:a.jobs.indexOf(job);
    const prev=a.jobs[pos-1],next=a.jobs[pos+1];
    const adjusted=i=>job.t[i]+(i>index?BigInt(delta):0n);
    if(prev&&adjusted(1)<prev.t[6])conflicts.push('Start would precede the previous return.');
    if(job.listen!==null&&adjusted(3)<job.t[8])conflicts.push('Receipt would precede the recorded receive intent.');
    if(next&&next.listen!==null&&adjusted(5)>next.t[8])conflicts.push('Reply intent would follow the next receive intent.');
    if(next&&adjusted(6)>next.t[1])conflicts.push('Return would overlap the next start.');
    if(total>3600000000000||adjusted(6)>18446744073709551615n)conflicts.push('Outside the capture range.');
    return {replacement,delta,total,slack:a.deadline-total,conflicts,partial:!a.complete};
  }
  function report(a,job,b,preview=false) {
    if(a.schema===3)return applications.report(a,job,b);
    const c=compare(a,b),m=a.m;
    if(a.outcome){
      const o=a.outcome;
      return ['RT SENTINEL / TIMEOUT PROBE',m.origin==='synthetic'?'SYNTHETIC EXAMPLE':'DECLARED QNX LAB · UNAUTHENTICATED',
        'ETIMEDOUT recorded · request #0 · monotonic nanoseconds',
        'Timer setting '+o.limitNs+' · submit to observation '+o.waitSpan,
        'No successful return. Completed response time, slack, overrun and rate are unknown.',
        'Review receiver availability and SEND / REPLY timeout masks. No queue or scheduler inference.',
        ...o.keys.map((k,i)=>k+' '+o.t[i])].join('\n');
    }
    if(job)requireThat(a.jobs.includes(job),'Request does not belong to this capture.');
    const lines=['RT SENTINEL  /  PRIVATE INVESTIGATION','Analysis v2 · schema '+m.schema,
      (m.origin==='synthetic'?'SYNTHETIC DEMONSTRATION':'DECLARED QNX LAB · UNAUTHENTICATED')+' · '+m.task+' · '+m.environment+' · '+m.revision,
      'Scenario '+m.scenario+' / '+m.pair+' · CLOCK_MONOTONIC · all times in ns',
      'Period '+a.period+' · deadline '+a.deadline+' · resolution '+m.resolution,
      'Written '+m.written+' · present '+m.events.length+' · declared dropped '+m.dropped+
      ' · policy '+m.policy+' · priority '+m.priority,
      'Valid '+a.jobs.length+'/'+m.count+' · missed '+a.misses.length+' · rate '+(a.rate===null?'unknown':(100*a.rate).toFixed(2)+'%'),
      'Data quality · '+(a.issues.join(', ')||'complete')+(a.reordered?' · records reordered':''),
      ...(preview&&a.invalid.length>25?['Preview limited to 25 exclusions. Save text to include all.']:[]),
      ...a.invalid.slice(0,preview?25:a.invalid.length).map(x=>'Excluded #'+x.id+' · '+x.reason)];
    function summary(name,s){
      if(s) lines.push(name+' min / median / max / p95 · '+[s.min,s.median,s.max,s.p95??'insufficient n'].join(' / '),
        'Mean ≈ '+s.mean.toFixed(3)+' · population SD ≈ '+s.sd.toFixed(3)+' · n = '+s.count);
    }
    summary('Response',a.response);summary('IPC',a.ipc);
    if(job) {
      lines.push('','Transaction #'+job.id+' · '+job.label,'Response '+job.total+' · overrun '+job.over+' · signed slack '+job.slack,
        'Request round trip '+job.ipc+' · client + service work '+job.work,job.note,job.next,'','Observed / allocated / difference');
      lines.push('Start delay '+job.spans[0]+' · preceding overlap '+(job.carry??'unavailable')+
        ' · start-spacing deviation '+(job.jitter??'unavailable'));
      phases.forEach((k,i)=>lines.push(k+' · '+job.spans[i]+' / '+a.budget[i]+' / '+job.excess[i]));
      lines.push(...evidence(job));
      if(job.miss){
        const surplus=sum(job.excess.filter(v=>v>0)),offset=-sum(job.excess.filter(v=>v<0));
        lines.push('Excesses '+surplus+' less offsets '+offset+' = overrun '+job.over);
        lines.push('','One-interval sensitivity · hold other durations and outside marks fixed.',
          'Known ordering only. This is an upper bound on a time cut, not an achievable saving.',
          'Interval / maximum cut / remaining miss / limiting condition');
        phases.forEach((p,i)=>{
          const bound=reduction(a,job,i);
          lines.push(p+' / '+bound.maximumCut+' / '+bound.shortfall+' / '+bound.constraints.join(' + '));
        });
        if(!a.complete)lines.push('Some ordering constraints are unknown in this partial capture.');
      }
      if(Math.abs(job.slack)<=Number(m.resolution))lines.push('Near boundary at reported clock resolution. Repeat and check measurement uncertainty.');
      if(job.listen!==null)lines.push('listen '+job.t[8]+' · submit before receive intent '+job.beforeListen+' · remaining path '+job.afterListen);
      events.forEach((k,i)=>lines.push(k+' · '+job.t[i]));
    }
    if(c.reason)lines.push(c.reason);
    else if(job) {
      lines.push('','Matched F-'+b.m.pair+' · '+b.misses.length+' misses · change '+c.rateDelta.toFixed(2)+' percentage points',
        'Recovered '+c.recovered+' · new misses '+c.regressed+' · selected response change '+c.rows[job.id].delta);
      const selected=c.rows[job.id].other;
      lines.push('Corrected response '+selected.total+' · signed slack '+selected.slack+' · '+selected.label,
        'New miss IDs · '+(c.rows.filter(z=>z.regressed).map(z=>z.id).join(', ')||'none'));
      lines.push(...events.map((k,i)=>'After '+k+' · '+selected.t[i]));
      if(selected.listen!==null)lines.push('After listen · '+selected.t[8]);
      lines.push('Observed pair only. Matched metadata cannot guarantee equivalent external conditions.');
      phases.forEach((p,i)=>lines.push(p+' change · '+c.rows[job.id].changes[i]));
    }
    return [...lines,'','Elapsed time only. No CPU, scheduling cause, hardware bound or safety assurance inferred.'].join('\n');
  }
  return {applications,events,phases,stats,parse,compare,fixture,report,limit,substitute,reduction,evidence};
}
const Sentinel=createAnalyzer(typeof module==='undefined'?makeApplications:require('./application'));
if(typeof module!=='undefined') module.exports=Sentinel;
