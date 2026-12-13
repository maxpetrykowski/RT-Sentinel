'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {exampleApplication}=require('../host/examples');
const S=require('../host/engine');
const full=require('./full');
const parse=x=>S.parse(JSON.stringify(x));
const initial=()=>JSON.parse(exampleApplication());
const E=13000000000000000000n;
test('all six IPC endpoints reject missing, conflicting and repeated marks without poisoning the other client',()=>{
  for(let i=0;i<36;i++){
    const m=initial();
    m.events.splice(i,1);
    const a=parse(m);
    assert.equal(a.streams[0].invalid.length,1);
    assert.equal(a.streams[0].invalid[0].id,Math.floor(i/6));
    assert.equal(a.streams[1].jobs.length,6);
    assert.ok(!a.complete&&!a.issues.includes(undefined));
    const n=initial();
    n.events.push(n.events[i]);n.written++;
    assert.match(parse(n).streams[0].invalid[0].reason,/duplicate/);
    n.events.pop();n.written--;
    n.events[i][3]=String(E-1n);
    assert.equal(parse(n).streams[0].invalid.length,1);
  }
});
test('touching intervals, equal marks, and crossing at a later boundary',()=>{
  const m=initial();
  const spans=[0,25,55,100,150,151];
  for(let k=0;k<6;k++){
    m.events[k][3]=String(E+BigInt(spans[k])*1000000n);
    m.events[36+k][3]=String(E+151000000n);
  }
  const a=parse(m),s=a.streams[0],x=s.jobs[0];
  assert.ok(a.complete);
  assert.deepEqual(S.applications.overlaps(a,x),[]);
  assert.equal(S.applications.explain(s,x).crossing,'return');
  assert.equal(x.ipc,126000000);
  assert.equal(x.over,1000000);
  assert.equal(x.leaders[0],'hold');
  assert.match(S.applications.explain(s,x).uncertainty,/do not identify/);
});
test('stream permutations cannot mask per-client regressions behind an unchanged miss rate',()=>{
  const a=parse(initial()),m=JSON.parse(exampleApplication('v2'));
  m.streams.reverse();
  m.events[47][3]=String(E+680000001n);
  const b=parse(m);
  const pair=S.compare(a,b,'v1:v2');
  assert.equal(pair.percentagePoints,0);
  assert.equal(pair.regressed,1);
  assert.equal(pair.recovered,1);
  assert.deepEqual(pair.streams[1].newMissIds,[1]);
  assert.match(S.applications.report(a,a.streams[0].jobs[1],b,'v1:v2'),/right newly late IDs · 1/);
  m.streams[0][7]++;
  assert.ok(S.compare(a,parse(m),'v1:v2').reason.includes('right priority'));
});
test('schema 3 duplicate property escapes, unsafe lexical forms, extreme bounds and injection',()=>{
  const raw=exampleApplication();
  for(const value of [raw.replace('{','{"\\u0075nit":"ns",'),raw.replace('72','7.2e1'),
    raw.replace('audio-index','bad\\u0000value'),raw.replace('audio-index','<script>'),
    raw.replace('audio-index','bad\\n'),raw.replace('audio-index','x'.repeat(33)),
    raw.replace('"dropped":0','"dropped":9007199254740993'),raw+' '.repeat(S.limit)]){
    assert.throws(()=>S.parse(value));
  }
  for(const change of [m=>m.events[5][3]=String(E+3600000000001n),
      m=>m.events[5][3]='18446744073709551616',m=>m.streams[0][2]=0,
      m=>m.streams[0][4]='3600000000001',m=>m.streams[0][8]='run',
      m=>m.streams[1][3]='00',m=>m.streams[1][2]=9999,
      m=>m.streams[0][0]='__proto__']){
    const m=initial();change(m);
    let accepted;
    try{accepted=parse(m).complete}catch{accepted=false}
    assert.equal(accepted,false);
  }
});
test('declared limits accepted together and one extra record fails',()=>{
  const x=full(),a=S.parse(x);
  assert.equal(a.streams.length,32);assert.equal(a.valid,10000);
  assert.equal(a.misses,10000);assert.equal(a.m.events.length,80000);
  const m=JSON.parse(x);
  m.events.push(m.events[0]);assert.throws(()=>parse(m));m.events.pop();
  m.streams.push(m.streams[0]);assert.throws(()=>parse(m));
});
test('exhaust all integral allocations for tiny 3-interval pipelines including ties',()=>{
  const m=JSON.parse(exampleApplication('tiles'));
  const s=m.streams[0];
  s[2]=1;s[4]='10';s[5]='4';m.written=3;
  for(let a=0;a<=4;a++)for(let b=0;b<=4-a;b++){
    const budget=[a,b,4-a-b];
    budget.forEach((n,k)=>s[9+k*2]=String(n));
    for(let x=0;x<=7;x++)for(let y=x;y<=7;y++)for(let z=y;z<=7;z++){
      m.events=[x,y,z].map((v,i)=>['tiles',0,i,String(E+BigInt(v))]);
      const stream=parse(m).streams[0],j=stream.jobs[0],e=S.applications.explain(stream,j);
      const diffs=[x-a,y-x-b,z-y-budget[2]];
      const candidates=[z,...diffs.map(v=>z-v)];
      assert.equal(e.remaining,Math.max(0,Math.min(...candidates)-4));
      assert.equal(e.gross-e.offset,z-4);
      assert.deepEqual(j.leaders,stream.names.filter((_,i)=>diffs[i]>0&&diffs.every(v=>v<=diffs[i])));
    }
  }
});
