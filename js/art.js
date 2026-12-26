/* 人物绘制：所有角色由代码逐帧绘制，因此眨眼、呼吸、发丝和视线都是实时动画。
 * 坐标以头部中心为原点，向下为正，下巴约在 y=128，腰部约在 y=520。 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const lerp = (a, b, k) => a + (b - a) * k;

  // 表情参数：open 睁眼程度，brow 眉毛倾角，by 眉毛高度，mouth 嘴型，blush 脸红，lx/ly 视线
  const EXPR = {
    normal:  { open: 1,    brow: 0,    by: 0,  mouth: 'soft',  blush: 0.15, lx: 0,   ly: 0 },
    smile:   { open: 0.86, brow: -0.05, by: -3, mouth: 'smile', blush: 0.35, lx: 0,   ly: 0 },
    laugh:   { open: 0,    brow: -0.1, by: -6, mouth: 'open',  blush: 0.5,  lx: 0,   ly: 0, happy: true },
    serious: { open: 0.86, brow: 0.2,  by: 4,  mouth: 'flat',  blush: 0,    lx: 0,   ly: 0 },
    shy:     { open: 0.7,  brow: -0.18, by: -1, mouth: 'small', blush: 1,    lx: 0.5, ly: 0.35 },
    sad:     { open: 0.74, brow: -0.24, by: 0,  mouth: 'sad',   blush: 0.1,  lx: 0,   ly: 0.3 },
    surprise:{ open: 1.14, brow: -0.06, by: -9, mouth: 'oh',    blush: 0.25, lx: 0,   ly: 0 },
    tease:   { open: 0.68, brow: 0.05, by: -4, mouth: 'smirk', blush: 0.35, lx: 0,   ly: 0 },
    tender:  { open: 0.58, brow: -0.12, by: -2, mouth: 'smile', blush: 0.75, lx: 0,   ly: 0.1 },
    closed:  { open: 0,    brow: -0.08, by: 0,  mouth: 'soft',  blush: 0.5,  lx: 0,   ly: 0 },
    // 搞笑颜艺
    pout:    { open: 0.8,  brow: 0.26, by: 5,  mouth: 'puff',  blush: 0.8,  lx: 0.6, ly: 0 },
    sulk:    { open: 0.62, brow: 0.2,  by: 2,  mouth: 'puff',  blush: 0.9,  lx: 0.8, ly: 0 },
    jito:    { open: 0.4,  brow: 0.03, by: 3,  mouth: 'flat',  blush: 0.05, lx: 0,   ly: 0 },
    dizzy:   { open: 0,    brow: -0.2, by: -4, mouth: 'wave',  blush: 0.5,  lx: 0,   ly: 0, eyes: 'spiral' },
    dot:     { open: 0,    brow: -0.06, by: -9, mouth: 'dot',  blush: 0.1,  lx: 0,   ly: 0, eyes: 'dot' },
    bliss:   { open: 0,    brow: -0.14, by: -5, mouth: 'cat',  blush: 0.9,  lx: 0,   ly: 0, happy: true },
    proud:   { open: 0.58, brow: 0.14, by: -6, mouth: 'smirk', blush: 0.3,  lx: 0,   ly: 0.15 },
    panic:   { open: 0,    brow: -0.24, by: -3, mouth: 'wave', blush: 1,    lx: 0,   ly: 0, eyes: 'cross' },
    teary:   { open: 0.95, brow: -0.26, by: -2, mouth: 'small', blush: 0.6, lx: 0,   ly: 0.1, tear: true },
  };

  const CHARS = {
    lin: {
      name: '林栀夏', long: true, flower: true, seed: 0.3, outfit: 'knit', skin: '#fbe3d6', skinSh: '#e9b9a8', line: '#6b3b3a',
      hair: ['#3d2527', '#6b4039', '#b9806a', '#54302f'], hairLine: '#2c181b',
      iris: ['#4a2a1c', '#a8683a', '#eab676'], lip: '#c9615f',
    },
    gu: {
      name: '顾澜', long: false, seed: 1.1, outfit: 'uniform', skin: '#f7dccb', skinSh: '#dda995', line: '#5b3436',
      hair: ['#161c2e', '#2a3550', '#6f86ad', '#1c2439'], hairLine: '#0d1220',
      iris: ['#14304a', '#2f7391', '#8fd3dc'], lip: '#b9504f',
    },
  };

  CHARS.xu = {
    name: '知遥', long: false, bun: true, seed: 0.8, outfit: 'coat', skin: '#fdeae1', skinSh: '#e6bdb4', line: '#6d4a55',
    hair: ['#40363a', '#6a5b5c', '#b9a6a0', '#524648'], hairLine: '#2f2629',
    iris: ['#3d3234', '#857069', '#cbb7a8'], lip: '#c26a72',
  };

  CHARS.xinghe = {
    name: '星禾', long: false, bob: true, clips: true, seed: 1.6, outfit: 'knight', skin: '#fde6d8', skinSh: '#ecb9a4', line: '#74463a',
    hair: ['#8a5a3c', '#b98456', '#efcf9f', '#9c6a47'], hairLine: '#5c3725', iris: ['#6b3a12', '#d08a2c', '#f7d27a'], lip: '#cf6a5c',
  };
  CHARS.sumian = {
    name: '木绵', long: false, braid: true, maid: true, seed: 2.2, outfit: 'maid', skin: '#fbe7df', skinSh: '#dcb0aa', line: '#4c3a46',
    hair: ['#15161d', '#2c2f3b', '#7d87a0', '#1c1e27'], hairLine: '#0b0c11', iris: ['#27384a', '#6485a0', '#bcd6e2'], lip: '#b85d64',
  };

  // 图片立绘；没有图片时自动改用代码绘制。坐标是原图（1024×1536）的像素位置，含义见 js/rig.js。
  // motion 是待机动作的性格：木绵几乎不动，星禾停不下来
  const instead = { tender: 'smile', laugh: 'smile', tease: 'smile', sad: 'normal', serious: 'normal', talk1: 'normal', talk2: 'surprise', pout: 'serious', sulk: 'pout', jito: 'tease', dizzy: 'surprise', dot: 'surprise', bliss: 'laugh', proud: 'tease', panic: 'shy', teary: 'sad' };
  CHARS.xu.art = { base: 'assets/xu/', cx: 491, eyeY: 385, unit: 0.833, instead, rig: {
    size: 1024,
    face: { cx: 492, cy: 348, rx: 182, ry: 190 }, neck: [545, 556], waist: 1010, eyes: [[422, 397, 46, 28, -0.21], [545, 372, 50, 27, -0.07]], mouth: [503, 468, 44, 30, -0.16], seed: 0.8, lid: { normal: [-15, -13], surprise: [-22, -20], smile: [-17, -14], tender: [-10, -8], shy: [-13, -12], sad: [-10, -8], serious: [-16, -13], tease: [-16, -13], pout: [-13, -13], sulk: [-6, -3], jito: [-6, -3], proud: [-21, -20], laugh: [-18, -16] },
    look: { laugh: { blink: [0, 1], talk: 0.85 }, tease: { blink: [0] } }, motion: { speed: 0.92, yaw: 0.9, nod: 1, roll: 1.1 },
    swing: [
      { root: [396, 430], tip: [428, 668], width: 34, stiff: 36, damp: 3.4, max: 15, gain: 1, idle: 1.6 },
      { root: [348, 330], tip: [344, 505], width: 24, stiff: 58, damp: 4.4, max: 10, gain: 0.8, idle: 1.3 },
      { root: [582, 430], tip: [594, 640], width: 26, stiff: 42, damp: 3.6, max: 13, gain: 0.9, idle: 1.5 },
      { root: [642, 380], tip: [650, 536], width: 38, stiff: 76, damp: 5.6, max: 5, gain: 0.4, idle: 0.8 },
      { root: [506, 262], tip: [512, 356], width: 14, stiff: 90, damp: 8, max: 4, gain: 0.3, idle: 0.6 },
      { root: [427, 452], tip: [427, 476], width: 13, stiff: 60, damp: 3, max: 9, gain: 0.7, idle: 0.5, wind: 0.3 },
      { root: [618, 428], tip: [619, 456], width: 13, stiff: 60, damp: 3, max: 9, gain: 0.7, idle: 0.5, wind: 0.3 },
      { root: [360, 1270], tip: [290, 1536], width: 110, stiff: 26, damp: 4.5, max: 9, on: 'body', idle: 1.6 },
      { root: [640, 1270], tip: [720, 1536], width: 110, stiff: 24, damp: 4.5, max: 9, on: 'body', idle: 1.6 },
    ],
  } };
  CHARS.xinghe.art = { base: 'assets/xinghe/', cx: 498, eyeY: 361, unit: 0.83, instead, rig: {
    size: 1024,
    face: { cx: 505, cy: 325, rx: 188, ry: 188 }, neck: [526, 522], waist: 985, eyes: [[426, 368, 55, 36, -0.07], [557, 345, 50, 32, -0.25]], mouth: [509, 434, 42, 30, -0.16], seed: 1.6, lid: { normal: [-24, -21], surprise: [-33, -30], tender: [-14, -10], tease: [-23, -12], pout: [-23, -19], sulk: [-8, -7], jito: [-8, -5] },
    look: { laugh: { talk: 1, rest: 'smile' }, proud: { blink: [], rest: 'smile' } }, motion: { speed: 1.18, yaw: 1.35, nod: 1.3, roll: 1.3 },
    swing: [
      { root: [352, 330], tip: [376, 512], width: 46, stiff: 48, damp: 4, max: 13, gain: 1, idle: 1.4 },
      { root: [668, 320], tip: [652, 492], width: 44, stiff: 52, damp: 4.2, max: 13, gain: 1, idle: 1.4 },
      { root: [452, 236], tip: [494, 368], width: 24, stiff: 95, damp: 8, max: 4, gain: 0.3, idle: 0.5 },
      { root: [440, 180], tip: [462, 82], width: 52, stiff: 34, damp: 2.4, max: 15, gain: 1, idle: 2 },
      { root: [427, 432], tip: [428, 464], width: 15, stiff: 60, damp: 3, max: 10, gain: 0.7, idle: 0.5, wind: 0.3 },
      { root: [604, 408], tip: [605, 442], width: 15, stiff: 60, damp: 3, max: 10, gain: 0.7, idle: 0.5, wind: 0.3 },
      { root: [440, 860], tip: [427, 1170], width: 26, stiff: 26, damp: 3, max: 7, on: 'body', idle: 1.2 },
      { root: [655, 900], tip: [674, 1235], width: 26, stiff: 24, damp: 3, max: 8, on: 'body', idle: 1.2 },
      { root: [612, 1020], tip: [627, 1168], width: 24, stiff: 34, damp: 3, max: 9, on: 'body', idle: 1.2 },
      { root: [210, 1200], tip: [140, 1536], width: 110, stiff: 26, damp: 4.5, max: 9, on: 'body', idle: 1.6 },
      { root: [720, 1200], tip: [810, 1536], width: 110, stiff: 24, damp: 4.5, max: 9, on: 'body', idle: 1.6 },
    ],
  } };
  CHARS.sumian.art = { base: 'assets/sumian/', cx: 504, eyeY: 292, unit: 0.81, instead, rig: {
    size: 1024,
    face: { cx: 508, cy: 240, rx: 178, ry: 190 }, neck: [522, 440], waist: 900, eyes: [[434, 298, 48, 26, -0.06], [553, 282, 50, 26, -0.18]], mouth: [514, 368, 40, 26, -0.13], seed: 2.2, lid: { normal: [-12, -14], surprise: [-18, -21], tender: [-5, -6], sad: [-8, -7], serious: [-18, -15], teary: [-15, -15], tease: [-14, -11], sulk: [-9, -10], jito: [-5, -7], proud: [-13, -16] },
    look: { laugh: { talk: 1, rest: 'smile' } }, motion: { speed: 0.85, yaw: 0.5, nod: 0.6, roll: 0.45, breath: 0.85 },
    swing: [
      { root: [642, 440], tip: [664, 985], width: 50, stiff: 22, damp: 4, max: 10, gain: 0.7, on: 'body', idle: 0.8 },
      { root: [386, 300], tip: [412, 474], width: 30, stiff: 56, damp: 4.4, max: 9, gain: 0.8, idle: 1 },
      { root: [590, 300], tip: [584, 446], width: 18, stiff: 64, damp: 4.8, max: 6, gain: 0.7, idle: 0.8 },
      { root: [356, 248], tip: [354, 368], width: 22, stiff: 44, damp: 3.6, max: 9, gain: 0.8, idle: 1 },
      { root: [650, 246], tip: [656, 372], width: 24, stiff: 42, damp: 3.6, max: 9, gain: 0.8, idle: 1 },
      { root: [528, 512], tip: [524, 640], width: 22, stiff: 50, damp: 5, max: 4, on: 'body', idle: 0.6 },
      { root: [576, 512], tip: [596, 640], width: 22, stiff: 46, damp: 5, max: 4, on: 'body', idle: 0.6 },
      { root: [270, 1130], tip: [180, 1536], width: 120, stiff: 24, damp: 5, max: 7, on: 'body', idle: 1.2 },
      { root: [730, 1130], tip: [810, 1536], width: 120, stiff: 22, damp: 5, max: 7, on: 'body', idle: 1.2 },
    ],
  } };

  function blinkAt(t, seed) {
    // 平均 4 秒多眨一次，间隔不固定，两成概率连眨两次；闭得快，睁得慢
    const p = 4.1 + seed * 0.7, h = k => { const x = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    const one = x => (x < 0 || x > 0.3 ? 1 : x < 0.07 ? 1 - x / 0.07 : x < 0.11 ? 0 : 1 - (1 - (x - 0.11) / 0.19) ** 2), n = Math.floor(t / p);
    let v = 1;
    for (let k = n - 1; k <= n + 1; k++) { const at = (k + 0.15 + h(k) * 0.7) * p; v = Math.min(v, one(t - at)); if (h(k + 0.5) < 0.2) v = Math.min(v, one(t - at - 0.34)); }
    return v;
  }

  // 渐变使用绝对坐标，所有发束的明暗因此能对齐
  function hairGrad(c, C) {
    const g = c.createLinearGradient(0, -170, 0, 440), [dark, base, , tip] = C.hair;
    g.addColorStop(0, base); g.addColorStop(0.24, base); g.addColorStop(0.62, dark); g.addColorStop(1, tip);
    return g;
  }

  // 头顶的一圈高光，只画在传入的发束范围内
  function halo(c, C, shape, k) {
    c.save(); c.clip(shape); c.fillStyle = C.hair[2];
    for (const [r, h, a] of [[126, 13, 0.28], [123, 5, 0.42]]) {
      c.globalAlpha = a; c.beginPath();
      const N = 18;
      for (let i = 0; i <= N; i++) { const u = Math.PI * (1.1 + 0.8 * i / N), rr = r + h * (0.55 + (i % 2) * 0.45); c.lineTo(k * 10 + Math.cos(u) * rr * 0.86, 18 + Math.sin(u) * rr); }
      for (let i = N; i >= 0; i--) { const u = Math.PI * (1.1 + 0.8 * i / N), rr = r - h * (0.45 + (i % 2) * 0.75); c.lineTo(k * 10 + Math.cos(u) * rr * 0.86, 18 + Math.sin(u) * rr); }
      c.closePath(); c.fill();
    }
    c.restore();
  }

  // 一缕头发：根部 (x0,y0) 到发梢 (x1,y1)，bend 控制弧度，w 控制宽度
  function lock(c, x0, y0, x1, y1, bend, w, fill, line) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const mx = lerp(x0, x1, 0.5) + nx * bend, my = lerp(y0, y1, 0.5) + ny * bend;
    const p = new Path2D();
    p.moveTo(x0 - nx * w * 0.35, y0 - ny * w * 0.35);
    p.quadraticCurveTo(mx - nx * w * 0.8, my - ny * w * 0.8, x1, y1);
    p.quadraticCurveTo(mx + nx * w * 0.8, my + ny * w * 0.8, x0 + nx * w * 0.35, y0 + ny * w * 0.35);
    p.closePath();
    c.fillStyle = fill; c.fill(p);
    if (line) { c.strokeStyle = line; c.lineWidth = 1.5; c.stroke(p); }
    return p;
  }

  // 长发：S 形曲线，风越大发梢偏移越多
  function longLock(c, x0, y0, x1, y1, wave, w, fill, line) {
    const h = y1 - y0;
    c.beginPath();
    c.moveTo(x0 - w * 0.12, y0);
    c.bezierCurveTo(x0 - w * 0.9 - wave, y0 + h * 0.2, x1 - w * 0.9 + wave, y0 + h * 0.68, x1, y1);
    c.bezierCurveTo(x1 + w * 0.7 + wave, y0 + h * 0.7, x0 + w * 0.9 - wave, y0 + h * 0.2, x0 + w * 0.12, y0);
    c.closePath();
    c.fillStyle = fill; c.fill();
    if (line) { c.strokeStyle = line; c.lineWidth = 1.6; c.stroke(); }
  }

  function facePath(c, k) {
    c.beginPath();
    c.moveTo(-93 + k * 4, -50);
    c.bezierCurveTo(-96 + k * 4, 10, -90 + k * 6, 48, -70 + k * 8, 80);
    c.bezierCurveTo(-52 + k * 10, 105, -24 + k * 13, 127, k * 14, 129);
    c.bezierCurveTo(24 + k * 13, 127, 52 + k * 10, 105, 70 + k * 8, 80);
    c.bezierCurveTo(90 + k * 6, 48, 96 + k * 4, 10, 93 + k * 4, -50);
    c.bezierCurveTo(90, -150, -90, -150, -93 + k * 4, -50);
    c.closePath();
  }

  function eye(c, C, s, E, open, k, look) {
    c.save();
    c.translate(s * 42 + k * 15, 18);
    c.scale(s * (1 - s * k * 0.16), 1);
    const w = 26, up = 20 * open, lo = 12 * Math.min(1, open);
    if (E.eyes) { // 颜艺：蚊香眼、豆豆眼、><
      c.strokeStyle = c.fillStyle = '#2a1719'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath();
      if (E.eyes === 'dot') { c.ellipse(0, -1, 4.5, 6, 0, 0, TAU); c.fill(); }
      else if (E.eyes === 'cross') { c.moveTo(-15 * 1, -13); c.lineTo(12, -1); c.lineTo(-15, 11); c.save(); c.scale(-1, 1); c.stroke(); c.restore(); }
      else { for (let i = 0; i < 60; i++) { const a = i / 60 * TAU * 2.6 + look.x * 9, d = 1 + i / 60 * 17; c.lineTo(Math.cos(a) * d, Math.sin(a) * d - 2); } c.stroke(); }
    } else if (open < 0.14) {
      const d = E.happy ? -11 : 9;
      c.strokeStyle = '#2a1719'; c.lineWidth = 3.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-w + 3, 5); c.quadraticCurveTo(1, 5 + d, w, 3); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.moveTo(w - 3, 4); c.lineTo(w + 5, E.happy ? 7 : 8); c.stroke();
    } else {
      const shape = () => {
        c.beginPath(); c.moveTo(-w + 2, 6);
        c.bezierCurveTo(-w * 0.55, -up * 1.15, w * 0.45, -up * 1.25, w, -1);
        c.bezierCurveTo(w * 0.7, lo * 1.1, -w * 0.35, lo * 1.45, -w + 2, 6);
        c.closePath();
      };
      c.save(); shape(); c.fillStyle = '#fffaf7'; c.fill(); c.clip();
      const ix = look.x * 6 * s, iy = -2 + look.y * 5;
      const g = c.createLinearGradient(0, iy - 16, 0, iy + 16);
      g.addColorStop(0, C.iris[0]); g.addColorStop(0.5, C.iris[1]); g.addColorStop(1, C.iris[2]);
      c.fillStyle = g; c.beginPath(); c.ellipse(ix, iy, 14.5, 18, 0, 0, TAU); c.fill();
      c.strokeStyle = C.iris[0]; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#160d12'; c.beginPath(); c.ellipse(ix, iy, 5.4, 7.4, 0, 0, TAU); c.fill();
      c.fillStyle = 'rgba(30,14,24,.34)'; c.fillRect(-w, -up * 1.3, w * 2, 10);
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(ix - 4.5 * s, iy - 6.5, 4, 5, 0, 0, TAU); c.fill();
      c.globalAlpha = 0.75; c.beginPath(); c.arc(ix + 5 * s, iy + 7, 2.2, 0, TAU); c.fill();
      c.restore();
      // 上睫毛：由细到粗的弧形
      c.fillStyle = '#2a1719'; c.beginPath(); c.moveTo(-w, 7);
      c.bezierCurveTo(-w * 0.6, -up * 1.2, w * 0.45, -up * 1.35, w + 1, -2);
      c.lineTo(w + 8, -7);
      c.quadraticCurveTo(w + 5, 0, w, 3);
      c.bezierCurveTo(w * 0.42, -up * 1.0 + 1, -w * 0.5, -up * 0.92, -w, 7); c.fill();
      c.strokeStyle = C.line; c.lineCap = 'round';
      c.globalAlpha = 0.65; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(-3, lo * 1.12 + 1); c.quadraticCurveTo(w * 0.6, lo * 1.05, w - 1, 2); c.stroke();
      c.globalAlpha = 0.5;
      c.beginPath(); c.moveTo(-w * 0.7, -up * 0.75 - 4); c.quadraticCurveTo(w * 0.1, -up - 8, w * 0.9, -up * 0.5 - 4); c.stroke();
      if (E.tear) { c.globalAlpha = 0.85; c.fillStyle = '#d6efff'; c.strokeStyle = '#8fb8d6'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(w * 0.55, lo + 3, 7, 5.5, 0.3, 0, TAU); c.fill(); c.stroke(); }
    }
    c.restore();
    // 眉毛
    c.save();
    c.translate(s * 43 + k * 15, -23 + E.by);
    c.scale(s * (1 - s * k * 0.16), 1); c.rotate(-E.brow);
    c.fillStyle = C.hair[0]; c.globalAlpha = 0.85; c.beginPath();
    c.moveTo(-23, 3); c.quadraticCurveTo(4, -9, 27, 2); c.quadraticCurveTo(3, -3.5, -22, 8);
    c.closePath(); c.fill(); c.restore();
  }

  function mouth(c, C, E, k, talk) {
    c.save(); c.translate(k * 16, 87); c.lineCap = 'round';
    c.strokeStyle = '#8a3f41'; c.lineWidth = 2.2;
    const openMouth = (w, h, top) => {
      c.beginPath(); c.moveTo(-w, top); c.quadraticCurveTo(0, top + 4, w, top);
      c.quadraticCurveTo(w * 0.62, top + h * 1.5, 0, top + h * 1.5);
      c.quadraticCurveTo(-w * 0.62, top + h * 1.5, -w, top); c.closePath();
      c.save(); c.fillStyle = '#7c2f38'; c.fill(); c.clip();
      c.fillStyle = '#e58b88'; c.beginPath(); c.ellipse(0, top + h * 1.55, w * 0.6, h * 0.6, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.fillRect(-w * 0.7, top, w * 1.4, Math.min(5.5, h * 0.4)); c.restore(); c.stroke();
    };
    const curve = (w, a, b) => { c.beginPath(); c.moveTo(-w, a); c.quadraticCurveTo(0, b, w, a); c.stroke(); };
    if (talk > 0.15 && !['open', 'wave', 'dot', 'cat'].includes(E.mouth)) openMouth(11 + talk * 3, 4 + talk * 7, -2);
    else switch (E.mouth) {
      case 'smile': curve(16, -3, 8); break;
      case 'open': openMouth(18, 7 + 6 * (0.6 + talk * 0.4), -4); break;
      case 'flat': curve(12, 0, 0); break;
      case 'small': curve(8, 1, -2); break;
      case 'sad': curve(12, 3, -4); break;
      case 'oh': c.beginPath(); c.ellipse(0, 3, 6, 8, 0, 0, TAU); c.fillStyle = '#7c2f38'; c.fill(); c.stroke(); break;
      case 'puff': curve(6, 2, -3); break;
      case 'dot': c.beginPath(); c.ellipse(0, 2, 2.6, 2.6, 0, 0, TAU); c.fillStyle = '#7c2f38'; c.fill(); break;
      case 'cat': c.beginPath(); c.moveTo(-15, -2); c.quadraticCurveTo(-8, 9, 0, 0); c.quadraticCurveTo(8, 9, 15, -2); c.stroke(); break;
      case 'wave': c.beginPath(); c.moveTo(-17, 2); for (let i = 1; i <= 24; i++) c.lineTo(-17 + i * 34 / 24, 2 + Math.sin(i / 24 * TAU * 2) * 3.4); c.stroke(); break;
      case 'smirk': c.beginPath(); c.moveTo(-13, 2); c.quadraticCurveTo(2, 7, 16, -5); c.stroke(); break;
      default: curve(12, -1, 4);
    }
    c.globalAlpha = 0.42; c.strokeStyle = C.lip; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-6, 13 + talk * 8); c.quadraticCurveTo(0, 15.5 + talk * 8, 6, 13 + talk * 8); c.stroke();
    c.restore();
  }

  function sym(c, fn) { for (const s of [-1, 1]) { c.save(); c.scale(s, 1); fn(s); c.restore(); } }

  // 手臂姿势：每侧为 {e: 手肘, w: 手腕, hand: 手型, a: 手的角度}，坐标以身体外侧为正；没有定义的一侧自然下垂
  const ARMS = {
    chest: { 1: { e: [172, 446], w: [70, 322], hand: 'flat', a: -2.5 } },
    mug: { '-1': { e: [172, 452], w: [66, 408], hand: 'grip', a: 3.3 }, 1: { e: [172, 452], w: [66, 408], hand: 'grip', a: 3.3 } },
    cross: { '-1': { e: [166, 432], w: [-58, 414], hand: 'tuck' }, 1: { e: [166, 440], w: [-66, 396], hand: 'flat', a: 3.35 } },
    mic: { 1: { e: [186, 420], w: [84, 214], hand: 'grip', a: -2.1, prop: 'handset' } },
  };
  ARMS.book = { '-1': { e: [174, 458], w: [104, 418], hand: 'grip', a: 3.5 }, 1: { e: [174, 458], w: [104, 418], hand: 'grip', a: 3.5 } };

  function book(c, y, t) {
    c.save(); c.translate(0, y); c.strokeStyle = '#5b3f3a'; c.lineWidth = 2;
    sym(c, () => {
      c.fillStyle = '#7f4a4c'; c.beginPath(); c.moveTo(0, 48); c.quadraticCurveTo(46, 30, 104, 40); c.lineTo(98, -52); c.quadraticCurveTo(46, -62, 0, -44); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fbf4e6'; c.beginPath(); c.moveTo(0, 40); c.quadraticCurveTo(44, 22, 97, 32); c.lineTo(92, -54); c.quadraticCurveTo(44, -66, 0, -48); c.closePath(); c.fill(); c.stroke();
    });
    // 偶尔翻过一页
    const u = (t % 7) / 1.4; if (u < 1) { const k = Math.cos(u * Math.PI); c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(0, 40); c.quadraticCurveTo(k * 50, 14, k * 94, 24 - Math.sin(u * Math.PI) * 40); c.lineTo(k * 90, -58 - Math.sin(u * Math.PI) * 40); c.quadraticCurveTo(k * 46, -74, 0, -48); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
  }
  let arms = null, cloth = null; // 当前角色的姿势与袖子配色，由 draw 设置

  function limb(c, a, b, wa, wb, fill, line) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, ang = Math.atan2(ny, nx);
    c.beginPath(); c.moveTo(a[0] + nx * wa, a[1] + ny * wa); c.lineTo(b[0] + nx * wb, b[1] + ny * wb); c.lineTo(b[0] - nx * wb, b[1] - ny * wb); c.lineTo(a[0] - nx * wa, a[1] - ny * wa);
    c.arc(a[0], a[1], wa, ang + Math.PI, ang, true); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 2; c.stroke();
  }

  // 手：x 轴朝指尖。flat 为摊平的手，grip 为握住物品的手
  function hand(c, C, type, x, y, a, s = 1) {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); c.fillStyle = C.skin; c.strokeStyle = C.line; c.lineWidth = 1.7 / s; c.lineJoin = 'round';
    const finger = (fx, fy, len, w, ang) => { c.save(); c.translate(fx, fy); c.rotate(ang); rr(c, -7, -w / 2, len + 7, w, w / 2); c.fill(); c.stroke(); c.restore(); };
    if (type === 'grip') {
      rr(c, -10, -21, 44, 42, 14); c.fill(); c.stroke();
      for (let i = 0; i < 4; i++) finger(20, -17 + i * 11.5, 25 - Math.abs(i - 1.3) * 3, 12, 0);
      finger(8, -22, 25, 12, -0.35);
    } else {
      finger(6, 15, 32, 13, 0.75);
      for (let i = 0; i < 4; i++) finger(34, 14 - i * 10, [30, 37, 35, 26][i], 11.5, 0.12 - i * 0.09);
      c.beginPath(); c.moveTo(-8, -15); c.quadraticCurveTo(18, -25, 38, -21); c.lineTo(38, 20); c.quadraticCurveTo(14, 24, -8, 15); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(-8, -15); c.quadraticCurveTo(18, -25, 36, -21); c.moveTo(-8, 15); c.quadraticCurveTo(4, 21, 12, 22); c.stroke();
    }
    c.restore();
  }

  function mug(c, y, t) {
    c.save(); c.translate(0, y); c.fillStyle = '#e9edf0'; c.strokeStyle = '#64707f'; c.lineWidth = 2;
    rr(c, -36, -40, 72, 82, 12); c.fill(); c.stroke(); c.fillStyle = '#c4574b'; c.fillRect(-35, -14, 70, 9);
    c.fillStyle = '#5a3425'; c.beginPath(); c.ellipse(0, -38, 34, 8, 0, 0, TAU); c.fill(); c.stroke();
    c.lineCap = 'round'; c.lineWidth = 7;
    for (let i = 0; i < 3; i++) { const u = (t * 0.28 + i / 3) % 1, x = -14 + i * 14; c.strokeStyle = `rgba(255,255,255,${0.42 * Math.sin(u * Math.PI)})`; c.beginPath(); c.moveTo(x, -46 - u * 50); c.quadraticCurveTo(x + Math.sin(t * 1.6 + i) * 14, -66 - u * 50, x, -88 - u * 50); c.stroke(); }
    c.restore();
  }

  // 侧辫：从耳后绕到肩前，一节一节
  function braid(c, C, t) {
    const n = 8; c.strokeStyle = C.hairLine; c.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), x = 78 + Math.sin(k * 2.4) * 16 + Math.sin(t * 1.1 + 2 - k) * 5 * k, y = 96 + i * 30, r = 23 - k * 7;
      for (const s of [-1, 1]) { c.fillStyle = s < 0 ? C.hair[1] : C.hair[0]; c.beginPath(); c.ellipse(x + s * r * 0.42, y, r * 0.72, 21, s * 0.5, 0, TAU); c.fill(); c.stroke(); }
      c.strokeStyle = C.hair[2]; c.globalAlpha = 0.35; c.beginPath(); c.moveTo(x - r * 0.6, y - 8); c.lineTo(x - r * 0.3, y + 6); c.stroke(); c.globalAlpha = 1; c.strokeStyle = C.hairLine;
    }
    const x = 78 + Math.sin(2.4) * 16 + Math.sin(t * 1.1 + 1) * 5, y = 96 + n * 30; c.fillStyle = '#f4f2f6'; c.beginPath(); c.moveTo(x, y - 8); c.lineTo(x - 22, y - 22); c.lineTo(x - 20, y + 8); c.lineTo(x, y - 4); c.lineTo(x + 20, y + 8); c.lineTo(x + 22, y - 22); c.closePath(); c.fill(); c.stroke();
    longLock(c, x, y - 4, x - 2, y + 46, 3, 20, C.hair[1], C.hairLine);
  }

  // 前臂画在衣服之前，保证手能放到胸前
  function forearms(c, C, t, pose, b) {
    if (!arms) return;
    if (pose === 'mug') mug(c, 408 - b, t);
    if (pose === 'book') book(c, 408 - b, t);
    for (const s of [-1, 1]) {
      const p = arms[s]; if (!p) continue; const w = [p.w[0], p.w[1] - b];
      c.save(); c.scale(s, 1);
      if (p.prop === 'handset') {
        c.strokeStyle = '#1b2029'; c.lineWidth = 5; c.beginPath(); c.moveTo(46, 200); for (let i = 0; i < 40; i++) c.lineTo(46 + i * 4.4 + Math.cos(i * 1.5) * 6, 200 + i * 12 + Math.sin(i * 1.5) * 6); c.stroke();
        c.save(); c.translate(48, 158 - b); c.rotate(-0.3); c.fillStyle = '#232935'; c.strokeStyle = '#0c0f15'; c.lineWidth = 2; rr(c, -25, -36, 50, 80, 12); c.fill(); c.stroke(); c.strokeStyle = '#5f6b80'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-14, -20 + i * 9); c.lineTo(14, -20 + i * 9); c.stroke(); } c.restore();
      }
      const dir = Math.atan2(w[1] - p.e[1], w[0] - p.e[0]), hx = w[0] + Math.cos(dir) * 8, hy = w[1] + Math.sin(dir) * 8;
      if (p.hand !== 'tuck') { if (p.hand === 'flat') { c.save(); c.translate(hx, hy); c.scale(1, -1); hand(c, C, 'flat', 0, 0, -p.a); c.restore(); } else hand(c, C, 'grip', hx, hy, p.a); }
      limb(c, p.e, w, 37, 25, cloth.fill, cloth.line);
      c.strokeStyle = cloth.line; c.globalAlpha = 0.4; c.lineWidth = 1.8;
      for (const k of [0.22, 0.4]) { const x = p.e[0] + (w[0] - p.e[0]) * k, y = p.e[1] + (w[1] - p.e[1]) * k; c.beginPath(); c.moveTo(x, y + 6); c.quadraticCurveTo(x + 10, y + 16, x + 4, y + 26); c.stroke(); }
      c.globalAlpha = 1; const cu = [w[0] - Math.cos(dir) * 13, w[1] - Math.sin(dir) * 13]; limb(c, cu, w, 26, 26, cloth.sh, cloth.line); c.restore();
    }
  }

  function sleeve(c, fill, sh, line, b) {
    cloth = { fill, sh, line };
    sym(c, s => {
      if (arms && arms[s]) { // 只画到手肘，前臂稍后再画
        const [ex, ey] = arms[s].e;
        c.beginPath(); c.moveTo(108, 196 - b); c.bezierCurveTo(156, 204 - b, 172, 240, 180, 300); c.bezierCurveTo(188, 360, ex + 38, ey - 50, ex + 36, ey + 4); c.arc(ex, ey, 36, 0.1, Math.PI); c.bezierCurveTo(ex - 40, ey - 70, 108, 340, 104, 290); c.closePath();
        c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 2; c.stroke(); return;
      }
      c.beginPath(); c.moveTo(108, 196 - b); c.bezierCurveTo(156, 204 - b, 172, 240, 178, 300);
      c.bezierCurveTo(186, 400, 196, 520, 190, 700); c.lineTo(120, 700); c.bezierCurveTo(124, 520, 112, 380, 104, 290); c.closePath();
      c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 2; c.stroke();
      c.fillStyle = sh; c.beginPath(); c.moveTo(104, 290); c.bezierCurveTo(130, 380, 132, 520, 138, 700); c.lineTo(112, 700); c.bezierCurveTo(118, 520, 110, 380, 104, 290); c.fill();
      c.strokeStyle = line; c.globalAlpha = 0.45; c.lineWidth = 1.8;
      for (const [y, l] of [[395, 34], [425, 24], [560, 30]]) { c.beginPath(); c.moveTo(186, y); c.quadraticCurveTo(168, y + 12, 186 - l, y + 6); c.stroke(); }
    });
  }

  function torso(c, fill, line, b) {
    c.beginPath(); c.moveTo(-38, 158);
    c.bezierCurveTo(-60, 186, -96, 190 - b, -128, 204 - b);
    c.bezierCurveTo(-128, 260, -122, 290, -118 - b * 0.4, 330);
    c.bezierCurveTo(-112, 400, -90, 450, -88, 520); c.bezierCurveTo(-92, 590, -120, 640, -128, 700); c.lineTo(128, 700);
    c.bezierCurveTo(120, 640, 92, 590, 88, 520); c.bezierCurveTo(90, 450, 112, 400, 118 + b * 0.4, 330);
    c.bezierCurveTo(122, 290, 128, 260, 128, 204 - b); c.bezierCurveTo(96, 190 - b, 60, 186, 38, 158); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 2; c.stroke();
  }

  function neck(c, C) {
    c.beginPath(); c.moveTo(-32, 84); c.bezierCurveTo(-30, 130, -32, 156, -62, 184); c.lineTo(0, 236); c.lineTo(62, 184);
    c.bezierCurveTo(32, 156, 30, 130, 32, 84); c.closePath();
    c.fillStyle = C.skin; c.fill(); c.strokeStyle = C.line; c.lineWidth = 2; c.stroke();
    c.save(); c.clip(); c.fillStyle = C.skinSh; c.globalAlpha = 0.75;
    c.beginPath(); c.moveTo(-60, 70); c.lineTo(60, 70); c.lineTo(40, 134); c.quadraticCurveTo(4, 166, -36, 128); c.fill(); c.restore();
  }

  function star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.44 : r; c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } c.closePath(); c.fill(); }
  // 衣料褶皱
  function folds(c, col) {
    c.strokeStyle = col; c.lineWidth = 2.2; c.lineCap = 'round';
    sym(c, () => {
      for (const [x, y, x1, y1, q] of [[112, 300, 78, 326, 6], [108, 334, 62, 368, 12], [86, 505, 46, 488, -6], [88, 530, 40, 528, -8]]) {
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + x1) / 2, (y + y1) / 2 + q, x1, y1); c.stroke();
      }
    });
  }

  const OUTFIT = {
    // 林栀夏：清晨的藕粉色衬衫，领口系蝴蝶结
    blouse(c, C, b) {
      neck(c, C); c.save(); c.beginPath(); c.rect(-200, 176, 400, 560); c.clip(); torso(c, '#efcfc8', '#8b5a5c', b); c.restore(); folds(c, 'rgba(165,95,95,.4)');
      sleeve(c, '#e9c1ba', '#d5a29c', '#8b5a5c', b);
      sym(c, () => { c.beginPath(); c.moveTo(108, 196 - b); c.quadraticCurveTo(126, 240, 106, 300); c.strokeStyle = '#b67f7c'; c.lineWidth = 2; c.stroke(); });
      c.strokeStyle = '#b67f7c'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, 230); c.lineTo(0, 700); c.stroke(); c.fillStyle = '#fff4ee'; for (const y of [310, 380, 450, 520, 590]) { c.beginPath(); c.arc(7, y, 4, 0, TAU); c.fill(); }
      sym(c, () => { c.beginPath(); c.moveTo(33, 138); c.lineTo(0, 200); c.quadraticCurveTo(34, 226, 62, 214); c.lineTo(66, 182); c.closePath(); c.fillStyle = '#fbe6e0'; c.fill(); c.strokeStyle = '#8b5a5c'; c.lineWidth = 2; c.stroke(); });
      c.fillStyle = '#a8545c'; c.strokeStyle = '#6b2d37';
      sym(c, () => { c.beginPath(); c.moveTo(0, 206); c.bezierCurveTo(20, 184, 48, 186, 46, 206); c.bezierCurveTo(48, 226, 20, 226, 0, 210); c.fill(); c.stroke(); c.beginPath(); c.moveTo(2, 212); c.quadraticCurveTo(20, 250, 16, 292); c.lineTo(32, 284); c.quadraticCurveTo(30, 240, 8, 210); c.closePath(); c.fill(); c.stroke(); });
      rr(c, -9, 199, 18, 19, 6); c.fill(); c.stroke();
    },
    // 久世知遥：米白针织衫，外搭灰紫色西装外套
    coat(c, C, b) {
      torso(c, '#f5efe9', '#8f7d86', b); c.strokeStyle = '#ded2cd'; c.lineWidth = 1.5;
      for (let x = -72; x <= 72; x += 12) { c.beginPath(); c.moveTo(x * 0.55, 196); c.bezierCurveTo(x, 270, x * 1.06, 350, x * 0.8, 520); c.lineTo(x, 700); c.stroke(); }
      folds(c, 'rgba(140,115,130,.35)'); neck(c, C);
      c.beginPath(); c.moveTo(-60, 180); c.quadraticCurveTo(0, 252, 60, 180); c.lineTo(66, 192); c.quadraticCurveTo(0, 276, -66, 192); c.closePath(); c.fillStyle = '#fffaf5'; c.fill(); c.strokeStyle = '#8f7d86'; c.lineWidth = 1.8; c.stroke();
      sleeve(c, '#8d8299', '#6f647d', '#443a52', b);
      sym(c, () => {
        c.beginPath(); c.moveTo(58, 178); c.quadraticCurveTo(104, 188 - b, 138, 206 - b); c.bezierCurveTo(142, 320, 126, 420, 134, 700); c.lineTo(78, 700); c.bezierCurveTo(70, 540, 92, 400, 74, 292); c.closePath(); c.fillStyle = '#9a8fa6'; c.fill(); c.strokeStyle = '#443a52'; c.lineWidth = 2; c.stroke();
        c.beginPath(); c.moveTo(56, 176); c.lineTo(98, 224); c.lineTo(88, 250); c.lineTo(100, 268); c.lineTo(75, 396); c.bezierCurveTo(84, 320, 70, 250, 56, 176); c.closePath(); c.fillStyle = '#ada2b8'; c.fill(); c.stroke();
      });
    },
    // 鸣海星禾：自己设计的「占星骑士」
    knight(c, C, b) {
      torso(c, '#f6f7fb', '#4a5578', b); sleeve(c, '#eef0f7', '#c5cbde', '#4a5578', b);
      sym(c, () => { c.fillStyle = '#2b3b66'; c.strokeStyle = '#17213f'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 246); c.lineTo(46, 216); c.lineTo(40, 700); c.lineTo(0, 700); c.closePath(); c.fill(); c.fillStyle = '#c7ccdb'; c.fillRect(38, 222, 5, 478); });
      c.fillStyle = '#39466e'; c.fillRect(-98, 500, 196, 30); c.fillStyle = '#e4e8f2'; rr(c, -20, 494, 40, 42, 6); c.fill(); c.strokeStyle = '#4a5578'; c.stroke();
      // 短斗篷
      c.fillStyle = '#2f4170'; c.strokeStyle = '#17213f'; c.lineWidth = 2; c.beginPath(); c.moveTo(-42, 158); c.bezierCurveTo(-110, 178, -178, 206 - b, -196, 330); c.quadraticCurveTo(-120, 372, -30, 336); c.lineTo(0, 232); c.lineTo(30, 336); c.quadraticCurveTo(120, 372, 196, 330); c.bezierCurveTo(178, 206 - b, 110, 178, 42, 158); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#d5dae8'; c.lineWidth = 4; c.beginPath(); c.moveTo(-190, 320); c.quadraticCurveTo(-120, 360, -34, 326); c.moveTo(190, 320); c.quadraticCurveTo(120, 360, 34, 326); c.stroke();
      c.fillStyle = '#dfe4f2'; for (const [x, y, r] of [[-120, 262, 9], [-84, 300, 6], [-146, 300, 5], [118, 258, 7], [88, 302, 9], [150, 296, 5]]) star(c, x, y, r);
      neck(c, C); sym(c, () => { c.fillStyle = '#f6f7fb'; c.strokeStyle = '#4a5578'; c.lineWidth = 2; c.beginPath(); c.moveTo(30, 122); c.lineTo(4, 208); c.lineTo(50, 206); c.lineTo(58, 160); c.closePath(); c.fill(); c.stroke(); });
      c.fillStyle = '#eef1f8'; c.strokeStyle = '#7b86a8'; star(c, 0, 232, 25); c.stroke();
      // 软尺
      c.lineWidth = 11; c.strokeStyle = '#f0ce58'; c.beginPath(); c.moveTo(-46, 168); c.bezierCurveTo(-74, 260, -62, 360, -72, 440); c.moveTo(46, 168); c.bezierCurveTo(74, 260, 64, 330, 70, 398); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = '#7d5f16'; for (let i = 0; i < 11; i++) { c.beginPath(); c.moveTo(-70 + Math.sin(i) * 2, 210 + i * 21); c.lineTo(-62, 210 + i * 21); c.stroke(); }
    },
    // 黑濑木绵：古典长款女仆装
    maid(c, C, b) {
      torso(c, '#23252f', '#0d0e13', b); sleeve(c, '#23252f', '#171820', '#0d0e13', b);
      sym(c, () => {
        c.fillStyle = '#ffffff'; c.strokeStyle = '#8b8f9f'; c.lineWidth = 1.8;
        c.beginPath(); c.moveTo(0, 286); c.lineTo(66, 268); c.quadraticCurveTo(84, 400, 74, 508); c.lineTo(0, 508); c.closePath(); c.fill(); c.stroke();
        for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse(76 + Math.sin(i / 7 * Math.PI) * 26 + (7 - i) * 3, 208 - b + i * 34, 19, 21, 0.3, 0, TAU); c.fill(); c.stroke(); }
        c.beginPath(); c.moveTo(0, 520); c.lineTo(88, 520); c.quadraticCurveTo(126, 600, 122, 700); c.lineTo(0, 700); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = '#d5d8e2'; for (const x of [28, 58, 88]) { c.beginPath(); c.moveTo(x * 0.8, 526); c.lineTo(x * 1.15, 700); c.stroke(); }
      });
      c.fillStyle = '#ffffff'; c.strokeStyle = '#8b8f9f'; rr(c, -90, 500, 180, 24, 5); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-40, 126); c.quadraticCurveTo(0, 148, 40, 126); c.lineTo(46, 176); c.quadraticCurveTo(0, 206, -46, 176); c.closePath(); c.fill(); c.stroke();
      sym(c, () => { c.beginPath(); c.moveTo(0, 190); c.quadraticCurveTo(50, 186, 70, 178); c.quadraticCurveTo(84, 214, 52, 238); c.quadraticCurveTo(20, 236, 0, 208); c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.stroke(); });
      c.fillStyle = '#1b1c24'; c.strokeStyle = '#000'; sym(c, () => { c.beginPath(); c.moveTo(0, 206); c.bezierCurveTo(16, 190, 40, 192, 38, 206); c.bezierCurveTo(40, 222, 16, 222, 0, 210); c.fill(); c.beginPath(); c.moveTo(2, 210); c.lineTo(22, 268); c.lineTo(9, 272); c.closePath(); c.fill(); });
      c.fillStyle = '#6f8fae'; c.beginPath(); c.ellipse(0, 208, 8, 9, 0, 0, TAU); c.fill();
    },
    // 久世知遥：清晨的浅色毛衣
    sweater(c, C, b) {
      neck(c, C); c.save(); c.beginPath(); c.rect(-200, 180, 400, 560); c.clip(); torso(c, '#dfe3ee', '#75799a', b); c.restore(); sleeve(c, '#d6dbe9', '#b9c0d6', '#75799a', b);
      c.strokeStyle = 'rgba(117,121,154,.35)'; c.lineWidth = 2; for (const y of [300, 350, 400, 450, 500, 550]) { c.beginPath(); for (let x = -84; x <= 84; x += 14) c.lineTo(x, y + (x / 14 & 1 ? 7 : -7)); c.stroke(); }
      c.beginPath(); c.moveTo(-62, 178); c.quadraticCurveTo(0, 236, 62, 178); c.lineTo(68, 194); c.quadraticCurveTo(0, 262, -68, 194); c.closePath(); c.fillStyle = '#eef0f7'; c.fill(); c.strokeStyle = '#75799a'; c.stroke();
    },
    // 顾澜：黄色航海雨衣
    rain(c, C, b) {
      c.beginPath(); c.moveTo(-104, 206 - b); c.bezierCurveTo(-112, 120, -60, 92, 0, 92); c.bezierCurveTo(60, 92, 112, 120, 104, 206 - b); c.closePath(); c.fillStyle = '#b9811d'; c.fill(); c.strokeStyle = '#6a430d'; c.lineWidth = 2; c.stroke();
      neck(c, C); torso(c, '#eab238', '#6a430d', b); sleeve(c, '#e2a62e', '#bd8420', '#6a430d', b);
      neck(c, C);
      sym(c, () => {
        c.beginPath(); c.moveTo(30, 134); c.bezierCurveTo(66, 150, 96, 176, 104, 200 - b); c.bezierCurveTo(70, 226, 30, 250, 0, 262); c.bezierCurveTo(20, 220, 32, 180, 30, 134); c.closePath(); c.fillStyle = '#f5c658'; c.fill(); c.strokeStyle = '#6a430d'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#d9e4e8'; c.beginPath(); c.moveTo(0, 452); c.lineTo(97, 446); c.lineTo(91, 476); c.lineTo(0, 482); c.closePath(); c.fill();
        c.strokeStyle = '#a87318'; c.beginPath(); c.moveTo(112, 372); c.quadraticCurveTo(86, 392, 80, 432); c.stroke();
      });
      c.strokeStyle = '#6a430d'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 262); c.lineTo(0, 700); c.stroke(); c.fillStyle = '#49515c'; for (const y of [310, 380, 430, 520, 590]) { rr(c, -13, y, 26, 13, 4); c.fill(); }
    },
    // 林栀夏：米色高领针织衫，外搭墨绿长开衫
    knit(c, C, b) {
      torso(c, '#f3e8d8', '#8d7462', b);
      c.save(); c.strokeStyle = '#d9c6b0'; c.lineWidth = 1.6;
      for (let x = -70; x <= 70; x += 14) { c.beginPath(); c.moveTo(x * 0.55, 180); c.bezierCurveTo(x, 260, x * 1.08, 340, x * 0.8, 520); c.lineTo(x, 700); c.stroke(); }
      c.restore();
        folds(c, 'rgba(160,120,95,.4)');
      sleeve(c, '#3f6663', '#2c4a4b', '#1e3436', b);
      sym(c, () => {
        c.beginPath(); c.moveTo(36, 166); c.bezierCurveTo(70, 184, 112, 192 - b, 138, 206 - b);
        c.bezierCurveTo(140, 300, 122, 390, 128, 700); c.lineTo(66, 700); c.bezierCurveTo(60, 540, 84, 380, 62, 270); c.bezierCurveTo(54, 226, 44, 200, 36, 166); c.closePath();
        c.fillStyle = '#4a7672'; c.fill(); c.strokeStyle = '#1e3436'; c.lineWidth = 2; c.stroke();
        c.beginPath(); c.moveTo(36, 166); c.bezierCurveTo(46, 200, 58, 226, 66, 270); c.bezierCurveTo(88, 380, 64, 540, 70, 700); c.lineTo(86, 700); c.bezierCurveTo(80, 540, 104, 380, 82, 266); c.bezierCurveTo(74, 226, 62, 196, 50, 174); c.closePath();
        c.fillStyle = '#5d8c86'; c.fill();
      });
      // 高领
      c.beginPath(); c.moveTo(-37, 124); c.quadraticCurveTo(0, 146, 37, 124); c.lineTo(43, 176); c.quadraticCurveTo(0, 204, -43, 176); c.closePath();
      c.fillStyle = '#f9f0e3'; c.fill(); c.strokeStyle = '#8d7462'; c.lineWidth = 2; c.stroke();
      c.strokeStyle = '#d9c6b0'; c.lineWidth = 1.6;
      for (let x = -28; x <= 28; x += 9) { c.beginPath(); c.moveTo(x, 138); c.lineTo(x * 1.15, 186); c.stroke(); }
      c.strokeStyle = 'rgba(100,60,50,.25)'; c.lineWidth = 7; c.beginPath(); c.moveTo(-34, 129); c.quadraticCurveTo(0, 150, 34, 129); c.stroke();
    },
    // 顾澜：藏青船长制服
    uniform(c, C, b) {
      neck(c, C); shirt(c);
      sleeve(c, '#26385c', '#1a2744', '#0f1730', b);
      sym(c, () => {
        c.beginPath(); c.moveTo(48, 172); c.bezierCurveTo(84, 188, 112, 192 - b, 140, 206 - b);
        c.bezierCurveTo(140, 290, 122, 320, 120, 350); c.bezierCurveTo(110, 420, 92, 460, 92, 520); c.bezierCurveTo(96, 590, 124, 640, 134, 700);
        c.lineTo(-20, 700); c.lineTo(-20, 372); c.closePath();
        c.fillStyle = '#2d4269'; c.fill(); c.strokeStyle = '#0f1730'; c.lineWidth = 2; c.stroke();
        // 驳领
        c.beginPath(); c.moveTo(46, 166); c.lineTo(86, 214); c.lineTo(76, 236); c.lineTo(88, 250); c.lineTo(0, 384); c.bezierCurveTo(20, 320, 40, 240, 46, 166); c.closePath();
        c.fillStyle = '#354d79'; c.fill(); c.stroke();
        // 肩章
        c.save(); c.translate(112, 200 - b); c.rotate(0.2); c.fillStyle = '#172440'; c.fillRect(-28, -9, 56, 19);
        c.fillStyle = '#e2bd62'; for (let i = 0; i < 4; i++) c.fillRect(-20 + i * 11, -9, 4, 19); c.restore();
        // 纽扣
        for (const y of [420, 488, 556, 624]) {
          c.fillStyle = '#8c6d2c'; c.beginPath(); c.arc(37, y + 1.5, 9, 0, TAU); c.fill();
          c.fillStyle = '#ecca74'; c.beginPath(); c.arc(37, y, 8, 0, TAU); c.fill();
          c.fillStyle = '#fff2c0'; c.beginPath(); c.arc(35, y - 3, 2.4, 0, TAU); c.fill();
        }
        c.strokeStyle = 'rgba(12,18,38,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(104, 392); c.quadraticCurveTo(86, 420, 80, 500); c.stroke();
      });
      c.strokeStyle = '#0f1730'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 384); c.quadraticCurveTo(12, 520, 10, 700); c.stroke();
      collar(c, true);
    },
    // 顾澜：休班时的白衬衫，外披制服外套
    casual(c, C, b) {
      neck(c, C); shirt(c, b);
      sleeve(c, '#2a3d63', '#1a2744', '#0f1730', b);
      sym(c, () => {
        c.beginPath(); c.moveTo(74, 184); c.quadraticCurveTo(116, 188 - b, 142, 208 - b); c.bezierCurveTo(144, 340, 134, 520, 142, 700); c.lineTo(92, 700);
        c.bezierCurveTo(90, 520, 112, 340, 74, 184); c.closePath(); c.fillStyle = '#304671'; c.fill(); c.strokeStyle = '#0f1730'; c.lineWidth = 2; c.stroke();
        c.strokeStyle = '#e2bd62'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(84, 196); c.bezierCurveTo(116, 340, 96, 520, 98, 700); c.stroke();
      });
      collar(c, false);
    },
  };
  function shirt(c, b = 0) {
    c.save(); c.beginPath(); c.rect(-200, 176, 400, 560); c.clip(); torso(c, '#f8f8fb', '#76809a', b); c.restore();
      folds(c, 'rgba(90,110,150,.4)');
    c.strokeStyle = '#a9b2c7'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, 230); c.lineTo(0, 700); c.stroke();
    c.fillStyle = '#9aa5bd'; for (const y of [300, 370, 440, 510, 580]) { c.beginPath(); c.arc(7, y, 3.4, 0, TAU); c.fill(); }
  }
  function collar(c, tie) {
    const C = CHARS.gu;
    if (tie) {
      c.fillStyle = '#7b2734'; c.strokeStyle = '#451019'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-13, 206); c.lineTo(13, 206); c.lineTo(23, 356); c.lineTo(0, 384); c.lineTo(-23, 356); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-17, 180); c.lineTo(17, 180); c.lineTo(11, 212); c.lineTo(-11, 212); c.closePath(); c.fill(); c.stroke();
    } else {
      c.fillStyle = C.skin; c.beginPath(); c.moveTo(-40, 170); c.lineTo(0, 232); c.lineTo(40, 170); c.closePath(); c.fill();
      c.strokeStyle = C.skinSh; c.lineWidth = 2; c.beginPath(); c.moveTo(-30, 188); c.quadraticCurveTo(-14, 190, -5, 199); c.moveTo(30, 188); c.quadraticCurveTo(14, 190, 5, 199); c.stroke();
    }
    sym(c, () => {
      c.beginPath(); c.moveTo(32, 140); c.lineTo(tie ? 5 : 0, tie ? 184 : 234); c.lineTo(34, 226); c.lineTo(64, 184); c.closePath();
      c.fillStyle = '#ffffff'; c.fill(); c.strokeStyle = '#76809a'; c.lineWidth = 2; c.stroke();
    });
  }

  function headphones(c, on, k) {
    c.save(); c.lineCap = 'round';
    if (on) {
      c.strokeStyle = '#23262f'; c.lineWidth = 13; c.beginPath(); c.arc(k * 3, -34, 113, Math.PI * 1.03, Math.PI * 1.97); c.stroke();
      c.strokeStyle = '#525a69'; c.lineWidth = 4; c.beginPath(); c.arc(k * 3, -36, 113, Math.PI * 1.06, Math.PI * 1.94); c.stroke();
      sym(c, () => { c.fillStyle = '#23262f'; rr(c, 89, -40, 34, 80, 15); c.fill(); c.fillStyle = '#c99155'; rr(c, 108, -22, 10, 44, 5); c.fill(); });
    }
    c.restore();
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  const swayer = (t, wind) => (phase, amp) =>
    (Math.sin(t * 1.15 + phase) * 0.7 + Math.sin(t * 2.3 + phase * 1.9) * 0.3) * amp * (1 + Math.abs(wind) * 1.6) + wind * amp * 5;

  function hairBack(c, id, C, P, sw) {
    const g = hairGrad(c, C), L = C.hairLine;
    if (C.long) {
      for (const [x, x1, y1, w, ph] of [[-84, -128, 398, 72, 0], [84, 130, 392, 72, 1], [-60, -92, 440, 74, 2], [60, 94, 436, 74, 3], [-24, -36, 420, 80, 4], [24, 38, 424, 80, 5]])
        longLock(c, x, -70, x1 + sw(ph, 9), y1, 14 * Math.sin(ph * 2 + 1), w, g, L);
      c.fillStyle = C.hair[0]; c.beginPath(); c.ellipse(0, -10, 100, 130, 0, 0, TAU); c.fill();
    } else if (P.hair === 'down') {
      for (const [x, x1, y1, w, ph] of [[-80, -112, 270, 68, 0], [80, 108, 262, 68, 1], [-52, -76, 308, 72, 2], [52, 74, 300, 72, 3], [0, 4, 306, 92, 4]])
        longLock(c, x, -70, x1 + sw(ph, 11), y1 - Math.abs(P.wind) * 26 * (1 + ph % 2), 10 * Math.sin(ph * 2), w, g, L);
      c.fillStyle = C.hair[0]; c.beginPath(); c.ellipse(0, -14, 98, 122, 0, 0, TAU); c.fill();
    } else {
      c.fillStyle = C.hair[0]; c.beginPath(); c.ellipse(0, -18, 99, 118, 0, 0, TAU); c.fill();
      if (C.bob) {
        for (const [x, x1, y1, w, ph] of [[-78, -104, 176, 62, 0], [78, 104, 172, 62, 1], [-46, -58, 188, 66, 2], [46, 60, 186, 66, 3]]) longLock(c, x, -60, x1 + sw(ph, 6), y1, 8, w, g, L);
      } else if (C.braid) { /* 辫子垂在身前，见 hairFront */ } else if (C.bun) { // 低盘发
        c.fillStyle = g; c.strokeStyle = L; c.lineWidth = 2; c.beginPath(); c.ellipse(74, 88, 44, 38, -0.5, 0, TAU); c.fill(); c.stroke();
        c.strokeStyle = C.hair[2]; c.globalAlpha = 0.4; for (const r of [14, 24]) { c.beginPath(); c.ellipse(76, 88, r * 1.3, r, -0.5, 0.4, 4.6); c.stroke(); } c.globalAlpha = 1;
      } else {
        longLock(c, 62, 60, 104 + sw(0, 9), 330, 18, 60, g, L);
        longLock(c, 74, 60, 128 + sw(1, 9), 290, 14, 36, g, L);
      }
    }
  }

  function hairFront(c, id, C, P, sw, k) {
    const g = hairGrad(c, C), L = C.hairLine;
    // 头顶发冠
    const crown = new Path2D(); crown.moveTo(-104, 24);
    crown.bezierCurveTo(-124, -80, -88, -164, 2, -166); crown.bezierCurveTo(90, -164, 124, -80, 104, 24);
    crown.bezierCurveTo(98, 0, 84, -14, 70, -48); crown.quadraticCurveTo(k * 20, -112, -70, -48); crown.bezierCurveTo(-84, -14, -98, 0, -104, 24); crown.closePath();
    c.fillStyle = g; c.fill(crown); c.strokeStyle = L; c.lineWidth = 2; c.stroke(crown);
    const shape = new Path2D(); shape.addPath(crown);
    const o = k * 11;
    const f = C.long
      ? [[34, -138, -92, 42, 22, 44, 0], [34, -138, -66, 6, 22, 46, 1], [34, -138, -34, -10, 14, 42, 2], [36, -138, -4, -22, 6, 38, 3], [38, -138, 98, 40, -24, 46, 5], [38, -138, 70, 2, -18, 44, 6]]
      : [[-34, -138, 88, 34, -30, 46, 0], [-34, -138, 64, -4, -24, 48, 1], [-34, -138, 30, -20, -14, 40, 2], [-36, -138, -92, 34, 22, 44, 4], [-36, -138, -68, -10, 16, 40, 5]];
    for (const [x0, y0, x1, y1, bend, w, ph] of f) shape.addPath(lock(c, x0 + o * 0.4, y0, x1 + o + sw(ph, 2.2), y1, bend, w, g, L));
    halo(c, C, shape, k);
    // 鬓发
    const len = C.long ? 190 : C.bun ? 158 : C.bob ? 140 : (P.hair === 'down' ? 150 : 104);
    const gs = hairGrad(c, C);
    longLock(c, -92 + o * 0.3, -40, -92 + sw(7, 5), len, 6, 26, gs, L);
    longLock(c, 92 + o * 0.3, -40, 94 + sw(8, 5), len - 6, -6, 26, gs, L);
    if (C.long) { longLock(c, -98, -20, -108 + sw(9, 6), 236, -8, 26, gs, L); longLock(c, 98, -20, 110 + sw(10, 6), 232, 8, 26, gs, L); }
    // 细发丝
    c.strokeStyle = C.hair[2]; c.globalAlpha = 0.28; c.lineWidth = 1.5;
    const px = C.long ? 34 : -34;
    for (let i = -5; i <= 5; i++) { c.beginPath(); c.moveTo(px + i * 2, -152); c.quadraticCurveTo(px + i * 13, -138, px * 0.4 + i * 17, -88 + Math.abs(i) * 7); c.stroke(); }
    c.globalAlpha = 1;
    if (C.clips) { c.fillStyle = '#f0c94f'; c.strokeStyle = '#8a6420'; c.lineWidth = 1.4; for (const [x, y] of [[74, -54], [84, -34]]) { c.save(); c.translate(x + o * 0.3, y); c.rotate(0.9); rr(c, -17, -4, 34, 8, 4); c.fill(); c.stroke(); c.restore(); } }
    if (C.maid) { // 白色头饰
      c.fillStyle = '#ffffff'; c.strokeStyle = '#8b8f9f'; c.lineWidth = 1.8;
      for (let i = 0; i < 11; i++) { const a = Math.PI * (1.14 + 0.72 * i / 10); c.beginPath(); c.ellipse(k * 6 + Math.cos(a) * 112, -20 + Math.sin(a) * 142, 17, 14, a, 0, TAU); c.fill(); c.stroke(); }
      c.strokeStyle = '#f4f4f8'; c.lineWidth = 15; c.beginPath(); c.ellipse(k * 6, -20, 106, 130, 0, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); c.strokeStyle = '#23252e'; c.lineWidth = 3; c.beginPath(); c.ellipse(k * 6, -20, 104, 126, 0, Math.PI * 1.13, Math.PI * 1.87); c.stroke();
    }
    if (C.flower) { // 栀子花发夹
      c.save(); c.translate(86 + o * 0.3, -62); c.fillStyle = '#fffdf6'; c.strokeStyle = '#cdbfa3'; c.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) { c.save(); c.rotate(i * TAU / 6); c.beginPath(); c.ellipse(0, -11, 6.5, 11, 0, 0, TAU); c.fill(); c.stroke(); c.restore(); }
      c.fillStyle = '#efc75e'; c.beginPath(); c.arc(0, 0, 4.5, 0, TAU); c.fill(); c.restore();
    }
  }

  /** 绘制一名角色。P: {expr, turn(-1..1), tilt, wind, talk, outfit, hair, phones, still} */
  function draw(c, id, P, t) {
    const C = CHARS[id], E = EXPR[P.expr] || EXPR.normal, seed = C.seed;
    P = Object.assign({ turn: 0, tilt: 0, wind: 0, talk: 0 }, P);
    const breath = Math.sin(t * 1.55 + seed) * 2.6;
    const k = P.turn + Math.sin(t * 0.43 + seed) * 0.07, tilt = P.tilt + Math.sin(t * 0.61 + seed * 3) * 0.012;
    const sw = swayer(t + seed * 5, P.wind);
    const look = { x: E.lx + (P.lx || 0) + Math.sin(t * 0.37 + seed) * 0.12, y: E.ly + (P.ly || 0) };
    const talk = P.talk ? Math.max(0, Math.sin(t * 7.2) * 0.6 + Math.sin(t * 4.3 + 1) * 0.45) : 0;
    c.save(); c.lineJoin = 'round';
    const head = fn => { c.save(); c.translate(0, 110 - breath * 0.8); c.rotate(tilt); c.translate(0, -110); fn(); c.restore(); };
    head(() => hairBack(c, id, C, P, sw));
    arms = ARMS[P.pose] || null;
    c.save(); c.scale(0.92, 1); OUTFIT[P.outfit || C.outfit](c, C, breath); c.restore();
    const front = () => { c.save(); c.scale(0.92, 1); forearms(c, C, t, P.pose, breath); c.restore(); };
    if (P.pose !== 'mic') front();
    if (C.braid) braid(c, C, t);
    head(() => {
      sym(c, () => { c.fillStyle = C.skin; c.strokeStyle = C.line; c.lineWidth = 2; c.beginPath(); c.ellipse(94, 22, 12, 23, 0.15, 0, TAU); c.fill(); c.stroke(); });
      facePath(c, k); c.fillStyle = C.skin; c.fill(); c.strokeStyle = C.line; c.lineWidth = 2.2; c.stroke();
      c.save(); c.clip();
      c.fillStyle = C.skinSh; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(-110, -150); c.lineTo(110, -150); c.lineTo(104, 14); c.quadraticCurveTo(76, -30, 40, -34); c.quadraticCurveTo(0, -18, -40, -30); c.quadraticCurveTo(-80, -24, -104, 24); c.fill();
      if (E.blush) {
        c.globalAlpha = 0.5 * E.blush;
        for (const s of [-1, 1]) { const x = s * 53 + k * 15, g = c.createRadialGradient(x, 52, 2, x, 52, 30); g.addColorStop(0, '#f0716f'); g.addColorStop(1, 'rgba(240,113,111,0)'); c.fillStyle = g; c.fillRect(x - 32, 20, 64, 64); }
      }
      c.restore();
      c.strokeStyle = C.line; c.globalAlpha = 0.75; c.lineWidth = 1.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(2 + k * 20, 46); c.quadraticCurveTo(6 + k * 22, 57, 1 + k * 20, 60); c.stroke(); c.globalAlpha = 1;
      const open = E.open * (E.open > 0.14 ? blinkAt(t, seed) : 1);
      eye(c, C, -1, E, open, k, look); eye(c, C, 1, E, open, k, look);
      mouth(c, C, E, k, talk);
      if (C.bun) { // 嘴角的小痣与珍珠耳环
        c.fillStyle = '#6b4a45'; c.beginPath(); c.arc(25 + k * 15, 101, 2.1, 0, TAU); c.fill();
        sym(c, () => { c.fillStyle = '#fbf6f0'; c.strokeStyle = '#a99a94'; c.lineWidth = 1.3; c.beginPath(); c.ellipse(96, 54, 4.6, 6.4, 0, 0, TAU); c.fill(); c.stroke(); });
      }
      hairFront(c, id, C, P, sw, k);
      if (P.phones) headphones(c, true, k);
    });
    if (P.pose === 'mic') front();
    c.restore();
  }

  window.Art = { draw, blinkAt, hand, limb, CHARS, EXPR, OUTFIT, ARMS, rr };
})();
