'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Feed,canonical}=require('../tools/frames');
const {Desk}=require('../tools/desk');
const S=require('../host/engine');
const {exampleApplication}=require('../host/examples');
const full=require('./full');
function fixture(src=exampleApplication()){
  const m=JSON.parse(src);m.origin='qnx'; // simulated wire input, never shipped
  const a=S.parse(JSON.stringify(m));
  const lines=a.streams.flatMap(s=>s.jobs.map(j=>canonical(s,j)+'\n'));
  return {m,lines,final:'F '+JSON.stringify(m)+'\nZ\n'};
}
function apply(text,block=4096,d=new Desk()){
  const reader=new Feed(j=>d.row(j));
  const bytes=Buffer.from(text);
  for(let i=0;i<bytes.length;i+=block)reader.push(bytes.subarray(i,i+block));
  const result=reader.end();d.finish(result);return d;
}
const {m,lines,final}=fixture(),data=lines.join('')+final;
test('arbitrary segmentation and high clock values preserve all job evidence',()=>{
  for(const block of [1,2,3,7,23,128,818,8192]){
    const d=apply(data,block);
    assert.equal(d.state,'complete');assert.equal(d.at,1);
    assert.equal(d.snapshot().fields[1][1],'198 ms');
    assert.equal(d.snapshot().fields[1][4],m.events[7][3]);
  }
});
test('reject changed sealed endpoint, row, loss, order, schema, commit and unsafe bytes',()=>{
  const raw=lines.join('');
  for(const s of [data+data,data+'Z\n',lines[0]+data,data.replace('J left 0','J left 1'),
    data.replace('J left 0','J left 00'),data.replace('left','wrong'),data.replace('prepare','change'),
    data.replace('start','<bad>'),data.replace('55000000','55000001'),
    raw+final.replace('"qnx"','"synthetic"'),raw+final.replace('"dropped":0','"dropped":1'),
    raw+final.replace(m.events[1][3],String(BigInt(m.events[1][3])+1n)),
    data.replace('J ','J \x00'),data.replace('J ','J é'),data.replace('J ','J  '),
    'X svc 0 ETIMEDOUT\n'+data,'X svc 0 EINVAL\n','J '+'.'.repeat(1100),'F '+'.'.repeat(S.limit+1)]){
    assert.throws(()=>apply(s));
  }
});
test('no prefix can produce a completed verdict',()=>{
  for(const n of [0,1,2,lines[0].length,lines[0].length+1,data.length-3,data.length-2,data.length-1]){
    const d=apply(data.slice(0,n));assert.equal(d.state,'incomplete');d.command('pin');assert.equal(d.baseline,null);
  }
  const fail=apply(lines[0]+'X left 1 ETIMEDOUT\n');
  assert.equal(fail.state,'target_timeout');assert.equal(fail.live.length,1);assert.equal(fail.run,null);
});
test('consent and replay controls use verified runs only',()=>{
  const d=apply(data);d.command('pin');d.begin();apply(data,35,d);assert.equal(d.state,'reused');
  const fixed=fixture(exampleApplication('v2'));
  d.begin();apply(fixed.lines.join('')+fixed.final,29,d);
  assert.equal(d.snapshot().review,'v1:v2');d.command('review');
  assert.equal(d.at,1);assert.match(d.snapshot().comparison,/Recovered.*-165 ms/);
  d.reset();assert.equal(d.live.length,0);assert.equal(d.baseline,null);
});
test('synthetic desktop exercise stays distinct and follows a newly late job',()=>{
  const d=new Desk();d.demo('v2');d.command('pin');d.demo('v1');d.command('review');
  assert.equal(d.at,1);assert.match(d.snapshot().comparison,/New miss/);assert.ok(d.snapshot().simulated);
});
test('maximum volume is paged with no verdict loss',()=>{
  const x=fixture(full());const d=apply(x.lines.join('')+x.final,1001);
  assert.equal(d.misses,10000);assert.equal(d.keys.size,32);assert.equal(d.state,'complete');
  assert.equal(d.snapshot().jobs.length,32);d.command('select 9999');assert.equal(d.snapshot().jobs.length,16);
});
