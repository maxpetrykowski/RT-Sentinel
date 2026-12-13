'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),S=require('../host/engine');
const parse=m=>S.parse(JSON.stringify(m));
function boundary(priorMs,actualStart){
  const m=JSON.parse(S.fixture('A')),origin=BigInt(m.start);
  const marks=[0,1,2,3,4,5,priorMs,30,60,60+actualStart,72,73,74,75,76,90];
  for(const [i,time] of marks.entries())m.events[i][2]=String(origin+BigInt(time)*1000000n);
  return parse(m);
}
test('carry constraints include equality and distinguish arithmetic from feasibility',()=>{
  const eq=boundary(64,6),late=boundary(65,6);
  assert.ok(eq.complete&&late.complete);
  assert.deepEqual(S.substitute(eq,eq.jobs[1],0).conflicts,[]);
  const t=S.substitute(late,late.jobs[1],0);
  assert.equal(t.total,14000000);
  assert.match(t.conflicts[0],/previous return/);
});
test('a lengthened interval conflicts with an unshifted next job',()=>{
  const a=boundary(65,6);
  assert.match(S.substitute(a,a.jobs[0],1).conflicts[0],/next start/);
});
test('a short request path can contradict a recorded late receiver',()=>{
  const a=S.parse(S.fixture('Q')),z=a.jobs[2];
  assert.match(S.substitute(a,z,2).conflicts[0],/receive intent/);
  assert.equal(S.substitute(a,z,4).conflicts.length,0);
  const paired=S.compare(a,S.parse(S.fixture('Q',true)));
  assert.match(S.substitute(a,z,2,paired).conflicts[0],/receive intent/);
  assert.equal(paired.rows[2].recovered,true);
});
test('receiver may listen before prior return but never before prior reply intent',()=>{
  const m=JSON.parse(S.fixture('Q'));
  const r=m.events.find(x=>x[1]==='listen'&&x[0]===1);
  r[2]=m.events[5][2];
  const a=parse(m);assert.ok(a.complete);
  assert.match(S.substitute(a,a.jobs[0],1).conflicts[0],/next receive/);
  r[2]=String(BigInt(r[2])-1n);
  assert.match(parse(m).invalid[0].reason,/serial service/);
});
test('the report reconciles gross excess and offsets, warns at a resolution boundary',()=>{
  const a=S.parse(S.fixture()),report=S.report(a,a.worst,S.parse(S.fixture('E',true)));
  assert.match(report,/Excesses 23214000 less offsets 10602000 = overrun 12612000/);
  assert.match(report,/Corrected response 17232000/);
  const m=JSON.parse(S.fixture('A'));m.events[6][2]=m.events[7][2];
  const z=parse(m);
  assert.match(S.report(z,z.jobs[0]),/Near boundary/);
  assert.equal(z.jobs[0].miss,false);
});
test('a near-uint64 hybrid cannot move the finish out of range',()=>{
  const m=JSON.parse(S.fixture('A'));
  m.count=1;m.written=8;m.events.length=8;
  const origin=2n**64n-1n-30000000n;
  m.start=String(origin);
  [0,1,2,3,4,5,30,30].forEach((x,i)=>m.events[i][2]=String(origin+BigInt(x)*1000000n));
  const a=parse(m);
  assert.match(S.substitute(a,a.jobs[0],1).conflicts[0],/range/);
});

test('shallow arrays and over-limit inputs have independent structural and byte caps',()=>{
  assert.throws(()=>S.parse('{"events":['+'[],'.repeat(90002)+'[]]}'),/Too many capture arrays/);
  assert.throws(()=>S.parse('x'.repeat(S.limit+1)),/5 MiB/);
  assert.throws(()=>S.parse('€'.repeat(Math.floor(S.limit/3)+1)),/5 MiB/);
  const m=JSON.parse(S.fixture());m.task='<b>untrusted</b>';
  assert.throws(()=>parse(m),/metadata/);
});
