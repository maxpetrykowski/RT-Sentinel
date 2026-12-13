'use strict';
// Local anonymous pipe interface for the Windows connection manager.
const {Desk}=require('./desk');
const {identity}=require('./identity');
const {listen,validate}=require('./receiver');
const readline=require('node:readline');
const desk=new Desk();
let limits,pairedPin,hostKey,generation=0,connection=null,dirty=false,blocked=false;
function publish(){
  dirty=true;
  if(blocked)return;
  const msg=desk.snapshot();
  msg.window=limits||'';msg.expires=hostKey?new Date(hostKey.until).toISOString():'';
  msg.busy=Boolean(connection);msg.publicCert=hostKey?.pem||'';msg.thumb=hostKey?.pin||'';
  dirty=false;
  blocked=!process.stdout.write(JSON.stringify(msg)+'\n');
}
process.stdout.on('drain',()=>{blocked=false;if(dirty)publish()});
const tick=setInterval(()=>{if(dirty)publish()},125);
function clear(){
  generation++;connection?.cancel();connection=null;desk.reset();limits=null;
}
function receive(line){
  const [,host,peer,number,pin,secs,silence]=line.split(' ');
  const port=Number(number);
  if(!hostKey||!/^[0-9]{5}$/.test(number)||line.split(' ').length!==7||!(/^[1-9][0-9]{0,2}$/.test(secs)&&/^[1-9][0-9]?$/.test(silence)))throw Error();
  validate(host,peer,port,pin);
  if(pairedPin&&pairedPin!==pin)throw Error('Different guest');
  const g=++generation;
  desk.begin();
  limits=secs+' s capture  /  '+silence+' s idle';
  connection=listen({host,peer,port,pin,session:+secs,idle:+silence},hostKey,{
    state:value=>{if(g===generation){if(value==='authenticated')pairedPin=pin;desk.state=value;publish()}},
    row:job=>{if(g===generation){desk.row(job);dirty=true}}
  });
  connection.result.then(r=>{
    if(g!==generation)return;
    connection=null;desk.finish(r);publish();
  });
}
const input=readline.createInterface({input:process.stdin,terminal:false});
input.on('line',line=>{
  try{
    if(line.length>180)return;
    if(line==='cancel')connection?.cancel();
    else if(line==='clear')clear();
    else if(line==='renew'&&!connection){clear();pairedPin=null;hostKey=null;hostKey=identity();}
    else if(line.startsWith('arm ')&&!connection)receive(line);

    else desk.command(line);
  }catch(e){desk.begin('settings_error');desk.detail=e.message==='Different guest'?'A different guest requires a new identity.':e.message==='Renew receiver identity'?'Renew the receiver identity for this window.':'Check adapter, identity and bounds. No listening socket was opened.'}
  publish();
});
input.on('close',()=>{clear();clearInterval(tick)});
process.stdout.on('error',()=>process.exit(1));
process.on('uncaughtException',()=>process.exit(2));
publish();
