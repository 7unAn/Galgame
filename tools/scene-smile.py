#!/usr/bin/env python3
"""把剧情 CG 里笑得太开的嘴改自然。

  星禾的五张（试衣、舞台、神社、火锅、标题图）：张开的嘴收小
  page-1  知遥在书店大笑：换成不张嘴的笑，鼻子跟着往下一点，说话时只微微张开
  morning-1  知遥早晨逗人：倒竖的粗眉毛放平、收细，嘴角改成两边一起上扬

嘴的形状借用同一套脸的近景 CG（scarf-0 的笑、lap-0 的说话），除掉原来的肤色再乘上这里的肤色，所以不用另外调色。
原图不改，结果写到另一个文件夹；每张图只能处理一次，处理过的不要再当原图用。

用法：python3 tools/scene-smile.py <CG 文件夹> <输出文件夹>
坐标都按 1672 宽写，图片放大后自动换算。
"""
import importlib.util, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

spec = importlib.util.spec_from_file_location('soft_smile', pathlib.Path(__file__).with_name('soft-smile.py'))
soft_smile = importlib.util.module_from_spec(spec); spec.loader.exec_module(soft_smile); cubic = soft_smile.cubic

# 星禾：两眼的距离，然后是 [上嘴唇中点 x, y, 角度, 半宽, 到下唇底的高]；第二组是说话的差分
LAUGH = {
    'fitting-0': (162.1, (842.6, 401.9, -0.315, 39.4, 48.6), (844, 399.6, -0.29, 40.6, 54.3)),
    'title-0': (88.5, (1155.3, 284.2, -0.305, 18.8, 26.4), (1155.5, 284.2, -0.305, 19.3, 27)),
    'hotpot-0': (116.8, (416, 323.5, -0.304, 25.4, 32), (415.8, 319.5, -0.326, 29, 41.6)),
    'shrine-1': (129.0, (803, 294.5, -0.343, 29.5, 37.5), (803, 293.7, -0.343, 30, 38)),
    'stage-1': (214.4, (915, 420, -0.276, 55.3, 49.5), (915, 417.5, -0.269, 57.5, 67)),
}
SIZE, SIZE_TALK = (0.195, 0.235), (0.2, 0.27)  # 收小以后的半宽和高，按两眼的距离算

# 借来的嘴：图名、中心、取多大一块
SMILE, SPEAK = ('scarf-0', (873, 591), (62, 34)), ('lap-0', (869, 588), (62, 46))
PAGE_MOUTH = [(853, 361), (866, 350), (898, 339), (924, 330), (944, 329), (950, 342), (946, 366), (940, 383), (934, 397), (922, 408), (906, 409), (890, 401), (874, 388), (860, 373)]
MORNING_MOUTH = [(841, 306), (850, 299), (868, 293), (886, 286), (899, 284), (903, 290), (899, 303), (888, 314), (874, 321), (858, 318), (846, 312)]
# 眉毛：现在的中线、想要的中线、往上和往下多远恢复原样
MORNING_BROWS = [
    ([(757, 209.5), (770, 211), (785, 214.5), (800, 216), (810, 215.5)], [(757, 214), (770, 208), (785, 202.8), (800, 199.6), (810, 198.8)], 30, 21.5),
    ([(838, 197), (850, 195.5), (862, 191.5), (875, 184.5), (886, 176), (893, 172), (903, 174), (915, 178)], [(838, 190.5), (850, 185.5), (862, 181.3), (875, 177.8), (886, 175.6), (893, 174.8), (903, 175), (915, 177.8)], 26, 14),
]

ease = lambda t: t * t * (3 - 2 * t)
scale = lambda a: a.shape[1] / 1672


def grid(k, left, top, right, bottom):
    """一块区域的切片，和每个像素在 1672 宽坐标里的位置"""
    x0, x1, y0, y1 = (round(v * k) for v in (left, right, top, bottom)); y, x = np.mgrid[y0:y1, x0:x1].astype(float)
    return (slice(y0, y1), slice(x0, x1)), (x + 0.5) / k, (y + 0.5) / k


