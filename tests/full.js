function fullCapture(revised=false){
  const epoch=12500000000000000000n;
  const streams=[],events=[];
  for(let i=0;i<32;i++){
    const key='line'+i,qty=i<16?313:312;
    const row=[key,'pipeline',qty,String(i),'800','400',1,1];
    for(let k=0;k<8;k++)row.push(k?'phase'+k:'start','50');
    streams.push(row);
    for(let n=0;n<qty;n++)for(let k=0;k<8;k++){
      const tick=epoch+BigInt(i+n*800+(k+1)*50+(k===7&&!revised?1:0));
      events.push([key,n,k,String(tick)]);
    }
  }
  return JSON.stringify({schema:3,application:'stress',revision:revised?'b':'a',origin:'synthetic',
    environment:'private',run:revised?'two':'one',workload:'all',clock:'CLOCK_MONOTONIC',unit:'ns',
    epoch:String(epoch),resolution:'1',streams,events,written:events.length,dropped:0});
}
if(typeof module!=='undefined')module.exports=fullCapture;
