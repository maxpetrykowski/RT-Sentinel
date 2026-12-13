'use strict';
const assert=require('node:assert/strict');
const tls=require('node:tls');
const {setTimeout:pause}=require('node:timers/promises');
const {identity}=require('../tools/identity');
const {endpoint}=require('./channel');
const {Desk}=require('../tools/desk');
const S=require('../host/engine');
const {canonical}=require('../tools/frames');
const {exampleApplication}=require('../host/examples');
const host='127.0.0.1',a=identity(),b=identity();
const desk=new Desk(),began=performance.now();
function fixture(k,n){
  const m=JSON.parse(exampleApplication('tiles'));
  m.run='reconnect'+k;m.origin='qnx';m.streams[0][2]=n;
  m.events=Array.from({length:n},(_,i)=>[2,3,4].map((v,j)=>['tiles',i,j,
    String(BigInt(m.epoch)+BigInt(i)*150000000n+BigInt(v))])).flat();
  m.written=m.events.length;
  const run=S.parse(JSON.stringify(m)),s=run.streams[0];
  return {rows:s.jobs.map(j=>canonical(s,j)+'\n'),end:'F '+JSON.stringify(m)+'\nZ\n'};
}
async function exercise(k,n,delay){
  const x=fixture(k,n);
  desk.begin();
  let frames=0;
  const [r,spec]=endpoint({host,peer:host,port:56400,pin:b.pin,session:420},a,{
    row:j=>{desk.row(j);assert(desk.snapshot().jobs.length<=32);frames++}
  },{});
  const client=tls.connect({...spec,ca:a.pem,servername:'sentinel.invalid',cert:b.pem,key:b.key,minVersion:'TLSv1.3'});
  client.on('error',()=>r.cancel());
  await new Promise((resolve,reject)=>{client.once('secureConnect',resolve);client.once('error',reject)});
  for(const row of x.rows){
    if(client.destroyed)throw Error('Closed early');
    client.write(row);if(delay)await pause(delay);
  }
  client.end(x.end);
  const result=await r.result;
  assert.equal(result.status,'complete');assert.equal(frames,n);
  client.destroy();desk.finish(result);desk.reset();
  assert.equal(desk.live.length,0);
  return result.elapsed;
}
const med=x=>{const a=x.toSorted((l,r)=>l-r);return (a[4]+a[5])/2};
async function main(){
  if(process.env.RTS_LOOPBACK||!global.gc)throw Error('isolated streams with explicit GC required');
  let prev=performance.now(),worst=0;
  const poll=setInterval(()=>{const now=performance.now();worst=Math.max(worst,now-prev);prev=now},25);
  try{
    const rows=[];
    for(let i=0;i<120;i++){
      await exercise(i,12,0);await pause(10);global.gc();
      const p=process.memoryUsage(),heap=p.heapUsed/1048576,rss=p.rss/1048576;
      assert(heap<160&&rss<470);rows.push(heap);
      if(i%20===0||i===119)console.log(JSON.stringify({completed:i+1,heap,rss,resources:process.getActiveResourcesInfo()}));
    }
    const growth=med(rows.slice(-10))-med(rows.slice(0,10));
    console.log(JSON.stringify({growth,warning:growth>=8,above10:rows.filter(x=>x>10).length}));
    const elapsed=await exercise(120,310,1000);
    assert(elapsed>=300000);await pause(100);global.gc();
    console.log(JSON.stringify({prolongedMs:elapsed,rows:310,pollInterval:25,maxPollGap:worst,heapAfter:process.memoryUsage().heapUsed/1048576,
      resources:process.getActiveResourcesInfo(),totalMs:performance.now()-began}));
    console.log('PASS 120 reconnects plus sustained TLS stream');
  }finally{clearInterval(poll)}
}
main().catch(e=>{console.error('FAIL '+e.name+' '+(e.code||''));process.exitCode=1});
