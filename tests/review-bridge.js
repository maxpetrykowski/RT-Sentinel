'use strict';
// Protocol bridge only. No expected values or arithmetic in this adapter.
const {Desk}=require('../tools/desk');
const {Feed}=require('../tools/frames');
const S=require('../host/engine');
const answer=payload=>process.stdout.write(JSON.stringify(payload,(_,v)=>typeof v==='bigint'?String(v):v)+'\n');
for(const line of require('node:fs').readFileSync(0,'utf8').trim().split('\n')){
  const input=JSON.parse(line);
  if(input.values){answer(S.stats(input.values));continue}
  if(input.timeout){
    const feed=new Feed(),d=new Desk();
    feed.push(Buffer.from(input.timeout+'\n'));
    const x=feed.end();d.finish(x);
    answer([x,d.snapshot().record]);continue;
  }
  const d=new Desk();
  d.load(S.parse(JSON.stringify(input.a)));d.command('pin');
  d.load(S.parse(JSON.stringify(input.b)));d.command('review');
  const frames=d.live.map((j,i)=>{
    d.command('select '+i);
    const f=d.snapshot();
    return {fields:f.fields,record:f.record,plot:f.jobs[i-f.from],title:f.title};
  });
  answer({frames,rate:d.run.rate,pair:d.pair,totals:d.run.streams.map(s=>[s.key,s.rate])});
}
