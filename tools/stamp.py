#!/usr/bin/env python3
"""Gắn mã phiên bản theo nội dung cho mọi file JS (import map trong index.html).

Chạy sau mỗi lần sửa code, trước khi commit:  python3 tools/stamp.py
Nhờ vậy trình duyệt luôn lấy đúng bản mới của từng file, không bị lẫn bản cũ trong bộ nhớ đệm.
"""
import hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

def ver(path):
    return hashlib.sha1(open(path, 'rb').read()).hexdigest()[:10]

files = sorted(os.path.join(d, f).replace(os.sep, '/')
               for d, _, fs in os.walk('js') for f in fs if f.endswith('.js'))
vmap = {p: f'{p}?v={ver(p)}' for p in files}
imap = {'imports': {f'/{p}': f'/{v}' for p, v in vmap.items()}}

html = open('index.html', encoding='utf-8').read()
block = ('<!-- stamp:importmap -->\n  <script type="importmap">' + json.dumps(imap, separators=(',', ':'))
         + '</script>\n  <!-- /stamp:importmap -->')
if '<!-- stamp:importmap -->' in html:
    html = re.sub(r'<!-- stamp:importmap -->.*?<!-- /stamp:importmap -->', block, html, flags=re.S)
else:
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  ' + block, 1)

def fix(m):
    path = m.group(2)
    return m.group(1) + (vmap.get(path, path)) + m.group(3)
html = re.sub(r'(<link rel="modulepreload" href=")(js/[^"?]+)(?:\?v=[^"]*)?(")', fix, html)
html = re.sub(r'(<script type="module" src=")(js/[^"?]+)(?:\?v=[^"]*)?(")', fix, html)
open('index.html', 'w', encoding='utf-8').write(html)
print(f'Đã gắn phiên bản cho {len(files)} file JS.')
