'use strict';
const tls=require('node:tls');
const {listen}=require('../tools/receiver');
const host='127.0.0.1';
const {duplexPair}=require('node:stream');
const streamOnly=process.env.RTS_LOOPBACK!=='1';
function endpoint(config,opts,events,clock,hooks={}){
  if(!streamOnly&&!hooks.isolated)return [listen(config,opts,events,clock),{}];
  const [client,peer]=duplexPair();
  Object.defineProperty(peer,'remoteAddress',{value:host});
  const original=tls.createServer;
  let server;
  try{
    tls.createServer=(...args)=>{
      server=original(...args);
      server.listen=(_,ready)=>{queueMicrotask(ready);return server;};
      for(const k of ['secureConnection','tlsClientError'])server.prependListener(k,(...a)=>{
        Object.defineProperty(a.at(-1),'remoteAddress',{value:host,configurable:true});
      });
      return server;
    };
    const r=listen(config,opts,events,clock);
    queueMicrotask(()=>{server.emit('connection',peer);hooks.ready?.(server,peer)});
    client.on('close',()=>peer.destroy());
    return [r,{socket:client}];
  }finally{tls.createServer=original;}
}
module.exports={endpoint};
