'use strict';
// Offline worker. Only explicitly selected input bytes arrive here. No file paths,
// target configuration, credentials, socket modules or application write operations.
const {Desk}=require('./desk');
const S=require('../host/engine');
const readline=require('node:readline');
const desk=new Desk();
let busy=false,stale=false;
function publish(){
  if(busy){stale=true;return;}
  stale=false;
  busy=!process.stdout.write(JSON.stringify({...desk.snapshot(),busy:false})+'\n');
}
process.stdout.on('drain',()=>{busy=false;if(stale)publish()});
const input=readline.createInterface({input:process.stdin,terminal:false});
input.on('line',line=>{
  try{
    if(line==='clear')desk.reset();
    else if(line==='demo1'||line==='demo2')desk.demo(line==='demo1'?'v1':'v2');
    else if(line.startsWith('open ')){
      if(line.length>5+4*Math.ceil(S.limit/3))throw Error('Too large');
      const bytes=Buffer.from(line.slice(5),'base64');
      if(!bytes.length||bytes.length>S.limit)throw Error('Invalid size');
      const run=S.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      desk.load(run);
    }else if(line.length<=40)desk.command(line);
  }catch(e){
    const msg=desk.snapshot();
    msg.warning=e.message.startsWith('Use the full')||e.message.startsWith('Incomplete capture')?
      e.message:'Invalid UTF-8 file, timestamps or schema. Previous selection retained.';
    process.stdout.write(JSON.stringify(msg)+'\n');return;
  }
  publish();
});
process.stdout.on('error',()=>process.exit(1));
publish();
