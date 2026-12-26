"""成图没落在线稿上时，按控制点把人物挪过去，再贴回空房间。

用法：python3 tools/figure/align.py 配置.json 成图.png 空房间.png 抠图前缀 输出.png [线稿.png]
例子：tools/figure/hotpot-align.json。坐标都按 1672 宽写。
  layers  每人一层：points 是 [成图里的点, 线稿上的点]，box 是这一层管到的范围 [左, 上, 右, 下]，rigid 是原样贴在最上面、不许变形的多边形（碗、手）。
  front   前景里虚化的肩膀：outline 是现在的外缘，target 是线稿上的外缘，anchors 是不能乱跑的点。
抠图是每人一张灰度图「前缀-名字.png」。给了线稿就再存一张叠上线稿的「输出-线稿.jpg」，用来逐处核对。
需要 numpy、scipy、Pillow。"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_dilation, gaussian_filter, map_coordinates

WIDTH = 1672


def ramp(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def polygon(size, points, q, blur, grow=0.0):
    """软边多边形，0 到 1。先画两倍大再缩小，边缘才顺"""
    m = Image.new('L', (size[0] * 2, size[1] * 2))
    d, p = ImageDraw.Draw(m), [(x * q * 2, y * q * 2) for x, y in points]
    d.polygon(p, fill=255)
    if grow:
        d.line(p + [p[0]], fill=255, width=round(grow * 4 * q), joint='curve')
    return np.asarray(m.resize(size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255


def field(source, target, xs, ys, power=1.35):
    """刚性的移动最小二乘：目标图里的点 → 成图里的位置"""
    p, t, v = np.array(source, float), np.array(target, float), np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
    w = 1 / (((v[:, None] - t[None]) ** 2).sum(2) + 1e-6) ** power
    total = w.sum(1, keepdims=True)
    tc, pc = (w[..., None] * t[None]).sum(1) / total, (w[..., None] * p[None]).sum(1) / total
    th, ph = t[None] - tc[:, None], p[None] - pc[:, None]
    a = (w * (th * ph).sum(2)).sum(1)
    b = (w * (th[..., 0] * ph[..., 1] - th[..., 1] * ph[..., 0])).sum(1)
    n = np.maximum(np.hypot(a, b), 1e-9)
    c, s, r = a / n, b / n, v - tc
    return (c * r[:, 0] - s * r[:, 1] + pc[:, 0]).reshape(xs.shape), (s * r[:, 0] + c * r[:, 1] + pc[:, 1]).reshape(xs.shape)


def warp(image, points, q, step=8):
    h, w = image.shape[:2]
    gy, gx = np.mgrid[0:h + step:step, 0:w + step:step]
    fx, fy = field([p for p, _ in points], [t for _, t in points], gx / q, gy / q)
    yy, xx = np.mgrid[0:h, 0:w]
    x, y = (map_coordinates(f, [yy / step, xx / step], order=1) * q for f in (fx, fy))
    color = [map_coordinates(image[..., c], [y, x], order=3, mode='nearest') for c in range(3)]
    return np.stack(color + [map_coordinates(image[..., 3], [y, x], order=1)], -1), np.hypot(x - xx, y - yy) / q


def clean_room(image, room, people, q):
    """空房间按这张成图的颜色对一次，人物挪开后露出来的地方才接得上"""
    base = np.asarray(room.resize((image.shape[1], image.shape[0]), Image.LANCZOS), np.float32)
    outside = (~binary_dilation(people > .02, iterations=round(6 * q))).astype(np.float32)
    diff, num, den = np.clip(image - base, -50, 50), np.zeros_like(base), np.zeros(people.shape, np.float32)
    for size, gain in ((12, 1), (36, .05), (110, .002)):
        num += gain * np.stack([gaussian_filter(diff[..., c] * outside, size * q) for c in range(3)], -1)
        den += gain * gaussian_filter(outside, size * q)
    return base + num / np.maximum(den, 1e-5)[..., None]


def move_people(image, room, mattes, layers, q):
    h, w = image.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y, out, plate = (xx + .5) / q, (yy + .5) / q, image.copy(), clean_room(image, room, np.maximum.reduce(list(mattes.values())), q)
    for layer in layers:
        raw, (left, _, right, bottom) = mattes[layer['name']], layer['box']
        side = (ramp(x, left - 1, left + 1) if left > 0 else 1) * (1 - ramp(x, right, right + 6) if right < WIDTH else 1)
        moved, shift = warp(np.concatenate([image, (np.clip((raw - .12) / .5, 0, 1) * side)[..., None] * 255], -1), layer['points'], q)
        alpha = np.clip(moved[..., 3] / 255, 0, 1)
        new = plate * (1 - alpha[..., None]) + moved[..., :3] * alpha[..., None]
        spread = Image.fromarray((raw * 255).astype('uint8')).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1))
        near = np.clip(np.maximum(np.asarray(spread, np.float32) / 255 - .02, alpha) * 30, 0, 1)  # 旧轮廓外面那一圈也要换成房间，不然会留一条虚线
        inside = ramp(x, left, left + 3) * (1 - ramp(x, right - 3, right) if right < WIDTH else 1) * (1 - ramp(y, bottom - 30, bottom))
        hit = near * inside * np.clip(shift * 3 - .3, 0, 1)
        if layer.get('rigid'):
            hit = hit * (1 - polygon((w, h), layer['rigid'], q, 1, .8))
        out = out * (1 - hit[..., None]) + new * hit[..., None]
    return out


def move_front(image, front, q, smoothing=.05):
    w, top = round(380 * q), round(600 * q)
    part = image[top:, :w]
    h = part.shape[0]
    source = np.array(front['outline'] + [p for p, _ in front['anchors']], float) / 100
    target = np.array(front['target'] + [t for _, t in front['anchors']], float) / 100
    back = RBFInterpolator(target, source, kernel='thin_plate_spline', smoothing=smoothing)
    step, (gy, gx) = 16, np.mgrid[0:h + 16:16, 0:w + 16:16]
    place = back(np.stack([gx.ravel() / q / 100, (gy.ravel() / q + 600) / 100], 1)) * 100
    yy, xx = np.mgrid[0:h, 0:w]
    x = map_coordinates(place[:, 0].reshape(gx.shape) * q, [yy / step, xx / step], order=1)
    y = map_coordinates((place[:, 1].reshape(gx.shape) - 600) * q, [yy / step, xx / step], order=1)
    first, *rest = front['outline']
    edge = [(-40, first[1] - 5)] + [(a - 2.4, b + 2.4) for a, b in rest] + [(rest[-1][0], 985), (-40, 985)]
    matte = np.pad(polygon((w, h), [(a, b - 600) for a, b in edge], q, 2.2 * q), ((0, 200), (200, 0)), mode='edge')
    alpha = ramp(map_coordinates(matte, [np.clip(y, 0, h + 199), np.clip(x, -199, w - 1) + 200], order=1, mode='nearest'), 0, 1)[..., None]
    moved = np.stack([map_coordinates(part[..., c], [y, np.abs(x)], order=3, mode='reflect') for c in range(3)], -1)
    out = image.copy()
    out[top:, :w] = part * (1 - alpha) + moved * alpha
    return out


def overlay(image, lines):
    """线稿的黑线变红、中轴线变蓝，叠在成图上"""
    a, s = np.asarray(image, np.float32), np.asarray(lines.convert('RGB').resize(image.size, Image.LANCZOS), np.float32)
    for mask, color in ((np.clip((165 - s.max(2)) / 70, 0, 1), (255, 24, 60)), (np.clip((s[..., 2] - s[..., 0] - 30) / 50, 0, 1), (0, 150, 255))):
        k = np.asarray(Image.fromarray((mask * 255).astype('uint8')).filter(ImageFilter.MaxFilter(3)), np.float32)[..., None] / 255 * .93
        a = a * (1 - k) + np.array(color, np.float32) * k
    return Image.fromarray(a.clip(0, 255).astype('uint8'))


def main(config, picture, room, prefix, output, lines=None):
    setup, image = json.loads(Path(config).read_text(encoding='utf-8')), Image.open(picture).convert('RGB')
    q, mattes = image.width / WIDTH, {}
    for f in Path(prefix).parent.glob(Path(prefix).name + '-*.png'):
        mattes[f.stem[len(Path(prefix).name) + 1:]] = np.asarray(Image.open(f).convert('L').resize(image.size, Image.BICUBIC), np.float32) / 255
    out = move_people(np.asarray(image, np.float32), Image.open(room).convert('RGB'), mattes, setup['layers'], q)
    if setup.get('front'):
        out = move_front(out, setup['front'], q)
    result = Image.fromarray(out.clip(0, 255).round().astype('uint8'))
    result.save(output)
    if lines:
        small = result.resize((WIDTH, round(result.height / q)), Image.LANCZOS)
        overlay(small, Image.open(lines)).save(Path(output).with_name(Path(output).stem + '-线稿.jpg'), quality=93)


if __name__ == '__main__':
    if len(sys.argv) not in (6, 7):
        sys.exit(__doc__)
    main(*sys.argv[1:])
