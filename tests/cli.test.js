'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
fs.mkdirSync(path.join(root,'out'),{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'out','cli-test-'));
function invoke(status,...args){
  const r=spawnSync(process.execPath,['tools/sentinel.js',...args],{cwd:root,encoding:'utf8',timeout:8000});
  assert.equal(r.status,status,r.stderr||r.stdout.slice(0,300));
  if(args.includes('--json')){
    const json=JSON.parse(r.stdout);
    assert.equal(json.exitCode,status);
    return json;
  }
  return r.stdout;
}
function put(name,value){
  const p=path.join(dir,name+'.json');
  fs.writeFileSync(p,value);
  return p;
}
const data=invoke(0,'example','E');
const src=put('before',data),fix=put('after',invoke(0,'example','E','--fixed'));
test.after(()=>{
  for(const file of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,file));
  fs.rmdirSync(dir);
});
test('command line example to analysis and threshold check',()=>{
  const a=invoke(0,'analyze',src,'--json','--id','14');
  assert.equal(a.baseline.misses,4);
  assert.equal(a.selected.response,42612000);
  assert.equal(a.selected.overrun,12612000);
  assert.equal(a.selected.isolatedReductions[4].deadlineWidth,15602000);
  assert.equal(a.selected.isolatedReductions[5].shortfall,11370000);
  assert.match(invoke(0,'analyze',src),/SYNTHETIC/);
  invoke(1,'check',src);
  invoke(0,'check',src,'--max-misses','4','--max-response-ns','42612000','--max-p95-ns','39260000');
  invoke(1,'check',src,'--max-misses','4','--max-response-ns','42611999');
  invoke(1,'check',src,'--max-misses','4','--max-p95-ns','39259999');
});
test('aggregate improvement cannot mask a new miss',()=>{
  const p=invoke(0,'check',src,'--after',fix,'--json');
  assert.equal(p.comparison.recovered,4);assert.equal(p.comparison.newMisses,0);
  const m=JSON.parse(fs.readFileSync(fix,'utf8'));
  m.events[6][2]=String(BigInt(m.start)+48000000n);
  const mixed=put('regressed',JSON.stringify(m));
  const report=invoke(1,'check',src,'--after',mixed,'--max-misses','2','--json');
  assert.deepEqual(report.comparison.newMissIds,[0]);
  assert.ok(report.comparison.percentagePoints<0);
  invoke(0,'check',src,'--after',mixed,'--max-misses','2','--max-new','1');
});
test('invalid and incomplete sources cannot produce a policy pass',()=>{
  const m=JSON.parse(data);
  m.count=1;m.events=m.events.slice(0,8);m.written=8;
  const short=put('one',JSON.stringify(m));
  invoke(3,'check',short,'--max-p95-ns','99999999','--json');
  m.dropped=1;
  invoke(2,'check',put('lost',JSON.stringify(m)),'--json');
  invoke(2,'analyze',put('bad',Buffer.from([255])),'--json');
  invoke(2,'analyze',dir);
  invoke(2,'analyze',put('large',Buffer.alloc(5*1024*1024+1)));
  invoke(2,'check',src,'--max-misses','-1');
  invoke(2,'check',src,'--id','0','--id','1');
  invoke(3,'analyze',src,'--after',put('other',invoke(0,'example','Q','--fixed')),'--json');
});
test('timeout is a failed transport contract, never a zero missed success',()=>{
  const t=put('timeout',invoke(0,'example','T'));
  const a=invoke(0,'analyze',t,'--json');
  assert.equal(a.baseline.misses,null);assert.equal(a.baseline.timeout,'ETIMEDOUT');
  invoke(1,'check',t,'--json');
  invoke(2,'example','T','--fixed');
});


test('reject nonlocal or device syntax before opening a capture',()=>{
  const {main}=require('../tools/sentinel');
  const read=fs.lstatSync;
  let calls=0;
  fs.lstatSync=()=>{calls++;throw Error('unexpected file access')};
  try{
    for(const path of ['//server/example','C:/folder/NUL.json','CON','C:/lab/x:stream','file:///unknown','a\nb']){
      assert.throws(()=>main(['analyze',path]),/local file path/);
    }
    assert.equal(calls,0);
  }finally{fs.lstatSync=read;}
});
