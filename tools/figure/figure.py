#!/usr/bin/env python3
"""画人体结构线稿：重画 CG 里的人物之前，先用这个把姿势、透视和头身比例定下来，再照着线稿出图。

做法是在三维里摆人台，镜头用场景自己的，所以坐着、歪头、手伸向镜头这些透视都是算出来的，
不拿站着的立绘去量。人台只有头、颈、躯干、手臂和手，没有细节；蓝线是脸的中线、眼睛的高度和身体中线。

用法：python3 tools/figure/figure.py 姿势.json 输出文件夹 [--room 空房间.png] [--scale 0.5] [人名 …]
  输出 room.png（坐在房间里，桌上的东西挡在人前面）和 body.png（完整的身体，白底）。
  摆姿势时用 --scale 0.5，几秒一次；定稿用 --scale 1，大约一分钟。
  后面写人名就只画这几个人，方便单独调。
  需要 numpy、scipy、Pillow。例子见 tools/figure/hotpot.json。

姿势文件的单位是厘米：x 向右，y 向上（0 是桌面），z 向里（0 是桌子的远边）。
  camera  f 焦距（像素），center 地平线和画面中线的交点，eye 镜头的位置
  table   桌子远边在画面里的 y，table_top 之外的地方不挡人
  front   桌上的东西的轮廓，画在人前面：["ellipse",[x0,y0,x1,y1]]、["polygon",[[x,y],…]]、["round",[x0,y0,x1,y1],圆角]
  people  每个人：
    pelvis          盆骨的位置
    torso chest head 腰、胸、头各自再转多少度：[转向, 前倾, 歪]。转向正数朝画面右边，前倾正数朝镜头，歪正数倒向画面右边
    s hs            身体和头的大小，1 是身高 163 厘米左右的女性
    armR armL       右手在画面左边。写 wrist（手腕）和 pole（肘尖朝哪边），或者直接写 elbow 和 wrist
      up            肩膀抬高几厘米，托腮、举手时用
      hand          d 手指朝向，n 手背朝向，side 拇指在哪一侧（1 或 -1），curl 三节手指各弯多少度，
                    spread 手指张开，thumb 拇指往外、往手心各多少
    props           ["stick",起点,终点,粗,尾端粗]、["bowl",碗口中心,半径]、["ball",中心,[三个方向的半径]]
  shapes  镜头这一侧只露出一点的人，直接用几个形状拼：["ell",中心,半径,[转向,前倾,歪],部位,融合]、["cone",起点,终点,粗,粗,部位,融合]
"""
import argparse
import json
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter

HIT = 0.03          # 离表面多近算碰到（厘米）
FAR = 260.0
INK = np.array([28, 26, 34], np.float32)
BLUE = np.array([40, 110, 220], np.float32)


def unit(v):
    return v / np.linalg.norm(v)


def turn(yaw=0, pitch=0, roll=0):
    """转向、前倾、歪（度）变成旋转矩阵；人台正面朝着镜头。"""
    y, p, r = np.deg2rad([yaw, pitch, roll])
    Y = np.array([[np.cos(y), 0, -np.sin(y)], [0, 1, 0], [np.sin(y), 0, np.cos(y)]])
    P = np.array([[1, 0, 0], [0, np.cos(p), np.sin(p)], [0, -np.sin(p), np.cos(p)]])
    R = np.array([[np.cos(r), np.sin(r), 0], [-np.sin(r), np.cos(r), 0], [0, 0, 1]])
    return R @ Y @ P


class Camera:
    def __init__(self, spec, size):
        self.f = float(spec['f'])
        self.cx, self.cy = spec['center']
        self.eye = np.array(spec['eye'], float)
        self.w, self.h = size

    def project(self, p):
        d = p[2] - self.eye[2]
        return self.cx + self.f * (p[0] - self.eye[0]) / d, self.cy + self.f * (self.eye[1] - p[1]) / d

    def rays(self, xs, ys, scale):
        d = np.stack([((xs + .5) / scale - self.cx) / self.f,
                      -((ys + .5) / scale - self.cy) / self.f,
                      np.ones(xs.shape)], -1).reshape(-1, 3)
        return d / np.linalg.norm(d, axis=1, keepdims=True)


