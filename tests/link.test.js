'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const tls=require('node:tls');
const {identity}=require('../tools/identity');
const {listen,validate}=require('../tools/receiver');
const {canonical}=require('../tools/frames');
const S=require('../host/engine');
const {exampleApplication}=require('../host/examples');
// Exercise the TLS implementation on deterministic in-process streams by default.
// RTS_LOOPBACK=1 switches the same assertions to real TCP on the local host.
const {endpoint}=require('./channel');
const host='127.0.0.1',a=identity(),b=identity(),c=identity();
const base=JSON.parse(exampleApplication('tiles'));
base.origin='qnx'; // ephemeral encoding exercise on loopback only
const run=S.parse(JSON.stringify(base));
const rows=run.streams[0].jobs.map(j=>canonical(run.streams[0],j)+'\n');
const doc=rows.join('')+'F '+JSON.stringify(base)+'\nZ\n';
let port=58930;
async function play(send,opt={},clock={},pin=b.pin){
  let accepted=false,n=0,resolve;
  const ready=new Promise(r=>resolve=r);
  const [r,channel]=endpoint({host,peer:host,port:++port,pin},a,{state:s=>{if(s==='listening')resolve();else accepted=true;},row:()=>n++},
    {wait:1500,idle:1000,session:4000,...clock});
  await Promise.race([ready,r.result.then(()=>{if(!accepted&&n)throw Error('listen failure')})]);
  const s=tls.connect({host,port,...channel,ca:a.pem,servername:'sentinel.invalid',minVersion:'TLSv1.3',
    cert:b.pem,key:b.key,...opt});
  s.on('error',()=>{});
  s.on('secureConnect',()=>send(s,r));
  const result=await r.result;s.destroy();
  return [result.status,accepted,n];
}
test('TLS 1.3 authentication, fragmented writes and sealed document',async()=>{
  assert.deepEqual(await play(s=>{for(const x of doc)s.write(x);s.end()}),['complete',true,4]);
});
test('reject unpinned, missing, wrong server and wrong TLS version before rows',async()=>{
  for(const opts of [{cert:c.pem,key:c.key},{cert:undefined,key:undefined},{ca:c.pem},{servername:'other.invalid'},{minVersion:'TLSv1.2',maxVersion:'TLSv1.2'}]){
    const [status,accepted,n]=await play(s=>s.end(doc),opts);
    assert.equal(status,'untrusted');assert.equal(accepted,false);assert.equal(n,0);
  }
});
test('authenticated client timeout, truncated stream, cancellation, target timeout, idle and deadline',async()=>{
  assert.deepEqual(await play(s=>s.end(rows[0])),['incomplete',true,1]);
  assert.deepEqual(await play(s=>s.end('X svc 0 ETIMEDOUT\n')),['target_timeout',true,0]);
  assert.equal((await play(s=>s.end('invalid\n')))[0],'invalid');
  assert.equal((await play(s=>s.write(rows[0]),{},{idle:120}))[0],'idle_timeout');
  assert.equal((await play(s=>s.write(rows[0]),{},{session:120}))[0],'session_timeout');
  assert.equal((await play((s,r)=>r.cancel()))[0],'cancelled');
  const x=listen({host,peer:host,port:++port,pin:b.pin},a,{},{wait:90});
  assert.equal((await x.result).status,'waiting_timeout');
});
test('connection manager disallows wildcard, external peer, DNS and privileged ports',()=>{
  for(const args of [['0.0.0.0','192.168.56.102',51000],['192.168.56.1','invalid',51000],
    ['192.168.56.1','192.168.56.1',53000],['192.168.56.1','192.168.56.102',80],['192.168.56.1','10.0.0.1',50000]])
    assert.throws(()=>validate(...args,a.pin));
});
