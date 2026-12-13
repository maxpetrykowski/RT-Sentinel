'use strict';
const S=require('../host/engine');
const fs=require('node:fs');
const {Feed}=require('../tools/frames');
function read(x){
  // Simulate the private wire with Python-generated expected jobs.
  x.origin='qnx';
  const a=S.parse(JSON.stringify(x)),feed=new Feed();
  let seen=0;
  feed.onJob=row=>{
    const expected=a.streams.find(s=>s.key===row.key).jobs[row.id];
    if(expected.slack!==row.slack||expected.total!==row.total||expected.spans.some((v,k)=>v!==row.spans[k]))throw Error('provisional mismatch');
    seen++;
  };
  for(const s of a.streams)for(const j of s.jobs){
    const parts=['J',s.key,j.id,s.count,j.release,s.deadline];
    s.names.forEach((name,k)=>parts.push(name,s.budget[k],j.t[k]));
    feed.push(Buffer.from(parts.join(' ')+'\n'));
  }
  feed.push(Buffer.from('F '+JSON.stringify(x)+'\nZ\n'));
  const result=feed.end();
  if(result.status!=='complete'||seen!==a.valid)throw Error('no final verdict');
  return result.run;
}
const stats=s=>s&&[s.min,s.median,s.max,s.p95,s.sum,s.varianceNumerator,s.varianceDenominator,s.mean,s.sd];
function snapshot(a){
  return {totals:[a.valid,a.misses,a.complete],streams:a.streams.map(s=>({
    key:s.key,response:stats(s.response),ipc:stats(s.ipc),jobs:s.jobs.map(j=>{
      const e=S.applications.explain(s,j);
      return [j.id,String(j.release),String(j.due),j.total,j.spans,j.excess,j.slack,j.over,j.leaders,
        j.carry,j.jitter,j.ipc,e.gross,e.offset,e.crossing,e.saving,e.remaining,
        S.applications.overlaps(a,j).map(x=>[x.key,x.id,x.ns]).sort()];
    })}))};
}
for(const line of fs.readFileSync(0,'utf8').trim().split('\n')){
  const [a,b]=JSON.parse(line).map(read);
  const c=S.compare(a,b,'x:y');
  console.log(JSON.stringify([snapshot(a),snapshot(b),c]));
}