class Figure:
    """一组圆锥、椭球和圆角方块，按顺序融合成一个身体。"""

    def __init__(self):
        self.shapes = []
        self.head = self.head_turn = self.head_size = None
        self.chest = self.chest_turn = None

    def cone(self, a, b, r1, r2, part, blend=0):
        self.shapes.append(('cone', np.array(a, float), np.array(b, float), r1, r2, part, blend))

    def ell(self, c, r, R, part, blend=0):
        self.shapes.append(('ell', np.array(c, float), np.array(r, float), np.array(R, float), None, part, blend))

    def box(self, c, half, radius, R, part, blend=0):
        self.shapes.append(('box', np.array(c, float), np.array(half, float), np.array(R, float), radius, part, blend))

    def distance(self, P, parts=False):
        """P 到身体表面的距离；parts 为真时再返回每个点最近的是哪个形状。"""
        P = P.astype(np.float32)
        total = near = which = None
        for n, (kind, a, b, c, e, part, blend) in enumerate(self.shapes):
            if kind == 'cone':
                axis = b - a
                h = np.clip(((P - a) @ axis) / (axis @ axis), 0, 1)
                d = np.linalg.norm(P - a - h[:, None] * axis, axis=1) - (c + (e - c) * h)
            elif kind == 'ell':
                q = (P - a) @ c
                k0 = np.linalg.norm(q / b, axis=1)
                k1 = np.linalg.norm(q / (b * b), axis=1)
                d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
                if part == 'bowl':
                    d = np.maximum(d, P[:, 1] - a[1])
            else:
                q = np.abs((P - a) @ c) - b
                d = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - e
            d = d.astype(np.float32)
            if total is None:
                total = d.copy()
            elif blend > 0:
                h = np.maximum(blend - np.abs(total - d), 0) / blend
                total = np.minimum(total, d) - h * h * blend * .25
            else:
                total = np.minimum(total, d)
            if parts:
                if near is None:
                    near, which = d.copy(), np.zeros(len(P), np.int16)
                else:
                    m = d < near
                    near[m], which[m] = d[m], n
        return (total, which) if parts else total


def bend(shoulder, wrist, upper, fore, pole):
    """已知肩和手腕，算出手肘：肘尖朝 pole，够不着时手臂伸直。"""
    v = wrist - shoulder
    reach = min(np.linalg.norm(v), (upper + fore) * .995)
    u = unit(v)
    a = (upper ** 2 - fore ** 2 + reach ** 2) / (2 * reach)
    h = np.sqrt(max(upper ** 2 - a * a, 0))
    q = pole - shoulder
    return shoulder + u * a + unit(q - u * (q @ u)) * h, shoulder + u * reach


def add_hand(fig, wrist, spec, part, k):
    d = unit(np.array(spec['d'], float))
    n = np.array(spec['n'], float)
    n = unit(n - d * (n @ d))
    t = np.cross(d, n) * spec.get('side', 1)            # 朝拇指那一侧
    curl = spec.get('curl', (20, 25, 20))
    curls = curl if np.ndim(curl[0]) else [curl] * 4    # 可以四根手指分开写
    spread, thumb = spec.get('spread', 0), spec.get('thumb', (.5, .3))
    fig.box(wrist + d * 4.6 * k, np.array([3.1, 3.4, .75]) * k, .8 * k, np.stack([t, d, n], 1), part, 1.2)
    bones = [(3.6, 2.3, 1.9), (4.0, 2.6, 2.0), (3.7, 2.4, 1.9), (2.9, 1.9, 1.6)]
    for lengths, off, angles in zip(bones, (2.6, .9, -.85, -2.5), curls):
        a = wrist + d * 8.1 * k + t * off * k
        out = unit(d + t * spread * (off / 2.6))
        total = 0
        for j, (length, angle) in enumerate(zip(lengths, angles)):
            total += np.deg2rad(angle)
            b = a + (out * np.cos(total) - n * np.sin(total)) * length * k
            fig.cone(a, b, (.82 - .08 * j) * k, (.76 - .1 * j) * k, part, .35)
            a = b
    a = wrist + d * 2.6 * k + t * 2.6 * k
    b = a + unit(d * .75 + t * thumb[0] - n * thumb[1]) * 3.6 * k
    c = b + unit(d + t * (thumb[0] - .55) - n * thumb[1] * 1.3) * 2.9 * k
    fig.cone(a, b, 1.15 * k, .95 * k, part, .8)
    fig.cone(b, c, .95 * k, .72 * k, part, .4)


