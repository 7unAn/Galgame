#!/usr/bin/env python3
"""把 assets/<角色>/ 里的 PNG 打包成 assets/<角色>/pack.js。

双击打开网页时，浏览器不允许动作系统直接读取本地图片，打包成数据后就可以。
换了立绘以后重新运行：python3 tools/pack-art.py
"""
import base64, json, pathlib

assets = pathlib.Path(__file__).resolve().parent.parent / 'assets'
for who in ('xu', 'xinghe', 'sumian'):
    folder = assets / who
    images = {p.stem: 'data:image/png;base64,' + base64.b64encode(p.read_bytes()).decode() for p in sorted(folder.glob('*.png'))}
    if 'normal' not in images:
        print(f'{who}：没有 normal.png，跳过')
        continue
    (folder / 'pack.js').write_text('window.ART_PACK = Object.assign(window.ART_PACK || {}, { ' + who + ': ' + json.dumps(images) + ' });\n')
    print(f'{who}：已打包 ' + '、'.join(images))
