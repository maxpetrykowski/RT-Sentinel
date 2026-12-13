#!/usr/bin/env node
'use strict';
/* Local only. stdout is the requested report or synthetic input. No file writes. */
const fs=require('node:fs');
const S=require('../host/engine');
const {exampleApplication}=require('../host/examples');
const help=[
  'RT Sentinel · local capture analysis',
  '  node tools/sentinel.js example v1|v2|tiles',
  '  node tools/sentinel.js example A|B|C|D|E|Q|T [--fixed]',
  '  node tools/sentinel.js analyze before.json [--after correction.json] [--id N] [--json]',
  '  node tools/sentinel.js check before.json [--after correction.json] [--json]',
  '    [--max-misses N] [--max-new N] [--max-response-ns N] [--max-p95-ns N]',
  '  For schema 3 add --stream KEY [--id N] and --allow-revision OLD:NEW for reviewed changes.',
  '  The job selector changes report detail only. Policies always evaluate all streams.',
  'Check evaluates the correction if provided. Defaults to zero misses and zero new misses.',
  'Exit 0 success, 1 policy violation, 2 invalid/incomplete input, 3 comparison or statistic unavailable.',
  'Private output. Keep captures and reports out of public CI logs.'
].join('\n');

class Failure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
function need(test,message,code=2){if(!test)throw new Failure(code,message);}
function capture(file){
  // Reject explicit UNC, device and stream syntax before any file access.
  // A mapped drive or a link in an ancestor still needs operator verification.
  const path=file.replaceAll('\\','/');
  const local=path.replace(/^[A-Za-z]:\//,'/');
  need(!path.startsWith('//')&&!local.includes(':')&&!/[\x00-\x1f]/.test(path)&&
    !local.split('/').some(part=>/^(?:CON|NUL|AUX|PRN|COM[0-9]|LPT[0-9])(?:[. ]|$)/i.test(part)),
    'Select a local file path without network or device syntax.');
  let fd,bytes;
  try{
    const info=fs.lstatSync(file);
    need(info.isFile() && info.size<=S.limit,'Expected a regular local file up to 5 MiB.');
    fd=fs.openSync(file,'r');
    const before=fs.fstatSync(fd);
    need(before.isFile() && before.size===info.size&&before.dev===info.dev&&before.ino===info.ino&&
      before.mtimeMs===info.mtimeMs,'Capture changed before read.');
    bytes=Buffer.alloc(before.size);
    let offset=0;
    while(offset<bytes.length){
      const n=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
      need(n>0,'Truncated capture.');
      offset+=n;
    }
    const after=fs.fstatSync(fd);
    need(after.size===before.size && after.mtimeMs===before.mtimeMs,'Capture changed during read.');
  }catch(e){
    if(e instanceof Failure)throw e;
    throw new Failure(2,'Cannot read a local capture.');
  }finally{if(fd!==undefined)fs.closeSync(fd);}
  try{return S.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
  catch{throw new Failure(2,'Invalid file encoding, schema or evidence. Inspect locally in Data sources.');}
}
function options(command,rest){
  const accepted=command==='example'?['--fixed']:['--after','--json','--id','--stream','--allow-revision'];
  if(command==='check')accepted.push('--max-new','--max-misses','--max-response-ns','--max-p95-ns');
  const opts={};
  for(let i=0;i<rest.length;i++){
    const key=rest[i];
    need(accepted.includes(key)&&!(key in opts),'Unknown or repeated flag. Use --help.');
    if(key==='--json'||key==='--fixed'){opts[key]=true; continue;}
    const val=rest[++i];
    need(val&&!val.startsWith('--'),'Flag requires a value.');
    if(['--after','--stream','--allow-revision'].includes(key)){opts[key]=val;continue;}
    need(/^(0|[1-9][0-9]{0,15})$/.test(val)&&Number.isSafeInteger(Number(val)),'Expected an unsigned safe integer.');
    opts[key]=Number(val);
  }
  need(!('--max-new' in opts)||opts['--after'],'--max-new requires --after.');
  need(!opts['--allow-revision']||opts['--after'],'A revision permit needs --after.');
  return opts;
}
function summary(a){
  return {origin:a.m.origin,revision:a.m.revision,scenario:a.m.scenario,pair:a.m.pair,
    unit:'ns',clock:a.m.clock,task:a.m.task,environment:a.m.environment,
    deadline:a.deadline,budget:a.budget,period:a.period,planned:a.m.count,valid:a.jobs.length,
    excluded:a.invalid.length,dropped:a.m.dropped,complete:a.complete,issues:a.issues,
    misses:a.jobs.length?a.misses.length:null,missRate:a.rate,timeout:a.outcome?.code??null,
    response:a.response,ipc:a.ipc,worstId:a.worst?.id??null};
}
function inspect(a,j){
  if(!j)return null;
  return {id:j.id,late:j.miss,response:j.total,slack:j.slack,overrun:j.over,ipc:j.ipc,
    jitter:j.jitter,carry:j.carry,intervalNames:S.phases,elapsed:j.spans,
    excess:j.excess,leaders:j.leaders.map(i=>S.phases[i]),evidence:S.evidence(j),
    uncertainty:j.note,next:j.next,
    isolatedReductions:j.miss?S.phases.map((_,i)=>S.reduction(a,j,i)):null};
}
function streamInfo(s){
  return {key:s.key,profile:s.profile,period:s.period,deadline:s.deadline,offset:s.offset,
    phaseNames:s.names,budget:s.budget,policy:s.policy,priority:s.priority,
    valid:s.jobs.length,planned:s.count,misses:s.jobs.length?s.misses:null,missRate:s.rate,
    response:s.response,ipc:s.ipc,invalid:s.invalid};
}
function appInfo(a){
  const m=a.m;
  return {schema:3,application:m.application,origin:m.origin,run:m.run,revision:m.revision,
    environment:m.environment,workload:m.workload,unit:m.unit,clock:m.clock,resolution:m.resolution,
    written:m.written,dropped:m.dropped,complete:a.complete,issues:a.issues,planned:a.planned,
    valid:a.valid,misses:a.valid?a.misses:null,missRate:a.rate,streams:a.streams.map(streamInfo)};
}
function applicationCommand(command,opts,a,b){
  const permit=opts['--allow-revision'];
  const chosen=opts['--stream'];
  if(chosen!==undefined)need(a.streams.some(s=>s.key===chosen),'Unknown stream.');
  need(!('--id' in opts)||chosen!==undefined||a.streams.length===1,'Select a stream before using --id.');
  let selected=null,stream;
  for(const s of a.streams){
    if(chosen!==undefined&&s.key!==chosen)continue;
    for(const j of s.jobs){
      if('--id' in opts&&j.id!==opts['--id'])continue;
      if(!selected||j.over>selected.over||j.over===selected.over&&j.total>selected.total){
        selected=j;stream=s;
      }
    }
  }
  need(!('--id' in opts)||selected,'No valid job with that ID.');
  const detail=selected?{...selected,t:selected.t.map(String),release:String(selected.release),
    due:String(selected.due),finish:String(selected.finish),phaseNames:stream.names,
    evidence:S.applications.explain(stream,selected)}:null;
  const out={version:2,command,private:true,baseline:appInfo(a),after:b?appInfo(b):null,
    selected:detail,comparison:null,failures:[],policy:null};
  const report=()=>S.applications.report(a,selected,b,permit);
  if(!a.complete||b&&!b.complete){
    out.failures.push('Incomplete capture. No policy decision.');
    return result(2,out,opts,report());
  }
  if(b){
    const p=S.compare(a,b,permit);
    need(!p.reason,p.reason,3);
    const matched=p.streams.find(s=>s.key===stream.key);
    out.comparison={transition:p.transition,recovered:p.recovered,newMisses:p.regressed,
      percentagePoints:p.percentagePoints,selectedChange:matched.rows[selected.id],
      streams:p.streams.map(({key,recovered,newMissIds})=>({key,recovered,newMissIds}))};
  }
  if(command==='check'){
    const run=b||a;
    const p=out.policy={scope:'all streams',evaluated:b?'after':'baseline',
      maxMisses:opts['--max-misses']??0,maxNew:b?opts['--max-new']??0:null,
      maxResponseNs:opts['--max-response-ns']??null,maxP95Ns:opts['--max-p95-ns']??null};
    if(run.misses>p.maxMisses)out.failures.push('Miss count exceeds policy.');
    if(b&&out.comparison.newMisses>p.maxNew)out.failures.push('New misses exceed policy.');
    for(const s of run.streams){
      if(p.maxResponseNs!==null&&s.response.max>p.maxResponseNs)out.failures.push(s.key+' exceeds response limit.');
      if(p.maxP95Ns!==null){
        need(s.response.p95!==null,'p95 needs 20 completed jobs per stream.',3);
        if(s.response.p95>p.maxP95Ns)out.failures.push(s.key+' exceeds p95 limit.');
      }
    }
  }
  return result(out.failures.length?1:0,out,opts,report());
}
function main([command,file,...rest]){
  if(command==='--help'||command==='help')return {code:0,text:help};
  need(['example','analyze','check'].includes(command)&&file,'Use --help for commands.');
  const opts=options(command,rest);
  if(command==='example'){
    if(['v1','v2','tiles'].includes(file)&&!opts['--fixed'])return {code:0,text:exampleApplication(file)};
    need(/^[A-EQT]$/.test(file)&&!(file==='T'&&opts['--fixed']),'Unknown scenario or unsupported correction.');
    return {code:0,text:S.fixture(file,!!opts['--fixed'])};
  }
  const a=capture(file),b=opts['--after']?capture(opts['--after']):null;
  need(!b||Boolean(a.schema===3)===Boolean(b.schema===3),'Cannot mix application and laboratory formats.',3);
  if(a.schema===3)return applicationCommand(command,opts,a,b);
  need(!opts['--stream']&&!opts['--allow-revision'],'Application flags require schema 3.');
  const selected='--id' in opts?a.jobs.find(j=>j.id===opts['--id']):a.worst;
  need(!('--id' in opts)||selected,'No complete request with that ID.');
  const out={version:1,command,baseline:summary(a),selected:inspect(a,selected),
    after:b?summary(b):null,comparison:null,policy:null,failures:[],private:true};
  if(!a.complete||(b&&!b.complete)){
    out.failures.push('Incomplete capture. No policy decision.');
    return result(2,out,opts,S.report(a,selected,b));
  }
  if(b){
    const pair=S.compare(a,b);
    need(!pair.reason,pair.reason,3);
    const row=pair.rows[selected.id];
    out.comparison={recovered:pair.recovered,newMisses:pair.regressed,percentagePoints:pair.rateDelta,
      newMissIds:pair.rows.filter(x=>x.regressed).map(x=>x.id),
      selectedDelta:row.delta,selectedChanges:row.changes,selectedAfter:inspect(b,row.other)};
  }
  if(command==='check'){
    const x=b||a;
    out.policy={evaluated:b?'after':'baseline',maxMisses:opts['--max-misses']??0,
      maxNew:b?opts['--max-new']??0:null,maxResponseNs:opts['--max-response-ns']??null,
      maxP95Ns:opts['--max-p95-ns']??null};
    const p=out.policy;
    if(x.outcome)out.failures.push('Transport timeout. No completed response.');
    else{
      if(p.maxP95Ns!==null)need(x.response.p95!==null,'p95 needs at least 20 completed requests.',3);
      if(x.misses.length>p.maxMisses)out.failures.push('Miss count exceeds policy.');
      if(b&&out.comparison.newMisses>p.maxNew)out.failures.push('New miss count exceeds policy.');
      if(p.maxResponseNs!==null&&x.response.max>p.maxResponseNs)out.failures.push('Maximum response exceeds policy.');
      if(p.maxP95Ns!==null&&x.response.p95>p.maxP95Ns)out.failures.push('p95 exceeds policy.');
    }
  }
  return result(out.failures.length?1:0,out,opts,S.report(a,selected,b));
}
function result(code,out,opts,report){
  const suffix=out.policy?'\nPolicy '+JSON.stringify(out.policy)+'\n'+(code?'FAIL':'PASS'):'';
  const text=opts['--json']?JSON.stringify({...out,exitCode:code}):
    [report+suffix,...out.failures].join('\n');
  return {code,text};
}
if(require.main===module){
  const args=process.argv.slice(2);
  try{
    const {text,code}=main(args);
    process.stdout.write(text+'\n');
    process.exitCode=code;
  }catch(e){
    const code=e instanceof Failure?e.code:2;
    const error=e instanceof Failure?e.message:'Unable to analyze this capture.';
    if(args.includes('--json'))console.log(JSON.stringify({version:1,error,exitCode:code,private:true}));
    else console.error(error);
    process.exitCode=code;
  }
}
module.exports={main,summary,inspect};
