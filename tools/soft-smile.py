#!/usr/bin/env python3
"""把知遥笑的时候的嘴角改自然：左边嘴角原来太平，右边勾得太高，看着像假笑。

做法是给嘴角几个控制点小幅移动，周围平滑过渡，痣、鼻尖和下巴钉住不动；微笑时下眼皮也往上推一点。
大笑的牙齿改成一整条，不画一颗颗的牙缝。原图不改，结果写到另一个文件夹。

用法：python3 tools/soft-smile.py <原图文件夹> <输出文件夹> [文件名前缀，例如 knit-]
文件夹里有立绘就改立绘，有 CG（scarf、lap、morning-1）就改 CG。
坐标按立绘 1024 宽、CG 1672 宽写，图片放大后自动换算。每个点是 [x, y, 右移, 下移]。
"""
import pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PINS = [(529.5, 476.6), (494, 440), (470, 420), (560, 470), (500, 500), (450, 470), (540, 425)]
NORMAL = [(482, 466.7, 1, -2.6), (492, 467.2, 0.3, -0.6), (503, 466.5, 0, 0.5), (514, 463.2, -0.6, 1.1), (524.7, 459.6, -2, 0.6)]
MOUTH = {  # 表情名：(控制点, 钉住的点)
    'normal': (NORMAL, PINS), 'closed': (NORMAL, PINS),
    'smile': ([(474.6, 459.6, 3, -2.2), (487, 462, 1, 0), (499, 461.8, 0, 0.8), (513, 457, -1.5, 2.2), (525.9, 448.6, -5.5, 3.4)], PINS),
    'tender': ([(481.3, 464.7, 1, -2.8), (492, 466, 0.3, -0.6), (503, 466, 0, 0.5), (514, 462.4, -0.6, 1), (524, 458, -2, 0.4)], PINS),
    'bliss': ([(478, 463.6, 1, -3), (490, 465, 0.3, -0.4), (503, 464.5, 0, 0.8), (514, 461, -0.8, 1.6), (523.6, 454.5, -2.6, 1.6)], PINS),
    'talk1': ([(481.3, 468.3, 1, -2.8), (492, 468, 0.3, -0.8), (503, 466, 0, 0.2), (522.8, 460, -1.8, 0.6)], PINS),
    'talk2': ([(480, 462.4, 1, -2), (503, 460, 0, 0.2), (524.4, 456.8, -1.6, 0.8)], PINS),
    'tease': ([(479, 464, 1.5, -1.8), (490, 465, 0.4, -0.2), (503, 463, 0, 0.6), (516, 457, -1.4, 1.8), (529.5, 447, -4.4, 2.4)], [(529, 469.5), *PINS[1:6], (545, 425)]),
    'proud': ([(480.5, 464.4, 1.5, -2), (491, 465.5, 0.4, -0.3), (503, 464.5, 0, 0.6), (516, 459.5, -1.6, 1.6), (525, 453.4, -4.4, 3), (531.9, 444.6, -8.6, 7.6)], [(529, 476), *PINS[1:6], (548, 425)]),
    'laugh': ([(467.5, 458, 1.5, -2), (500, 449, 0, 0.2), (531.9, 444.2, -2.4, 1.6)], [(531, 483), (494, 436), (470, 420), (565, 470), (506, 505), (445, 470), (545, 420)]),
}
# CG：scarf、lap 是近景，脸大约是立绘的 2.3 倍
SCENE = {
    'scarf-0': [(826, 599.5, 3, -6.5), (843, 603, 1, -2), (862, 603, 0, 1), (893, 594, -1.5, 3), (924, 577.5, -5, 2)],
    'scarf-0-talk': [(824, 599.5, 3, -6.5), (843, 601, 1, -2.5), (866, 598, 0, 0.5), (923, 576.5, -4.5, 2)],
    'scarf-1': [(806.5, 590, 5, -5.5), (832, 594.5, 2, -1), (862, 593, 0, 1.5), (896, 581, -3, 4), (924, 562, -9, 6)],
    'scarf-1-talk': [(807.5, 590, 5, -5.5), (836, 591, 2, -1), (866, 587, 0, 0.5), (896, 578, -3, 3), (924, 563, -9, 6)],
    'lap-0': [(818.5, 593, 3, -5.5), (866, 583, 0, 0.5), (921, 562.5, -5, 4)],
    'lap-0-talk': [(817.5, 594, 3, -5.5), (868, 583, 0, 0.5), (925.5, 560.5, -5, 4)],
    'lap-1': [(812, 591, 3, -7), (830, 592.5, 1, -2.5), (848, 590, 0, 0.5), (880, 578.5, -2, 4), (915, 558.5, -6, 4.5)],
    'lap-1-talk': [(813, 592, 3, -7), (832, 592, 1, -3), (856, 587, 0, 0), (914, 559.5, -5, 4)],
    'morning-1': [(845.8, 307.1, 0.4, -0.8), (859.6, 306.9, 0, 0), (873.3, 302.4, 0, 0.3), (887.3, 296.4, -0.6, 1.2), (901.1, 285.1, -2, 3.6)],
    'morning-1-talk': [(846.6, 310.4, 0.2, -1.8), (859.3, 308.4, 0, -0.4), (873, 304, 0, 0), (885.1, 298.6, -0.4, 0.8), (897.8, 290.1, -1.4, 2.2)],
}
# 各场景钉住的点、改动的范围、过渡的远近
AROUND = {
    'scarf': ([(941, 604), (845, 520), (790, 545), (975, 560), (885, 665), (780, 610), (960, 520)], (730, 470, 1010, 700), 30.0),
    'lap': ([(939.5, 607), (830, 500), (765, 530), (985, 560), (880, 670), (770, 600), (950, 505)], (730, 470, 1010, 700), 30.0),
    'morning': ([(899, 307), (845, 262), (818, 290), (935, 285), (885, 340), (825, 325), (915, 255)], (790, 240, 965, 365), 15.0),
}
# 微笑时下眼皮往上推，上眼皮和眼角外侧不动
LIDS = ([(404, 412, 0, -1.3), (418, 413, 0, -2.2), (434, 408, 0, -1.8), (446, 402, 0, -0.9), (522, 386, 0, -1.1), (538, 389, 0, -2.2), (554, 387, 0, -2.2), (570, 382, 0, -1.3)],
        [(385, 404), (392, 392), (404, 386), (420, 383), (440, 384), (455, 392), (455, 410), (440, 424), (418, 430), (398, 428),
         (505, 366), (515, 358), (530, 352), (550, 352), (572, 358), (588, 368), (592, 386), (574, 400), (552, 407), (532, 406), (512, 396)])
