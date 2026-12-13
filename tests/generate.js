'use strict';
/* Emit a local C translation unit for qcc syntax checking. */
const S=require('../host/engine');
const {exampleApplication,contractSource}=require('../host/examples');
for(const kind of ['tiles','v1']){
  const spec=JSON.parse(exampleApplication(kind)).streams[0];
  const [key,profile,jobs,offset,period,deadline]=spec;
  const stages=spec.slice(8).map((x,i)=>i%2?'='+x:' '+x).join('');
  const header=contractSource(S,{key,profile,count:String(jobs),offset,period,deadline,stages});
  console.log(header.replaceAll('capture_',key+'_'));
  console.log('int init_'+key+'(uint64_t epoch) {return rts3_init(&'+key+'_rec,&'+key+'_spec,epoch,'+key+'_slots,'+jobs+',0,0);}');
}
/* Compile the actual tutorial text against its generated preset as well. */
const fs=require('node:fs');
const tutorial=fs.readFileSync('docs/INTEGRATION.md','utf8').replaceAll('\r','');
const fragment=tutorial.split('```c\n')[1].split('\n```')[0];
const preset=contractSource(S,{key:'tiles',profile:'pipeline',count:'4',offset:'0',
    period:'150000000',deadline:'100000000',stages:'start=20000000 render=50000000 average=30000000'});
console.log(fragment.replace('#include "capture_spec.h"',preset));
