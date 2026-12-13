"""Recompute the codelab table from raw invented marks. Never execute Markdown."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess, json, re, itertools
assert __debug__
root=Path(__file__).resolve().parents[1]
body=(root/'docs/CODELAB.md').read_text(encoding='utf-8-sig')
assert re.findall(r'^## (\d\d) ·',body,re.M)==[f'{i:02}' for i in range(1,14)]
rows=re.findall(r'^\| ([A-Za-z]+) \| (\d+) \| (\d+) \| ([+−]\d+) \| (\d+) \|$',body,re.M)
assert len(rows)==6
def cli(code,*args):
    x=subprocess.run(['node','tools/sentinel.js',*args],cwd=root,timeout=20,capture_output=True)
    assert x.returncode==code,(args[0],code,x.returncode)
    if 'example'==args[0] or '--json' in args:
        data=json.loads(x.stdout)
        if '--json' in args:assert data['exitCode']==code
        return data
def read(run,key,i):
    s,=[s for s in run['streams'] if s[0]==key]
    start=int(run['epoch'])+int(s[3])+i*int(s[4])
    ends={phase:int(ns) for name,j,phase,ns in run['events'] if name==key and j==i}
    assert sorted(ends)==list(range(len(s[8::2])))
    widths=[b-a for a,b in itertools.pairwise([start]+[ends[k] for k in sorted(ends)])]
    return s,widths,start,ends[len(ends)-1]
before,after=(cli(0,'example',v) for v in ('v1','v2'))
assert before['origin']==after['origin']=='synthetic'
M=10**6
s,w,r,t=read(before,'left',1)
due=r+int(s[5])
assert due-int(before['epoch'])==550*M and t-r==213*M and t-due==63*M
for k,(name,budget,elapsed,change,end) in enumerate(rows):
    assert name.lower()==s[8+2*k] and int(budget)*M==int(s[9+2*k])
    assert w[k]==int(elapsed)*M and sum(w[:k+1])==int(end)*M
    assert w[k]-int(budget)*M==int(change.replace('−','-'))*M
assert t-r-sum(w[:2])==13*M and sum(w)-max(w[i]-int(s[9+2*i]) for i in range(len(w)))==70*M
s2,w2,r2,t2=read(after,'left',1)
assert s==s2 and t2-r2==48*M and int(s2[5])-(t2-r2)==102*M
assert [j-i for i,j in zip(w,w2)]==[0,-165*M,0,0,0,0]
def late(run):
    out=set()
    for stream in run['streams']:
        for i in range(stream[2]):
            s,w,r,t=read(run,stream[0],i)
            if t>r+int(s[5]):out.add((s[0],i))
    return out
assert late(before)=={('left',1)} and not late(after)
assert sum(s[2] for s in after['streams'])==12
out=root/'out'
out.mkdir(exist_ok=True)
with TemporaryDirectory(dir=out) as tmp:
    l,n=Path(tmp)/'old.json',Path(tmp)/'new.json'
    for p,doc in [(l,before),(n,after)]:p.write_text(json.dumps(doc),encoding='utf8')
    cli(0,'analyze',l,'--stream','left','--id','1')
    cli(1,'check',l,'--stream','right')
    cli(3,'check',l,'--after',n,'--json')
    pair=['check',l,'--after',n,'--allow-revision','v1:v2']
    result=cli(0,*pair,'--stream','left','--id','1','--json')
    assert result['comparison']['selectedChange']['delta']==sum(w2)-sum(w)
    assert result['comparison']['newMisses']==0 and result['comparison']['recovered']==1
    cli(0,*pair,'--max-misses','0','--max-new','0','--json')
    cli(3,*pair,'--max-p95-ns',str(300*M),'--json')
    after['events'].pop()
    n.write_text(json.dumps(after),encoding='utf8')
    assert cli(2,*pair,'--json')['policy'] is None
print('PASS 13 chapters, 6 rows from raw marks, 2 complete synthetic files, 9 CLI invocations including expected failures')
