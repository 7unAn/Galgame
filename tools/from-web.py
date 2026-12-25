#!/usr/bin/env python3
"""把在线试玩版的图片装进本机版，同时尽量保留本机原图的清晰度。

在线版的图是最新最对的（修过的表情、换过的背景都在里面），但尺寸比本机原图小。
这个脚本逐张比较：先在给出的文件夹里找同一张图的大尺寸原图，和在线版一样的地方用原图，不一样的地方用在线版补上；
找不到对得上的原图，就直接用在线版。

用法：python3 tools/from-web.py <在线包所在的文件夹> <输出文件夹> [原图文件夹 …]
  在线包所在的文件夹   里面是 xu/pack.js、cg/pack.js 这样的一套，和在线版 assets 的结构相同
  输出文件夹           生成 xu/、xinghe/、sumian/、bg/、cg/ 的 PNG，不会改动别的文件夹；已有同名文件时停下
  原图文件夹           可以写多个，连子文件夹一起找，文件名要和图名一样
看过没问题以后，再把输出的 PNG 换进 assets，运行 python3 tools/pack-art.py。
"""
import base64, io, json, pathlib, re, sys

import numpy as np
from PIL import Image, ImageFilter

GROUPS = ('xu', 'xinghe', 'sumian', 'bg', 'cg')
BOXES = dict(line.split(' ', 1) for line in (pathlib.Path(__file__).parent / 'cg-boxes.txt').read_text().splitlines() if line.strip())


def packs(folder):
    """读出在线包里的所有图片：{组: {名字: 图}}"""
    found = {g: {} for g in GROUPS}
    for file in sorted(folder.rglob('*.js')):
        text = file.read_text()
        for m in re.finditer(r'"(\w+)": \{(?="[\w-]+": "data:image)', text):
            group, start = m[1], m.end() - 1
            if group in found:
                found[group].update(json.JSONDecoder().raw_decode(text, start)[0])
    return found


def picture(uri):
    im = Image.open(io.BytesIO(base64.b64decode(uri.split(',', 1)[1])))
    return im.convert('RGBA' if 'A' in im.getbands() else 'RGB')


def flat(im):
    """透明的地方按灰底算，比较时才不会被看不见的颜色干扰"""
    a = np.asarray(im.convert('RGBA'), np.float32)
    k = a[..., 3:] / 255
    return np.concatenate([a[..., :3] * k + 128 * (1 - k), a[..., 3:]], 2)


def zone(name, size):
    """在线版里，CG 的闭眼和说话图只有眼睛和嘴附近是清楚的，只比较那里"""
    if name not in BOXES:
        return None
    k, mask = size[0] / 1672, Image.new('L', size, 0)
    for x, y, w, h in json.loads(BOXES[name]):
        mask.paste(255, tuple(round(v * k) for v in (x - 46, y - 46, x + w + 46, y + h + 46)))
    return mask


def soft(a, r):
    return np.asarray(Image.fromarray(a.clip(0, 255).round().astype('uint8'), 'RGBA').filter(ImageFilter.GaussianBlur(r)), np.float32)


def patch(web, big, area):
    """返回（补好的大图，补了多少，平均差多少）；area 以外的地方不比较"""
    a, b = flat(big.resize(web.size, Image.LANCZOS)), flat(web)
    keep = None if area is None else np.asarray(area) > 0
    gap = np.abs(a - b).max(2)
    # 压缩和缩放只会让细纹理差一点点，又细又散：各自抹匀一点再比，剩下连成片的才是真正改过的地方
    fine = np.abs(soft(a, 1.5) - soft(b, 1.5)).max(2)
    # 脸红变淡这类改动差得少、面积大，单看大片的颜色
    broad = np.abs(soft(a, 6) - soft(b, 6)).max(2)
    if keep is not None:
        for g in (gap, fine, broad):
            g[~keep] = 0
    lump = np.asarray(Image.fromarray(fine.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(3)), np.float32)
    mask = Image.fromarray((((lump > 9) | (broad > 4)) * 255).astype('uint8')).filter(ImageFilter.MaxFilter(15))
    if keep is not None:
        mask = Image.fromarray(np.asarray(mask) * keep)
    share = float((np.asarray(mask) > 0).mean())
    if share:
        edge = mask.filter(ImageFilter.GaussianBlur(4)).resize(big.size, Image.BILINEAR)
        big = Image.composite(web.resize(big.size, Image.LANCZOS), big, edge)
    return big, share, float(gap.mean())


def main():
    source, out, shelves = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), [pathlib.Path(p) for p in sys.argv[3:]]
    originals = {}
    for shelf in shelves:
        for file in shelf.rglob('*.png'):
            originals.setdefault(file.stem, []).append(file)
    for group, images in packs(source).items():
        for name, uri in images.items():
            target = out / group / f'{name}.png'
            if target.exists():
                sys.exit(f'{target} 已经有了，换一个空的输出文件夹再试')
            web, best = picture(uri), None
            for file in originals.get(name, []):
                with Image.open(file) as im:
                    if im.width <= web.width or abs(im.height / im.width - web.height / web.width) > 0.004:
                        continue
                    trial = patch(web, im.convert(web.mode), zone(name, web.size))
                if best is None or trial[2] < best[0][2]:
                    best = (trial, file)
            target.parent.mkdir(parents=True, exist_ok=True)
            if best and best[0][1] < 0.6:
                best[0][0].save(target)
                print(f'{group}/{name}：原图 {best[1]}，补了 {best[0][1]:.1%}')
            else:
                web.save(target)
                print(f'{group}/{name}：直接用在线版')


if __name__ == '__main__':
    main()
