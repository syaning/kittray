#!/usr/bin/env python3
"""Collect distributable license notices from installed dependency sources."""
import json,pathlib,subprocess
root=pathlib.Path(__file__).resolve().parent.parent
meta=json.loads(subprocess.check_output(['cargo','metadata','--format-version','1','--locked','--offline'],cwd=root))
sections=['# Third-party notices\n\nDependency license texts collected from the locked build dependencies. Some platform-specific and build-time dependencies are included for completeness.\n']
for p in sorted(meta['packages'],key=lambda p:(p['name'],p['version'])):
    if p.get('source') is None:continue
    directory=pathlib.Path(p['manifest_path']).parent
    texts=[]
    license_files=list(directory.iterdir())
    # Hayro redistributes standard-font, CMap, and color-profile assets.
    if p['name'].startswith('hayro') and (directory/'assets').is_dir():
        license_files.extend((directory/'assets').rglob('*'))
    for file in sorted(license_files):
        if file.is_file() and (file.name.upper().startswith(('LICENSE','COPYING','NOTICE')) or (file.parent != directory and file.suffix.lower() in ('','.txt','.md') and 'LICENSE' in file.name.upper())):
            try:texts.append(f'\n{file.relative_to(directory)}\n\n'+file.read_text())
            except UnicodeDecodeError:pass
    sections.append(f"\n## {p['name']} {p['version']}\n\nLicense: {p.get('license') or 'See package source'}\nRepository: {p.get('repository') or ''}\n"+'\n'.join(texts))
node_modules=root/'node_modules/.pnpm'
for manifest in sorted(node_modules.glob('*/node_modules/*/package.json'))+sorted(node_modules.glob('*/node_modules/@*/*/package.json')):
    p=json.loads(manifest.read_text());texts=[]
    for file in sorted(manifest.parent.iterdir()):
        if file.is_file() and file.name.upper().startswith(('LICENSE','COPYING','NOTICE')):
            try:texts.append(f'\n{file.name}\n\n'+file.read_text())
            except UnicodeDecodeError:pass
    if texts:sections.append(f"\n## {p.get('name')} {p.get('version')}\n\nLicense: {p.get('license','See package source')}\n"+'\n'.join(texts))
(root/'THIRD_PARTY_NOTICES.md').write_text('\n'.join(line.rstrip() for line in '\n'.join(sections).splitlines())+'\n')
print('Collected third-party notices')
