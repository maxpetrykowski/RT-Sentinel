'use strict';
const {sample}=require('../tools/measure');
const {Feed,canonical}=require('../tools/frames');
const full=require('./full');
const S=require('../host/engine');
const {setTimeout:pause}=require('node:timers/promises');
const assert=require('node:assert/strict');
const mode=process.argv[2];
const count=process.argv[3]==='extended'?96:24;
function legacy(){
  const x=sample(10000),y=sample(10000,true);
  const a=S.parse(x),b=S.parse(y),p=S.compare(a,b);
  assert.equal(p.rows.length,10000);
  return [a,b,p,p.rows[0]].map(o=>new WeakRef(o));
}
function live(){
  const m=JSON.parse(full());
  m.origin='qnx'; // local synthetic wire test only
  const a=S.parse(JSON.stringify(m)),f=new Feed();
  for(const s of a.streams)for(const j of s.jobs)f.push(Buffer.from(canonical(s,j)+'\n'));
  f.push(Buffer.from('F '+JSON.stringify(m)+'\nZ\n'));
  const closed=f.end();
  assert.equal(closed.run.valid,10000);
  return [f,a,closed.run,closed.run.streams[0]].map(o=>new WeakRef(o));
}
const median=xs=>{const x=xs.toSorted((a,b)=>a-b);return (x[4]+x[5])/2};
async function run(){
  const start=Date.now(),rows=[];
  assert(['legacy','live'].includes(mode));
  for(let i=0;i<count;i++){
    const refs=mode==='legacy'?legacy():live();
    // WeakRef deliberately retains its target only until the current job ends.
    await pause(0);
    global.gc();
    const first=process.memoryUsage().heapUsed/1048576;
    const held=refs.filter(x=>x.deref()).length;
    await pause(1000);
    global.gc();
    const delayed=process.memoryUsage().heapUsed/1048576;
    const still=refs.filter(x=>x.deref()).length;
    const rss=process.memoryUsage().rss/1048576;
    rows.push({first,held,delayed,still,rss});
    console.log(JSON.stringify(rows.at(-1)));
    assert(Math.max(first,delayed)<160&&rss<470&&Date.now()-start<240000);
  }
  for(const key of ['first','delayed']){
    const x=rows.map(r=>r[key]),growth=median(x.slice(-10))-median(x.slice(0,10));
    console.log(JSON.stringify({mode,key,growth,warning:growth>=8,max:Math.max(...x),above10:x.filter(n=>n>10).length,
      refs:rows.reduce((n,r)=>n+(key==='first'?r.held:r.still),0),rss:Math.max(...rows.map(r=>r.rss))}));
  }
}
run().catch(()=>{console.error('Guard or invariant failed');process.exitCode=1});
