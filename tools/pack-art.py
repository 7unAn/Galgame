#!/usr/bin/env python3
"""把图片素材打包成网页能读取的 pack.js。

  assets/xu、xinghe、sumian  三位女主角的立绘差分（透明 PNG，文件名就是表情名）
  assets/bg                  背景（文件名就是背景名）
  assets/cg                  CG（<编号>-<差分号>.png，闭眼和说话的差分加 -closed、-talk）

双击打开网页时，浏览器不允许动作系统直接读取本地图片，打包成数据后就可以。
装了 Pillow 会先缩到合适尺寸并压成 WebP；没有装就直接打包 PNG，文件较大。
换图以后重新运行：python3 tools/pack-art.py
加上 --web <文件夹> 会另外生成一套较小的 <组>.js，用于在线试玩页，不改动本机的 pack.js。
"""
import base64, io, json, pathlib, sys

try:
    from PIL import Image
except ImportError:
    Image = None
    print('没有找到 Pillow，直接打包 PNG（读取会慢一些）')

assets = pathlib.Path(__file__).resolve().parent.parent / 'assets'
web = pathlib.Path(sys.argv[sys.argv.index('--web') + 1]) if '--web' in sys.argv else None
if web:
    web.mkdir(parents=True, exist_ok=True)


def data(path, limit):
    if Image is None:
        return 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode()
    im = Image.open(path)
    im = im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB')
    if im.width > limit:
        im = im.resize((limit, round(im.height * limit / im.width)), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, 'WEBP', quality=84 if web else 93, method=4, exact=im.mode == 'RGBA')
    return 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()


for group, limit in (('xu', 1600), ('xinghe', 1600), ('sumian', 1600), ('bg', 2560), ('cg', 2560)):
    folder = assets / group
    files = sorted(folder.glob('*.png'))
    if group not in ('bg', 'cg') and not (folder / 'normal.png').exists():
        print(f'{group}：没有 normal.png，跳过')
        continue
    if not files:
        continue
    images = {p.stem: data(p, min(limit, {'bg': 1672, 'cg': 1672}.get(group, 1024)) if web else limit) for p in files}
    pack = web / f'{group}.js' if web else folder / 'pack.js'
    pack.write_text('window.ART_PACK = Object.assign(window.ART_PACK || {}, { ' + group + ': ' + json.dumps(images) + ' });\n')
    print(f'{group}：{len(images)} 张，{pack.stat().st_size / 1e6:.1f} MB：' + '、'.join(images))
