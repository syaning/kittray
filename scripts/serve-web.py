#!/usr/bin/env python3
"""Portable static local preview for the released web folder (standard library only)."""
import functools
import http.server
import os
import pathlib
import socketserver
import webbrowser

root = pathlib.Path(__file__).resolve().parent
if not (root / 'index.html').exists():
    root = root.parent / 'web' / 'dist'
class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm':'application/wasm', '.js':'text/javascript'}
handler = functools.partial(Handler, directory=str(root))
port = int(os.environ.get('KITTRAY_PORT', '4173'))
server = None
for candidate in range(port, port+20):
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', candidate), handler)
        port = candidate
        break
    except OSError:
        continue
if server is None:
    raise SystemExit('No available local preview port')
url = f'http://127.0.0.1:{port}'
print(f'kittray: {url}\nPress Ctrl+C to stop.\n',flush=True)
webbrowser.open(url)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
