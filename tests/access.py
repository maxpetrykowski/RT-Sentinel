"""Exercise native controls and inspect WinForms accessibility peers on synthetic inputs only."""
import os, subprocess, shutil, sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
from tempfile import TemporaryDirectory
root=Path(__file__).resolve().parents[1]
out=root/'out'
node=shutil.which('node.exe')
if not node:raise SystemExit('Node.js 24 x64 required on PATH')
fx=Path(os.environ['SystemRoot'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
generator=r"""
const fs=require('node:fs');
const {Desk}=require('./tools/desk');
const {Feed}=require('./tools/frames');
const row='J batch 0 2 100 10 start 4 100 done 6 101\n';
function create(n,wire){
  const d=new Desk(),f=new Feed(j=>d.row(j));
  f.push(Buffer.from(wire));
  d.finish({...f.end(),phase:'rows',partialBytes:2,elapsed:90});
  fs.writeFileSync(process.argv[1]+'/'+n+'.json',JSON.stringify(d.snapshot()));
}
create('abrupt',row+'J ');
create('conflict',row+'X batch 1 ETIMEDOUT MsgSend 1 109 110\n');
create('guard',row+'X batch 1 ETIMEDOUT MsgSend 1 110 111\n');
create('zero','X batch 0 ETIMEDOUT MsgSend 1 1 2\n');
fs.writeFileSync(process.argv[1]+'/stress.json',require('./tests/full')());
"""
with TemporaryDirectory(dir=out) as tmp:
    path=Path(tmp)
    for row in (out/'payload.txt').read_text().splitlines():
        dest=path/row[65:]
        dest.parent.mkdir(exist_ok=True)
        shutil.copyfile(out/row[65:],dest)
    exe=path/'AccessTest.exe'
    subprocess.run([fx,'/nologo','/target:winexe','/optimize+','/platform:x64','/define:LIVE_QA',
        '/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll',
        '/reference:System.Drawing.dll','/reference:Accessibility.dll','/out:'+str(exe),
        r'/resource:out\payload.txt,payload',r'host\Runtime.cs',r'host\Live.cs',r'host\Held.cs',r'host\Frame.cs',r'tests\Access.cs'],cwd=root,check=True)
    subprocess.run([node,'-e',generator,str(path)],cwd=root,check=True)
    startup=subprocess.STARTUPINFO()
    startup.dwFlags|=subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow=subprocess.SW_HIDE
    try:
        run=subprocess.run([exe,'--controls'],cwd=path,timeout=95,env={**os.environ,'RTS_NODE':node},startupinfo=startup)
    finally:
        log=path/'access.log'
        result=log.read_text(encoding='utf-8-sig') if log.exists() else ''
        print(result)
    if run.returncode!=0 or 'exit=0' not in result:raise SystemExit('Control test failed')
    print('PASS synthetic native controls and accessibility peer review')
