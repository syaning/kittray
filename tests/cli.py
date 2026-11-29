#!/usr/bin/env python3
import base64, hashlib, json, pathlib, subprocess, tempfile
root=pathlib.Path(__file__).resolve().parent.parent
cli=root/'target/release/kittray'
def run(args,stdin=None,ok=True):
    p=subprocess.run([str(cli),*args],input=stdin,capture_output=True)
    assert (p.returncode==0)==ok,(args,p.returncode,p.stdout,p.stderr)
    return p
fixture=run(['qr','text','--text','Hello from kittray','--set','format=png','--set','scale=16','--output-mode','json'])
image=base64.b64decode(json.loads(fixture.stdout)['output']['binary'])
vectors=json.loads((root/'tests/vectors.json').read_text())
with tempfile.TemporaryDirectory(dir=root/'.cache') as tmp:
    tmp=pathlib.Path(tmp);pic=tmp/'qr.png';pic.write_bytes(image)
    for c in vectors:
        r=c['request'];args=[r['tool'],r['op'],'--options',json.dumps(r['options'],ensure_ascii=False),'--secondary',r['secondary'],'--now',r['now'],'--output-mode','json']
        if r['tool'] in ['qr-read','image-resize','image-convert']:args+=['--input',str(pic)]
        else:args+=['--text',r['input']]
        p=run(args,ok=c['ok']);res=json.loads(p.stdout)
        assert res['ok']==c['ok'],c['name']
        if 'text' in c:assert res['output']['text']==c['text'],c['name']
        if 'contains' in c:assert c['contains'] in res['output']['text'],c['name']
    data=bytes(range(256))*14000;src=tmp/'in.bin';src.write_bytes(data)
    assert run(['hash','sha256','--input',str(src)]).stdout.decode().strip()==hashlib.sha256(data).hexdigest()
    assert run(['hash','sha256'],data).stdout.decode().strip()==hashlib.sha256(data).hexdigest()
    assert run(['base64','encode'],data).stdout==base64.b64encode(data)
    assert run(['base64','decode'],b'/w==').stdout==b'\xff'
    run(['base64','encode','--input',str(src),'--output',str(tmp/'out.b64')]);assert (tmp/'out.b64').read_bytes()==base64.b64encode(data)
    run(['base64','decode','--input',str(tmp/'out.b64'),'--output',str(tmp/'out.bin')]);assert (tmp/'out.bin').read_bytes()==data
    run(['base64','decode','--input',str(tmp/'out.b64'),'--output',str(tmp/'out.bin')],ok=False)
    run(['hash','sha256','--input',str(src),'--output',str(src),'--force'],ok=False);assert src.read_bytes()==data
assert len(json.loads(run(['list','--output-mode','json']).stdout)['tools'])==46
assert run(['json','validate','--text','{}']).stdout==b''
report=dict(passed=True,vectors=len(vectors),binaryPipes=True,streamingFileBytes=len(data),overwriteProtection=True,qrRoundtrip=True)
(root/'artifacts').mkdir(exist_ok=True);(root/'artifacts/cli-test-report.json').write_text(json.dumps(report,indent=2)+'\n')
print('CLI:',len(vectors),'semantic vectors, binary pipes, streaming and file protections passed.')
