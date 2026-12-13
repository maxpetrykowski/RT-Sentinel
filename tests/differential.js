'use strict';
// Private diagnostic. Only the generated test certificates are supplied to TLS.
// The read-only CA query is for offline signature classification, never for trust.
const tls=require('node:tls'), assert=require('node:assert/strict');
const {X509Certificate}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const {identity}=require('../tools/identity');
const {endpoint}=require('./channel');
const host='127.0.0.1',serverName='sentinel.invalid';
const roots=kind=>tls.getCACertificates(kind).flatMap(raw=>{
  try{return [new X509Certificate(raw)]}catch{return []}
});
const system=roots('system'),bundled=roots('bundled');
function signedBy(peer,certs){
  return certs.some(c=>{
    try{return c.ca&&peer.checkIssued(c)&&peer.verify(c.publicKey)}
    catch{return false}
  });
}
const signers=new Set();
function issuerClass(leaf){
  // Never print a name, certificate, account, serial, fingerprint, or path.
  if(/inspection|proxy|filter|intercept|web shield|antivirus|internet security|local ca|firewall|protection/i.test(leaf.issuer))return 'inspection-related text (unverified)';
  if(/sentinel\.invalid/i.test(leaf.issuer))return 'expected host name';
  return 'other';
}
function observe(leaf,original){
  if(!leaf)return {visible:false};
  const out={visible:true,leafMatches:original.raw.equals(leaf.raw),
    keyMatches:original.publicKey.equals(leaf.publicKey),
    requestedNameMatch:leaf.checkHost(serverName)===serverName,
    expectedSigner:leaf.verify(original.publicKey),
    selfSigned:leaf.verify(leaf.publicKey)&&leaf.checkIssued(leaf),
    issuerClass:issuerClass(leaf),
    systemHasIssuerName:system.some(c=>c.subject===leaf.issuer),
    systemKeyVerifies:system.some(c=>{try{return leaf.verify(c.publicKey)}catch{return false}}),
    directSystemSignature:signedBy(leaf,system),
    directBundledSignature:signedBy(leaf,bundled)};
  if(!out.leafMatches)signers.add(leaf.issuer);
  return out;
}
async function trial(tcp,n,server,client){
  const ref=new X509Certificate(server.pem);
  const info={transport:tcp?'loopback':'memory',pair:n,accepted:false,applicationWrites:0,rows:0};
  let ready;
  const listening=new Promise(resolve=>ready=resolve);
  const [r,opt]=endpoint({host,peer:host,port:57962+n,pin:client.pin},server,{
    state:t=>{if(t==='listening')ready(true);if(t==='authenticated')info.accepted=true},
    row:()=>info.rows++
  },{wait:3500,session:6000,handshake:4500},{isolated:!tcp});
  assert.equal(!!opt.socket,!tcp);
  assert(await Promise.race([listening,r.result.then(()=>false)]));
  const c=tls.connect({host,port:57962+n,...opt,servername:serverName,cert:client.pem,key:client.key,
    ca:server.pem, minVersion:'TLSv1.3',maxVersion:'TLSv1.3', rejectUnauthorized:true,
    checkServerIdentity:(name,leaf)=>tls.checkServerIdentity(name,leaf)||(ref.raw.equals(leaf.raw)?undefined:new Error('Unexpected local identity'))});
  // Node-version-specific passive observation. Never authorize the peer here.
  c.prependOnceListener('secure',()=>{info.observed=observe(c.getPeerX509Certificate(),ref)});
  c.on('error',e=>{info.error=/^[A-Z_0-9]+$/.test(e.code)?e.code:'local_error'});
  c.on('secureConnect',()=>{
    info.clientConfirmed=!!c.authorized&&c.getPeerX509Certificate()?.raw.equals(ref.raw);
    if(info.clientConfirmed){info.applicationWrites++;c.end('X control 0 ETIMEDOUT\n')}
    else c.destroy();
  });
  const result=await r.result;await sleep(50);c.destroy();
  info.status=result.status;
  console.log(JSON.stringify(info));
  assert.equal(info.rows,0);
  if(info.observed?.leafMatches===false){
    assert.equal(info.applicationWrites,0);assert(!info.accepted);
    assert.equal(result.status,'untrusted');
  }
  return info.accepted&&info.clientConfirmed&&info.observed?.leafMatches&&result.status==='target_timeout';
}
async function main(){
  assert(process.env.RTS_LOOPBACK==='1'&&process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0');
  console.log(process.platform,process.version,process.versions.openssl);
  let memory=0,tcp=0;
  for(let n=0;n<3;n++){
    const s=identity(),c=identity();
    if(await trial(false,n,s,c))memory++;
    if(await trial(true,n,s,c))tcp++;
  }
  console.log(JSON.stringify({memory,tcp,replacementIssuerCount:signers.size}));
  assert.equal(memory,3);
  assert.equal(tcp,3);
}
main().catch(e=>{console.error('FAIL',e.name,e.code||'');process.exitCode=1});
