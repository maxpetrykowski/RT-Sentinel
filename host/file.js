/* The worker contains only our fixed analyzer and decoder. File bytes are data. */
function decodeInput(buffer, analyzer) {
  const source=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
  return analyzer.parse(source);
}
function runDecoder(){
  self.onmessage=({data})=>{
    try{
      const analyzer=createAnalyzer(makeApplications);
      self.postMessage({ok:true,run:decodeInput(data,analyzer)});
    }catch(err){
      self.postMessage({ok:false,reason:err.message});
    }
  };
}
function makeImportController(){
  let active=null,serial=0;
  const canceled=()=>new DOMException('File selection changed.','AbortError');
  function stop(){
    serial++;
    if(active){
      const previous=active;
      active=null;
      previous.abort();
    }
  }
  async function start(file){
    stop();
    const id=serial;
    try{
      if(!Number.isSafeInteger(file.size)||file.size>S.limit||!file.size)throw Error('Choose a nonempty UTF-8 capture up to 5 MiB.');
      const buffer=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        active={abort:()=>{reader.abort();reject(canceled());}};
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(Error('File could not be read.'));
        reader.onabort=()=>reject(canceled());
        reader.readAsArrayBuffer(file);
      });
      if(id!==serial)throw canceled();
      if(buffer.byteLength!==file.size)throw Error('File changed during import.');
      if(file.size<128*1024 || typeof Worker==='undefined')return decodeInput(buffer,S);
      const code=[makeApplications.toString(),createAnalyzer.toString(),decodeInput.toString(),'('+runDecoder.toString()+')();'].join('\n');
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      let worker;
      try{
        worker=new Worker(url);
        return await new Promise((resolve,reject)=>{
          active={abort:()=>reject(canceled())};
          worker.onmessage=e=>e.data.ok?resolve(e.data.run):reject(Error(e.data.reason));
          worker.onerror=e=>{e.preventDefault();reject(Error('Background reader failed. Try a smaller file or a supported browser.'));};
          worker.onmessageerror=()=>reject(Error('Could not decode the reader result.'));
          worker.postMessage(buffer,[buffer]);
        });
      }finally{
        worker?.terminate();
        URL.revokeObjectURL(url);
      }
    }finally{
      if(id===serial)active=null;
    }
  }
  return {start,stop,get active(){return active!==null;}};
}
