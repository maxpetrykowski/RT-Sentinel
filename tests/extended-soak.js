// Private extended verification only. Synthetic data on in-memory paired streams.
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
const host='127.0.0.1';let a=identity(),b=identity();
let desk=new Desk();const began=performance.now();
function fixture(k,n){
  const m=JSON.parse(exampleApplication('tiles'));
  m.run='reconnect'+k;m.origin='qnx';m.streams[0][2]=n;
  m.events=Array.from({length:n},(_,i)=>[2,3,4].map((v,j)=>['tiles',i,j,
    String(BigInt(m.epoch)+BigInt(i)*150000000n+BigInt(v))])).flat();
  m.written=m.events.length;
  const run=S.parse(JSON.stringify(m)),s=run.streams[0];
  return {rows:s.jobs.map(j=>canonical(s,j)+'\n'),end:'F '+JSON.stringify(m)+'\nZ\n'};
}
async function exercise(k,n,delay,expected='complete'){
  const x=fixture(k,n);
  desk.begin();
  let frames=0;
  const started=Date.now();
  const [r,spec]=endpoint({host,peer:host,port:56400,pin:b.pin,session:600},a,{
    row:j=>{desk.row(j);assert(desk.snapshot().jobs.length<=32);frames++}
  },{});
  const client=tls.connect({...spec,ca:a.pem,servername:'sentinel.invalid',cert:b.pem,key:b.key,minVersion:'TLSv1.3'});
  r.result.then(x=>{
    if(x.status!=='complete')console.log(JSON.stringify({k,at:new Date().toISOString(),
      status:x.status,accepted:x.rows,phase:x.phase,frameCount:frames,elapsed:x.elapsed,wall:Date.now()-started}));
  });
  client.on('error',()=>r.cancel());
  await new Promise((resolve,reject)=>{client.once('secureConnect',resolve);client.once('error',reject)});
  for(const row of x.rows){
    if(client.destroyed)throw Error('Closed early');
    client.write(row);if(delay)await pause(delay);
  }
  client.end(x.end);
  const result=await r.result;
  assert.equal(result.status,'complete');assert.equal(frames,n);
  client.destroy();desk.finish(result);
  assert.equal(desk.state,expected);
  if(expected==='complete') assert.equal(desk.run.valid,n);
  else {assert(!desk.run&&!desk.pair);desk.command('pin');assert(!desk.baseline);}
  const refs=[client,r,result.run,result.run.streams[0],desk.live].map(v=>new WeakRef(v));
  desk.reset();
  assert.equal(desk.live.length,0);
  return {elapsed:result.elapsed,refs};
}
const med=x=>{const a=x.toSorted((l,r)=>l-r);return (a[4]+a[5])/2};

async function main(){
  assert(!process.env.RTS_LOOPBACK&&global.gc);
  let prev=performance.now(),worst=0,held=0;
  const poll=setInterval(()=>{const now=performance.now();worst=Math.max(worst,now-prev);
    if(now-prev>1000)console.log(JSON.stringify({gap:now-prev,at:new Date().toISOString()}));prev=now},25);
  const rows=[];
  async function sample(k,r){
    await pause(30);global.gc();
    const first=r.refs.filter(w=>w.deref()).length;
    await pause(40);global.gc();
    const refs=r.refs.filter(w=>w.deref()).length;
    held+=refs;
    const p=process.memoryUsage(),heap=p.heapUsed/1048576,rss=p.rss/1048576;
    assert(heap<160&&rss<470);
    rows.push(heap);
    if(k%20===0||k>=487||refs)console.log(JSON.stringify({k,elapsed:r.elapsed,heap,rss,first,refs,
      external:p.external,buffers:p.arrayBuffers,resources:process.getActiveResourcesInfo()}));
  }
  try{
    for(let i=0;i<488;i++)await sample(i,await exercise(i,12,0));
    for(let i=488;i<512;i++){
      // Fresh pair every four windows. No override of the real validity clock.
      if(i>488&&i%4===0){
        a=identity();b=identity();console.log('rotated both local identities before session',i+1)
      }
      console.log('start sustained test',i+1,new Date().toISOString());
      const r=await exercise(i,530,1000);
      assert(r.elapsed>=520000);await sample(i,r);
    }
    assert.equal(desk.used.size,512);
    await sample(512,await exercise(0,12,0,'reused'));
    await sample(513,await exercise(512,12,0,'restart_required'));
    assert.equal(desk.used.size,512);
    const growth=med(rows.slice(-10))-med(rows.slice(0,10));
    console.log(JSON.stringify({growth,warning:growth>=8,held,peak:Math.max(...rows),above10:rows.filter(x=>x>10).length,
      worst,totalMs:performance.now()-began}));
    assert(growth<8);assert.equal(held,0);desk=null;
  }finally{clearInterval(poll)}
  await pause(250);global.gc();
  console.log(JSON.stringify({after:process.getActiveResourcesInfo(),heap:process.memoryUsage().heapUsed/1048576}));
  console.log('PASS 488 short and 24 sustained in-process TLS streams, blocked replay and identity limit');
}
main().catch(e=>{console.error('FAIL '+e.name+' '+(e.code||'')+' '+e.stack?.split('\n').find(x=>x.includes('at '))?.split('\\').at(-1));process.exitCode=1});
