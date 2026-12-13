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
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
test('application comparison consent, job IDs and global policies',()=>{
  const before=put('old',invoke(0,'example','v1')),after=put('new',invoke(0,'example','v2'));
  const pair=['--after',after,'--allow-revision','v1:v2','--json'];
  invoke(2,'check',before,'--id','1');
  invoke(2,'analyze',before,'--stream','absent');
  invoke(3,'check',before,'--after',after);
  invoke(3,'check',before,'--after',after,'--allow-revision','v2:v1');
  invoke(3,'check',before,...pair,'--max-p95-ns','99999');
  invoke(1,'check',before,'--stream','right','--id','1');
  const result=invoke(0,'check',before,...pair,'--stream','left','--id','1');
  assert.equal(result.selected.over,63000000);
  assert.equal(result.selected.ipc,13000000);
  assert.equal(result.comparison.selectedChange.delta,-165000000);
  assert.equal(result.comparison.recovered,1);
  assert.equal(invoke(1,'check',after,'--after',before,'--allow-revision','v2:v1',
    '--max-misses','1','--json').comparison.newMisses,1);
  const m=JSON.parse(invoke(0,'example','tiles'));
  assert.match(invoke(0,'analyze',put('tile',JSON.stringify(m))),/average/);
  m.events=[];
  const x=invoke(2,'check',put('partial',JSON.stringify(m)),'--json');
  assert.equal(x.baseline.missRate,null);assert.equal(x.policy,null);
  invoke(3,'analyze',before,'--after',put('oldlab',invoke(0,'example','A')));
});
