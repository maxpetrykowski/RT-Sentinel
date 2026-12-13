"""Exercise production preflight with copies of the built payload and no listener."""
import os, tempfile, subprocess, shutil
from pathlib import Path
out=Path(__file__).resolve().parents[1]/'out'
node=shutil.which('node.exe')
if not node:raise SystemExit('Node.js 24 x64 required on PATH')
with tempfile.TemporaryDirectory(dir=out) as folder:
    work=Path(folder)
    exe=work/'RT-Sentinel.exe'
    shutil.copyfile(out/exe.name,exe)
    for line in (out/'payload.txt').read_text().splitlines():
        p=line[65:]
        (work/p).parent.mkdir(exist_ok=True)
        shutil.copyfile(out/p,work/p)
    def trial(expected,run=node,option='--verify'):
        result=subprocess.run([str(exe),option],cwd=work,timeout=12,
            env={**os.environ,'RTS_NODE':str(run),'NODE_OPTIONS':'--invalid-test-option'},
            creationflags=subprocess.CREATE_NO_WINDOW)
        if result.returncode!=expected:raise SystemExit('Unexpected preflight status '+str(result.returncode))
    trial(0)
    trial(3,work/'missing/node.exe')
    trial(3,exe)
    trial(3,'node.exe')
    trial(3,'C:node.exe')
    trial(3,'C:\\bad:alternate\\node.exe')
    trial(3,'\\\\invalid.invalid\\share\\node.exe')
    trial(2,option='--qa')
    file=work/'tools/receiver.js'
    file.rename(work/'omitted')
    trial(3)
    file.write_text('changed')
    trial(3)
    shutil.copyfile(out/'tools/receiver.js',file)
    trial(0)
    print('PASS 11 preflight checks including clean, bad runtime, unknown argument, absent and changed resource, recovery')
