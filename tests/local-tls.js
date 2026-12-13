'use strict';
// Diagnostic for this application's own synthetic, one-shot localhost TLS sessions.
// No payloads, private material, names or certificate values are printed.
const tls=require('node:tls');
const {identity}=require('../tools/identity');
const {listen,pinned}=require('../tools/receiver');
const {X509Certificate}=require('node:crypto');
const assert=require('node:assert/strict');
const host='127.0.0.1',serverId=identity(),agent=identity();
function code(e){return /^[A-Z0-9_]+$/.test(e?.code)?e.code:'unknown'}
function peer(s,id){
  const raw=s?.getPeerCertificate?.()?.raw;
  if(!raw)return 'absent';
  return new X509Certificate(raw).fingerprint256.replaceAll(':','')===id.pin?'matched':'different';
}
async function test(port,control){
  const log={mode:control?'strict mutual trust control':'production listener',client:'pending',server:'pending'};
  const create=tls.createServer;
  let active,child,timer;
  const flag=new Promise(resolve=>active=resolve);
  // Scope this observer to construction in this test process only.
  tls.createServer=(config,...rest)=>{
    const server=create(control?{...config,ca:agent.pem,rejectUnauthorized:true}:config,...rest);
    server.prependListener('secureConnection',s=>{
      log.server=peer(s,agent);log.pinned=pinned(s,agent.pin);
      log.reused=s.isSessionReused();log.version=s.getProtocol();
    });
    server.prependListener('tlsClientError',(e,s)=>{log.serverError=code(e);log.server=peer(s,agent)});
    server.prependListener('connection',s=>{log.fromExpected=s.remoteAddress===host});
    return server;
  };
  let r;
  try{
    r=listen({host,peer:host,port,pin:agent.pin},serverId,{
      state:s=>{if(s==='listening')active(true);if(s==='authenticated')log.authorized=true},
      row:()=>{log.row=true}
    },{wait:2500,handshake:3500,session:5000});
  }finally{tls.createServer=create}
  if(await Promise.race([flag,r.result.then(()=>false)])){
    child=tls.connect({host,port,cert:agent.pem,key:agent.key,ca:serverId.pem,
      minVersion:'TLSv1.3',maxVersion:'TLSv1.3',servername:'sentinel.invalid',rejectUnauthorized:true,
      checkServerIdentity:(name,cert)=>{
        const error=tls.checkServerIdentity(name,cert);
        if(error)return error;
        return new X509Certificate(cert.raw).fingerprint256.replaceAll(':','')===serverId.pin?undefined:Error('pin');
      }
    });
    // Passive, version-dependent diagnostic before authorization. The diagnostic
    // never supplies trust or writes until the public secureConnect callback.
    child.prependOnceListener('secure',()=>{log.presented=peer(child,serverId)});
    child.on('error',e=>{log.clientError=code(e);log.client=peer(child,serverId)});
    child.on('secureConnect',()=>{
      log.client=peer(child,serverId);log.clientAuthorized=child.authorized;
      if(child.authorized&&log.client==='matched')child.end('X probe 0 ETIMEDOUT\n');
      else child.destroy();
    });
    timer=setTimeout(()=>child.destroy(),6000);
  }
  const x=await r.result;
  await new Promise(done=>setTimeout(done,80));clearTimeout(timer);child?.destroy();
  log.status=x.status;console.log(JSON.stringify(log));
  return x.status==='target_timeout'&&log.authorized&&log.clientAuthorized&&log.pinned;
}
async function main(){
  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED=== '0',false);
  console.log(process.platform,process.version,process.versions.openssl);
  for(const id of [serverId,agent]){
    const cert=new X509Certificate(id.pem);
    assert(cert.checkIssued(cert)&&cert.verify(cert.publicKey));
    assert.equal(cert.checkHost('sentinel.invalid'),'sentinel.invalid');
  }
  console.log('Both locally generated certificates self-verify and match the requested name');
  const results=[];
  for(let i=0;i<4;i++)results.push(await test(59110+i,Boolean(i%2)));
  if(!results.every(Boolean))process.exitCode=1;
}
main().catch(e=>{console.error(code(e));process.exitCode=2});
