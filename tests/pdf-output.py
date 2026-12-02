"""Independent PDF/ZIP inspection for CLI and browser regression outputs."""
import json, pathlib, struct, sys, zipfile
from pypdf import PdfReader

def inspect(source, password=None):
    reader=PdfReader(source,strict=True)
    encrypted=reader.is_encrypted
    if encrypted:
        if password is None:return dict(encrypted=True)
        assert reader.decrypt(password), 'Password did not decrypt output'
    return dict(encrypted=encrypted,pages=len(reader.pages),text=[p.extract_text() for p in reader.pages],rotation=[p.rotation for p in reader.pages],title=(reader.metadata or {}).get('/Title'),boxes=[[float(x) for x in p.mediabox] for p in reader.pages])

mode,path=sys.argv[1:3]
if mode=='pdf':
    result=inspect(path,sys.argv[3] if len(sys.argv)>3 else None)
else:
    import io
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        result=dict(names=z.namelist(),report=json.loads(z.read('report.json')),pdf={},png={})
        for name in z.namelist():
            if name.endswith('.pdf'):result['pdf'][name]=inspect(io.BytesIO(z.read(name)))
            elif name.endswith('.png'):result['png'][name]=list(struct.unpack('>II',z.read(name)[16:24]))
print(json.dumps(result,ensure_ascii=False))
