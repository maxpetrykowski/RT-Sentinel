'use strict';
// Optional local verification. One pair at a time. Never log a record.
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('../host/engine');
function verify(mode,text,fixed){
  const a=S.parse(text),b=S.parse(fixed);
  assert.equal(a.m.origin,'qnx');
  assert.equal(a.m.scenario,mode);
  assert.equal(a.jobs.length,24);
  const pair=S.compare(a,b);
  assert.ok(pair.rows);
  for (const j of a.jobs) {
    const injected=j.id%6===2 && mode!=='A';
    const fault=mode==='E'?'BCDX'[Math.floor(j.id/6)]:mode;
    assert.equal(j.miss,injected);
    const t=j.t;
    assert.equal(j.ipc,Number(t[6]-t[2]));
    assert.equal(j.total,Number(t[6]-t[0]));
    assert.equal(j.over,Number(t[6]>t[7]?t[6]-t[7]:0n));
    assert.equal(pair.rows[j.id].other.miss,false);
    if(injected) {
      const expected={Q:[2],B:[1],C:[0],D:[4],X:[1,4]}[fault];
      for (const i of expected) assert.ok(j.excess[i]>0);
      assert.ok(expected.includes(j.lead));
      if(mode==='Q')assert.ok(j.beforeListen>0 && j.afterListen>=0);
      assert.equal(pair.rows[j.id].recovered,true);
    }
  }
  assert.ok(S.report(a,a.worst,b).includes('DECLARED QNX'));
}
module.exports=verify;
if(require.main===module){
  try{
    const [mode,a,b]=process.argv.slice(2);
    if(mode==='T') {
      const run=S.parse(fs.readFileSync(a,'utf8'));
      assert.equal(run.m.origin,'qnx');
      assert.equal(run.outcome.code,'ETIMEDOUT');
      assert.equal(run.rate,null);
    } else verify(mode,fs.readFileSync(a,'utf8'),fs.readFileSync(b,'utf8'));
    console.log('PASS private contract');
  }catch{ console.error('FAIL private contract. Inspect locally.');process.exitCode=1; }
}
