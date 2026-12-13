'use strict';
const S=require('../host/engine');
const full=require('./full');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
function once(){
  const a=S.parse(full()),b=S.parse(full(true));
  const p=S.compare(a,b,'a:b');
  assert.equal(a.misses,10000);
  assert.equal(b.misses,0);
  assert.equal(p.recovered,10000);
  assert.equal(p.regressed,0);
  const job=a.streams[0].jobs[0];
  assert.equal(S.applications.overlaps(a,job).length,31);
  assert.match(S.applications.report(a,job,b,'a:b'),/recovered 10000/);
}
function sample(){
  const m=process.memoryUsage();
  return {heap:m.heapUsed/1048576,rss:m.rss/1048576};
}
function median(a){
  const v=a.toSorted((x,y)=>x-y);
  return (v[4]+v[5])/2;
}
async function run(){
  const start=Date.now(),rows=[];
  for(let i=0;i<24;i++){
    once();
    global.gc();
    const first=sample();
    await wait(1000);
    global.gc();
    const delayed=sample();
    console.log(JSON.stringify({i,first,delayed}));
    rows.push({first,delayed});
    for(const {heap,rss} of [first,delayed])assert.ok(heap<=160&&rss<=470);
    assert.ok(Date.now()-start<240000);
  }
  for(const k of ['first','delayed']){
    const heap=rows.map(x=>x[k].heap);
    const growth=median(heap.slice(-10))-median(heap.slice(0,10));
    console.log(JSON.stringify({k,growth,warning:growth>=8,above10:heap.filter(x=>x>10).length,
      maxHeap:Math.max(...heap),maxRSS:Math.max(...rows.map(x=>x[k].rss))}));
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
