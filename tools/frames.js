'use strict';
const S=require('../host/engine');
const {createHash}=require('node:crypto');
const token=S.applications.token;
function insist(value){if(!value)throw Error('Invalid telemetry');}
function ns(v){
  insist(typeof v==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(v));
  const n=BigInt(v);insist(n<=18446744073709551615n);return n;
}
const digest=text=>createHash('sha256').update(text).digest('hex');
function parseJob(line){
  const [,key,id,n,release,due,...tail]=line.split(' ');
  insist(token(key)&&ns(id)<ns(n)&&ns(n)<=10000n&&tail.length>=6&&tail.length<=24&&tail.length%3===0);
  const base=ns(release),d=ns(due);
  insist(d&&d<=3600000000000n&&base+d<=18446744073709551615n);
  const names=[],budget=[],spans=[],stamps=[];
  let last=base,allocated=0n;
  for(let i=0;i<tail.length;i+=3){
    const name=tail[i],cost=ns(tail[i+1]),stamp=ns(tail[i+2]);
    insist(token(name)&&!names.includes(name)&&stamp>=last&&stamp-base<=3600000000000n);
    names.push(name);budget.push(Number(cost));allocated+=cost;
    stamps.push(stamp);spans.push(Number(stamp-last));last=stamp;
  }
  insist(names[0]==='start'&&allocated===d);
  const total=Number(last-base),slack=Number(d)-total;
  return {key,id:Number(id),count:Number(n),base,deadline:Number(d),names,budget,stamps,spans,total,slack,miss:slack<0};
}
function canonical(s,j){
  const v=['J',s.key,j.id,s.count,j.release,s.deadline];
  s.names.forEach((n,k)=>v.push(n,s.budget[k],j.t[k]));
  return v.join(' ');
}
class Feed {
  constructor(onJob=()=>{}){
    this.onJob=onJob;this.jobs=0;this.planned=0;this.bytes=0;this.pending=0;
    this.buffer=Buffer.alloc(1024);this.streams=new Map();this.stage='rows';
  }
  push(input){
    try{
      insist(Buffer.isBuffer(input)&&!['invalid','closed'].includes(this.stage));
      this.bytes+=input.length;insist(this.bytes<=16*1024*1024);
      let start=0;
      while(start<input.length){
        const e=input.indexOf(10,start),end=e<0?input.length:e;
        const next=this.pending+end-start;
        const first=this.pending?this.buffer[0]:input[start];
        insist(next<=(first===70?S.limit+2:1024));
        if(next>this.buffer.length){
          const grown=Buffer.alloc(Math.min(S.limit+2,Math.max(this.buffer.length*2,next)));
          this.buffer.copy(grown,0,0,this.pending);this.buffer=grown;
        }
        input.copy(this.buffer,this.pending,start,end);this.pending=next;
        insist(this.buffer[0]===70||this.pending<=1024);
        if(e<0)break;
        const line=this.buffer.toString('latin1',0,this.pending);
        this.pending=0;
        insist(/^[ -~]+$/.test(line));this.line(line);start=e+1;
      }
    }catch(err){this.stage='invalid';this.run=null;throw err;}
  }
  line(text){
    if(this.stage==='final'&&text==='Z'){this.stage='sealed';return;}
    insist(this.stage==='rows');
    if(text.startsWith('J ')){
      const j=parseJob(text);
      const spec=JSON.stringify([j.count,j.deadline,j.names,j.budget]);
      if(!this.streams.has(j.key)){
        this.planned+=j.count;
        insist(this.planned<=10000&&this.streams.size<32);
        this.streams.set(j.key,{spec,hash:[],finish:0n});
      }
      const s=this.streams.get(j.key);
      insist(s.spec===spec&&s.hash.length===j.id&&s.finish<=j.stamps[0]);
      if(j.id){
        const delta=j.base-s.base;
        insist(delta>=BigInt(j.deadline)&&delta<=3600000000000n&&(j.id===1||s.period===delta));
        s.period=delta;
      }
      // Until the second release, D is a lower bound on the period.
      // Reject even a partial plan if no legal last deadline fits uint64.
      const lower=s.period??BigInt(j.deadline);
      const next=j.base+lower;
      insist(j.base+BigInt(j.count-1-j.id)*lower+BigInt(j.deadline)<=18446744073709551615n);
      s.earliestNext=next;
      s.base=j.base;s.finish=j.stamps.at(-1);s.hash.push(digest(text));this.jobs++;
      this.onJob(j);return;
    }
    if(text.startsWith('X ')){
      const fields=text.split(' ');
      insist([4,8].includes(fields.length)&&token(fields[1])&&ns(fields[2])<10000n&&fields[3]==='ETIMEDOUT');
      const s=this.streams.get(fields[1]);
      insist(s?Number(fields[2])===s.hash.length&&s.hash.length<JSON.parse(s.spec)[0]:
        fields[2]==='0'&&this.streams.size<32&&this.planned<10000);
      this.timeout={key:fields[1],id:Number(fields[2])};
      if(fields.length===8){
        const guard=ns(fields[5]),begin=ns(fields[6]),end=ns(fields[7]);
        insist(fields[4]==='MsgSend'&&guard>0n&&guard<=3600000000000n&&begin<=end&&
          end-begin<=3600000000000n&&(!s||begin>=s.finish));
        this.timeout.evidence={operation:fields[4],guard:Number(guard),before:fields[6],
          after:fields[7],elapsed:Number(end-begin)};
        // Preserve raw bracket arithmetic even when the job assignment conflicts
        // with this stream's release grid. Never turn it into a trusted job.
        if(s&&begin<s.earliestNext)this.timeout.evidence.minimumRelease=String(s.earliestNext);
      }
      this.stage='timeout';return;
    }
    insist(text.startsWith('F ')&&this.jobs>0&&this.jobs===this.planned);
    const run=S.parse(text.slice(2));
    insist(run.schema===3&&run.complete&&run.m.origin==='qnx'&&run.valid===this.jobs);
    for(const s of run.streams){
      const seen=this.streams.get(s.key);
      insist(seen&&seen.hash.length===s.count);
      for(const job of s.jobs)insist(seen.hash[job.id]===digest(canonical(s,job)));
    }
    this.run=run;this.stage='final';
  }
  end(){
    const status=this.stage;this.stage='closed';
    if(this.pending||!['sealed','timeout'].includes(status))return {status:'incomplete'};
    if(status==='timeout')return {status:'target_timeout',...this.timeout};
    return {status:'complete',run:this.run};
  }
}
module.exports={Feed,canonical,parseJob};
