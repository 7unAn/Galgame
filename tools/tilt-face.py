#!/usr/bin/env python3
"""把画平了的眉眼和嘴，按人物歪头的角度转回去。

三位女主角的头都有一点歪（知遥两眼连线斜 12.5 度，星禾 9.4 度，木绵 9.8 度），
重画表情时五官容易被画成水平的，贴回脸上就像错了位。这里给每只眼睛（连同眉毛）和嘴各一个小错切加平移，
边缘平滑衰减；只做上下方向的移动，竖着的发丝顺着自己的方向走，不会弯。

用法：python3 tools/tilt-face.py xu 原图.png 输出.png
坐标都按 1024 宽写，图片放大后自动换算。每组：at 旋转中心，c 和 r 影响范围，rot 角度，move 平移，soft 衰减到几倍范围。
"""
import math, sys
import numpy as np
from PIL import Image

JITO = {
    'xu': [
        dict(at=(438, 398), c=(432, 382), r=(46, 40), rot=-10, move=(0, 3), soft=2.0),
        dict(at=(536, 390), c=(540, 372), r=(50, 42), rot=-6, move=(6, -11), soft=2.1, near=(34, 28)),
        dict(at=(503, 468), r=(19, 10), rot=-6, move=(0, -2), soft=1.7),
    ],
    'xinghe': [
        dict(at=(442, 383), c=(434, 366), r=(46, 42), rot=-5, move=(2, 1), soft=1.9, near=(36, 26)),
        dict(at=(550, 374), c=(552, 356), r=(46, 42), rot=-4.5, move=(0, -8), soft=1.9),
        dict(at=(511, 432), r=(16, 10), rot=-5, move=(0, -1), soft=1.7),
    ],
    'sumian': [
        dict(at=(449, 306), c=(444, 290), r=(44, 38), rot=-5, move=(2, 2), soft=1.9, near=(36, 26)),
        dict(at=(551, 297), c=(552, 284), r=(42, 40), rot=-4.5, move=(2, -6), soft=1.9, near=(36, 26)),
        dict(at=(513, 369), r=(18, 10), rot=-5, move=(0, -1), soft=1.7),
    ],
}


def smooth(a, b, v):
    k = np.clip((v - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def field(groups, u, v):
    """每个点要移动多少。横向平移只作用在眼睛附近（near），上下错切作用在整组"""
    dx, dy, total = np.zeros_like(u), np.zeros_like(u), np.zeros_like(u)
    for g in groups:
        (cx, cy), (ex, ey), (rx, ry), (tx, ty) = g['at'], g.get('c', g['at']), g['r'], g['move']
        w = 1 - smooth(1, g['soft'], np.hypot((u - ex) / rx, (v - ey) / ry))
        nx, ny = g.get('near', g['r'])
        dx += (1 - smooth(0.75, 1.25, np.hypot((u - cx) / nx, (v - cy) / ny))) * tx
        dy += w * (math.tan(math.radians(g['rot'])) * np.clip(u - cx, -rx * 1.2, rx * 1.2) + ty)
        total += w
    return dx, dy / np.maximum(1, total)


def cubic(t):
    t = np.abs(t)
    return np.where(t <= 1, 1.5 * t ** 3 - 2.5 * t ** 2 + 1, np.where(t < 2, -0.5 * t ** 3 + 2.5 * t ** 2 - 4 * t + 2, 0))


def tilt(im, groups):
    a, s = np.asarray(im).astype(np.float32), im.width / 1024
    centers = [(g.get('c', g['at']), g['r'], g['soft']) for g in groups]
    x0, x1 = (int(s * f((c[0] + k * r[0] * q) for c, r, q in centers)) + 20 * k for f, k in ((min, -1), (max, 1)))
    y0, y1 = (int(s * f((c[1] + k * r[1] * q) for c, r, q in centers)) + 20 * k for f, k in ((min, -1), (max, 1)))
    y, x = np.mgrid[y0:y1, x0:x1].astype(np.float32) / s
    u, v = x.copy(), y.copy()
    for _ in range(25):  # 反着找每个像素从哪里来
        dx, dy = field(groups, u, v)
        u, v = x - dx, y - dy
    sx, sy = u * s, v * s
    ix, iy = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy, out = (sx - ix)[..., None], (sy - iy)[..., None], np.zeros(x.shape + (a.shape[2],), np.float32)
    for j in range(-1, 3):
        for i in range(-1, 3):
            out += a[iy + j, ix + i] * cubic(fx - i) * cubic(fy - j)
    moved = (np.hypot(x - u, y - v) > 0.02)[..., None]
    a[y0:y1, x0:x1] = np.where(moved, np.clip(out, 0, 255), a[y0:y1, x0:x1])
    return Image.fromarray(a.round().astype(np.uint8), im.mode)


if __name__ == '__main__':
    who, source, target = sys.argv[1:4]
    tilt(Image.open(source).convert('RGBA'), JITO[who]).save(target)
    print(f'{target} 已保存')
