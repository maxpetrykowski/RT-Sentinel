'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Feed}=require('../tools/frames');
const {Desk}=require('../tools/desk');
const top=18446744073709551615n;
const job=(id,n,r)=>'J svc '+id+' '+n+' '+r+' 10 start 4 '+r+' done 6 '+(r+1n)+'\n';
const timed=(id,n)=>'X svc '+id+' ETIMEDOUT MsgSend 1 '+n+' '+(n+1n)+'\n';
function observe(text){
  const d=new Desk();
  let delivered=0;
  const feed=new Feed(j=>{d.row(j);delivered++});
  for(const byte of Buffer.from(text))feed.push(Buffer.from([byte]));
  const result=feed.end();
  d.finish(result);
  if(!text.includes('X ')){
    assert.equal(result.status,'incomplete');
    assert.equal(result.run,undefined);
  }
  return {d,delivered,result,shown:d.snapshot()};
}
test('a future deadline must fit uint64 even before publication of the first provisional job',()=>{
  let called=0;
  const f=new Feed(()=>called++);
  assert.throws(()=>f.push(Buffer.from(job(0,2,top-19n))));
  assert.equal(called,0);
  assert.equal(observe(job(0,2,top-20n)).delivered,1);
});
test('a newly inferred period that would wrap a future release rejects that row',()=>{
  const initial=job(0,3,top-410n);
  assert.equal(observe(initial+job(1,3,top-210n)).delivered,2);
  let n=0;
  const feed=new Feed(()=>n++);
  feed.push(Buffer.from(initial));
  assert.throws(()=>feed.push(Buffer.from(job(1,3,top-209n))));
  assert.equal(n,1);
});
test('a timeout before the minimum possible release remains a raw observation without a trusted record',()=>{
  const wire=job(0,2,100n);
  for(const instant of [101n,109n,110n,111n]){
    const {result,shown,d}=observe(wire+timed(1,instant));
    assert.equal(result.evidence.elapsed,1);
    assert.equal(result.status,'target_timeout');
    d.command('pin');assert(!d.run&&!d.baseline&&!d.pair);
    if(instant<110n){
      assert.equal(result.evidence.minimumRelease,'110');
      assert.match(shown.faultAdvice,/before the earliest/i);assert(!shown.record);
    }else {assert(shown.record);assert.equal(result.evidence.minimumRelease,undefined)}
  }
});
test('once the period is known a one-nanosecond contradiction blocks holding timeout evidence',()=>{
  const wire=job(0,3,100n)+job(1,3,200n);
  for(const t of [201n,299n,300n,301n]){
    const {result,shown}=observe(wire+timed(2,t));
    if(t<300n){
      assert.equal(result.evidence.minimumRelease,'300');
      assert.equal(shown.record,undefined);assert.match(shown.detail,/chronology/i);
    }else assert(shown.record);
  }
  assert.throws(()=>observe(wire+timed(2,200n))); // before previous finish
  assert(observe(wire+'X svc 2 ETIMEDOUT\n').shown.record); // no temporal bracket
});
