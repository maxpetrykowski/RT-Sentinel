'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../host/engine');
const {Desk}=require('../tools/desk');
const {canonical,parseJob}=require('../tools/frames');
const {exampleApplication}=require('../host/examples');
const full=require('./full');
test('validated file views match the canonical wire and leave the original capture intact',()=>{
  const d=new Desk();
  for(const bytes of [exampleApplication(),exampleApplication('tiles'),full(),full(true)]){
    const run=S.parse(bytes);
    const before=JSON.stringify(run.m);
    d.load(run);
    assert.equal(d.live.length,run.planned);
    const tracks=new Map(run.streams.map(s=>[s.key,s]));
    for(const v of d.live){
      const s=tracks.get(v.key),j=s.jobs[v.id];
      assert.deepEqual(v,parseJob(canonical(s,j)));
      assert.strictEqual(v.stamps,j.t);assert.strictEqual(v.names,s.names);
      assert.strictEqual(v.budget,s.budget);assert.strictEqual(v.spans,j.spans);
    }
    d.command('pin');d.command('follow');d.command('late');d.snapshot();d.reset();
    assert.equal(JSON.stringify(run.m),before);assert(!d.run&&!d.pair&&!d.baseline);
  }
});
test('invalid and incomplete files do not enter the projection or replace the current selection',()=>{
  const d=new Desk();
  d.demo('v1');
  const snap=d.snapshot();
  const raw=JSON.parse(exampleApplication());raw.events.pop();
  assert.throws(()=>d.load(S.parse(JSON.stringify(raw))));
  assert.throws(()=>d.load(S.parse(S.fixture('A'))));
  assert.deepEqual(d.snapshot(),snap);
});
