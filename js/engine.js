/* 游戏主程序：剧情推进、存读档、鉴赏和界面。 */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), { W, H, CG } = Scenes, KEY = GAME.key, CHAPTERS = GAME.chapters, ENDINGS = GAME.endings;
  const { ops, labels, errors } = Script.parse(GAME.story); if (errors.length) console.error(errors.join('\n'));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(KEY + k); } catch (e) { /* 浏览器禁用了本地存储 */ } },
  };
  const byName = {}; for (const id of GAME.chars) byName[Art.CHARS[id].name] = id;
  const conf = Object.assign({ text: 40, auto: 1800, bgm: 0.6, se: 0.7, voice: 0.9, skipAll: false }, store.get('conf', {}));
  const prog = Object.assign({ cg: {}, end: {}, ch: {}, read: {} }, store.get('prog', {}));
  const saveProg = () => store.set('prog', prog);
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }, EDITION = hash(GAME.story); // 剧本版本，存档用

  let mode = 'title', S = null, line = null, waiting = null, auto = false, skip = false, ctrl = false, busy = false, runId = 0, log = [], autoAt = 0;
  const fresh = () => ({ pc: 0, wear: {}, bg: 'black', cg: null, chars: [], bgm: null, vars: { lin: 0, gu: 0 }, title: '' });

  // ---------- 画面 ----------
  const screen = $('#view'), ctx = screen.getContext('2d'), prev = document.createElement('canvas');
  // Q：画布像素倍率。按屏幕真实像素绘制，画得太慢时自动降低
  let Q = 0, cap = 2.5; const pace = { t: 0, n: 0 };
  function quality(q) { q = Math.max(1, Math.min(cap, q)); if (Math.abs(q - Q) < 0.04) return; Q = q; for (const cv of [screen, prev]) { cv.width = Math.round(W * Q); cv.height = Math.round(H * Q); } fadeT = 1; Scenes.setQuality(Q); }
  let now = 0, last = 0, bgT = 0, cgT = 0, fadeT = 1, viewer = null;
  // 推镜头：弹簧跟着目标走，起步和停下都柔和，大约 d 秒到位。scene 是 { cg: [编号, 差分], shot, t }
  const lens = { p: null, v: null, d: 5, id: '', beat: 0 };
  function aim(dt, scene) {
    const [id, vi] = scene.cg, s = scene.shot, base = Scenes.baseLens(id, scene.t); if (lens.id !== id) { lens.id = id; lens.p = null; }
    if (!s && !lens.p) return undefined;
    const goal = (s && Scenes.focus(id, vi, s.at, s.z)) || base; if (!lens.p) { lens.p = base.slice(); lens.v = base.map(() => 0); lens.beat = 0; }
    if (skipping()) { lens.p = goal.slice(); lens.v.fill(0); }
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
      if (viewer.char) { const bg = GAME.actors[viewer.char][viewer.bg]; Scenes.drawBG(ctx, bg, viewer.t); Scenes.drawSprite(ctx, viewer.char, { expr: viewer.v, outfit: viewer.wear, talk: viewer.talk || Sound.Voice.busy() ? 1 : 0 }, viewer.t, W / 2, bg, 1); } else Scenes.drawCG(ctx, viewer.id, viewer.v, viewer.t, viewer.cam, undefined, aim(viewer.playing ? dt * viewer.speed : 0, { cg: [viewer.id, viewer.v], shot: viewer.near ? { at: 'face', z: Scenes.snug(viewer.id, viewer.v) ? 1.48 : 1.8, beat: true } : null, t: viewer.cam }));
      ctx.restore();
    } else if (mode === 'title') {
      GAME.title(ctx, now);
    } else if (S) {
      const speaking = line && (line.shown < line.full.length || Sound.Voice.busy()) ? byName[line.who] : null; bgT += dt; cgT += dt;
      if (S.cg) Scenes.drawCG(ctx, S.cg[0], S.cg[1], now, cgT, speaking || null, aim(dt, { cg: S.cg, shot: S.shot, t: cgT }));
      else {
        Scenes.drawBG(ctx, S.bg, now); let close = 0; for (const ch of S.chars) { ch.n = (ch.n || 0) + ((S.near === ch.id ? 1 : 0) - (ch.n || 0)) * (1 - Math.exp(-dt * (skipping() ? 40 : 2.6))); close = Math.max(close, ch.n); } Scenes.drawNear(ctx, S.bg, close, now);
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
  function setCG(id, v) { if (!S.cg || S.cg[0] !== id || !Scenes.twin(id, S.cg[1], v)) transition(); if (!S.cg || S.cg[0] !== id) { cgT = 0; S.shot = null; } S.cg = [id, v]; (prog.cg[id] = prog.cg[id] || {})[v] = 1; saveProg(); }
  const COMMANDS = {
    bg(a) { if (S.bg !== a[0] || S.cg) transition(); S.bg = a[0]; S.cg = S.shot = S.near = null; },
    cg(a) { if (a[0] === 'off') { transition(); S.cg = S.shot = null; } else setCG(a[0], Number(a[1] || 0)); },
    // 推镜头：@cam face 1.8 6 beat 表示 6 秒推到脸上放大 1.8 倍，并带心跳；@cam off 3 拉回
    cam(a) { S.shot = a[0] === 'off' ? null : { at: a[0], z: Number(a[1] || 1.6), beat: a.includes('beat') }; lens.d = Number((a[0] === 'off' ? a[1] : a[2]) || 4); },
    // 立绘走近：@near xu，@near off
    near(a) { S.near = a[0] === 'off' ? null : a[0]; },
    show(a) { const old = S.chars.find(c => c.id === a[0]); react(old && old.expr, a[1]); if (old) { old.expr = a[1]; if (a[2]) old.x = Number(a[2]); } else S.chars.push({ id: a[0], expr: a[1] || 'normal', x: Number(a[2] || 640) }); },
    wear(a) { S.wear = Object.assign({}, S.wear, { [a[0]]: a[1] === 'default' ? undefined : a[1] }); },
    hide(a) { S.near = null; if (S.chars.length) transition(); S.chars = a[0] === 'all' ? [] : S.chars.filter(c => c.id !== a[0]); },
    bgm(a) { S.bgm = a[0]; Sound.play(a[0]); }, se(a) { if (!skipping()) Sound.se(a[0]); },
    jump(a) { go(a[0]); },
    if(a) { const m = a[0].match(Script.COND); if ((S.vars[m[1]] || 0) >= Number(m[2])) go(a[1]); },
    async fade() { const b = $('#black'); b.style.transition = 'opacity .8s'; b.style.opacity = 1; await sleep(1300); b.style.opacity = 0; },
    async title(a, rest) { const [x, y] = rest.split('|'); S.title = x; $('#card b').textContent = x; $('#card span').textContent = y || ''; $('#card').classList.add('on'); await sleep(2300); $('#card').classList.remove('on'); await sleep(400); },
    async ending(a) {
      const e = ENDINGS[a[0]]; prog.end[a[0]] = 1; saveProg(); store.del('auto'); skip = auto = false; bar();
      $('#card b').textContent = `「${e.name}」`; $('#card span').textContent = `${e.who} · 结局 ${Object.keys(prog.end).length} / ${Object.keys(ENDINGS).length}`; $('#card').classList.add('on');
      await new Promise(r => setTimeout(r, 4200)); $('#card').classList.remove('on'); return 'stop';
    },
  };
  function go(label) { S.pc = labels[label]; if (CHAPTERS.some(c => c[0] === label)) { prog.ch[label] = 1; saveProg(); } }
  async function run() {
    const token = ++runId; busy = true; line = null; waiting = null; $('#choices').replaceChildren(); $('#mark').className = '';
    while (token === runId) {
      const o = ops[S.pc]; if (!o) return toTitle();
      if (o.op === 'say') { say(o); busy = false; return; }
      if (o.op === 'choice') { choose(o); busy = false; return; }
      const label = CHAPTERS.find(c => labels[c[0]] === S.pc); if (label && !prog.ch[label[0]]) { prog.ch[label[0]] = 1; saveProg(); }
      S.pc++; const r = COMMANDS[o.op](o.args, o.rest); if (r && r.then && (await r) === 'stop') { if (token === runId) toTitle(); return; }
    }
  }
  const snapshot = () => JSON.parse(JSON.stringify({ S, log: log.slice(-80), text: line ? line.full : '', time: Date.now(), edition: EDITION }));
  const voices = {}; for (const o of ops) if (o.ja) voices[o.who + o.text] = GAME.voiceBase + byName[o.who] + '/' + Script.voiceId(byName[o.who], o.ja) + '.mp3';
  // env.js 里登记了配好音的台词；没登记的句子不去读取，方便分批配音
  const voiceOf = (who, text) => { const v = voices[who + text], E = window.VOICE_ENV; return v && (!E || E[v.split('/').pop().slice(0, -4)]) ? v : null; };
  // 提前解码接下来几句要用的图片，载入接下来两句语音
  function ahead() {
    const keys = [], P = window.ART_PACK || {}, wear = { ...S.wear }, sprite = (id, name) => keys.push(`${id}/${(P[id] || {})[wear[id] + '-normal'] ? wear[id] + '-' : ''}${name}`);
    for (const o of ops.slice(S.pc, S.pc + 14)) {
      if (o.op === 'say' && o.expr) sprite(byName[o.who], o.expr);
      else if (o.op === 'show') sprite(o.args[0], o.args[1] || 'normal');
      else if (o.op === 'wear') { wear[o.args[0]] = o.args[1]; for (const n of ['closed', 'talk1', 'talk2', 'surprise']) sprite(o.args[0], n); }
      else if (o.op === 'bg') keys.push('bg/' + o.args[0]);
      else if (o.op === 'cg') for (const s of ['', '-closed', '-talk']) keys.push(`cg/${o.args[0]}-${o.args[1] || 0}${s}`);
    }
    Scenes.warm([...new Set(keys)].filter(k => { const [g, n] = k.split('/'); return P[g] && P[g][n]; }));
    if (window.VOICE_ENV) Sound.Voice.prepare(ops.slice(S.pc + 1, S.pc + 9).filter(o => o.op === 'say').map(o => voiceOf(o.who, o.text)).filter(Boolean).slice(0, 2));
  }
  // 换成夸张表情时配一个小音效
  const REACT = { surprise: 'pop', dot: 'pop', panic: 'flurry', pout: 'huff', sulk: 'huff', jito: 'drip', dizzy: 'dizzy', proud: 'twinkle', bliss: 'twinkle' };
  function react(from, to) { if (from !== to && REACT[to] && !skipping()) Sound.se(REACT[to]); }
  function say(o) {
    ahead();
    const v = voiceOf(o.who, o.text); if (v && !skipping()) Sound.Voice.play(v); else Sound.Voice.stop();
    const id = byName[o.who], ch = S.chars.find(c => c.id === id); if (ch && o.expr) { react(ch.expr, o.expr); ch.expr = o.expr; }
    const h = hash(o.who + o.text); line = { who: o.who, full: o.text, shown: 0, acc: 0, wasRead: !!prog.read[h], h };
    $('#name').textContent = o.who; $('#name').style.color = (GAME.colors || {})[id] || ''; $('#text').textContent = ''; log.push([o.who, o.text]); if (log.length > 300) log.shift(); store.set('auto', snapshot());
  }
  function finish() { line.shown = line.full.length; $('#text').textContent = line.full; $('#mark').className = 'on'; if (!prog.read[line.h]) { prog.read[line.h] = 1; saveProg(); } autoAt = conf.auto + line.full.length * 55; }
  function choose(o) {
    const lastLog = log[log.length - 1]; if (lastLog) { $('#name').textContent = lastLog[2] ? '' : lastLog[0]; $('#text').textContent = lastLog[1]; }
    waiting = o; skip = false; bar(); store.set('auto', snapshot());
    $('#choices').replaceChildren(...o.list.map(c => { const b = document.createElement('button'); b.textContent = c.text; b.onclick = e => { e.stopPropagation(); if (waiting !== o) return; Sound.se('click'); if (c.key) S.vars[c.key] = (S.vars[c.key] || 0) + c.add; log.push(['', c.text, 1]); go(c.to); run(); }; return b; }));
  }
  function advance() {
    if (busy || waiting || !line || mode !== 'play') return;
    if ($('#play').classList.contains('clean')) return $('#play').classList.remove('clean');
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
  function enter() { mode = 'play'; viewer = null; $('#title').hidden = true; $('#viewer').hidden = true; $('#play').hidden = false; $('#play').classList.remove('clean'); closePanel(); $('#card').classList.remove('on'); $('#black').style.opacity = 0; }
  function start(label) { S = fresh(); log = []; auto = skip = false; bar(); enter(); if (label === 'start') Sound.play(null); else prime(label); go(label); run(); }
  function prime(label) { const p = GAME.primes[label]; if (p) { S.bg = p[0]; S.bgm = p[1]; Sound.play(p[1]); } }
  // 剧本改过以后，旧存档里的行号会对不上，改按台词原文找回最近的位置；找不到时返回 -1
  function locate(d) {
    if (d.edition === EDITION) return d.S.pc;
    const last = d.log[d.log.length - 1], text = d.text || (last && last[1]), spots = ops.map((o, i) => i).filter(i => ops[i].op === 'say' && ops[i].text === text);
    return spots.length ? spots.reduce((a, b) => (Math.abs(b - d.S.pc) < Math.abs(a - d.S.pc) ? b : a)) : -1;
  }
  function restore(d) {
    if (!d) return; const pc = locate(d); if (pc < 0) return toast('剧本更新过，这个存档对不上了，请用章节选择继续');
    S = JSON.parse(JSON.stringify(d.S)); S.pc = pc; log = d.log.slice(); auto = skip = false; bar(); if (ops[S.pc] && ops[S.pc].op === 'say') log.pop(); enter(); fadeT = 1; cgT = 99; Sound.play(S.bgm); run();
  }
  function toTitle() { Sound.Voice.stop(); runId++; busy = false; line = null; waiting = null; S = null; auto = skip = false; bar(); mode = 'title'; $('#play').hidden = true; $('#title').hidden = false; closePanel(); Sound.play(GAME.titleBgm); refreshTitle(); }
  function refreshTitle() { $('#title [data-act=continue]').disabled = !store.get('auto', null); }
  function bar() { $('#bar [data-act=auto]').classList.toggle('on', auto); $('#bar [data-act=skip]').classList.toggle('on', skip); }
  let toastTimer; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 1700); }

  // ---------- 面板 ----------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  function panel(title, ...nodes) { $('#panel h2').textContent = title; $('#body').replaceChildren(...nodes); $('#panel').hidden = false; $('#body').scrollTop = 0; }
  function closePanel() { $('#panel').hidden = true; }
  function tile(title, sub, onclick, disabled) { const b = el('button', 'tile'), d = el('div', '', title); if (sub) d.append(el('small', '', sub)); b.append(d); b.disabled = !!disabled; b.onclick = onclick; return b; }
  let armed = null; // 覆盖与删除都需要再点一次确认
  function confirmTwice(key, msg, fn) { if (armed === key) { armed = null; fn(); } else { armed = key; toast(msg); setTimeout(() => { if (armed === key) armed = null; }, 2500); } }
  function slots(saving) {
    const g = el('div', 'grid');
    for (let i = 0; i < 13; i++) {
      const key = i ? 'slot' + i : 'quick', d = store.get(key, null), box = el('div', 'slot'), name = i ? `存档 ${i}` : '快速存档';
      const b = tile(d ? `${name} · ${d.S.title}` : `${name} · 空`, d ? `${new Date(d.time).toLocaleString('zh-CN')}\n${d.text.slice(0, 34)}` : '', () => {
        if (!saving) return restore(d); const put = () => { toast(store.set(key, snapshot()) ? '已存档' : '存档失败：浏览器禁止了本地存储'); slots(true); };
        d ? confirmTwice(key, '再点一次以覆盖', put) : put();
      }, !saving && !d);
      box.append(b); if (d) { const x = el('button', 'del', '删除'); x.onclick = () => confirmTwice('del' + key, '再点一次以删除', () => { store.del(key); slots(saving); }); box.append(x); } g.append(box);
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
    const cast = el('div', 'grid'); for (const id in GAME.actors || {}) { const b = tile(Art.CHARS[id].name, `${Object.keys(FACES).length} 种表情，可以${wardrobe(id).length > 1 ? '换衣服、' : ''}换背景、看说话的样子`, () => meet(id)), cv = el('canvas'), c = cv.getContext('2d'); cv.width = 384; cv.height = 216; c.scale(0.3, 0.3); Scenes.drawBG(c, GAME.actors[id][0], 1); Scenes.drawSprite(c, id, { expr: 'smile' }, 1, W / 2, GAME.actors[id][0], 1); b.prepend(cv); cast.append(b); }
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
    closePanel(); $('#title').hidden = true; $('#viewer').hidden = false; $('#viewer').classList.remove('clean');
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
  function config() {
    const range = (name, key, min, max, step, show) => { const r = el('label', 'row', ''), i = el('input'), v = el('span', '', show(conf[key])); Object.assign(i, { type: 'range', min, max, step }); i.value = conf[key]; i.oninput = () => { conf[key] = Number(i.value); v.textContent = show(conf[key]); store.set('conf', conf); Sound.setVol({ bgm: conf.bgm, se: conf.se, voice: conf.voice }); }; r.append(el('span', '', name), i, v); return r; };
    const pct = v => Math.round(v * 100) + '%', r = el('label', 'row'), i = el('input'); i.type = 'checkbox'; i.checked = conf.skipAll; i.onchange = () => { conf.skipAll = i.checked; store.set('conf', conf); }; r.append(el('span', '', '快进未读内容'), i);
    const hd = el('label', 'row'), hi = el('input'); hi.type = 'checkbox'; hi.checked = conf.hd !== false; hi.onchange = () => { conf.hd = hi.checked; cap = 2.5; store.set('conf', conf); fit(); }; hd.append(el('span', '', '高清画面'), hi);
    const f = el('button', 'tile'); f.style.minHeight = 0; f.append(el('div', '', '切换全屏')); f.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('浏览器不允许全屏')); };
    panel('设置', range('文字速度', 'text', 15, 120, 5, v => v + ' 字/秒'), range('自动播放间隔', 'auto', 500, 4000, 100, v => (v / 1000).toFixed(1) + ' 秒'), range('音乐音量', 'bgm', 0, 1, 0.05, pct), range('音效音量', 'se', 0, 1, 0.05, pct), ...(GAME.voiceBase ? [range('语音音量', 'voice', 0, 1, 0.05, pct)] : []), r, hd, f,
      el('p', 'keys', '空格 / 回车 / 点击：继续　Ctrl：按住快进　A：自动　H / 右键：隐藏界面　L：回顾　Esc：返回'));
  }
  function showLog() { panel('回顾', ...log.map(([w, t, pick]) => { const r = el('div', 'log'); r.append(el('b', '', pick ? '选择' : w), el('span', pick ? 'pick' : '', t)); const v = voiceOf(w, t); if (v) { const b = el('button', 'replay', '重听'); b.onclick = () => Sound.Voice.play(v); r.append(b); } return r; })); $('#body').scrollTop = 1e6; }

  const ACT = {
    new: () => start('start'), continue: () => restore(store.get('auto', null)), load: () => slots(false), save: () => { if (busy) return toast('演出结束后再存档'); slots(true); }, chapters, gallery, config, close: closePanel, log: showLog,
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
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); Sound.init(); advance(); } else if (e.key === 'a') ACT.auto(); else if (e.key === 'h') $('#play').classList.toggle('clean'); else if (e.key === 'l') showLog();
  });
  window.addEventListener('keyup', e => { if (e.key === 'Control') ctrl = false; }); window.addEventListener('blur', () => { ctrl = false; });
  // 竖着拿手机时可以把整个画面转 90 度；画面显示得小的时候，文字放大一些
  function fit() {
    const { clientWidth: w, clientHeight: h } = document.documentElement, upright = w < 760 && h > w; turned = !!conf.turned && upright; scale = turned ? Math.min(h / W, w / H) : Math.min(w / W, h / H);
    quality(conf.hd === false ? 1 : scale * (window.devicePixelRatio || 1)); $('#stage').style.transform = `${turned ? 'rotate(90deg) ' : ''}scale(${scale}) translate(-50%, -50%)`; document.body.classList.toggle('upright', upright); document.body.classList.toggle('small', scale < 0.62);
  }
  window.addEventListener('resize', fit); fit();
  Sound.setVol({ bgm: conf.bgm, se: conf.se, voice: conf.voice }); Sound.play(GAME.titleBgm); refreshTitle(); if (CustomCG.errors.length) toast(CustomCG.errors[0]);
  Scenes.preload().then(() => { const tip = $('#loading'); if (tip) tip.remove(); requestAnimationFrame(paint); });
})();
