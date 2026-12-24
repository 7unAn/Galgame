/* 图片的动作系统：把整张立绘或 CG 贴到网格上变形，让画里的人物本人动起来。
 * 转头、点头、呼吸由连续曲线驱动；发丝、耳环、衣摆是弹簧，跟着头和身体的运动滞后摆动。
 * 眼睛和嘴用差分图按区域替换。坐标都以原图像素为准，立绘参数在 js/art.js，CG 参数在 js/cg-art.js：
 *   size: 坐标所依据的原图宽度，图片放大后坐标不用改
 *   eyes: [[中心x, 中心y, 半宽, 半高, 倾斜弧度], ...]，避开眉毛；mouth: [x, y, 宽, 高] 或同眼睛的五个数 */
(function () {
  'use strict';
  const NX = 44, NY = 66, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const VS = `#version 300 es
  in vec2 pos; in vec2 uv; out vec2 v; uniform vec2 view;
  void main() { v = uv; gl_Position = vec4(pos.x / view.x * 2.0 - 1.0, 1.0 - pos.y / view.y * 2.0, 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D from, face, shut, half_, open_; uniform float k, lid, talk, sharp; uniform vec4 eye1, eye2, mouth; uniform vec3 turn; uniform vec2 size, px;
  // 放大显示时补回线条的锐度，结果限制在邻近像素范围内，不产生白边
  vec4 tex(sampler2D s) {
    vec4 c = texture(s, v); if (sharp <= 0.0) return c; vec2 d = 1.0 / px;
    vec4 a = texture(s, v + vec2(d.x, 0)), b = texture(s, v - vec2(d.x, 0)), e = texture(s, v + vec2(0, d.y)), f = texture(s, v - vec2(0, d.y));
    return clamp(c + (c - (a + b + e + f) * 0.25) * sharp, min(c, min(min(a, b), min(e, f))), max(c, max(max(a, b), max(e, f))));
  }
  vec2 local(vec4 r, float a) { vec2 d = v * size - r.xy; float c = cos(a), s = sin(a); return vec2(d.x * c + d.y * s, d.y * c - d.x * s); }
  float area(vec4 r, float a, float soft) { vec2 q = abs(local(r, a)) / max(r.zw, 1.0); q *= q; return r.z <= 0.0 ? 0.0 : 1.0 - smoothstep(soft, 1.0, sqrt(sqrt(dot(q, q)))); }
  float closing(vec4 r, float a) { float line = r.w * (lid * 2.7 - 1.35); return area(r, a, 0.8) * (1.0 - smoothstep(line - 5.0, line + 5.0, local(r, a).y)); }
  void main() {
    vec4 c = tex(face); if (k < 1.0) c = mix(tex(from), c, k);
    if (lid > 0.01) c = mix(c, tex(shut), max(closing(eye1, turn.x), closing(eye2, turn.y)));
    float m = area(mouth, turn.z, 0.72); if (m > 0.0 && talk > 0.0) c = mix(c, mix(tex(half_), tex(open_), clamp(talk * 2.0 - 1.0, 0.0, 1.0)), m * clamp(talk * 2.0, 0.0, 1.0));
    o = c;
  }`;
  // 各表情的头部姿态：转头、点头、歪头（弧度）
  const HEAD = {
    shy: [-0.55, 0.5, -0.03], surprise: [0, -0.5, 0], sad: [-0.3, 0.7, -0.02], tease: [0.4, -0.15, 0.03], laugh: [0.1, -0.35, 0.025], tender: [0.15, 0.3, 0.02], serious: [0, 0.1, 0], closed: [0, 0.35, 0.01],
    pout: [-0.6, 0.1, -0.025], jito: [0.25, 0.25, 0.02], dizzy: [0, 0.2, 0], dot: [0, -0.1, 0], bliss: [0.1, -0.25, 0.03], proud: [0.4, -0.55, 0.025], panic: [0, 0.15, 0], teary: [-0.15, 0.45, -0.02],
  };
  const NO_BLINK = 'closed laugh surprise dizzy dot bliss panic', NO_TALK = 'laugh dizzy dot bliss panic';

  let gl, cv, prog, U = {}, vbo, count, failed = false, view = [1280, 720, 1];
  const textures = new Map(), states = {};
  function init() {
    cv = document.createElement('canvas'); cv.width = view[0] * view[2]; cv.height = view[1] * view[2];
    gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) { failed = true; return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['view', 'from', 'face', 'shut', 'half_', 'open_', 'k', 'lid', 'talk', 'sharp', 'eye1', 'eye2', 'mouth', 'turn', 'size', 'px']) U[n] = gl.getUniformLocation(prog, n);
    ['from', 'face', 'shut', 'half_', 'open_'].forEach((n, i) => gl.uniform1i(U[n], i));
    const idx = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, b, c, b, d, c); } count = idx.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const p = gl.getAttribLocation(prog, 'pos'), u = gl.getAttribLocation(prog, 'uv'); gl.enableVertexAttribArray(p); gl.enableVertexAttribArray(u); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 16, 8);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
  }
  /** 画布的逻辑尺寸与像素倍率；窗口变化时由 scenes.js 调用 */
  function resize(w, h, q) { view = [w, h, q]; if (cv) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); } }
  // 贴图占显存，只保留最近用过的若干张
  function texture(im) {
    if (textures.has(im)) { const x = textures.get(im); textures.delete(im); textures.set(im, x); return x; }
    if (textures.size >= 24) { const [old, x] = textures.entries().next().value; gl.deleteTexture(x); textures.delete(old); }
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(im, x); return x;
  }

  // 每个顶点受哪些部件影响，只在载入时算一次。CG（R.scene）里人物和背景在同一张画上，影响范围收在人物附近
  function weights(R, w, h) {
    const V = [], F = R.face, tall = R.waist - R.neck[1], B = R.body || [R.neck[0], R.neck[1] + tall * 0.45, F.rx * 1.7, tall * 0.8];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const x = i / NX * w, y = j / NY * h, ex = (x - F.cx) / F.rx, ey = (y - F.cy) / F.ry, r = Math.hypot(ex, ey);
      const nearHead = R.scene ? 1 - smooth(1.05, 1.9, r) : 1, nearBody = R.scene ? 1 - smooth(0.75, 1.3, Math.hypot((x - B[0]) / B[2], (y - B[1]) / B[3])) : 1, reach = F.ry * 0.3;
      const swing = R.swing.map(s => { // 沿根部到末端逐渐变软
        const dx = s.tip[0] - s.root[0], dy = s.tip[1] - s.root[1], L2 = dx * dx + dy * dy, u = ((x - s.root[0]) * dx + (y - s.root[1]) * dy) / L2, cu = clamp(u, 0, 1);
        const d = Math.hypot(x - s.root[0] - dx * cu, y - s.root[1] - dy * cu) / s.width; return u <= 0 ? 0 : Math.pow(cu, 1.6) * Math.exp(-d * d);
      });
      V.push({ x, y, u: i / NX, v: j / NY, head: (1 - smooth(R.neck[1] - reach, R.neck[1] + reach, y)) * nearHead, depth: Math.sqrt(Math.max(0, 1 - r * r)), chest: smooth(R.neck[1] - 10, R.neck[1] + tall * 0.29, y) * (1 - smooth(R.neck[1] + tall * 0.58, R.waist, y)) * nearBody, swing });
    }
    return V;
  }

  function step(S, R, P, t) {
    let dt = t - S.t; S.t = t; if (dt < 0 || dt > 0.25) dt = 0.016;
    const pose = HEAD[P.expr] || [0, 0, 0], speaks = P.talk && !NO_TALK.includes(P.expr || '-'), talk = P.talk ? 1 : 0, n = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1) * 0.4, M = R.motion || {}, m = k => (M[k] === undefined ? 1 : M[k]);
    S.talk += (talk - S.talk) * (1 - Math.exp(-dt * 6)); t *= m('speed');
    const goal = { yaw: pose[0] + (n(0.5, 0.4) * 0.35 + S.talk * n(1.9, 2) * 0.22) * m('yaw') + (P.turn || 0) * 0.6, nod: pose[1] + (n(0.62, 1.7) * 0.3 + S.talk * n(2.7, 0.5) * 0.4) * m('nod'), roll: pose[2] + (n(0.41, 3) * 0.014 + S.talk * n(1.4, 1) * 0.008) * m('roll') + clamp(P.tilt || 0, -0.1, 0.1) * 0.5, lean: n(0.33, 5) * 0.0035 * m('roll') + (P.tilt || 0) * 0.55 };
    if (P.expr === 'dizzy') { goal.yaw += Math.sin(t * 2.6) * 0.7; goal.roll += Math.sin(t * 2.6 + 1) * 0.045; } if (P.expr === 'panic') goal.yaw += Math.sin(t * 9) * 0.3;
    for (const key in goal) { const s = S[key], a = (goal[key] - s.x) * 60 - s.v * 14; s.v += a * dt; s.x += s.v * dt; }
    S.breath = Math.sin(t * (1.45 + S.talk * 0.35)) * m('breath');
    const soft = (s, target) => { const a = (target - s.x) * 70 - s.v * 11; s.v = clamp(s.v + a * dt, -60, 60); s.x = clamp(s.x + s.v * dt, -3, 3); };
    soft(S.torso, S.nod.v * 0.35 + S.talk * n(3.1, 2) * 0.9); soft(S.twist, S.yaw.x * 1.4 - S.lean.v * 60);
    // 弹簧：根部被头或身体带动，末端因惯性滞后，再叠加微风
    const N = Math.max(1, Math.ceil(dt / 0.008)), h = dt / N;
    R.swing.forEach((s, i) => {
      const q = S.swing[i], drive = s.on === 'body' ? -S.lean.v * 520 : -(S.yaw.v * 13 + S.roll.v * 330 + S.lean.v * 420), wind = (P.wind || 0) * 22 * (s.wind || 1) + n(0.9, i * 1.3) * (s.idle || 1.2);
      for (let j = 0; j < N; j++) { const a = ((drive * (s.gain || 1) + wind) - q.x) * s.stiff - q.v * s.damp; q.v += a * h; q.x += q.v * h; } q.x = clamp(q.x, -s.max, s.max);
    });
    // 口型：有语音时跟随音量（P.mouth，0 到 1），没有时约每秒开合一次，停下时合拢
    const slow = clamp(Math.sin(t * 7.2) * 0.6 + Math.sin(t * 4.3 + 1) * 0.45 + 0.12, 0, 0.85), want = speaks ? (typeof P.mouth === 'number' ? P.mouth : slow) : 0;
    S.mouth += (want - S.mouth) * (1 - Math.exp(-dt * 11));
  }

  const oval = r => (r.length === 5 ? r : [r[0] + r[2] / 2, r[1] + r[3] / 2, r[2] / 2, r[3] / 2, 0]);
  /** imgs: { face, shut, half, open }，都是同尺寸的图。place: 画布上的 { x, y, u }，即原图左上角位置与缩放 */
  function render(id, R, imgs, P, t, place) {
    if (failed) return null; if (!gl) { try { init(); } catch (e) { console.warn('动作系统无法启动，改用普通立绘', e); failed = true; } if (failed) return null; }
    const big = imgs.face.naturalWidth / (R.size || imgs.face.naturalWidth), w = imgs.face.naturalWidth / big, h = imgs.face.naturalHeight / big, z = () => ({ x: 0, v: 0 });
    const S = states[id] = states[id] || { t, talk: 0, mouth: 0, yaw: z(), nod: z(), roll: z(), lean: z(), torso: z(), twist: z(), swing: R.swing.map(z), V: weights(R, w, h), data: new Float32Array((NX + 1) * (NY + 1) * 4), face: imgs.face, from: imgs.face, at: -9 };
    if (S.face !== imgs.face) { S.from = S.face; S.face = imgs.face; S.at = t; }
    step(S, R, P, t);
    const cr = Math.cos(S.roll.x), sr = Math.sin(S.roll.x), cl = R.scene ? 1 : Math.cos(S.lean.x), sl = R.scene ? 0 : Math.sin(S.lean.x), [nx, ny] = R.neck, K = R.face.rx / 185, D = S.data; let n = 0;
    for (const p of S.V) {
      let x = p.x, y = p.y;
      p.swing.forEach((k, i) => { if (k > 0.002) { const s = R.swing[i], q = S.swing[i].x * k; x += q; y -= Math.abs(q) * 0.12 * (s.lift || 1); } });
      // 上身作为整体随呼吸、说话和转身轻微起伏，幅度按穿着衣服的真人
      y -= (S.breath * 2.6 * (p.chest + p.head * 0.8) + S.torso.x * p.chest) * K; x += (x - nx) * 0.0045 * S.breath * p.chest + S.twist.x * p.chest * K;
      if (p.head > 0) { // 头：先按脸的弧度错位产生转头感，再绕脖子转动
        x += S.yaw.x * (5 + 9 * p.depth) * p.head * K; y += S.nod.x * (2.5 + 6 * p.depth) * p.head * K;
        const dx = x - nx, dy = y - ny; x += (dx * cr - dy * sr - dx) * p.head; y += (dx * sr + dy * cr - dy) * p.head;
      }
      const bx = x - w / 2, by = y - h; x = w / 2 + bx * cl - by * sl; y = h + bx * sl + by * cl;
      D[n++] = place.x + x * place.u; D[n++] = place.y + y * place.u; D[n++] = p.u; D[n++] = p.v;
    }
    gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
    const list = [S.from, S.face, imgs.shut, imgs.half, imgs.open]; gl.activeTexture(gl.TEXTURE7); list.forEach(texture); list.forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture(im)); });
    const e = (R.eyes || []).map(oval), none = [0, 0, 0, 0, 0], e1 = e[0] || none, e2 = e[1] || none, mo = R.mouth ? oval(R.mouth) : none;
    gl.uniform2f(U.view, view[0], view[1]); gl.uniform1f(U.k, smooth(0, 0.25, t - S.at)); gl.uniform1f(U.talk, R.mouth ? S.mouth : 0); gl.uniform1f(U.lid, imgs.shut === imgs.face || NO_BLINK.includes(P.expr || '-') ? 0 : 1 - Art.blinkAt(t, R.seed || 0.8));
    gl.uniform1f(U.sharp, clamp((place.u * view[2] / big - 0.95) * 1.5, 0, 0.9)); gl.uniform4f(U.eye1, ...e1.slice(0, 4)); gl.uniform4f(U.eye2, ...e2.slice(0, 4)); gl.uniform4f(U.mouth, ...mo.slice(0, 4)); gl.uniform3f(U.turn, e1[4], e2[4], mo[4]); gl.uniform2f(U.size, w, h); gl.uniform2f(U.px, imgs.face.naturalWidth, imgs.face.naturalHeight);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); return cv;
  }
  window.Rig = { render, resize, reset() { for (const k in states) delete states[k]; } };
})();
