'use strict';
// Diagnostic control, measuring synthetic host inputs only. Run in a new process.
const {setImmediate:turn}=require('node:timers/promises');
const {sample,trial}=require('./measure');
const S=require('../host/engine');
const getMB=()=>process.memoryUsage().heapUsed/1048576;
const collect=()=>{global.gc();return getMB()};
const large=10000;
async function main(){
  if(!global.gc)throw Error('use --expose-gc');
  const rows=[];
  for(let i=0;i<36;i++){
    const n=[24,large,large][i%3];
    // Repeat the soak call pattern, preserving scalar results but no capture references.
    const values=trial(sample(n),sample(n,true),n);
    let rejected=false;
    try{S.parse('{"schema":1,"schema":2}')}catch{rejected=true}
    if(!rejected||!S.parse(S.fixture('T')).outcome)throw Error('recovery');
    const immediate=collect();
    await turn();
    const later=collect();
    const rss=process.memoryUsage().rss/1048576;
    if(later>160||rss>470)throw Error('resource guard');
    rows.push({i,n,inFlight:values.heapMB,immediate,later,rss});
    await turn();
  }
  const big=rows.filter(r=>r.n===large);
  const median=xs=>{const a=xs.slice().sort((x,y)=>x-y);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2};
  const delta=median(big.slice(-8).map(r=>r.later))-median(big.slice(0,8).map(r=>r.later));
  console.log(JSON.stringify({node:process.version,rows,deltaLater:delta,
    dropsOver8:big.filter(r=>r.immediate-r.later>=8).length,
    highestImmediate:Math.max(...big.map(r=>r.immediate)),highestLater:Math.max(...big.map(r=>r.later))}));
  if(delta>=8)process.exitCode=1;
}
main().catch(error=>{console.error(error.message);process.exitCode=2});
