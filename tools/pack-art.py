#!/usr/bin/env python3
"""把图片素材打包成网页能读取的 .js 文件。

  assets/xu、xinghe、sumian  三位女主角的立绘差分（透明 PNG，文件名就是表情名；换装写成「服装-表情名」）
  assets/bg                  背景（文件名就是背景名）
  assets/cg                  CG（<编号>-<差分号>.png，闭眼的差分加 -closed）

说话时嘴不动，所以张嘴的图（talk1、talk2、CG 的 -talk）留在文件夹里，不打包。

双击打开网页时，浏览器不允许动作系统直接读取本地图片，打包成数据后就可以。
装了 Pillow 会先缩到合适尺寸并压成 WebP；没有装就直接打包 PNG，文件较大。
打包结果（前五个开场就要用，由 bookstore.html 载入；其余等标题出来再由 js/later.js 载入）：

  xu/pack.js、xinghe/pack.js、sumian/pack.js、bg/pack.js  立绘和背景
  cg/title.js                                             标题图
  cg/pack.js、pack2.js、pack3.js                          剧情 CG，按剧情先后分成三份
  cg/near.js、near2.js                                    近景 CG
  cg/roam.js                                              自由行动的 CG（编号以 k_ 开头）
  wear/pack.js、pack2.js、pack3.js                        知遥、星禾、木绵换的衣服

换图以后重新运行：python3 tools/pack-art.py
加上 --web <文件夹> 会在那个文件夹里生成同样结构、尺寸较小的一套，用于在线试玩页，不改动本机的包。
在线版里，CG 的闭眼差分只用得到眼睛附近，其余部分糊掉省体积；位置在 tools/cg-boxes.txt，
每行是「文件名 [[左, 上, 宽, 高], ...]」，按 1672 宽的坐标，由 node tools/cg-boxes.js 从 js/cg-art.js 算出来。
"""
import base64, io, json, pathlib, sys

try:
    from PIL import Image
except ImportError:
    Image = None
    print('没有找到 Pillow，直接打包 PNG（读取会慢一些）')

assets = pathlib.Path(__file__).resolve().parent.parent / 'assets'
web = pathlib.Path(sys.argv[sys.argv.index('--web') + 1]) if '--web' in sys.argv else None
BOXES = dict(line.split(' ', 1) for line in (pathlib.Path(__file__).parent / 'cg-boxes.txt').read_text().splitlines() if line.strip())
NEAR = {'scarf', 'lap', 'collar', 'paint', 'foam', 'ribbon'}  # 近景 CG 的编号
FIRST = [('cg/pack', {'hotpot', 'page', 'snow'}), ('cg/pack2', {'fitting', 'latte', 'rules'})]  # 第一夜就要用的剧情 CG，其余放进 cg/pack3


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


def write(name, group, images):
    pack = (web or assets) / f'{name}.js'
    pack.parent.mkdir(parents=True, exist_ok=True)
    pack.write_text('(p => { for (const [g, m] of Object.entries(' + json.dumps({group: images}) + ')) p[g] = Object.assign(p[g] || {}, m); })(window.ART_PACK = window.ART_PACK || {});\n')
    print(f'{name}.js：{len(images)} 张，{pack.stat().st_size / 1e6:.1f} MB')


def halves(name, group, images):
    """按大小平均分成两个文件：name.js 和 name2.js"""
    total, done, parts = sum(map(len, images.values())), 0, ({}, {})
    for n, u in images.items():
        parts[done * 2 >= total][n] = u
        done += len(u)
    write(name, group, parts[0])
    write(name + '2', group, parts[1])


for group, limit in (('xu', 1600), ('xinghe', 1600), ('sumian', 1600), ('bg', 2560), ('cg', 2560)):
    folder = assets / group
    files = [p for p in sorted(folder.glob('*.png')) if p.stem.split('-')[-1] not in ('talk', 'talk1', 'talk2')]
    if group not in ('bg', 'cg') and not (folder / 'normal.png').exists():
        print(f'{group}：没有 normal.png，跳过')
        continue
    if not files:
        continue
    size, quality = ((2048, 84) if group in ('bg', 'cg') else (1536, 88)) if web else (limit, 93)
    images = {p.stem: data(p, size, quality) for p in files}
    if group == 'cg':
        title = {n: images.pop(n) for n in list(images) if n.startswith('title-')}
        near = {n: images.pop(n) for n in list(images) if n.split('-')[0] in NEAR}
        roam = {n: images.pop(n) for n in list(images) if n.startswith('k_')}
        write('cg/title', group, title)
        for name, ids in FIRST:
            write(name, group, {n: images.pop(n) for n in list(images) if n.split('-')[0] in ids})
        write('cg/pack3', group, images)
        halves('cg/near', group, near)
        if roam:
            write('cg/roam', group, roam)
        continue
    dressed = {n: images.pop(n) for n in list(images) if group != 'bg' and '-' in n}
    write(f'{group}/pack', group, images)
    if dressed:
        write({'xu': 'wear/pack', 'xinghe': 'wear/pack2', 'sumian': 'wear/pack3'}[group], group, dressed)
