import json
from pathlib import Path
root=Path(__file__).resolve().parent.parent
cat=json.loads(root.joinpath('catalog.json').read_text())
cases=[]
pdf=json.loads(root.joinpath('shared/fixtures/pdf.json').read_text())
image=json.loads(root.joinpath('tests/fixtures/images.json').read_text())['transparentPng']
for t in cat['tools']:
    opts={f['id']:f['default'] for f in t['options']}
    for o in t['operations']:
        r=dict(tool=t['id'],op=o['id'],input=t['sample'],secondary=t['secondary'] or '',options=opts.copy(),now='2026-11-28T12:00:00Z')
        if t['id']=='timestamp' and o['id']=='to-unix':r['input']='2026-11-28T12:00:00Z'
        if t['id']=='cron':r['options']['start']='2026-11-28T12:00:00Z'
        if o['id']=='decode':r['input']={'base64':'SGVsbG8sIOS4lueVjA==','hex':'48 65 6c 6c 6f','unicode':'\\u4f60\\u597d','url-codec':'hello%20world','html-entity':'&lt;b&gt;hello&lt;/b&gt;'}.get(t['id'],r['input'])
        if t['id']=='lines' and o['id']=='split':r['input']='apple, banana, orange'
        if t['category']=='pdf':
            r['bytes']=pdf['document']
            if t['id']=='pdf-pages' and o['id']=='merge':r['options']['files']=[{'bytes':pdf['document']},{'bytes':pdf['document']}]
            if t['id']=='pdf-pages' and o['id']=='delete':r['options']['pages']='1'
            if t['id']=='pdf-images' and o['id']=='to-pdf':r['bytes']=image
            if t['id']=='pdf-security':
                r['options']['newPassword']=pdf['password']
                if o['id']=='decrypt':r['bytes']=pdf['encrypted'];r['options']['password']=pdf['password']
        cases.append(dict(name=f"{t['id']}/{o['id']}",request=r,ok=True))
# Semantic assertions beyond merely executing all operations.
def case(name,tool,input,op='',options=None,text=None,contains=None,ok=True):
    c=dict(name=name,request=dict(tool=tool,op=op,input=input,secondary='',options=options or {},now='2026-11-28T12:00:00Z'),ok=ok)
    if text is not None:c['text']=text
    if contains is not None:c['contains']=contains
    cases.append(c)