def build_person(o):
    fig = Figure()
    s, hs = o.get('s', 1.0), o.get('hs', 1.0)
    torso = turn(*o['torso'])
    pelvis = np.array(o['pelvis'], float)
    low = lambda v: pelvis + torso @ np.array(v, float)
    waist = low((0, 17 * s, 0))
    chest = torso @ turn(*o.get('chest', (0, 0, 0)))
    up = lambda v: waist + chest @ (np.array(v, float) * s)

    fig.ell(low((0, 3, 1)), (12.6 * s, 8.5 * s, 8.2 * s), torso, 'pelvis', 3.5)
    fig.ell(low((0, 14 * s, .5)), (9.6 * s, 8.5 * s, 6.9 * s), torso, 'waist', 4)
    fig.ell(up((0, 14.5, 0)), (11.9 * s, 14.6 * s, 8.3 * s), chest, 'chest', 4)
    fig.ell(up((0, 13.2, -5.2)), (10.2 * s, 6.0 * s, 4.6 * s), chest, 'chest', 4)

    neck, skull = up((0, 29.0, .9)), up((0, 36.5, -.6))
    face = chest @ turn(*o['head'])
    fig.cone(up((0, 24.5, 1.5)), neck, 6.0 * s, 4.3 * s, 'neck', 4)
    fig.cone(neck, skull, 4.2 * s, 4.05 * s, 'neck', 1.6)
    centre = skull + face @ (np.array([0, 9.3, -1.6]) * hs)
    on = lambda v: centre + face @ (np.array(v, float) * hs)
    fig.ell(on((0, 2.2, 1.0)), np.array([8.75, 9.2, 9.4]) * hs, face, 'head', 0)
    fig.ell(on((0, -3.4, -2.4)), np.array([7.2, 7.0, 6.6]) * hs, face, 'head', 2.6)
    fig.cone(on((0, -6.6, -3.6)), on((0, -9.6, -5.2)), 4.5 * hs, 1.7 * hs, 'head', 2.6)

    for side, name in ((-1, 'R'), (1, 'L')):
        arm = o['arm' + name]
        shoulder = up((side * 13.4, 25.0 + arm.get('up', 0), 1.0 - arm.get('fwd', 0)))
        wrist = np.array(arm['wrist'], float)
        if 'elbow' in arm:
            elbow = shoulder + unit(np.array(arm['elbow'], float) - shoulder) * 27.5 * s
            wrist = elbow + unit(wrist - elbow) * 22.8 * s
        else:
            elbow, wrist = bend(shoulder, wrist, 27.5 * s, 22.8 * s, np.array(arm['pole'], float))
        mid = elbow + (wrist - elbow) * .35
        fig.cone(up((side * 4.5, 27.6, 1.4)), shoulder + np.array([0, 1.2, 0]), 2.9 * s, 3.0 * s, 'girdle', 3.2)
        fig.ell(shoulder, (4.15 * s, 4.3 * s, 4.15 * s), chest, 'shoulder' + name, 1.5)
        fig.cone(shoulder, elbow, 3.75 * s, 3.0 * s, 'upper' + name, 1.2)
        fig.ell(elbow, (3.05 * s,) * 3, np.eye(3), 'elbow' + name, .6)
        fig.cone(elbow, mid, 3.0 * s, 3.15 * s, 'fore' + name, 1)
        fig.cone(mid, wrist, 3.1 * s, 1.95 * s, 'fore' + name, 1)
        add_hand(fig, wrist, arm['hand'], 'hand' + name, .96 * s)

    for kind, a, *rest in o.get('props', ()):
        if kind == 'stick':
            fig.cone(a, rest[0], rest[1], rest[-1], 'prop')
        elif kind == 'bowl':
            fig.ell(a, (rest[0], rest[0] * .62, rest[0]), np.eye(3), 'bowl')
        elif kind == 'ball':
            fig.ell(a, rest[0], np.eye(3), 'prop')

    fig.head, fig.head_turn, fig.head_size = centre, face, hs
    fig.chest, fig.chest_turn = up((0, 14.5, 0)), chest
    return fig


def build_shapes(shapes):
    fig = Figure()
    for kind, a, b, c, d, *rest in shapes:
        if kind == 'ell':
            fig.ell(a, b, turn(*c), d, *rest)
        else:
            fig.cone(a, b, c, d, *rest)
    return fig


