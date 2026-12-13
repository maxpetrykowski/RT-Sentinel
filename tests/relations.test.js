'use strict';
// Independent algebraic relations, seeded for exact reproduction. No target data.
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../host/engine');
const MAX=2n**64n-1n;
const parse=m=>S.parse(JSON.stringify(m));
function exercise(seed){
  let state=seed>>>0;
  const draw=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(n*state/4294967296)};
  const n=1+draw(75),scale=[1,1000,1000000][draw(3)];
  const budget=Array.from({length:6},()=>1+draw(25));
  const d=budget.reduce((x,y)=>x+y);
  const period=d+draw(12);
  const start=1000n*BigInt(scale);
  const source={schema:2,origin:'synthetic',unit:'ns',clock:'CLOCK_MONOTONIC',task:'relation',
    environment:'offline',revision:'properties',scenario:'Q',pair:'Q',count:n,
    period:String(period*scale),budget:budget.map(x=>String(x*scale)),start:String(start),
    resolution:'1',policy:0,priority:0,written:n*9,dropped:0};
  function produce(fixed){
    const events=[],listens=[],expected=[];
    let last=0;
    for(let id=0;id<n;id++){
      const release=period*id;
      // Generate an execution, then derive timestamps, independently of the reader.
      const spans=budget.map(x=>draw(2*x+1));
      if(id%11===0)spans.splice(0,6,...budget);
      spans[0]=Math.max(spans[0],last-release);
      const marks=[release];
      for(const width of spans)marks.push(marks.at(-1)+width);
      marks.push(release+d);
      const gate=last+draw(marks[3]-last+1);
      last=marks[6];
      const stamp=t=>String(start+BigInt(t*scale));
      const names=['release','start','send','receive','processed','reply','return','deadline'];
      marks.forEach((v,i)=>events.push([id,names[i],stamp(v)]));
      listens.push([id,'listen',stamp(gate)]);
      expected.push({widths:spans.map(v=>v*scale),miss:last>release+d,gate});
    }
    const m={...source,scenario:fixed?'F':'Q',events:events.concat(listens)};
    return {m,expected};
  }
  const {m,expected}=produce(false),other=produce(true);
  const a=parse(m),b=parse(other.m);
  assert.ok(a.complete&&b.complete);
  const pair=S.compare(a,b);
  assert.equal(pair.recovered,expected.filter((v,k)=>v.miss&&!other.expected[k].miss).length);
  assert.equal(pair.regressed,expected.filter((v,k)=>!v.miss&&other.expected[k].miss).length);
  assert.equal(pair.regressed-pair.recovered,b.misses.length-a.misses.length);
  for(const row of a.jobs){
    const {widths,miss}=expected[row.id];
    assert.deepEqual(row.spans,widths);
    assert.equal(row.miss,miss);
    assert.equal(row.beforeListen+row.afterListen,widths[2]);
    assert.equal(row.excess.reduce((x,y)=>x+y),-row.slack||0);
    assert.equal(row.ipc,widths.slice(2).reduce((x,y)=>x+y));
    const cmp=pair.rows[row.id];
    assert.equal(cmp.changes.reduce((x,y)=>x+y),cmp.delta);
    const ix=draw(6),hybrid=widths.slice();
    hybrid[ix]=other.expected[row.id].widths[ix];
    assert.equal(S.substitute(a,row,ix,pair).total,hybrid.reduce((x,y)=>x+y));
  }
  // Exactly translate the largest absolute input to UINT64_MAX, then permute.
  const shift=MAX-m.events.reduce((v,e)=>BigInt(e[2])>v?BigInt(e[2]):v,0n);
  const events=m.events.map(([i,k,t])=>[i,k,String(BigInt(t)+shift)]);
  for(let i=events.length-1;i>0;i--){const k=draw(i+1);[events[i],events[k]]=[events[k],events[i]]}
  const translated=parse({...m,events,start:String(start+shift)});
  assert.equal(translated.complete,true);
  assert.deepEqual(translated.response,a.response);
  assert.deepEqual(translated.ipc,a.ipc);
  for(const row of a.jobs){
    const {t:original,...one}=row;
    const {t:moved,...two}=translated.jobs[row.id];
    assert.deepEqual(one,two);
  }
  const ix=draw(n);
  const lost=events.filter(([id,key])=>id!==ix||key!=='return');
  const broken=parse({...m,events:lost,written:lost.length,dropped:1,start:String(start+shift)});
  assert.equal(broken.jobs.length,n-1);
  assert.equal(broken.invalid[0].id,ix);
  assert.equal(S.compare(broken,b).rows,undefined);
  assert.equal(broken.rate===null,n===1);
  const dup=parse({...m,events:m.events.concat([m.events[ix*8+3]]),written:m.written+1});
  assert.equal(dup.invalid.length,1);
  assert.equal(dup.invalid[0].id,ix);
  // Shifting processing completion inside its neighbors only redistributes
  // service residence. Response, IPC and deadline result stay invariant.
  const redistributed=structuredClone(m);
  const triple=redistributed.events[ix*8+4];
  triple[2]=redistributed.events[ix*8+3][2];
  const changed=parse(redistributed).jobs[ix],prior=a.jobs[ix];
  assert.equal(changed.total,prior.total);assert.equal(changed.ipc,prior.ipc);
  assert.equal(changed.miss,prior.miss);assert.equal(changed.spans[3],0);
  assert.equal(changed.spans[4],prior.spans[3]+prior.spans[4]);
  return n;
}
function batch(first,count){
  let rows=0;
  for(let i=0;i<count;i++){
    try{rows+=exercise(first+i)}
    catch(error){throw new Error('Reproduce using seed '+(first+i),{cause:error})}
  }
  return {first,count,rows};
}
if(process.argv[2]==='--batch'){
  const [first,count]=process.argv.slice(3).map(Number);
  assert.ok(Number.isSafeInteger(first)&&first>=0&&first<2**31);
  assert.ok(Number.isInteger(count)&&count>0&&count<=10000);
  console.log(JSON.stringify(batch(first,count)));
}else test('translation, permutation, serial occupancy, loss and boundary redistribution',()=>{batch(90001,64)});
