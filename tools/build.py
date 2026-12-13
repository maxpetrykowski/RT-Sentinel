"""Offline, dependency-free host build for Windows."""
from pathlib import Path
from base64 import b64encode
from hashlib import sha256
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'out'
HOST = ROOT / 'host'

def read(path):
    return path.read_text(encoding='utf-8-sig').rstrip()

def render(test=False):
    code = '\n'.join(read(HOST / f) for f in ['application.js', 'engine.js', 'file.js', 'details.js', 'replay.js', 'pair.js', 'examples.js', 'workspace.js', 'ui.js'])
    if test:
        # Bound runaway test pages even if the original launcher process exits first.
        code = ("setTimeout(()=>window.close(),"+('70000' if test=='profile' else '20000')+");\n")+code
        if test=='profile':
            code += '\n' + read(ROOT/'tests/full.js')
        code += '\n' + read(ROOT / 'tests' / ('profile.js' if test=='profile' else 'display.js' if test=='display' else 'browser.js'))
    assert '</script' not in code.lower()
    csp = "'sha256-" + b64encode(sha256(code.encode()).digest()).decode() + "'"
    page = read(HOST/'shell.html').replace('@@STYLE@@', read(HOST/'studio.css')+'\n'+read(HOST/'workspace.css'))
    return page.replace('@@CSP@@', csp).replace('@@CODE@@', code).encode()

if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    (OUT/'studio.html').write_bytes(render())
    compiler = Path(os.environ['SystemRoot'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    subprocess.run([str(compiler),'/nologo','/target:winexe','/optimize+','/platform:x64',
                    '/reference:System.Windows.Forms.dll',r'/out:out\OfflineQA.exe',
                    r'/resource:out\studio.html,studio',r'host\Launcher.cs'],cwd=ROOT,check=True)

    import shutil
    resources=['studio.html','pair.sh']
    shutil.copyfile(ROOT/'target/pair.sh',OUT/'pair.sh')
    for folder, names in [('tools',['frames','desk','identity','receiver','live','local']), ('host',['application','engine','examples'])]:
        (OUT/folder).mkdir(exist_ok=True)
        for name in names:
            p=folder+'/'+name+'.js'
            shutil.copyfile(ROOT/p,OUT/p)
            resources.append(p)
    manifest=''.join(sha256((OUT/name).read_bytes()).hexdigest().upper()+' '+name+'\n' for name in resources)
    (OUT/'payload.txt').write_bytes(manifest.encode('ascii'))
    for qa in [False,True]:
        output='LiveQA' if qa else 'RT-Sentinel'
        subprocess.run([str(compiler),'/nologo','/target:winexe','/optimize+','/platform:x64',
                        '/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll',
                        '/reference:System.Drawing.dll','/out:out\\'+output+'.exe',
                        r'/resource:out\payload.txt,payload',r'host\Runtime.cs',r'host\Live.cs',r'host\Held.cs',r'host\Frame.cs',
                        *(['/define:LIVE_QA',r'host\Checks.cs'] if qa else [])],cwd=ROOT,check=True)
    print('Built private Windows investigation studio and separate QA hosts')
