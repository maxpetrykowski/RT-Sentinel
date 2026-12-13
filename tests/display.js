(async()=>{
  const errors=[],notes=[];let n=0;
  const check=(v,name)=>{n++;if(!v)errors.push(name)};
  const ap=k=>{const el=root.querySelector('[data-app="'+k+'"]');if(!el)throw Error('absent '+k);el.click()};
  const has=t=>root.innerText.includes(t);
  const focus=label=>check(root.contains(document.activeElement),label+' focus');
  const fit=name=>{
    const d=document.documentElement;
    check(d.scrollWidth<=innerWidth+1,name+' page overflow '+d.scrollWidth);
    for(const block of root.querySelectorAll('.scroll')){
      if(block.scrollWidth>block.clientWidth+1){
        check(block.tabIndex===0&&block.hasAttribute('aria-label'),name+' labelled scroll');
      }
    }
  };
  const report=async action=>{
    let captured;
    const old=URL.createObjectURL,oldClick=HTMLAnchorElement.prototype.click;
    try{
      URL.createObjectURL=blob=>{captured=blob;return 'blob:local-capture'};
      HTMLAnchorElement.prototype.click=function(){check(this.download.length>0,'named export')};
      ap(action);return await captured.text();
    }finally{URL.createObjectURL=old;HTMLAnchorElement.prototype.click=oldClick}
  };
  try{
    const q=new URLSearchParams(location.search);
    notes.push(innerWidth+'x'+innerHeight);
    if(q.has('contrast')){
      check(matchMedia('(forced-colors:active)').matches,'forced colors');
      check(matchMedia('(prefers-reduced-motion:reduce)').matches,'reduced motion');
    }
    check(pct(1/10000)==='0.01%','one in ten thousand');
    check(pct(9999/10000)==='99.99%','one below ten thousand');
    check(pct(null)==='—','absent rate');
    check(time(1000.5)==='0.0010005 ms','half nanosecond median');
    check(time(3599999999999)==='3599999.999999 ms','long precision');
    fit('home');ap('contract');fit('contract');
    ap('native');ap('generate');
    const code=await report('download');check(code.includes('capture_slots[6]')&&code.includes('UINT64_C(55000000)'),'C preset download');
    const key=root.querySelector('[data-conf="key"]');
    key.value='editable';key.dispatchEvent(new Event('input',{bubbles:true}));
    check(!root.querySelector('#snippet,[data-app="download"]'),'discard old initializer');
    ap('audio');fit('audio');ap('pair');fit('pair');ap('approve');fit('compared');focus('compare');
    check(has('1 → 0')&&has('−165 ms')||has('1 → 0')&&has('-165 ms'),'comparison numbers');
    const before=await report('export');check(JSON.parse(before).revision==='v1','declared baseline');
    ap('report');
    const txt=await report('save');
    check(txt===root.querySelector('#appReport').textContent,'report bytes');
    check(txt.includes('Reviewed pair v1:v2')&&txt.includes('Selected response change -165000000'),'paired evidence');
    ap('pair');ap('remove');focus('remove');
    await importFile(new Blob([before]),false);focus('load');
    check(has('213 ms')&&has('198 ms')&&has('13 ms')&&has('+143 ms'),'round trip');
    await importFile(new Blob(['{bad']),false);
    check(has('Previous selection retained')&&has('213 ms'),'bad file persistent');focus('malformed');
    for(const t of [0,10,24,48,80]){
      const v=JSON.parse(exampleApplication('tiles'));
      v.streams=[['test','pipeline',1,'0','40','24',0,0,'start','18','end','6']];
      v.events=[0,1].map(i=>['test',0,i,String(BigInt(v.epoch)+BigInt(t))]);v.written=2;
      await importFile(new Blob([JSON.stringify(v)]),false);
      ap('zoom');
      const sel=root.querySelector('.ap-bar.active');
      check(root.querySelector('.ap-lane small')?.innerText==='1','point count '+t);
      const track=root.querySelector('.ap-track').getBoundingClientRect(),r=sel?.getBoundingClientRect();
      check(sel&&r.left>=track.left-1&&r.right<=track.right+1&&r.width>=2,'visible selected point '+t);
      check(sel?.getAttribute('aria-pressed')==='true','pressed point '+t);
      check(sel?.getAttribute('aria-label')?.includes(t>24?'late':'met'),'point verdict '+t);
      check(has('0 overlapping jobs'),'zero-width no overlap '+t);
    }
    ap('lab');focus('switch to lab');
    for(let i=0;i<8;i++){
      document.dispatchEvent(new KeyboardEvent('keydown',{altKey:true,key:String(i+1)}));fit('lab '+i);
      check(view===i,'lab nav '+i);
    }
    document.querySelector('[data-do=nav0]').click();
    const bar=root.querySelector('.chart g[role=button]');
    bar.focus();bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    check(view===2&&j.id===0,'chart keyboard');
  }catch(e){errors.push('error '+e.message)}
  console.info('RTS_QA_RESULT '+(errors.length?'FAIL ':'PASS ')+n+' '+notes.join(' ')+' '+errors.join(' / ')+' END_RTS');
  setTimeout(()=>parent.close(),90);
})();
