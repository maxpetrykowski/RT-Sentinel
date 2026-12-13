'use strict';
const S=require('../host/engine');
const assert=require('node:assert/strict'),test=require('node:test');
const {createHash}=require('node:crypto');
const epoch=13000000000000000000n;
function wire(){
  const m={schema:3,origin:'synthetic',unit:'ns',clock:'CLOCK_MONOTONIC',
    application:'unit',revision:'r1',run:'wire',environment:'test',workload:'fixed',
    epoch:String(epoch),resolution:'1',
    streams:[['tile','pipeline',2,'1','100','50',0,0,'start','5','draw','40','save','5']],
    events:[3,44,51,103,144,152].map((x,i)=>['tile',Math.floor(i/3),i%3,String(epoch+BigInt(x))]),
    written:6,dropped:0};
  return m;
}
const digest=()=>createHash('sha256').update(JSON.stringify(wire())+'\n').digest('hex');
const parse=m=>S.parse(JSON.stringify(m));
const app=(change=()=>{})=>{const m=wire();change(m);return parse(m)};
if(process.argv[2]==='--wire')console.log(digest());
else{
test('high origin boundary at deadline, then 1 ns late, custom names',()=>{
  const a=app(),s=a.streams[0];
  assert.equal(a.valid,2);assert.equal(a.misses,1);assert.equal(s.jobs[0].slack,0);
  assert.equal(s.jobs[1].over,1);assert.equal(s.jobs[1].ipc,null);
  assert.deepEqual(s.jobs[1].spans,[2,41,8]);
  assert.deepEqual(s.jobs[1].leaders,['save']);
  assert.equal(S.applications.explain(s,s.jobs[1]).offset,3);
  assert.match(S.report(a,s.jobs[1]),/save/);
});
test('cross-stream concurrency, interleaving and stable names',()=>{
  const m=wire();
  m.streams.push(['two',...m.streams[0].slice(1)]);
  m.events=m.events.flatMap(e=>[e,['two',...e.slice(1)]]).reverse();
  m.written=12;
  const a=parse(m);
  assert.ok(a.complete&&a.reordered);assert.equal(a.valid,4);
  assert.equal(a.misses,2);
  m.run='next';m.revision='r2';m.streams.reverse();
  const b=parse(m);
  assert.equal(S.compare(a,b).required,'r1:r2');
  assert.ok(S.compare(a,b,'r2:r1').reason);
  assert.equal(S.compare(a,b,'r1:r2').regressed,0);
  m.events[0][3]=String(epoch+151n);
  assert.equal(S.compare(a,parse(m),'r1:r2').recovered,1);
});
test('reject ambiguous or out of range metadata and phase records',()=>{
  for(const change of [m=>m.task='extra',m=>m.workload='bad value',m=>m.application='<a>',
    m=>m.epoch=String(2n**64n-2n),m=>m.clock='CLOCK_REALTIME',m=>m.resolution='0',
    m=>m.streams[0][9]='-1',m=>m.streams[0][5]='42',m=>m.streams[0][10]='start',
    m=>m.streams[0][1]='ipc',m=>m.events[0][2]=3,m=>m.events[0][1]=2,m=>m.events[0][0]='wrong',
    m=>m.events[0][3]=2,m=>m.streams.push(m.streams[0]),m=>m.streams[0][2]=10001,
    m=>m.streams[0][4]='49',m=>m.streams[0][6]=4294967296,m=>m.events[0].push(0)]){
      assert.throws(()=>app(change));
  }
});
test('loss, duplicate, missing data, reversed and serial overlap block comparisons',()=>{
  for(const change of [m=>m.dropped++,m=>m.written++,m=>m.events.splice(2,1),
    m=>m.events.push(m.events[2]),m=>m.events[0][3]='1',m=>m.events[2][3]=String(epoch+104n),
    m=>m.events[1][3]=String(epoch+100n)]){
    const x=app(change);
    assert.ok(!x.complete);assert.ok(S.compare(x,app()).reason);
  }
  const none=app(m=>m.events=[]);
  assert.equal(none.rate,null);assert.equal(none.streams[0].response,null);
});
test('a revision permit cannot override any compatibility dimension',()=>{
  const x=app(),y=app(m=>m.run='new');
  assert.ok(S.compare(x,x).reason);assert.ok(S.compare(x,y).streams);
  assert.ok(S.compare(x,S.parse(S.fixture())).reason);
  for(const change of [m=>m.environment='other',m=>m.application='other',m=>m.workload='alt',m=>m.origin='qnx',
    m=>m.resolution='2',m=>m.streams[0][7]=1,m=>m.streams[0][6]=1,m=>m.streams[0][10]='update',
    m=>{m.streams[0][9]='4';m.streams[0][11]='41'},m=>m.streams[0][4]='99',
    m=>m.streams[0][3]='0',m=>{m.streams[0][5]='49';m.streams[0][9]='4'}]){
      const b=app(m=>{m.revision='r2';m.run='new';change(m)});
      assert.ok(b.complete);assert.ok(S.compare(x,b,'r1:r2').reason);
  }
});
test('QNX synthetic serialization digest is stable',()=>{
  assert.equal(digest(),'d3d9be46331f69e81a1e43c8807a7ad29fe25bf4a40c8939b8af1f18734dd30a');
});
test('configurable C contract validates before interpolation',()=>{
  const {contractSource}=require('../host/examples');
  const x={profile:'pipeline',key:'feed',period:'100',deadline:'60',offset:'5',count:'20',stages:'start=0 render=60'};
  assert.match(contractSource(S,x),/UINT64_C\(60\)/);
  for(const [f,v] of Object.entries({offset:'-1',key:'"abc',profile:'ipc',count:'5e2',period:'10',deadline:'61',stages:'start=60 x="'}))
    assert.throws(()=>contractSource(S,{...x,[f]:v}));
});
}
