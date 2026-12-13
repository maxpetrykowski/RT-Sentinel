"""Generate contracts and keep a separate truth table before encoding shuffled records."""
import json, math, random, statistics, subprocess
from collections import Counter
rng=random.Random(181203)
counts=Counter()
def distribution(xs):
    if not xs:return None
    counts['distributions']+=1
    n=len(xs)
    return [min(xs),statistics.median(xs),max(xs),sorted(xs)[math.ceil(.95*n)-1] if n>=20 else None,
            str(sum(xs)),str(sum((a-b)**2 for i,a in enumerate(xs) for b in xs[:i])),
            n*n,statistics.mean(xs),statistics.pstdev(xs)]

def build(case,revision,specs):
    epoch=2**64-1-10**16+rng.randrange(10**14)
    meta=dict(schema=3,origin='synthetic',unit='ns',clock='CLOCK_MONOTONIC',application='custom',
              revision=revision,run=revision+str(case),environment='ref',workload='a',epoch=str(epoch),
              resolution='1',streams=[],events=[],dropped=0)
    streams=[]
    misses=0
    intervals=[]
    for key,kind,num,offset,period,deadline,names,budget in specs:
        row=[key,kind,num,str(offset),str(period),str(deadline),2,8]
        for name,d in zip(names,budget):row.extend([name,str(d)])
        meta['streams'].append(row)
        jobs=[]
        prev=None
        for job in range(num):
            counts['jobs']+=1
            release=epoch+offset+period*job
            floor=max(0,prev-release) if job else 0
            length=max(floor,[deadline,deadline+1,deadline-1,period+10,0,rng.randrange(2*period)][job%6])
            if job%6==5:length=max(floor,rng.randrange(2*period))
            points=sorted(rng.randint(floor,length) for _ in range(len(names)-1))+[length]
            spans=[x-y for x,y in zip(points,[0]+points)]
            excess=[x-y for x,y in zip(spans,budget)]
            leaders=[n for n,v in zip(names,excess) if v==max(excess) and v>0]
            crosses=next((n for n,p in zip(names,points) if p>deadline),None)
            ipc=sum(spans[2:]) if kind=='ipc' else None
            carry=floor if job else None
            jitter=points[0]-last if job else None
            last=points[0]
            prev=release+length
            intervals.append((key,job,release+last,prev))
            jobs.append([job,str(release),str(release+deadline),length,spans,excess,deadline-length,
                         max(length-deadline,0),leaders,carry,jitter,ipc,sum(max(0,x) for x in excess),
                         sum(max(0,-x) for x in excess),crosses,max(0,*excess),max(0,min(length-elapsed+allocation-deadline for elapsed,allocation in zip(spans,budget))),[]])
            misses+=int(prev>release+deadline)
            for k,p in enumerate(points):meta['events'].append([key,job,k,str(release+p)])
        streams.append(dict(key=key,response=distribution([x[3] for x in jobs]),
                            ipc=distribution([x[11] for x in jobs if x[11]!=None]),jobs=jobs))
    index={s['key']:s for s in streams}
    for a,i,l,r in intervals:
        for b,j,start,finish in intervals:
            if a!=b and min(r,finish)>max(l,start):
                index[a]['jobs'][i][-1].append([b,j,min(r,finish)-max(l,start)])
                counts['intersections']+=1
    meta['written']=len(meta['events'])
    rng.shuffle(meta['events'])
    return meta,dict(totals=[len(intervals),misses,True],streams=streams)

def verify(expected,actual):
    assert actual['totals']==expected['totals']
    assert len(expected['streams'])==len(actual['streams'])
    for s,z in zip(expected['streams'],actual['streams']):
        assert s['key']==z['key'] and len(s['jobs'])==len(z['jobs'])
        for first,second in zip(s['jobs'],z['jobs']):
            assert sorted(first[-1])==sorted(second[-1])
            assert first[:-1]==second[:-1],(first,second)
        for key in ('response','ipc'):
            x,y=s[key],z[key]
            if not x:assert y is None
            else:
                assert x[:-2]==y[:-2]
                assert all(math.isclose(a,b,rel_tol=1e-14,abs_tol=1e-12) for a,b in zip(x[-2:],y[-2:]))

def pairing(a,b,c):
    assert c['transition']=='x:y'
    other={s['key']:s['jobs'] for s in b['streams']}
    recovered=regressed=0
    assert len(c['streams'])==len(other)
    for s,cs in zip(a['streams'],c['streams']):
        assert s['key']==cs['key']
        new=[]
        fixed=0
        assert len(cs['rows'])==len(s['jobs'])
        for v,w,delta in zip(s['jobs'],other[s['key']],cs['rows']):
            x=v[6]<0
            y=w[6]<0
            fixed+=int(x and not y)
            if y and not x:new.append(v[0])
            assert delta==dict(id=v[0],delta=w[3]-v[3],changes=[q-p for p,q in zip(v[4],w[4])],
                               recovered=x and not y,regressed=y and not x)
            counts['changes']+=len(v[4])
        assert new==cs['newMissIds'] and fixed==cs['recovered']
        recovered+=fixed
        regressed+=len(new)
    assert (c['recovered'],c['regressed'])==(recovered,regressed)
    assert math.isclose(c['percentagePoints'],100*(regressed-recovered)/a['totals'][0])

assert __debug__
rows=[]
references=[]
for case in range(70):
    specs=[]
    for k in range(2+case%4):
        n=(case+k)%7+2
        kind='ipc' if n==6 and case%2 else 'pipeline'
        names=['start','prepare','request','service','hold','return'] if kind=='ipc' else ['start']+['p'+str(i) for i in range(1,n)]
        period=[100,5000003,1000000000000][(case+k)%3]
        deadline=rng.randint(20,period)
        cuts=[0]+sorted(rng.randint(0,deadline) for _ in range(n-1))+[deadline]
        budget=[y-x for x,y in zip(cuts,cuts[1:])]
        specs.append(('s'+str(k),kind,[1,6,19,20,21,45,73][(case+k)%7],k*3,period,deadline,names,budget))
    x,a=build(case,'x',specs)
    y,b=build(case,'y',specs[::-1])
    references.append((a,b))
    rows.append(json.dumps([x,y],separators=(',',':')))
run=subprocess.run(['node','tests/app-bridge.js'],input='\n'.join(rows),capture_output=True,text=True,timeout=90,check=True)
assert len(run.stdout.splitlines())==len(rows)
for line,(a,b) in zip(run.stdout.splitlines(),references):
    x,y,c=json.loads(line)
    verify(a,x)
    verify(b,y)
    pairing(a,b,c)
print('PASS independent application reference seed 181203',len(rows),'pairs',dict(counts))
