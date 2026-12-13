'use strict';
// Host-only, generated. Same guard levels as the previous large-run checks.
// Cross a JS job boundary before the first dereference to avoid testing a language guarantee.
const assert=require('node:assert/strict');
const S=require('../host/engine');
const {Desk}=require('../tools/desk');
const {Feed,canonical}=require('../tools/frames');
const {sample}=require('../tools/measure');
const full=require('./full');
const {setImmediate:turn,setTimeout:wait}=require('node:timers/promises');
const guard=()=>{const m=process.memoryUsage(),rss=m.rss/1048576,heap=m.heapUsed/1048576;
  assert(rss<470&&heap<160);return {rss,heap,buffers:m.arrayBuffers/1048576,external:m.external/1048576}};
const desk=new Desk();
let kept='';
const weak=(...objects)=>objects.map(o=>new WeakRef(o));
function activity(group){
  if(group==='generate'){
    const holder={a:sample(10000),b:sample(10000,true)};
    assert(holder.a.length>1000000&&holder.b.length>1000000);
    return {active:guard(),refs:weak(holder)};
  }
  if(group==='legacy'){
    const first=S.parse(sample(10000)),second=S.parse(sample(10000,true));
    const c=S.compare(first,second),report=S.report(first,first.worst,second);
    assert.equal(c.rows.length,10000);assert.equal(c.recovered,164);
    assert.equal(second.misses.length,0);assert(report.includes('SYNTHETIC'));
    return {active:guard(),refs:weak(first,first.m.events,first.jobs[20],second,c,c.rows)};
  }
  if(group==='files'){
    desk.load(S.parse(full()));desk.command('pin');
    desk.load(S.parse(full(true)));desk.command('review');
    assert.equal(desk.pair.recovered,10000);assert.equal(desk.pair.regressed,0);
    desk.command('select 9999');kept=desk.snapshot().record;
    assert(kept.includes('Candidate minus baseline   -1 ns'));
    const stats={active:guard(),refs:weak(desk.run,desk.baseline,desk.pair,desk.live,desk.live[7500],desk.run.m.events)};
    desk.reset();assert(!desk.run&&!desk.baseline&&!desk.pair&&!desk.live.length);return stats;
  }
  if(group==='feed'){
    const v=JSON.parse(full());v.origin='qnx'; // synthetic wire, memory only
    const a=S.parse(JSON.stringify(v)),f=new Feed();
    for(const s of a.streams)for(const j of s.jobs)f.push(Buffer.from(canonical(s,j)+'\n'));
    f.push(Buffer.from('F '+JSON.stringify(v)+'\nZ\n'));
    const z=f.end();assert.equal(z.status,'complete');assert.equal(z.run.misses,10000);
    return {active:guard(),refs:weak(a,a.streams,f,f.buffer,z.run,z.run.m.events)};
  }
  throw Error('unknown cell');
}
const sampleGC=refs=>{
  const now=performance.now();global.gc();
  const stats=guard();stats.gcMs=performance.now()-now;
  stats.mask=refs.reduce((sum,r,k)=>sum+(r.deref()?2**k:0),0);
  return stats;
};
const mid=v=>{const x=v.toSorted((a,b)=>a-b);return (x[4]+x[5])/2};
async function run(){
  assert(global.gc);
  const began=performance.now();
  const groups=['generate','legacy','files','feed'],log=Object.fromEntries(groups.map(k=>[k,[]]));
  let warnings=0,persistent=0;
  // Balanced four-period Williams sequencing, repeated 12 times. One worker process.
  for(let block=0;block<48;block++){
    for(const off of [0,1,3,2]){
      const group=groups[(off+block)%4];
      const {active,refs}=activity(group);
      await turn();const first=sampleGC(refs);
      await wait(50);const second=sampleGC(refs);
      await wait(950);const later=sampleGC(refs);
      const row={block,group,active,first,second,later};
      log[group].push(row);console.log(JSON.stringify(row));
      if(later.mask)persistent++;
      assert(performance.now()-began<1800000);
      await turn();
    }
  }
  for(const group of groups)for(const stage of ['active','first','second','later']){
    const v=log[group].map(r=>r[stage]);
    const h=v.map(x=>x.heap);
    const growth=mid(h.slice(-10))-mid(h.slice(0,10));
    const warning=growth>=8;
    if(warning)warnings++;
    console.log(JSON.stringify({summary:true,group,stage,growth,warning,
      above10:h.filter(x=>x>10).length,peakHeap:Math.max(...h),peakRss:Math.max(...v.map(x=>x.rss)),
      withLiveProbes:v.filter(x=>x.mask).length,coincident:v.filter(x=>x.mask&&x.heap>10).length}));
  }
  console.log(JSON.stringify({persistent,warnings,elapsedMs:performance.now()-began,heldTextLength:kept.length}));
  assert.equal(warnings,0);assert.equal(persistent,0);
  console.log('PASS 192 balanced retention trials');
}
run().catch(e=>{console.error('FAIL',e.name,e.message.slice(0,140));process.exitCode=1});
