'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../host/engine');

function experiment(carry,delay,entry,longHold){
  // Integer nanoseconds. Leave a large time origin so early Number conversion fails.
  const m=JSON.parse(S.fixture('Q'));
  m.count=2;m.period='18';m.budget=Array(6).fill('2');m.written=18;m.events=[];
  const k=BigInt(m.start);
  const first=[0,1,2,3,5,6,18+carry,12];
  const s=18+delay,received=s+6;
  const second=[18,s,s+2,received,received+1,received+1+longHold,received+3+longHold,30];
  for(const [i,row] of [first,second].entries()){
    row.forEach((x,n)=>m.events.push([i,S.events[n],String(k+BigInt(x))]));
  }
  const intent=received-entry;
  m.events.push([0,'listen',String(k)],[1,'listen',String(k+BigInt(intent))]);
  const a=S.parse(JSON.stringify(m));
  assert.ok(a.complete);
  return {a,first,second,intent};
}
test('enumerate each integral cut against independent chronology checks',()=>{
  let examined=0;
  for(let delay=0;delay<=6;delay++)for(let carry=0;carry<=delay;carry++){
    for(let entry=0;entry<=8;entry++)for(const hold of [0,3,8]){
      const {a,first,second,intent}=experiment(carry,delay,entry,hold);
      const j=a.jobs[1];
      for(let phase=0;phase<6;phase++){
        const outcomes=[];
        for(let cut=0;cut<=9;cut++){
          const moved=second.map((t,k)=>k>phase&&k!==7?t-cut:t);
          const sorted=moved.slice(0,6).every((p,i)=>p<=moved[i+1]);
          if(sorted&&first[6]<=moved[1]&&intent<=moved[3])
            outcomes.push({cut,remaining:Math.max(0,moved[6]-30),width:moved[phase+1]-moved[phase]});
        }
        const result=S.reduction(a,j,phase),best=outcomes.at(-1);
        assert.equal(result.maximumCut,best.cut);
        assert.equal(result.minimumWidth,best.width);
        assert.equal(result.shortfall,best.remaining);
        const earliest=outcomes.find(t=>!t.remaining);
        assert.equal(result.deadlineWidth,j.miss&&earliest?earliest.width:null);
        examined++;
      }
    }
  }
  assert.equal(examined,4536);
});
test('model does not turn a contradicted receiver into an achievable saving',()=>{
  const a=S.parse(S.fixture('Q')),j=a.worst;
  const r=S.reduction(a,j,2);
  assert.equal(r.maximumCut,500000);
  assert.deepEqual(r.constraints,['receive intent']);
  assert.equal(r.shortfall,j.over-500000);
  assert.equal(r.deadlineWidth,null);
  assert.match(S.report(a,j),/maximum cut/);
  assert.throws(()=>S.reduction(a,j,6));
  assert.throws(()=>S.reduction(a,S.parse(S.fixture()).worst,3));
});
test('exactly sufficient reduction permits equality, and missing evidence stays partial',()=>{
  const {a}=experiment(1,3,3,3);
  const j=a.jobs[1];
  assert.equal(j.over,3);
  const ok=S.reduction(a,j,4);
  assert.equal(ok.deadlineWidth,0);assert.equal(ok.bestSlack,0);
  const partial={...a.m,events:a.m.events.filter(e=>e[0]===1)};
  const p=S.parse(JSON.stringify(partial));
  assert.equal(S.reduction(p,p.jobs[0],0).partial,true);
  const example=S.parse(S.fixture()),z=S.reduction(example,example.worst,4);
  assert.equal(z.deadlineWidth,15602000);
});