def march(fig, cam, scale, start):
    """从镜头往外走，找到每个像素碰到的表面。返回一小块画面，不是整张。"""
    pts = [cam.project(p) for s in fig.shapes for p in ((s[1], s[2]) if s[0] == 'cone' else (s[1],))]
    pts, margin = np.array(pts), 150
    x0, y0 = np.maximum((pts.min(0) - margin) * scale, 0).astype(int)
    x1, y1 = np.minimum((pts.max(0) + margin) * scale, (cam.w * scale, cam.h * scale)).astype(int)
    ys, xs = np.mgrid[y0:y1, x0:x1]
    dirs = cam.rays(xs, ys, scale)
    t = np.full(len(dirs), float(start))
    alive, hit = np.arange(len(dirs)), np.zeros(len(dirs), bool)
    for _ in range(70):
        d = fig.distance(cam.eye + dirs[alive] * t[alive, None])
        t[alive] += np.maximum(d, .01) * .92
        done = d < HIT
        hit[alive[done]] = True
        alive = alive[~done & (t[alive] < FAR)]
        if not len(alive):
            break
    idx = np.flatnonzero(hit)
    P = cam.eye + dirs[idx] * t[idx, None]
    step = np.eye(3) * .05
    N = np.stack([fig.distance(P + e) - fig.distance(P - e) for e in step], 1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    _, which = fig.distance(P, True)
    names = sorted({s[5] for s in fig.shapes})
    ids = np.array([names.index(s[5]) for s in fig.shapes])
    shape = xs.shape
    depth, part = np.full(shape, np.inf, np.float32), np.full(shape, -1, np.int16)
    normal, point = np.zeros(shape + (3,), np.float32), np.zeros(shape + (3,), np.float32)
    depth.ravel()[idx], part.ravel()[idx] = t[idx], ids[which]
    normal.reshape(-1, 3)[idx], point.reshape(-1, 3)[idx] = N, P
    return dict(x0=x0, y0=y0, depth=depth, normal=normal, point=point, part=part, names=names)


def render(job):
    name, spec, camera, size, scale = job
    near = 'shapes' in spec
    fig = build_shapes(spec['shapes']) if near else build_person(spec)
    return name, near, fig, march(fig, Camera(camera, size), scale, 30 if near else 105)


def spread_of(a, size=3):
    return maximum_filter(a, size) - minimum_filter(a, size)


def guide_lines(fig, r, part, px):
    """蓝线：脸的中线、眼睛的高度、身体中线和胸腰的两条横线。"""
    near = lambda v, width: np.clip(1 - np.abs(v) / width, 0, 1)
    out = np.zeros(part.shape, np.float32)
    if fig.head is None:
        return out
    h = (r['point'] - fig.head) @ fig.head_turn / fig.head_size
    face = (part == r['names'].index('head')) & (h[..., 2] < 0)
    out = face * np.maximum(near(h[..., 0], px * 2), near(h[..., 1] + 2.4, px * 2))
    c = (r['point'] - fig.chest) @ fig.chest_turn
    body = np.isin(part, [r['names'].index(n) for n in ('chest', 'waist', 'pelvis')])
    return np.maximum(out, body * np.maximum.reduce([
        near(c[..., 0], px * 2), near(c[..., 1] - 1.0, px * 1.7) * .8, near(c[..., 1] + 11, px * 1.7) * .8]))


def draw(results, cam, scale, room=None, table=None, front=()):
    """把每个人画成线稿。有 room 时淡淡垫在后面，桌子和桌上的东西挡住人。"""
    w, h = round(cam.w * scale), round(cam.h * scale)
    grey = None if room is None else np.asarray(room.convert('RGB').resize((w, h), Image.LANCZOS), np.float32).mean(2)
    base = np.full((h, w), 255.0) if grey is None else 255 - (255 - grey) * .16
    page = np.repeat(base[..., None], 3, 2).astype(np.float32)
    zbuf = np.full((h, w), np.inf, np.float32)
    behind = np.full((h, w), np.inf)
    if table is not None:                               # 桌面离镜头多远，比它更远的部分看不见
        ys, xs = np.mgrid[0:h, 0:w]
        py, px = (ys + .5) / scale, (xs + .5) / scale
        dz = np.where(py > cam.cy + 1, cam.eye[1] * cam.f / np.maximum(py - cam.cy, 1), 1e9)
        slant = np.sqrt(1 + ((px - cam.cx) / cam.f) ** 2 + ((py - cam.cy) / cam.f) ** 2)
        behind = np.where((cam.eye[2] + dz <= 0) & (py > table), dz * slant, np.inf)
    light = unit(np.array([-.45, .75, -.5]))
    nearest = np.zeros((h, w), bool)
    for _, close, fig, r in results:
        ph, pw = r['depth'].shape
        box = np.s_[r['y0']:r['y0'] + ph, r['x0']:r['x0'] + pw]
        seen = np.isfinite(r['depth'])
        if not close:
            seen &= r['depth'] <= behind[box] + .5
        part = np.where(seen, r['part'], -1)
        depth = np.where(seen, r['depth'], 400)
        tone = np.clip(212 + 41 * np.clip(r['normal'] @ light, 0, 1), 0, 253)
        n, crease = r['normal'], np.zeros((ph, pw), bool)
        crease[1:] |= (n[1:] * n[:-1]).sum(-1) < .5
        crease[:, 1:] |= (n[:, 1:] * n[:, :-1]).sum(-1) < .5
        outline = (spread_of(depth) > 1.6 / scale ** .5).astype(np.float32)
        inner = ((spread_of(part) > 0) | crease) & seen
        ink = np.maximum(gaussian_filter(outline, .8 * scale) * 1.5,
                         gaussian_filter(inner.astype(np.float32), .7 * scale) * .55)
        ink = np.clip(ink, 0, 1)[..., None]
        blue = guide_lines(fig, r, part, np.maximum(depth / cam.f, 1e-3) / scale * .75)[..., None] * .75
        a = seen[..., None] * .95
        o = page[box] * (1 - a) + tone[..., None] * a
        o = o * (1 - blue) + BLUE * blue
        o = o * (1 - ink) + INK * ink
        top = (depth < zbuf[box]) & (seen | (ink[..., 0] > .05))
        page[box] = np.where(top[..., None], o, page[box])
        zbuf[box] = np.minimum(zbuf[box], depth)
        if close:
            nearest[box] |= seen
    if grey is not None and front:
        mask = Image.new('L', (cam.w, cam.h), 0)
        d = ImageDraw.Draw(mask)
        for kind, pts, *more in front:
            if kind == 'ellipse':
                d.ellipse(pts, fill=255)
            elif kind == 'polygon':
                d.polygon([tuple(p) for p in pts], fill=255)
            else:
                d.rounded_rectangle(pts, more[0], fill=255)
        m = np.asarray(mask.resize((w, h), Image.LANCZOS), np.float32) / 255
        m = np.where(maximum_filter(nearest, 3), 0, m)[..., None]
        page = page * (1 - m) + (255 - (255 - grey) * .38)[..., None] * m
    return Image.fromarray(np.clip(page, 0, 255).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser(description='画人体结构线稿', epilog='用法和姿势文件的写法见脚本开头')
    ap.add_argument('pose')
    ap.add_argument('out')
    ap.add_argument('names', nargs='*', help='只画这几个人')
    ap.add_argument('--room', help='没有人的场景图，大小和姿势文件里的 size 一样')
    ap.add_argument('--scale', type=float, default=.5)
    a = ap.parse_args()
    with open(a.pose, encoding='utf-8') as f:
        spec = json.load(f)
    unknown = set(a.names) - set(spec['people'])
    if unknown:
        ap.error('姿势文件里没有：' + '、'.join(sorted(unknown)))
    jobs = [(k, v, spec['camera'], spec['size'], a.scale)
            for k, v in spec['people'].items() if not a.names or k in a.names]
    with ProcessPoolExecutor(min(len(jobs), os.cpu_count() or 1)) as pool:
        results = list(pool.map(render, jobs))
    cam = Camera(spec['camera'], spec['size'])
    os.makedirs(a.out, exist_ok=True)
    draw(results, cam, a.scale).save(os.path.join(a.out, 'body.png'))
    if a.room:
        room = Image.open(a.room)
        draw(results, cam, a.scale, room, spec.get('table'), spec.get('front', ())).save(os.path.join(a.out, 'room.png'))


if __name__ == '__main__':
    main()
