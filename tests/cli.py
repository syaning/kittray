#!/usr/bin/env python3
import base64, hashlib, json, pathlib, subprocess, tempfile, zipfile, struct, os, sys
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
        if r['tool'].startswith('pdf-'):
            if 'files' in r['options']:
                for index,f in enumerate(r['options']['files']):
                    vector=tmp/f'vector-{index}.pdf';vector.write_bytes(base64.b64decode(f['bytes']));args+=['--input',str(vector)]
            else:
                vector=tmp/'vector.pdf';vector.write_bytes(base64.b64decode(r['bytes']));args+=['--input',str(vector)]
        elif r['tool'] in ['qr-read' ,'image-resize','image-convert','image-compress','image-icon']:args+=['--input',str(pic)]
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
fixtures=json.loads((root/'tests/fixtures/images.json').read_text())
with tempfile.TemporaryDirectory(dir=root/'.cache') as directory:
    directory=pathlib.Path(directory)
    for key,name in [('transparentPng','你好.png'),('orientedJpeg','portrait.jpg'),('animatedGif','animation.gif')]:
        (directory/name).write_bytes(base64.b64decode(fixtures[key]))
    (directory/'broken.png').write_text('invalid image')
    archive=directory/'images.zip'
    run(['image-convert','--input',str(directory/'你好.png'),'--input',str(directory/'你好.png'),'--input',str(directory/'portrait.jpg'),'--input',str(directory/'broken.png'),'--output',str(archive)],ok=False)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        assert '你好-converted.png' in z.namelist() and '你好-converted-2.png' in z.namelist()
        assert struct.unpack('>II',z.read('portrait-converted.png')[16:24])==(12,24)
        report=json.loads(z.read('report.json'));assert report['succeeded']==3 and report['failed']==1
    run(['image-convert','--input',str(directory/'animation.gif'),'--output',str(directory/'first.png')],ok=False)
    run(['image-convert','--input',str(directory/'animation.gif'),'--set','animation=first','--output',str(directory/'first.png')])
    assert (directory/'first.png').read_bytes()[:8]==b'\x89PNG\r\n\x1a\n'
    run(['image-icon','--input',str(directory/'你好.png'),'--set','sizes=16,32,256','--output',str(directory/'logo.ico')])
    assert struct.unpack('<H',(directory/'logo.ico').read_bytes()[4:6])[0]==3
    p=run(['image-convert','--batch','--input',str(directory/'broken.png'),'--output-mode','json'],ok=False)
    response=json.loads(p.stdout);assert response['output']['data']['failed']==1
    p=run(['image-convert','--batch','--input',str(directory),'--output-mode','json'],ok=False)
    response=json.loads(p.stdout);assert 'regular files' in response['output']['data']['files'][0]['error']
    keep=(directory/'你好.png').read_bytes()
    run(['image-convert','--input',str(directory/'portrait.jpg'),'--input',str(directory/'你好.png'),'--output',str(directory/'你好.png'),'--force'],ok=False)
    assert (directory/'你好.png').read_bytes()==keep
    run(['json','--input',str(directory/'你好.png'),'--input',str(directory/'portrait.jpg')],ok=False)
pdf=json.loads((root/'shared/fixtures/pdf.json').read_text())
with tempfile.TemporaryDirectory(dir=root/'.cache') as directory:
    directory=pathlib.Path(directory);source=directory/'sample.pdf';source.write_bytes(base64.b64decode(pdf['document']))
    password=directory/'password.txt';password.write_text('cli-pdf-secret\n')
    protected=directory/'protected.pdf';decrypted=directory/'decrypted.pdf'
    run(['pdf-security','encrypt','--input',str(source),'--new-password-file',str(password),'--output',str(protected)])
    run(['pdf-security','decrypt','--input',str(protected),'--password-file',str(password),'--output',str(decrypted)])
    assert json.loads(run(['pdf-info'],decrypted.read_bytes()).stdout)['pages']==2
    python=os.environ.get('PDF_TEST_PYTHON',sys.executable)
    checked=json.loads(subprocess.check_output([python,str(root/'tests/pdf-output.py'),'pdf',str(decrypted)]));assert checked['pages']==2 and 'Second page' in checked['text'][1]
    checked=json.loads(subprocess.check_output([python,str(root/'tests/pdf-output.py'),'pdf',str(protected),'cli-pdf-secret']));assert checked['encrypted'] and checked['pages']==2
    run(['pdf-pages','split','--input',str(source),'--output',str(directory/'parts.zip')])
    with zipfile.ZipFile(directory/'parts.zip') as z:assert z.testzip() is None and len(json.loads(z.read('report.json'))['parts'])==2
    keep=password.read_bytes();run(['pdf-security','encrypt','--input',str(source),'--new-password-file',str(password),'--output',str(password),'--force'],ok=False);assert password.read_bytes()==keep
    alias=directory/'alias.pdf';os.link(source,alias);keep=source.read_bytes();run(['pdf-pages','rotate','--input',str(source),'--output',str(alias),'--force'],ok=False);assert source.read_bytes()==keep
    run(['pdf-info','--input',str(directory)],ok=False)
assert len(json.loads(run(['list','--output-mode','json']).stdout)['tools'])==len(json.loads((root/'catalog.json').read_text())['tools'])
assert run(['json','validate','--text','{}']).stdout==b''
report=dict(passed=True,vectors=len(vectors),binaryPipes=True,streamingFileBytes=len(data),overwriteProtection=True,qrRoundtrip=True)
(root/'artifacts').mkdir(exist_ok=True);(root/'artifacts/cli-test-report.json').write_text(json.dumps(report,indent=2)+'\n')
print('CLI:',len(vectors),'semantic vectors, binary pipes, streaming and file protections passed.')
