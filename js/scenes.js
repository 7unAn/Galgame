/* 背景与动态 CG。画布固定为 1280×720，t 是场景开始后的秒数。 */
(function () {
  'use strict';
  const W = 1280, H = 720, TAU = Math.PI * 2, rr = Art.rr;
  const cache = {};
  // 静态部分只画一次
  function still(key, fn) {
    if (!cache[key]) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; fn(cv.getContext('2d')); cache[key] = cv; }
    return cache[key];
  }
  const layerCv = document.createElement('canvas'); layerCv.width = W; layerCv.height = H;
  const rnd = seed => { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; };
  const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  function vgrad(c, stops, y0 = 0, y1 = H) { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([p, k]) => g.addColorStop(p, k)); return g; }
  function rect(c, x, y, w, h, f) { c.fillStyle = f; c.fillRect(x, y, w, h); }
  function glow(c, x, y, r, col, a = 1, mode = 'lighter') {
    c.save(); c.globalCompositeOperation = mode; c.globalAlpha = a;
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
  }
  const drops = (() => { const q = rnd(77); return Array.from({ length: 220 }, () => [q(), q(), q()]); })();
  function rain(c, t, n = 160, slant = 0.22, a = 0.35, clip) {
    c.save(); if (clip) { c.beginPath(); clip(c); c.clip(); }
    c.strokeStyle = '#cfe2f5'; c.lineWidth = 1.4;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = drops[i], v = 900 + z * 700, yy = ((y * 900 + t * v) % 900) - 90, len = 24 + z * 40;
      const xx = (((x * 1500 - yy * slant) % 1500) + 1500) % 1500 - 100;
      c.globalAlpha = a * (0.4 + z * 0.6); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx - len * slant, yy + len); c.stroke();
    }
    c.restore();
  }
  // 玻璃上滑落的水珠
  function glassDrops(c, t, x, y, w, h, n = 34) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    for (let i = 0; i < n; i++) {
      const [a, b, z] = drops[i + 100], yy = y + ((b * h + t * (10 + z * 46)) % (h + 60)) - 30, xx = x + a * w + Math.sin(yy * 0.03 + i) * 5;
      c.strokeStyle = 'rgba(205,225,245,.16)'; c.lineWidth = 2; c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + 2, yy - 34 - z * 40); c.stroke();
      c.fillStyle = 'rgba(225,238,250,.55)'; c.beginPath(); c.ellipse(xx, yy, 2.4 + z * 2, 3.6 + z * 2.4, 0, 0, TAU); c.fill();
    }
    c.restore();
  }
  function sea(c, t, y, cols, amp = 10, bottom = H) {
    cols.forEach((col, i) => {
      const k = i / cols.length, yy = y + (bottom - y) * k * 0.9, A = amp * (0.35 + k * 1.3);
      c.fillStyle = col; c.beginPath(); c.moveTo(-40, bottom + 40);
      for (let x = -40; x <= W + 40; x += 20) c.lineTo(x, yy + Math.sin(x * (0.013 - k * 0.006) + t * (0.8 + k * 0.7) + i * 2.1) * A + Math.sin(x * 0.027 + t * 1.3 + i) * A * 0.3);
      c.lineTo(W + 40, bottom + 40); c.fill();
    });
  }
  function ferry(c, x, y, s, lit) {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.fillStyle = lit ? '#e8ecf0' : '#3b4a63'; c.beginPath(); c.moveTo(-230, -34); c.lineTo(250, -34); c.lineTo(214, 34); c.lineTo(-204, 34); c.closePath(); c.fill();
    rect(c, -212, 6, 430, 12, lit ? '#c2513f' : '#5c3440');
    rect(c, -170, -84, 330, 50, lit ? '#f7f8f8' : '#48587a'); rect(c, -100, -126, 210, 42, lit ? '#eef1f3' : '#41506f'); rect(c, 20, -160, 78, 34, lit ? '#fbfbfb' : '#4d5d80');
    rect(c, -76, -168, 34, 44, lit ? '#c2513f' : '#5c3440');
    c.fillStyle = lit ? '#6d8ba5' : '#ffdc92';
    for (let i = 0; i < 11; i++) c.fillRect(-154 + i * 28, -70, 17, 17);
    for (let i = 0; i < 6; i++) c.fillRect(-86 + i * 32, -114, 19, 15);
    c.fillRect(28, -152, 62, 14); c.restore();
  }
  function hills(c, y, col, seed, h) { const q = rnd(seed); c.fillStyle = col; c.beginPath(); c.moveTo(0, y + 60); let py = y; for (let x = 0; x <= W; x += 64) { py = y - q() * h; c.lineTo(x, py); } c.lineTo(W, y + 60); c.fill(); }
  function planks(c, y, a, b) { rect(c, 0, y, W, H - y, vgrad(c, [[0, a], [1, b]], y, H)); c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = 2; for (let i = -10; i <= 10; i++) { c.beginPath(); c.moveTo(W / 2 + i * 70, y); c.lineTo(W / 2 + i * 170, H); c.stroke(); } }
  function windowFrame(c, x, y, w, h, col, bars = 2) { c.strokeStyle = col; c.lineWidth = 14; c.strokeRect(x, y, w, h); c.lineWidth = 8; for (let i = 1; i < bars; i++) { c.beginPath(); c.moveTo(x + w * i / bars, y); c.lineTo(x + w * i / bars, y + h); c.stroke(); } }
  function nightTown(c, x, y, w, h, seed = 9) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    rect(c, x, y, w, h, vgrad(c, [[0, '#0d1730'], [0.6, '#24406a'], [1, '#3a5a7c']], y, y + h));
    const q = rnd(seed); for (let i = 0; i < 16; i++) { const bw = 40 + q() * 60, bx = x + q() * w - 20, bh = h * (0.18 + q() * 0.3); rect(c, bx, y + h - bh, bw, bh, '#101a30'); for (let j = 0; j < 7; j++) if (q() > 0.35) rect(c, bx + 6 + q() * (bw - 18), y + h - bh + 8 + q() * (bh - 14), 6, 8, q() > 0.4 ? '#ffd58a' : '#9cc9ea'); }
    c.restore();
  }
  function shelf(c, x, y, w, rows, seed) { const q = rnd(seed), pal = ['#8e4a3f', '#3f6160', '#b98b52', '#4b4a70', '#c9b79a', '#6b3f4d']; for (let r = 0; r < rows; r++) { const yy = y + r * 92; rect(c, x, yy + 76, w, 10, '#3a2620'); let xx = x + 6; while (xx < x + w - 18) { const bw = 9 + q() * 13, bh = 44 + q() * 28; rect(c, xx, yy + 76 - bh, bw, bh, pal[q() * pal.length | 0]); xx += bw + 2; } } }

  /** 把角色画到独立图层，再叠加场景光，最后合成到画面 */
  function person(c, id, P, t, x, y, s, light) {
    const l = layerCv.getContext('2d');
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.clearRect(0, 0, W, H);
    l.save(); l.translate(x, y); l.scale(s, s); Art.draw(l, id, P, t); l.restore();
    // 全身由上到下渐暗，让人物有体积感
    l.globalCompositeOperation = 'source-atop'; l.fillStyle = vgrad(l, [[0, 'rgba(24,20,48,0)'], [1, 'rgba(24,20,48,.3)']], y + 150 * s, y + 620 * s); l.fillRect(0, 0, W, H); l.globalCompositeOperation = 'source-over';
    if (light) { l.globalCompositeOperation = 'source-atop'; light(l); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; }
    c.drawImage(layerCv, 0, 0);
  }
  // 白天的海景窗：灰蓝色的雨天
  function dayWindow(c, x, y, w, h) {
    rect(c, x, y, w, h, vgrad(c, [[0, '#8ea6ba'], [0.62, '#c9d5dc'], [0.63, '#6f8b9d'], [1, '#547083']], y, y + h));
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const q = rnd(14);
    for (let i = 0; i < 12; i++) { c.fillStyle = `rgba(235,241,245,${0.15 + q() * 0.2})`; c.beginPath(); c.ellipse(x + q() * w, y + q() * h * 0.45, 60 + q() * 70, 16 + q() * 16, 0, 0, TAU); c.fill(); }
    c.restore();
  }
  const tint = (col, a, mode) => l => { if (mode) l.globalCompositeOperation = mode; l.globalAlpha = a; l.fillStyle = col; l.fillRect(0, 0, W, H); };
  // 叠加混合会改变透明度，因此用 source-atop 的渐变模拟侧光与暗部
  const sideLight = (warm, a, cool, b, dir = 1) => l => {
    const g = l.createLinearGradient(dir > 0 ? 0 : W, 0, dir > 0 ? W : 0, 0);
    g.addColorStop(0.2, cool); g.addColorStop(0.55, 'rgba(0,0,0,0)'); l.globalAlpha = b; l.fillStyle = g; l.fillRect(0, 0, W, H);
    const h = l.createLinearGradient(dir > 0 ? W : 0, 0, dir > 0 ? 0 : W, 0);
    h.addColorStop(0.15, warm); h.addColorStop(0.6, 'rgba(0,0,0,0)'); l.globalAlpha = a; l.fillStyle = h; l.fillRect(0, 0, W, H);
  };

  // ---------- 背景 ----------
  const BG = {
    black: { name: '黑', draw(c) { rect(c, 0, 0, W, H, '#05070c'); } },
    harbor: { name: '临汐港·雨夜', light: tint('#1c3358', 0.2), draw(c, t) {
      c.drawImage(still('harbor', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#0b1326'], [0.55, '#27426a'], [1, '#17233c']]));
        hills(c, 372, '#14213b', 5, 90);
        const q = rnd(31); for (let i = 0; i < 46; i++) rect(c, q() * W, 326 + q() * 44, 4, 4, q() > 0.5 ? '#ffd58a' : '#88b8dc');
      }), 0, 0);
      sea(c, t, 384, ['#1d3557', '#182c4b', '#13233e'], 7, 560);
      ferry(c, 900, 452 + Math.sin(t * 0.9) * 5, 0.95, false);
      c.drawImage(still('harbor2', c => {
        rect(c, 0, 560, W, 160, vgrad(c, [[0, '#2b3548'], [1, '#121826']], 560, 720)); rect(c, 0, 554, W, 10, '#465672');
        for (const x of [120, 520, 1130]) { rect(c, x, 528, 26, 40, '#10151f'); rect(c, x - 6, 522, 38, 12, '#1d2636'); }
        rect(c, 268, 150, 9, 420, '#0e141f'); rect(c, 268, 150, 84, 7, '#0e141f'); rect(c, 326, 155, 34, 11, '#ffe6ae');
      }), 0, 0);
      const f = 0.72 + Math.sin(t * 7) * 0.03 + (Math.sin(t * 1.7) > 0.985 ? -0.4 : 0);
      glow(c, 343, 172, 300, 'rgba(255,205,125,.75)', f); glow(c, 343, 610, 210, 'rgba(255,190,110,.35)', f);
      rain(c, t);
    } },
    studio: { name: '临汐广播·直播间', light: tint('#5a3a2c', 0.12), draw(c, t) {
      c.drawImage(still('studio', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#30282f'], [1, '#4d3a37']]));
        for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) { c.fillStyle = (x + y) % 2 ? '#3b3038' : '#352b33'; c.fillRect(x * 66, y * 62, 63, 59); }
        nightTown(c, 470, 90, 480, 300); windowFrame(c, 470, 90, 480, 300, '#241c20', 3); shelf(c, 1010, 60, 240, 4, 12);
        rect(c, 0, 560, W, 160, vgrad(c, [[0, '#6d4a37'], [1, '#33211c']], 560, 720)); rect(c, 0, 556, W, 8, '#94694b');
      }), 0, 0);
      rain(c, t, 90, 0.1, 0.3, k => k.rect(477, 97, 466, 286)); glassDrops(c, t, 477, 97, 466, 286);
      onAir(c, 120, 66, t); glow(c, 1130, 60, 420, 'rgba(255,180,105,.4)', 0.8);
    } },
    studio_day: { name: '临汐广播·白天', light: tint('#dbe6ee', 0.05), draw(c, t) {
      c.drawImage(still('studio_day', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#8a7770'], [1, '#a88b79']]));
        for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) rect(c, x * 66, y * 62, 63, 59, (x + y) % 2 ? '#7d6d6a' : '#75655f');
        dayWindow(c, 470, 90, 480, 300); windowFrame(c, 470, 90, 480, 300, '#e6dccf', 3); shelf(c, 1010, 60, 240, 4, 12);
        rect(c, 0, 560, W, 160, vgrad(c, [[0, '#a87855'], [1, '#6b4a38']], 560, 720)); rect(c, 0, 556, W, 8, '#d19f73');
        c.fillStyle = '#4a3034'; rr(c, 120, 66, 178, 58, 9); c.fill(); c.fillStyle = '#6e3b3c'; rr(c, 127, 73, 164, 44, 6); c.fill(); c.fillStyle = '#a57f78'; c.font = 'bold 27px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ON AIR', 209, 97);
      }), 0, 0);
      rain(c, t, 110, 0.35, 0.4, k => k.rect(477, 97, 466, 286)); glassDrops(c, t, 477, 97, 466, 286); glow(c, 710, 240, 620, 'rgba(210,228,240,.2)');
    } },
    lounge: { name: '电台休息室·停电', light: tint('#3a1f1a', 0.28), draw(c, t) {
      c.drawImage(still('lounge', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#17141d'], [1, '#2a1e20']])); nightTown(c, 110, 70, 420, 330, 21);
        rect(c, 110, 70, 420, 330, 'rgba(8,10,22,.35)'); windowFrame(c, 110, 70, 420, 330, '#120e14', 2); shelf(c, 900, 90, 300, 4, 40);
        c.fillStyle = '#33272c'; rr(c, 330, 440, 660, 170, 34); c.fill(); c.fillStyle = '#43333a'; rr(c, 300, 520, 720, 120, 30); c.fill();
        rect(c, 0, 640, W, 80, '#140f14');
      }), 0, 0);
      rain(c, t, 80, 0.12, 0.25, k => k.rect(117, 77, 406, 316)); glassDrops(c, t, 117, 77, 406, 316);
      const f = flicker(t); candle(c, 180, 640, t, 1); glow(c, 180, 560, 620, 'rgba(255,150,70,.6)', f);
    } },
    bridge: { name: '归汐号·驾驶室', light: tint('#17304a', 0.24), draw(c, t) { bridge(c, t); } },
    bridge_day: { name: '归汐号·白天的驾驶室', light: tint('#dbe6ee', 0.05), draw(c, t) { bridge(c, t, true); } },
    deck: { name: '归汐号·清晨甲板', light: tint('#ffb489', 0.12), draw(c, t) { dawnSky(c, t); rail(c); } },
    pier: { name: '临汐港·台风过后', light: tint('#ffd9b0', 0.08), draw(c, t) {
      dawnSky(c, t); ferry(c, 880, 470 + Math.sin(t * 0.8) * 4, 0.95, true); planks(c, 560, '#8d7263', '#4c3b3c');
      for (const x of [140, 540, 1130]) { rect(c, x, 526, 26, 42, '#3a3036'); rect(c, x - 6, 520, 38, 12, '#574950'); }
    } },
  };

  function steam(c, x, y, t, s) {
    c.save(); c.lineCap = 'round'; c.lineWidth = 13 * s;
    for (let i = 0; i < 2; i++) { const u = (t * 0.22 + i / 2) % 1, yy = y - u * 110 * s, d = Math.sin(t * 1.3 + i * 2) * 16 * s; c.strokeStyle = `rgba(255,255,255,${0.26 * Math.sin(u * Math.PI)})`; c.beginPath(); c.moveTo(x, yy); c.bezierCurveTo(x + d, yy - 24 * s, x - d, yy - 48 * s, x + d * 0.5, yy - 74 * s); c.stroke(); }
    c.restore();
  }
  function flicker(t) { return 0.82 + Math.sin(t * 9) * 0.05 + Math.sin(t * 13.7) * 0.05 + Math.sin(t * 2.3) * 0.05; }
  function onAir(c, x, y, t) {
    c.fillStyle = '#1a1014'; rr(c, x, y, 178, 58, 9); c.fill(); const a = 0.85 + Math.sin(t * 2.2) * 0.15;
    c.fillStyle = `rgba(228,58,52,${a})`; rr(c, x + 7, y + 7, 164, 44, 6); c.fill();
    c.fillStyle = '#ffe9df'; c.font = 'bold 27px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ON AIR', x + 89, y + 31); glow(c, x + 89, y + 29, 170, 'rgba(255,60,50,.4)', a);
  }
  function candle(c, x, y, t, s) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = vgrad(c, [[0, '#ffe3b5'], [1, '#c99a72']], -70, 0); rr(c, -15, -70, 30, 74, 6); c.fill();
    const w = Math.sin(t * 5.3) * 3 + Math.sin(t * 11) * 1.5, h = 40 + Math.sin(t * 8) * 4;
    for (const [k, col] of [[1, '#ff9c3d'], [0.66, '#ffd873'], [0.36, '#fff8dd']]) { c.fillStyle = col; c.beginPath(); c.moveTo(-9 * k, -78); c.quadraticCurveTo(-11 * k, -78 - h * 0.5 * k, w * k, -78 - h * k); c.quadraticCurveTo(12 * k, -78 - h * 0.45 * k, 9 * k, -78); c.quadraticCurveTo(0, -71, -9 * k, -78); c.fill(); }
    c.restore();
  }
  function bridge(c, t, day) {
    const roll = Math.sin(t * 0.55) * 0.014;
    c.save(); c.translate(W / 2, 300); c.rotate(roll); c.translate(-W / 2, -300 + Math.sin(t * 0.8) * 8);
    rect(c, -60, -60, W + 120, H + 120, vgrad(c, day ? [[0, '#8195a7'], [0.5, '#c5d1d8'], [1, '#6c8596']] : [[0, '#0a1322'], [0.5, '#2b4967'], [1, '#101d30']]));
    // 灯塔与旋转的光束
    const lx = 1010, ly = 236, a = t * 0.7; rect(c, lx - 9, ly, 18, 110, '#1a2738'); hills(c, 372, day ? '#66808e' : '#13202f', 8, 50);
    if (!day) { c.save(); c.globalCompositeOperation = 'lighter';
    for (const o of [0, Math.PI]) { const d = Math.cos(a + o), L = d * 1300; const g = c.createLinearGradient(lx, 0, lx + L, 0); g.addColorStop(0, 'rgba(255,238,190,.5)'); g.addColorStop(1, 'rgba(255,238,190,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(lx, ly - 4); c.lineTo(lx + L, ly - 80); c.lineTo(lx + L, ly + 90); c.lineTo(lx, ly + 4); c.fill(); }
    c.restore(); glow(c, lx, ly, 60 + 90 * Math.abs(Math.sin(a)), 'rgba(255,240,200,.9)'); }
    sea(c, t * 1.2, 356, day ? ['#7793a3', '#66869a', '#54768c', '#45667d'] : ['#2a4b69', '#213f5b', '#18314a', '#11263b'], day ? 8 : 17, 640); c.restore();
    rain(c, t, 170, 0.4, 0.4); glassDrops(c, t, 0, 60, W, 420, 60);
    // 雨刷
    for (const x of [320, 960]) { c.save(); c.translate(x, 500); c.rotate(Math.sin(t * 2.4) * 0.85); rect(c, -4, -330, 8, 330, '#0b1018'); c.restore(); }
    c.drawImage(still('bridge', c => {
      rect(c, 0, 0, W, 62, '#121924'); rect(c, 0, 62, W, 7, '#2c3a4c'); for (const x of [0, 418, 836, 1254]) rect(c, x, 60, 26, 440, '#161f2c');
      rect(c, 0, 496, W, 224, vgrad(c, [[0, '#2f3d50'], [1, '#0f151f']], 496, 720)); rect(c, 0, 490, W, 9, '#51647c');
      for (const [x, k] of [[120, 44], [240, 34], [1040, 34], [1160, 44]]) { c.fillStyle = '#0a0f17'; c.beginPath(); c.arc(x, 570, k, 0, TAU); c.fill(); c.strokeStyle = '#a58b55'; c.lineWidth = 4; c.stroke(); }
    }), 0, 0);
    for (const [x, k, p] of [[120, 36, 0], [240, 27, 1], [1040, 27, 2], [1160, 36, 3]]) { const u = -2.2 + Math.sin(t * 0.8 + p) * 0.35 + p * 0.5; c.strokeStyle = '#8ff0c9'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 570); c.lineTo(x + Math.cos(u) * k, 570 + Math.sin(u) * k); c.stroke(); glow(c, x, 570, k * 2.2, 'rgba(90,230,190,.35)'); }
  }
  function dawnSky(c, t) {
    c.drawImage(still('dawn', c => {
      rect(c, 0, 0, W, H, vgrad(c, [[0, '#4d6ea0'], [0.28, '#a78fae'], [0.46, '#f3a98a'], [0.56, '#ffdca2']]));
    }), 0, 0);
    glow(c, 420, 384, 430, 'rgba(255,205,130,.5)', 0.85 + Math.sin(t * 0.5) * 0.05); c.fillStyle = '#fff4cf'; c.beginPath(); c.arc(420, 380, 44, 0, TAU); c.fill();
    for (let i = 0; i < 9; i++) { const x = ((i * 211 + t * (5 + i % 3 * 3)) % (W + 400)) - 200, y = 90 + (i * 67) % 200; c.fillStyle = i % 2 ? 'rgba(255,214,190,.4)' : 'rgba(255,238,222,.32)'; for (const [dx, dy, w, h] of [[0, 0, 120, 13], [46, -11, 74, 14], [-52, 8, 80, 9]]) { c.beginPath(); c.ellipse(x + dx, y + dy, w, h, 0, 0, TAU); c.fill(); } }
    sea(c, t, 398, ['#d99a86', '#a9808f', '#75708f', '#4e5c80'], 7);
    c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 28; i++) { const y = 406 + i * 11, w = (24 + i * 5) * (0.55 + 0.45 * Math.sin(t * 2 + i * 1.8)); c.fillStyle = `rgba(255,214,140,${0.4 - i * 0.011})`; c.fillRect(420 - w + Math.sin(t + i) * 9, y, w * 2, 3.4); } c.restore();
    gulls(c, t);
  }
  function gulls(c, t) { c.strokeStyle = '#fdf5ee'; c.lineWidth = 3; c.lineCap = 'round'; for (let i = 0; i < 5; i++) { const x = ((i * 290 + t * (34 + i * 6)) % 1500) - 100, y = 150 + i * 34 + Math.sin(t * 0.8 + i) * 18, f = Math.sin(t * 5 + i * 2) * 7, s = 11 + i * 2; c.beginPath(); c.moveTo(x - s, y - f); c.quadraticCurveTo(x - s * 0.4, y - 5, x, y); c.quadraticCurveTo(x + s * 0.4, y - 5, x + s, y - f); c.stroke(); } }
  function rail(c) { c.drawImage(still('rail', c => { rect(c, 0, 640, W, 80, '#5e4b52'); for (let x = 30; x < W; x += 152) rect(c, x, 482, 10, 170, '#f1ebe6'); for (const [y, h] of [[474, 14], [536, 7], [592, 7]]) rect(c, 0, y, W, h, '#fbf6f0'); }), 0, 0); }

  function fist(c, x, y, a, s = 1) { // 戴白手套、握住舵轮的手
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); c.strokeStyle = '#8e97ab'; c.lineWidth = 2; c.fillStyle = '#26385c'; rr(c, -30, 26, 60, 90, 12); c.fill(); c.fillStyle = '#e2bd62'; c.fillRect(-30, 44, 60, 6); c.fillRect(-30, 56, 60, 6);
    c.fillStyle = '#fbfbfd'; rr(c, -28, -12, 56, 46, 17); c.fill(); c.stroke(); for (let i = 0; i < 4; i++) { rr(c, -30 + i * 14.5, -24, 16, 34, 8); c.fill(); c.stroke(); } c.restore();
  }

  // ---------- 动态 CG ----------
  const cam = (c, t, a, b, dur) => { const k = ease(t / dur), z = a[2] + (b[2] - a[2]) * k, hw = W / 2 / z, hh = H / 2 / z, x = Math.max(hw, Math.min(W - hw, a[0] + (b[0] - a[0]) * k)), y = Math.max(hh, Math.min(H - hh, a[1] + (b[1] - a[1]) * k)); c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-x, -y); };
  const CG = {
    radio: { title: '深夜零点的声音', char: 'lin', camera: [[700, 390, 1.32], [640, 360, 1.02], 9], variants: [{ name: '播音', expr: 'normal', talk: 1, turn: -0.35, ly: 0.2 }, { name: '侧耳', expr: 'closed', turn: -0.2, tilt: -0.05 }, { name: '笑意', expr: 'smile', turn: 0.15, tilt: 0.05 }], draw(c, t, v) {
      BG.studio.draw(c, t); person(c, 'lin', { ...v, phones: 1 }, t, 660, 268, 0.98, sideLight('#ffb070', 0.3, '#20325c', 0.34));
      // 前景：麦克风与调音台
      c.save(); c.strokeStyle = '#15171d'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.moveTo(150, 640); c.lineTo(230, 380); c.lineTo(448, 432); c.stroke();
      c.translate(486, 432); c.rotate(-0.22); c.fillStyle = '#1b1e26'; rr(c, -42, -34, 104, 68, 30); c.fill(); c.fillStyle = '#596274'; rr(c, 8, -30, 50, 60, 26); c.fill(); c.strokeStyle = '#2a2f3a'; c.lineWidth = 2; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(14 + i * 7, -28); c.lineTo(14 + i * 7, 28); c.stroke(); } c.restore();
      rect(c, -200, 612, W + 400, 240, vgrad(c, [[0, '#252a35'], [1, '#11141b']], 612, 720)); rect(c, -200, 608, W + 400, 6, '#4b5568');
      for (let i = 0; i < 15; i++) { const x = 90 + i * 78, lv = 0.35 + 0.35 * Math.sin(t * 6 + i * 1.7) * (v.talk ? 1 : 0.35) + 0.2 * Math.sin(t * 9.1 + i); for (let j = 0; j < 7; j++) rect(c, x, 690 - j * 9, 26, 6, j / 7 < lv ? (j > 5 ? '#ff6a55' : j > 3 ? '#ffd166' : '#63e6a4') : '#2d3442'); rect(c, x + 40, 632, 5, 62, '#0b0d12'); rect(c, x + 33, 650 + Math.sin(i * 2.2) * 14, 19, 11, '#aeb8c8'); }
    } },
    candle: { title: '停电的第二夜', char: 'lin', camera: [[600, 380, 1.0], [690, 290, 1.38], 14], variants: [{ name: '烛光', expr: 'tender', turn: -0.4, tilt: -0.06 }, { name: '移开视线', expr: 'shy', turn: 0.3, tilt: 0.05 }, { name: '靠近', expr: 'closed', turn: -0.15, tilt: -0.1, near: 1 }], draw(c, t, v) {
      BG.lounge.draw(c, t); const f = flicker(t), s = v.near ? 1.22 : 1.08;
      person(c, 'lin', v, t, 700, v.near ? 318 : 296, s, l => { sideLight('#1a1024', 0.72, '#ff9440', 0.55 * f)(l); });
      glow(c, 330, 610, 560, 'rgba(255,150,70,.42)', f); candle(c, 330, 742, t, 1.7);
      for (let i = 0; i < 14; i++) { const u = (t * 0.05 + i * 0.071) % 1; glow(c, 240 + (i * 97) % 700 + Math.sin(t * 0.6 + i) * 24, 700 - u * 620, 7, 'rgba(255,200,120,.8)', Math.sin(u * Math.PI) * 0.8); }
    } },
    tape: { title: '雨夜码头的胶布', char: 'gu', camera: [[560, 330, 1.0], [560, 400, 1.24], 12], variants: [{ name: '低头', expr: 'serious', turn: -0.25, tilt: -0.05, ly: 0.9, lx: -0.3 }, { name: '抬眼', expr: 'shy', turn: -0.2, tilt: -0.03 }, { name: '调侃', expr: 'tease', turn: -0.1, tilt: 0.04 }], draw(c, t, v) {
      BG.harbor.draw(c, t); person(c, 'gu', { ...v, outfit: 'rain', wind: 0.12 + Math.sin(t) * 0.06 }, t, 700, 262, 1.02, sideLight('#1a2f55', 0.55, '#ffcb80', 0.42));
      // 前景：主角伸出的手，掌上缠着白胶布；她的手捏着胶布一端
      const b = Math.sin(t * 1.3) * 4, wrap = Math.sin(t * 1.1) * 16;
      Art.limb(c, [120, 820], [318, 640 + b], 78, 60, '#39404d', '#1b2029'); Art.hand(c, { skin: '#eac4ae', line: '#5b3a34' }, 'flat', 330, 628 + b, -0.72, 2.5);
      c.save(); c.translate(370, 590 + b); c.rotate(-0.72); c.fillStyle = '#f6f3ea'; c.strokeStyle = '#a9a494'; c.lineWidth = 2; for (const x of [-22, 0, 20]) { c.beginPath(); c.moveTo(x, -55); c.lineTo(x + 24, -53); c.lineTo(x + 20, 54); c.lineTo(x - 4, 52); c.closePath(); c.fill(); c.stroke(); } c.restore();
      const hx = 566 + wrap, hy = 520 - wrap * 0.6 + b;
      c.strokeStyle = '#a9a494'; c.lineWidth = 23; c.beginPath(); c.moveTo(412, 566 + b); c.lineTo(hx - 30, hy + 6); c.stroke(); c.strokeStyle = '#f6f3ea'; c.lineWidth = 19; c.stroke();
      Art.limb(c, [850, 650], [hx + 46, hy + 14], 50, 34, '#e2a62e', '#6a430d'); Art.hand(c, Art.CHARS.gu, 'grip', hx + 24, hy + 8, 3.36, 1.5);
      glow(c, 343, 300, 640, 'rgba(255,190,110,.16)'); rain(c, t + 5, 60, 0.22, 0.3);
    } },
    soup: { title: '录音间里的鱼汤', camera: [[640, 380, 1.26], [640, 360, 1.0], 9], variants: [{ name: '斗嘴', lin: 'surprise', gu: 'tease' }, { name: '大笑', lin: 'laugh', gu: 'laugh' }, { name: '等你回答', lin: 'tender', gu: 'normal' }], draw(c, t, v) {
      BG.studio_day.draw(c, t); const face = v.lin === 'tender', L = sideLight('#ffdcae', 0.1, '#6b7f95', 0.16);
      const talk = v.talk && !face ? 1 : 0;
      person(c, 'gu', { expr: v.gu, pose: face ? null : 'cross', turn: face ? 0.1 : 0.45, talk, tilt: 0.03 }, t, 380, 264, 0.9, L);
      person(c, 'lin', { expr: v.lin, pose: 'chest', turn: face ? -0.1 : -0.45, talk: 0, tilt: -0.03 }, t, 905, 282, 0.9, L);
      rect(c, -40, 606, W + 80, 160, vgrad(c, [[0, '#b98459'], [1, '#75503a']], 606, 720)); rect(c, -40, 602, W + 80, 6, '#e0b283');
      for (const x of [240, 1030]) { c.fillStyle = '#eef1ef'; c.strokeStyle = '#7c8a8c'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 62, 632); c.quadraticCurveTo(x - 46, 694, x, 694); c.quadraticCurveTo(x + 46, 694, x + 62, 632); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#ecd9a5'; c.beginPath(); c.ellipse(x, 632, 62, 13, 0, 0, TAU); c.fill(); c.stroke(); steam(c, x, 620, t + x, 0.7); }
      c.fillStyle = '#3f4b57'; c.strokeStyle = '#1f2730'; c.lineWidth = 3; rr(c, 505, 576, 270, 112, 26); c.fill(); c.stroke(); for (const x of [478, 768]) { rr(c, x, 600, 34, 26, 8); c.fill(); c.stroke(); }
      c.fillStyle = '#f0e2b8'; c.beginPath(); c.ellipse(640, 580, 132, 25, 0, 0, TAU); c.fill(); c.stroke();
      const f = Math.sin(t * 0.8) * 5; c.fillStyle = '#93a9b3'; c.strokeStyle = '#4d626c'; c.lineWidth = 2; c.beginPath(); c.moveTo(552 + f, 578); c.quadraticCurveTo(620 + f, 556, 690 + f, 577); c.lineTo(722 + f, 564); c.lineTo(716 + f, 592); c.lineTo(690 + f, 581); c.quadraticCurveTo(620 + f, 600, 552 + f, 578); c.fill(); c.stroke(); c.fillStyle = '#1f2730'; c.beginPath(); c.arc(574 + f, 575, 3, 0, TAU); c.fill();
      c.fillStyle = '#6aa35a'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(560 + i * 27 + Math.sin(t + i) * 4, 590 - (i % 3) * 9, 6, 3, i, 0, TAU); c.fill(); }
      for (const x of [590, 640, 690]) steam(c, x, 566, t + x * 0.1, 1.2);
    } },
    coffee: { title: '台风天的早安', char: 'lin', camera: [[640, 420, 1.3], [640, 330, 1.08], 11], variants: [{ name: '早安', expr: 'shy', turn: 0.2, tilt: 0.04 }, { name: '取笑', expr: 'tease', turn: -0.2, tilt: -0.05 }, { name: '大笑', expr: 'laugh', turn: 0, tilt: 0.04 }], draw(c, t, v) {
      BG.studio_day.draw(c, t); person(c, 'lin', { ...v, outfit: 'blouse', pose: 'mug' }, t, 640, 286, 1.0, sideLight('#fff0dc', 0.2, '#7890a8', 0.22)); glow(c, 710, 200, 560, 'rgba(225,238,246,.16)');
    } },
    handset: { title: '本船今日载客一人', char: 'gu', camera: [[700, 280, 1.36], [640, 350, 1.04], 11], variants: [{ name: '广播', expr: 'smile', turn: 0.3, talk: 1 }, { name: '听见自己', expr: 'shy', turn: -0.35, tilt: -0.07 }], draw(c, t, v) {
      bridge(c, t, true); person(c, 'gu', { ...v, outfit: 'casual', hair: 'down', pose: 'mic' }, t, 620, 272, 1.0, sideLight('#eef4f6', 0.16, '#5f7a90', 0.24));
      if (v.talk) for (let i = 0; i < 3; i++) { const u = (t * 0.7 + i / 3) % 1; c.strokeStyle = `rgba(255,255,255,${0.6 * (1 - u)})`; c.lineWidth = 4; c.beginPath(); c.arc(985, 150, 24 + u * 70, 2.5, 3.8); c.stroke(); }
      c.fillStyle = '#39465a'; rr(c, 985, 106, 104, 88, 10); c.fill(); c.strokeStyle = '#161f2c'; c.lineWidth = 3; c.stroke(); for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(1000, 122 + i * 11); c.lineTo(1074, 122 + i * 11); c.stroke(); }
    } },
    helm: { title: '风浪里的舵', char: 'gu', camera: [[640, 360, 1.04], [650, 300, 1.26], 12], variants: [{ name: '掌舵', expr: 'serious', turn: 0.3, lx: 0.3 }, { name: '回头', expr: 'tease', turn: -0.4, tilt: -0.05 }, { name: '松一口气', expr: 'smile', turn: -0.15, tilt: 0.04 }], draw(c, t, v) {
      bridge(c, t); const roll = Math.sin(t * 0.55), wheel = Math.sin(t * 0.55 + 0.5) * 0.2;
      person(c, 'gu', v, t, 640 + roll * 8, 262, 0.96, l => { sideLight('#79c7d6', 0.24, '#0b1a33', 0.45, -1)(l); const p = Math.max(0, Math.cos(t * 0.7 + 0.4)); l.globalAlpha = 0.2 * p * p; l.fillStyle = '#fff0c4'; l.fillRect(0, 0, W, H); });
      c.save(); c.translate(640, 706); c.rotate(wheel); c.strokeStyle = '#4a2c1e'; c.lineWidth = 30; c.beginPath(); c.arc(0, 0, 186, 0, TAU); c.stroke(); c.strokeStyle = '#8c5a39'; c.lineWidth = 20; c.stroke(); c.strokeStyle = '#d6a566'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 186, 0, TAU); c.stroke();
      for (let i = 0; i < 8; i++) { c.save(); c.rotate(i * TAU / 8); c.fillStyle = '#7b4c30'; rr(c, -9, -252, 18, 236, 8); c.fill(); c.fillStyle = '#a56c44'; rr(c, -12, -256, 24, 48, 11); c.fill(); c.restore(); }
      c.fillStyle = '#d6a566'; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill(); fist(c, -142, -120, -0.35, 1.05); fist(c, 142, -120, 0.35, 1.05); c.restore();
    } },
    dawn: { title: '风停之后的甲板', char: 'gu', camera: [[520, 330, 1.22], [660, 360, 1.02], 11], variants: [{ name: '迎风', expr: 'closed', turn: -0.45, tilt: -0.04 }, { name: '回望', expr: 'tender', turn: 0.1, tilt: 0.04 }, { name: '大笑', expr: 'laugh', turn: 0, tilt: 0.05 }], draw(c, t, v) {
      dawnSky(c, t); rail(c); const w = 0.75 + Math.sin(t * 0.9) * 0.3;
      person(c, 'gu', { ...v, outfit: 'casual', hair: 'down', wind: w }, t, 760, 272, 1.02, sideLight('#5a4a7c', 0.32, '#ffb469', 0.46));
      glow(c, 420, 380, 620, 'rgba(255,190,120,.2)');
      for (let i = 0; i < 18; i++) { const u = (t * 0.09 + i * 0.137) % 1; c.save(); c.translate(u * 1500 - 100, 180 + (i * 83) % 460 + Math.sin(t + i) * 24); c.rotate(t * 1.4 + i); c.globalAlpha = 0.75; c.fillStyle = '#fff3e4'; c.beginPath(); c.ellipse(0, 0, 6, 3, 0, 0, TAU); c.fill(); c.restore(); }
    } },
    sail: { title: '首班船', camera: [[560, 370, 1.24], [640, 360, 1.0], 13], variants: [{ name: '启航' }], draw(c, t) {
      dawnSky(c, t); const x = 700 + Math.min(t, 40) * 5, y = 520 + Math.sin(t * 0.9) * 5;
      c.save(); c.globalAlpha = 0.5; c.strokeStyle = '#fff6ea'; c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(x - 180 - i * 60, y + 40 + i * 5 + Math.sin(t * 2 + i) * 3); c.lineTo(x - 250 - i * 74, y + 46 + i * 9); c.stroke(); } c.restore();
      ferry(c, x, y, 1.0, true); for (let i = 0; i < 8; i++) { const u = (t * 0.16 + i / 8) % 1; c.fillStyle = `rgba(255,250,244,${0.5 * (1 - u)})`; c.beginPath(); c.arc(x - 58 - u * 190, y - 176 - u * 80, 10 + u * 34, 0, TAU); c.fill(); }
      c.save(); c.globalAlpha = 0.85; sea(c, t * 1.1, 590, ['#5b6488', '#3f4c70'], 9); c.restore();
    } },
  };

  function drawBG(c, id, t) { (BG[id] || BG.black).draw(c, t); }
  function drawCG(c, id, vi, t, camT = null, talk) {
    const g = CG[id]; let v = g.variants[vi] || g.variants[0]; if (talk !== undefined) v = { ...v, talk }; c.save(); if (camT !== null && g.camera) cam(c, camT, ...g.camera); g.draw(c, t, v); c.restore();
  }
  function drawSprite(c, id, P, t, x, bgId, alpha) {
    const light = (BG[bgId] || BG.black).light; c.save(); c.globalAlpha = alpha; person(c, id, P, t, x, 236, 0.9, light); c.restore();
  }
  window.Scenes = { W, H, BG, CG, drawBG, drawCG, drawSprite, ease };
})();
