/* 图片的动作系统：把整张立绘或 CG 贴到网格上变形，让画里的人物本人动起来。
 * 转头、点头、呼吸由连续曲线驱动；发丝、耳环、衣摆是弹簧，跟着头和身体的运动滞后摆动。
 * 眼睛和嘴用差分图按区域替换。坐标都以原图像素为准，立绘参数在 js/art.js，CG 参数在 js/cg-art.js：
 *   size: 坐标所依据的原图宽度，图片放大后坐标不用改；cast: 一张画里有多个人时，每人一份参数，最多三人
 *   eyes: [[中心x, 中心y, 半宽, 半高, 倾斜弧度], ...]，避开眉毛；mouth: [x, y, 宽, 高] 或同眼睛的五个数
 *   lid: { 表情: [左眼, 右眼] }，立绘每个表情的上睫毛离眼睛中心多远，用 tools/lids.py 量
 *   fore: [[中心x, 中心y, 半宽, 半高], ...]，CG 里离镜头最近的东西，推镜头时比人物长得更快 */
(function () {
  'use strict';
  const NX = 44, NY = 66, SPILL = 24, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const VS = `#version 300 es
  in vec2 pos; in vec2 uv; out vec2 v; uniform vec2 view;
  void main() { v = uv; gl_Position = vec4(pos.x / view.x * 2.0 - 1.0, 1.0 - pos.y / view.y * 2.0, 0.0, 1.0); }`;
  const CAST = 3, FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D from, face, shut, half_, open_; uniform float k, sharp, lids, talks; uniform vec3 flow; uniform vec4 eyes[${CAST * 2}], mouths[${CAST}]; uniform float eyeTurn[${CAST * 2}], eyeTop[${CAST * 2}], mouthTurn[${CAST}], lid[${CAST}], talk[${CAST}]; uniform vec2 size, px; uniform vec3 tone;
  // 放大显示时补回线条的锐度，结果限制在邻近像素范围内，不产生白边
  vec4 at(sampler2D s, vec2 v) {
    vec4 c = texture(s, v); if (sharp <= 0.0) return c; vec2 d = 1.0 / px;
    vec4 a = texture(s, v + vec2(d.x, 0)), b = texture(s, v - vec2(d.x, 0)), e = texture(s, v + vec2(0, d.y)), f = texture(s, v - vec2(0, d.y));
    return clamp(c + (c - (a + b + e + f) * 0.25) * sharp, min(c, min(min(a, b), min(e, f))), max(c, max(max(a, b), max(e, f))));
  }
  vec4 tex(sampler2D s) { return at(s, v); }
  vec2 local(vec4 r, float a) { vec2 d = v * size - r.xy; float c = cos(a), s = sin(a); return vec2(d.x * c + d.y * s, d.y * c - d.x * s); }
  float area(vec4 r, float a, float soft) { vec2 q = abs(local(r, a)) / max(r.zw, 1.0); q *= q; return r.z <= 0.0 ? 0.0 : 1.0 - smoothstep(soft, 1.0, sqrt(sqrt(dot(q, q)))); }
  // 眼皮：上眼皮带着睫毛线落到闭眼的位置，下眼皮最后才合上
  float upper(vec4 r, vec2 q, float top, float l) { float x = q.x / max(r.z, 1.0); return mix(top, r.w * 0.35, l) + r.w * 0.25 * x * x * (1.0 - l); }
  float closing(vec4 r, float a, float top, float l) {
    vec2 q = local(r, a); float soft = max(1.5, r.w * 0.11), up = upper(r, q, top, l), lo = mix(r.w * 1.3, r.w * 0.35, smoothstep(0.74, 1.0, l));
    return area(r, a, 0.8) * (1.0 - smoothstep(up - soft, up + soft, q.y) * (1.0 - smoothstep(lo - soft, lo + soft, q.y)) * (1.0 - smoothstep(0.82, 0.96, l)));
  }
  float lash(vec4 r, float a, float top, float l) { vec2 q = local(r, a); float x = q.x / max(r.z, 1.0); return area(r, a, 0.8) * (1.0 - smoothstep(0.0, max(2.2, min(r.w * 0.17, r.z * 0.1)), abs(q.y - upper(r, q, top, l)))) * smoothstep(0.3, 0.45, l) * (1.0 - smoothstep(0.7, 0.9, l)) * max(0.0, 1.0 - x * x * 1.3); }
  // 说话时的嘴：上唇不动，下唇随开合上下走。m 是宽、高的倍率；只动嘴唇所在的椭圆 z，旁边的痣和皮肤不动，下唇以下补平整的皮肤
  vec4 lip(sampler2D s, vec4 r, float a, vec2 m, vec2 z) {
    vec2 q = local(r, a), n = q / max(r.zw, 1.0), p = q; float top = -0.3 * r.w, c = cos(a), k = sin(a);
    p.x = q.x / m.x; if (q.y > top) p.y = min(top + (q.y - top) / m.y, max(q.y, 0.75 * r.w));
    q = mix(q, p, 1.0 - smoothstep(1.0, 1.12, length((n + vec2(0.0, 0.1)) / z))); return at(s, (r.xy + vec2(q.x * c - q.y * k, q.y * c + q.x * k)) / size);
  }
  // 立绘笑着说话在合拢、半开、张开之间快速过渡，不停留在两张图重叠的状态；严肃、难过、无语时用小圆嘴，开合是连续的（flow.x > 0）。CG 的嘴画得细，只在合拢和张开之间过渡（flow.x < 0）
  void main() {
    vec4 c = tex(face); // 换表情：眼睛趁眼皮合着的时候先换好，嘴换得干脆，其余部分慢慢过渡
    if (k < 1.0) c = mix(tex(from), c, mix(mix(k, min(k * 2.4, 1.0), max(area(eyes[0], eyeTurn[0], 0.8), area(eyes[1], eyeTurn[1], 0.8))), smoothstep(0.35, 0.6, k), area(mouths[0], mouthTurn[0], 0.8)));
    if (lids > 0.01) {
      float m = 0.0, e = 0.0; for (int i = 0; i < ${CAST * 2}; i++) { float l = lid[i / 2]; if (l > 0.01) { m = max(m, closing(eyes[i], eyeTurn[i], eyeTop[i], l)); e = max(e, lash(eyes[i], eyeTurn[i], eyeTop[i], l)); } }
      c = mix(c, tex(shut), m); c.rgb = mix(c.rgb, vec3(0.17, 0.11, 0.11) * c.a, e * 0.7);
    }
    if (talks > 0.0) for (int i = 0; i < ${CAST}; i++) if (talk[i] > 0.0) {
      float l = talk[i], g = area(mouths[i], mouthTurn[i], 0.8);
      if (flow.x > 0.0) c = mix(c, lip(open_, mouths[i], mouthTurn[i], vec2(mix(1.2, 1.0, l), mix(flow.x, 1.0, l)), flow.yz), g * smoothstep(0.06, 0.12, l));
      else if (flow.x < 0.0) c = mix(c, tex(open_), g * smoothstep(0.1, 0.3, l));
      else c = mix(c, mix(lip(half_, mouths[i], mouthTurn[i], vec2(1.0, mix(0.85, 1.1, l / 0.6)), vec2(0.56, 0.62)), lip(open_, mouths[i], mouthTurn[i], vec2(1.0, mix(0.75, 1.0, smoothstep(0.55, 0.95, l))), vec2(0.56, 0.62)), smoothstep(0.53, 0.59, l)), g * smoothstep(0.1, 0.19, l));
    }
    o = vec4(c.rgb * tone, c.a);
  }`;
  // 各表情的头部姿态：转头、点头、歪头（弧度）
  const HEAD = {
    shy: [-0.55, 0.5, -0.03], surprise: [0, -0.5, 0], sad: [-0.3, 0.7, -0.02], tease: [0.4, -0.15, 0.03], laugh: [0.1, -0.35, 0.025], tender: [0.15, 0.3, 0.02], serious: [0, 0.1, 0], closed: [0, 0.35, 0.01],
    pout: [-0.6, 0.1, -0.025], sulk: [-0.5, 0.15, -0.03], jito: [0.25, 0.25, 0.02], dizzy: [0, 0.2, 0], dot: [0, -0.1, 0], bliss: [0.1, -0.25, 0.03], proud: [0.4, -0.55, 0.025], panic: [0, 0.15, 0], teary: [-0.15, 0.45, -0.02],
  };
  const NO_BLINK = 'closed laugh surprise dizzy dot bliss panic', NO_TALK = 'laugh dizzy dot bliss panic';
  // 说话时嘴最多张多大。ROUND 里的表情不能咧着嘴说话，改用“惊讶”那张的小圆嘴
  const ROUND = { serious: 0.85, sad: 0.7, teary: 0.75, jito: 0.5, surprise: 1, pout: 0.5, sulk: 0.5 }, WIDE = { shy: 0.48, tender: 0.75, tease: 0.85, normal: 0.9 };
  // 同一个表情每个人画得不一样，例外写在立绘参数的 look 里。blink: 会眨的眼睛，眨单眼时只写睁着的那只；talk: 说话时嘴张多大，0 是不动；rest: 本来就张着嘴的表情，说话时和哪张的嘴轮流
  const lookOf = (R, e = '-') => ({ blink: NO_BLINK.includes(e) ? [] : [0, 1], talk: NO_TALK.includes(e) ? 0 : ROUND[e] || WIDE[e] || 1, ...(R.look || {})[e] });

  let gl, cv, prog, U = {}, vbo, count, failed = false, view = [1280, 720, 1];
  const textures = new Map(), states = {};
  function init() {
    cv = document.createElement('canvas'); cv.width = view[0] * view[2]; cv.height = view[1] * view[2];
    gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) { failed = true; return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['view', 'from', 'face', 'shut', 'half_', 'open_', 'k', 'lids', 'talks', 'flow', 'sharp', 'eyes', 'mouths', 'eyeTurn', 'eyeTop', 'mouthTurn', 'lid', 'talk', 'size', 'px', 'tone']) U[n] = gl.getUniformLocation(prog, n);
    ['from', 'face', 'shut', 'half_', 'open_'].forEach((n, i) => gl.uniform1i(U[n], i));
    const idx = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, b, c, b, d, c); } count = idx.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const p = gl.getAttribLocation(prog, 'pos'), u = gl.getAttribLocation(prog, 'uv'); gl.enableVertexAttribArray(p); gl.enableVertexAttribArray(u); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 16, 8);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
  }
  /** 画布的逻辑尺寸与像素倍率；窗口变化时由 scenes.js 调用 */
  function resize(w, h, q) { view = [w, h, q]; if (cv) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); } }
  // 贴图占显存，只保留最近用过的若干张。三个人同时在场最多用到 15 张，手机上留 16 张
  const KEEP = window.matchMedia && matchMedia('(pointer: coarse)').matches ? 16 : 24;
  function texture(im) {
    if (textures.has(im)) { const x = textures.get(im); textures.delete(im); textures.set(im, x); return x; }
    if (textures.size >= KEEP) { const [old, x] = textures.entries().next().value; gl.deleteTexture(x); textures.delete(old); }
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(im, x); return x;
  }

  // 网格线的位置。CG 的最外圈放到画面以外，那里取到的是边缘像素，头发动起来时四边不会露空
  const line = (i, n, size, scene) => (scene && i === 0 ? -SPILL : scene && i === n ? size + SPILL : i / n * size);
  // 离镜头多近：背景 0，人物 1，R.fore 里的前景（伸过来的手、手帕、围巾）更近，[中心x, 中心y, 半宽, 半高]
  function depth(R, x, y, r) {
    const F = R.face, [nx, ny] = R.neck, body = 1 - smooth(0.8, 1.3, Math.hypot((x - nx) / (F.rx * 2.3), (y - ny - F.ry * 1.1) / (F.ry * 1.25)));
    return Math.max(1 - smooth(1.15, 1.75, r), body) + (R.fore || []).reduce((m, f) => Math.max(m, 1 - smooth(0.5, 1.15, Math.hypot((x - f[0]) / f[2], (y - f[1]) / f[3]))), 0) * 1.3;
  }
  // 每个顶点受哪些部件影响，只在载入时算一次。CG（R.scene）里人物和背景在同一张画上，影响范围收在人物附近
  function weights(R, w, h) {
    const V = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) V.push(weigh(R, line(i, NX, w, R.scene), line(j, NY, h, R.scene))); return V;
  }
  function weigh(R, x, y) {
    const F = R.face, tall = R.waist - R.neck[1], B = R.body || [R.neck[0], R.neck[1] + tall * 0.45, F.rx * 1.7, tall * 0.8], ex = (x - F.cx) / F.rx, ey = (y - F.cy) / F.ry, r = Math.hypot(ex, ey);
    const nearHead = R.scene ? 1 - smooth(1.05, 1.9, r) : 1, nearBody = R.scene ? 1 - smooth(0.75, 1.3, Math.hypot((x - B[0]) / B[2], (y - B[1]) / B[3])) : 1, reach = F.ry * 0.3;
    const swing = R.swing.map(s => { // 沿根部到末端逐渐变软
      const dx = s.tip[0] - s.root[0], dy = s.tip[1] - s.root[1], L2 = dx * dx + dy * dy, u = ((x - s.root[0]) * dx + (y - s.root[1]) * dy) / L2, cu = clamp(u, 0, 1);
      const d = Math.hypot(x - s.root[0] - dx * cu, y - s.root[1] - dy * cu) / s.width; return u <= 0 ? 0 : Math.pow(cu, 1.6) * Math.exp(-d * d);
    });
    return { near: R.scene ? depth(R, x, y, r) : 0, head: (1 - smooth(R.neck[1] - reach, R.neck[1] + reach, y)) * nearHead, depth: Math.sqrt(Math.max(0, 1 - r * r)), chest: smooth(R.neck[1] - 10, R.neck[1] + tall * 0.29, y) * (1 - smooth(R.neck[1] + tall * 0.58, R.waist, y)) * nearBody, swing };
  }

  function step(S, R, P, t) {
    let dt = t - S.t; S.t = t; if (dt < 0 || dt > 0.25) dt = 0.016;
    const pose = HEAD[P.expr] || [0, 0, 0], look = lookOf(R, P.expr), talk = P.talk ? 1 : 0, n = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1) * 0.4, M = R.motion || {}, m = k => (M[k] === undefined ? 1 : M[k]);
    S.talk += (talk - S.talk) * (1 - Math.exp(-dt * 6)); t *= m('speed');
    const goal = { yaw: pose[0] + (n(0.5, 0.4) * 0.35 + S.talk * n(1.9, 2) * 0.22) * m('yaw') + (P.turn || 0) * 0.6, nod: pose[1] + (n(0.62, 1.7) * 0.3 + S.talk * n(2.7, 0.5) * 0.4) * m('nod'), roll: pose[2] + (n(0.41, 3) * 0.014 + S.talk * n(1.4, 1) * 0.008) * m('roll') + clamp(P.tilt || 0, -0.1, 0.1) * 0.5, lean: n(0.33, 5) * 0.0035 * m('roll') + (P.tilt || 0) * 0.55 };
    if (P.expr === 'dizzy') { goal.yaw += Math.sin(t * 2.6) * 0.7; goal.roll += Math.sin(t * 2.6 + 1) * 0.045; } if (P.expr === 'panic') goal.yaw += Math.sin(t * 9) * 0.3;
    // 掉帧或快放时一帧的时间很长，拆成小步再算，弹簧才不会越弹越远、把画面扯碎
    const N = Math.max(1, Math.ceil(dt / 0.008)), h = dt / N;
    for (const key in goal) { const s = S[key]; for (let j = 0; j < N; j++) { s.v += ((goal[key] - s.x) * 60 - s.v * 14) * h; s.x += s.v * h; } }
    S.phase += dt * m('speed') * (1.45 + S.talk * 0.35) * (1 + 0.12 * n(0.13, 7)); const cyc = S.phase / (Math.PI * 2) % 1; // 吸气占四成，呼气占六成
    S.breath = (cyc < 0.4 ? -Math.cos(cyc / 0.4 * Math.PI) : Math.cos((cyc - 0.4) / 0.6 * Math.PI)) * m('breath');
    const soft = (s, target) => { for (let j = 0; j < N; j++) { s.v = clamp(s.v + ((target - s.x) * 70 - s.v * 11) * h, -60, 60); s.x = clamp(s.x + s.v * h, -3, 3); } };
    soft(S.torso, S.nod.v * 0.35 + S.talk * n(3.1, 2) * 0.9); soft(S.twist, S.yaw.x * 1.4 - S.lean.v * 60);
    // 弹簧：根部被头或身体带动，末端因惯性滞后，再叠加微风；越长的部分反应越慢，接近极限时逐渐变硬
    R.swing.forEach((s, i) => {
      const q = S.swing[i], drive = s.on === 'body' ? -S.lean.v * 520 : -(S.yaw.v * 13 + S.roll.v * 330 + S.lean.v * 420), wind = (P.wind || 0) * 22 * (s.wind || 1) + n(0.9, i * 1.3) * (s.idle || 1.2), lag = Math.hypot(s.tip[0] - s.root[0], s.tip[1] - s.root[1]) / (R.face.rx * 12), lim = s.max * 1.5;
      q.d = (q.d || 0) + (drive - (q.d || 0)) * (1 - Math.exp(-dt / lag)); const goal = lim * Math.tanh((q.d * (s.gain || 1) + wind) / lim);
      for (let j = 0; j < N; j++) { const a = (goal - q.x) * s.stiff - q.v * s.damp; q.v += a * h; q.x += q.v * h; } q.o = s.max * Math.tanh(q.x / s.max);
    });
    // 口型：有语音时跟随音量（P.mouth，0 到 1），没有时约每秒开合一次，停下时合拢
    const slow = clamp(Math.sin(t * 7.2) * 0.6 + Math.sin(t * 4.3 + 1) * 0.45 + 0.12, 0, 0.85), level = typeof P.mouth === 'number' ? P.mouth : slow, want = P.talk ? (look.rest ? 1 - level : level) * look.talk : 0;
    S.mouth += (want - S.mouth) * (1 - Math.exp(-dt * 11));
  }

  const droop = s => (s < 0.7 ? 0.32 * smooth(0, 0.7, s) : 0.32 + 0.68 * smooth(0.7, 1, s));
  const oval = r => (r ? (r.length === 5 ? r : [r[0] + r[2] / 2, r[1] + r[3] / 2, r[2] / 2, r[3] / 2, 0]) : [0, 0, 0, 0, 0]);
  const zero = () => ({ x: 0, v: 0 }), actor = (R, w, h, t) => ({ t, talk: 0, mouth: 0, phase: (R.seed || 0) * 2, yaw: zero(), nod: zero(), roll: zero(), lean: zero(), torso: zero(), twist: zero(), swing: R.swing.map(zero), V: weights(R, w, h) });
  /** imgs: { face, shut, half, open, round }，都是同尺寸的图，round 是小圆嘴，可以没有。place: 画布上的 { x, y, u }，即原图左上角位置与缩放。P.speaker: 多人画面里正在说话的角色；P.tone: 环境光的颜色 */
  function render(id, R, imgs, P, t, place) {
    if (failed) return null; if (!gl) { try { init(); } catch (e) { console.warn('动作系统无法启动，改用普通立绘', e); failed = true; } if (failed) return null; }
    const big = imgs.face.naturalWidth / (R.size || imgs.face.naturalWidth), w = imgs.face.naturalWidth / big, h = imgs.face.naturalHeight / big, cast = R.cast ? R.cast.map(r => ({ swing: [], scene: R.scene, ...r })) : [R];
    const S = states[id] = states[id] || { cast: cast.map(r => actor(r, w, h, t)), data: new Float32Array((NX + 1) * (NY + 1) * 4), face: imgs.face, from: imgs.face, at: -9 };
    if (S.face !== imgs.face) { S.from = S.face; S.face = imgs.face; S.at = t; }
    // P.shut：眼皮先慢慢沉下来，再一下合上；睁开时反过来，稍快
    // 换到本来就闭着眼的图时先不睁开，等换回睁眼的图再睁
    const dt = t - (S.now === undefined ? t + 1 : S.now), hold = P.shut || (S.shut > 0 && imgs.shut === imgs.face); S.now = t; S.shut = dt < 0 ? +!!P.shut : clamp(S.shut + (hold ? Math.min(dt, 0.1) / 0.6 : -Math.min(dt, 0.1) / 0.4), 0, 1);
    const D = S.data; for (let j = 0, n = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const x = line(i, NX, w, R.scene), y = line(j, NY, h, R.scene); D[n++] = x; D[n++] = y; D[n++] = x / w; D[n++] = y / h; }
    S.w = w; S.h = h; S.place = place;
    cast.forEach((r, k) => { const A = S.cast[k]; step(A, r, r.who ? { ...P, talk: P.speaker === r.who ? 1 : 0 } : P, t); bend(A, r, D, w, h); });
    // 推镜头时近处长得更快、晃动时近处移得更多，一张画也有前后层次。P.dolly 是 { x, y, k, sx, sy }：视线中心、推近程度、镜头晃动
    if (P.dolly && R.scene) { const { x, y, k, sx, sy } = P.dolly; for (let n = 0, i = 0; n < D.length; n += 4, i++) { let d = 0; for (const A of S.cast) d = Math.max(d, A.V[i].near); D[n] += ((D[n] - x) * k + sx) * d; D[n + 1] += ((D[n + 1] - y) * k + sy) * d; } }
    for (let n = 0; n < D.length; n += 4) { D[n] = place.x + D[n] * place.u; D[n + 1] = place.y + D[n + 1] * place.u; }
    gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
    const round = ROUND[P.expr] && imgs.round, list = [S.from, S.face, imgs.shut, round || imgs.half, round || imgs.open]; gl.activeTexture(gl.TEXTURE7); list.forEach(texture); list.forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture(im)); });
    const pad = (a, n) => Object.assign(new Float32Array(n), a), mouths = cast.map(r => oval(r.mouth)), { blink } = lookOf(R, P.expr), still = imgs.shut === imgs.face || !blink.length;
    const sw = t - S.at, swap = S.from === S.face || imgs.shut === imgs.face || S.from === imgs.shut || sw < 0 || sw > 0.32 ? 0 : sw < 0.06 ? sw / 0.06 : sw < 0.15 ? 1 : (1 - (sw - 0.15) / 0.17) ** 2; // 换表情时顺势眨一下
    const eyes = cast.flatMap(r => [0, 1].map(i => oval(swap || blink.includes(i) ? (r.eyes || [])[i] : null)));
    // 睫毛线在眼皮落到三成多时开始看得见，这时要正好在睁眼的睫毛上；半眯的眼睛睫毛低，R.lid 写着每个表情的上睫毛离眼睛中心多远
    const tops = eyes.map((e, i) => { const top = R.lid && (R.lid[P.expr] || R.lid.normal)[i]; return top === undefined ? -1.3 * e[3] : (top - 0.131 * e[3]) / 0.625; });
    const lid = cast.map(r => (r.eyes ? Math.max(swap, still ? 0 : 1 - Art.blinkAt(t, r.seed || 0.8), droop(S.shut)) : 0)), talk = cast.map((r, i) => (r.mouth ? S.cast[i].mouth : 0));
    gl.uniform2f(U.view, view[0], view[1]); gl.uniform1f(U.k, smooth(0, 0.25, t - S.at)); gl.uniform1f(U.sharp, clamp((place.u * view[2] / big - 0.95) * 1.5, 0, 0.9)); gl.uniform2f(U.size, w, h); gl.uniform2f(U.px, imgs.face.naturalWidth, imgs.face.naturalHeight);
    gl.uniform3fv(U.tone, P.tone || [1, 1, 1]); gl.uniform1f(U.lids, Math.max(...lid)); gl.uniform1fv(U.lid, pad(lid, CAST)); gl.uniform1f(U.talks, Math.max(...talk)); gl.uniform3fv(U.flow, round ? [P.expr === 'surprise' ? 0.75 : 0.3, 0.42, 1.2] : [imgs.half === imgs.open ? -1 : 0, 0, 0]); gl.uniform1fv(U.talk, pad(talk, CAST));
    gl.uniform4fv(U.eyes, pad(eyes.flatMap(e => e.slice(0, 4)), CAST * 8)); gl.uniform1fv(U.eyeTurn, pad(eyes.map(e => e[4]), CAST * 2)); gl.uniform1fv(U.eyeTop, pad(tops, CAST * 2)); gl.uniform4fv(U.mouths, pad(mouths.flatMap(m => m.slice(0, 4)), CAST * 4)); gl.uniform1fv(U.mouthTurn, pad(mouths.map(m => m[4]), CAST));
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); return cv;
  }
  // 按一个人的动作移动网格顶点；D 每个顶点四个数，前两个是原图坐标
  function bend(S, R, D, w, h) {
    const cr = Math.cos(S.roll.x), sr = Math.sin(S.roll.x), cl = R.scene ? 1 : Math.cos(S.lean.x), sl = R.scene ? 0 : Math.sin(S.lean.x), [nx, ny] = R.neck, K = R.face.rx / 185; let n = 0;
    for (const p of S.V) {
      let x = D[n], y = D[n + 1];
      p.swing.forEach((k, i) => { if (k > 0.002) { const s = R.swing[i], q = S.swing[i].o * k; x += q; y -= Math.abs(q) * 0.12 * (s.lift || 1); } });
      // 上身作为整体随呼吸、说话和转身轻微起伏，幅度按穿着衣服的真人
      y -= (S.breath * 2.6 * (p.chest + p.head * 0.8) + S.torso.x * p.chest) * K; x += (x - nx) * 0.0045 * S.breath * p.chest + S.twist.x * p.chest * K;
      if (p.head > 0) { // 头：先按脸的弧度错位产生转头感，再绕脖子转动
        x += S.yaw.x * (5 + 9 * p.depth) * p.head * K; y += S.nod.x * (2.5 + 6 * p.depth) * p.head * K;
        const dx = x - nx, dy = y - ny; x += (dx * cr - dy * sr - dx) * p.head; y += (dx * sr + dy * cr - dy) * p.head;
      }
      const bx = x - w / 2, by = y - h; D[n] = w / 2 + bx * cl - by * sl; D[n + 1] = h + bx * sl + by * cl; n += 4;
    }
  }
  /** 原图上的一点现在画在屏幕的哪里，给贴在脸上的效果用；这个人还没画过时返回 null */
  function at(id, R, x, y) {
    const S = states[id]; if (!S) return null;
    const D = [x, y]; bend({ ...S.cast[0], V: [weigh(R, x, y)] }, R, D, S.w, S.h); return [S.place.x + D[0] * S.place.u, S.place.y + D[1] * S.place.u];
  }
  window.Rig = { render, at, resize, reset() { for (const k in states) delete states[k]; } };
})();
