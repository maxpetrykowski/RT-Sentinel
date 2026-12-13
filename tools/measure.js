'use strict';
// All inputs are invented. One task, 1 second between releases, no IPC transport.
const {performance}=require('node:perf_hooks');
const S=require('../host/engine');
function sample(n,corrected=false){
  if(!Number.isInteger(n)||n<1||n>10000)throw Error('size');
  const m=JSON.parse(S.fixture('E',corrected));
  m.start='13000000000000000000';
  m.task='synthetic-volume';m.count=n;m.written=n*8;
  m.period='1000000000';m.events=[];
  for(let i=0;i<n;i++){
    const r=BigInt(m.start)+BigInt(i)*1000000000n;
    const a=BigInt((i*71)%1000);
    const delay=!corrected&&i%61===13 ? 24000000n:0n;
    const values=[0n,1000000n+a,3000000n+a,5000000n+a,9000000n+a,
                  10000000n+a+delay,12000000n+a+delay,30000000n];
    values.forEach((x,j)=>m.events.push([i,S.events[j],String(r+x)]));
  }
  return JSON.stringify(m);
}
function trial(before,after,n) {
  const t=performance.now(),a=S.parse(before),u=performance.now(),b=S.parse(after);
  const v=performance.now(),pair=S.compare(a,b),w=performance.now();
  const text=S.report(a,a.worst,b);
  const end=performance.now();
  const expected=n<=13?0:1+Math.floor((n-14)/61);
  if(a.misses.length!==expected||b.misses.length||!pair.rows||pair.recovered!==expected||
     pair.regressed||pair.rows.length!==n||!text.includes('SYNTHETIC'))throw Error('fixture invariant');
  return {parseBeforeMs:u-t,parseAfterMs:v-u,pairMs:w-v,reportMs:end-w,heapMB:process.memoryUsage().heapUsed/1048576};
}
function bench(){
  if(!global.gc)throw Error('Use node --expose-gc tools/measure.js in a test process.');
  const log=[];
  for(const n of [1,24,250,1000,5000,10000]){
    const before=sample(n),after=sample(n,true);
    trial(before,after,n);
    global.gc();
    const initial=process.memoryUsage().heapUsed/1048576;
    const batches=[];
    for(let i=0;i<7;i++){
      batches.push(trial(before,after,n));
      global.gc();
    }
    const final=process.memoryUsage().heapUsed/1048576;
    const median=k=>batches.map(row=>row[k]).sort((a,b)=>a-b)[3];
    log.push({n,bytes:Buffer.byteLength(before),parseMs:+median('parseBeforeMs').toFixed(3),
      pairMs:+median('pairMs').toFixed(3),reportMs:+median('reportMs').toFixed(3),
      largestSampleMB:+Math.max(...batches.map(r=>r.heapMB)).toFixed(2),
      retainedDeltaMB:+(final-initial).toFixed(2)});
  }
  console.log(JSON.stringify({method:'synthetic, 1 warmup and medians of 7, V8 GC between pairs',node:process.version,log}));
}
if(require.main===module)bench();
module.exports={sample,trial};
