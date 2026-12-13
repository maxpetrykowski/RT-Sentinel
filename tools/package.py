"""Build a private, synthetic-only Windows review folder in out."""
from pathlib import Path
import subprocess, shutil, hashlib, json, zipfile, sys
root=Path(__file__).resolve().parents[1]
out=root/'out'
dest=out/'RT-Sentinel-Private'
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def check(folder):
    manifest=folder/'SHA256SUMS'
    def entries(parent):
        for item in parent.iterdir():
            if item.is_symlink() or (hasattr(item,'is_junction') and item.is_junction()):
                raise SystemExit('Redirected entry')
            if item.is_dir():
                yield from entries(item)
            elif item.is_file():
                if item!=manifest:yield item
            else:raise SystemExit('Unknown entry')
    if folder.is_symlink() or (hasattr(folder,'is_junction') and folder.is_junction()):
        raise SystemExit('Redirected package')
    files=sorted(entries(folder))
    lines=manifest.read_text(encoding='ascii').splitlines()
    actual=[digest(p)+'  '+p.relative_to(folder).as_posix() for p in files]
    if not actual or actual!=lines:raise SystemExit('Manifest mismatch')
    print('Verified',len(lines),'files')
if sys.argv[1:]==['--verify']:
    check(dest)
    sys.exit()
if dest.exists():raise SystemExit('Use a fresh output directory to preserve prior builds.')
subprocess.run([sys.executable,'-I','tools/build.py'],cwd=root,check=True)
dest.mkdir()
for name in ('RT-Sentinel.exe','pair.sh','studio.html'):
    shutil.copyfile(out/name,dest/name)
for folder,names in [('tools',['receiver','identity','desk','frames','live','local']),('host',['application','engine','examples'])]:
    (dest/folder).mkdir()
    for n in names:shutil.copyfile(out/folder/(n+'.js'),dest/folder/(n+'.js'))
examples=dest/'examples'
examples.mkdir()
for k in 'ABCDEQT':
    for fixed in ([False] if k=='T' else [False,True]):
        raw=subprocess.check_output(['node','tools/sentinel.js','example',k]+(['--fixed'] if fixed else []),cwd=root)
        m=json.loads(raw)
        if m['origin']!='synthetic' or m['pair']!=k:raise SystemExit('Unexpected provenance')
        (examples/(k+('-F' if fixed else '')+'.json')).write_bytes(raw)
for k in ['tiles','v1','v2']:
    raw=subprocess.check_output(['node','tools/sentinel.js','example',k],cwd=root)
    m=json.loads(raw)
    if m['origin']!='synthetic' or m['schema']!=3:raise SystemExit('Wrong application example')
    (examples/(k+'.json')).write_bytes(raw)
for name in ['INTEGRATION.md','APPLICATION-FORMAT.md','LIVE.md','PRACTICUM.md','WORKLOAD.md']:
    shutil.copyfile(root/'docs'/name,dest/name)
(dest/'START-HERE.txt').write_text("""RT Sentinel | Private Windows review | Unsigned
Extract all files together into a trusted local folder. Verify the separate archive hash.
Open RT-Sentinel.exe on Windows x64 with .NET Framework 4.8 and trusted Node 24 x64.
Use F1 for setup and keyboard guidance or press F6 for evidence.\nSet RTS_NODE to the absolute path of node.exe or use the runtime picker.
Avoid mixed versions. Do not bypass Windows protections. No dependencies are installed.
Files > Original > Use as baseline > Revision > Review change. All examples are synthetic.
Keep selection retains the selected job and any reviewed match in memory.\nAlt+H opens held text. Close the application to release both slots.\nBuild contract opens the offline browser. Full studio handles incomplete and legacy inputs.
Without Node open studio.html directly. Use only synthetic data in the browser.
See LIVE.md before using Live target. This requires a separate licensed, isolated guest.
No real measurements, private keys or SDK files belong here. See PRACTICUM.md to rehearse.
For C sources and build tools use the separate private source archive.
Provisional AI-assisted build. Check the rights and notices accompanying your source.
No hardware, scheduler, safety, or longevity guarantees. Keep real evidence private.
""",encoding='utf8')
files=[p for p in sorted(dest.rglob('*')) if p.is_file()]
(dest/'SHA256SUMS').write_text(''.join(digest(p)+'  '+p.relative_to(dest).as_posix()+'\n' for p in files),encoding='ascii')
check(dest)
with zipfile.ZipFile(out/'RT-Sentinel-Private.zip','x',compression=zipfile.ZIP_DEFLATED) as z:
    for p in [*files,dest/'SHA256SUMS']:z.write(p,p.relative_to(dest).as_posix())
with zipfile.ZipFile(out/'RT-Sentinel-Private.zip') as z:
    if z.testzip():raise SystemExit('Bad archive')
print('Private portable archive built')
