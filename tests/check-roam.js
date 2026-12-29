/* 检查自由线（js/story-roam.js、js/roam.js）：标签、画面、表情是否存在；照不同的走法把三天走完，四个结局都要能达成；
 * 每一句都能从回顾里跳回去，画面、服装、好感和当时一样，同一个地方去过两次也不能认错。运行：node tests/check-roam.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const box = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : box()), set: (t, k, v) => ((t[k] = v), true), apply: () => box(), construct: () => box() });
const w = { document: { createElement: box, querySelector: box }, console, performance, requestAnimationFrame() {}, setTimeout() {}, matchMedia: () => ({}) }; w.window = w; vm.createContext(w);
for (const f of ['js/art.js', 'js/cg-art.js', 'js/scenes.js', 'js/bgm.js', 'js/audio.js', 'js/script.js', 'js/story-bookstore.js', 'js/story-roam.js', 'js/roam.js']) vm.runInContext(read(f), w, { filename: f });
const { Script, Roam, GAME, Scenes, Art, Sound } = w, book = Script.parse(GAME.story), { ops, labels, nodes } = book, bad = [...book.errors];
book.names = Object.fromEntries(GAME.chars.map(c => [Art.CHARS[c].name, c]));

// 每一条指令指到的东西都存在
const need = (ok, o, msg) => { if (!ok) bad.push(`第 ${o.line} 行：${msg}`); }, known = 'bg cg cam eyes snow near show wear hide bgm se jump if fade title ending map place play set add'.split(' ');
ops.slice(labels.free_start).forEach(o => {
  const [a, b = 0] = o.args || [];
  if (o.op === 'say') need(!o.who || o.who === '我' || GAME.voices.includes(o.who) || (o.who in book.names && (!o.expr || Art.EXPR[o.expr])), o, `说话人或表情有误：${o.who} ${o.expr}`);
  else if (o.op === 'choice') o.list.forEach(c => need(c.to in labels, o, `标签 ${c.to} 不存在`));
  else need(known.includes(o.op), o, `未知指令 @${o.op}`);
  if (o.op === 'cg' && a !== 'off') need(GAME.cgs.includes(a) && Scenes.CG[a].variants[b], o, `CG ${a} ${b} 不存在`);
  if (o.op === 'bg') need(Scenes.BG[a], o, `背景 ${a} 不存在`);
  if (o.op === 'show') need(Art.CHARS[a] && Art.EXPR[b], o, `立绘 ${a} ${b} 不存在`);
  if (o.op === 'wear') need(b === 'default' || Art.OUTFIT[b], o, `服装 ${b} 不存在`);
  if (o.op === 'bgm') need(Sound.BGM_IDS.includes(a), o, `音乐 ${a} 不存在`);
  if (o.op === 'se') need(Sound.SE_IDS.includes(a), o, `音效 ${a} 不存在`);
  if (o.op === 'jump') need(a in labels, o, `标签 ${a} 不存在`);
  if (o.op === 'if') need(b in labels, o, `标签 ${b} 不存在`);
  if (o.op === 'play') need(Roam.GAMES[a], o, `小游戏 ${a} 不存在`);
  if (o.op === 'ending') need(GAME.endings[a], o, `结局 ${a} 不存在`);
});
for (const [id, p] of Object.entries(Roam.PLACES)) if (!Sound.BGM_IDS.includes(p.bgm)) bad.push(`${id} 的音乐 ${p.bgm} 不存在`);
for (const [id, p] of Object.entries(Roam.PLACES)) for (const [, , name, label, after] of p.looks) for (const l of [label, after]) if (l && !(l in labels)) bad.push(`${id} 的「${name}」指向不存在的标签 ${l}`);
assert.deepStrictEqual(bad, [], bad.join('\n'));

/** 走完一遍。love 是优先找谁（null 是谁也不专门找），look 是要不要把东西都看一遍；返回读过的每一句和结局 */
function play(love, look, seed) {
  let q = seed; const pick = list => list[(q = (q * 16807) % 2147483647) % list.length], copy = x => JSON.parse(JSON.stringify(x));
  let S = Script.fresh(); S.pc = labels.start; S.trail.push('start'); const lines = [], tales = new Set(), looked = {};
  for (let guard = 0; guard < 20000; guard++) {
    const o = ops[S.pc], mark = () => lines.push({ pc: S.pc, step: S.trail.filter(x => x[0] === '!').length, was: copy(S) });
    if (o.op === 'ending') return { lines, tales, end: o.args[0], trail: S.trail };
    if (o.op === 'choice') { mark(); const c = o.list.find(x => x.to === 'free_start') || (S.pc < labels.free_start ? o.list[0] : pick(o.list)); Script.take(book, S, c); continue; }
    if (Roam.takes(o)) {
      const v = S.vars, slot = Math.min(8, v.slot || 0); let r;
      if (o.op === 'map') {
        if (o.args[0] === 'last') { const wait = Roam.waitingFor(v), end = { xu: 'fin_xu', xinghe: 'fin_xinghe', sumian: 'fin_sumian' }; r = { to: love && wait.includes(love) ? end[love] : 'end_year' }; }
        else { const open = Object.keys(Roam.PLACES).filter(id => Roam.PLACES[id].bg[slot % 3]), at = love && Roam.PLAN[slot][love]; r = { at: at && open.includes(at) ? at : pick(open), to: 'free_place' }; }
      } else if (o.op === 'place') {
        const at = v.at, who = Object.keys(book.names).map(n => book.names[n]).filter(id => Roam.PLAN[slot][id] === at), left = Roam.PLACES[at].looks.filter(l => (looked[l[3]] || 0) < 2);
        if (look && left.length) { const [, , , label, after, key] = pick(left); looked[label] = (looked[label] || 0) + 1; const got = key === 'day' ? (v.day || 1) >= 2 : key && v[key]; r = { to: got ? after : label, set: { ['seen_' + label]: 1 } }; }
        else if (slot === 7 && at === 'kotatsu') r = { to: 'pudding' };
        else if (who.length) { const id = love && who.includes(love) ? love : pick(who), [label, tale] = Roam.talk(v, id); if (tale) tales.add(label); r = { to: label }; } else r = { to: 'free_idle' };
      } else r = { set: { type: { cute: pick([0, 1, 2]), card: '今夜' }, cup: { cup: pick([0, 1, 2, 3]) } }[o.args[0]] || {} };
      Roam.settle(book, S, o, copy(r)); continue;
    }
    if (o.op === 'say') { Script.apply(book, S, o); mark(); S.pc++; continue; }
    S.pc++; Script.apply(book, S, o);
  }
  throw new Error('三天走不完');
}

