/* 图片立绘的动作系统：把整张立绘贴到网格上变形，让画里的人物本人动起来。
 * 转头、点头、呼吸由连续曲线驱动；发丝、耳环、衣摆是弹簧，跟着头和身体的运动滞后摆动。
 * 眼睛和嘴用差分图按区域替换。坐标都以立绘原图像素为准，参数写在 js/art.js 的 CHARS.*.art.rig。 */
(function () {
  'use strict';
  const NX = 44, NY = 66, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const VS = `#version 300 es
  in vec2 pos; in vec2 uv; out vec2 v; uniform vec2 view;
  void main() { v = uv; gl_Position = vec4(pos.x / view.x * 2.0 - 1.0, 1.0 - pos.y / view.y * 2.0, 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D from, face, shut, half_, open_; uniform float k, lid, talk; uniform vec4 eyes, mouth; uniform vec2 size;
  float area(vec4 r, vec2 p, float f) { vec2 a = smoothstep(r.xy, r.xy + f, p), b = 1.0 - smoothstep(r.xy + r.zw - f, r.xy + r.zw, p); return a.x * a.y * b.x * b.y; }
  void main() {
    vec2 p = v * size; vec4 c = mix(texture(from, v), texture(face, v), k);
    float line = eyes.y + eyes.w * (lid * 1.5 - 0.25);
    c = mix(c, texture(shut, v), area(eyes, p, 9.0) * (1.0 - smoothstep(line - 7.0, line + 7.0, p.y)) * step(0.01, lid));
    vec4 m = mix(texture(half_, v), texture(open_, v), clamp(talk * 2.0 - 1.0, 0.0, 1.0));
    o = mix(c, m, area(mouth, p, 11.0) * clamp(talk * 2.0, 0.0, 1.0));
  }`;
  // 各表情的头部姿态：转头、点头、歪头（弧度）
  const HEAD = { shy: [-0.55, 0.5, -0.03], surprise: [0, -0.5, 0], sad: [-0.3, 0.7, -0.02], tease: [0.4, -0.15, 0.03], laugh: [0.1, -0.35, 0.025], tender: [0.15, 0.3, 0.02], serious: [0, 0.1, 0], closed: [0, 0.35, 0.01] };

  let gl, cv, prog, U = {}, vbo, count, failed = false;
  const textures = new Map(), states = {};
  function init(W, H) {
    cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) { failed = true; return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['view', 'from', 'face', 'shut', 'half_', 'open_', 'k', 'lid', 'talk', 'eyes', 'mouth', 'size']) U[n] = gl.getUniformLocation(prog, n);
    ['from', 'face', 'shut', 'half_', 'open_'].forEach((n, i) => gl.uniform1i(U[n], i)); gl.uniform2f(U.view, W, H);
    const idx = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, b, c, b, d, c); } count = idx.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const p = gl.getAttribLocation(prog, 'pos'), u = gl.getAttribLocation(prog, 'uv'); gl.enableVertexAttribArray(p); gl.enableVertexAttribArray(u); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 16, 8);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
  }
  function texture(im) {
    if (textures.has(im)) return textures.get(im);
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(im, x); return x;
  }

  // 每个顶点受哪些部件影响，只在载入时算一次
  function weights(R, w, h) {
    const V = [], F = R.face;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const x = i / NX * w, y = j / NY * h, ex = (x - F.cx) / F.rx, ey = (y - F.cy) / F.ry;
      const swing = R.swing.map(s => { // 沿根部到末端逐渐变软
        const dx = s.tip[0] - s.root[0], dy = s.tip[1] - s.root[1], L2 = dx * dx + dy * dy, u = ((x - s.root[0]) * dx + (y - s.root[1]) * dy) / L2, cu = clamp(u, 0, 1);
        const d = Math.hypot(x - s.root[0] - dx * cu, y - s.root[1] - dy * cu) / s.width; return u <= 0 ? 0 : Math.pow(cu, 1.6) * Math.exp(-d * d);
      });
      V.push({ x, y, u: i / NX, v: j / NY, head: 1 - smooth(R.neck[1] - 60, R.neck[1] + 60, y), depth: Math.sqrt(Math.max(0, 1 - ex * ex - ey * ey)), chest: smooth(R.neck[1] - 10, R.neck[1] + 130, y) * (1 - smooth(R.neck[1] + 260, R.waist, y)), up: 1 - y / h, swing });
    }
    return V;
  }

  function step(S, R, P, t) {
    let dt = t - S.t; S.t = t; if (dt < 0 || dt > 0.25) dt = 0.016;
    const pose = HEAD[P.expr] || [0, 0, 0], talk = P.talk ? 1 : 0, n = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1) * 0.4;
    S.talk += (talk - S.talk) * (1 - Math.exp(-dt * 6));
    const goal = { yaw: pose[0] + n(0.5, 0.4) * 0.35 + (P.turn || 0) * 0.6 + S.talk * n(1.9, 2) * 0.22, nod: pose[1] + n(0.62, 1.7) * 0.3 + S.talk * n(2.7, 0.5) * 0.4, roll: pose[2] + n(0.41, 3) * 0.014 + S.talk * n(1.4, 1) * 0.008 + clamp(P.tilt || 0, -0.1, 0.1) * 0.5, lean: n(0.33, 5) * 0.0035 + (P.tilt || 0) * 0.55 };
    for (const key in goal) { const s = S[key], a = (goal[key] - s.x) * 60 - s.v * 14; s.v += a * dt; s.x += s.v * dt; }
    S.breath = Math.sin(t * (1.45 + S.talk * 0.35));
    const soft = (s, target) => { const a = (target - s.x) * 70 - s.v * 11; s.v = clamp(s.v + a * dt, -60, 60); s.x = clamp(s.x + s.v * dt, -3, 3); };
    soft(S.torso, S.nod.v * 0.35 + S.talk * n(3.1, 2) * 0.9); soft(S.twist, S.yaw.x * 1.4 - S.lean.v * 60);
    // 弹簧：根部被头或身体带动，末端因惯性滞后，再叠加微风
    const N = Math.max(1, Math.ceil(dt / 0.008)), h = dt / N;
    R.swing.forEach((s, i) => {
      const q = S.swing[i], drive = s.on === 'body' ? -S.lean.v * 520 : -(S.yaw.v * 13 + S.roll.v * 330 + S.lean.v * 420), wind = (P.wind || 0) * 22 * (s.wind || 1) + n(0.9, i * 1.3) * (s.idle || 1.2);
      for (let m = 0; m < N; m++) { const a = ((drive * (s.gain || 1) + wind) - q.x) * s.stiff - q.v * s.damp; q.v += a * h; q.x += q.v * h; } q.x = clamp(q.x, -s.max, s.max);
    });
    // 口型：说话时在闭合、半开、张开之间变化，停下时合拢
    const syll = Math.max(0, Math.sin(t * 15.5) * 0.55 + Math.sin(t * 9.1 + 1) * 0.5 + 0.1); S.mouth += ((talk ? Math.min(1, syll) : 0) - S.mouth) * (1 - Math.exp(-dt * 26));
  }

  /** imgs: { face, shut, half, open }，都是同尺寸的图。place: 画布上的 { x, y, u }，即原图左上角位置与缩放 */
  function render(id, R, imgs, P, t, place, size) {
    if (failed) return null; if (!gl) { try { init(size[0], size[1]); } catch (e) { console.warn('立绘动作系统无法启动，改用普通立绘', e); failed = true; } if (failed) return null; }
    const w = imgs.face.naturalWidth, h = imgs.face.naturalHeight, z = () => ({ x: 0, v: 0 });
    const S = states[id] = states[id] || { t, talk: 0, mouth: 0, yaw: z(), nod: z(), roll: z(), lean: z(), torso: z(), twist: z(), swing: R.swing.map(z), V: weights(R, w, h), data: new Float32Array((NX + 1) * (NY + 1) * 4), face: imgs.face, from: imgs.face, at: -9 };
    if (S.face !== imgs.face) { S.from = S.face; S.face = imgs.face; S.at = t; }
    step(S, R, P, t);
    const cr = Math.cos(S.roll.x), sr = Math.sin(S.roll.x), cl = Math.cos(S.lean.x), sl = Math.sin(S.lean.x), [nx, ny] = R.neck, D = S.data; let n = 0;
    for (const p of S.V) {
      let x = p.x, y = p.y;
      p.swing.forEach((k, i) => { if (k > 0.002) { const s = R.swing[i], q = S.swing[i].x * k; x += q; y -= Math.abs(q) * 0.12 * (s.lift || 1); } });
      // 上身作为整体随呼吸、说话和转身轻微起伏，幅度按穿着衣服的真人
      y -= S.breath * 2.6 * (p.chest + p.head * 0.8) + S.torso.x * p.chest; x += (x - nx) * 0.0045 * S.breath * p.chest + S.twist.x * p.chest;
      if (p.head > 0) { // 头：先按脸的弧度错位产生转头感，再绕脖子转动
        x += S.yaw.x * (5 + 9 * p.depth) * p.head; y += S.nod.x * (2.5 + 6 * p.depth) * p.head;
        const dx = x - nx, dy = y - ny; x += (dx * cr - dy * sr - dx) * p.head; y += (dx * sr + dy * cr - dy) * p.head;
      }
      const bx = x - w / 2, by = y - h; x = w / 2 + bx * cl - by * sl; y = h + bx * sl + by * cl;
      D[n++] = place.x + x * place.u; D[n++] = place.y + y * place.u; D[n++] = p.u; D[n++] = p.v;
    }
    gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
    const set = (i, im) => { const x = texture(im); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); };
    gl.activeTexture(gl.TEXTURE7); [S.from, S.face, imgs.shut, imgs.half, imgs.open].forEach(texture); [S.from, S.face, imgs.shut, imgs.half, imgs.open].forEach((im, i) => set(i, im));
    gl.uniform1f(U.k, smooth(0, 0.3, t - S.at)); gl.uniform1f(U.lid, P.expr === 'closed' || P.expr === 'laugh' || P.expr === 'surprise' ? 0 : 1 - Art.blinkAt(t, 0.8)); gl.uniform1f(U.talk, R.mouth ? S.mouth : 0);
    gl.uniform4fv(U.eyes, R.eyes); gl.uniform4fv(U.mouth, R.mouth || [0, 0, 1, 1]); gl.uniform2f(U.size, w, h);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); return cv;
  }
  window.Rig = { render, reset() { for (const k in states) delete states[k]; } };
})();
