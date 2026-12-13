'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../host/engine');
const read=(mode='T',fn=()=>{},fix=false)=>{
  const m=JSON.parse(S.fixture(mode,fix));
  fn(m);
  return S.parse(JSON.stringify(m));
};
test('timeout is neither a completed miss nor an on-time response',()=>{
  const t=read();
  assert.equal(t.outcome.code,'ETIMEDOUT');
  assert.equal(t.outcome.waitSpan,13000000);
  assert.equal(t.outcome.afterDeadline,false);
  assert.equal(t.response,null);
  assert.equal(t.rate,null);
  assert.equal(t.jobs.length,0);
  assert.match(S.report(t,null,null),/No successful return/);
  assert.match(S.compare(t,t).reason,/timeout/);
});
test('timeout observation after deadline does not invent a finish',()=>{
  const r=read('T',m=>{m.events[3][2]=String(BigInt(m.start)+32000000n);m.events.reverse();});
  assert.ok(r.outcome.afterDeadline&&r.reordered);
  assert.equal(r.worst,null);
});
test('incomplete, inconsistent, duplicated or forged timeout events fail closed',()=>{
  for(const f of [m=>m.events.pop(),m=>m.outcome='unknown',m=>m.dropped=1,m=>m.events[0][0]=1,
    m=>m.events[3]=m.events[1],m=>m.events[3][1]='return',m=>m.timeoutLimit='0',m=>m.events[3][2]=m.start,
    m=>m.scenario='E',m=>m.schema=1])
    assert.throws(()=>read('T',f));
  const a=read('A',m=>m.events.splice(6,1));
  assert.ok(!a.outcome && !a.complete && a.invalid.length===1);
});
test('receiver entry partitions the request path without adding to response',()=>{
  const q=read('Q'),c=read('Q',()=>{},true),pair=S.compare(q,c);
  assert.equal(pair.recovered,4);
  for(const j of q.jobs){
    assert.equal(j.spans[2],j.beforeListen+j.afterListen);
    assert.equal(j.spans.reduce((x,y)=>x+y),j.total);
    if(j.miss) {
      assert.ok(j.beforeListen>0 && j.lead===2);
      assert.match(S.evidence(j).join(' '),/queue residence is unknown/);
    } else {
      assert.equal(j.beforeListen,0);
      assert.ok(j.listen<0);
    }
  }
  assert.match(S.report(q,q.worst,c),/remaining path/);
});
test('missing, reversed and invalid readiness marks block comparisons',()=>{
  const fixed=read('Q',()=>{},true);
  for(const f of [m=>m.events.pop(),m=>m.events[192][2]=m.events[7][2],m=>m.events.push(m.events[192])]) {
    const a=read('Q',f);
    assert.ok(!a.complete);
    assert.ok(S.compare(a,fixed).reason);
  }
  assert.throws(()=>read('Q',m=>m.schema=1));
  const normal=read('Q'),shuffled=read('Q',m=>m.events.reverse());
  assert.deepEqual(shuffled.jobs,normal.jobs);
});
test('diagnostic evidence flags crossing and carryover with no causal claim',()=>{
  const a=read('B',m=>{
    m.events[6][2]=String(BigInt(m.start)+61000000n);
    for(let i=1;i<=6;i++)m.events[16+i][2]=String(BigInt(m.events[16][2])+31000000n+BigInt(i));
  });
  assert.match(S.evidence(a.jobs[1]).join(' '),/previous return/);
  assert.match(S.evidence(a.jobs[2]).join(' '),/Already past/);
});
