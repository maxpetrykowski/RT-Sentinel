"""Verify detection of extra, changed or missing contents within a disposable synthetic deployment."""
from pathlib import Path
import sys, shutil, subprocess, tempfile, hashlib, os
root=Path(__file__).resolve().parents[1]
out=root/'out'
with tempfile.TemporaryDirectory(prefix='portable test ',dir=out) as temp:
    base=Path(temp)
    (base/'tools').mkdir()
    verify=base/'tools/package.py'
    shutil.copyfile(root/'tools/package.py',verify)
    work=base/'out/RT-Sentinel-Private'
    sub=work/'tools'
    sub.mkdir(parents=True)
    manifest=work/'SHA256SUMS'
    payload=sub/'view'
    payload.write_bytes(b'original')
    initial=hashlib.sha256(payload.read_bytes()).hexdigest()+'  tools/view\n'
    manifest.write_bytes(initial.encode())
    errors=[]
    def check(ok,why):
        result=subprocess.run([sys.executable,'-I',verify,'--verify'],capture_output=True,timeout=10)
        good=(result.returncode==0)==ok
        print('PASS' if good else 'FAIL',why,'exit',result.returncode)
        if not good:errors.append(why)
    check(True,'clean synthetic control')
    for file in [sub/'auxiliary',sub/'SHA256SUMS',work/'extra']:
        file.write_bytes(b'undeclared')
        check(False,'extra '+str(file.relative_to(work)))
        file.unlink()
    payload.write_bytes(b'altered')
    check(False,'altered')
    payload.unlink()
    check(False,'missing')
    payload.write_bytes(b'original')
    manifest.write_bytes((initial*2).encode())
    check(False,'duplicate declaration')
    manifest.write_bytes(initial.encode())
    check(True,'repaired original')
    if errors:raise SystemExit('Unexpected result '+str(errors))
node=shutil.which('node.exe')
if not node:raise SystemExit('Node 24 required')
with tempfile.TemporaryDirectory(prefix='runtime test ',dir=out) as temp:
    work=Path(temp)
    exe=work/'RT-Sentinel.exe'
    shutil.copyfile(out/exe.name,exe)
    for item in (out/'payload.txt').read_text().splitlines():
        path=work/item[65:]
        path.parent.mkdir(exist_ok=True)
        shutil.copyfile(out/item[65:],path)
    wrong=work/'node.exe'
    shutil.copyfile(exe,wrong)
    def verify_host(expected,name,path):
        env={**os.environ,'RTS_NODE':str(path),'NODE_OPTIONS':'--intentional-invalid-flag','NODE_PATH':str(work/'absent')}
        p=subprocess.run([exe,'--verify'],cwd=work,timeout=12,env=env,creationflags=subprocess.CREATE_NO_WINDOW)
        if p.returncode!=expected:raise SystemExit('FAIL '+name+' status '+str(p.returncode))
        print('PASS',name,'exit',p.returncode)
    verify_host(3,'wrong metadata',wrong)
    verify_host(3,'misquoted path','"'+node+'"')
    verify_host(3,'unknown runtime',work/'absent.exe')
    verify_host(3,'irregular path',str(Path(node).parent)+'\\..\\'+Path(node).parent.name+'\\node.exe')
    verify_host(0,'runtime in original location',node)
