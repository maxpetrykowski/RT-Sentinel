'use strict';
// Observation adapter only. The Python caller generates all inputs and expectations.
// A mock wire origin is required by Feed. It never leaves this process or becomes a file.
const S=require('../host/engine');
const {Feed}=require('../tools/frames');
const {Desk}=require('../tools/desk');
const {createInterface}=require('node:readline');
function read(m){return S.parse(JSON.stringify(m))}
function lab(a,b){
  const x=read(a),y=read(b);
  const pair=S.compare(x,y);
  if(!x.complete||!y.complete||pair.reason)throw Error('witness is not admissible');
  return x.jobs.map(j=>({
    spans:j.spans,jitter:j.jitter,carry:j.carry,after:j.afterPrior,intent:j.listen,
    pre:j.beforeListen,post:j.afterListen,ipc:j.ipc,total:j.total,slack:j.slack,work:j.work,
    substitutions:j.spans.map((_,k)=>[
      S.reduction(x,j,k),S.substitute(x,j,k),S.substitute(x,j,k,pair)
    ])
  }));
}
function application({a,b,wire}){
  const x=read(a),y=read(b);
  const approved=x.m.revision+':'+y.m.revision;
  const c=S.compare(x,y,approved);
  if(!x.complete||!y.complete||c.reason)throw Error('witness is not admissible');
  const view=new Desk();
  const provisional=[];
  view.begin();
  const f=new Feed(j=>{
    view.row(j);
    const s=view.snapshot();
    provisional.push([j.key,j.id,s.title,s.timing,s.bounds,s.fields,s.record??null,
      s.misses,s.jobs.find(v=>v.key===j.key&&v.id===j.id),s.analysis]);
  });
  const all=Buffer.from(wire+'F '+JSON.stringify({...a,origin:'qnx'})+'\nZ\n');
  for(let k=0;k<all.length;){
    const n=(k*79+3)%127+1;
    f.push(all.subarray(k,k+n));k+=n;
  }
  const end=f.end();view.finish(end);
  if(end.status!=='complete')throw Error('expected complete feed');
  const final=view.live.map((j,i)=>{
    view.command('select '+i);
    const s=view.snapshot();
    return [j.key,j.id,s.fields,s.record,s.analysis];
  });
  return {provisional,final,rate:x.rate,compared:c,permission:S.compare(x,y).required,
    groups:x.streams.map(s=>[s.key,s.response,s.ipc,s.jobs.map(j=>{
      const e=S.applications.explain(s,j);
      return [j.id,j.carry,j.jitter,j.ipc,j.over,j.slack,j.miss,j.leaders,e.gross,e.offset,
        e.saving,e.remaining,e.crossing,S.applications.overlaps(x,j).map(z=>[z.key,z.id,z.ns]),
        S.applications.report(x,j,y,approved)];
    })])};
}
createInterface({input:process.stdin}).on('line',line=>{
  const r=JSON.parse(line);
  let out;
  if(r.kind==='lab')out=lab(r.a,r.b);
  if(r.kind==='app')out=application(r);
  if(r.kind==='distribution')out=S.stats(r.values);
  if(r.kind==='timeout'){
    const a=read(r.m),z=a.outcome;
    out=[z.observed,z.waitSpan,z.afterDeadline,a.rate,a.response,S.report(a)];
  }
  if(!out)throw Error('missing output');
  process.stdout.write(JSON.stringify(out)+'\n');
});
