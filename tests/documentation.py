"""Check relative documentation targets and reproduce the documented synthetic pair."""
import json, re, subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
docs=[*root.glob('*.md'),*(root/'docs').glob('*.md')]
assert __debug__
links=0
for file in docs:
    body=file.read_text(encoding='utf-8-sig')
    assert body.count(chr(96)*3)%2==0,file.name
    for path in re.findall(r'\]\(([^)]+)\)',body):
        if path.startswith(('https://','http://','#')):continue
        target=(file.parent/path.split('#')[0]).resolve()
        assert target.is_relative_to(root) and target.is_file(),(file.name,path)
        links+=1
for f in ['README.md','docs/LIVE.md','docs/PRACTICUM.md','docs/WORKLOAD.md','docs/INTEGRATION.md']:
    text=(root/f).read_text(encoding='utf-8-sig')
    assert all(bad not in text for bad in ('RT-Sentinel-Live.exe','-I tools/qa.py','imports closed files only')),f
def call(expected,*args):
    p=subprocess.run(['node','tools/sentinel.js',*args],cwd=root,capture_output=True,timeout=15)
    assert p.returncode==expected,(args[0],expected,p.returncode)
    return p.stdout
from tempfile import TemporaryDirectory
with TemporaryDirectory(dir=root/'out') as folder:
    a,b=[Path(folder)/f for f in ('old.json','new.json')]
    for path,revision in [(a,'v1'),(b,'v2')]:
        raw=call(0,'example',revision)
        assert json.loads(raw)['origin']=='synthetic'
        path.write_bytes(raw)
    call(0,'analyze',a,'--stream','left','--id','1')
    pair=['check',a,'--after',b,'--stream','left','--id','1','--json']
    call(0,*pair,'--allow-revision','v1:v2')
    call(3,*pair)
    call(3,*pair,'--allow-revision','v2:v1')
    call(1,'check',a,'--stream','right')
    doc=json.loads(b.read_bytes())
    doc['environment']='notComparable'
    b.write_text(json.dumps(doc),encoding='utf8')
    call(3,*pair,'--allow-revision','v1:v2')
print('PASS',len(docs),'Markdown files',links,'local links and six CLI tutorial outcomes')
