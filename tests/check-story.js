/* 检查每一部剧本：标签、场景、表情、音效是否存在，所有段落能否到达，每个结局能否达成。运行：node tests/check-story.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const story of ['js/story.js', 'js/story-bookstore.js']) {
  const canvas = () => ({ getContext: () => ({}) });
  const w = { document: { createElement: canvas }, console }; w.window = w; vm.createContext(w);
  for (const f of ['js/art.js', 'js/scenes.js', 'js/audio.js', 'js/script.js', story]) vm.runInContext(read(f), w, { filename: f });
  const { ops, labels, errors } = w.Script.parse(w.GAME.story), bad = [...errors], need = (ok, o, msg) => { if (!ok) bad.push(`第 ${o.line} 行：${msg}`); };
  const names = [...w.GAME.chars.map(c => w.Art.CHARS[c].name), ...w.GAME.voices], known = ['bg', 'cg', 'cam', 'near', 'show', 'wear', 'hide', 'bgm', 'se', 'jump', 'if', 'fade', 'title', 'ending'];
  for (const o of ops) {
    if (o.op === 'say') { if (o.expr) need(w.Art.EXPR[o.expr] && names.includes(o.who), o, `表情 ${o.expr} 或角色 ${o.who} 不存在`); else need(!o.who || o.who === '我' || names.includes(o.who), o, `未知说话人 ${o.who}`); }
    else if (o.op === 'choice') o.list.forEach(c => need(c.to in labels, o, `标签 ${c.to} 不存在`));
    else {
      need(known.includes(o.op), o, `未知指令 @${o.op}`); const [a, b] = o.args;
      if (o.op === 'bg') need(w.Scenes.BG[a], o, `背景 ${a} 不存在`);
      if (o.op === 'cg' && a !== 'off') need(w.GAME.cgs.includes(a) && w.Scenes.CG[a] && w.Scenes.CG[a].variants[b || 0], o, `CG ${a} ${b} 不存在`);
      if (o.op === 'cam') need(a === 'off' || (/^(face|eyes|mouth|hands)(:\w+)?$/.test(a) && Number(b) >= 1 && Number(b) <= 3 && Number(o.args[2]) > 0), o, '镜头写法应为 @cam face 1.8 6 beat 或 @cam off 3');
      if (o.op === 'near') need(a === 'off' || w.Art.CHARS[a], o, `立绘 ${a} 不存在`);
      if (o.op === 'show') need(w.Art.CHARS[a] && w.Art.EXPR[b], o, `立绘 ${a} ${b} 不存在`);
      if (o.op === 'wear') need(w.Art.CHARS[a] && (b === 'default' || w.Art.OUTFIT[b]), o, `服装 ${a} ${b} 不存在`);
      if (o.op === 'bgm') need(w.Sound.BGM_IDS.includes(a), o, `音乐 ${a} 不存在`);
      if (o.op === 'se') need(w.Sound.SE_IDS.includes(a), o, `音效 ${a} 不存在`);
      if (o.op === 'jump') need(a in labels, o, `标签 ${a} 不存在`);
      if (o.op === 'if') need(w.Script.COND.test(a) && b in labels, o, '条件写法应为 @if lin>=4 标签');
      if (o.op === 'ending') need(w.GAME.endings[a], o, `结局 ${a} 不存在`);
    }
  }
  const seen = new Set(), ends = new Set(), todo = [labels.start];
  while (todo.length) { const i = todo.pop(); if (seen.has(i)) continue; const o = ops[i]; if (!o) { bad.push('有一条路线没有结局就结束了'); continue; } seen.add(i); if (o.op === 'choice') o.list.forEach(c => todo.push(labels[c.to])); else if (o.op === 'jump') todo.push(labels[o.args[0]]); else if (o.op === 'if') todo.push(labels[o.args[1]], i + 1); else if (o.op === 'ending') ends.add(o.args[0]); else todo.push(i + 1); }
  ops.forEach((o, i) => need(seen.has(i), o, '这一行永远不会被执行'));
  Object.keys(w.GAME.endings).forEach(e => { if (!ends.has(e)) bad.push(`结局 ${e} 无法达成`); });
  assert.deepStrictEqual(bad, [], bad.join('\n'));
  if (w.GAME.voiceBase) {
    const seenId = {}, ids = Object.fromEntries(w.GAME.chars.map(c => [w.Art.CHARS[c].name, c]));
    ops.filter(o => o.op === 'say' && ids[o.who]).forEach(o => {
      need(o.ja && o.tone, o, '女主角台词缺少日语或语气'); if (!o.ja) return;
      const v = w.Script.voiceId(ids[o.who], o.ja); need(!seenId[v] || seenId[v] === o.ja, o, '配音文件名冲突'); seenId[v] = o.ja;
    });
  }
  w.GAME.chapters.forEach(([l]) => { if (!(l in labels)) bad.push(`章节 ${l} 不存在`); });
  assert.deepStrictEqual(bad, [], bad.join('\n'));
  console.log(`${story} 通过：${ops.filter(o => o.op === 'say').length} 句台词，${ops.filter(o => o.op === 'choice').length} 处选项，${ends.size} 个结局均可达成`);
}
