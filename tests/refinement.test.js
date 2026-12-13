'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Desk}=require('../tools/desk');
const {Feed}=require('../tools/frames');
const S=require('../host/engine');
const {exampleApplication}=require('../host/examples');
const {spawnSync}=require('node:child_process');

function apply(s){
  const f=new Feed();f.push(Buffer.from(s));return f.end();
}
test('timeout must identify the next unseen job, even on a new stream',()=>{
  const row='J active 0 2 0 30 start 10 3 end 20 17\n';
  const full='X active 1 ETIMEDOUT MsgSend 80 18 99\n';
  assert.equal(apply(row+full).evidence.elapsed,81);
  for(const text of [full,row+full.replace('active','unknown'),row+full.replace(' 18 ',' 16 '),
    row+full.replace(' 1 ',' 2 '),row+full.replace(' 1 ',' 0 '),row+full+row])
    assert.throws(()=>apply(text));
  assert.equal(apply(row+full.replace('active 1','other 0')).status,'target_timeout');
});
test('host limits are checked before allocating a long non-final buffer',()=>{
  for(const prefix of ['','X ','J ']){
    const f=new Feed();
    if(prefix)f.push(Buffer.from(prefix));
    assert.throws(()=>f.push(Buffer.alloc(S.limit,65)));
    assert.equal(f.buffer.length,1024);
    assert.equal(f.stage,'invalid');
    assert.equal(f.end().status,'incomplete');
  }
});
test('an interrupted or rejected run cannot create a retained comparison',()=>{
  const d=new Desk();
  d.demo('v1');d.command('pin');
  for(const status of ['invalid','disconnected','waiting_timeout','untrusted','expired','idle_timeout','cancelled','session_timeout']){
    d.begin();d.finish({status});d.command('pin');d.command('review');
    const f=d.snapshot();assert(!f.record&&!f.review&&!f.comparison);
    assert.match(f.baseline,/example-v1/);
  }
  d.demo('v2');assert(!d.snapshot().record.includes('MATCHED BASELINE'));
  d.command('review');assert.match(d.snapshot().record,/MATCHED BASELINE/);
});
test('held evidence includes both corresponding boundaries only after compatibility review',()=>{
  const d=new Desk();
  d.load(S.parse(exampleApplication('v1')));d.command('pin');
  const b=JSON.parse(exampleApplication('v2'));
  b.environment='changed';d.load(S.parse(JSON.stringify(b)));d.command('review');
  assert.match(d.snapshot().comparison,/Incompatible/);
  assert(!d.snapshot().record.includes('MATCHED BASELINE'));
  b.environment='illustration';d.load(S.parse(JSON.stringify(b)));d.command('review');
  for(const [i,j] of d.live.entries()){
    d.command('select '+i);
    const {record}=d.snapshot();
    assert(record.length<16384);
    assert.equal(record.split('Job '+j.key+' #'+j.id+' ').length,3);
    assert(!/BEGIN CERTIFICATE|publicCert|thumb|client\.key|192\.168|-----BEGIN/.test(record));
  }
  d.reset();assert(!d.snapshot().record);
});
test('timeout review excludes preceding rows and cannot be pinned as a success',()=>{
  const d=new Desk(),f=new Feed(j=>d.row(j));
  f.push(Buffer.from('J first 0 2 0 30 start 10 3 end 20 17\nX first 1 ETIMEDOUT MsgSend 8 30 40\n'));
  d.finish(f.end());d.command('pin');
  assert(!d.baseline);
  const s=d.snapshot();assert.match(s.record,/first #1/);assert.match(s.record,/10 ns/);
  assert(!/first #0|Response |MATCHED/.test(s.record));
});
test('file commands sent to the live pipe cannot authenticate, load a file or start a listener',()=>{
  const cmd='open '+Buffer.from(exampleApplication('v1')).toString('base64');
  const out=spawnSync(process.execPath,['--no-addons','tools/live.js'],{
    input:[cmd,'demo1','demo2','review','pin','arm 127.0.0.1 127.0.0.1 51000 '+'0'.repeat(64)+' 90 8',''].join('\n'),
    encoding:'utf8',timeout:8000});
  assert.equal(out.status,0);
  const views=out.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert(views.length>1&&views.every(x=>!x.publicCert&&!x.thumb&&!x.record&&!x.received&&!x.busy));
  assert.equal(views.at(-1).state,'settings_error');
});
test('exact maximum 64-bit release grid and one-nanosecond overflow',()=>{
  const doc=JSON.parse(exampleApplication('tiles')),s=doc.streams[0];
  const max=(1n<<64n)-1n;
  const epoch=max-BigInt(s[2]-1)*BigInt(s[4])-BigInt(s[5]);
  doc.events.forEach(e=>{e[3]=String(BigInt(e[3])-BigInt(doc.epoch)+epoch)});
  doc.epoch=String(epoch);
  assert.equal(S.parse(JSON.stringify(doc)).streams[0].jobs.at(-1).due,max);
  doc.epoch=String(epoch+1n);
  assert.throws(()=>S.parse(JSON.stringify(doc)),/uint64/);
});
