'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),S=require('../host/engine');
const source=S.fixture(),run=change=>{
  const m=JSON.parse(source);
  change(m);
  return S.parse(JSON.stringify(m));
};
test('reject numeric JSON aliases, duplicate names and unsupported nesting',()=>{
  for(const token of ['1,"schema":1','1,"sch\\u0065ma":1','1.000000000000000001','1e0',
    '-0','true','[]','[[[1]]]','{}','null','"'+'a'.repeat(500)+'"'])
    assert.throws(()=>S.parse(source.replace('"schema":1','"schema":'+token)));
  assert.throws(()=>S.parse(source.replace('"dropped":0','"dropped":1e-400')));
  assert.throws(()=>S.parse(source.replace('"priority":0','"priority":9007199254740993')));
  assert.throws(()=>S.parse(source.replace('"unit":"ns"','"unit":"ns","thread":1')));
  assert.throws(()=>S.parse(source.replace('"unit":"ns"','"unit":"ns","process":1')));
});
test('uint64 grid overflow and empty capture rejected',()=>{
  assert.throws(()=>run(m=>m.start='18446744073709551614'),/grid/);
  assert.throws(()=>run(m=>m.count=0));
  assert.throws(()=>S.parse(''));
  assert.throws(()=>S.parse(source.slice(0,-1)));
});
test('single event, absent finish and duplicate transactions do not invent outcomes',()=>{
  const partial=run(m=>m.events.length=1);
  assert.equal(partial.jobs.length,0);assert.equal(partial.invalid.length,24);
  assert.equal(partial.rate,null);
  const noEnd=run(m=>m.events.splice(6,1));
  assert.equal(noEnd.jobs[0].jitter,null);assert.equal(noEnd.jobs[0].carry,null);
  const dup=run(m=>m.events.push(...m.events.slice(0,8)));
  assert.equal(dup.invalid[0].id,0);
  assert.equal(S.compare(dup,S.parse(S.fixture('E',true))).rows,undefined);
});
test('earlier return after next release is legal carryover, after next start is not',()=>{
  const legal=run(m=>m.events[6][2]=String(BigInt(m.start)+61000000n));
  assert.ok(legal.complete);
  assert.equal(legal.jobs[1].carry,1000000);
  assert.equal(legal.jobs[1].afterPrior,legal.jobs[1].spans[0]-1000000);
  const broken=run(m=>m.events[6][2]=String(BigInt(m.start)+62000000n));
  assert.equal(broken.complete,false);assert.match(broken.invalid[0].reason,/overlap/);
  assert.equal(broken.jobs[1].jitter,null);
});
test('one-hour range, tiny deviations and aggregate beyond exact doubles',()=>{
  const hi=3599999999999;
  const z=S.stats(Array(10000).fill(hi));
  assert.equal(z.sum,'35999999999990000');assert.equal(z.sd,0);
  assert.equal(S.stats([hi-1,hi]).sd,0.5);
  assert.equal(S.stats([1]).sd,0);assert.equal(S.stats([]),null);
  assert.throws(()=>S.stats([1.1]));
});
test('adjustment from unrelated pair rejected',()=>{
  const a=S.parse(source),p=S.compare(S.parse(source),S.parse(S.fixture('E',true)));
  assert.throws(()=>S.substitute(a,a.worst,4,p));
  assert.throws(()=>S.report(a,p.source.worst,null));
});
