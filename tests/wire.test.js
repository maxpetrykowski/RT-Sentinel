'use strict';
// Synthetic reference bytes for tests/recorder.c, built independently of S.fixture.
const S=require('../host/engine');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const test=require('node:test');
function expected(mode){
  const start=13000000000000000000n;
  const header={schema:2,origin:'synthetic',unit:'ns',clock:'CLOCK_MONOTONIC',
    task:'sample-service',environment:'qnx8-x64-lab',revision:'ipc3',scenario:mode,pair:'Q',
    count:24,period:'200000000',budget:[16,32,8,32,20,12].map(v=>String(v*1e6)),
    start:String(start),resolution:'1',policy:1,priority:10};
  const rows=[],intent=[];
  for(let i=0;i<24;i++){
    const r=start+BigInt(200000000*i);
    const late=mode==='Q'&&i===2;
    const offsets=late?[0,1,3,151,155,156,158,120]:[0,1,3,5,9,10,i<2?120:12,120];
    'release start send receive processed reply return deadline'.split(' ').forEach((label,k)=>{
      const ns=BigInt(offsets[k]*1000000)+(mode==='Q'&&i===1&&label==='return'?1n:0n);
      rows.push([i,label,String(r+ns)]);
    });
    intent.push([i,'listen',String(r+(late?150000000n:-1000000n))]);
  }
  return JSON.stringify(header).slice(0,-1)+',"events":[\n'+
    rows.concat(intent).map(x=>JSON.stringify(x)).join('\n,')+'\n],"written":216,"dropped":0}\n';
}
function check(){
  const q=expected('Q'),f=expected('F');
  const a=S.parse(q),b=S.parse(f),pair=S.compare(a,b);
  assert.equal(a.m.events.length,216);assert.equal(b.jobs.length,24);
  assert.ok(a.complete&&b.complete&&a.m.origin==='synthetic');
  assert.deepEqual(a.misses.map(j=>j.id),[1,2]);
  assert.equal(a.jobs[0].slack,0);assert.equal(a.jobs[1].over,1);
  assert.equal(a.jobs[2].beforeListen,147000000);
  assert.equal(a.jobs[2].afterListen,1000000);
  assert.equal(pair.recovered,2);assert.equal(pair.regressed,0);
  assert.equal(S.substitute(a,a.jobs[2],2).conflicts.length,1);
  return [q,f].map(v=>createHash('sha256').update(v).digest('hex'));
}
if(process.argv[2]==='--digests')console.log(check().join('\n'));
else test('native serializer synthetic wire format, unsigned stamps, release and receive gate',()=>{
  assert.deepEqual(check(),[
    'd9363f0bf1d3fff377d937118292ec715e770bd3fdb70b5302286d85eea9d5cb',
    'cc1c8787635bde7c80698428103113745ac1796c44a1fc5f6ae438362ee2b6c9'
  ]);
});
