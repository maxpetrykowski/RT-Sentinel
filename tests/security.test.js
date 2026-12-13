'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Feed}=require('../tools/frames');
const {captureLimits,pinned}=require('../tools/receiver');
const {identity}=require('../tools/identity');
const {endpoint}=require('./channel');
const tls=require('node:tls');
const {duplexPair}=require('node:stream');
const {X509Certificate}=require('node:crypto');
const {setTimeout:pause}=require('node:timers/promises');
const a=identity(),b=identity(),host='127.0.0.1';
const settings={host,peer:host,port:55617,pin:b.pin};
test('explicit positive capture limits, decimal overflow, silence and maximums',()=>{
  assert.deepEqual(captureLimits(5,1),{session:5000,idle:1000});
  assert.equal(captureLimits(600,60).session,600000);
  for(const [d,i] of [[0,0],[4,1],[601,1],[10,0],[10,11],[600,61],[5.5,1],[90,NaN],['5',1]])
    assert.throws(()=>captureLimits(d,i));
});
test('certificate bounds tested before, at and after both validity boundaries',t=>{
  const leaf=new X509Certificate(b.pem),s={getPeerCertificate:()=>({raw:leaf.raw}),
    getProtocol:()=>'TLSv1.3',isSessionReused:()=>false};
  const start=+leaf.validFromDate,end=+leaf.validToDate;
  const now=t.mock.method(Date,'now',()=>start-1);
  for(const [time,ok] of [[start-1,false],[start,true],[end-1,true],[end,false],[end+1,false]]){
    now.mock.mockImplementation(()=>time);assert.equal(pinned(s,b.pin),ok);
  }
  now.mock.mockImplementation(()=>start);
  assert.equal(pinned({...s,isSessionReused:()=>true},b.pin),false);
  assert.equal(pinned(s,a.pin),false);
  assert.throws(()=>endpoint(settings,{...a,until:start+1000},{},{}));
});
function pair(events={},clock={},hooks={}){
  const [r,o]=endpoint(settings,a,events,{idle:900,session:2000,handshake:1000,...clock},{...hooks,isolated:true});
  const c=tls.connect({...o,servername:'sentinel.invalid',ca:a.pem,cert:b.pem,key:b.key,minVersion:'TLSv1.3'});
  c.on('error',()=>{});
  return [c,r];
}
test('a client cannot keep an idle window open by dripping incomplete bytes',async()=>{
  const [c,r]=pair({},{idle:150});
  const t=setInterval(()=>c.write('1'),20);
  try{const x=await r.result;assert.equal(x.status,'idle_timeout');assert(x.partialBytes>0&&x.elapsed<600)}
  finally{clearInterval(t);c.destroy()}
});
test('bounded contention on isolated streams rejects 24 competing connections',async()=>{
  let rejected=0;
  const [c,r]=pair({},{},{ready:server=>{
    for(let i=0;i<24;i++){
      const [other,raw]=duplexPair();
      Object.defineProperty(raw,'remoteAddress',{value:i%2?host:'127.0.0.2'});
      server.emit('connection',raw);
      if(raw.destroyed)rejected++;
      other.destroy();
    }
  }});
  c.end('X service 0 ETIMEDOUT\n');
  const x=await r.result;c.destroy();assert.equal(rejected,24);assert.equal(x.status,'target_timeout');
});
test('disconnect after a valid job never seals the run',async()=>{
  const [c,r]=pair({row:()=>c.destroy()});
  c.write('J s 0 2 0 10 start 5 2 end 5 9\n');
  const x=await r.result;
  assert.equal(x.rows,1);assert.equal(x.status,'disconnected');assert(!x.run);
});
test('confirmed timeout preserves exact large stamps without inventing a reply',()=>{
  const input='X test 0 ETIMEDOUT MsgSend 60000000 12000000000000000000 12000000000060000001';
  const f=new Feed();f.push(Buffer.from(input+'\n'));
  const x=f.end();
  assert.equal(x.evidence.elapsed,60000001);assert.equal(x.evidence.guard,60000000);assert(!x.run);
  for(const v of [input+' x',input.replace('MsgSend','send'),input.replace(' 60000000 ',' 0 '),
    input.replace('12000000000060000001','2'),input.replace('60000001','60000001.0')]){
    assert.throws(()=>new Feed().push(Buffer.from(v+'\n')));
  }
});
test('an interrupted final or extra byte is never complete',()=>{
  const f=new Feed();
  f.push(Buffer.from('X x 0 ETIMEDOUT\nF'));
  assert.equal(f.end().status,'incomplete');
  assert.throws(()=>f.push(Buffer.from('Z\n')));
});
test('cancel while listening closes exactly once',async()=>{
  const [r,s]=endpoint(settings,a,{},{},{isolated:true});
  r.cancel();r.cancel();assert.equal((await r.result).status,'cancelled');
  s.socket?.destroy();await pause(5);
});

test('a certificate expiring after a real TLS handshake invalidates the stream',async t=>{
  const clock=t.mock.method(Date,'now',Date.now);
  const [c,r]=pair({state:s=>{
    if(s==='authenticated'){
      clock.mock.mockImplementation(()=>+new X509Certificate(b.pem).validToDate);
      c.end('X service 0 ETIMEDOUT\n');
    }
  }});
  try{const x=await r.result;assert.equal(x.status,'expired');assert.equal(x.rows,0);assert(!x.run);}
  finally{c.destroy()}
});
test('first ill-formed authenticated record closes the receiver',async()=>{
  for(const line of ['Z\n','J invalid\n','X stream 0 ETIMEDOUT MsgSend 200 7 6\n','J '+'x'.repeat(1100)]){
    const [c,r]=pair();c.end(line);
    try{const x=await r.result;assert.equal(x.status,'invalid');assert(!x.run);assert.equal(x.rows,0);}
    finally{c.destroy()}
  }
});
