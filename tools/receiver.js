'use strict';
const tls=require('node:tls');
const {X509Certificate,constants}=require('node:crypto');
const {networkInterfaces}=require('node:os');
const {performance}=require('node:perf_hooks');
const {Feed}=require('./frames');

function captureLimits(session=90,idle=8){
  if(!Number.isInteger(session)||session<5||session>600||!Number.isInteger(idle)||
      idle<1||idle>60||idle>session)throw Error('Invalid capture limits');
  return {session:session*1000,idle:idle*1000};
}
function validate(host,peer,port,pin){
  const ok=x=>typeof x==='string'&&/^192\.168\.56\.[1-9][0-9]{0,2}$/.test(x)&&Number(x.split('.')[3])<=254;
  if(!ok(host)||!ok(peer)||host===peer||!Number.isInteger(port)||port<49152||port>65535||
      typeof pin!=='string'||!/^[A-F0-9]{64}$/.test(pin))throw Error('Invalid pairing settings');
  const local=Object.values(networkInterfaces()).flat().find(i=>i.address===host);
  if(!local||local.netmask!=='255.255.255.0')throw Error('Host-only interface unavailable');
}
// TLS CertificateVerify proves possession. No application reader is attached
// until the exact out-of-band leaf and its validity have also been checked.
function credentials(socket,pin){
  const raw=socket.getPeerCertificate()?.raw;
  if(!raw||socket.getProtocol()!=='TLSv1.3'||socket.isSessionReused())return null;
  const leaf=new X509Certificate(raw);
  return leaf.fingerprint256.replaceAll(':','')===pin?leaf:null;
}
function valid(leaf,now){return !!leaf&&leaf.validFromDate.getTime()<=now&&leaf.validToDate.getTime()>now}
function pinned(socket,pin){return valid(credentials(socket,pin),Date.now())}
function listen(settings,identity,events={},testTimers={}){
  const {host,peer,port,pin}=settings;
  const local=host==='127.0.0.1'&&peer===host&&Number.isInteger(port)&&port>=49152&&port<=65535&&
    typeof pin==='string'&&/^[A-F0-9]{64}$/.test(pin);
  if(!local)validate(host,peer,port,pin);
  const limits=captureLimits(settings.session,settings.idle);
  // Only the isolated test endpoint can use subsecond harness timers.
  const clock={...limits,wait:90000,handshake:6000,...local?testTimers:{}};
  const hostLeaf=new X509Certificate(identity.pem);
  if(!valid(hostLeaf,Date.now())||identity.until<=Date.now()+clock.wait+clock.handshake+clock.session)
    throw Error('Renew receiver identity');
  const start=performance.now();
  let done=false,timer,current,peerLeaf,connected=false,finish,last,opened;
  const result=new Promise(resolve=>finish=resolve);
  const feed=new Feed(j=>events.row?.(j));
  const server=tls.createServer({cert:identity.pem,key:identity.key,
    minVersion:'TLSv1.3',maxVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:false,
    handshakeTimeout:clock.handshake,secureOptions:constants.SSL_OP_NO_TICKET});
  server.maxConnections=1;
  function stop(status,details={}){
    if(done)return;
    done=true;clearTimeout(timer);
    if(server.listening)server.close();
    current?.destroy();
    finish({status,rows:feed.jobs,phase:feed.stage,partialBytes:feed.pending,
      elapsed:Math.floor(performance.now()-(opened??start)),...details});
  }
  function arm(ms,fn){
    clearTimeout(timer);timer=setTimeout(fn,Math.max(1,Math.ceil(ms)));
  }
  function withinWindow(){
    const now=performance.now(),wall=Date.now();
    if(done)return false;
    if(!valid(hostLeaf,wall)||!valid(peerLeaf,wall)){stop('expired');return false}
    if(now-opened>=clock.session){stop('session_timeout');return false}
    if(now-last>=clock.idle){stop('idle_timeout');return false}
    return true;
  }
  function schedule(){
    if(!withinWindow())return;
    const now=performance.now();
    arm(Math.min(opened+clock.session-now,last+clock.idle-now,
      peerLeaf.validToDate.getTime()-Date.now(),hostLeaf.validToDate.getTime()-Date.now()),schedule);
  }
  server.on('connection',sock=>{
    if(done||sock.remoteAddress!==peer||current){sock.destroy();return;}
    current=sock;
    if(server.listening)server.close();
    arm(clock.handshake,()=>stop('handshake_timeout'));
    sock.on('close',()=>stop(connected?'disconnected':'untrusted'));
  });
  server.on('tlsClientError',(_,sock)=>{
    if(current&&sock.remoteAddress===peer&&!connected)stop('untrusted');
  });
  server.on('secureConnection',socket=>{
    if(done||!current||connected||socket.remoteAddress!==peer){socket.destroy();return;}
    try{
      peerLeaf=credentials(socket,pin);
      if(!peerLeaf)return stop('untrusted');
      if(!valid(peerLeaf,Date.now())||!valid(hostLeaf,Date.now()))return stop('expired');
    }catch{return stop('untrusted');}
    connected=true;current=socket;
    opened=last=performance.now();
    events.state?.('authenticated');
    schedule();
    socket.on('data',data=>{
      if(!withinWindow())return;
      const n=feed.jobs,stage=feed.stage;
      try{feed.push(data)}catch{stop('invalid');return;}
      // Partial bytes never reset the idle deadline.
      if(feed.jobs!==n||feed.stage!==stage){last=performance.now();schedule()}
    });
    socket.on('error',()=>stop('disconnected'));
    socket.on('end',()=>{
      if(!withinWindow())return;
      const phase=feed.stage,r=feed.end();
      stop(r.status,{...r,phase});
    });
    socket.on('close',()=>stop('disconnected'));
  });
  server.on('error',()=>stop('unavailable'));
  server.listen({host,port,backlog:1,exclusive:true},()=>{
    if(done){server.close();return;}
    arm(clock.wait,()=>stop('waiting_timeout'));
    events.state?.('listening');
  });
  return {result,cancel:()=>stop('cancelled')};
}
module.exports={listen,validate,pinned,captureLimits};
