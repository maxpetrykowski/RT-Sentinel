'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../host/engine');
const sample=(k='E',fix=false)=>S.parse(S.fixture(k,fix));
function alter(fn,k='E') {
  const m=JSON.parse(S.fixture(k));fn(m);return S.parse(JSON.stringify(m));
}
const set=(m,id,k,n)=>m.events[id*8+k][2]=String(n);
test('exact arithmetic beyond JS safe integers',()=>{
  const j=sample().jobs[14];
  assert.equal(j.total,42612000);assert.equal(j.over,12612000);
  assert.deepEqual(j.spans,[2156000,4454000,958000,5588000,28214000,1242000]);
  assert.equal(j.work,10042000);assert.equal(j.ipc,36002000);
  assert.equal(j.excess.reduce((x,y)=>x+y),-j.slack);
  assert.equal(j.jitter,j.spans[0]-sample().jobs[13].spans[0]);
});
for(const d of [-1,0,1])test('boundary '+d+' ns',()=>{
  const j=alter(m=>set(m,0,6,BigInt(m.start)+30000000n+BigInt(d))).jobs[0];
  assert.equal(j.miss,d>0);assert.equal(j.over,Math.max(d,0));
});
test('record order independent',()=>{
  const a=alter(m=>m.events.reverse());assert.ok(a.reordered);assert.deepEqual(a.jobs,sample().jobs);
});
test('incomplete data cannot report clean comparison',()=>{
  for(const fn of [m=>m.events.pop(),m=>m.events.push(m.events[0]),m=>set(m,1,1,m.start),
    m=>set(m,0,7,1),m=>m.dropped=1,m=>m.written=123]) {
    const a=alter(fn);
    assert.ok(!a.complete && S.compare(a,sample('E',true)).reason);
  }
});
test('all invalid means unknown rate',()=>{
  const a=alter(m=>m.events=[]);
  assert.equal(a.rate,null);assert.equal(a.worst,null);assert.equal(a.response,null);
  assert.match(S.report(a,null,null),/unknown/);
});
test('unknown metadata, integer overflow, invalid types and oversized input',()=>{
  for(const fn of [m=>m.period='1',m=>m.count=0,m=>m.origin='real',m=>m.task='<img>',
    m=>m.start='18446744073709551616',m=>m.unit='ms',m=>m.events[0][1]='bad',m=>m.events[0][0]=-1,
    m=>m.resolution='0',m=>m.clock='UTC',m=>m.events[2][2]=1,m=>m.budget[2]='-1',m=>m.schema=2])
    assert.throws(()=>alter(fn));
  for(const bad of ['!','null',' '.repeat(S.limit+1)]) assert.throws(()=>S.parse(bad));
});
test('nearest rank and minimum sample size',()=>{
  const {min,median,max,p95}=S.stats([4,1,2,6]);
  assert.deepEqual({min,median,max,p95},{min:1,median:3,max:6,p95:null});
  assert.equal(S.stats([4,2,1]).median,2);
  assert.equal(S.stats(Array.from({length:20},(_,i)=>20-i)).p95,19);
});
test('A–E and matched F',()=>{
  for (const k of 'ABCDE') {
    const a=sample(k),b=sample(k,true),c=S.compare(a,b);
    assert.equal(a.misses.length,k==='A'?0:4);
    assert.equal(b.misses.length,0);assert.equal(c.recovered,a.misses.length);assert.equal(c.regressed,0);
    assert.equal(c.rows.length,24);
    for(const row of c.rows)assert.equal(row.delta,row.changes.reduce((a,b)=>a+b));
  }
});
test('evidence leads, intervention labels ignored',()=>{
  const a=alter(m=>{m.scenario=m.pair='A';});
  assert.deepEqual(a.misses.map(j=>j.lead),[1,0,4,4]);
  assert.ok(a.misses.every(j=>j.note.includes('unverified')));
  assert.ok(a.misses[2].next.includes('deferred'));
  assert.ok(a.jobs[20].excess.filter(n=>n>0).length===2);
});
test('ties named together',()=>{
  const j=alter(m=>[0,12000000,28000000,29000000,30000000,31000000,32000000].forEach((v,i)=>set(m,0,i,BigInt(m.start)+BigInt(v)))).jobs[0];
  assert.deepEqual(j.leaders,[0,1]);
});
test('block incomparable runs and detect a new miss',()=>{
  const b=sample('E',true);
  for(const f of [m=>m.origin='qnx',m=>m.priority++,m=>m.revision='other',m=>m.environment='other',m=>m.budget.reverse()])
    assert.ok(S.compare(alter(f),b).reason);
  assert.ok(S.compare(sample('C'),b).reason);
  const changed=JSON.parse(S.fixture('E',true));set(changed,0,6,BigInt(changed.start)+45000000n);
  assert.equal(S.compare(sample(),S.parse(JSON.stringify(changed))).regressed,1);
});
test('report and lossless JSON round trip',()=>{
  const a=sample(),b=sample('E',true),r=S.report(a,a.worst,b);
  assert.match(r,/SYNTHETIC/);assert.match(r,/23214000/);assert.match(r,/Recovered 4/);
  assert.deepEqual(S.parse(JSON.stringify(a.m)),a);
});
test('10k rows and one isolated miss',()=>{
  const a=alter(m=>{
    m.count=10000;m.events=[];m.written=80000;
    for(let id=0;id<m.count;id++){
      const t=BigInt(m.start)+60000000n*BigInt(id);
      S.events.forEach((k,i)=>m.events.push([id,k,String(t+BigInt(i===7?30:i===6&&id===9012?31:i)*1000000n)]));
    }
  });
  assert.equal(a.misses.length,1);assert.equal(a.worst.id,9012);
});
test('single interval substitution remains hypothetical',()=>{
  const a=sample(),j=a.worst,c=S.compare(a,sample('E',true));
  const initial=JSON.stringify(a.m);
  assert.equal(S.substitute(a,j,4,c).total,17232000);
  assert.equal(S.substitute(a,j,4).total,19398000);
  assert.equal(S.substitute(a,j,3).slack<0,true);
  assert.equal(j.total,42612000);assert.equal(JSON.stringify(a.m),initial);
  assert.throws(()=>S.substitute(a,j,7));
});