# 大笑的牙齿：上沿贴着上嘴唇，下沿是一条弧线；chip 是左下角露出的小白块，涂成嘴里的暗色
UPPER = [(474.6, 454), (477, 452.2), (480, 450.9), (485, 450.1), (490, 449.8), (495, 448.6), (500, 447.5), (508, 446.9), (516, 447.2), (522, 447.6), (526.6, 447.7)]
LOWER = [(526.6, 447.9), (522, 449.3), (516, 451.2), (508, 453.3), (500, 455), (492, 456.1), (485, 456.5), (479, 456), (476.2, 455.2), (474.4, 454.4)]
CHIP = [(483.7, 476.2), (484.4, 472.6), (486.6, 468.6), (487.9, 470.2), (487, 474.4), (487.2, 480.4), (486.2, 480.2), (484.9, 478.6)]


def cubic(a, x, y):
    """在 a 上取小数坐标的颜色，三次插值"""
    h, w = a.shape[:2]; x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - x0, y - y0
    weight = lambda t: ((-0.5 * t + 1) * t * t - 0.5 * t, (1.5 * t - 2.5) * t * t + 1, (-1.5 * t + 2) * t * t + 0.5 * t, (0.5 * t - 0.5) * t * t)
    out = 0
    for j, wy in enumerate(weight(fy)):
        row = np.clip(y0 + j - 1, 0, h - 1)
        out = out + wy[..., None] * sum(wx[..., None] * a[row, np.clip(x0 + i - 1, 0, w - 1)] for i, wx in enumerate(weight(fx)))
    return out