const ends = new Set(), read_ = new Set(); let runs = 0, lines = 0, twice = 0;
for (const [love, want] of [['xu', 'xu2'], ['xinghe', 'xinghe2'], ['sumian', 'sumian2'], [null, 'year']]) for (const look of [false, true]) for (let seed = 1; seed <= 6; seed++) {
  const r = play(love, look, seed * 7919); assert.strictEqual(r.end, want, `优先找 ${love} 时应该走到 ${want}，实际是 ${r.end}`); ends.add(r.end); runs++;
  if (love) assert.strictEqual([...r.tales].filter(t => t.startsWith(love)).length, 3, `${love} 的三章支线没有读全：${[...r.tales]}`);
  const met = new Set();
  for (const l of r.lines) {
    read_.add(l.pc); if (l.pc < labels.free_start) continue; lines++; if (met.has(l.pc)) twice++; met.add(l.pc);
    const s = Script.trace(book, l.pc, r.trail, l.step), o = ops[l.pc]; assert(s, `第 ${o.line} 行跳不回去`); if (o.op === 'say') Script.apply(book, s, o);
    for (const k of ['bg', 'cg', 'wear', 'chars', 'near', 'shot', 'bgm', 'vars', 'title']) assert.deepStrictEqual(JSON.parse(JSON.stringify(s[k] ?? null)), l.was[k] ?? null, `第 ${o.line} 行跳回去以后 ${k} 和当时不一样`);
  }
}
const never = ops.map((o, i) => [o, i]).filter(([o, i]) => i >= labels.free_start && o.op === 'say' && !read_.has(i));
// 流程图上的每一段都能直接从头读
for (const n of nodes) { const s = Script.trace(book, n.pc); assert(s && s.pc === n.pc, `流程图的「${n.name}」到不了`); }
console.log(`js/story-roam.js 通过：${ops.slice(labels.free_start).filter(o => o.op === 'say').length} 句台词，走了 ${runs} 遍，${ends.size} 个结局都能达成；从回顾跳回 ${lines} 句（其中 ${twice} 句是第二次以上读到的），画面都和当时一样`);
if (never.length) console.log(`这些走法没有碰到的台词有 ${never.length} 句：` + never.slice(0, 12).map(([o]) => `第 ${o.line} 行「${o.text.slice(0, 14)}」`).join('、'));
