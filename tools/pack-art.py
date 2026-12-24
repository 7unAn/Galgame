#!/usr/bin/env python3
"""把 assets/xu/ 里的 PNG 打包成 assets/xu/pack.js。

双击打开网页时，浏览器不允许动作系统直接读取本地图片，打包成数据后就可以。
换了立绘以后重新运行：python3 tools/pack-art.py
"""
import base64, json, pathlib

folder = pathlib.Path(__file__).resolve().parent.parent / 'assets' / 'xu'
images = {p.stem: 'data:image/png;base64,' + base64.b64encode(p.read_bytes()).decode() for p in sorted(folder.glob('*.png'))}
if 'normal' not in images:
    raise SystemExit(f'没有找到 {folder}/normal.png')
(folder / 'pack.js').write_text('window.ART_PACK = Object.assign(window.ART_PACK || {}, { xu: ' + json.dumps(images) + ' });\n')
print('已打包：' + '、'.join(images))
