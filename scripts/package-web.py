#!/usr/bin/env python3
"""Create a portable ZIP with UTF-8 filenames and Unix executable modes."""
import pathlib,sys,zipfile
source=pathlib.Path(sys.argv[1]).resolve()
target=pathlib.Path(sys.argv[2]).resolve()
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
    for path in sorted(source.rglob('*')):
        if path.is_file():
            archive.write(path,path.relative_to(source).as_posix())
