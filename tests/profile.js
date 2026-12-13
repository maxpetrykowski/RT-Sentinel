/* Isolated headless browser. Synthetic input only. */
(async()=>{
  workspace.action('lab');
  const verify=(ok,reason)=>{if(!ok)throw Error(reason)};
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const start=performance.now();
  const nativeWorker=window.Worker,oldUrl=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;
  const live=new Set(),urls=new Set();
  let workers=0,exceptions=0;
  window.addEventListener('error',()=>exceptions++);
  window.addEventListener('unhandledrejection',()=>exceptions++);
  window.Worker=class extends nativeWorker{
    constructor(...args){super(...args);workers++;live.add(this)}
    terminate(){live.delete(this);return super.terminate()}
  };
  URL.createObjectURL=(...args)=>{const url=oldUrl(...args);urls.add(url);return url};
  URL.revokeObjectURL=url=>{urls.delete(url);return oldRevoke(url)};
  const rows=[];
  let phase='initial';
  const clean=()=>verify(!importer.active&&!live.size&&!urls.size&&!playing&&!exceptions,'cleanup');
  function capture(n,fixed){
    const m=JSON.parse(S.fixture('Q',fixed));
    const events=[];
    for(let i=0;i<n;i++){
      const job=i%24;
      const shift=BigInt(i-job)*BigInt(m.period);
      const place=e=>[i,e[1],String(BigInt(e[2])+shift)];
      for(let k=0;k<8;k++)events.push(place(m.events[8*job+k]));
    }
    for(let i=0;i<n;i++){
      const job=i%24,shift=BigInt(i-job)*BigInt(m.period);
      events.push([i,'listen',String(BigInt(m.events[192+job][2])+shift)]);
    }
    return new Blob([JSON.stringify({...m,count:n,events,written:events.length})]);
  }
  async function measure(n,baseline,after){
    const now=()=>performance.now();
    const laps=[];
    let last=now();
    const timer=setInterval(()=>{const t=now();laps.push(t-last);last=t;},10);
    try{
      phase='import';
      const t=now();
      await importFile(baseline,false);
      const u=now();
      await importFile(after,true);
      const v=now();
      verify(a.jobs.length===n&&b?.jobs.length===n&&c.recovered===Math.floor((n+3)/6)&&!c.regressed,'counts');
      clean();
      await wait(25);
      const peak=Math.max(...laps);
      const navigate=k=>{const t=now();act('nav'+k);void root.offsetHeight;return now()-t};
      phase='views';
      const plotMs=navigate(1);
      verify(root.querySelectorAll('.column').length<=24&&bins.length<=36,'bounded timeline');
      act('jump'+bins.at(-1).target);
      const tree=root.getElementsByTagName('*').length;
      verify(tree<1500&&cursor>=bins.at(-1).start,'bounded tree');
      const incidentMs=navigate(2),compareMs=navigate(4),reportMs=navigate(5);
      verify(root.innerText.includes('SYNTHETIC')&&root.innerText.includes('After listen'),'report');
      navigate(6);
      phase='recovery';
      await importFile(new Blob(['{"bad":']),false);
      verify(a.jobs.length===n&&b.jobs.length===n&&notice.includes('Import failed'),'stale');
      act('clear');
      await wait(25);
      clean();
      verify(!a&&!b&&!j&&!slots.length&&!bins.length,'clear');
      rows.push({n,bytes:baseline.size,first:u-t,second:v-u,maxGap:peak,plotMs,incidentMs,compareMs,reportMs,tree});
    }finally{clearInterval(timer)}
  }
  let result;
  try{
    act('nav6');
    for(const n of [24,250,1000,5000,10000]){
      const baseline=capture(n,false),after=capture(n,true);
      for(let rep=0;rep<3;rep++)await measure(n,baseline,after);
      if(n===10000){
        phase='worker cancellation';
        const prior=workers;
        const job=importFile(baseline,false);
        for(let i=0;i<100&&!live.size;i++)await wait(1);
        verify(live.size===1&&workers===prior+1,'worker not started');
        act('abort');await job;await wait(50);clean();
        verify(a===null&&notice.includes('cancelled'),'worker cancellation');
      }
      verify(performance.now()-start<55000,'runtime guard');
    }
    phase='schema 3 maximum';
    const bigA=new Blob([fullCapture(false)]),bigB=new Blob([fullCapture(true)]);
    const loadStart=performance.now();
    await importFile(bigA,false);clean();
    verify(appMode&&root.querySelectorAll('.ap-lane').length===32,'all lanes');
    verify(root.querySelectorAll('.ap-bar').length<=32*49&&root.innerText.includes('31 overlapping jobs'),'window bounds');
    await importFile(bigB,true);clean();
    verify(root.innerText.includes('Explicitly review'),'explicit transition');
    workspace.action('approve');
    verify(root.innerText.includes('10000 → 0'),'jobs paired');
    workspace.action('report');
    verify(root.innerText.includes('recovered 10000'),'max report');
    workspace.action('clear');
    const pending=importFile(bigA,false);
    for(let i=0;i<100&&!live.size;i++)await wait(1);
    verify(live.size===1,'application worker');
    workspace.action('abort');await pending;await wait(50);clean();
    verify(root.innerText.includes('cancelled'),'cancel application');
    rows.push({schema:3,n:10000,bytes:bigA.size,elapsedMs:performance.now()-loadStart});
    verify(performance.now()-start<55000,'runtime guard');
    result='PASS '+JSON.stringify({workers,exceptions,retainedWorkers:live.size,urls:urls.size,
      rows,elapsedMs:performance.now()-start});
  }catch(e){result='FAIL '+phase+' '+e.message}
  finally{window.Worker=nativeWorker;URL.createObjectURL=oldUrl;URL.revokeObjectURL=oldRevoke}
  console.info('RTS_QA_RESULT '+result+' END_RTS');
  setTimeout(()=>window.close(),100);
})();
