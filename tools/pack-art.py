#!/usr/bin/env python3
"""把图片素材打包成网页能读取的 pack.js。

  assets/xu、xinghe、sumian  三位女主角的立绘差分（透明 PNG，文件名就是表情名；换装写成「服装-表情名」，单独打包到 assets/wear）
  assets/bg                  背景（文件名就是背景名）
  assets/cg                  CG（<编号>-<差分号>.png，闭眼和说话的差分加 -closed、-talk）

双击打开网页时，浏览器不允许动作系统直接读取本地图片，打包成数据后就可以。
装了 Pillow 会先缩到合适尺寸并压成 WebP；没有装就直接打包 PNG，文件较大。
CG 较多，平均分成 pack.js 和 pack2.js 两个文件。
换图以后重新运行：python3 tools/pack-art.py
加上 --web <文件夹> 会另外生成一套较小的 <组>.js（CG 另有 cg2.js），用于在线试玩页，不改动本机的 pack.js。
在线版里，CG 的闭眼和说话差分只用得到眼睛和嘴附近，其余部分糊掉省体积；位置在 tools/cg-boxes.txt，
每行是「文件名 [[左, 上, 宽, 高], ...]」，按 1672 宽的坐标。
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


BOXES = dict(line.split(' ', 1) for line in (pathlib.Path(__file__).parent / 'cg-boxes.txt').read_text().splitlines() if line.strip())


def data(path, limit, quality):
    if Image is None:
        return 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode()
    im = Image.open(path)
    im = im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB')
    if im.width > limit:
        im = im.resize((limit, round(im.height * limit / im.width)), Image.LANCZOS)
    if web and path.parent.name == 'cg' and path.stem in BOXES:
        k, mask = im.width / 1672, Image.new('L', im.size, 0)
        for x, y, w, h in json.loads(BOXES[path.stem]):
            mask.paste(255, tuple(round(v * k) for v in (x - 60, y - 60, x + w + 60, y + h + 60)))
        im = Image.composite(im, im.resize((im.width // 24, im.height // 24), Image.BOX).resize(im.size, Image.BICUBIC), mask)
    out = io.BytesIO()
    im.save(out, 'WEBP', quality=quality, method=4, exact=im.mode == 'RGBA')
    return 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()


def write(pack, groups):
    pack.parent.mkdir(exist_ok=True)
    pack.write_text('(p => { for (const [g, m] of Object.entries(' + json.dumps(groups) + ')) p[g] = Object.assign(p[g] || {}, m); })(window.ART_PACK = window.ART_PACK || {});\n')
    print(f'{pack.name}（{"、".join(groups)}）：{sum(map(len, groups.values()))} 张，{pack.stat().st_size / 1e6:.1f} MB')


wear = {}
for group, limit in (('xu', 1600), ('xinghe', 1600), ('sumian', 1600), ('bg', 2560), ('cg', 2560)):
    folder = assets / group
    files = sorted(folder.glob('*.png'))
    if group not in ('bg', 'cg') and not (folder / 'normal.png').exists():
        print(f'{group}：没有 normal.png，跳过')
        continue
    if not files:
        continue
    size, quality = ((2048, 84) if group in ('bg', 'cg') else (1536, 88)) if web else (limit, 93)
    images = {p.stem: data(p, size, quality) for p in files}
    if group not in ('bg', 'cg'):
        dressed = {n: images.pop(n) for n in list(images) if '-' in n}
        if dressed:
            wear[group] = dressed
    names, parts = list(images), [list(images)]
    if group == 'cg' and len(names) > 1:
        half, size, cut = sum(map(len, images.values())) / 2, 0, 0
        while size < half and cut < len(names) - 1:
            size += len(images[names[cut]])
            cut += 1
        parts = [names[:cut], names[cut:]]
    for i, part in enumerate(parts):
        tail = str(i + 1) if i else ''
        write(web / f'{group}{tail}.js' if web else folder / f'pack{tail}.js', {group: {n: images[n] for n in part}})
if wear:
    write(web / 'wear.js' if web else assets / 'wear' / 'pack.js', wear)
