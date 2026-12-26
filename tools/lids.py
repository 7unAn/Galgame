#!/usr/bin/env python3
"""量每个表情的上睫毛离眼睛中心多远，填进 js/art.js 的 lid。换了立绘或改了 eyes 之后重新量一次。
眨眼时睫毛线从这里开始往下落；起点高了，半眯眼上方会多出一条黑线。

用法：python3 tools/lids.py assets/xu xu"""
import json, pathlib, re, sys
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OPEN = 'normal surprise smile tender shy sad serious teary tease pout sulk jito proud laugh'.split()


def gray(path):
    return np.asarray(Image.open(path).convert('RGB'), float) @ np.array([.299, .587, .114])


def sample(a, x, y):  # 双线性取样
    i, j = np.floor(y).astype(int), np.floor(x).astype(int); v, u = y - i, x - j
    return (a[i, j] * (1 - u) + a[i, j + 1] * u) * (1 - v) + (a[i + 1, j] * (1 - u) + a[i + 1, j + 1] * u) * v


def top(shot, shut, eye, scale):
    """沿眼睛自己的方向从上往下找第一段深色、而且合眼时没有的线，取各列靠上四分之一的位置"""
    cx, cy, w, h, a = eye; us, vs = np.linspace(-w / 2, w / 2, 41), np.arange(-42, 34, .5); u, v = np.meshgrid(us, vs)
    x, y = (cx + u * np.cos(a) - v * np.sin(a)) * scale - .5, (cy + u * np.sin(a) + v * np.cos(a)) * scale - .5
    o, s = sample(shot, x, y), sample(shut, x, y); dark = (o < 95) & (s - o > 45); rows = []
    for col in dark.T:
        hit = [n for n in range(len(vs) - 6) if col[n:n + 6].all()]; rows.append(vs[hit[0]] if hit else np.nan)
    return round(float(np.nanpercentile(rows, 25)))


def main(folder, who):
    src = (ROOT / 'js/art.js').read_text(encoding='utf8'); eyes = json.loads(re.search(r'eyes: (\[\[.*?\]\])', src[src.index(f'CHARS.{who}.art'):]).group(1))
    find = lambda n: next(iter(sorted(pathlib.Path(folder).glob(f'{n}.*')))); shut = gray(find('closed')); scale = shut.shape[1] / 1024
    print('lid: { ' + ', '.join(f'{n}: [{", ".join(str(top(gray(find(n)), shut, e, scale)) for e in eyes)}]' for n in OPEN) + ' }')


if __name__ == '__main__':
    main(*sys.argv[1:3])
