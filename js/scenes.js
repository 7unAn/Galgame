/* 背景与动态 CG。坐标固定按 1280×720 书写，实际像素按 Q 倍绘制；t 是场景开始后的秒数。
 * 有图片素材（tools/pack-art.py 打包）时用图片，没有时用代码绘制。 */
(function () {
  'use strict';
  const W = 1280, H = 720, TAU = Math.PI * 2, rr = Art.rr;
  let Q = 1, cache = {};
  const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.round(w); cv.height = Math.round(h); return cv; };
  // 静态部分只画一次
  function still(key, fn) {
    if (!cache[key]) { const cv = canvas(W * Q, H * Q), c = cv.getContext('2d'); c.scale(Q, Q); fn(c); cache[key] = cv; }
    return cache[key];
  }
  let layerCv = canvas(W, H);
  /** 按屏幕的真实像素绘制，避免放大后发糊 */
  function setQuality(q) { Q = q; cache = {}; layerCv = canvas(W * Q, H * Q); if (window.Rig) Rig.resize(W, H, Q); }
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

  // ---------- 图片素材 ----------
  const pack = group => (window.ART_PACK || {})[group], images = {};
  function load(key) {
    const [group, name] = key.split('/'), src = (pack(group) || {})[name];
    if (!images[key] && src) { // 换成二进制再交给浏览器，读好以后放掉包里那一大段文字，省一半以上的内存；换不成时照旧用文字
      const im = images[key] = new Image(); let url = src;
      try { const raw = atob(src.slice(src.indexOf(',') + 1)), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i); url = URL.createObjectURL(new Blob([bytes], { type: src.slice(5, src.indexOf(';')) })); } catch (e) { /* 用原来的 */ }
      im.onload = () => { im.onload = im.onerror = null; if (url !== src) URL.revokeObjectURL(url); pack(group)[name] = true; }; im.onerror = () => { im.onerror = null; if (url !== src) im.src = src; }; im.src = url;
    }
    return images[key];
  }
  function picture(group, name) { const im = load(group + '/' + name); return im && im.complete && im.naturalWidth ? im : null; }
  // 启动时建好全部图片，先解码常用的几张；其余由 warm 在用到之前解码，避免换表情时卡顿。后到的图片包载入后再调用一次，只补新图
  const decoding = new Map(), early = new Set();
  function decode(key) {
    const im = load(key); if (!im) return;
    if (!decoding.has(key)) decoding.set(key, im.decode()
      .catch(() => console.warn(`图片 ${key} 无法载入`))
      .finally(() => decoding.delete(key)));
    return decoding.get(key);
  }
  function preload() {
    const keys = []; for (const g in window.ART_PACK || {}) for (const n in window.ART_PACK[g]) { load(g + '/' + n); if (['normal', 'smile', 'closed', 'talk1', 'talk2', 'surprise', 'bookshop', 'street', 'title-0', 'title-0-closed'].includes(n) && !early.has(g + '/' + n)) { keys.push(g + '/' + n); early.add(g + '/' + n); } }
    return Promise.all(keys.map(decode)); // 每到一个图片包都会来一次，解过的不再解
  }
  function warm(keys) { return Promise.all(keys.map(decode)); }
  // 某个表情没有画时，用最接近的一张代替；换装的图片命名为「服装-表情」，没有这套服装时穿原来的
  function named(id, expr, wear) {
    const P = pack(id), A = Art.CHARS[id].art; if (!P || !A) return null;
    const dress = wear && P[wear + '-normal'] ? wear + '-' : ''; let n = expr || 'normal'; while (n !== 'normal' && !P[dress + n]) n = A.instead[n] || 'normal'; return dress + n;
  }
  function face(id, expr, wear) { const n = named(id, expr, wear); return n && picture(id, n); }

  // 换表情时的小动作：受惊跳一下、害羞缩一下、生气抖一抖
  const moods = {};
  function mood(id, expr, t) { const m = moods[id] = moods[id] || { expr, at: -9, from: [0, 0], now: [0, 0] }; if (m.expr !== expr || t < m.at) { m.expr = expr; m.at = t; m.from = m.now; } return t - m.at; }
  // 上一个表情的动作没做完就换了新表情时，用 0.22 秒接过去，不会突然跳回原位
  function pose(id, expr, u, t) { const m = moods[id], a = act(expr, u, t), k = 1 - ease(u / 0.22); return (m.now = [a[0] + m.from[0] * k, a[1] + m.from[1] * k]); }
  function act(expr, u, t) {
    const hop = (h, d, n = 1) => { // 连跳时每次都平稳起落；单跳落地后轻轻沉一下再回正
      if (n > 1) return u < d * n ? -(0.5 - 0.5 * Math.cos(u / d * TAU)) * h * (1 - u / (d * n) * 0.55) : 0;
      if (u < d) return -Math.sin(u / d * Math.PI) * h * (1 - u / d * 0.55); const w = u - d; return Math.PI * h / d * 0.45 / 17.3 * Math.exp(-10 * w) * Math.sin(17.3 * w);
    }, shake = (a, d) => (u < d ? Math.sin(u * 36) * a * (1 - u / d) : 0), settle = ease(u / 0.35);
    switch (expr) {
      case 'surprise': return [0, hop(20, 0.32)]; case 'laugh': return [0, hop(9, 0.27, 3)]; case 'pout': case 'sulk': return [shake(7, 0.5), 0]; case 'dot': return [0, hop(7, 0.18)];
      case 'panic': return [Math.sin(t * 27) * 1.5, hop(7, 0.2, 3)]; case 'dizzy': return [Math.sin(t * 2.6) * 9, Math.abs(Math.sin(t * 2.6)) * 5]; case 'bliss': return [Math.sin(t * 3) * 4, -Math.abs(Math.sin(t * 3)) * 4];
      case 'shy': return [0, settle * 9]; case 'sad': case 'teary': return [0, settle * 11]; case 'proud': return [0, -settle * 7]; default: return [0, 0];
    }
  }
  // 漫画符号：汗滴、生气、省略号、闪光……跟着表情弹出来
  function star4(c, x, y, r, a = 0) { c.beginPath(); for (let i = 0; i < 8; i++) { const k = a + i * TAU / 8, d = i % 2 ? r * 0.28 : r; c.lineTo(x + Math.cos(k) * d, y + Math.sin(k) * d); } c.closePath(); c.fill(); c.stroke(); }
  function drop(c, x, y, r) { c.beginPath(); c.moveTo(x, y - r * 1.7); c.bezierCurveTo(x + r * 0.5, y - r * 0.6, x + r, y - r * 0.2, x + r, y + r * 0.25); c.arc(x, y + r * 0.25, r, 0, Math.PI); c.bezierCurveTo(x - r, y - r * 0.2, x - r * 0.5, y - r * 0.6, x, y - r * 1.7); c.fill(); c.stroke(); }
  function mark(c, expr, u, x, y, s, t) {
    const lasting = expr === 'dizzy' || expr === 'bliss' || expr === 'panic', a = Math.min(1, u / 0.12) * (lasting ? 1 : 1 - ease((u - 1.7) / 0.4)); if (a <= 0) return;
    const pop = u < 0.28 ? 1 + Math.sin(u / 0.28 * Math.PI) * 0.35 : 1; c.save(); c.globalAlpha *= a; c.translate(x, y); c.scale(s * pop, s * pop); c.lineCap = c.lineJoin = 'round'; c.lineWidth = 2.5; c.strokeStyle = '#fff';
    switch (expr) {
      case 'pout': case 'sulk': c.translate(128, -108); for (const [k, col] of [[13, '#fff'], [7, '#e2516a']]) { c.strokeStyle = col; c.lineWidth = k; for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * TAU / 4); c.beginPath(); c.moveTo(7, 25); c.quadraticCurveTo(9, 9, 25, 7); c.stroke(); c.restore(); } } break;
      case 'jito': c.fillStyle = '#a9d6f5'; c.strokeStyle = '#5b8fb8'; drop(c, 122, -78 + Math.min(1, u / 1.4) * 34, 12); break;
      case 'panic': c.fillStyle = '#bfe3fb'; c.strokeStyle = '#5b8fb8'; for (let i = 0; i < 5; i++) { const k = (t * 1.5 + i * 0.2) % 1, g = -2.5 + i * 0.47; c.save(); c.globalAlpha *= 1 - k; c.translate(Math.cos(g) * (120 + k * 60), -20 + Math.sin(g) * (120 + k * 50)); c.rotate(g + Math.PI / 2); drop(c, 0, 0, 8); c.restore(); } break;
      case 'dizzy': c.fillStyle = '#ffd866'; c.strokeStyle = '#b98524'; for (let i = 0; i < 4; i++) { const k = t * 2.4 + i * TAU / 4; star4(c, Math.cos(k) * 104, -158 + Math.sin(k) * 24, 15 + Math.sin(k) * 4, t); } break;
      case 'bliss': for (let i = 0; i < 5; i++) { const k = (t * 0.45 + i / 5) % 1, X = (i % 2 ? 1 : -1) * (112 + (i * 37) % 44); c.save(); c.globalAlpha *= Math.sin(k * Math.PI); c.translate(X + Math.sin(t + i) * 8, 40 - k * 170); c.rotate(t * 0.6 + i); c.fillStyle = i % 2 ? '#ffc4d4' : '#fff0b8'; c.strokeStyle = '#fff'; for (let p = 0; p < 5; p++) { c.rotate(TAU / 5); c.beginPath(); c.ellipse(0, -8, 5.5, 8, 0, 0, TAU); c.fill(); c.stroke(); } c.fillStyle = '#ffd866'; c.beginPath(); c.arc(0, 0, 4.5, 0, TAU); c.fill(); c.restore(); } break;
      case 'proud': c.fillStyle = '#ffe58a'; c.strokeStyle = '#d29c33'; star4(c, 118, -112, 24 * (0.8 + Math.abs(Math.sin(t * 4)) * 0.3), 0); star4(c, 150, -76, 12, 0); break;
      case 'surprise': c.strokeStyle = '#fff'; c.lineWidth = 11; for (const [x0, y0, x1, y1] of [[104, -112, 124, -148], [126, -92, 160, -114], [136, -64, 174, -70]]) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } c.strokeStyle = '#f2a33a'; c.lineWidth = 6; for (const [x0, y0, x1, y1] of [[104, -112, 124, -148], [126, -92, 160, -114], [136, -64, 174, -70]]) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } break;
      case 'dot': rr(c, 92, -150, 86, 42, 18); c.fillStyle = 'rgba(255,255,255,.94)'; c.fill(); c.fillStyle = '#5d6378'; for (let i = 0; i < 3; i++) if (u > 0.2 + i * 0.22) { c.beginPath(); c.arc(114 + i * 21, -129, 5, 0, TAU); c.fill(); } break;
      case 'shy': c.fillStyle = 'rgba(255,255,255,.9)'; c.strokeStyle = '#f0b6be'; for (const k of [-1, 1]) { const v = Math.min(1, u / 1.2); c.save(); c.globalAlpha *= 1 - v * 0.7; c.translate(k * (100 + v * 22), -104 - v * 26); for (const [a, b, d] of [[0, 0, 13], [13, 5, 10], [-12, 6, 9]]) { c.beginPath(); c.arc(a, b, d, 0, TAU); c.fill(); } c.restore(); } break;
      case 'laugh': c.fillStyle = '#ffcf5c'; c.strokeStyle = '#fff'; star4(c, 126, -100, 13, t); star4(c, -122, -78, 10, -t); break;
    }
    c.restore();
  }

  // 眼泪：在下眼睑聚成一滴，停一停，沿着脸颊滑下来，留一道很淡的水痕。两只眼睛轮流，u 是换成这个表情以后的秒数
  function tears(c, id, u, s) {
    const R = Art.CHARS[id].art.rig, F = R.face; c.save(); c.lineCap = 'round';
    R.eyes.forEach((e, i) => {
      const T = u - 1.2 - i * 2.6, k = T % 5.4; if (T < 0 || k > 3.6) return;
      const x0 = e[0] + (i ? 0.1 : 0.2) * e[2], y0 = e[1] + e[3] * 1.02, x1 = x0 + (F.cx + F.rx * 0.06 - x0) * (i ? 0.3 : 0.66), y1 = y0 + (F.cy + F.ry - y0) * 0.6; // 左边的脸颊收得早，泪痕要往里走
      const at = q => Rig.at(id, R, x0 + (x1 - x0) * q ** 1.4, y0 + (y1 - y0) * q), p = Math.max(0, Math.min(1, (k - 0.7) / 1.9)), q = p < 0.4 ? 0.2 * ease(p / 0.4) : 0.2 + 0.8 * ((p - 0.4) / 0.6) ** 1.6;
      const dry = 1 - ease((k - 2.5) / 1.1), n = 14; for (let j = 0; j < n; j++) { const a = at(q * j / n), b = at(q * (j + 1) / n); c.globalAlpha = 0.34 * dry * (0.3 + 0.7 * j / n); c.strokeStyle = '#fff'; c.lineWidth = 2.6 * s; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }
      const r = 4.2 * s * (0.35 + 0.65 * ease(k / 0.7)), [x, y] = at(q), fade = 1 - ease((p - 0.88) / 0.12); if (fade <= 0) return;
      c.globalAlpha = 0.95 * fade; const g = c.createLinearGradient(x, y - r * 1.7, x, y + r * 1.2); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(0.55, 'rgba(244,240,250,.42)'); g.addColorStop(1, 'rgba(255,255,255,.9)');
      c.fillStyle = g; c.strokeStyle = 'rgba(168,112,122,.5)'; c.lineWidth = 0.8 * s; drop(c, x, y, r); c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.ellipse(x - r * 0.32, y - r * 0.1, r * 0.22, r * 0.42, 0.3, 0, TAU); c.fill();
    });
    c.restore();
  }

  /** 把角色画到独立图层，再叠加场景光，最后合成到画面 */
  function strips(l, im, x, y, w, h, t) { // 不支持 WebGL 时整张轻微摆动
    const n = 90, sh = im.naturalHeight / n, breath = Math.sin(t * 1.5) * 0.0035;
    for (let i = 0; i < n; i++) { const k = 1 - i / n, dx = Math.sin(t * 0.7 + k * 1.3) * 2.6 * k * k; l.drawImage(im, 0, i * sh, im.naturalWidth, sh, x + dx, y + i * h / n - breath * h * k, w, h / n + 1); }
  }
  const voiced = P => (P.talk && window.Sound && Sound.Voice.level ? { ...P, mouth: Sound.Voice.level() } : P);
  function portrait(l, id, P, t, x, y, s) {
    const A = Art.CHARS[id].art, get = n => face(id, n, P.outfit), im = get(P.expr), { rest } = (A.rig.look || {})[P.expr] || {}; if (!im) return false;
    const u = A.unit * s, place = { x: x - A.cx * u, y: y + 18 * s - A.eyeY * u, u };
    const out = window.Rig && Rig.render(id, A.rig, { face: im, shut: get('closed') || im, half: get(rest || 'talk1') || im, open: get(rest || 'talk2') || im, round: get('surprise') }, voiced(P), t, place);
    if (out) l.drawImage(out, 0, 0, W, H); else { const w = (A.rig.size || im.naturalWidth) * u; strips(l, im, place.x, place.y, w, w * im.naturalHeight / im.naturalWidth, t); } return true;
  }
  function person(c, id, P, t, x, y, s, light, marks) {
    const l = layerCv.getContext('2d'), u = mood(id, P.expr, t), [ax, ay] = pose(id, P.expr, u, t);
    l.setTransform(Q, 0, 0, Q, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.clearRect(0, 0, W, H);
    const drawn = Art.CHARS[id].art && portrait(l, id, Array.isArray(light) ? { ...P, tone: light } : P, t, x + ax * s, y + ay * s, s);
    if (!drawn) { l.save(); l.translate(x + ax * s, y + ay * s); l.scale(s, s); Art.draw(l, id, P, t); l.restore(); }
    // 全身由上到下渐暗，让人物有体积感
    l.globalCompositeOperation = 'source-atop'; l.fillStyle = vgrad(l, [[0, 'rgba(24,20,48,0)'], [1, `rgba(24,20,48,${drawn ? 0.18 : 0.3})`]], y + 150 * s, y + 620 * s); l.fillRect(0, 0, W, H); l.globalCompositeOperation = 'source-over';
    if (light && light.call) { l.globalCompositeOperation = 'source-atop'; light(l); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; }
    if (P.dim) { l.globalCompositeOperation = 'source-atop'; l.fillStyle = `rgba(26,26,58,${0.17 * P.dim})`; l.fillRect(0, 0, W, H); l.globalCompositeOperation = 'source-over'; }
    c.drawImage(layerCv, 0, 0, W, H);
    if (marks) mark(c, P.expr, u, x + ax * s, y + ay * s, s, t);
    if (P.expr === 'teary' && drawn && window.Rig && Rig.at(id, Art.CHARS[id].art.rig, 0, 0)) tears(c, id, u, s);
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
      }), 0, 0, W, H);
      sea(c, t, 384, ['#1d3557', '#182c4b', '#13233e'], 7, 560);
      ferry(c, 900, 452 + Math.sin(t * 0.9) * 5, 0.95, false);
      c.drawImage(still('harbor2', c => {
        rect(c, 0, 560, W, 160, vgrad(c, [[0, '#2b3548'], [1, '#121826']], 560, 720)); rect(c, 0, 554, W, 10, '#465672');
        for (const x of [120, 520, 1130]) { rect(c, x, 528, 26, 40, '#10151f'); rect(c, x - 6, 522, 38, 12, '#1d2636'); }
        rect(c, 268, 150, 9, 420, '#0e141f'); rect(c, 268, 150, 84, 7, '#0e141f'); rect(c, 326, 155, 34, 11, '#ffe6ae');
      }), 0, 0, W, H);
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
      }), 0, 0, W, H);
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
      }), 0, 0, W, H);
      rain(c, t, 110, 0.35, 0.4, k => k.rect(477, 97, 466, 286)); glassDrops(c, t, 477, 97, 466, 286); glow(c, 710, 240, 620, 'rgba(210,228,240,.2)');
    } },
    lounge: { name: '电台休息室·停电', light: tint('#3a1f1a', 0.28), draw(c, t) {
      c.drawImage(still('lounge', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#17141d'], [1, '#2a1e20']])); nightTown(c, 110, 70, 420, 330, 21);
        rect(c, 110, 70, 420, 330, 'rgba(8,10,22,.35)'); windowFrame(c, 110, 70, 420, 330, '#120e14', 2); shelf(c, 900, 90, 300, 4, 40);
        c.fillStyle = '#33272c'; rr(c, 330, 440, 660, 170, 34); c.fill(); c.fillStyle = '#43333a'; rr(c, 300, 520, 720, 120, 30); c.fill();
        rect(c, 0, 640, W, 80, '#140f14');
      }), 0, 0, W, H);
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
  // ---------- 《夜航书店》的场景 ----------
  function snow(c, t, n = 120, a = 0.85, clip) {
    c.save(); if (clip) { c.beginPath(); clip(c); c.clip(); } c.fillStyle = '#fff';
    for (let i = 0; i < n; i++) { const [x, y, z] = drops[i % 220], v = 34 + z * 60, yy = ((y * 760 + t * v) % 760) - 20, xx = (((x * 1360 + Math.sin(t * 0.6 + i) * 26 + t * 12) % 1360) + 1360) % 1360 - 40; c.globalAlpha = a * (0.35 + z * 0.65); c.beginPath(); c.arc(xx, yy, 1.4 + z * 3, 0, TAU); c.fill(); }
    c.restore();
  }
  function snowTown(c, x, y, w, h, day) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); rect(c, x, y, w, h, vgrad(c, day ? [[0, '#a9c3e2'], [1, '#fdf0e2']] : [[0, '#2b2f52'], [1, '#77709a']], y, y + h));
    const q = rnd(17); for (let i = 0; i < 9; i++) { const bw = 70 + q() * 80, bx = x + (i / 9) * w - 20, bh = h * (0.25 + q() * 0.35), by = y + h - bh; rect(c, bx, by, bw, bh, day ? '#c3bccb' : '#454168'); rect(c, bx - 4, by - 7, bw + 8, 10, '#f6f5fb'); for (let j = 0; j < 6; j++) if (q() > 0.4) rect(c, bx + 10 + q() * (bw - 28), by + 16 + q() * bh * 0.7, 9, 12, day ? '#e9e4ee' : '#ffdf9f'); }
    c.restore();
  }
  function lamp(c, x, y, s) { c.save(); c.translate(x, y); c.scale(s, s); rect(c, -3, -70, 6, 70, '#8a6a4a'); rr(c, -26, -6, 52, 9, 4); c.fillStyle = '#8a6a4a'; c.fill(); c.fillStyle = '#ffe9bd'; c.beginPath(); c.moveTo(-24, -112); c.lineTo(24, -112); c.lineTo(42, -64); c.lineTo(-42, -64); c.closePath(); c.fill(); c.restore(); glow(c, x, y - 80 * s, 330 * s, 'rgba(255,214,150,.55)'); }
  Object.assign(BG, {
    bookshop: { name: '夜航书店', light: tint('#ffd9a8', 0.08), draw(c, t) {
      c.drawImage(still('bookshop', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#4b3b46'], [1, '#7d6259']])); shelf(c, 20, 30, 380, 6, 61); shelf(c, 880, 30, 380, 6, 88);
        for (const x of [8, 400, 868, 1260]) rect(c, x, 10, 12, 580, '#4a332f');
        snowTown(c, 452, 90, 376, 330); windowFrame(c, 452, 90, 376, 330, '#5b3f39', 2); rect(c, 434, 420, 412, 16, '#7a5749');
        rect(c, 0, 590, W, 130, vgrad(c, [[0, '#96705b'], [1, '#54393a']], 590, 720)); rect(c, 0, 584, W, 8, '#c0967a');
        for (let i = 0; i < 4; i++) rect(c, 512 - i * 3, 566 - i * 15, 104 + i * 5, 14, ['#6e8796', '#b0776c', '#cbb58c', '#83728f'][i]);
      }), 0, 0, W, H);
      snow(c, t, 90, 0.8, k => k.rect(459, 97, 362, 316)); lamp(c, 700, 584, 1.05); glow(c, 190, 60, 420, 'rgba(255,200,130,.28)'); glow(c, 1080, 60, 420, 'rgba(255,200,130,.28)');
    } },
    street: { name: '雪夜街角', light: tint('#5a5a92', 0.14), draw(c, t) {
      c.drawImage(still('street', c => {
        snowTown(c, 0, 0, W, 560); rect(c, 0, 190, 470, 380, '#4a3f58'); rect(c, -6, 176, 486, 20, '#f3f3fa');
        rect(c, 40, 300, 250, 210, '#ffe2a6'); windowFrame(c, 40, 300, 250, 210, '#5d3f3c', 3); rect(c, 330, 290, 104, 280, '#6b443f'); rect(c, 346, 308, 72, 130, '#ffd993');
        c.fillStyle = '#37304a'; rr(c, 72, 226, 330, 48, 8); c.fill(); c.fillStyle = '#ffe6b3'; c.font = '30px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('夜 航 书 店', 237, 251);
        rect(c, 0, 560, W, 160, vgrad(c, [[0, '#d5d6ec'], [1, '#8f91b8']], 560, 720)); c.strokeStyle = '#7f82a8'; c.lineWidth = 5; for (const y of [628, 664]) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y - 14); c.stroke(); }
        rect(c, 1030, 170, 10, 400, '#2d2a42'); c.fillStyle = '#fff0c4'; rr(c, 1012, 128, 46, 50, 10); c.fill(); rect(c, 1006, 120, 58, 10, '#f6f5fb');
      }), 0, 0, W, H);
      glow(c, 1035, 152, 360, 'rgba(255,224,165,.6)', 0.9); glow(c, 165, 420, 420, 'rgba(255,210,140,.4)'); glow(c, 1035, 600, 260, 'rgba(255,224,165,.3)'); snow(c, t, 200);
    } },
    tram: { name: '末班电车', light: tint('#ffe3c0', 0.06), draw(c, t) { tram(c, t); } },
    tram_day: { name: '二号线·上午', light: tint('#fff6e6', 0.05), draw(c, t) { tram(c, t); } },
    workshop: { name: '旧印刷所', light: tint('#ffcf9a', 0.1), draw(c, t) {
      c.drawImage(still('workshop', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#51464d'], [1, '#85695b']])); c.strokeStyle = 'rgba(40,28,34,.25)'; c.lineWidth = 2; for (let y = 0; y < 590; y += 42) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); for (let x = (y / 42 % 2) * 46; x < W; x += 92) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 42); c.stroke(); } }
        const q = rnd(4); for (let r = 0; r < 6; r++) for (let k = 0; k < 9; k++) { const x = 40 + k * 44, y = 180 + r * 60; rect(c, x, y, 40, 54, '#6a4836'); rect(c, x + 3, y + 3, 34, 48, '#3f2c26'); for (let i = 0; i < 6; i++) rect(c, x + 5 + (i % 3) * 11, y + 8 + (i > 2 ? 21 : 0), 8, 13, q() > 0.5 ? '#b9b3b0' : '#8d8784'); }
        rect(c, 850, 250, 320, 320, '#33363f'); rect(c, 830, 540, 360, 40, '#23252d'); c.fillStyle = '#454954'; rr(c, 870, 200, 280, 90, 18); c.fill(); c.strokeStyle = '#8f7a4c'; c.lineWidth = 6; c.stroke();
        c.strokeStyle = '#6b6470'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 70); c.quadraticCurveTo(640, 118, W, 64); c.stroke();
        rect(c, 0, 590, W, 130, vgrad(c, [[0, '#6e5547'], [1, '#3b2c2b']], 590, 720));
      }), 0, 0, W, H);
      for (let i = 0; i < 9; i++) { c.save(); c.translate(90 + i * 138, 84 + Math.sin(i / 8 * Math.PI) * 16); c.rotate(Math.sin(t * 0.8 + i) * 0.035); rect(c, -34, 0, 68, 88, '#f7f1e6'); rect(c, -4, -6, 8, 14, '#a57c58'); c.fillStyle = 'rgba(120,110,130,.4)'; for (let j = 0; j < 4; j++) { c.beginPath(); c.ellipse(-8 + (j % 2) * 16, 20 + j * 16, 4, 7, 0.2, 0, TAU); c.fill(); } c.restore(); }
      wheel(c, 1192, 380, 104, t * 0.5); glow(c, 640, 40, 640, 'rgba(255,208,140,.42)');
    } },
    room: { name: '梧桐巷·她的房间', light: tint('#ffb98a', 0.12), draw(c, t) { room(c, t, false); } },
    room_day: { name: '梧桐巷·雪后清晨', light: tint('#fff3e2', 0.08), draw(c, t) { room(c, t, true); } },
    gallery: { name: '毕业展', light: tint('#ffffff', 0.05), draw(c, t) {
      c.drawImage(still('gallery', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#e6e2ea'], [1, '#f8f4f1']])); rect(c, 0, 560, W, 160, vgrad(c, [[0, '#cfc4c0'], [1, '#a99b9b']], 560, 720)); rect(c, 0, 554, W, 7, '#b9adb0');
        const q = rnd(8), pal = ['#8aa4b8', '#d9a59a', '#b7a7c9', '#cdbf8d', '#93b3a2']; for (const [x, w, h] of [[70, 200, 250], [310, 140, 180], [1010, 200, 250]]) { rect(c, x, 150, w, h, '#fff'); c.strokeStyle = '#8f8590'; c.lineWidth = 5; c.strokeRect(x, 150, w, h); for (let i = 0; i < 9; i++) { c.globalAlpha = 0.6; c.fillStyle = pal[q() * 5 | 0]; c.beginPath(); c.ellipse(x + 30 + q() * (w - 60), 180 + q() * (h - 60), 14 + q() * 26, 10 + q() * 20, q() * 3, 0, TAU); c.fill(); } c.globalAlpha = 1; }
        rect(c, 480, 470, 230, 150, '#fdfbfa'); rect(c, 468, 458, 254, 14, '#ddd3d4'); c.fillStyle = '#fffdf8'; c.strokeStyle = '#8d7f86'; c.lineWidth = 2; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(595, 456); c.quadraticCurveTo(595 + s * 44, 430, 595 + s * 92, 442); c.lineTo(595 + s * 84, 398); c.quadraticCurveTo(595 + s * 42, 386, 595, 410); c.closePath(); c.fill(); c.stroke(); }
      }), 0, 0, W, H);
      c.save(); c.globalAlpha = 0.35 + Math.sin(t * 0.4) * 0.06; c.fillStyle = '#fff6da'; for (const x of [180, 560, 940]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 110, 0); c.lineTo(x + 330, H); c.lineTo(x + 120, H); c.fill(); } c.restore(); motes(c, t, 640, 360);
    } },
  });
  Object.assign(BG, {
    atelier: { name: '星禾的房间', light: tint('#ffd6a0', 0.07), draw(c, t) {
      c.drawImage(still('atelier', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#3f4468'], [1, '#7b6a80']])); snowTown(c, 500, 90, 300, 300); windowFrame(c, 500, 90, 300, 300, '#d9d3e2', 2);
        rect(c, 40, 120, 380, 8, '#c9c2d6'); const q = rnd(19), pal = ['#e9e6f2', '#2f4170', '#c9858f', '#e4c477', '#7fa3b5', '#8f7bb0', '#f1ede4']; for (let i = 0; i < 9; i++) { const x = 52 + i * 41, h = 190 + q() * 110; c.fillStyle = pal[i % 7]; c.beginPath(); c.moveTo(x, 128); c.lineTo(x + 38, 128); c.quadraticCurveTo(x + 46, 128 + h * 0.6, x + 40, 128 + h); c.lineTo(x - 3, 128 + h); c.quadraticCurveTo(x - 6, 128 + h * 0.6, x, 128); c.fill(); }
        for (let i = 0; i < 7; i++) { c.save(); c.translate(900 + (i % 4) * 84, 130 + (i / 4 | 0) * 130); c.rotate((q() - 0.5) * 0.16); rect(c, 0, 0, 70, 104, '#f5f1e8'); c.strokeStyle = '#7a86a8'; c.lineWidth = 2; c.beginPath(); c.arc(35, 24, 9, 0, TAU); c.moveTo(35, 34); c.lineTo(18, 88); c.lineTo(52, 88); c.closePath(); c.stroke(); c.restore(); }
        rect(c, 0, 580, W, 140, vgrad(c, [[0, '#a78468'], [1, '#5d4748']], 580, 720)); rect(c, 0, 572, W, 9, '#d3ab86'); c.fillStyle = '#e8e5ee'; rr(c, 930, 500, 210, 74, 14); c.fill(); rr(c, 1080, 440, 50, 90, 10); c.fill(); rr(c, 940, 440, 160, 34, 14); c.fill(); rect(c, 954, 470, 10, 60, '#8f93a8'); c.fillStyle = '#c0c3d4'; c.beginPath(); c.arc(1148, 470, 24, 0, TAU); c.fill();
      }), 0, 0, W, H);
      snow(c, t, 70, 0.8, k => k.rect(507, 97, 286, 286)); fairy(c, t);
    } },
    shrine: { name: '元旦的神社', light: tint('#eaf2ff', 0.06), draw(c, t) { BG.street.draw(c, t); } },
    kotatsu: { name: '下宿的茶之间', light: tint('#ffd3a0', 0.08), draw(c, t) { BG.bookshop.draw(c, t); } },
    cafe: { name: '喫茶「白昼」·夜', light: tint('#ffc890', 0.1), draw(c, t) { cafe(c, t, false); } },
    cafe_day: { name: '喫茶「白昼」·早晨', light: tint('#fff4e4', 0.05), draw(c, t) { cafe(c, t, true); } },
    cafe_snow: { name: '喫茶「白昼」·白天的雪', light: tint('#e8ecf4', 0.05), draw(c, t) { cafe(c, t, true); } },
    stage: { name: '雪灯祭舞台', light: tint('#c4b8ff', 0.08), draw(c, t) {
      c.drawImage(still('stage', c => {
        rect(c, 0, 0, W, H, vgrad(c, [[0, '#141735'], [0.7, '#3d3a74'], [1, '#1d1b3a']])); c.fillStyle = '#e8ebfa'; const q = rnd(23); for (let i = 0; i < 90; i++) { c.globalAlpha = 0.3 + q() * 0.6; c.beginPath(); c.arc(q() * W, q() * 460, 0.8 + q() * 2, 0, TAU); c.fill(); } c.globalAlpha = 1;
        c.strokeStyle = 'rgba(200,210,255,.4)'; c.lineWidth = 2; c.beginPath(); [[180, 150], [290, 210], [380, 170], [470, 260], [850, 180], [960, 130], [1060, 220], [1160, 170]].forEach(([x, y], i) => i && i !== 4 ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
        for (const x of [0, 1100]) { c.fillStyle = '#6a2f4c'; c.fillRect(x, 0, 180, 580); c.fillStyle = 'rgba(0,0,0,.22)'; for (let i = 0; i < 5; i++) c.fillRect(x + i * 38, 0, 16, 580); } rect(c, 0, 0, W, 54, '#55243d');
        rect(c, 0, 560, W, 90, vgrad(c, [[0, '#7d6b8f'], [1, '#463b62']], 560, 650)); rect(c, 0, 650, W, 70, '#120f24');
        for (let i = 0; i < 26; i++) { c.fillStyle = '#0a0818'; c.beginPath(); c.arc(i * 52 + 8, 704 - (i * 37) % 14, 27, 0, TAU); c.fill(); }
      }), 0, 0, W, H);
      c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { const x = 240 + i * 266, e = 640 + Math.sin(t * 0.6 + i * 1.4) * 150; const g = c.createLinearGradient(x, 40, e, 600); g.addColorStop(0, i % 2 ? 'rgba(255,215,170,.34)' : 'rgba(170,190,255,.34)'); g.addColorStop(1, 'rgba(120,130,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - 10, 40); c.lineTo(x + 10, 40); c.lineTo(e + 130, 610); c.lineTo(e - 130, 610); c.fill(); } c.restore();
    } },
  });
  function fairy(c, t) { c.strokeStyle = '#5a5576'; c.lineWidth = 2; for (const [y, d, o] of [[40, 60, 0], [22, 100, 3]]) { c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(W / 2, y + d * 2, W, y); c.stroke(); for (let i = 1; i < 16; i++) { const k = i / 16, x = k * W, yy = y + d * 4 * k * (1 - k), a = 0.65 + Math.sin(t * 2 + i * 1.9 + o) * 0.35; glow(c, x, yy + 7, 42, 'rgba(255,222,150,.8)', a); c.fillStyle = '#fff3c9'; c.beginPath(); c.arc(x, yy + 7, 4.5, 0, TAU); c.fill(); } } }
  function cafe(c, t, day) {
    c.drawImage(still(day ? 'cafe_day' : 'cafe', c => {
      rect(c, 0, 0, W, H, vgrad(c, day ? [[0, '#e7ddd2'], [1, '#f3ebe0']] : [[0, '#3b3238'], [1, '#6a5349']])); rect(c, 0, 420, W, 170, day ? '#b9a08c' : '#4a3733'); c.strokeStyle = 'rgba(0,0,0,.14)'; c.lineWidth = 3; for (let x = 20; x < W; x += 120) c.strokeRect(x, 440, 100, 130);
      snowTown(c, 90, 80, 470, 310, day); windowFrame(c, 90, 80, 470, 310, day ? '#fffaf2' : '#8d7466', 3); c.save(); c.translate(325, 130); c.fillStyle = day ? '#5b4a44' : '#ffe2ad'; c.font = '34px serif'; c.textAlign = 'center'; c.fillText('白  昼', 0, 0); c.restore();
      for (const y of [150, 250, 350]) { rect(c, 760, y, 440, 12, day ? '#8f6f58' : '#7a5a48'); for (let i = 0; i < 10; i++) { const x = 780 + i * 42; c.fillStyle = i % 3 === 1 ? '#a9c0c9' : '#f6f2ec'; if (y === 250) { rr(c, x, y - 52, 26, 52, 5); c.fill(); c.fillStyle = '#6b4636'; c.fillRect(x + 3, y - 36, 20, 33); } else { c.beginPath(); c.moveTo(x, y - 26); c.lineTo(x + 28, y - 26); c.quadraticCurveTo(x + 26, y, x + 14, y); c.quadraticCurveTo(x + 2, y, x, y - 26); c.fill(); } } }
      rect(c, 0, 590, W, 130, vgrad(c, day ? [[0, '#c69a76'], [1, '#8b6650']] : [[0, '#94694d'], [1, '#4c332c']], 590, 720)); rect(c, 0, 583, W, 9, day ? '#ecc9a4' : '#c5936c');
    }), 0, 0, W, H);
    if (!day) snow(c, t, 80, 0.8, k => k.rect(97, 87, 456, 296));
    for (const x of [430, 850]) { rect(c, x - 1.5, 0, 3, 60, '#4a3a38'); c.fillStyle = day ? '#e9dccb' : '#ffe6b8'; c.beginPath(); c.moveTo(x - 16, 58); c.lineTo(x + 16, 58); c.lineTo(x + 42, 100); c.lineTo(x - 42, 100); c.fill(); if (!day) glow(c, x, 110, 360, 'rgba(255,205,135,.5)', flicker(t)); } if (day) motes(c, t, 500, 330);
  }
  function motes(c, t, x, y) { for (let i = 0; i < 22; i++) { const [a, b, z] = drops[i + 40], u = (t * 0.03 + a) % 1; glow(c, x - 560 + b * 1120 + Math.sin(t * 0.5 + i) * 20, y + 330 - u * 660, 4 + z * 5, 'rgba(255,236,190,.9)', Math.sin(u * Math.PI) * 0.7); } }
  function wheel(c, x, y, r, a) { c.save(); c.translate(x, y); c.rotate(a); c.strokeStyle = '#2b2d36'; c.lineWidth = 16; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.lineWidth = 9; for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(r, 0); c.stroke(); } c.fillStyle = '#9a8450'; c.beginPath(); c.arc(0, 0, 17, 0, TAU); c.fill(); c.restore(); }
  function tram(c, t) {
    rect(c, -40, -40, W + 80, H + 80, '#8a7a72');
    for (const x of [40, 460, 880]) {
      c.save(); c.beginPath(); c.rect(x, 110, 360, 300); c.clip(); rect(c, x, 110, 360, 300, vgrad(c, [[0, '#24284a'], [1, '#625e8a']], 110, 410));
      for (let i = 0; i < 9; i++) { const px = (((i * 210 - t * 150) % 1890) + 1890) % 1890 - 300, bh = 90 + (i * 53) % 90; rect(c, px, 410 - bh, 150, bh, '#3a3860'); rect(c, px - 3, 405 - bh, 156, 8, '#e9e9f6'); for (let j = 0; j < 4; j++) if ((i + j) % 3) rect(c, px + 16 + j * 32, 430 - bh, 12, 16, '#ffdc98'); }
      for (let i = 0; i < 4; i++) { const px = (((i * 520 - t * 330) % 2080) + 2080) % 2080 - 300; rect(c, px, 170, 8, 250, '#1d1f38'); glow(c, px + 4, 170, 130, 'rgba(255,222,160,.8)'); }
      for (let i = 0; i < 50; i++) { const [a, b, z] = drops[i], yy = 110 + ((b * 300 + t * (40 + z * 50)) % 300), xx = (((a * 1400 - t * (170 + z * 160)) % 1400) + 1400) % 1400; c.fillStyle = `rgba(255,255,255,${0.4 + z * 0.5})`; c.beginPath(); c.arc(xx, yy, 1.4 + z * 2.2, 0, TAU); c.fill(); }
      c.restore();
    }
    c.drawImage(still('tram', c => {
      c.strokeStyle = '#d8cbbb'; c.lineWidth = 16; for (const x of [40, 460, 880]) c.strokeRect(x, 110, 360, 300);
      rect(c, 0, 0, W, 60, '#b9aa9c'); rect(c, 0, 58, W, 6, '#7a6a62'); c.fillStyle = '#fff3d6'; rr(c, 260, 18, 300, 20, 10); c.fill(); rr(c, 720, 18, 300, 20, 10); c.fill();
      rect(c, 0, 470, W, 250, vgrad(c, [[0, '#6f8a78'], [1, '#3f5550']], 470, 720)); rect(c, 0, 462, W, 12, '#8ea794'); c.strokeStyle = 'rgba(30,48,42,.35)'; c.lineWidth = 3; for (let x = 0; x < W; x += 160) { c.beginPath(); c.moveTo(x, 474); c.lineTo(x, H); c.stroke(); }
    }), 0, 0, W, H);
    glow(c, 410, 28, 420, 'rgba(255,232,190,.4)'); glow(c, 870, 28, 420, 'rgba(255,232,190,.4)');
    for (let i = 0; i < 7; i++) { c.save(); c.translate(90 + i * 184, 62); c.rotate(Math.sin(t * 1.5 + i * 0.4) * 0.1); rect(c, -3, 0, 6, 52, '#e6dccf'); c.strokeStyle = '#efe7da'; c.lineWidth = 6; c.beginPath(); c.arc(0, 70, 18, 0, TAU); c.stroke(); c.restore(); }
  }
  function room(c, t, day) {
    c.drawImage(still(day ? 'room_day' : 'room', c => {
      rect(c, 0, 0, W, H, vgrad(c, day ? [[0, '#d9cfd8'], [1, '#f0e2da']] : [[0, '#40344a'], [1, '#745763']])); snowTown(c, 150, 80, 420, 340, day); windowFrame(c, 150, 80, 420, 340, day ? '#fbf5ee' : '#58444e', 2);
      c.fillStyle = day ? 'rgba(255,255,255,.75)' : 'rgba(150,120,150,.55)'; for (const [x, w] of [[104, 62], [554, 62]]) { c.beginPath(); c.moveTo(x, 58); c.lineTo(x + w, 58); c.quadraticCurveTo(x + w - 14, 260, x + w + 6, 470); c.lineTo(x - 6, 470); c.closePath(); c.fill(); }
      shelf(c, 930, 70, 300, 4, 33); c.fillStyle = day ? '#bda9b8' : '#5c4658'; rr(c, 700, 430, 520, 190, 34); c.fill(); c.fillStyle = day ? '#cdbbc8' : '#6d5367'; rr(c, 676, 510, 566, 110, 30); c.fill(); rect(c, 0, 612, W, 108, day ? '#cbb09f' : '#4d383c'); c.fillStyle = day ? '#efe3da' : '#8a6d74'; c.beginPath(); c.ellipse(560, 672, 430, 38, 0, 0, TAU); c.fill();
    }), 0, 0, W, H);
    if (!day) snow(c, t, 90, 0.8, k => k.rect(157, 87, 406, 326)); if (day) { glow(c, 340, 230, 620, 'rgba(255,232,196,.16)'); motes(c, t, 640, 360); } else { lamp(c, 850, 500, 1.25); glow(c, 850, 400, 640, 'rgba(255,186,120,.3)', flicker(t)); }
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
    }), 0, 0, W, H);
    for (const [x, k, p] of [[120, 36, 0], [240, 27, 1], [1040, 27, 2], [1160, 36, 3]]) { const u = -2.2 + Math.sin(t * 0.8 + p) * 0.35 + p * 0.5; c.strokeStyle = '#8ff0c9'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 570); c.lineTo(x + Math.cos(u) * k, 570 + Math.sin(u) * k); c.stroke(); glow(c, x, 570, k * 2.2, 'rgba(90,230,190,.35)'); }
  }
  function dawnSky(c, t) {
    c.drawImage(still('dawn', c => {
      rect(c, 0, 0, W, H, vgrad(c, [[0, '#4d6ea0'], [0.28, '#a78fae'], [0.46, '#f3a98a'], [0.56, '#ffdca2']]));
    }), 0, 0, W, H);
    glow(c, 420, 384, 430, 'rgba(255,205,130,.5)', 0.85 + Math.sin(t * 0.5) * 0.05); c.fillStyle = '#fff4cf'; c.beginPath(); c.arc(420, 380, 44, 0, TAU); c.fill();
    for (let i = 0; i < 9; i++) { const x = ((i * 211 + t * (5 + i % 3 * 3)) % (W + 400)) - 200, y = 90 + (i * 67) % 200; c.fillStyle = i % 2 ? 'rgba(255,214,190,.4)' : 'rgba(255,238,222,.32)'; for (const [dx, dy, w, h] of [[0, 0, 120, 13], [46, -11, 74, 14], [-52, 8, 80, 9]]) { c.beginPath(); c.ellipse(x + dx, y + dy, w, h, 0, 0, TAU); c.fill(); } }
    sea(c, t, 398, ['#d99a86', '#a9808f', '#75708f', '#4e5c80'], 7);
    c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 28; i++) { const y = 406 + i * 11, w = (24 + i * 5) * (0.55 + 0.45 * Math.sin(t * 2 + i * 1.8)); c.fillStyle = `rgba(255,214,140,${0.4 - i * 0.011})`; c.fillRect(420 - w + Math.sin(t + i) * 9, y, w * 2, 3.4); } c.restore();
    gulls(c, t);
  }
  function gulls(c, t) { c.strokeStyle = '#fdf5ee'; c.lineWidth = 3; c.lineCap = 'round'; for (let i = 0; i < 5; i++) { const x = ((i * 290 + t * (34 + i * 6)) % 1500) - 100, y = 150 + i * 34 + Math.sin(t * 0.8 + i) * 18, f = Math.sin(t * 5 + i * 2) * 7, s = 11 + i * 2; c.beginPath(); c.moveTo(x - s, y - f); c.quadraticCurveTo(x - s * 0.4, y - 5, x, y); c.quadraticCurveTo(x + s * 0.4, y - 5, x + s, y - f); c.stroke(); } }
  function rail(c) { c.drawImage(still('rail', c => { rect(c, 0, 640, W, 80, '#5e4b52'); for (let x = 30; x < W; x += 152) rect(c, x, 482, 10, 170, '#f1ebe6'); for (const [y, h] of [[474, 14], [536, 7], [592, 7]]) rect(c, 0, y, W, h, '#fbf6f0'); }), 0, 0, W, H); }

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

  Object.assign(CG, {
    title: { title: '标题画面', variants: [{ name: '主视觉' }], draw(c, t) { BG.street.draw(c, t); } },
    shrine: { title: '元旦初诣', camera: [[640, 360, 1.0], [640, 320, 1.16], 12], variants: [{ name: '知遥', char: 'xu', expr: 'tender' }, { name: '星禾', char: 'xinghe', expr: 'laugh' }, { name: '木绵', char: 'sumian', expr: 'smile' }, { name: '犯规', char: 'xinghe', expr: 'shy' }, { name: '埋进袖子', char: 'sumian', expr: 'shy' }], draw(c, t, v) { BG.street.draw(c, t); person(c, v.char, v, t, 640, 270, 1.0, sideLight('#fff0dc', 0.16, '#8ea6c8', 0.2)); } },
    hotpot: { title: '四个人的火锅', camera: [[640, 400, 1.24], [640, 360, 1.0], 9], variants: [{ name: '热闹', a: ['laugh', 'smile', 'normal'] }, { name: '停了半秒', a: ['surprise', 'shy', 'surprise'] }], draw(c, t, v) {
      BG.bookshop.draw(c, t); const L = sideLight('#ffd09a', 0.16, '#5a5588', 0.16);
      person(c, 'xinghe', { expr: v.a[0], turn: 0.4 }, t, 300, 300, 0.82, L); person(c, 'sumian', { expr: v.a[2], turn: -0.4 }, t, 980, 300, 0.82, L); person(c, 'xu', { expr: v.a[1] }, t, 640, 268, 0.82, L);
      rect(c, -40, 600, W + 80, 160, vgrad(c, [[0, '#a5734f'], [1, '#6a4634']], 600, 720)); rect(c, -40, 595, W + 80, 7, '#d6a67c');
      for (const [x, y, k] of [[250, 648, 0], [400, 676, 1], [880, 676, 2], [1030, 648, 3]]) { c.fillStyle = '#f3efe8'; c.strokeStyle = '#8d8378'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, 62, 17, 0, 0, TAU); c.fill(); c.stroke(); c.fillStyle = ['#c9605a', '#7aa35f', '#e6c78c', '#d98a6a'][k]; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(x - 36 + i * 12, y - 6 + (i % 2) * 5, 11, 6, i, 0, TAU); c.fill(); } }
      c.fillStyle = '#b9873f'; c.strokeStyle = '#6d4a1c'; c.lineWidth = 3; rr(c, 510, 600, 260, 96, 34); c.fill(); c.stroke(); c.fillStyle = '#b8442f'; c.beginPath(); c.ellipse(640, 604, 132, 26, 0, 0, TAU); c.fill(); c.stroke();
      for (let i = 0; i < 12; i++) { const u = (t * 0.8 + i * 0.37) % 1; c.fillStyle = `rgba(255,190,140,${0.7 * (1 - u)})`; c.beginPath(); c.arc(550 + (i * 47) % 180, 602 + (i % 3) * 7 - 6, 3 + u * 7, 0, TAU); c.fill(); }
      for (const x of [580, 640, 700]) steam(c, x, 588, t + x * 0.1, 1.5); glow(c, 640, 560, 520, 'rgba(255,190,120,.2)');
    } },
    fitting: { title: '一厘米的余量', char: 'xinghe', camera: [[640, 360, 1.0], [640, 310, 1.3], 12], variants: [{ name: '开工', expr: 'smile', turn: -0.2 }, { name: '九十四', expr: 'surprise', turn: 0.1 }, { name: '直说', expr: 'shy', turn: 0.15, tilt: 0.05 }, { name: '抢拍', expr: 'laugh', turn: 0.05 }], draw(c, t, v) {
      BG.atelier.draw(c, t); person(c, 'xinghe', v, t, 640, 276, 1.02, sideLight('#ffd79e', 0.26, '#4a4f8c', 0.24));
      // 前景：立着的泡沫大剑
      c.save(); c.translate(1010, 760); c.rotate(0.16 + Math.sin(t * 0.7) * 0.006); c.fillStyle = '#d9deec'; c.strokeStyle = '#7480a0'; c.lineWidth = 3; c.beginPath(); c.moveTo(-34, -190); c.lineTo(-30, -650); c.lineTo(0, -720); c.lineTo(30, -650); c.lineTo(34, -190); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#f7f9ff'; c.fillRect(-5, -660, 10, 470); c.fillStyle = '#2f4170'; rr(c, -92, -196, 184, 30, 12); c.fill(); c.stroke(); rect(c, -12, -168, 24, 170, '#6b4a35'); const s = (Math.sin(t * 1.6) + 1) / 2; glow(c, 0, -520 + s * 260, 70, 'rgba(255,255,255,.7)', 0.6); c.restore();
      fairy(c, t); motes(c, t, 640, 330);
    } },
    stage: { title: '银河的裂缝', char: 'xinghe', camera: [[640, 360, 1.0], [640, 300, 1.22], 12], variants: [{ name: '亮相', expr: 'serious', turn: 0.1, wind: 0.3 }, { name: '剧本改了', expr: 'shy', turn: -0.1, tilt: 0.04, wind: 0.12 }], draw(c, t, v) {
      BG.stage.draw(c, t); glow(c, 640, 330, 460, 'rgba(210,215,255,.4)', 0.9 + Math.sin(t * 1.2) * 0.08); person(c, 'xinghe', v, t, 640, 284, 1.02, sideLight('#ffdcb0', 0.24, '#5a62c8', 0.3));
      // 斗篷上流动的银线
      c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 46; i++) { const u = (i / 46 + t * 0.05) % 1, x = 640 - 150 + u * 40 + Math.sin(u * 9 + i) * 16, y = 470 + u * 260; glow(c, x, y, 5 + (i % 4) * 3, 'rgba(225,235,255,.95)', 0.4 + 0.5 * Math.sin(t * 4 + i) ** 2); } c.restore();
      for (let i = 0; i < 40; i++) { const [a, b, z] = drops[i + 60], y = ((b * 760 + t * (40 + z * 60)) % 760) - 20; c.save(); c.translate(a * W + Math.sin(t + i) * 26, y); c.rotate(t * 2 + i); c.fillStyle = ['#ffe39a', '#dfe6ff', '#ffc2cf'][i % 3]; c.globalAlpha = 0.85; c.fillRect(-4, -2, 8, 4); c.restore(); }
    } },
    latte: { title: '树叶形状的心', char: 'sumian', camera: [[640, 440, 1.26], [640, 330, 1.08], 11], variants: [{ name: '拿铁', expr: 'normal', turn: -0.15 }, { name: '是树叶', expr: 'shy', turn: 0.25, tilt: 0.03 }, { name: '第六条', expr: 'tender', turn: -0.05, tilt: -0.05 }], draw(c, t, v) {
      BG.cafe.draw(c, t); person(c, 'sumian', v, t, 640, 276, 1.0, sideLight('#ffcf94', 0.28, '#4b4a72', 0.24));
      rect(c, -40, 610, W + 80, 160, vgrad(c, [[0, '#8a5f46'], [1, '#4a3029']], 610, 720)); rect(c, -40, 604, W + 80, 7, '#cf9f77');
      c.save(); c.translate(640, 650); c.fillStyle = '#f7f4ee'; c.strokeStyle = '#8f8679'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(0, 26, 128, 24, 0, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-82, -18); c.quadraticCurveTo(-74, 34, 0, 36); c.quadraticCurveTo(74, 34, 82, -18); c.closePath(); c.fill(); c.stroke(); c.lineWidth = 10; c.strokeStyle = '#e6e0d5'; c.beginPath(); c.arc(92, 0, 18, -1.3, 1.5); c.stroke();
      c.fillStyle = '#a56c40'; c.strokeStyle = '#8f8679'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, -18, 82, 19, 0, 0, TAU); c.fill(); c.stroke(); const s = 1 + Math.sin(t * 1.8) * 0.03; c.scale(s, s * 0.36); c.fillStyle = '#fff6e6'; c.beginPath(); c.moveTo(0, -18); c.bezierCurveTo(-52, -68, -58, -98, -26, -98 + 12); c.bezierCurveTo(-10, -84, 0, -72, 0, -66); c.bezierCurveTo(0, -72, 10, -84, 26, -86); c.bezierCurveTo(58, -98, 52, -68, 0, -18); c.fill(); c.restore();
      steam(c, 610, 622, t, 1.1); steam(c, 670, 622, t + 2, 1.1);
    } },
    page: { title: '第四十七页', char: 'xu', camera: [[640, 430, 1.32], [640, 330, 1.06], 11], variants: [{ name: '低头', expr: 'surprise', turn: -0.2, tilt: -0.04, ly: 0.9 }, { name: '笑意', expr: 'smile', turn: 0.15, tilt: 0.04 }, { name: '脸红', expr: 'shy', turn: 0.25, tilt: 0.05 }, { name: '重写', expr: 'laugh', turn: 0.15, tilt: 0.04 }], draw(c, t, v) {
      BG.bookshop.draw(c, t); person(c, 'xu', { ...v, pose: 'book' }, t, 640, 270, 0.98, sideLight('#ffcf94', 0.3, '#5a5588', 0.26)); lamp(c, 980, 700, 1.5); motes(c, t, 640, 330);
    } },
    tram: { title: '下午的二号线', char: 'xu', camera: [[640, 360, 1.0], [600, 330, 1.24], 14], variants: [{ name: '睡着', expr: 'closed', turn: 0.35, tilt: 0.24 }, { name: '醒来', expr: 'surprise', turn: 0.3, tilt: 0.1 }], draw(c, t, v) {
      tram(c, t); const bump = Math.sin(t * 6.3) * 1.2 + Math.sin(t * 2.1) * 1.6, pass = Math.max(0, Math.sin(t * 1.3)) ** 6;
      person(c, 'xu', v, t * 0.8, 560, 330 + bump, 1.0, l => { sideLight('#ffe2b4', 0.16, '#4d4f86', 0.3)(l); l.globalAlpha = 0.2 * pass; l.fillStyle = '#ffe9bd'; l.fillRect(0, 0, W, H); });
      // 前景：主角的肩膀和围巾
      c.save(); c.translate(0, bump); c.fillStyle = '#4b5468'; c.strokeStyle = '#2a3040'; c.lineWidth = 3; c.beginPath(); c.moveTo(668, 780); c.bezierCurveTo(668, 600, 690, 520, 800, 486); c.bezierCurveTo(900, 456, 980, 450, 1040, 400); c.lineTo(1340, 400); c.lineTo(1340, 780); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#b8686a'; c.strokeStyle = '#6f3a44'; c.beginPath(); c.moveTo(930, 470); c.bezierCurveTo(1000, 380, 1130, 350, 1340, 350); c.lineTo(1340, 470); c.bezierCurveTo(1180, 460, 1060, 480, 980, 540); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = 'rgba(255,225,215,.4)'; c.lineWidth = 7; for (const d of [0, 26]) { c.beginPath(); c.moveTo(985 + d, 500 - d); c.bezierCurveTo(1080, 420 - d, 1180, 396 - d, 1340, 392 - d); c.stroke(); } c.restore();
    } },
    press: { title: '一个错字', char: 'xu', camera: [[700, 380, 1.2], [620, 350, 1.04], 11], variants: [{ name: '挑字', expr: 'serious', turn: -0.3, tilt: -0.05, ly: 0.8 }, { name: '抬头', expr: 'surprise', turn: 0.1, ink: 1 }, { name: '别动', expr: 'shy', turn: 0.2, tilt: 0.05, ink: 2 }], draw(c, t, v) {
      BG.workshop.draw(c, t); const X = 600, Y = 268;
      person(c, 'xu', { ...v, outfit: 'sweater' }, t, X, Y, 0.98, l => {
        sideLight('#ffcd92', 0.26, '#5b5a80', 0.24)(l);
        if (v.ink) { l.globalAlpha = v.ink > 1 ? 0.5 : 0.8; l.fillStyle = '#2a2632'; l.save(); l.translate(X + 52 + v.turn * 15, Y + 58 + Math.sin(t * 1.55 + 0.8) * 2); l.rotate(-0.35); l.beginPath(); l.ellipse(0, 0, v.ink > 1 ? 21 : 17, v.ink > 1 ? 10 : 5, 0, 0, TAU); l.fill(); l.restore(); }
      });
      // 前景：排字盘与来回的墨辊
      rect(c, -40, 590, W + 80, 180, vgrad(c, [[0, '#4c4f5a'], [1, '#22242b']], 590, 720)); rect(c, -40, 586, W + 80, 7, '#8d92a1');
      for (let r = 0; r < 3; r++) for (let i = 0; i < 26; i++) { c.fillStyle = (i * 7 + r * 5) % 4 ? '#b9b7bd' : '#8f8d95'; c.fillRect(300 + i * 26 - r * 5, 610 + r * 32, 21, 26); c.fillStyle = 'rgba(30,28,38,.55)'; c.fillRect(305 + i * 26 - r * 5, 616 + r * 32, 11, 3); c.fillRect(308 + i * 26 - r * 5, 622 + r * 32, 5, 9); }
      const rx = 640 + Math.sin(t * 0.9) * 330; c.fillStyle = '#26232d'; rr(c, rx - 34, 596, 68, 116, 18); c.fill(); c.fillStyle = 'rgba(190,185,215,.35)'; c.fillRect(rx - 18, 604, 9, 100); rect(c, rx - 5, 560, 10, 40, '#9a8450');
    } },
    snow: { title: '雪落下的声音', char: 'xu', camera: [[640, 360, 1.0], [650, 290, 1.34], 13], variants: [{ name: '伞下', expr: 'tender', turn: -0.15, tilt: 0.03 }, { name: '靠近', expr: 'closed', turn: -0.1, tilt: -0.08, near: 1 }, { name: '睁开眼', expr: 'tender', turn: -0.1, tilt: -0.08, near: 1 }, { name: '那你上不上来', expr: 'pout', turn: -0.1, tilt: -0.08, near: 1 }], draw(c, t, v) {
      BG.street.draw(c, t); const k = v.near ? 1.16 : 1;
      c.save(); c.translate(690, v.near ? 214 : 190); c.rotate(v.near ? 0.26 : 0.04 + Math.sin(t * 0.8) * 0.015); rect(c, -4, -110, 8, 560, '#5b4a50'); c.fillStyle = '#7d5a74'; c.strokeStyle = '#46314a'; c.lineWidth = 3; c.beginPath(); c.moveTo(-360, 8); c.bezierCurveTo(-300, -190, 300, -190, 360, 8); for (let i = 0; i < 4; i++) c.quadraticCurveTo(270 - i * 180, -26, 180 - i * 180, 8); c.closePath(); c.fill(); c.stroke(); for (const x of [-180, 0, 180]) { c.beginPath(); c.moveTo(0, -142); c.quadraticCurveTo(x * 0.9, -110, x, 8); c.stroke(); } c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.ellipse(-60, -128, 130, 13, -0.06, 0, TAU); c.fill(); c.restore();
      person(c, 'xu', { ...v, pose: v.near ? 'chest' : null, wind: 0.05 }, t, 640, v.near ? 318 : 292, k, sideLight('#ffdfae', 0.3, '#4a4a86', 0.36)); glow(c, 1035, 200, 620, 'rgba(255,218,160,.2)'); snow(c, t + 9, 70, 0.9);
    } },
    morning: { title: '雪后的早安', char: 'xu', camera: [[640, 420, 1.28], [620, 340, 1.06], 11], variants: [{ name: '早安', expr: 'tender', turn: -0.2, tilt: -0.03 }, { name: '得意', expr: 'tease', turn: 0.15, tilt: 0.05 }], draw(c, t, v) {
      room(c, t, true); person(c, 'xu', { ...v, outfit: 'sweater', pose: 'mug' }, t, 660, 280, 1.0, sideLight('#b7a6c4', 0.24, '#fff0cf', 0.42)); glow(c, 340, 230, 520, 'rgba(255,232,196,.12)');
    } },
  });

  // 贴近的特写：整张画都是近景，靠图片表现；没有配图时借用相近的场景
  const closeUpCG = (title, char, like, names) => ({ title, char, camera: [[640, 372, 1.0], [640, 350, 1.3], 16], variants: names.map((name, i) => ({ ...CG[like].variants[Math.min(i, CG[like].variants.length - 1)], name })), draw: (c, t, v) => CG[like].draw(c, t, v) });
  Object.assign(CG, {
    scarf: closeUpCG('一条围巾', 'xu', 'snow', ['围上', '靠近']),
    lap: closeUpCG('枕着一本书', 'xu', 'morning', ['念书', '低头']),
    collar: closeUpCG('领口的尺寸', 'xinghe', 'fitting', ['愣住', '别过脸']),
    paint: closeUpCG('眼角的星星', 'xinghe', 'fitting', ['屏住呼吸', '画好了', '鼻尖']),
    foam: closeUpCG('第一条', 'sumian', 'latte', ['手帕', '移不开眼']),
    ribbon: closeUpCG('下班时间', 'sumian', 'latte', ['摘下头饰', '是木绵']),
    // 新的守则。没有配图时用背景和立绘拼出构图
    rules: { title: '第零条', char: 'sumian', camera: [[640, 372, 1.0], [640, 350, 1.2], 16], variants: [{ name: '新的守则', expr: 'smile', turn: -0.1 }, { name: '怎么放都可以', expr: 'tender', turn: 0.05, tilt: 0.03, near: 1 }], draw(c, t, v) { BG.cafe.draw(c, t); person(c, 'sumian', v, t, 640, 276, 1.0, sideLight('#ffcf94', 0.28, '#4b4a72', 0.24)); } },
  });

  // ---------- 图片版背景与 CG ----------
  // 各背景的动态效果写在 js/cg-art.js 的 BG_FX 和 CG_FX，坐标按 1280×720：
  // snow 是能看到雪的窗户 [[左, 上, 右, 下], ...]，null 表示在室外；glow 是灯 [x, y, 半径, 颜色]；twinkle 是会闪的小灯；steam 是热气 [x, y, 大小]；
  // sky 换一张天更蓝的同构图背景来找玻璃（阴天的灰白天空认不出来）；big 是窗外雪片的大小；motes 浮尘；powder 屋里飘落的糖粉，数字是快慢；confetti 彩纸；tone 站在这里的人物受到的环境光颜色；sweep 车窗外掠过的光；shake 车厢的轻微颠簸
  const FX = window.BG_FX || {};
  // 铺满画面并极缓慢地漂移，返回图片所在的位置
  function cover(c, im, t, zoom = 1.03, dy = 0) {
    const k = Math.max(W / im.naturalWidth, H / im.naturalHeight) * zoom, w = im.naturalWidth * k, h = im.naturalHeight * k, x = (W - w) / 2 + Math.sin(t * 0.09) * (w - W) * 0.4, y = (H - h) / 2 + Math.sin(t * 0.07 + 1) * (h - H) * 0.4 + dy;
    c.imageSmoothingQuality = 'high'; c.drawImage(im, x, y, w, h); return { im, x, y, w, h };
  }
  const bump = t => Math.sin(t * 6.3) * 0.7 + Math.sin(t * 2.1) * 1.1 + Math.max(0, Math.sin(t * 0.9)) ** 24 * 3;
  // 窗外的雪只落在玻璃上：从图里找出窗口范围内偏蓝的像素，窗框、人物和家具不会被盖住
  const panes = new Map();
  function glass(im, areas) {
    if (!panes.has(im)) {
      const w = 836, h = Math.round(w * im.naturalHeight / im.naturalWidth), cv = canvas(w, h), c = cv.getContext('2d'), k = w / W;
      c.beginPath(); for (const [x0, y0, x1, y1] of areas) c.rect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k); c.clip(); c.drawImage(im, 0, 0, w, h);
      const d = c.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) p[i + 3] = p[i + 3] ? Math.max(0, Math.min(255, (p[i + 2] - p[i] * 1.12 - 6) * 8)) : 0; c.putImageData(d, 0, 0); panes.set(im, cv);
    }
    return panes.get(im);
  }
  function effects(c, F, t, at, clear) {
    if (!F) return; c.save(); if (at) { c.translate(at.x, at.y); c.scale(at.w / W, at.w / W); }
    if (F.snow === null) flakes(c, t, true, clear);
    else if (F.snow && at) {
      const l = layerCv.getContext('2d'); l.setTransform(Q, 0, 0, Q, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.clearRect(0, 0, W, H); flakes(l, t, false, [], F.big || 1); if (F.big) for (const k of [31, 67, 113]) flakes(l, t * 0.92 + k, false, [], 1.01);
      l.globalCompositeOperation = 'destination-in'; l.drawImage(glass((F.sky && picture('bg', F.sky)) || at.im, F.snow), 0, 0, W, at.h * W / at.w); if (F.big) { l.globalCompositeOperation = 'source-in'; l.fillStyle = '#6f80a8'; l.fillRect(0, 0, W, H); c.save(); c.globalAlpha *= 0.75; c.drawImage(layerCv, 1.6, 2, W, H); c.restore(); l.fillStyle = '#fff'; l.fillRect(0, 0, W, H); } // 天太亮时白雪片认不出来，先垫一层蓝灰的影子
      l.globalCompositeOperation = 'source-over'; c.drawImage(layerCv, 0, 0, W, H);
    }
    for (const [x, y, r, col] of F.glow || []) glow(c, x, y, r, col || 'rgba(255,205,140,.4)', 0.55 * flicker(t + x));
    (F.twinkle || []).forEach(([x, y, r], i) => glow(c, x, y, r || 26, 'rgba(255,226,160,.75)', 0.25 + 0.6 * Math.max(0, Math.sin(t * (0.7 + (i % 5) * 0.23) + i * 2.4)) ** 2));
    for (const [x, y, k] of F.steam || []) vapor(c, x, y, t, k || 1);
    if (F.sweep) { const x = ((t * 330) % 2600) - 600, g = c.createLinearGradient(x, 0, x + 420, 120); g.addColorStop(0, 'rgba(255,240,214,0)'); g.addColorStop(0.5, 'rgba(255,240,214,.13)'); g.addColorStop(1, 'rgba(255,240,214,0)'); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(-20, -20, W + 40, H + 40); c.globalCompositeOperation = 'source-over'; }
    if (F.powder) flakes(c, t * F.powder, false, clear); if (F.motes) dust(c, t); if (F.confetti) confetti(c, t); c.restore();
  }
  // 柔边的雪：远处细密而慢，近处大而虚；只在室外才有近景
  const puff = () => still('puff', c => { const g = c.createRadialGradient(40, 40, 0, 40, 40, 40); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 80, 80); });
  function flakes(c, t, open, clear = [], big = 1) {
    const im = puff(), k = im.width / W; c.save();
    for (let i = 0; i < (open || big > 1 ? 190 : 110); i++) {
      const [a, b, z] = drops[i % 220], near = open && i % 19 === 0, r = near ? 9 + z * 11 : (1.6 + z * 3.4) * big, v = near ? 120 + z * 60 : 26 + z * 46, y = ((b * 780 + t * v) % 780) - 30, x = (((a * 1400 + Math.sin(t * (0.5 + z * 0.4) + i) * (14 + z * 22) - t * (near ? 34 : 9)) % 1400) + 1400) % 1400 - 60;
      const over = clear.reduce((m, [fx, fy, rx, ry]) => Math.min(m, Math.hypot((x - fx) / rx, (y - fy) / ry)), 9), fade = near ? 1 : Math.max(0, Math.min(1, (over - 0.95) * 5)); if (!fade) continue; // clear 是脸的范围，细雪不落在脸上
      c.globalAlpha = (near ? 0.3 : 0.45 + z * 0.45) * fade; c.drawImage(im, 0, 0, 80 * k, 80 * k, x - r, y - r, r * 2, r * 2);
    }
    c.restore();
  }
  // 热气：一团团往上飘，变大，散开
  function vapor(c, x, y, t, s) { const im = puff(), k = im.width / W; c.save(); for (let i = 0; i < 10; i++) { const u = (t * 0.15 + i / 10) % 1, r = (6 + u * 26) * s, X = x + Math.sin(t * 0.8 + i * 1.7 + u * 4) * 11 * s * (0.25 + u), Y = y - u * 118 * s; c.globalAlpha = 0.17 * Math.sin(u * Math.PI); c.drawImage(im, 0, 0, 80 * k, 80 * k, X - r, Y - r, r * 2, r * 2); } c.restore(); }
  function dust(c, t) { const im = puff(), k = im.width / W; c.save(); for (let i = 0; i < 30; i++) { const [a, b, z] = drops[i + 90], u = (t * 0.022 + a) % 1, r = 1.2 + z * 1.9; c.globalAlpha = Math.sin(u * Math.PI) * (0.18 + z * 0.3); c.drawImage(im, 0, 0, 80 * k, 80 * k, b * W + Math.sin(t * 0.4 + i) * 24 - r, H * 0.95 - u * H * 0.9 - r, r * 2, r * 2); } c.restore(); }
  function confetti(c, t) { for (let i = 0; i < 40; i++) { const [a, b, z] = drops[i + 60], y = ((b * 760 + t * (40 + z * 60)) % 760) - 20; c.save(); c.translate(a * W + Math.sin(t + i) * 26, y); c.rotate(t * 2 + i); c.fillStyle = ['#ffe39a', '#dfe6ff', '#ffc2cf'][i % 3]; c.globalAlpha = 0.8; c.fillRect(-4, -2, 8, 4); c.restore(); } }
  /** snow 为真时，平时不下雪的窗外（panes）也飘起雪 */
  function drawBG(c, id, t, snow) { const im = picture('bg', id), F = snow && FX[id].panes ? { ...FX[id], snow: FX[id].panes } : FX[id]; if (im) effects(c, F, t, cover(c, im, t, 1.03, F && F.shake ? bump(t) : 0)); else (BG[id] || BG.black).draw(c, t); }

  // 没有专门画的 CG 时，用背景画加立绘合成，不混用代码画的人物
  const STAGING = {
    page: ['bookshop', 'xu', 640, 1.18], tram: ['tram', 'xu', 600, 1.2], press: ['workshop', 'xu', 640, 1.12], snow: ['street', 'xu', 640, 1.24], morning: ['room_day', 'xu', 660, 1.14],
    fitting: ['atelier', 'xinghe', 640, 1.2], stage: ['stage', 'xinghe', 640, 1.08], latte: ['cafe', 'sumian', 640, 1.18], hotpot: ['kotatsu', null], shrine: ['shrine', 'each', 640, 1.16],
    scarf: ['street', 'xu', 640, 1.4], lap: ['kotatsu', 'xu', 640, 1.4], collar: ['atelier', 'xinghe', 640, 1.4], paint: ['stage', 'xinghe', 640, 1.4], foam: ['cafe', 'sumian', 640, 1.4], rules: ['cafe', 'sumian', 640, 1.18], ribbon: ['cafe', 'sumian', 640, 1.3],
  };
  function blurred(id) { const im = picture('bg', id); return still('blur/' + id, c => { const a = canvas(W / 5, H / 5), b = a.getContext('2d'); b.imageSmoothingQuality = 'high'; b.drawImage(im, 0, 0, a.width, a.height); c.imageSmoothingQuality = 'high'; c.drawImage(a, -W * 0.09, -H * 0.12, W * 1.18, H * 1.18); }); }
  function staged(c, id, v, t) {
    const [bg, lead, x, s] = STAGING[id], who = lead === 'each' ? v.char : lead, L = ambient(who || 'xu', bg), one = (k, P, X, S) => person(c, k, { ...P, talk: v.speaker === undefined ? P.talk : v.speaker === k ? 1 : 0 }, t, X, 236 + (S - 0.9) * 150, S, L, true);
    c.drawImage(blurred(bg), 0, 0, W, H);
    if (who) one(who, v, x, v.near ? s * 1.22 : s); else { one('xinghe', { expr: v.a[0], turn: 0.4 }, 285, 0.86); one('sumian', { expr: v.a[2], turn: -0.4 }, 995, 0.86); one('xu', { expr: v.a[1] }, 640, 0.92); }
    effects(c, { ...FX[bg], snow: (FX[bg] || {}).snow === null ? null : undefined, glow: null, twinkle: null, steam: id === 'latte' || id === 'hotpot' ? [[600, 700, 1.6], [690, 700, 1.4]] : null, motes: id === 'page' || id === 'press' || id === 'fitting' ? [640, 330] : null }, t);
  }
  // 画里各张脸的范围 [x, y, 半宽, 半高]，按 1280 宽
  /** 差分的图还没载入时，先用取景相同的那一张，也就是 js/cg-art.js 里写的 like 或 kin */
  const shown = (id, vi) => { const all = pack('cg') || {}, key = `${id}-${vi}`, R = (window.CG_ART || {})[key], kin = R && (R.like || R.kin); return !all[key] && kin && all[kin] ? +kin.split('-')[1] : vi; };
  const faces = key => { const R = (window.CG_ART || {})[key]; return R ? (R.cast || [R]).map(r => [r.face.cx, r.face.cy, r.face.rx, r.face.ry].map(v => v * W / 1672)) : []; };
  // 专门画的 CG：整张插画用动作系统动起来，坐标写在 js/cg-art.js
  function painted(c, id, vi, v, t, L, eye) {
    const key = `${id}-${vi}`, im = picture('cg', key), R = (window.CG_ART || {})[key], fx = window.CG_FX || {}, F = fx[key] || fx[id] || { motes: 1 }; if (!im) return false;
    const k = Math.max(W / im.naturalWidth, H / im.naturalHeight) * (F.shake ? 1.03 : 1.015), w = im.naturalWidth * k, h = im.naturalHeight * k, place = { x: (W - w) / 2, y: (H - h) / 2 + (F.shake ? bump(t) : 0), u: w / 1672 }, z = L ? L[2] : 1, X = L ? W / 2 + (place.x - L[0]) * z : place.x, Y = L ? H / 2 + (place.y - L[1]) * z : place.y, shut = picture('cg', key + '-closed') || im, open = picture('cg', key + '-talk') || im;
    // 推近时人物比背景长得快，镜头轻晃时也移得多，有前后层次；eye 是视线中心。构图相同的差分写 like，共用同一套动作，只换表情
    const push = ease((z - 1) / 0.9), far = 2.4 + 4 * push, dolly = { x: ((eye ? eye[0] : W / 2) - place.x) / place.u, y: ((eye ? eye[1] : H / 2) - place.y) / place.u, k: 0.075 * push, sx: Math.sin(t * 0.47) * far, sy: Math.sin(t * 0.36 + 1) * far * 0.5 };
    const out = R && window.Rig && Rig.render('cg/' + (R.like || key), { swing: [], scene: true, size: 1672, ...R }, { face: im, shut, half: open, open }, voiced({ talk: v.talk, wind: v.wind, speaker: v.speaker, shut: v.shut, dolly }), t, { x: X, y: Y, u: place.u * z });
    c.imageSmoothingQuality = 'high'; if (out) c.drawImage(out, 0, 0, W, H); else c.drawImage(im, X, Y, w * z, h * z);
    c.save(); if (L) { c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-L[0], -L[1]); } effects(c, F, t, { im, x: place.x, y: place.y, w, h }, faces(key)); c.restore();
    return true;
  }
  // ---------- 镜头 ----------
  // 镜头 [x, y, z]：把画面上的 (x, y) 放到正中，放大 z 倍；坐标按 1280×720，不会拍到画面外
  const within = ([x, y, z]) => { const hw = W / 2 / z, hh = H / 2 / z; return [Math.max(hw, Math.min(W - hw, x)), Math.max(hh, Math.min(H - hh, y)), z]; };
  /** 没有推镜头时的位置：画好的 CG 只做很轻的平移和缩放。后两个数是视线中心 */
  function baseLens(id, camT) { const g = CG[id].camera; if (camT === null || !g) return [W / 2, H / 2, 1, W / 2, H / 2]; const [a, b, d] = g, k = ease(camT / d), m = i => a[i] + (b[i] - a[i]) * k; return [...within([W / 2, H / 2 + (m(1) - H / 2) * 0.3, 1 + (m(2) - 1) * 0.3]), W / 2, H / 2]; }
  /** 推近时对准哪里：at 是 face、eyes、mouth 或 hands，多人画面写成 face:xinghe；坐标来自 js/cg-art.js 的动作参数 */
  function focus(id, vi, at, z) {
    vi = shown(id, vi); const [part, who] = at.split(':'), R = (window.CG_ART || {})[`${id}-${vi}`]; if (!R || !picture('cg', `${id}-${vi}`)) return null;
    const r = R.cast ? R.cast.find(a => a.who === who) || R.cast[0] : R, u = W / 1672 * 1.015, f = r.face, e = r.eyes, p = part === 'mouth' && r.mouth ? r.mouth : part === 'hands' && r.hands ? r.hands : part === 'eyes' && e ? [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2] : [f.cx, f.cy + f.ry * 0.12];
    const cy = v => H / 2 + (v - 470.5) * u, x = W / 2 + (p[0] - 836) * u, y = cy(p[1]);
    // 对话框挡着下面三成：推得很近时把画面往上抬，嘴留在对话框上方
    const low = r.mouth && part !== 'hands' ? cy(r.mouth[1]) - H * 0.13 / z : y; return [...within([x, Math.max(y, low), z]), x, y];
  }
  /** 两个差分是不是同一构图，只有表情不同 */
  const twin = (id, a, b) => { const A = window.CG_ART || {}, x = `${id}-${a}`, y = `${id}-${b}`; return !!(A[x] && A[y] && picture('cg', x) && picture('cg', y) && (A[x].like || x) === (A[y].like || y)); };
  // 近景里漂浮的柔光圆点，只在左右两侧，不挡脸
  const disc = () => still('disc', c => { const g = c.createRadialGradient(100, 100, 0, 100, 100, 100); g.addColorStop(0, 'rgba(255,206,160,.55)'); g.addColorStop(0.8, 'rgba(255,196,160,.75)'); g.addColorStop(0.92, 'rgba(255,214,180,.9)'); g.addColorStop(1, 'rgba(255,200,170,0)'); c.fillStyle = g; c.fillRect(0, 0, 200, 200); });
  function bokeh(c, k, t) {
    const im = disc(), q = im.width / W; c.save(); c.globalCompositeOperation = 'screen';
    for (let i = 0; i < 12; i++) { const [a, b, z] = drops[i + 130], r = 22 + z * 50, x = (i % 2 ? a * 0.26 : 0.74 + a * 0.26) * W + Math.sin(t * 0.21 + i) * 26, y = H + 80 - ((b * 900 + t * (7 + z * 9)) % (H + 160)); c.globalAlpha = k * (0.07 + 0.13 * z) * (0.6 + 0.4 * Math.sin(t * (0.5 + a * 0.5) + i * 2)); c.drawImage(im, 0, 0, 200 * q, 200 * q, x - r, y - r, r * 2, r * 2); }
    c.restore();
  }
  // 近景：四周虚化，边缘泛起暖色，视线自然落在脸上。k 从 0 到 1
  const soft = new Map(), softCv = canvas(W / 4, H / 4);
  function haze(im) {
    if (!soft.has(im)) { const w = 200, h = Math.round(w * im.naturalHeight / im.naturalWidth), a = canvas(w / 2, h / 2), b = canvas(w, h), x = a.getContext('2d'), y = b.getContext('2d'); x.imageSmoothingQuality = y.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, a.width, a.height); y.drawImage(a, 0, 0, w, h); soft.set(im, b); }
    return soft.get(im);
  }
  function closeUp(c, k, t, im, at, sx, sy, size = 0) {
    if (k <= 0) return; const r0 = Math.max(250 - 40 * k, size * 0.8), r1 = Math.max(640, r0 + 380); // size 是脸在屏幕上的半高，虚化从脸外面开始
    if (im) {
      const l = softCv.getContext('2d'); l.setTransform(0.25, 0, 0, 0.25, 0, 0); l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, W, H); l.imageSmoothingQuality = 'high'; l.drawImage(haze(im), at.x, at.y, at.w, at.h);
      const g = l.createRadialGradient(sx, sy, r0, sx, sy, r1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,.95)'); l.globalCompositeOperation = 'destination-in'; l.fillStyle = g; l.fillRect(0, 0, W, H);
      c.save(); c.globalAlpha = k; c.imageSmoothingQuality = 'high'; c.drawImage(softCv, 0, 0, W, H); c.restore();
    }
    c.save(); const warm = c.createRadialGradient(sx, sy, 180, sx, sy, 860), breath = 0.86 + 0.14 * Math.sin(t * 1.5);
    warm.addColorStop(0, 'rgba(255,196,170,0)'); warm.addColorStop(0.6, `rgba(255,170,160,${0.16 * k * breath})`); warm.addColorStop(1, `rgba(255,140,150,${0.34 * k * breath})`); c.globalCompositeOperation = 'soft-light'; c.fillStyle = warm; c.fillRect(0, 0, W, H);
    const dark = c.createRadialGradient(sx, sy, 330, sx, sy, 900); dark.addColorStop(0, 'rgba(48,18,40,0)'); dark.addColorStop(1, `rgba(48,18,40,${0.42 * k})`); c.globalCompositeOperation = 'source-over'; c.fillStyle = dark; c.fillRect(0, 0, W, H); c.restore(); bokeh(c, k, t);
  }
  /** speaker 是正在说话的角色 id，没有人说话时为 null，鉴赏时省略。shot 是推镜头 { lens, k, pulse }：k 近景程度，pulse 心跳。shut 为真时慢慢闭上眼睛 */
  function drawCG(c, id, vi, t, camT = null, speaker, shot, shut) {
    vi = shown(id, vi); const g = CG[id]; let v = g.variants[vi] || g.variants[0]; if (speaker !== undefined) v = { ...v, talk: speaker && speaker === (v.char || g.char) ? 1 : 0, speaker, shut }; const pic = !g.custom && picture('cg', `${id}-${vi}`), S = STAGING[id];
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    let L = pic ? (shot ? shot.lens : baseLens(id, camT)) : null;
    if (shot && L) { const sway = 1.6 * shot.k; L = within([L[0] + Math.sin(t * 0.55) * sway, L[1] + Math.sin(t * 0.41 + 1) * sway, L[2] * (1 + 0.012 * shot.k * (shot.pulse || 0))]); }
    if (!pic && camT !== null && g.camera) { const [a, b, d] = g.camera; S && picture('bg', S[0]) ? cam(c, camT, [W / 2, H / 2 + (a[1] - H / 2) * 0.3, 1.0 + (a[2] - 1) * 0.3], [W / 2, H / 2 + (b[1] - H / 2) * 0.3, 1.0 + (b[2] - 1) * 0.3], d) : cam(c, camT, a, b, d); }
    if (pic && painted(c, id, vi, v, t, L, shot && L && [shot.lens[3], shot.lens[4]])) {
      if (shot) { const k = Math.max(W / pic.naturalWidth, H / pic.naturalHeight) * 1.015 * L[2], w = pic.naturalWidth * k, h = pic.naturalHeight * k; closeUp(c, shot.k, t, pic, { x: W / 2 + (W / 2 - L[0]) * L[2] - w / 2, y: H / 2 + (H / 2 - L[1]) * L[2] - h / 2, w, h }, W / 2 + (shot.lens[3] - L[0]) * L[2], H / 2 + (shot.lens[4] - L[1]) * L[2], Math.max(0, ...faces(`${id}-${vi}`).map(f => f[3])) * L[2]); }
    } else { if (S && picture('bg', S[0]) && (S[1] ? [S[1]] : ['xu', 'xinghe', 'sumian']).every(k => face(k === 'each' ? v.char : k, 'normal'))) staged(c, id, v, t); else g.draw(c, t, v); }
    c.restore();
  }
  // 图片立绘按环境光的颜色整体染色；代码画的立绘用各背景自带的叠色
  const ambient = (id, bg) => (Art.CHARS[id].art && pack(id) && (FX[bg] || {}).tone) || (BG[bg] || BG.black).light;
  /** near 从 0 到 1：立绘走近，人变大、脸仍在画面里 */
  function drawSprite(c, id, P, t, x, bgId, alpha, near = 0) {
    const light = ambient(id, bgId); c.save(); c.globalAlpha = alpha; person(c, id, P, t, x, 236 + 74 * near, 0.9 * (1 + 0.5 * near), light, true); c.restore();
  }
  /** 剧情里某一刻的静止画面，给小图用，不影响正在演的动作。S 是剧情状态；图片还没载入时返回 false */
  async function freeze(c, S, signal) {
    if (signal?.aborted) return false;
    const key = S.cg && S.cg.join('-');
    // 包已全部到齐，仍没有配图的 CG 用拼出来的构图。
    if (key && window.Later?.done() && !pack('cg')?.[key]) { drawCG(c, S.cg[0], S.cg[1], 1); return true; }
    const cast = S.cg ? [] : S.chars.map(ch => [ch, named(ch.id, ch.expr, S.wear[ch.id])]);
    const lid = key && S.shut && pack('cg')?.[key + '-closed'] ? 'cg/' + key + '-closed' : null;
    const keys = key ? ['cg/' + key, ...(lid ? [lid] : [])] : ['bg/' + S.bg, ...cast.map(([ch, n]) => ch.id + '/' + n)];
    if (!keys.every(load)) return false;
    // 只取消本次等待，保留剧情预载和其他面板共用的图片解码。
    let timer, stop;
    const cancelled = new Promise(resolve => {
      stop = () => resolve(false);
      timer = setTimeout(stop, 5000);
      signal?.addEventListener('abort', stop, { once: true });
    });
    try {
      if (!await Promise.race([Promise.all(keys.map(decode)), cancelled])) return false;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    if (signal?.aborted || !keys.every(k => picture(...k.split('/')))) return false;
    const at = cover(c, picture(...keys[0].split('/')), 0, 1.015);
    if (lid) { // 在线版的闭眼图只有眼睛附近是清楚的，所以只贴眼睛那一小块
      const R = (window.CG_ART || {})[key] || {}, k = at.w / 1672; c.save(); c.beginPath();
      for (const r of R.cast || [R]) for (const [x, y, w, h, a] of r.eyes || []) { const X = at.x + x * k, Y = at.y + y * k; c.moveTo(X + Math.cos(a) * w * k, Y + Math.sin(a) * w * k); c.ellipse(X, Y, w * k, h * k, a, 0, Math.PI * 2); }
      c.clip(); cover(c, picture(...lid.split('/')), 0, 1.015); c.restore();
    }
    for (const [ch, n] of cast) { const im = picture(ch.id, n), A = Art.CHARS[ch.id].art, u = A.unit * 0.9, w = (A.rig.size || im.naturalWidth) * u; c.drawImage(im, ch.x - A.cx * u, 252 - A.eyeY * u, w, w * im.naturalHeight / im.naturalWidth); }
    return true;
  }
  // 立绘走近时背景虚化、四周变暖
  function drawNear(c, id, k, t, front) {
    if (k <= 0.01) return; if (front) return closeUp(c, k * 0.8, t, null, null, W / 2, 300);
    if (picture('bg', id)) { c.save(); c.globalAlpha = k; c.drawImage(blurred(id), 0, 0, W, H); c.restore(); }
  }
  window.Scenes = { preload, warm, setQuality, picture, W, H, BG, CG, drawBG, drawCG, drawSprite, drawNear, freeze, baseLens, focus, twin, snug: (id, vi) => ((window.CG_ART || {})[`${id}-${vi}`] || {}).close || 0, ease };
})();
