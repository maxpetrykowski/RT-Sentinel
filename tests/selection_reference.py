"""Synthetic-only audit. Reconstruct the displayed quantities from integer ticks."""
import json, math, random, statistics, subprocess
from fractions import Fraction
from pathlib import Path
assert __debug__
rng=random.Random(118047)
max64=(1<<64)-1
def check(cond):
    if not cond:raise ArithmeticError("independent expectation failed")
def compare(actual,expected):
    check(math.isclose(actual,expected,rel_tol=4e-16,abs_tol=1e-15))
def ns(value):
    amount,unit=value.split()
    return Fraction(amount)*{'ns':1,'µs':1000,'ms':1000000}[unit]
def cases():
    for n in [1,2,3,19,20,21,39,40,41,99,100,101,9999,10000]:
        yield {'values':[3600000000000-rng.randrange(500) for _ in range(n)]}
        yield {'values':[rng.randrange(3600000000001) for _ in range(n)]}
    for k in [0,1,999,1000,999999,1000000,3599999999999,3600000000000]:
        yield {'timeout':f'X audit 0 ETIMEDOUT MsgSend 1000000 {max64-k} {max64}'}
    for n in [1,2,17,19,20,21,31,32,33,64,65]:
        streams=[]
        for width in [2,3,6,8]:
            budget=[10000001]*width
            pairs=[v for i,b in enumerate(budget) for v in ('start' if not i else 'part'+str(i),str(b))]
            streams.append(['stream'+str(width),'pipeline',n,str(width),'400000000',str(sum(budget)),0,1,*pairs])
        def capture(tag):
            m=dict(schema=3,origin='synthetic',application='check',revision=tag,environment='lab',
                   workload='same',clock='CLOCK_MONOTONIC',epoch=str(max64-(n+2)*400000000),unit='ns',resolution='1',
                   run='case'+tag,streams=streams if tag=='a' else streams[::-1],dropped=0)
            events=[]
            for key,_,count,offset,period,limit,*rest in streams:
                for i in range(count):
                    times=[int(m['epoch'])+int(offset)+i*int(period)]
                    width=(len(rest)-2)//2
                    spans=[rng.randrange(20000002) for _ in range(width)]
                    if i%4==0:
                        spans=[10000001]*width
                        spans[-1]+=(0 if tag=='a' else 1)
                    for k,span in enumerate(spans):
                        times.append(times[-1]+span)
                        events.append([key,i,k,str(times[-1])])
            rng.shuffle(events)
            m.update(events=events,written=len(events))
            return m
        yield {'a':capture('a'),'b':capture('b')}
def extract(m):
    ticks={(key,i,k):int(t) for key,i,k,t in m['events']}
    jobs={}
    for stream in m['streams']:
        key,_,count,off,period,deadline=stream[:6]
        for i in range(count):
            first=int(m['epoch'])+i*int(period)+int(off)
            ends=[ticks[key,i,k] for k,_ in enumerate(stream[8::2])]
            spans=[v-u for u,v in zip([first]+ends,ends)]
            jobs[key,i]=(first,ends,spans,int(deadline),list(map(int,stream[9::2])))
    return jobs
root=Path(__file__).resolve().parents[1]
items=list(cases())
child=subprocess.run(['node','tests/review-bridge.js'],cwd=root,check=True,
    input=''.join(json.dumps(x)+'\n' for x in items).encode(),capture_output=True,timeout=60)
output=[json.loads(line) for line in child.stdout.splitlines()]
check(len(output)==len(items))
frames=segments=stats=guards=0
for source,result in zip(items,output):
    if 'values' in source:
        v=source['values']
        size=len(v)
        check(result['count']==size and int(result['sum'])==sum(v))
        check((result['min'],result['median'],result['max'])==(min(v),statistics.median(v),max(v)))
        check(result['p95']==(None if size<20 else sorted(v)[math.ceil(Fraction(size*19,20))-1]))
        compare(result['mean'],float(Fraction(sum(v),size)))
        compare(result['sd'],statistics.pstdev(v))
        check(Fraction(int(result['varianceNumerator']),result['varianceDenominator'])==
              sum((Fraction(x)-Fraction(sum(v),size))**2 for x in v)/size)
        stats+=1
    elif 'timeout' in source:
        x,note=result
        before,after=map(int,source['timeout'].split()[-2:])
        check(x['status']=='target_timeout' and 'run' not in x)
        check(x['evidence']['elapsed']==after-before)
        check(ns(note.split('observed bracket ')[1].split('   /')[0])==after-before)
        check(ns(note.split('difference ')[1].splitlines()[0])==after-before-1000000)
        guards+=1
    else:
        a,b=extract(source['a']),extract(source['b'])
        late={};recovered=new=0
        check(len(result['frames'])==len(b))
        for job,f in zip(sorted(b,key=lambda key:b[key][0]),result['frames']):
            key,i=job
            first,ends,spans,d,budget=b[job]
            elapsed=ends[-1]-first
            prior=sum(a[job][2])
            miss=elapsed>d
            late.setdefault(key,[]).append(miss)
            recovered+=prior>d and not miss
            new+=prior<=d and miss
            check(f['plot']==dict(key=key,id=i,total=elapsed,d=d,late=miss))
            check(f['title'].split()==[key,'#'+str(i),'LATE' if miss else 'MET'])
            check('MATCHED BASELINE' in f['record'] and f'Candidate minus baseline   {elapsed-prior} ns' in f['record'])
            check(f'Response {prior}   slack {d-prior}   overrun {max(0,prior-d)}' in f['record'])
            check(f'Release {first}   due {first+d}   finish {ends[-1]}' in f['record'])
            check(len(f['fields'])==len(spans))
            for k,row in enumerate(f['fields']):
                check(int(row[4])==ends[k])
                check([ns(row[x]) for x in [1,2,3,5]]==[spans[k],budget[k],spans[k]-budget[k],spans[k]-a[job][2][k]])
                segments+=1
            frames+=1
        check(dict(result['totals'])=={k:sum(v)/len(v) for k,v in late.items()})
        check(result['rate']==sum(map(sum,late.values()))/len(b))
        check((result['pair']['recovered'],result['pair']['regressed'])==(recovered,new))
        compare(result['pair']['percentagePoints'],100*(new-recovered)/len(b))
print('PASS selection audit',frames,'selected jobs',segments,'interval displays',guards,'timeout brackets',stats,'distribution checks')
