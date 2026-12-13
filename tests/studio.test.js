'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {Desk}=require('../tools/desk');
const {exampleApplication}=require('../host/examples');
const full=require('./full');
const S=require('../host/engine');
const open=raw=>'open '+Buffer.from(raw).toString('base64');
test('restricted file worker preserves last valid evidence on malformed input and ignores network actions',()=>{
  const input=[open(exampleApplication('v1')),'pin','open /w==','renew','arm 192.168.56.1 192.168.56.102 51782 '+'A'.repeat(64)+' 10 2',open(exampleApplication('v2')),'review','clear',''].join('\n');
  const proc=spawnSync(process.execPath,['--no-addons','--permission','--allow-fs-read=.','tools/local.js'],{input,encoding:'utf8',timeout:10000});
  assert.equal(proc.status,0);
  const views=proc.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.equal(views[3].received,12);
  assert.match(views[3].warning,/Invalid/);
  assert(views.every(v=>!v.busy&&!v.thumb&&!v.publicCert&&v.state!=='listening'));
  assert.equal(views.at(-1).received,0);
  assert.match(views.at(-2).comparison,/1 recovered/);
});
test('all 10k file rows retain identity, deadline, signed excess and exact absolute ends',()=>{
  const d=new Desk(),r=S.parse(full());d.load(r);
  assert.equal(d.live.length,10000);
  const seen=new Set();
  for(const [i,j] of d.live.entries()){
    const ix=Number(j.key.slice(4));
    const start=12500000000000000000n+BigInt(ix)+BigInt(j.id)*800n;
    assert.equal(j.base,start);
    assert.equal(j.slack,-1);
    assert.equal(j.miss,true);
    for(let k=0;k<8;k++){
      const end=start+BigInt(50*(k+1)+(k===7?1:0));
      assert.equal(j.stamps[k],end);
      assert.equal(j.spans[k]-j.budget[k],k===7?1:0);
    }
    if(i)assert(j.base>d.live[i-1].base);
    seen.add(j.key+'/'+j.id);
  }
  assert.equal(seen.size,10000);
  d.command('select 9999');
  const f=d.snapshot();
  assert.equal(f.from,9984);assert.equal(f.jobs.length,16);assert.match(f.title,/LATE/);
});
test('repeat IDs remain blocked after clear and the 512-entry memory bound fails closed',()=>{
  const d=new Desk(),run=S.parse(exampleApplication('v1'));
  const finish=()=>{d.begin();d.finish({status:'complete',run})};
  finish();d.reset();finish();
  assert.equal(d.state,'reused');assert(!d.run);
  for(let i=1;i<512;i++)d.used.add('test/'+i);
  run.m={...run.m,run:'unused'};finish();
  assert.equal(d.state,'restart_required');assert(!d.run);
});