def move(im, points, pins, box, spread=13.0, width=1024):
    """控制点按给定距离移动，中间平滑过渡；只改 box 里的部分"""
    k = im.width / width; left, top, right, bottom = [round(v * k) for v in box]
    c = np.array([*points, *[(*p, 0, 0) for p in pins]], float); near = lambda d: np.exp(-d / (2 * spread * spread))
    weights = np.linalg.solve(near(((c[:, None, :2] - c[None, :, :2]) ** 2).sum(-1)) + 1e-6 * np.eye(len(c)), c[:, 2:])
    y, x = np.mgrid[top:bottom, left:right].astype(float); u, v = (x + 0.5) / k, (y + 0.5) / k; shift = np.zeros((*u.shape, 2))
    for (px, py), w in zip(c[:, :2], weights):
        shift += near((u - px) ** 2 + (v - py) ** 2)[..., None] * w
    shift *= np.clip(np.minimum.reduce([u - box[0], box[2] - u, v - box[1], box[3] - v]) / 8, 0, 1)[..., None] * k
    part = np.asarray(im.crop((left, top, right, bottom))).astype(np.float32); new = cubic(part, x - left - shift[..., 0], y - top - shift[..., 1])
    result = im.copy(); result.paste(Image.fromarray(np.clip(new + 0.5, 0, 255).astype(np.uint8), im.mode), (left, top)); return result


def curve(points, n=24):
    p = np.array(points, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        out += [tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)) for t in np.linspace(0, 1, n, endpoint=False)]
    return out + [tuple(p[-2])]


def teeth(im):
    k, box = im.width / 1024, (464, 440, 534, 490); area = [round(v * k) for v in box]; a = np.asarray(im.crop(area)).astype(np.float32); h, w = a.shape[:2]

    def paint(shape, color, soft):
        m = Image.new('L', (w * 4, h * 4)); ImageDraw.Draw(m).polygon([((x - box[0]) * k * 4, (y - box[1]) * k * 4) for x, y in shape], fill=255)
        m = np.asarray(m.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(soft * k))).astype(np.float32)[..., None] / 255; a[..., :3] = a[..., :3] * (1 - m) + color * m

    upper, lower = curve(UPPER), curve(LOWER); side = np.clip(np.abs(np.linspace(box[0], box[2], w, dtype=np.float32)[None, :, None] - 499) / 27, 0, 1) ** 2.2
    paint(lower + [(x, y + 3.8) for x, y in lower][::-1], np.array([126, 48, 57], np.float32), 0.12)
    paint(upper + lower, np.array([253, 248, 247], np.float32) * (1 - side) + np.array([232, 216, 219], np.float32) * side, 0.1)
    paint(CHIP, np.array([131, 52, 61], np.float32), 0.12)
    result = im.copy(); result.paste(Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8), im.mode), area[:2]); return result


def soften(im, name):
    if name in SCENE:
        return move(im, SCENE[name], *AROUND[name.split('-')[0]], 1672)
    im = move(im, *MOUTH[name], (420, 400, 600, 520))
    if name == 'smile':
        im = move(im, *LIDS, (376, 340, 604, 440))
    return teeth(im) if name == 'laugh' else im


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    source, target, prefix = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else ''
    if source.resolve() == target.resolve():
        sys.exit('输出文件夹不能和原图文件夹相同，原图要留着')
    target.mkdir(parents=True, exist_ok=True)
    for name in [*MOUTH, *SCENE]:
        for path in [source / f'{prefix}{name}{ext}' for ext in ('.png', '.webp')]:
            if path.exists():
                soften(Image.open(path).convert('RGB' if name in SCENE else 'RGBA'), name).save(target / f'{prefix}{name}.png'); print(path.name)
                break
