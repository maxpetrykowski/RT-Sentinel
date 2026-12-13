"""Isolated browser smoke tests and synthetic-only screenshots. No user profile."""
from pathlib import Path
import os,subprocess,sys,tempfile,shutil
from build import ROOT,OUT,render
import re,json

edge=Path(os.environ['ProgramFiles(x86)'])/'Microsoft/Edge/Application/msedge.exe'
chrome=Path(os.environ['ProgramFiles'])/'Google/Chrome/Application/chrome.exe'
browser=chrome if chrome.exists() and '--edge' not in sys.argv else edge
profiling='--profile' in sys.argv
out=OUT/'review'
out.mkdir(exist_ok=True)
def run(profile,page,*args):
    return subprocess.run([str(browser),'--headless','--no-first-run','--no-default-browser-check',
         '--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update',
         '--disable-gpu','--hide-scrollbars','--user-data-dir='+str(profile),'--force-device-scale-factor=1',
         '--virtual-time-budget=6000',*args,page],capture_output=True,timeout=50,check=True).stdout

def suite(tmp,page,w,h,scale):
    import time
    log=tmp/('browser-'+str(w)+'.log')
    args=[str(browser),'--headless','--no-first-run','--no-default-browser-check',
         '--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update',
         '--disable-gpu','--hide-scrollbars','--user-data-dir='+str(tmp/('test-'+str(w))),
         '--force-device-scale-factor='+str(scale),'--window-size=%s,%s'%(w,h),
         '--enable-logging=stderr','--log-level=0',page.as_uri()]
    if browser==edge:
        args[args.index('--enable-logging=stderr')]='--enable-logging'
        args.insert(-1,'--log-file='+str(tmp/('edge-'+str(w)+'.log')))
    if '--contrast' in sys.argv:
        args[1:1]=['--force-high-contrast','--force-prefers-reduced-motion']
    with log.open('wb') as stream:
        proc=subprocess.Popen(args,stdin=subprocess.DEVNULL,stdout=stream,stderr=stream)
        try:
            if browser==edge:log=tmp/('edge-'+str(w)+'.log')
            deadline=time.monotonic()+(75 if profiling else 25)
            while time.monotonic()<deadline:
                match=re.search(rb'RTS_QA_RESULT (.*?) END_RTS',log.read_bytes() if log.exists() else b'')
                if match:return match.group(1).decode(errors='replace')
                if browser!=edge and proc.poll() is not None:break
                time.sleep(.15)
            return 'no result'
        finally:
            if browser==edge:time.sleep(.9)  # bootstrap process may already be gone
            try:proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.terminate()
                proc.wait(timeout=5)

with tempfile.TemporaryDirectory(prefix='rts-qa-',dir=OUT) as d:
    tmp=Path(d)
    exe=tmp/'OfflineQA.exe'
    shutil.copyfile(OUT/exe.name,exe)
    subprocess.run([str(exe),'--verify'],check=True,timeout=12)
    embedded=next(tmp.glob('Sentinel-*.html'))
    payload=embedded.read_bytes()
    if payload!=render():sys.exit('Embedded payload mismatch')
    subprocess.run([str(exe),'--verify'],check=True,timeout=12)
    embedded.write_bytes(b'altered demonstration payload')
    check=subprocess.run([str(exe),'--verify'],timeout=12)
    if check.returncode!=1 or embedded.read_bytes()!=b'altered demonstration payload':
        sys.exit('Launcher accepted or replaced an invalid companion')
    embedded.write_bytes(payload)
    print('PASS portable unpack and payload verification')
    page=tmp/'tests.html'
    if '--display' in sys.argv:
        child=tmp/'display.html'
        child.write_bytes(render('display'))
        suffix='?contrast' if '--contrast' in sys.argv else ''
        failed=False
        for width in [1360,960,600,420,320]:
            page.write_text('<!doctype html><html lang="en"><title>Local width check</title>'
                f'<iframe width="{width}" height="740" title="Offline test" src="display.html{suffix}"></iframe></html>')
            result=suite(tmp,page,width+60,940,1)
            print('requested',width,result,flush=True)
            failed|=not result.startswith('PASS ') or (str(width)+'x') not in result
        sys.exit(int(failed))
    if profiling:
        page.write_bytes(render('profile'))
        summary=suite(tmp,page,1366,850,1)
        if not summary.startswith('PASS '):sys.exit(summary[:250])
        data=json.loads(summary[5:])
        profile=out/('volume-'+browser.stem+'.json')
        profile.write_text(json.dumps(data,indent=2),encoding='utf-8')
        print('PASS',browser.stem,len(data['rows']),'loads of pairs',data['workers'],'workers',data['exceptions'],'exceptions',profile.name)
        sys.exit(0)
    page.write_bytes(render(True))
    for w,h,scale in [(1366,850,1),(960,720,1),(600,800,1),(1280,760,1.5),(420,735,2)]:
        result=suite(tmp,page,w,h,scale)
        print(w,h,scale,result,flush=True)
        if not result.startswith('PASS'):sys.exit(1)
    if '--screens' in sys.argv:
        if browser==edge:sys.exit('Use Chrome for synchronous screenshot generation.')
        views=['overview','incidents','ipc','compare','timeline','guide','sources','report']
        shots=[(v,v,'1440,940') for v in views]
        shots.extend([('welcome','','1440,960'),('contract','contract','1440,960'),('application','audio','1440,1100'),('review','review','1440,940'),('phone','audio','540,1300'),('compact','incidents','1024,810'),('narrow','timeline','600,880'),('slim','incidents','540,1080'),
                      ('receiver','ipc/Q','1440,1060'),('timeout','overview/T','1280,820')])
        for view,route,size in shots:
            shot=tmp/(view+'.png')
            run(tmp/'qa',embedded.as_uri()+'#'+route,'--window-size='+size,'--screenshot='+str(shot))
            if shot.stat().st_size<=20000:sys.exit('Empty image')
            shutil.copyfile(shot,out/shot.name)
            print('Rendered',view)