case('sha256 known vector','hash','hello',options={'algorithm':'sha256'},text='2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
case('md5 empty bytes','hash','',options={'algorithm':'md5'},text='d41d8cd98f00b204e9800998ecf8427e')
case('base64 unicode','base64','你好',text='5L2g5aW9')
case('base64 preserves newline','base64','hello\n',text='aGVsbG8K')
case('strict padding','base64','aA','decode',ok=False)
case('binary decode','base64','/w==','decode',contains='Non-UTF-8')
case('json large integer','json','{"n":9007199254740993123456789}','minify',text='{"n":9007199254740993123456789}')
case('json duplicate','json','{"a":1,"a":2}',ok=False)
case('json nested duplicate','json','{"a":{"x":1,"x":2}}',ok=False)
case('json invalid','json','{"a":}',ok=False)
case('json high precision','json','{"n":0.12345678901234567890123456789}','minify',contains='0.12345678901234567890123456789')
case('json key order','json','{"z":1,"a":2}','minify',text='{"z":1,"a":2}')
case('json missing pointer','json','{"a":1}','path',{'path':'/missing'},ok=False)
case('negative epoch ns','timestamp','-1','from-unix',{'unit':'ns'},contains='1969-12-31T23:59:59.999999999')
case('epoch shanghai','timestamp','0','from-unix',{'unit':'ms','timezone':'Asia/Shanghai'},contains='1970-01-01T08:00:00+08:00')
case('ambiguous DST','timestamp','2026-11-01 01:30:00','to-unix',{'timezone':'America/New_York'},ok=False)
case('missing DST','timestamp','2026-03-08 02:30:00','to-unix',{'timezone':'America/New_York'},ok=False)
case('invalid date','timestamp','2026-02-30','to-unix',ok=False)
case('precision loss','timestamp','1970-01-01T00:00:00.001Z','to-unix',{'unit':'s'},ok=False)
case('decimal precision','calculator','0.1 + 0.2',text='0.3')
case('calculator precedence','calculator','-2^2 + 3*4',text='8')
case('calculator right exponent','calculator','2^3^2',text='512')
case('calculator div zero','calculator','1/0',ok=False)
case('calculator code blocked','calculator','process.exit()',ok=False)
case('units m km','units','1000',options={'from':'m','to':'km'},text='1')
case('units freezing','units','32',options={'from':'F','to':'C'},text='0')
case('cross dimension','units','1',options={'from':'m','to':'kg'},ok=False)
case('radix signed','radix','ff',options={'from':16,'width':8,'signed':True},contains='"decimal": "-1"')
case('radix overflow','radix','256',options={'from':10,'width':8},ok=False)
case('crc standard','crc','123456789',contains='cbf43926')
case('unicode surrogate','unicode','\\ud83d\\udc4b','decode',text='👋')
case('unicode unpaired surrogate','unicode','\\ud83d','decode',ok=False)
case('form plus','url-codec','a+b%2Bc','decode',{'mode':'form'},text='a b+c')
case('url malformed percent','url-codec','a%ZZ','decode',ok=False)
case('dedup order','lines','b\na\nb\nc','dedup',text='b\na\nc')
case('money basic','money','10001.05',contains='壹万零壹元零伍分')
case('money zero','money','0',contains='零元整')
case('money invalid precision','money','1.234',ok=False)
case('money half-up','money','1.235',options={'rounding':'half-up'},contains='壹元贰角肆分')
case('ip v6 zero','ip','::/0',contains='340282366920938463463374607431768211456')
case('invalid regex','regex','hello',options={'pattern':'('},ok=False)
case('unique impossible','random','',options={'count':3,'length':1,'charset':'ab','unique':True},ok=False)
case('password too short','password','',options={'length':1},ok=False)
case('cron unix sunday zero','cron','0 0 * * 0',options={'dialect':'unix5','start':'2026-11-28T00:00:00Z','count':1},contains='2026-11-29T00:00:00+00:00')
case('cron unix weekday range','cron','0 9 * * 1-5',options={'dialect':'unix5','start':'2026-11-28T00:00:00Z','count':1},contains='2026-11-30T09:00:00+00:00')
case('cron unix dom dow OR','cron','0 0 1 * 0',options={'dialect':'unix5','start':'2026-11-28T00:00:00Z','count':2},contains='2026-11-29T00:00:00+00:00')
case('cron month names','cron','0 0 1 JUL *',options={'dialect':'unix5','start':'2026-01-01T00:00:00Z','count':1},contains='2026-07-01T00:00:00+00:00')
case('leap second rejected','timestamp','2016-12-31T23:59:60Z','to-unix',ok=False)
case('hmac rfc vector','hmac','Hi There',options={'algorithm':'sha256','key':'0b'*20,'keyFormat':'hex'},text='b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7')
case('crc castagnoli','crc','123456789',options={'variant':'castagnoli'},contains='e3069283')
case('color rgb','color','rgb(255, 0, 0)',contains='#ff0000')
case('color hsl','color','hsl(120, 100%, 50%)',contains='#00ff00')
case('csv quoted delimiter','csv','name,note\nAlice,"hello, world"',contains='hello, world')
case('toml invalid','toml','x = ',ok=False)
case('toml datetime string mapping','toml','created = 2026-11-29T10:00:00Z','inspect',text='{\n  "created": "2026-11-29T10:00:00Z"\n}')
case('toml nonfinite conversion','data-convert','a = nan',options={'from':'toml','to':'json'},ok=False)
case('http Chinese search','http-status','资源不存在',contains='"code": 404')
case('temperature checked overflow','units','79228162514264337593543950335',options={'from':'C','to':'F'},ok=False)
case('barcode length limit','barcode','A'*129,ok=False)
case('json yaml numeric mapping','data-convert','{"a":123}',options={'from':'json','to':'yaml'},text='a: 123\n')
case('json yaml precision rejection','data-convert','{"a":0.1234567890123456789012345}',options={'from':'json','to':'yaml'},ok=False)
root.joinpath('tests/vectors.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2)+'\n')
print(len(cases),'shared test vectors')
