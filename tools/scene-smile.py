#!/usr/bin/env python3
"""把剧情 CG 里画得不自然的小地方改好。

  星禾的四张（试衣、舞台、神社、标题图）：笑得太开的嘴收小
  page-1  知遥在书店大笑：换成不张嘴的笑，鼻子跟着往下一点，说话时只微微张开
  星禾露牙大笑的五张（试衣、舞台、神社、火锅、画星星）：左右各一颗小虎牙，画星星那张原来只有右边一颗
  latte-1  木绵的左眉：末端分叉的空心线换成一笔两头尖的眉毛
  hotpot  木绵领子上的一粒灰点擦掉

知遥那张的嘴借用同一套脸的近景 CG（scarf-0 的笑、lap-0 的说话），除掉原来的肤色再乘上这里的肤色，所以不用另外调色。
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
    'shrine-1': (129.0, (803, 294.5, -0.343, 29.5, 37.5), (803, 293.7, -0.343, 30, 38)),
    'stage-1': (214.4, (915, 420, -0.276, 55.3, 49.5), (915, 417.5, -0.269, 57.5, 67)),
}
SIZE, SIZE_TALK = (0.195, 0.235), (0.2, 0.27)  # 收小以后的半宽和高，按两眼的距离算

# 借来的嘴：图名、中心、取多大一块
SMILE, SPEAK = ('scarf-0', (873, 591), (62, 34)), ('lap-0', (869, 588), (62, 46))
PAGE_MOUTH = [(853, 361), (866, 350), (898, 339), (924, 330), (944, 329), (950, 342), (946, 366), (940, 383), (934, 397), (922, 408), (906, 409), (890, 401), (874, 388), (860, 373)]
# 星禾的小虎牙：每颗是牙根左、右、牙尖，牙根在整排牙的下沿上
FANGS = {
    'fitting-0': [((819.2, 413.2), (825.6, 412.2), (822.5, 417.2)), ((855.8, 402.6), (861.4, 401.3), (859.6, 406.0))],
    'fitting-0-talk': [((818.8, 413.9), (825.4, 412.7), (822.3, 417.8)), ((855.6, 402.6), (861.2, 401.2), (859.4, 406.0))],
    'stage-1': [((890.6, 435.1), (898.6, 433.5), (894.9, 440.3)), ((932, 423.7), (939.6, 421.3), (937.3, 428.3))],
    'stage-1-talk': [((889.6, 432.3), (897.6, 430.9), (893.9, 437.5)), ((929.4, 421.3), (937, 418.9), (934.7, 425.9))],
    'shrine-1': [((784.6, 304.3), (790, 302.2), (788.0, 307.2)), ((813.2, 294.4), (818, 293.6), (816.6, 297.7))],
    'shrine-1-talk': [((784.4, 303.6), (789.8, 301.7), (787.8, 306.6)), ((812, 294.2), (816.8, 293), (815.4, 297.3))],
    'hotpot-0': [((385.8, 295.4), (390, 294.4), (388.1, 297.9)), ((407, 291.6), (411, 290.7), (409.7, 294.0))],
    'hotpot-0-talk': [((385.8, 295.4), (390, 294.4), (388.1, 297.8)), ((406, 291.7), (410, 290.8), (408.7, 293.9))],
}
LONE_FANGS = {'paint-1': ((914.5, 678.7), (929, 674.2), (925, 689.6)), 'paint-1-talk': ((914.5, 677.8), (929, 672.8), (925, 688.6))}  # 没有整排牙，牙根在上唇线上
# 木绵的左眉：原来那条的上沿和下沿，新眉毛的中线和半宽
LATTE_TOP = [(609.5, 240.5), (614, 238.6), (620, 235), (628, 231), (636, 227.6), (645, 224.2), (651, 221.4), (655, 219.9), (661.5, 219.9)]
LATTE_LOW = [(609.5, 243.6), (614, 242.6), (620, 241), (628, 239.4), (636, 236.4), (645, 232.6), (655, 228), (661.5, 226)]
LATTE_BROW = [(609, 242.6, 0.55), (616, 239.6, 0.9), (624, 236.4, 1.5), (633, 232.6, 1.85), (642, 228.9, 1.6), (650, 225.6, 0.95), (656.5, 223.4, 0.15)]
SPECK = [(1361, 366.9), (1359.9, 368.2), (1358.5, 368.3), (1357.7, 367.2), (1357.8, 365.6), (1358.9, 364.2), (1360.3, 364.1), (1361.1, 365.2)]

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


def paint(a, points, color, soft=0.37):
    """填一个多边形，边缘平滑"""
    k = scale(a); p = np.array(points) * k; (x0, y0), (x1, y1) = np.floor(p.min(0) - 4).astype(int), np.ceil(p.max(0) + 4).astype(int); mask = Image.new('L', ((x1 - x0) * 8, (y1 - y0) * 8))
    ImageDraw.Draw(mask).polygon([((x - x0) * 8, (y - y0) * 8) for x, y in p], fill=255); w = np.asarray(mask.resize((x1 - x0, y1 - y0), Image.BOX).filter(ImageFilter.GaussianBlur(soft * k)))[..., None] / 255
    out = a.copy(); out[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - w) + np.array(color, float) * w; return out


def fang(a, left, right, tip, line, white, edge, tooth=1.6, blunt=0.62):
    """一颗小虎牙：先画大一圈的深色边，再填白。tooth 是牙根往上盖进整排牙多少，blunt 是牙尖的圆度"""
    left, right, tip = (np.array(p, float) for p in (left, right, tip)); u = (right - left) / np.hypot(*(right - left)); up = np.array([u[1], -u[0]])

    def shape(g):
        t, r = tip - up * g, blunt + g * 0.5; a0, b0, a1, b1 = left - u * g, t - u * r + up * r, t + u * r + up * r, right + u * g; bend = lambda p, q, d: [tuple((1 - n) ** 2 * p + 2 * n * (1 - n) * ((p + q) / 2 + u * d) + n * n * q) for n in np.linspace(0, 1, 9)]
        return bend(a0, b0, -0.35) + [tuple(t)] + bend(a1, b1, 0.35)

    return paint(paint(a, shape(edge), line), [tuple(left + up * tooth)] + shape(0) + [tuple(right + up * tooth)], white)


def lone_fang(a, left, right, tip):
    """单独挂在上唇下面的虎牙：画完把唇线和它以上的部分换回原样"""
    new = fang(a, left, right, tip, (66, 14, 20), (251, 243, 239), 1.35, 0); (x0, y0), (x1, y1) = left, right; area, x, y = grid(scale(a), x0 - 12, y1 - 12, x1 + 12, tip[1] + 12)
    below = ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / np.hypot(x1 - x0, y1 - y0); w = np.clip((below - 1) / 0.8 + 0.5, 0, 1)[..., None]; out = a.copy(); out[area] = a[area] * (1 - w) + new[area] * w; return out


def latte_brow(a):
    """把旧眉毛换成上下两边的头发（顺着发丝的斜度接过来），再画一笔新的"""
    line = lambda points, x: np.interp(x, *zip(*points)); area, x, y = grid(scale(a), 609, 217, 662, 246); top, low, slope = line(LATTE_TOP, x), line(LATTE_LOW, x), 0.12 + (x - 610) * 0.0045; w = ease(np.clip((y - top) / (low - top), 0, 1))[..., None]
    hair = sample(a, x - slope * (y - top), top) * (1 - w) + sample(a, x + slope * (low - y), low) * w; near = lambda d, n: np.clip(d / n, 0, 1); w = (near(y - top, 0.8) * near(low - y, 0.8) * near(x - 610, 2) * near(661.3 - x, 0.8))[..., None]
    a = a.copy(); a[area] = a[area] * (1 - w) + hair * w; x, y, h = np.array([np.interp(np.linspace(0, 6, 61), range(7), c) for c in zip(*LATTE_BROW)]); return paint(a, [*zip(x, y - h), *zip(x[::-1], (y + h)[::-1])], (47, 32, 45), 0.41)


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

    def bite(name, a):
        for tooth in FANGS.get(name, []):
            a = fang(a, *tooth, (96, 34, 34), (252, 247, 246), 0.7)
        return a

    for name, (eyes, rest, talk) in LAUGH.items():
        for part, mouth, (wide, tall) in (('', rest, SIZE), ('-closed', rest, SIZE), ('-talk', talk, SIZE_TALK)):
            if find(name + part):
                write(name + part, bite(name + part, shrink(read(name + part), *mouth, min(1, wide * eyes / mouth[3]), min(1, tall * eyes / mouth[4]))))
    if find('page-1') and all(find(m[0]) for m in (SMILE, SPEAK)):
        smile, speak = ([read(m[0]), *m[1:]] for m in (SMILE, SPEAK)); nose = [(847, 296.5), (874, 296.5), (874, 333.5), (847, 333.5)]
        for part in ('', '-closed'):
            a = fill(read('page-1' + part), PAGE_MOUTH, 1.5); a = stamp(fill(a, nose, 0), a, (860.5, 315), (13.5, 18.5), (861.5, 323), soft=3); write('page-1' + part, stamp(a, *smile, (898, 368), 0.68, -0.05))
            if not part:
                write('page-1-talk', stamp(a, *speak, (898, 369), 0.56, -0.02))
    for name in (n + part for n in ('hotpot-0', 'hotpot-1', 'paint-1', 'latte-1') for part in ('', '-closed', '-talk')):
        if not find(name):
            continue
        if name.startswith('hotpot'):
            write(name, bite(name, fill(read(name), SPECK, 0)))
        elif name in LONE_FANGS:
            write(name, lone_fang(read(name), *LONE_FANGS[name]))
        elif name.startswith('latte'):
            write(name, latte_brow(read(name)))
