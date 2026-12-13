"""Independent Python integer/Fraction/statistics oracle. Synthetic data only."""
from pathlib import Path
from fractions import Fraction
import json
import math
import random
import statistics
import subprocess

ROOT=Path(__file__).resolve().parents[1]
KEYS="release start send receive processed reply return deadline".split()
SEED=0x5E17
rng=random.Random(SEED)
MAX=2**64-1

def sample(budget, period, cells, origin):
    n=len(cells)
    raw=dict(schema=1, origin="synthetic", task="oracle", revision="R", environment="generated",
             unit="ns", clock="CLOCK_MONOTONIC", scenario="B", pair="B", count=n,
             start=str(origin), period=str(period), budget=list(map(str,budget)),
             resolution="1",policy=0,priority=0,events=[],written=8*n,dropped=0)
    wanted=[]
    for index,parts in enumerate(cells):
        r=origin+period*index
        ticks=[r+sum(parts[:i]) for i in range(7)]+[r+sum(budget)]
        assert max(ticks)<=MAX
        for tag,t in zip(KEYS,ticks):
            raw['events'].append([index,tag,str(t)])
        v=ticks[6]-r
        slack=ticks[7]-ticks[6]
        deviations=[x-y for x,y in zip(parts,budget)]
        jitter=(ticks[1]-last_start-period if index else None)
        last_start=ticks[1]
        wanted.append(dict(id=index,spans=parts,total=v,slack=slack,over=max(0,-slack),miss=ticks[6]>ticks[7],
            ipc=ticks[6]-ticks[2],work=parts[3]+parts[1],jitter=jitter,excess=deviations,
            leaders=[i for i,x in enumerate(deviations) if x==max(deviations) and x>0],
            carry=max(0,sum(cells[index-1])-period) if index else None,
            budgetTrials=[sum(budget)-v+x for x in deviations]))
    rng.shuffle(raw['events'])
    return raw,wanted

def check_stats(got,values):
    n=len(values)
    ordered=sorted(values)
    avg=statistics.mean(Fraction(x) for x in values)
    refs=dict(min=min(values),max=max(values),median=statistics.median(values),
              p95=ordered[(95*n+99)//100-1] if n>=20 else None,
              count=n,sum=str(sum(values)))
    for key,ref in refs.items():
        assert got[key]==ref,(key,got[key],ref)
    assert math.isclose(got['mean'],float(avg),rel_tol=3e-16,abs_tol=1e-15)
    assert math.isclose(got['sd'],statistics.pstdev(values),rel_tol=4e-16,abs_tol=1e-15)
    numerator=sum((x-avg)**2 for x in values)*n
    assert got['varianceNumerator']==str(int(numerator))
    assert got['varianceDenominator']==n*n

def cases():
    # Near rollover, equality, a single nanosecond, perfect ties and legitimate carryover.
    for dx in [-1,0,1]:
        yield sample([10]*6,100,[[10,10,10,10,10,10+dx]],MAX-61)
    yield sample([5]*6,60,[[3,4,6,2,63,2],[21,5,1,0,1,0]],2**53+17)
    yield sample([1]*6,100,[[3]*6,[0]*6],0)
    # Near-constant, very large durations exercise catastrophic cancellation.
    yield sample([500000000000]*6,3600000000000,
                 [[0,3599999999999+i%2,0,0,0,0] for i in range(10000)],2**53+1)
    for n in [1,2,3,4,5,17,19,20,21,39,40,41,99,100,201]:
        for trial in range(8):
            p=rng.choice([100,1000000,3600000000000])
            limits=[rng.randint(1,p//8) for _ in range(6)]
            cells=[[rng.randint(0,p//6) for _ in range(6)] for _ in range(n)]
            cells[0]=limits.copy()
            cells[0][trial%6]+=trial%3-1
            yield sample(limits,p,cells,rng.choice([0,2**53+1,MAX-n*p]))

NODE="""
const S=require('./host/engine');
const read=require('node:readline').createInterface({input:process.stdin});
read.on('line',line=>{
  const a=S.parse(line);
  if(!a.complete)throw new Error('invalid reference case');
  const jobs=a.jobs.map(({t,marks,...j})=>{
    const exact=a.jobs[j.id];
    const {id,spans,total,slack,over,miss,ipc,work,jitter,excess,leaders,carry}=j;
    return {id,spans,total,slack,over,miss,ipc,work,jitter,excess,leaders,carry,
      budgetTrials:spans.map((_,i)=>S.substitute(a,exact,i).slack)};
  });
  console.log(JSON.stringify({jobs,response:a.response,ipc:a.ipc}));
});
"""
def main():
    count=jobs=0
    with subprocess.Popen(['node','-e',NODE],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          text=True,encoding='utf8') as child:
        try:
            for raw,want in cases():
                child.stdin.write(json.dumps(raw,separators=(',',':'))+'\n')
                child.stdin.flush()
                line=child.stdout.readline()
                assert line,'node exited before completing the batch'
                actual=json.loads(line)
                for got,ref in zip(actual['jobs'],want,strict=True):
                    assert got==ref,(count,ref,got)
                check_stats(actual['response'],[x['total'] for x in want])
                check_stats(actual['ipc'],[x['ipc'] for x in want])
                count+=1
                jobs+=len(want)
        finally:
            child.stdin.close()
        assert child.wait()==0
    print(f'PASS seed={SEED} captures={count} transactions={jobs} substitutions={6*jobs} distributions={count*2}')
if __name__=='__main__':main()
