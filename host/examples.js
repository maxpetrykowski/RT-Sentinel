/* Deterministic contract examples. Never replayed as measured observations. */
function exampleApplication(kind='v1'){
  const tile=kind==='tiles';
  if(!tile&&kind!=='v1'&&kind!=='v2')throw Error('Unknown application example.');
  const ns=x=>String(1000000*x);
  const track=(key,p,d,b)=>[key,'ipc',6,'0',ns(p),ns(d),0,0,
    ...['start','prepare','request','service','hold','return'].flatMap((n,i)=>[n,ns(b[i])])];
  const streams=tile?[['tiles','pipeline',4,'0',ns(150),ns(100),0,0,
    'start',ns(20),'render',ns(50),'average',ns(30)]]:
    [track('left',400,150,[25,55,15,25,15,15]),track('right',500,180,[35,65,20,25,15,20])];
  const events=[],epoch=13000000000000000000n;
  for(const [key,,count,,period] of streams){
    for(let id=0;id<count;id++){
      let at=epoch+BigInt(id)*BigInt(period);
      const delay=kind==='v1'&&key==='left'&&id===1;
      const spans=tile?[2,28+id,10]:[2,delay?198:33,2,6+id,1,3];
      spans.forEach((value,i)=>{at+=BigInt(ns(value));events.push([key,id,i,String(at)])});
    }
  }
  return JSON.stringify({schema:3,application:tile?'thumbnail':'audio-index',origin:'synthetic',
    revision:tile?'v1':kind,run:'example-'+kind,workload:tile?'tiles256':'preview64',
    environment:'illustration',epoch:String(epoch),resolution:'1',clock:'CLOCK_MONOTONIC',
    unit:'ns',streams,events,written:events.length,dropped:0});
}
function contractSource(analyzer,values){
  const {key,count,period,deadline,offset,profile,stages}=values;
  if(!/^[1-9][0-9]{0,4}$/.test(count))throw Error('Choose 1 to 10,000 jobs.');
  const phases=stages.trim().split(/\s+/).map(x=>{
    const pair=x.split('=');
    if(pair.length!==2)throw Error('Provide name=ns for every interval.');
    return pair;
  });
  const row=[key,profile,Number(count),offset,period,deadline,0,0,...phases.flat()];
  analyzer.applications.contract(row,0n);
  return ['#include "rts3.h"','static const rts3_contract capture_spec = {',
    '    "'+key+'", "'+profile+'", '+count+', UINT64_C('+offset+'),',
    '    UINT64_C('+period+'), UINT64_C('+deadline+'), '+phases.length+', {',
    phases.map(([name,n])=>'        {"'+name+'", UINT64_C('+n+')}').join(',\n'),
    '    }','};','static rts3_job capture_slots['+count+'];','static rts3_recorder capture_rec;',''].join('\n');
}
if(typeof module!=='undefined')module.exports={exampleApplication,contractSource};
