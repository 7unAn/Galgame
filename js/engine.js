/* 游戏主程序：剧情推进、存读档、鉴赏和界面。 */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), { W, H, CG } = Scenes, KEY = GAME.key, CHAPTERS = GAME.chapters || [], ENDINGS = GAME.endings;
  const book = Script.parse(GAME.story), { ops, labels, nodes, errors } = book; if (errors.length) console.error(errors.join('\n'));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(KEY + k); } catch (e) { /* 浏览器禁用了本地存储 */ } },
  };
  const byName = {}; for (const id of GAME.chars) byName[Art.CHARS[id].name] = id; book.names = byName;
  const conf = Object.assign({ text: 40, auto: 1800, bgm: 0.6, se: 0.7, voice: 0.9, skipAll: false }, store.get('conf', {}));
  const prog = Object.assign({ cg: {}, end: {}, ch: {}, read: {} }, store.get('prog', {}));
  const saveProg = () => store.set('prog', prog);
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }, EDITION = hash(GAME.story.replace(/^@node .*\n/gm, '')); // 剧本版本，存档用；流程图的标记不算剧情

  let mode = 'title', S = null, line = null, waiting = null, auto = false, skip = false, ctrl = false, busy = false, runId = 0, log = [], back = null, autoAt = 0, hold = false; // back：跳转之前的进度；hold：读档或跳转后，画面要用的图还没到，先不画

  // ---------- 画面 ----------
  const screen = $('#view'), ctx = screen.getContext('2d'), prev = document.createElement('canvas');
  // Q：画布像素倍率。按屏幕真实像素绘制，画得太慢时自动降低
  let Q = 0, cap = 2.5; const pace = { t: 0, n: 0 };
  function quality(q) { q = Math.max(1, Math.min(cap, q)); if (Math.abs(q - Q) < 0.04) return; Q = q; for (const cv of [screen, prev]) { cv.width = Math.round(W * Q); cv.height = Math.round(H * Q); } fadeT = 1; Scenes.setQuality(Q); }
  let now = 0, last = 0, bgT = 0, cgT = 0, fadeT = 1, viewer = null;
  // 推镜头：弹簧跟着目标走，起步和停下都柔和，大约 d 秒到位。scene 是 { cg: [编号, 差分], shot, t }
  const lens = { p: null, v: null, d: 5, id: '', beat: 0, snap: false, cut: false }; // snap：下一帧直接到位；cut：换成了另一个构图，从新画面里稍远的地方开始推
  function aim(dt, scene) {
    const [id, vi] = scene.cg, s = scene.shot, base = Scenes.baseLens(id, scene.t); if (lens.id !== id) { lens.id = id; lens.p = null; }
    if (!s && !lens.p) return undefined;
    const goal = (s && Scenes.focus(id, vi, s.at, s.z)) || base; if (!lens.p) { lens.p = base.slice(); lens.v = base.map(() => 0); lens.beat = 0; }
    if (lens.cut && s) { lens.p = Scenes.focus(id, vi, s.at, 1 + (s.z - 1) * 0.8) || goal.slice(); lens.v.fill(0); } lens.cut = false;
    if (skipping() || lens.snap) { lens.p = goal.slice(); lens.v.fill(0); lens.snap = false; }
    const w = 4.7 / lens.d, n = Math.max(1, Math.ceil(dt * 60)), h = dt / n; for (let k = 0; k < n; k++) for (let i = 0; i < 5; i++) { lens.v[i] += (w * w * (goal[i] - lens.p[i]) - 2 * w * lens.v[i]) * h; lens.p[i] += lens.v[i] * h; }
    if (!s && Math.abs(lens.p[2] - base[2]) < 0.003 && Math.abs(lens.p[0] - base[0]) < 0.6) { lens.p = null; return undefined; }
    const z = lens.p[2], k = Math.max(0, Math.min(1, ((z - 1.12) / 0.6 + Scenes.snug(id, vi)) * Math.min(1, (z - 1) / 0.12))); let pulse = 0;
    if (s && s.beat && k > 0.3) { const T = 1.12 - 0.3 * k; lens.beat += dt / T; if (lens.beat >= 1) { lens.beat %= 1; if (mode === 'play' || viewer) Sound.se('heart'); } const u = lens.beat * T; pulse = Math.exp(-(((u - 0.05) / 0.07) ** 2)) + 0.6 * Math.exp(-(((u - 0.32) / 0.08) ** 2)); }
    return { lens: lens.p, k, pulse };
  }
  function transition() { if (skipping()) { fadeT = 1; return; } prev.getContext('2d').drawImage(screen, 0, 0); fadeT = 0; }
  function paint(ts) {
    requestAnimationFrame(paint);
    const dt = Math.min(0.1, (ts - last) / 1000 || 0); last = ts; now += dt; fadeT += dt / 0.7;
    pace.t += dt; if (++pace.n && pace.t > 3) { if (pace.n / pace.t < 24 && Q > 1) { cap = Math.max(1, Q * 0.75); fit(); } pace.t = pace.n = 0; }
    ctx.setTransform(Q, 0, 0, Q, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#05070c'; ctx.fillRect(0, 0, W, H);
    if (viewer) {
      if (viewer.playing) { viewer.t += dt * viewer.speed; viewer.cam += dt * viewer.speed; }
      const z = viewer.zoom, mx = W / 2 * (1 - 1 / z), my = H / 2 * (1 - 1 / z); viewer.x = Math.max(-mx, Math.min(mx, viewer.x)); viewer.y = Math.max(-my, Math.min(my, viewer.y));
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2 + viewer.x, -H / 2 + viewer.y);
      if (viewer.char) { const bg = GAME.actors[viewer.char][viewer.bg]; Scenes.drawBG(ctx, bg, viewer.t, true); Scenes.drawSprite(ctx, viewer.char, { expr: viewer.v, outfit: viewer.wear, talk: viewer.talk || Sound.Voice.busy() ? 1 : 0 }, viewer.t, W / 2, bg, 1); } else Scenes.drawCG(ctx, viewer.id, viewer.v, viewer.t, viewer.cam, undefined, aim(viewer.playing ? dt * viewer.speed : 0, { cg: [viewer.id, viewer.v], shot: viewer.near ? { at: 'face', z: Scenes.snug(viewer.id, viewer.v) ? 1.48 : 1.8, beat: true } : null, t: viewer.cam }));
      ctx.restore();
    } else if (mode === 'title') {
      GAME.title(ctx, now);
    } else if (S && !hold) {
      const speaking = line && (line.shown < line.full.length || Sound.Voice.busy()) ? byName[line.who] : null; bgT += dt; cgT += dt;
      if (S.cg) Scenes.drawCG(ctx, S.cg[0], S.cg[1], now, cgT, speaking || null, aim(dt, { cg: S.cg, shot: S.shot, t: cgT }), S.shut);
      else {
        Scenes.drawBG(ctx, S.bg, now, S.snow); let close = 0; for (const ch of S.chars) { ch.n = (ch.n || 0) + ((S.near === ch.id ? 1 : 0) - (ch.n || 0)) * (1 - Math.exp(-dt * (skipping() ? 40 : 2.6))); close = Math.max(close, ch.n); } Scenes.drawNear(ctx, S.bg, close, now);
        // 说话的人画在最前面，其他人稍微压暗；换位置时滑过去
        for (const ch of [...S.chars].sort((a, b) => (a.id === speaking) - (b.id === speaking))) {
          ch.a = Math.min(1, (ch.a || 0) + dt * 3.5); ch.at = ch.at === undefined ? ch.x : ch.at + (ch.x - ch.at) * (1 - Math.exp(-dt * 7)); const quiet = S.chars.length > 1 && speaking && S.chars.some(o => o.id === speaking) && speaking !== ch.id ? 1 : 0; ch.dim = (ch.dim || 0) + (quiet - (ch.dim || 0)) * (1 - Math.exp(-dt * 8));
          Scenes.drawSprite(ctx, ch.id, { expr: ch.expr, pose: (GAME.poses[ch.id] || {})[ch.expr], outfit: (S.wear || {})[ch.id], talk: speaking === ch.id ? 1 : 0, turn: (W / 2 - ch.at) / 1100, dim: ch.dim }, now, ch.at + (W / 2 - ch.at) * ch.n, S.bg, ch.a * (1 - Math.max(0, close - ch.n)), ch.n);
        }
        Scenes.drawNear(ctx, S.bg, close, now, true);
      }
    }
    if (fadeT < 1) { ctx.globalAlpha = 1 - Scenes.ease(fadeT); ctx.drawImage(prev, 0, 0, W, H); ctx.globalAlpha = 1; }
    if (mode === 'play') tick(dt, ts);
  }

  // ---------- 剧情 ----------
  const skipping = () => (skip || ctrl) && mode === 'play' && $('#panel').hidden && (conf.skipAll || !line || line.wasRead);
  const sleep = ms => new Promise(r => setTimeout(r, skipping() ? 30 : ms));
  // 画面怎么变写在 Script 里，这里补上转场、声音和演出
  const EFFECTS = {
    bg(a) { if (S.bg !== a[0] || S.cg) transition(); },
    cg([id, v = 0]) {
      const same = S.cg && S.cg[0] === id; if (id === 'off' || !same || !Scenes.twin(id, S.cg[1], v)) transition();
      if (id === 'off') return; if (!same) cgT = 0; else if (!Scenes.twin(id, S.cg[1], v)) lens.cut = true; (prog.cg[id] = prog.cg[id] || {})[v] = 1; saveProg();
    },
    snow() { transition(); },
    cam(a) { lens.snap = false; lens.d = Number((a[0] === 'off' ? a[1] : a[2]) || 4); },
    show(a) { const old = S.chars.find(c => c.id === a[0]); react(old && old.expr, a[1]); },
    hide() { if (S.chars.length) transition(); },
    bgm(a) { Sound.play(a[0]); }, se(a) { if (!skipping()) Sound.se(a[0]); },
    async fade() { hush(); const b = $('#black'); b.style.transition = 'opacity .8s'; b.style.opacity = 1; await sleep(1300); b.style.opacity = 0; },
    async title(a, rest) { hush(); const [x, y] = rest.split('|'); $('#card b').textContent = x; $('#card span').textContent = y || ''; $('#card').classList.add('on'); await sleep(2300); $('#card').classList.remove('on'); await sleep(400); },
    async ending(a) {
      hush(); const e = ENDINGS[a[0]]; prog.end[a[0]] = 1; saveProg(); store.del('auto'); skip = auto = false; bar();
      $('#card b').textContent = `「${e.name}」`; $('#card span').textContent = `${e.who} · 结局 ${Object.keys(prog.end).length} / ${Object.keys(ENDINGS).length}`; $('#card').classList.add('on');
      await new Promise(r => setTimeout(r, 4200)); $('#card').classList.remove('on'); return 'stop';
    },
  };
  const hush = () => { $('#play').classList.add('acting'); $('#name').textContent = $('#text').textContent = ''; $('#mark').className = ''; }; // 黑幕、章节卡和结局时收起对话框
  // 后载入的图片包还没到时，先等这一段要用的；等太久就不等了，用拼出来的画面接着演
  const clothed = (id, s = S) => { const w = (s.wear || {})[id], n = w && w + '-normal'; return (n && Later.miss(id, n)) || (n && ((window.ART_PACK || {})[id] || {})[n] ? null : Later.miss(id, 'normal')); };
  const staged = (s = S) => [Later.miss('bg', s.bg), ...s.chars.map(ch => clothed(ch.id, s))]; // 不在 CG 里时，画面上的背景和立绘
  const NEEDS = {
    bg: ([id]) => [Later.miss('bg', id)], show: ([id]) => [clothed(id)], wear: ([id, set]) => (set === 'default' ? [] : [Later.miss(id, set + '-normal')]),
    cg: ([id, v = 0]) => (id === 'off' ? staged() : [Later.miss('cg', `${id}-${v}`)]),
  };
  const lacks = o => (window.Later && NEEDS[o.op] ? NEEDS[o.op](o.args).filter(Boolean) : []);
  const loading = on => { const tip = $('#wait'); if (tip) tip.hidden = !on; }; // 《雨停之前》的页面没有这条提示
  async function wait(files, token) { hush(); loading(true); await Promise.all(files.map(Later.need)); if (token === runId) loading(false); }
  async function run() {
    const token = ++runId; busy = true; line = null; waiting = null; $('#choices').replaceChildren(); $('#mark').className = ''; loading(false); if (window.Roam) Roam.close();
    const late = !window.Later ? [] : (S.cg ? [Later.miss('cg', S.cg.join('-'))] : staged()).filter(Boolean); hold = late.length > 0; if (hold) { await wait(late, token); if (token !== runId) return; hold = false; }
    while (token === runId) {
      const o = ops[S.pc]; if (!o) return toTitle();
      const part = CHAPTERS.find(c => labels[c[0]] === S.pc); if (part && !prog.ch[part[0]]) { prog.ch[part[0]] = 1; saveProg(); }
      const miss = lacks(o); if (miss.length) { await wait(miss, token); if (token !== runId) return; }
      // 自由线：地图、地点、小游戏由 js/roam.js 接管，玩家做完以后再接着演
      if (window.Roam && Roam.takes(o)) { waiting = o; busy = false; skip = false; bar(); $('#play').classList.remove('acting'); store.set('auto', snapshot()); Roam.open(o, S, (r, note) => { if (waiting !== o) return; Sound.se('click'); if (note) log.push(['', note, 1, -1]); if (r.at || r.to === 'free_hub') transition(); Roam.settle(book, S, o, r); if (r.at) Sound.play(S.bgm); run(); }); return; }
      if (o.op === 'say') { say(o); busy = false; return; }
      if (o.op === 'choice') { choose(o); busy = false; return; }
      S.pc++; const acting = EFFECTS[o.op] && EFFECTS[o.op](o.args, o.rest); Script.apply(book, S, o);
      if (acting && (await acting) === 'stop') { if (token === runId) toTitle(); return; }
    }
  }
  const steps = () => S.trail.filter(x => x[0] === '!').length; // 走到这一句时选过几次。自由线里同一句会读到好几遍，跳回时靠它认出是哪一遍
  const snapshot = () => JSON.parse(JSON.stringify({ S, log, text: line ? line.full : '', time: Date.now(), edition: EDITION }));
  const voices = {}; for (const o of ops) if (o.ja) voices[o.who + o.text] = GAME.voiceBase + byName[o.who] + '/' + Script.voiceId(byName[o.who], o.ja) + '.mp3';
  // env.js 里登记了配好音的台词；没登记的句子不去读取，方便分批配音
  const voiceOf = (who, text) => { const v = voices[who + text], E = window.VOICE_ENV; return v && (!E || E[v.split('/').pop().slice(0, -4)]) && !(window.Later && Later.voiceWait(v)) ? v : null; };
  // 提前解码接下来几句要用的图片，载入接下来两句语音
  function ahead() {
    const keys = [], P = window.ART_PACK || {}, wear = { ...S.wear }, sprite = (id, name) => keys.push(`${id}/${(P[id] || {})[wear[id] + '-normal'] ? wear[id] + '-' : ''}${name}`);
    for (const o of ops.slice(S.pc, S.pc + 14)) {
      if (o.op === 'say' && o.expr) sprite(byName[o.who], o.expr);
      else if (o.op === 'show') sprite(o.args[0], o.args[1] || 'normal');
      else if (o.op === 'wear') { wear[o.args[0]] = o.args[1]; for (const n of ['closed', 'smile']) sprite(o.args[0], n); }
      else if (o.op === 'bg') keys.push('bg/' + o.args[0]);
      else if (o.op === 'cg') for (const s of ['', '-closed']) keys.push(`cg/${o.args[0]}-${o.args[1] || 0}${s}`);
    }
    Scenes.warm([...new Set(keys)].filter(k => { const [g, n] = k.split('/'); return P[g] && P[g][n]; }));
    if (window.Later) { const end = ops.findIndex((o, i) => i >= S.pc && o.op === 'ending'); const next = ops.slice(S.pc, Math.min(end, S.pc + 60)); Later.soon(next.flatMap(lacks)); Later.speak(next.map(o => o.ja && voices[o.who + o.text])); } // 接下来要用的图片包和语音包先载
    if (window.VOICE_ENV) Sound.Voice.prepare(ops.slice(S.pc + 1, S.pc + 9).filter(o => o.op === 'say').map(o => voiceOf(o.who, o.text)).filter(Boolean).slice(0, 2));
  }
  // 换成夸张表情时配一个小音效
  const REACT = { surprise: 'pop', dot: 'pop', panic: 'flurry', pout: 'huff', sulk: 'huff', jito: 'drip', dizzy: 'dizzy', proud: 'twinkle', bliss: 'twinkle' };
  function react(from, to) { if (from !== to && REACT[to] && !skipping()) Sound.se(REACT[to]); }
  function say(o) {
    $('#play').classList.remove('acting');
    ahead();
    const v = voiceOf(o.who, o.text); if (v && !skipping()) Sound.Voice.play(v); else Sound.Voice.stop();
    const id = byName[o.who], ch = S.chars.find(c => c.id === id); if (ch && o.expr) react(ch.expr, o.expr); Script.apply(book, S, o);
    const h = hash(o.who + o.text); line = { who: o.who, full: o.text, shown: 0, acc: 0, wasRead: !!prog.read[h], h };
    $('#name').textContent = o.who; $('#name').style.color = (GAME.colors || {})[id] || ''; $('#text').textContent = ''; log.push([o.who, o.text, 0, S.pc, steps()]); if (log.length > 300) log.shift(); store.set('auto', snapshot());
  }
  function finish() { line.shown = line.full.length; $('#text').textContent = line.full; $('#mark').className = 'on'; if (!prog.read[line.h]) { prog.read[line.h] = 1; saveProg(); } autoAt = conf.auto + line.full.length * 55; }
  function choose(o) {
    $('#play').classList.remove('acting');
    const lastLog = log[log.length - 1]; if (lastLog) { $('#name').textContent = lastLog[2] ? '' : lastLog[0]; $('#text').textContent = lastLog[1]; }
    waiting = o; skip = false; bar(); store.set('auto', snapshot());
    $('#choices').replaceChildren(...o.list.map(c => { const b = document.createElement('button'); b.textContent = c.text; b.onclick = e => { e.stopPropagation(); if (waiting !== o) return; Sound.se('click'); log.push(['', c.text, 1, S.pc, steps()]); Script.take(book, S, c); run(); }; return b; }));
  }
  function advance() {
    if (mode === 'play' && $('#play').classList.contains('clean')) return $('#play').classList.remove('clean'); // 先恢复界面，有选项时也一样
    if (busy || waiting || !line || mode !== 'play') return;
    if (line.shown < line.full.length) finish(); else { S.pc++; run(); }
  }
  let skipAcc = 0;
  function tick(dt) {
    if (busy || waiting || !line || !$('#panel').hidden) return;
    if (skipping()) { skipAcc += dt; if (skipAcc > 0.05) { skipAcc = 0; if (line.shown < line.full.length) finish(); S.pc++; run(); } return; }
    if (skip && !line.wasRead) { skip = false; bar(); toast('已到未读内容，停止快进'); }
    if (line.shown < line.full.length) { line.acc += dt * conf.text; const n = Math.min(line.full.length, Math.floor(line.acc)); if (n > line.shown) { line.shown = n; $('#text').textContent = line.full.slice(0, n); if (n === line.full.length) finish(); } }
    else if (auto && !Sound.Voice.busy() && !$('#play').classList.contains('clean')) { autoAt -= dt * 1000; if (autoAt <= 0) advance(); }
  }

  // ---------- 流程 ----------
  function enter() { mode = 'play'; viewer = null; $('#title').hidden = true; $('#viewer').hidden = true; $('#play').hidden = false; $('#play').classList.remove('clean', 'acting'); $('#name').textContent = $('#text').textContent = ''; closePanel(); $('#card').classList.remove('on'); $('#black').style.opacity = 0; }
  // 换到另一处画面接着演：镜头和走近的立绘直接到位
  function land(state, lines) { S = state; log = lines; auto = skip = false; bar(); enter(); cgT = 99; lens.snap = !!S.shot; for (const ch of S.chars) { ch.a = 1; ch.n = S.near === ch.id ? 1 : 0; } Sound.play(S.bgm); run(); }
  // 从第 pc 条开始读。接下来马上会换画面或音乐时，先不放前一段的
  function begin(pc, trail, lines = []) {
    const s = Script.trace(book, pc, trail), soon = ops.slice(pc, ops.findIndex((o, i) => i >= pc && o.op === 'say')).map(o => o.op);
    if (soon.includes('bg') || soon.includes('cg')) Object.assign(s, { bg: 'black', cg: null, shot: null, near: null, chars: s.vars.at ? s.chars : [] }); /* 自由线里她已经站在那个地点了 */ if (soon.includes('bgm')) s.bgm = null;
    land(s, lines); cgT = 0;
  }
  // 从标题重新开始或跳到某一段时，「继续游戏」会被新的进度盖掉，先把原来的留一份，读档里可以找回来
  function stash() { const d = S ? null : store.get('auto', null); if (tuck(d)) toast('原来的进度留在「读取存档」的第一格'); }
  // 最多留 6 份，新的在前。同一次阅读里更早的一份并进新的；满了就去掉读得最少的，免得随手点几下把读了很久的挤掉
  const kept = () => [].concat(store.get('kept', null) || []);
  function tuck(d) {
    if (!d || !d.log || d.log.length <= 3) return false;
    const list = kept().filter(x => !(x.log.length <= d.log.length && x.log.every((e, i) => e[1] === d.log[i][1])));
    if (list.length > 5) { const n = Math.min(...list.map(x => x.log.length)); list.splice(list.map(x => x.log.length).lastIndexOf(n), 1); }
    return store.set('kept', [d, ...list]);
  }
  function start(label) { stash(); back = null; begin(labels[label]); }
  // 跳回回顾里的第 i 句，或者重新做那次选择。画面按剧本推演到当时；跳之前的进度留一份，可以再回来
  function rewind(i) { const s = Script.trace(book, log[i][3], S.trail, log[i][4]); if (!s) return toast('剧本改过，这一句跳不回去了'); back = snapshot(); transition(); land(s, log.slice(0, i)); toast(UNDO); }
  const UNDO = '已跳回，在回顾的最下面可以回到刚才的进度';
  // 剧本改过以后，旧存档里的行号会对不上，改按台词原文找回最近的位置；找不到时返回 -1
  function locate(d) {
    if (d.edition === EDITION) return d.S.pc;
    // 正好停在改过的那一句上时，往前找最近的、没有改过的一句
    const past = d.log.filter(e => !e[2]).map(e => e[1]).slice(-12).reverse(); if (d.text && past[0] !== d.text) past.unshift(d.text);
    for (const text of past) { const spots = ops.map((o, i) => i).filter(i => ops[i].op === 'say' && ops[i].text === text); if (spots.length) return spots.reduce((a, b) => (Math.abs(b - d.S.pc) < Math.abs(a - d.S.pc) ? b : a)); }
    return -1;
  }
  // 回顾里每一句在剧本里的位置：旧存档没有记，剧本改过的会对不上，都按原文从后往前重新找
  function align(lines, pc) {
    const is = (e, o) => !!o && (e[2] ? o.op === 'choice' && o.list.some(c => c.text === e[1]) : o.op === 'say' && o.who === e[0] && o.text === e[1]);
    // 自由线会在剧本里来回跳，记过行号的先按后一句挪动了多少去找最近的一处；没有行号的旧存档才一路往前找
    let moved = 0;
    for (let i = lines.length - 1; i >= 0; i--) {
      const e = lines[i], was = e[3];
      if (!is(e, ops[was])) {
        let k = pc; while (k >= 0 && !is(e, ops[k])) k--;
        if (was >= 0) k = ops.reduce((a, o, j) => (is(e, o) && (a < 0 || Math.abs(j - was - moved) < Math.abs(a - was - moved)) ? j : a), -1);
        e[3] = k;
      }
      if (e[3] >= 0) { if (was >= 0) moved = e[3] - was; pc = e[3] - 1; }
    }
    return lines;
  }
  function restore(d) {
    if (!d) return; const pc = locate(d); if (pc < 0) return toast('剧本更新过，这个存档对不上了，请从标题画面选一段继续');
    const { S: s, log: lines } = JSON.parse(JSON.stringify(d)); s.pc = pc; if (d.edition !== EDITION && ops[pc].op === 'say') while (lines.length > 1 && lines[lines.length - 1][1] !== ops[pc].text) lines.pop(); align(lines, pc); if (!s.trail) s.trail = lines.filter(e => e[2] && e[3] >= 0).map(e => ops[e[3]].list.find(c => c.text === e[1]).to);
    if (ops[pc] && ops[pc].op === 'say') lines.pop(); back = null; fadeT = 1;
    // 主线改过以后，存档里记的日期、背景和服装可能是旧剧本的，按现在的剧本重新推演一遍。自由线里同一段可以在不同的日子读到，仍用存档里记的
    const now = d.edition !== EDITION && !(pc >= labels.free_start) && Script.trace(book, pc, s.trail); land(now || s, lines);
  }
  function toTitle() { Sound.Voice.stop(); runId++; busy = false; line = null; waiting = null; S = null; auto = skip = false; bar(); mode = 'title'; $('#play').hidden = true; loading(false); $('#card').classList.remove('on'); $('#black').style.opacity = 0; if (window.Roam) Roam.close(); $('#title').hidden = false; closePanel(); Sound.play(GAME.titleBgm); refreshTitle(); }
  function refreshTitle() { $('#title [data-act=continue]').disabled = !store.get('auto', null); }
  function bar() { $('#bar [data-act=auto]').classList.toggle('on', auto); $('#bar [data-act=skip]').classList.toggle('on', skip); }
  let toastTimer; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 1700); }

  // ---------- 面板 ----------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let cancelFlow;
  function panel(title, ...nodes) { cancelFlow?.(); $('#panel').classList.remove('wide'); $('#panel h2').textContent = title; $('#body').replaceChildren(...nodes); $('#panel').hidden = false; $('#body').scrollTop = 0; }
  function closePanel() { cancelFlow?.(); $('#panel').hidden = true; }
  function tile(title, sub, onclick, disabled) { const b = el('button', 'tile'), d = el('div', '', title); if (sub) d.append(el('small', '', sub)); b.append(d); b.disabled = !!disabled; b.onclick = onclick; return b; }
  let armed = null; // 覆盖与删除都需要再点一次确认
  function confirmTwice(key, msg, fn) { if (armed === key) { armed = null; fn(); } else { armed = key; toast(msg); setTimeout(() => { if (armed === key) armed = null; }, 2500); } }
  function slots(saving) {
    const g = el('div', 'grid'), line = d => (d.text || (d.log && d.log.length ? d.log[d.log.length - 1][1] : '')).slice(0, 34); // 停在选项或地图上时没有台词，用最近的一句
    const old = saving ? [] : kept();
    for (let i = -old.length; i < 13; i++) {
      const k = i + old.length, key = i < 0 ? 'kept' + k : i ? 'slot' + i : 'quick', d = i < 0 ? old[k] : store.get(key, null), box = el('div', 'slot'), name = i < 0 ? (k ? `更早的进度 ${k}` : '上一次的进度') : i ? `存档 ${i}` : '快速存档';
      const b = tile(d ? `${name} · ${d.S.title}` : `${name} · 空`, d ? `${new Date(d.time).toLocaleString('zh-CN')}\n${line(d)}` : '', () => {
        if (!saving) return restore(d); const put = () => { toast(store.set(key, snapshot()) ? '已存档' : '存档失败：浏览器禁止了本地存储'); slots(true); };
        d ? confirmTwice(key, '再点一次以覆盖', put) : put();
      }, !saving && !d);
      box.append(b); if (d) { const x = el('button', 'del', '删除'); x.onclick = () => confirmTwice('del' + key, '再点一次以删除', () => { if (i < 0) store.set('kept', old.filter((_, j) => j !== k)); else store.del(key); slots(saving); }); box.append(x); } g.append(box);
    }
    panel(saving ? '存档' : '读档', g);
  }
  // 还没在剧情里见过的，也可以直接全部打开；停在原来的滚动位置
  function opener(redraw, fn) { const b = el('button', 'unlock', '全部解锁'); b.onclick = () => { fn(); saveProg(); const y = $('#body').scrollTop; redraw(); $('#body').scrollTop = y; }; return b; }
  function gallery() {
    const g = el('div', 'grid'), ids = [...Object.keys(CG).filter(k => CG[k].custom), ...GAME.cgs], head = el('p', 'keys', '剧情 CG');
    if (GAME.cgs.some(id => Object.keys(prog.cg[id] || {}).length < CG[id].variants.length)) head.append(opener(gallery, () => { for (const id of GAME.cgs) prog.cg[id] = Object.fromEntries(CG[id].variants.map((_, i) => [i, 1])); }));
    for (const id of ids) {
      const o = CG[id], got = o.unlocked ? o.variants.map((_, i) => i) : Object.keys(prog.cg[id] || {}).map(Number).sort((a, b) => a - b), open = got.length > 0;
      const b = tile(open ? o.title : '未解锁', open ? `差分 ${got.length} / ${o.variants.length}` : '在剧情中见过后解锁', () => view(id, got), !open), cv = el('canvas'); cv.width = 384; cv.height = 216; const c = cv.getContext('2d');
      if (open && !o.custom) { c.scale(0.3, 0.3); Scenes.drawCG(c, id, got[0], 1); } else { c.fillStyle = '#1b2a47'; c.fillRect(0, 0, 384, 216); if (open) { c.fillStyle = '#ffc67d'; c.font = '20px sans-serif'; c.textAlign = 'center'; c.fillText('自定义素材', 192, 114); } }
      b.prepend(cv); g.append(b);
    }
    const cast = el('div', 'grid'); for (const id in GAME.actors || {}) { const b = tile(Art.CHARS[id].name, `${Object.keys(FACES).length} 种表情，可以${wardrobe(id).length > 1 ? '换衣服、' : ''}换背景`, () => meet(id)), cv = el('canvas'), c = cv.getContext('2d'); cv.width = 384; cv.height = 216; c.scale(0.3, 0.3); Scenes.drawBG(c, GAME.actors[id][0], 1); Scenes.drawSprite(c, id, { expr: 'smile' }, 1, W / 2, GAME.actors[id][0], 1); b.prepend(cv); cast.append(b); }
    const n = el('p', 'keys', '结局'), e = el('div', 'grid'); for (const id in ENDINGS) { const x = ENDINGS[id]; e.append(tile(prog.end[id] ? `「${x.name}」` : '尚未达成', prog.end[id] ? x.who : `提示：${x.hint}`, null, true)); }
    panel('CG 鉴赏', ...(cast.children.length ? [el('p', 'keys', '人物表情'), cast] : []), head, g, n, e);
  }
  // 表情的显示名称，人物鉴赏用
  const FACES = { normal: '平常', smile: '微笑', tender: '温柔', laugh: '大笑', shy: '害羞', tease: '调侃', serious: '认真', surprise: '惊讶', sad: '难过', closed: '闭眼', pout: '鼓脸', sulk: '闹别扭', jito: '半眯眼', dizzy: '转圈眼', dot: '豆豆眼', bliss: '幸福', proud: '得意', panic: '慌张', teary: '泪汪汪' };
  const wardrobe = id => ['', ...((GAME.wears || {})[id] || []).filter(w => ((window.ART_PACK || {})[id] || {})[w + '-normal'])]; // 可以换的服装，第一套是平时穿的
  const lit = (act, on) => { const b = $(`#viewer [data-act=${act}]`); if (b) b.classList.toggle('on', on); };
  // list 返回可以切换的差分：[[值, 名称], ...]
  function show(what, title, list) {
    viewer = { v: list(what)[0][0], t: 0, cam: 0, playing: true, speed: 1, zoom: 1, x: 0, y: 0, ...what }; Object.assign(CustomCG.ctl, { playing: true, speed: 1 });
    $('#vtitle').textContent = title; $('#vspeed').value = 1; $('#vspeedv').textContent = '1×'; $('#vzoom').value = 1; $('#viewer [data-act=vplay]').textContent = '暂停'; $('#viewer').classList.toggle('actor', !!viewer.char); $('#viewer').classList.toggle('dress', !!viewer.char && wardrobe(viewer.char).length > 1); lit('vtalk', false); lit('vnear', false); lens.id = '';
    const draw = viewer.draw = () => {
      const items = list(viewer); if (!items.some(([k]) => k === viewer.v)) viewer.v = items[0][0];
      $('#vvars').replaceChildren(...items.map(([k, name]) => { const b = el('button', k === viewer.v ? 'on' : '', name); b.onclick = () => { if (viewer.char) react(viewer.v, k); else transition(); viewer.v = k; draw(); }; return b; }));
    };
    draw(); lab();
    closePanel(); $('#title').hidden = true; $('#viewer').hidden = false; $('#viewer').classList.remove('clean', 'rows');
    const bar = $('#viewer .vbar'); if (bar.scrollWidth > bar.clientWidth) $('#viewer').classList.add('rows'); // 差分多得一行放不下时分成两行，免得把「返回」挤出画面
  }
  // 声线试听：assets/voice/lab/env.js 登记过样音的人物，画面上方多一排按钮，点了就由立绘说出来
  function lab() {
    const box = $('#vlab'), sub = $('#vsub'); if (!box) return;
    const sets = (window.VOICE_LAB || {})[viewer.char] || []; box.hidden = !sets.length; sub.textContent = '';
    box.replaceChildren(el('b', '', '声线试听'), ...sets.flatMap(s => [el('span', '', s.name), ...s.lines.map((l, i) => {
      const b = el('button', '', `第 ${i + 1} 句`);
      b.onclick = () => { for (const x of box.querySelectorAll('button')) x.classList.toggle('on', x === b); viewer.v = l.expr; viewer.draw(); Sound.Voice.play(`${GAME.voiceBase}lab/${l.id}.mp3`); sub.replaceChildren(l.text, el('small', '', l.ja)); };
      return b;
    })]));
  }
  const view = (id, got) => show({ id }, CG[id].title, () => got.map(i => [i, CG[id].variants[i].name || `差分 ${i + 1}`]));
  const meet = id => show({ char: id, bg: 0, wear: '', talk: false }, Art.CHARS[id].name, v => Object.entries(FACES).filter(([k]) => !v.wear || window.ART_PACK[id][v.wear + '-' + k]));
  function chapters() { const g = el('div', 'grid'); for (const [id, name] of CHAPTERS) { const ok = prog.ch[id]; g.append(tile(ok ? name : '未到达', '', () => start(id), !ok)); } const head = el('p', 'keys', '从哪里开始读'); if (CHAPTERS.some(([id]) => !prog.ch[id])) head.append(opener(chapters, () => { for (const [id] of CHAPTERS) prog.ch[id] = 1; })); panel('章节选择', head, g); }
  // ---------- 流程图 ----------
  // 每条线从 GAME.routes 里写的标签开始，到下一条线之前结束；每一格从剧本里的 @node 开始，到下一格之前结束
  const ROUTES = (GAME.routes || []).map(([name, label, id, free], i, all) => ({ name, id, free, from: labels[label], to: all[i + 1] ? labels[all[i + 1][1]] : ops.length }));
  const routeAt = pc => ROUTES.find(r => pc >= r.from && pc < r.to), nodeAt = pc => NODES.filter(n => n.pc <= pc).pop();
  const NODES = nodes.map((n, i) => {
    const route = routeAt(n.pc), to = Math.min(route.to, nodes[i + 1] ? nodes[i + 1].pc : ops.length), mine = ops.slice(n.pc, to), end = mine.find(o => o.op === 'ending');
    const ask = mine.find(o => o.op === 'choice' && o.list.some(c => routeAt(labels[c.to]) !== route)); if (ask) route.ask = n.pc; // 会走到别的线上去的选择
    return { ...n, route, to, ask, end: end && ENDINGS[end.args[0]], endId: end && end.args[0], say: n.pc + mine.findIndex(o => o.op === 'say') };
  });
  const met = n => prog.flow || prog.read[hash(ops[n.say].who + ops[n.say].text)], thumbs = {};
  // 一段剧情的代表画面：有 CG 就用第一张 CG，没有就用立绘出场的那一刻
  function sight(n) {
    const s = Script.trace(book, n.pc), mine = ops.slice(n.pc, n.to), cg = mine.some(o => o.op === 'cg' && o.args[0] !== 'off');
    for (const o of mine) { Script.apply(book, s, o); if (o.op === 'say' && (cg ? s.cg : (n.route.free && !mine.some(x => x.op === 'show')) || s.chars.some(ch => !n.route.id || ch.id === n.route.id))) break; } return s;
  }
  const sketch = (w, h) => { const cv = el('canvas'); cv.width = w; cv.height = h; return cv; };
  const copy = (cv, from) => { const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; if (from) c.drawImage(from, 0, 0, cv.width, cv.height); };
  // 从某一段的开头读。这一次读过的就按读过的路线回去，没读过的从这条线的选项推演过来
  function visit(n, route) {
    const i = S ? log.findIndex(e => e[3] === n.say) : -1, keep = S && snapshot(), trail = i < 0 ? Object.keys(labels).filter(l => routeAt(labels[l]) === route && (!route.free || met(nodeAt(labels[l])))) : S.trail;
    if (S) { tuck(keep); transition(); } else stash(); begin(n.pc, trail, i < 0 ? [] : log.slice(0, i)); back = keep; if (back) toast(UNDO);
  }
  // 自由线的地图和闲聊不属于哪一段，算在最后读过的那一段里
  function current(pc, trail) { const n = nodeAt(pc); return !n || !n.route.free ? n : trail.map(l => NODES.find(x => x.pc === labels[l])).filter(Boolean).pop() || n; }
  function flow() {
    const save = S ? { S } : store.get('auto', null), here = !save ? -1 : S ? S.pc : locate(save), trail = (save && save.S.trail) || [], now = here < 0 ? null : current(here, trail);
    // 这一次走过的路：现在这条线读到这里为止，前面的线读到离开它的那个选择为止
    const walked = n => !!now && (n.route === now.route ? n.pc <= here : n.pc <= n.route.ask && now.pc > n.pc && (n.route === ROUTES[0] || trail.some(l => routeAt(labels[l]) === n.route)));
    const box = el('div', 'flow'), about = el('div', 'about'), tree = el('div', 'tree');
    // 同一段的卡片和详情共用一次绘制。只保留最新的详情，重试等候时让其他段先画。
    const jobs = new Map(), retry = [300, 900, 2700], controller = new AbortController(), later = window.Later;
    const live = () => !controller.signal.aborted && !$('#panel').hidden && box.isConnected;
    // 等待后台图片包（CG、背景、立绘）时不轮询，也不消耗绘制次数。全部结束后允许用拼图回退。
    function ready(job) {
      if (!job || job.timer != null) return false;
      const { scene } = job, cg = scene?.cg; if (!scene || !later?.watch || later.done()) return true;
      return cg ? !!window.ART_PACK?.cg?.[cg.join('-')] : !staged(scene).some(Boolean);
    }
    let selected, preview, drawing = false;
    async function draw() {
      if (drawing) return;
      drawing = true;
      try {
        while (live()) {
          let job = jobs.get(selected);
          if (!ready(job)) job = [...jobs.values()].find(ready);
          if (!job) break;
          const { n, cards } = job;
          let from, ok = false;
          try {
            if (!job.scene) job.scene = sight(n);
            if (!ready(job)) continue;
            from = sketch(640, 360);
            const c = from.getContext('2d'); c.scale(0.5, 0.5);
            ok = await Scenes.freeze(c, job.scene, controller.signal);
          } catch (e) { if (live()) console.warn('流程图绘制失败', n.name, e); }
          if (!live()) return;
          if (!ok && job.attempt < retry.length) {
            job.timer = setTimeout(() => { job.timer = null; draw(); }, retry[job.attempt++]);
            continue;
          }
          jobs.delete(n.pc);
          if (!ok) continue;
          thumbs[n.pc] = from;
          for (const cv of cards) copy(cv, from);
          if (selected === n.pc) copy(preview, from);
        }
      } finally { drawing = false; }
    }
    const detail = (n, route) => {
      const open = met(n), cv = sketch(600, 338), go = el('button', 'go', n === now ? '回到这一段的开头' : '从这里开始读'), when = sight(n).title; go.disabled = !open; go.onclick = () => visit(n, route);
      about.replaceChildren(cv, el('small', '', `${n.route.name}　${when}`), el('h3', '', n.name), el('p', '', open ? n.note : '还没读到这里，读过以后会出现画面和简介。'));
      selected = open ? n.pc : null; preview = cv;
      if (open && thumbs[n.pc]) copy(cv, thumbs[n.pc]);
      draw();
      if (open && n.ask) about.append(el('small', '', '这里的选择会决定走哪条线'), ...n.ask.list.map(c => { const r = routeAt(labels[c.to]), p = el('p', 'way', c.text); p.append(el('em', '', r === n.route ? '继续' + r.name : r.id ? '进入' + r.name : `通往「${nodeAt(labels[c.to]).name}」`)); return p; }));
      if (n.end) about.append(el('small', '', '结局'), el('p', 'way', prog.end[n.endId] || prog.flow ? `「${n.end.name}」` : n.end.hint)); about.append(go);
      if (back) { const b = el('button', 'go plain', '回到跳转前的进度'); b.onclick = () => restore(back); about.append(b); }
    };
    const card = (n, route = n.route, cls = '') => {
      const b = el('button', `node ${cls}`), open = met(n), cv = sketch(150, 84), on = walked(n) && (n.route === route || trail.some(l => routeAt(labels[l]) === route)); b.append(cv, el('span', '', n.name)); if (n.ask) b.append(el('i', '', '◆'));
      b.classList.toggle('shut', !open); b.classList.toggle('walked', on); if (n === now && on) b.classList.add('now');
      if (open && thumbs[n.pc]) copy(cv, thumbs[n.pc]);
      else if (open) {
        if (!jobs.has(n.pc)) jobs.set(n.pc, { n, cards: [], attempt: 0 });
        jobs.get(n.pc).cards.push(cv);
      }
      b.onclick = () => { for (const x of tree.querySelectorAll('.on')) x.classList.remove('on'); b.classList.add('on'); detail(n, route); }; return b;
    };
    const [trunk, ...rest] = ROUTES, lanes = rest.filter(r => r.id), of = r => NODES.filter(n => n.route === r), stem = el('div', 'trunk'), forks = el('div', 'lanes'), note = el('p', 'legend', '◆ 会走到不同结局的选择'), fork = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); if (!prog.flow) note.append(opener(flow, () => { prog.flow = 1; }));
    stem.append(...of(trunk).map(n => card(n)), note);
    forks.append(...lanes.map(r => {
      const d = el('div', 'lane'), end = of(r).find(n => n.end), h = el('h4', '', r.name); d.style.setProperty('--c', (GAME.colors || {})[r.id] || ''); d.classList.toggle('walked', of(r).some(walked)); d.append(h);
      for (const n of of(r)) { d.append(card(n)); if (n.ask) for (const c of n.ask.list) { const far = nodeAt(labels[c.to]); if (far.route !== r) d.append(card(far, r, 'side')); } }
      const got = prog.end[end.endId]; d.append(el('div', got ? 'node end got' : 'node end', got || prog.flow ? `结局「${end.end.name}」` : '结局')); return d;
    }));
    // 自由线不分先后：大家一起的几段放在上面，三个人各一列。版式写在 GAME.routes 的第四项里
    const extra = ROUTES.filter(r => r.free).flatMap(r => {
      const put = label => {
        const n = NODES.find(x => x.pc === labels[label]), b = card(n, r), got = n.end && prog.end[n.endId]; b.classList.toggle('walked', !!now && now.route === r && trail.includes(label)); b.classList.toggle('now', n === now);
        return n.end ? [b, el('div', got ? 'node end got' : 'node end', got || prog.flow ? `结局「${n.end.name}」` : '结局')] : [b];
      };
      const head = el('h4', 'freehead', r.name), all = el('div', 'lanes free'), each = el('div', 'lanes free'); head.append(el('small', '', '自由行动，先后由你决定')); all.append(...r.free.all.flatMap(put));
      each.append(...r.free.each.map(([name, id, list]) => { const d = el('div', 'lane'); d.style.setProperty('--c', (GAME.colors || {})[id] || ''); d.append(el('h4', '', name), ...list.flatMap(put)); return d; })); return [head, all, each];
    });
    // 从共通线的最后一格分出去的线，走过的那条最后画，盖在上面
    const gone = r => of(r).some(walked); fork.setAttribute('viewBox', '0 0 856 26'); fork.innerHTML = lanes.map((r, i) => [gone(r), i]).sort((a, b) => a[0] - b[0]).map(([on, i]) => `<path${on ? ' class="walked"' : ''} d="M${(of(trunk).length - 1) * 292 + 36} 0V13H${i * 292 + 36}V26"/>`).join('');
    tree.append(stem, fork, forks, ...extra); box.append(tree, about); panel('流程', box); $('#panel').classList.add('wide'); if (now && now.route.free) $('#body').scrollTop = extra[0].offsetTop - tree.offsetTop;
    const st = el('small'), b = el('b', '', now ? now.route.name : ''); if (now) { b.style.color = (GAME.colors || {})[now.route.id] || ''; st.append(S ? '现在在 ' : '上次读到 ', b, `　${now.name}`); } else st.textContent = '还没开始读'; $('#panel h2').append(st);
    later?.watch?.(draw, controller.signal);
    cancelFlow = () => {
      controller.abort();
      for (const job of jobs.values()) clearTimeout(job.timer);
      jobs.clear(); cancelFlow = null;
    };
    (tree.querySelector('.now') || tree.querySelector('.node')).click();
  }
  function config() {
    const range = (name, key, min, max, step, show) => { const r = el('label', 'row', ''), i = el('input'), v = el('span', '', show(conf[key])); Object.assign(i, { type: 'range', min, max, step }); i.value = conf[key]; i.oninput = () => { conf[key] = Number(i.value); v.textContent = show(conf[key]); store.set('conf', conf); Sound.setVol({ bgm: conf.bgm, se: conf.se, voice: conf.voice }); }; r.append(el('span', '', name), i, v); return r; };
    const pct = v => Math.round(v * 100) + '%', r = el('label', 'row'), i = el('input'); i.type = 'checkbox'; i.checked = conf.skipAll; i.onchange = () => { conf.skipAll = i.checked; store.set('conf', conf); }; r.append(el('span', '', '快进未读内容'), i);
    const hd = el('label', 'row'), hi = el('input'); hi.type = 'checkbox'; hi.checked = conf.hd !== false; hi.onchange = () => { conf.hd = hi.checked; cap = 2.5; store.set('conf', conf); fit(); }; hd.append(el('span', '', '高清画面'), hi);
    const f = el('button', 'tile'); f.style.minHeight = 0; f.append(el('div', '', '切换全屏')); f.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('浏览器不允许全屏')); };
    panel('设置', range('文字速度', 'text', 15, 120, 5, v => v + ' 字/秒'), range('自动播放间隔', 'auto', 500, 4000, 100, v => (v / 1000).toFixed(1) + ' 秒'), range('音乐音量', 'bgm', 0, 1, 0.05, pct), range('音效音量', 'se', 0, 1, 0.05, pct), ...(GAME.voiceBase && ops.some(o => o.ja && voiceOf(o.who, o.text)) ? [range('语音音量', 'voice', 0, 1, 0.05, pct)] : []), r, hd, f,
      el('p', 'keys', `空格 / 回车 / 点击：继续　Ctrl：按住快进　A：自动　H / 右键：隐藏界面　L：回顾　${NODES.length ? 'F：流程　' : ''}Esc：返回`));
  }
  function showLog() {
    const button = (name, fn) => { const b = el('button', '', name); b.onclick = fn; return b; };
    const row = (who, text, cls, ...buttons) => { const r = el('div', 'log'), side = el('div', 'side'); side.append(...buttons); r.append(el('b', '', who), el('span', cls, text), side); return r; };
    const rows = log.map(([w, t, pick, pc], i) => {
      const v = voiceOf(w, t), list = v ? [button('重听', () => Sound.Voice.play(v))] : []; if (pc >= 0 && pc !== S.pc) list.push(button(pick ? '重新选' : '跳回这句', () => rewind(i)));
      return row(pick ? '选择' : w, t, pick ? 'pick' : '', ...list);
    });
    if (back) rows.push(row('跳回之前', back.text || back.log[back.log.length - 1][1], 'pick', button('回到刚才', () => restore(back))));
    panel('回顾', ...rows); $('#body').scrollTop = 1e6;
  }

  const ACT = {
    new: () => start('start'), roam: () => start('free_start'), continue: () => restore(store.get('auto', null)), load: () => slots(false), save: () => { if (busy) return toast('演出结束后再存档'); slots(true); }, chapters, flow, gallery, config, close: closePanel, log: showLog,
    qsave() { if (busy) return toast('演出结束后再存档'); toast(store.set('quick', snapshot()) ? '已快速存档' : '存档失败：浏览器禁止了本地存储'); },
    qload() { const d = store.get('quick', null); d ? restore(d) : toast('还没有快速存档'); },
    auto() { auto = !auto; skip = false; bar(); }, skip() { skip = !skip; auto = false; bar(); }, turn() { conf.turned = !conf.turned; store.set('conf', conf); fit(); }, hide() { $('#play').classList.add('clean'); }, title() { confirmTwice('title', '再点一次返回标题（进度已自动保存）', toTitle); },
    vplay() { viewer.playing = !viewer.playing; CustomCG.ctl.playing = viewer.playing; $('#viewer [data-act=vplay]').textContent = viewer.playing ? '暂停' : '播放'; }, vcam() { viewer.cam = 0; viewer.near = false; lens.id = ''; lit('vnear', false); }, vnear() { viewer.near = !viewer.near; lens.d = viewer.near ? 6 : 3; lit('vnear', viewer.near); }, vtalk() { viewer.talk = !viewer.talk; lit('vtalk', viewer.talk); }, vbg() { transition(); viewer.bg = (viewer.bg + 1) % GAME.actors[viewer.char].length; },
    vwear() { const w = wardrobe(viewer.char); transition(); viewer.wear = w[(w.indexOf(viewer.wear) + 1) % w.length]; viewer.draw(); }, vhide() { $('#viewer').classList.add('clean'); },
    vback() { Sound.Voice.stop(); viewer = null; Object.assign(CustomCG.ctl, { playing: true, speed: 1 }); $('#viewer').hidden = true; $('#title').hidden = false; gallery(); },
  };
  document.addEventListener('click', e => { Sound.init(); const b = e.target.closest('[data-act]'); if (b && !b.disabled) { Sound.se('click'); b.blur(); ACT[b.dataset.act](); } });
  $('#play').addEventListener('click', e => { if (!e.target.closest('button')) advance(); });
  $('#stage').addEventListener('contextmenu', e => { e.preventDefault(); if (viewer) $('#viewer').classList.toggle('clean'); else if (!$('#panel').hidden) closePanel(); else if (mode === 'play') $('#play').classList.toggle('clean'); });
  $('#stage').addEventListener('wheel', e => { if (viewer) { viewer.zoom = Math.max(1, Math.min(2.5, viewer.zoom - e.deltaY * 0.001)); $('#vzoom').value = viewer.zoom; } else if (mode === 'play' && $('#panel').hidden && e.deltaY < 0) showLog(); }, { passive: true });
  $('#vspeed').oninput = e => { viewer.speed = CustomCG.ctl.speed = Number(e.target.value); $('#vspeedv').textContent = viewer.speed + '×'; };
  $('#vzoom').oninput = e => { viewer.zoom = Number(e.target.value); };
  let scale = 1, turned = false, drag = null;
  $('#viewer').addEventListener('pointerdown', e => { if (!e.target.closest('.vbar')) drag = [e.clientX, e.clientY, 0]; });
  window.addEventListener('pointermove', e => { if (!drag || !viewer) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; viewer.x += (turned ? dy : dx) / scale / viewer.zoom; viewer.y += (turned ? -dx : dy) / scale / viewer.zoom; drag = [e.clientX, e.clientY, drag[2] + Math.abs(dx) + Math.abs(dy)]; });
  window.addEventListener('pointerup', () => { if (drag && drag[2] < 6) $('#viewer').classList.remove('clean'); drag = null; });
  window.addEventListener('keydown', e => {
    if (e.key === 'Control') ctrl = true; if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === 'Escape') { if (!$('#panel').hidden) closePanel(); else if (viewer) ACT.vback(); return; }
    if (mode !== 'play' || !$('#panel').hidden || e.target.closest('button, input')) return;
    const k = e.key.toLowerCase(); if (k === ' ' || k === 'enter') { e.preventDefault(); Sound.init(); advance(); } else if (k === 'a') ACT.auto(); else if (k === 'h') $('#play').classList.toggle('clean'); else if (k === 'l') showLog(); else if (k === 'f' && NODES.length) flow();
  });
  window.addEventListener('keyup', e => { if (e.key === 'Control') ctrl = false; }); window.addEventListener('blur', () => { ctrl = false; });
  // 竖着拿手机时可以把整个画面转 90 度；画面显示得小的时候，文字放大一些
  function fit() {
    const { clientWidth: w, clientHeight: h } = document.documentElement, upright = w < 760 && h > w; turned = !!conf.turned && upright; scale = turned ? Math.min(h / W, w / H) : Math.min(w / W, h / H);
    quality(conf.hd === false ? 1 : scale * (window.devicePixelRatio || 1)); $('#stage').style.transform = `${turned ? 'rotate(90deg) ' : ''}scale(${scale}) translate(-50%, -50%)`; document.body.classList.toggle('upright', upright); document.body.classList.toggle('turned', turned); document.body.classList.toggle('small', scale < 0.62);
  }
  window.addEventListener('resize', fit); fit();
  Sound.setVol({ bgm: conf.bgm, se: conf.se, voice: conf.voice }); Sound.play(GAME.titleBgm); refreshTitle(); if (CustomCG.errors.length) toast(CustomCG.errors[0]);
  // 标题图好了就能开始；流程图和鉴赏要用到背景和立绘，等它们到了再亮
  const light = all => { for (const b of $('#title').querySelectorAll('button')) b.disabled = !all && ['flow', 'gallery'].includes(b.dataset.act); refreshTitle(); const tip = $('#loading'); if (tip && all) tip.remove(); else if (tip) tip.textContent = '可以开始了。其余画面在后台载入，流程和鉴赏稍后会亮。'; };
  Scenes.preload().then(() => { const rest = window.Later && Later.ready; light(!rest); requestAnimationFrame(paint); if (rest) rest.then(() => light(true)); });
})();