def sample(a, x, y):
    k = scale(a); return np.clip(cubic(a, x * k - 0.5, y * k - 0.5), 0, 255)


def shrink(a, cx, cy, angle, half, height, sx, sy):
    """以上嘴唇中点为准把张开的嘴收小，牙齿和舌头跟着缩，四周平滑过渡到不动"""
    m = half / 30; fade, near, top, reach = 26 * m, 19 * m, 5 * m, half + 56 * m
    area, x, y = grid(scale(a), cx - reach, cy - reach, cx + reach, cy + height + reach); c, s = np.cos(angle), np.sin(angle); u, v = (x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c
    wide, tall, middle = half * sx + 3 * m, (height * sy + top) / 2 + 2 * m, (height * sy - top) / 2  # 新嘴占的椭圆
    q = np.maximum((np.abs(u / wide) ** 2.4 + np.abs((v - middle) / tall) ** 2.4) ** (1 / 2.4), 1); pu, pv = u / q, middle + (v - middle) / q
    far = np.hypot(u - pu, v - pv); down = np.maximum(0, (v - pv) / np.maximum(far, 1e-6)); w = ease(np.clip(1 - far / (near + (fade - near) * down ** 5), 0, 1))
    u, v = u + (pu / sx - pu) * w, v + np.where(pv > 0, pv / sy - pv, 0) * w; out = a.copy(); out[area] = sample(a, u * c - v * s + cx, u * s + v * c + cy); return out


def fill(a, points, grow=1.0):
    """把多边形里的东西擦掉，按边缘的颜色补成平滑的皮肤"""
    k = scale(a); mask = Image.new('L', a.shape[1::-1]); ImageDraw.Draw(mask).polygon([(x * k, y * k) for x, y in points], fill=255)
    hole = np.asarray(mask.filter(ImageFilter.MaxFilter(2 * round(grow * k) + 1))) > 0; ys, xs = np.nonzero(hole); area = (slice(ys.min() - 6, ys.max() + 7), slice(xs.min() - 6, xs.max() + 7))
    hole = hole[area]; levels, color, weight = [], a[area] * ~hole[..., None], (~hole).astype(float)
    while weight.min() == 0:  # 一层层缩小，直到空洞里都有颜色，再一层层放大回来磨平
        levels.append((color, weight)); yy, xx = np.mgrid[:weight.shape[0], :weight.shape[1]] // 2; small = tuple((n + 1) // 2 for n in weight.shape); w, c = np.zeros(small), np.zeros((*small, 3))
        np.add.at(w, (yy, xx), weight); np.add.at(c, (yy, xx), color); color, weight = c / np.maximum(w, 1e-9)[..., None] * np.minimum(w, 1)[..., None], np.minimum(w, 1)
    now = color / weight[..., None]
    for i, (color, weight) in enumerate(reversed(levels)):
        now = now.repeat(2, 0).repeat(2, 1)[:weight.shape[0], :weight.shape[1]]; empty = weight <= 0; now[~empty] = (color / np.maximum(weight, 1e-9)[..., None])[~empty]
        for _ in range(560 if i == len(levels) - 1 else 60):
            now[empty] = ((np.roll(now, 1, 0) + np.roll(now, -1, 0) + np.roll(now, 1, 1) + np.roll(now, -1, 1)) / 4)[empty]
    out = a.copy(); out[area] = np.where(hole[..., None], now, a[area]); return out


def stamp(a, source, center, size, to, zoom=1.0, turn=0.0, soft=5.0):
    """把 source 里 center 附近的嘴（或鼻子、痣）贴到 to；只贴它和周围皮肤的深浅差别"""
    (cx, cy), (rx, ry) = center, size; ratio = (source + 1) / (fill(source, [(cx - rx, cy - ry), (cx + rx, cy - ry), (cx + rx, cy + ry), (cx - rx, cy + ry)], 0) + 1)
    reach = max(size) * zoom + soft + 4; area, x, y = grid(scale(a), to[0] - reach, to[1] - reach, to[0] + reach, to[1] + reach); c, s = np.cos(turn), np.sin(turn); x, y = x - to[0], y - to[1]
    u, v = (x * c + y * s) / zoom, (-x * s + y * c) / zoom; w = ease(np.clip(-np.maximum(np.abs(u) - rx, np.abs(v) - ry) / soft, 0, 1)); k = scale(source)
    r = cubic(ratio, (u + cx) * k - 0.5, (v + cy) * k - 0.5); r = np.where((np.hypot(u / 34, v / 26) > 1)[..., None], np.minimum(r, 1), r)  # 嘴唇以外只留暗的，不带过来热气和反光
    out = a.copy(); out[area] = np.clip(a[area] * (1 + (r - 1) * w[..., None]), 0, 255); return out


def brow(a, now, want, up, down, thin=0.78, core=4.5, side=10.0):
    """把眉毛从 now 挪到 want，只上下动，竖着的发丝不受影响；thin 是收细的比例"""
    line = lambda points, x: np.interp(x, *np.array(soft_smile.curve(points)).T)
    xs, ys = [p[0] for p in now], [p[1] for p in now + want]; area, x, y = grid(scale(a), min(xs) - side - 2, min(ys) - up - core - 4, max(xs) + side + 2, max(ys) + down + core + 4)
    f, g = line(now, x), line(want, x); r = y - g; w = np.clip(1 - np.where(r < 0, (-r - core) / up, (r - core) / down), 0, 1); ends = ease(np.clip(1 - np.maximum(xs[0] - x, x - xs[-1]) / side, 0, 1))
    out = a.copy(); out[area] = sample(a, x, y - (g - f) * w * ends + (1 / thin - 1) * r * ease(np.clip(1 - np.abs(r) / 11, 0, 1)) * ends); return out


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    source, target = map(pathlib.Path, sys.argv[1:])
    if source.resolve() == target.resolve():
        sys.exit('输出文件夹不能和原图文件夹相同，原图要留着')
    target.mkdir(parents=True, exist_ok=True)
    find = lambda name: next((p for p in (source / f'{name}{ext}' for ext in ('.png', '.webp')) if p.exists()), None)
    read = lambda name: np.asarray(Image.open(find(name)).convert('RGB')).astype(float)

    def write(name, a):
        Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)).save(target / f'{name}.png'); print(name)

    for name, (eyes, rest, talk) in LAUGH.items():
        for part, mouth, (wide, tall) in (('', rest, SIZE), ('-closed', rest, SIZE), ('-talk', talk, SIZE_TALK)):
            if find(name + part):
                write(name + part, shrink(read(name + part), *mouth, min(1, wide * eyes / mouth[3]), min(1, tall * eyes / mouth[4])))
    smile, speak = ([read(m[0]), *m[1:]] if find(m[0]) else None for m in (SMILE, SPEAK))
    for name in ('page-1', 'morning-1'):
        if not (find(name) and smile and speak):
            continue
        for part in ('', '-closed'):
            a = read(name + part)
            if name == 'page-1':
                a = fill(a, PAGE_MOUTH, 1.5); nose = [(847, 296.5), (874, 296.5), (874, 333.5), (847, 333.5)]
                a = stamp(fill(a, nose, 0), a, (860.5, 315), (13.5, 18.5), (861.5, 323), soft=3); mouth = ((898, 368), 0.68, -0.05), ((898, 369), 0.56, -0.02)
            else:
                for line in MORNING_BROWS:
                    a = brow(a, *line)
                a = fill(fill(a, MORNING_MOUTH), [(895, 304), (903, 304), (903, 312), (895, 312)], 0)
                a = stamp(a, read('morning-0'), (894.5, 307.2), (5, 5), (897.5, 308.5), soft=2); mouth = ((870.5, 302), 0.56, -0.075), ((870.5, 303), 0.48, -0.04)  # 痣用 morning-0 的，原来那颗太小
            write(name + part, stamp(a, *smile, *mouth[0]))
            if not part:
                write(name + '-talk', stamp(a, *speak, *mouth[1]))
