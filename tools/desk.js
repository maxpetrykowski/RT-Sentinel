'use strict';
const S=require('../host/engine');
const {parseJob,canonical}=require('./frames');
const {exampleApplication}=require('../host/examples');
const ms=n=>n===null?'—':Math.abs(n)>=1000000?(n/1e6)+' ms':Math.abs(n)>=1000?(n/1000)+' µs':n+' ns';
// Small, human-readable selection for the host only. Never include a capture,
// address, certificate, pin, key or any command. Each row uses integer ns.
function selection(label,run,stream,job){
  const m=run.m;
  const lines=[label+'   '+m.application+'   '+m.revision+'   '+m.run,
    'Environment '+m.environment+'   workload '+m.workload+'   '+m.clock+'   resolution '+m.resolution+' ns',
    'Job '+stream.key+' #'+job.id+'   '+(job.miss?'LATE':'MET')+'   period '+stream.period+'   deadline '+stream.deadline,
    'Release '+job.release+'   due '+job.due+'   finish '+job.finish,
    'Response '+job.total+'   slack '+job.slack+'   overrun '+job.over,
    'Run   '+run.misses+' late of '+run.valid+' complete',
    'Interval   /   end   /   elapsed   /   budget   /   excess'];
  for(let i=0;i<stream.names.length;i++)
    lines.push([stream.names[i],job.t[i],job.spans[i],stream.budget[i],job.excess[i]].join('   /   '));
  if(job.ipc!==null)lines.push('Nested IPC '+job.ipc+' (included in response)');
  return lines.join('\n');
}
class Desk{
  constructor(){this.used=new Set();this.reset()}
  reset(){
    this.baseline=null;this.begin('ready');
  }
  begin(state='starting'){
    this.state=state;this.live=[];this.run=null;this.pair=null;this.at=0;this.follow=true;
    this.detail='';this.timingFault=null;this.source='target';this.simulated=false;this.keys=new Map();this.total=0;this.misses=0;
  }
  row(job){
    if(!this.keys.has(job.key)){this.keys.set(job.key,job.count);this.total+=job.count;}
    this.live.push(job);
    if(job.miss)this.misses++;
    if(this.follow)this.at=this.live.length-1;
    this.state='receiving';
  }
  finish(result){
    this.state=result.status;
    const reason={
      waiting_timeout:'No guest connected within the 90 s listening window. Check both addresses.',
      handshake_timeout:'The TLS handshake exceeded 6 s. Check guest connectivity.',
      session_timeout:'Capture limit reached before final confirmation. Shorten the target window.',
      idle_timeout:'No new complete frame within the inactivity limit. Check the sender and link.',
      incomplete:'Stream ended without complete evidence. Start again with a new run ID.',
      disconnected:'Connection lost. Verify the sender finished and retry with a new run ID.',
      cancelled:'Operator stopped this attempt. No comparison is available.',
      invalid:'Invalid or inconsistent evidence. Inspect the sender locally.',
      untrusted:'Certificate verification failed. Confirm both fingerprints on trusted consoles.',
      expired:'Certificate outside its validity period. Check both clocks and renew identities.',
      unavailable:'Unable to bind this address or port. Check the isolated adapter and address.'
    }[result.status];
    if(reason)this.detail=reason;
    if(['idle_timeout','session_timeout','incomplete','disconnected'].includes(result.status)){
      this.detail+=' Last stage · '+result.phase+' / '+result.partialBytes+' unfinished bytes / '+result.elapsed+' ms at host.';
    }
    if(result.status==='target_timeout'){
      this.detail=result.key+' #'+result.id+' · ETIMEDOUT · No completed response.';
      this.timingFault=result;
    }
    if(this.state!=='complete')return;
    const run=result.run;
    const tag=run.m.origin+'/'+run.m.run;
    if(!this.simulated&&this.source==='target'&&this.used.has(tag)){this.state='reused';return;}
    if(!this.simulated&&this.source==='target'){
      if(this.used.size>=512){this.state='restart_required';return;}
      this.used.add(tag);
    }
    this.run=run;
    if(this.follow){
      this.at=this.live.reduce((ix,j,i)=>j.slack<this.live[ix].slack?i:ix,0);
      this.follow=false;
    }
    if(this.baseline)this.pair=S.compare(this.baseline,run);
  }
  load(a){
    if(a.schema!==3)throw Error('Use the full offline studio for laboratory formats.');
    if(!a.complete)throw Error('Incomplete capture. Open in the full studio to inspect exclusions.');
    // File captures already passed the complete application validator.
    // Borrow immutable arrays for display. The wire parser stays independent.
    const jobs=a.streams.flatMap(s=>s.jobs.map(j=>({
      key:s.key,id:j.id,count:s.count,base:j.release,deadline:s.deadline,
      names:s.names,budget:s.budget,stamps:j.t,spans:j.spans,
      total:j.total,slack:j.slack,miss:j.miss
    })));
    jobs.sort((a,b)=>a.base===b.base?0:a.base<b.base?-1:1);
    this.begin();this.source='file';this.simulated=a.m.origin==='synthetic';
    for(const j of jobs)this.row(j);
    this.finish({status:'complete',run:a});
  }
  command(action){
    const n=this.live.length;
    if(action==='pin'&&this.run){this.baseline=this.run;this.pair=null;}
    if(action==='remove'){this.baseline=null;this.pair=null;}
    if(action==='review'&&this.pair?.required){
      this.pair=S.compare(this.baseline,this.run,this.pair.required);
      const delta=new Map(this.pair.streams.map(s=>[s.key,s.rows]));
      const pick=flag=>this.live.findIndex(j=>delta.get(j.key)[j.id][flag]);
      const regression=pick('regressed'),found=regression>=0?regression:pick('recovered');
      if(found>=0){this.at=found;this.follow=false}
    }
    if(action==='follow'){this.follow=true;this.at=Math.max(0,n-1)}
    if(action==='late'){
      const i=this.live.findIndex((j,k)=>k>this.at&&j.miss);
      const index=i<0?this.live.findIndex(j=>j.miss):i;
      if(index>=0){this.at=index;this.follow=false}
    }
    if(/^select [0-9]{1,5}$/.test(action)){
      const index=Number(action.slice(7));
      if(index<n){this.at=index;this.follow=false}
    }
  }
  snapshot(){
    const index=this.at,job=this.live[index],run=this.run,m=run?.m,b=this.baseline;
    const from=Math.floor(index/32)*32;
    const result={state:this.state,detail:this.detail,received:this.live.length,planned:this.total,
      misses:this.misses,streams:this.keys.size,index,from,follow:this.follow,simulated:this.simulated,
      name:m?m.application+'   /   '+m.revision+'   /   '+m.run+'   /   '+m.environment+'   /   '+m.workload:'',
      baseline:b?b.m.application+' / '+b.m.run+' / '+b.m.revision:'',
      review:this.pair?.required||'',comparison:this.pair?.reason||'',
      jobs:this.live.slice(from,from+32).map(z=>({key:z.key,id:z.id,total:z.total,d:z.deadline,late:z.miss})),
      fields:[],title:'Select a completed job',analysis:'',timing:'',bounds:''};
    result.source=this.source;
    if(this.timingFault){
      const fault=this.timingFault,e=fault.evidence;
      result.fault=e?
        'MsgSend   /   guard '+ms(e.guard)+'   /   observed bracket '+ms(e.elapsed)+'   /   difference '+ms(e.elapsed-e.guard):
        'Legacy timeout marker. No guard value or clock bracket is available.';
      result.faultBounds=e?'Before guard '+e.before+'   /   after error '+e.after+'   /   monotonic ns':'';
      result.record=[result.detail,result.fault,result.faultBounds,
        'Incomplete transaction. No verdict. No completed rows are included.'].join('\n');
      result.faultAdvice='Check service readiness and the reply path. The bracket includes guard setup and error observation. No SEND or REPLY state attribution.';
      result.record+='\n'+result.faultAdvice;
      if(e?.minimumRelease){
        result.detail+=' Conflicting job chronology.';
        result.faultAdvice='Guard began before the earliest possible release ('+e.minimumRelease+
          ' ns). Check the stream key, job ID and clock domain. No verified association or verdict.';
        delete result.record;
      }
      if(!job){
        result.title=fault.key+'  #'+fault.id+'    TIMEOUT';
        result.timing=result.fault;result.bounds=result.faultBounds;
        result.analysis=result.faultAdvice;
      }
    }
    if(this.state==='reused')result.detail='Run ID already accepted. A fresh, unique identifier is required.';
    if(this.state==='restart_required')result.detail='Run history is full. Close and re-pair before another session.';
    if(!job)return result;
    const s=run?.streams.find(x=>x.key===job.key),j=s?.jobs[job.id];
    const change=this.pair?.streams?.find(x=>x.key===job.key)?.rows[job.id];
    if(j)result.record=selection('SELECTED',run,s,j);
    if(change){
      const prior=b.streams.find(x=>x.key===job.key);
      result.record+='\n\n'+selection('MATCHED BASELINE',b,prior,prior.jobs[job.id])+
        '\n\nCandidate minus baseline   '+change.delta+' ns\n'+
        s.names.map((name,k)=>name+'   '+change.changes[k]).join('   /   ');
      result.comparison=(change.regressed?'New miss   /   ':change.recovered?'Recovered   /   ':'')+'Reviewed '+this.pair.transition+'   /   '+this.pair.recovered+' recovered   /   '+
        this.pair.regressed+' newly late   /   Selected Δ '+ms(change.delta);
    }
    result.title=job.key+'  #'+job.id+'    '+(job.miss?'LATE':'MET');
    result.timing='Response '+ms(job.total)+'   /   Deadline '+ms(job.deadline)+'   /   Slack '+ms(job.slack);
    result.bounds='Release '+job.base+'   /   Due '+(job.base+BigInt(job.deadline))+'   /   ns';
    result.fields=job.names.map((name,k)=>[name,ms(job.spans[k]),ms(job.budget[k]),
      ms(job.spans[k]-job.budget[k]),String(job.stamps[k]),change?ms(change.changes[k]):'—']);
    if(j){
      result.trust=run.m.origin;
      const e=S.applications.explain(s,j);
      result.analysis=[e.conclusion,'First late mark · '+(e.crossing||'none'),e.next,
        'Overlaps · '+S.applications.overlaps(run,j).length,e.uncertainty].join('   ');
    }else result.analysis='Provisional observation. This job has no reconciled capture. Diagnosis and comparison remain unavailable.';
    if(j)result.record+='\n\n'+(result.comparison||'No matched revision')+'\n'+result.analysis;
    return result;
  }
  demo(revision){
    this.begin();this.simulated=true;this.source='example';
    const run=S.parse(exampleApplication(revision));
    for(const s of run.streams)for(const j of s.jobs){
      this.row(parseJob(canonical(s,j)));
    }
    this.finish({status:'complete',run});
  }
}
module.exports={Desk};
