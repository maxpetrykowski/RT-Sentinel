"""Independent tiny-grid enumeration and complete synthetic wire-to-view audit.
No real data, accounts, guest, network connection or Python package required.
"""
from collections import Counter, defaultdict
from decimal import Decimal, localcontext
from fractions import Fraction
from itertools import accumulate, product
import json, math, os, random, subprocess, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
U=2**64-1
H=3_600_000_000_000
rng=random.Random(360512)
counts=Counter()
def eq(a,b):
    if a!=b:raise AssertionError((str(a)[:240],str(b)[:240]))
def need(b):
    if not b:raise AssertionError("required invariant failed")
def ns(s):
    n,unit=s.split()
    return Fraction(n)*{'ns':1,'µs':1000,'ms':10**6}[unit]
def encode(o):return json.dumps(o,ensure_ascii=True,separators=(',',':'))
def query(**item):
    process.stdin.write(encode(item)+'\n')
    process.stdin.flush()
    line=process.stdout.readline()
    if not line:raise RuntimeError('observation bridge stopped')
    return json.loads(line)
def distribution(values,got):
    a=sorted(values)
    n=len(a)
    if not a:return eq(got,None)
    total=sum(a)
    # Find the first observed value with empirical CDF at least 19/20.
    percentile=None if n<20 else next(x for rank,x in enumerate(a,1) if 20*rank>=19*n)
    middle=Fraction(a[(n-1)//2]+a[n//2],2)
    for k,w in [('sum',str(total)),('count',n),('p95',percentile),('min',a[0]),('max',a[-1]),('median',middle)]:
        eq(got[k],w)
    scaled=sum((n*x-total)**2 for x in a)
    eq(Fraction(int(got['varianceNumerator']),got['varianceDenominator']),Fraction(scaled,n**3))
    with localcontext() as context:
        context.prec=80
        for name,ref in [('mean',Decimal(total)/n),('sd',(Decimal(scaled)/(n**3)).sqrt())]:
            target=float(ref)
            # Floating fields get at most one spacing at the correctly rounded result.
            need(abs(target-got[name])<=math.ulp(target))
    counts['distributions']+=1
def distributions():
    for n in [*range(1,129),199,200,201,9999,10000]:
        for v in ([H-i%2 for i in range(n)], [0]*(n-1)+[H],
                  [rng.randrange(H+1) for _ in range(n)]):
            distribution(v,query(kind='distribution',values=v))
def lab_doc(p,parts,origin,gate,corrected):
    count=3
    budget=[1,2,2,1,2,2]
    pair='Q' if gate else 'B'
    data=dict(schema=2 if gate else 1,origin='synthetic',unit='ns',clock='CLOCK_MONOTONIC',
              task='tiny',environment='grid',revision='case',pair=pair,scenario='F' if corrected else pair,
              period=str(p),budget=list(map(str,budget)),start=str(origin),resolution='1',policy=0,
              priority=1,count=count,dropped=0,events=[])
    ends=[];intent=[]
    for ix,intervals in enumerate(parts):
        r=origin+p*ix
        end=list(accumulate(intervals,initial=r))
        ends.append(end)
        intent.append(rng.randint(max(0,ends[ix-1][5] if ix else r-3),end[3]) if gate else None)
        for key,t in zip('release start send receive processed reply return deadline'.split(),end+[r+10]):
            data['events'].append([ix,key,str(t)])
        if gate:data['events'].append([ix,'listen',str(intent[-1])])
    rng.shuffle(data['events']);data['written']=len(data['events'])
    return data,ends,intent
def grid():
    # Exhaust every 0,1,3 ns assignment to the six intervals. Neighbors introduce
    # independent constraints. The solver constructs new event sequences for each width.
    origins=[100,2**53+1,U-72]
    p=18
    for case,raw in enumerate(product([0,1,3],repeat=6)):
        parts=[[2,5,4,3,3,1],list(raw),[0,1,2,3,1,2]]
        if case%3==1:
            parts[0][5]+=raw[0]  # exact carry at the current start
        gate=case%4!=0
        new=[[1]*6,[1,2,2,2,1,2],[1,3,1,3,1,1]]
        a,t,g=lab_doc(p,parts,origins[case%3],gate,False)
        b,w,_=lab_doc(p,new,origins[(case+1)%3],gate,True)
        rows=query(kind='lab',a=a,b=b)
        eq(len(rows),3)
        for i,z in enumerate(rows):
            r,start,send,received,processed,reply,end=t[i]
            eq(z['spans'],parts[i]);eq(z['total'],end-r);eq(z['slack'],r+10-end)
            eq(z['work'],send-start+processed-received)
            eq(z['ipc'],end-send)
            eq(z['intent'],g[i]-r if gate else None)
            eq(z['pre'],max(0,g[i]-send) if gate else None)
            eq(z['post'],received-max(g[i],send) if gate else None)
            eq(z['jitter'],start-t[i-1][1]-p if i else None)
            eq(z['carry'],max(t[i-1][6]-r,0) if i else None)
            eq(z['after'],start-max(t[i-1][6],r) if i else None)
            for k,(limit,trial,paired) in enumerate(z['substitutions']):
                def project(width):
                    next_parts=parts[i].copy()
                    next_parts[k]=width
                    q=list(accumulate(next_parts,initial=r))
                    legal=(i==0 or t[i-1][6]<=q[1]) and (i==2 or q[6]<=t[i+1][1])
                    if gate:legal=legal and q[3]>=g[i] and (i==2 or q[5]<=g[i+1])
                    return q[6]-r,bool(legal and q[6]<=U and q[6]-r<=H)
                actual=parts[i][k]
                options=[(u,project(u)) for u in range(actual+1)]
                permitted=[(u,10-v) for u,(v,yes) in options if yes]
                possible=[u for u,slack in permitted if slack>=0]
                eq(limit['maximumCut'],actual-permitted[0][0])
                eq(limit['bestSlack'],max(x[1] for x in permitted))
                eq(limit['minimumWidth'],permitted[0][0])
                eq(limit['shortfall'],max(0,-max(x[1] for x in permitted)))
                eq(limit['deadlineWidth'],max(possible) if possible and end>r+10 else None)
                counts['widths']+=len(options)
                for xv,change in [(int(a['budget'][k]),trial),(w[i][k+1]-w[i][k],paired)]:
                    v,yes=project(xv)
                    eq((change['replacement'],change['total'],change['slack'],not change['conflicts']),
                       (xv,v,10-v,yes))
                    counts['substitutions']+=1
                    counts['conflicting']+=not yes
            counts['lab jobs']+=1
def timeout():
    for delay in (0,1,999,1000,999999,1000000,10**9,H):
        for d in (6,999,1000, H):
            r=U-H
            when=[r,r,r,r+delay,r+d]
            budget=['1']*5+[str(max(1,d-5))]
            due=sum(map(int,budget))
            when[-1]=r+due
            m=dict(schema=2,origin='synthetic',unit='ns',clock='CLOCK_MONOTONIC',task='wait',
                   environment='probe',revision='r',pair='T',scenario='T',count=1,budget=budget,
                   period=str(H),start=str(r),resolution='1',policy=0,priority=1,written=5,dropped=0,
                   outcome='ETIMEDOUT',timeoutLimit='1',events=[[0,k,str(t)] for k,t in zip(
                       'release start send timeout deadline'.split(),when)])
            rng.shuffle(m['events'])
            v=query(kind='timeout',m=m)
            eq(v[:5],[delay,delay,delay>=due,None,None])
            need('No successful return' in v[5] and 'submit to observation '+str(delay) in v[5])
            counts['outcomes']+=1
def make(case,n,p,d,revision):
    specs=[];events=[];oracle={};lines=[]
    off=[0,1,2,3,4,0,1]
    start=U-(n+3)*p-32 if case%2 else 2**53+3333
    for ix,width in enumerate(range(2,9)):
        key='trk'+str(width)
        kind='ipc' if width==6 else 'pipeline'
        labels=('start prepare request service hold return'.split() if width==6 else
                ['start']+['read'+str(k) for k in range(1,width)])
        alloc=[d//width]*width
        alloc[-1]+=d%width
        spec=[key,kind,n,str(off[ix]),str(p),str(d),0,2]
        for name,cost in zip(labels,alloc):spec.extend([name,str(cost)])
        specs.append(spec)
        for i in range(n):
            r=start+off[ix]+i*p
            # Deliberately include equality, simultaneous, boundary and tie cases.
            examples=[0,d-1,d,d+1,min(H,p),max(1,d//2),min(p,999),min(p,1000),min(p,1000000)]
            elapsed=examples[(i+ix+revision)%len(examples)]
            if i%11==10:elapsed=rng.randint(0,p)
            cuts=[r]+sorted(r+rng.randint(0,elapsed) for _ in range(width-1))+[r+elapsed]
            if i%13==12:cuts=[r]+[r+elapsed]*width
            ends=cuts[1:]
            spans=[y-x for x,y in zip(cuts,ends)]
            row=['J',key,str(i),str(n),str(r),str(d)]
            for k,(name,cost,t) in enumerate(zip(labels,alloc,ends,strict=True)):
                row.extend([name,str(cost),str(t)])
                events.append([key,i,k,str(t)])
            lines.append((i,-ix,(key,i),' '.join(row)+'\n'))
            oracle[key,i]=(r,labels,alloc,ends,spans)
    rng.shuffle(events)
    meta=dict(schema=3,origin='synthetic',unit='ns',clock='CLOCK_MONOTONIC',
              application='private',revision='new' if revision else 'old',run='id'+str(revision),
              environment='audit',workload='steps',epoch=str(start),resolution='1',
              streams=specs[::-1] if revision else specs,events=events,dropped=0,written=len(events))
    return meta,oracle,sorted(lines)
def command(path,args,success,as_json=True):
    cmd=['node','tools/sentinel.js',*args]
    if as_json:cmd.append('--json')
    q=subprocess.run(cmd,cwd=ROOT,capture_output=True,timeout=18)
    eq(q.returncode,success)
    counts['cli runs']+=1
    if not as_json:return q.stdout.decode('utf-8').rstrip()
    response=json.loads(q.stdout)
    eq(response['exitCode'],success)
    return response
def app(case,n,p,d,folder):
    a,x,sequence=make(case,n,p,d,0);b,y,_=make(case,n,p,d,1)
    observations=query(kind='app',a=a,b=b,wire=''.join(t[3] for t in sequence))
    eq(observations['permission'],'old:new')
    changes=observations['compared']
    def late(job):
        return job[3][-1]>job[0]+d
    recover=sum(late(x[k]) and not late(y[k]) for k in x)
    regress=sum(late(y[k]) and not late(x[k]) for k in x)
    eq((changes['recovered'],changes['regressed']),(recover,regress))
    eq(changes['percentagePoints'],float(Fraction(100*(regress-recover),len(x))))
    eq(observations['rate'],float(Fraction(sum(map(late,x.values())),len(x))))
    seen=0;cli_ref=None
    eq(len(observations['provisional']),len(x))
    eq(len(observations['final']),len(x))
    for entry,prov,end in zip(sequence,observations['provisional'],observations['final'],strict=True):
        key,i=entry[2]
        r,names,alloc,ends,spans=x[key,i]
        t=ends[-1]-r
        missed=t>d
        seen+=missed
        eq(prov[:2],[key,i]);eq(end[:2],[key,i])
        eq(prov[5],end[2]);eq(prov[6],None);eq(prov[7],seen)
        eq(prov[8],dict(key=key,id=i,total=t,d=d,late=missed))
        need('Provisional' in prov[9])
        eq(prov[2].split(),[key,'#'+str(i),'LATE' if missed else 'MET'])
        eq([ns(' '.join(s.split()[1:])) for s in prov[3].split('/')],[t,d,d-t])
        eq(prov[4].split(),['Release',str(r),'/','Due',str(r+d),'/','ns'])
        need(f'Response {t}   slack {d-t}   overrun {max(0,t-d)}' in end[3])
        for k,cell in enumerate(prov[5]):
            eq([cell[0],ns(cell[1]),ns(cell[2]),ns(cell[3]),int(cell[4])],
               [names[k],spans[k],alloc[k],spans[k]-alloc[k],ends[k]])
            counts['wire to display intervals']+=1
        counts['wire to display jobs']+=1
    for key,dist,ipcdist,jobs in observations['groups']:
        distribution([sum(x[key,i][-1]) for i in range(n)],dist)
        distribution([sum(x[key,i][-1][2:]) for i in range(n)] if key=='trk6' else [],ipcdist)
        eq(len(jobs),n)
        deltas=next(z for z in changes['streams'] if z['key']==key)
        eq(len(deltas['rows']),n)
        for i,v in enumerate(jobs):
            r,names,alloc,ends,spans=x[key,i]
            _,_,_,z,new=y[key,i]
            signed=[l-r0 for l,r0 in zip(spans,alloc)]
            leaders=[k for k in range(len(names)) if signed[k]==max(signed) and signed[k]>0]
            gross=sum(q for q in signed if q>0)
            offset=-sum(q for q in signed if q<0)
            t=ends[-1]-r
            eq(t-d,gross-offset)
            ipclen=ends[-1]-ends[1] if key=='trk6' else None
            cross=next((k for k,et in zip(names,ends) if et>r+d),None)
            save=max(0,*signed)
            eq(v[:13],[i,0 if i else None,ends[0]-x[key,i-1][3][0]-p if i else None,
                 ipclen,max(0,t-d),d-t,t>d,[names[k] for k in leaders],gross,offset,save,
                 max(0,min(t-spans[j]+alloc[j]-d for j in range(len(names)))),cross])
            # Independent event sweep for pairwise occupancy. Never adds concurrency to response.
            overlaps=[]
            for (other,h),row in x.items():
                if other==key:continue
                marks=sorted([(ends[0],1),(ends[-1],-1),(row[3][0],1),(row[3][-1],-1)])
                length=marks[2][0]-marks[1][0] if marks[0][1]+marks[1][1]==2 else 0
                if length>0:overlaps.append([other,h,length])
            eq(sorted(v[13]),sorted(overlaps))
            counts['intersections']+=len(overlaps)
            report=v[-1];delta=sum(new)-t
            need(f'{key} #{i} · release {r} · due {r+d}' in report)
            need(f'Response {t} · slack {d-t} · overrun {max(0,t-d)}' in report)
            need(f'Selected response change {delta}' in report)
            need(f'Candidate response {sum(new)} · slack {d-sum(new)}' in report)
            for k,label in enumerate(names):
                need(f'{label} / {ends[k]} / {spans[k]} / {alloc[k]} / {signed[k]}' in report)
                need(f'{label} · candidate end {z[k]} · change {new[k]-spans[k]}' in report)
            eq(deltas['rows'][i],dict(id=i,delta=delta,changes=[a-b for a,b in zip(new,spans)],
                recovered=t>d>=sum(new),regressed=sum(new)>d>=t))
            counts['report pairs']+=1
            if key=='trk6' and i==n-1:cli_ref=report
    ap,bp=map(lambda s:str(folder/(s+'.json')),('first','second'))
    for path,m in [(ap,a),(bp,b)]:Path(path).write_text(encode(m),encoding='ascii')
    flags=[ap,'--after',bp,'--stream','trk6','--id',str(n-1)]
    command(folder,['analyze',*flags],3)
    flags+=['--allow-revision','old:new']
    eq(command(folder,['analyze',*flags],0,False),cli_ref)
    result=command(folder,['analyze',*flags],0)
    selected=result['selected']
    r,names,alloc,ends,spans=x['trk6',n-1]
    eq([selected[k] for k in ('release','due','finish','spans','ipc')],
       [str(r),str(r+d),str(ends[-1]),spans,ends[-1]-ends[1]])
    counts_after=sum(map(late,y.values()))
    max_after=max(sum(v[4]) for v in y.values())
    exact=['check',*flags,'--max-misses',str(counts_after),'--max-new',str(regress)]
    command(folder,[*exact,'--max-response-ns',str(max_after)],0)
    command(folder,[*exact,'--max-response-ns',str(max_after-1)],1)
    if n<20:command(folder,[*exact,'--max-p95-ns',str(H)],3)
    else:
        rank=math.ceil(Fraction(n*19,20))
        p95=max(sorted(sum(y[k,i][-1]) for i in range(n))[rank-1] for k in {j[0] for j in y})
        command(folder,[*exact,'--max-p95-ns',str(p95)],0)
        command(folder,[*exact,'--max-p95-ns',str(p95-1)],1)
    if regress:command(folder,[*exact[:-1],str(regress-1)],1)
    a['events'].pop()
    Path(ap).write_text(encode(a),encoding='ascii')
    fail=command(folder,['check',ap],2)
    eq((fail['comparison'],fail['policy']),(None,None))
def run():
    distributions()
    grid()
    timeout()
    home=ROOT/'out'
    home.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        for ix,n in enumerate([1,2,7,19,20,21,31,32,33,40,41]):
            p,d=[(50,25),(4000001,1000000),(H,H-1)][ix%3]
            app(ix,n,p,d,Path(tmp))
if __name__=='__main__':
    with subprocess.Popen(['node','tests/evidence-bridge.js'],cwd=ROOT,stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE,text=True,encoding='utf-8') as process:
        try:run()
        finally:process.stdin.close()
        eq(process.wait(10),0)
    print('PASS independent event enumeration and observation audit, seed 360512',dict(counts))
