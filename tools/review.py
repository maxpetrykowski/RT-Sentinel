"""Offline allowlist review. Not a vulnerability database or a rights opinion."""
from pathlib import Path
import re,subprocess,hashlib,base64,ast,sys
root=Path(__file__).resolve().parents[1]
tracked=subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().split('\0')[:-1]
def ensure(ok,why):
    if not ok: raise SystemExit('Review needed: '+why)
for file in tracked:
    path=root/file
    ensure(not path.is_symlink() and (file=='.gitignore' or path.suffix in
        {'.js','.html','.css','.md','.cmd','.sh','.cs','.py','.c','.h'}),file)
    s=path.read_text(encoding='utf-8-sig')
    ensure(not re.search(r'-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30}|sk-[A-Za-z0-9_-]{35}|AKIA[A-Z0-9]{16}',s),file)
    if path.suffix=='.js':
        for name in re.findall(r"""require\(['"]([^'"]+)""",s):
            ensure(name in {'node:timers/promises','./channel','./local','./receiver','./view','./desk','../tools/view','node:events','./frames','./identity','./desk','../tools/identity','../tools/receiver','../tools/frames','../tools/desk','node:stream','node:os','node:tls','node:readline','./measure','../tools/measure','./full','./application','../host/examples','node:crypto','node:fs','node:test','node:assert/strict','node:path','node:child_process','node:perf_hooks','../host/engine','../tools/sentinel'},file)
        ensure(not re.search(r'\bimport\s*(?:\(|[{*])|\brequire\s*\(\s*[^\'"\s]',s),file)
    if path.suffix=='.py':
        for node in ast.walk(ast.parse(s)):
            names=[n.name for n in node.names] if isinstance(node,ast.Import) else []
            if isinstance(node,ast.ImportFrom):names.append(node.module or '')
            ensure(all(n.split('.')[0] in sys.stdlib_module_names or n=='build' for n in names),file)
    if file.startswith('host/'):
        ensure(not re.search(r'\beval\(|new Function\(|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|sessionStorage|indexedDB|https?://|<script[^>]+src=',s),file)
ensure(not any((root/file).exists() for file in ['node_modules','package-lock.json','package.json','requirements.txt','vendor']), 'unexpected dependency')
page=(root/'out/studio.html').read_text(encoding='utf8')
ensure("connect-src 'none'" in page and "script-src 'sha256-" in page and '@@CODE@@' not in page,'page policy')
parts=re.findall('<script>(.*?)</script>',page,flags=re.S)
ensure(len(parts)==1,'expected one inline application script')
digest=base64.b64encode(hashlib.sha256(parts[0].encode('utf8')).digest()).decode('ascii')
ensure(("script-src 'sha256-"+digest+"';") in page,'payload CSP mismatch')
for rule in ["default-src 'none'","worker-src blob:","base-uri 'none'","form-action 'none'","object-src 'none'"]:
    ensure(rule in page,'missing policy directive')
ensure('RTS_QA_RESULT' not in page and 'window.close()' not in page,'test code leaked into application')
print('PASS offline source checks on',len(tracked),'tracked files, zero vendored dependency manifests')
