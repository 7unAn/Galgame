/* node --test tests/flow-thumbnails.test.js（Node 18+，无第三方依赖） */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const flush = () => new Promise(resolve => setImmediate(resolve));
const noop = () => {};

// 运行真实剧本和引擎。只模拟流程图用到的 DOM、画布、存档和定时器。
class Element {
  constructor() {
    this.children = []; this.style = { setProperty: noop }; this.copies = [];
    const classes = () => new Set((this.className || '').split(/\s+/));
    const toggle = (name, on) => {
      const set = classes(); if (on) set.add(name); else set.delete(name);
      this.className = [...set].join(' ');
    };
    this.classList = { toggle, add: n => toggle(n, true), remove: n => toggle(n, false) };
  }
  get isConnected() { return this.root || !!this.parent?.isConnected; }
  append(...items) {
    for (const x of items) if (x instanceof Element) { x.parent = this; this.children.push(x); }
  }
  replaceChildren(...items) { for (const x of this.children) x.parent = null; this.children = []; this.append(...items); }
  querySelectorAll(q) {
    return this.children.flatMap(x => [
      ...((x.className || '').split(/\s+/).includes(q.slice(1)) ? [x] : []), ...x.querySelectorAll(q),
    ]);
  }
  querySelector(q) { return this.querySelectorAll(q)[0]; }
  click() { this.onclick(); }
  getContext() { return { scale: noop, drawImage: image => this.copies.push(image) }; }
  addEventListener() {}
  setAttribute() {}
}

function setup(current = -1, unlocked = true) {
  const root = {}, timers = new Map(), save = {}, events = {};
  let id = 0;
  const make = () => new Element(), lookup = q => root[q] ||= Object.assign(make(), { root: true });
  const w = {
    console: { ...console, warn: noop }, AbortController, Event, EventTarget, requestAnimationFrame: noop, addEventListener: noop,
    document: { documentElement: { clientWidth: 1280, clientHeight: 720 }, body: make(), createElement: make,
      createElementNS: make, querySelector: q => q === '#loading' ? null : lookup(q), addEventListener: (k, f) => events[k] = f },
    localStorage: { getItem: k => JSON.stringify(save[k] ?? null) },
    Sound: { setVol: noop, play: noop, init: noop, se: noop }, CustomCG: { errors: [] },
    setTimeout(fn, ms) { timers.set(++id, { fn, ms }); return id; }, clearTimeout: k => timers.delete(k),
  };
  w.window = w; vm.createContext(w);
  const run = f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), w, { filename: f });
  for (const f of ['art.js', 'scenes.js', 'script.js', 'story-bookstore.js']) run(f);
  const { nodes, ops } = w.Script.parse(w.GAME.story), pcs = Array.from(nodes, n => n.pc);
  save[w.GAME.key + 'prog'] = { flow: unlocked };
  if (current >= 0) {
    const pc = ops.findIndex((o, i) => i >= pcs[current] && o.op === 'say');
    save[w.GAME.key + 'auto'] = { S: { pc }, log: [], text: ops[pc].text };
  }
  run('engine.js');
  const act = act => events.click({ target: { closest: () => ({ dataset: { act }, blur: noop }) } });
  const body = lookup('#body'), cards = () => body.querySelectorAll('.node').filter(e => e.onclick);
  const page = () => cards()[Array.from(nodes, n => n.name).indexOf('第四十七页')]; // 这一段的画面是 page-0
  const preview = () => body.querySelector('.about').children[0];
  async function tick(ms) {
    const batch = [...timers.values()]; timers.clear();
    assert.ok(batch.length); for (const t of batch) { assert.equal(t.ms, ms); t.fn(); }
    await flush();
  }
  return { w, act, cards, page, preview, pcs, timers, tick, run };
}

test('永久缺图：每段共四次，重复点击不重置预算，耗尽后定时器清零', async () => {
  const { w, act, cards, pcs, timers, tick } = setup(), calls = [];
  const freeze = w.Scenes.freeze;
  w.Scenes.freeze = (c, s, signal) => { calls.push(s.pc); return freeze(c, s, signal); };
  act('flow'); await flush();
  assert.deepEqual(calls.slice().sort(), pcs.slice().sort());
  for (const delay of [300, 900, 2700]) {
    cards()[0].click(); await flush(); assert.equal(timers.size, pcs.length); await tick(delay);
  }
  cards()[0].click(); await flush();
  assert.equal(timers.size, 0);
  for (const pc of pcs) assert.equal(calls.filter(i => i === pc).length, 4);
});

test('存档节点优先，连点只更新最新详情，所有分支卡片复用，重开命中缓存', async () => {
  const { w, act, cards, pcs, preview } = setup(3), calls = [];
  let release;
  w.Scenes.freeze = (c, s) => { calls.push(s.pc); return calls.length === 1 ? new Promise(r => release = r) : true; };
  act('flow'); const first = preview();
  cards()[1].click(); const stale = preview();
  for (let i = 0; i < 8; i++) cards()[2].click();
  assert.deepEqual(calls, [pcs[3]]);
  release(true); await flush();
  assert.equal(calls[1], pcs[2]); assert.deepEqual(calls.slice().sort(), pcs.slice().sort());
  assert.equal(first.copies.length + stale.copies.length, 0);
  assert.equal(preview().copies.length, 1);
  assert.equal(preview().copies[0], cards()[2].children[0].copies[0]);
  assert.ok(cards().every(b => b.children[0].copies.length === 1));
  act('close'); act('flow'); await flush();
  assert.equal(calls.length, pcs.length); assert.equal(preview().copies.length, 1);
});

test('单段异常不阻塞其他段，迟到的素材在重试时补画', async () => {
  const { w, act, cards, page, preview, timers, tick } = setup();
  let count = 0;
  w.Scenes.freeze = async () => { if (++count === 1) throw Error('decode'); return true; };
  act('flow'); await flush();
  assert.equal(preview().copies.length, 0); assert.equal(cards()[1].children[0].copies.length, 1);
  await tick(300); assert.equal(preview().copies.length, 1); assert.equal(timers.size, 0);
});

test('关闭或替换面板清除重试，旧结果不回写画布和缓存', async () => {
  for (const action of ['close', 'load']) {
    const { w, act, preview, cards, timers, pcs } = setup();
    let release, signal;
    w.Scenes.freeze = (c, s, token) => {
      if (s.pc === pcs[0]) return false;
      signal = token; return new Promise(r => release = r);
    };
    act('flow'); await flush(); cards()[1].click();
    const old = preview(), card = cards()[1].children[0];
    assert.equal(timers.size, 1); act(action); assert.equal(timers.size, 0); assert.ok(signal.aborted);
    release(true); await flush(); assert.equal(old.copies.length + card.copies.length, 0);
    const calls = []; w.Scenes.freeze = (c, s) => { calls.push(s.pc); return true; };
    act('flow'); await flush(); assert.ok(calls.includes(pcs[1]));
  }
});

test('未解锁的节点不生成缩略图', async () => {
  const { w, act, cards } = setup(-1, false);
  let calls = 0; w.Scenes.freeze = () => ++calls;
  act('flow'); cards()[1].click(); await flush(); assert.equal(calls, 0);
});

test('真实 freeze：迟到的图片包，共享解码，取消一个等待不影响另一个', async () => {
  const { w, timers } = setup(), state = { cg: ['page', 0] }, cv = new Element(), abort = new AbortController();
  const freeze = signal => w.Scenes.freeze(cv.getContext(), state, signal);
  assert.equal(await freeze(), false);
  let release, calls = 0;
  w.ART_PACK = { cg: { 'page-0': 'fake' } };
  w.Image = class {
    decode() { calls++; return new Promise(resolve => release = () => { this.complete = true; this.naturalWidth = this.naturalHeight = 1; resolve(); }); }
  };
  w.Scenes.warm(['cg/page-0']);
  const old = freeze(abort.signal), active = freeze(); abort.abort();
  assert.equal(await old, false); assert.equal(calls, 1);
  release(); assert.equal(await active, true); assert.equal(cv.copies.length, 1); assert.equal(timers.size, 0);
});

test('真实 freeze：不返回的解码超时，迟到的结果不绘制', async () => {
  const { w, tick, timers } = setup(), cv = new Element();
  let release;
  w.ART_PACK = { bg: { street: 'fake' } };
  w.Image = class { decode() { return new Promise(r => release = r); } };
  const pending = w.Scenes.freeze(cv.getContext(), { bg: 'street', chars: [] });
  await tick(5000); assert.equal(await pending, false);
  release(); await flush(); assert.equal(cv.copies.length + timers.size, 0);
});

test('真实队列与 freeze：图片包迟到，解码失败后恢复，卡片和详情共享结果', async () => {
  const { w, act, cards, page, preview, timers, tick } = setup();
  let attempts = 0;
  w.Image = class {
    async decode() {
      if (++attempts === 1) throw Error('decode');
      this.complete = true; this.naturalWidth = this.naturalHeight = 16;
    }
  };
  act('flow'); await flush();
  const card = page(); card.click();
  w.ART_PACK = { cg: { 'page-0': 'fake' } };
  await tick(300); assert.equal(preview().copies.length, 0);
  await tick(900); assert.equal(preview().copies.length, 1);
  assert.equal(preview().copies[0], card.children[0].copies[0]);
  assert.equal(attempts, 2); act('close'); assert.equal(timers.size, 0);
});

test('面板快速重开：旧任务后完成，不能覆盖新缓存', async () => {
  const { w, act, preview, timers } = setup();
  let release;
  w.Scenes.freeze = () => new Promise(r => release = r);
  act('flow'); const old = preview(); act('close');
  w.Scenes.freeze = async () => true;
  act('flow'); await flush();
  const current = preview().copies[0]; assert.ok(current);
  release(true); await flush();
  assert.equal(old.copies.length, 0);
  act('close'); act('flow'); await flush();
  assert.equal(preview().copies[0], current); assert.equal(timers.size, 0);
});

test('真实 freeze：闭着眼的画面先画整张平常图，闭眼图只贴在两只眼睛里', async () => {
  const { w } = setup(), steps = [];
  w.CG_ART = { 'page-0': { eyes: [[800, 300, 40, 30, 0], [930, 260, 50, 30, 0]] } };
  w.ART_PACK = { cg: { 'page-0': 'open', 'page-0-closed': 'shut' } };
  w.Image = class { async decode() { this.complete = true; this.naturalWidth = 1672; this.naturalHeight = 941; } };
  const c = { drawImage: im => steps.push(im.src), save: noop, restore: () => steps.push('restore'), beginPath: noop, moveTo: noop, ellipse: () => steps.push('eye'), clip: () => steps.push('clip') };
  assert.equal(await w.Scenes.freeze(c, { cg: ['page', 0], shut: true }), true);
  assert.deepEqual(steps, ['open', 'eye', 'eye', 'clip', 'shut', 'restore']);
  steps.length = 0; assert.equal(await w.Scenes.freeze(c, { cg: ['page', 0] }), true); assert.deepEqual(steps, ['open']);
});

test('闭眼：图片包未到返回 false，没有闭眼差分时只画底图', async () => {
  const { w, timers } = setup(), cv = new Element(), state = { cg: ['page', 0], shut: true };
  const freeze = () => w.Scenes.freeze(cv.getContext(), state);
  assert.equal(await freeze(), false);
  w.ART_PACK = { cg: { 'page-0': 'base' } };
  w.Image = class { async decode() { this.complete = true; this.naturalWidth = this.naturalHeight = 16; } };
  assert.equal(await freeze(), true);
  assert.deepEqual(cv.copies.map(im => im.src), ['base']); assert.equal(timers.size, 0);
});

test('已取消的缩略图不能进入缺图时的拼图回退', async () => {
  const { w } = setup(), abort = new AbortController();
  w.Later = { done: () => true };
  let draws = 0;
  w.Scenes.CG.page.draw = () => draws++;
  const c = { save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop };
  const state = { cg: ['page', 0], shut: true };
  abort.abort();
  assert.equal(await w.Scenes.freeze(c, state, abort.signal), false); assert.equal(draws, 0);
  assert.equal(await w.Scenes.freeze(c, state), true); assert.equal(draws, 1);
});

test('火锅三人闭眼：预载和两个等待共用两张图，取消后只为另一个裁剪六只眼睛', async () => {
  const { w, run, timers } = setup(), abort = new AbortController(), steps = [], calls = [];
  run('cg-art.js');
  w.ART_PACK = { cg: { 'hotpot-0': 'base', 'hotpot-0-closed': 'lid' } };
  let release;
  w.Image = class {
    async decode() {
      calls.push(this.src);
      if (this.src === 'lid') await new Promise(r => release = r);
      this.complete = true; this.naturalWidth = 1672; this.naturalHeight = 941;
    }
  };
  const c = { save: noop, restore: noop, beginPath: noop, moveTo: noop, drawImage: im => steps.push(im.src),
    ellipse: () => steps.push('eye'), clip: () => steps.push('clip') };
  const freeze = signal => w.Scenes.freeze(c, { cg: ['hotpot', 0], shut: true }, signal);
  w.Scenes.warm(['cg/hotpot-0', 'cg/hotpot-0-closed']);
  const old = freeze(abort.signal), current = freeze();
  abort.abort(); assert.equal(await old, false); assert.deepEqual(steps, []);
  release(); assert.equal(await current, true);
  assert.deepEqual(calls, ['base', 'lid']);
  assert.deepEqual(steps, ['base', ...Array(6).fill('eye'), 'clip', 'lid']); assert.equal(timers.size, 0);
});

test('后台包卡住时，已到的 CG 解码失败仍只试四次，其他包到达不重置预算', async () => {
  const { w, run, act, timers, tick, page } = setup();
  run('later.js');
  w.ART_PACK = { cg: { 'page-0': 'broken' } };
  let attempts = 0;
  const freeze = w.Scenes.freeze;
  w.Scenes.freeze = (c, s, signal) => s.cg?.join('-') === 'page-0' ? freeze(c, s, signal) : true;
  w.Image = class { async decode() { attempts++; throw Error('bad image'); } };
  act('flow'); await flush();
  for (const delay of [300, 900, 2700]) await tick(delay);
  assert.equal(attempts, 4); assert.equal(timers.size, 0);
  w.document.body.children.at(-1).onload(); page().click(); await flush();
  assert.equal(attempts, 4); assert.equal(timers.size, 0);
});

test('后台包迟到：无轮询，包到时唤醒当前面板，关闭的面板不回写', async () => {
  const { w, run, act, cards, page, preview, timers } = setup();
  run('later.js');
  const freeze = w.Scenes.freeze;
  w.Scenes.freeze = (c, s, signal) => s.cg?.join('-') === 'page-0' ? freeze(c, s, signal) : true;
  w.Image = class { async decode() { this.complete = true; this.naturalWidth = this.naturalHeight = 16; } };
  act('flow'); await flush(); page().click(); const old = preview();
  act('close'); act('flow'); await flush(); page().click();
  const last = () => w.document.body.children.at(-1);
  last().onload(); await flush(); // 第一个图片包，里面没有要等的图
  assert.equal(timers.size, 0); assert.equal(preview().copies.length, 0);
  w.ART_PACK = { cg: { 'page-0': 'base' } };
  last().onload(); await flush();
  assert.equal(old.copies.length, 0); assert.equal(preview().copies.length, 1);
  assert.equal(preview().copies[0], page().children[0].copies[0]); assert.equal(timers.size, 0);
});

test('所有后台包都报错后，等待中的 CG 仍走拼图回退，且只绘制一次', async () => {
  const { w, run, act, cards, page, preview, timers } = setup();
  run('later.js');
  const freeze = w.Scenes.freeze;
  let draws = 0;
  w.Scenes.CG.page.draw = () => draws++;
  w.Scenes.freeze = (c, s, signal) => s.cg?.join('-') === 'page-0'
    ? freeze({ save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop }, s, signal) : true;
  act('flow'); await flush(); page().click();
  for (let i = 0; i < w.Later.FILES.length; i++) {
    assert.equal(draws, 0);
    w.document.body.children.at(-1).onerror(); await flush();
  }
  assert.ok(w.Later.done()); assert.equal(draws, 1); assert.equal(timers.size, 0);
  assert.equal(preview().copies.length, 1); assert.equal(preview().copies[0], page().children[0].copies[0]);
});

test('闭眼差分解码失败时不画半成品，重试成功后再合成', async () => {
  const { w, run, timers } = setup(), steps = [];
  run('cg-art.js');
  w.ART_PACK = { cg: { 'morning-0': 'base', 'morning-0-closed': 'lid' } };
  let lids = 0;
  w.Image = class {
    async decode() {
      if (this.src === 'lid' && ++lids === 1) throw Error('decode');
      this.complete = true; this.naturalWidth = 1672; this.naturalHeight = 941;
    }
  };
  const c = { save: noop, restore: noop, beginPath: noop, moveTo: noop, ellipse: noop,
    drawImage: im => steps.push(im.src), clip: () => steps.push('clip') };
  const freeze = () => w.Scenes.freeze(c, { cg: ['morning', 0], shut: true });
  assert.equal(await freeze(), false); assert.deepEqual(steps, []);
  assert.equal(await freeze(), true); assert.deepEqual(steps, ['base', 'clip', 'lid']);
  assert.equal(lids, 2); assert.equal(timers.size, 0);
});

test('背景和立绘的包也在后台：没到之前不画、不计次数、不轮询，到了自动补画', async () => {
  const { w, run, act, timers } = setup(), calls = [];
  run('later.js');
  w.Scenes.freeze = (c, s) => { if (!s.cg) calls.push(s.pc); return true; };
  act('flow'); await flush();
  const last = () => w.document.body.children.at(-1);
  assert.equal(calls.length, 0); assert.equal(timers.size, 0);
  for (const g of ['bg', 'xinghe', 'sumian', 'xu']) { assert.equal(last().src, `assets/${g}/pack.js`); last().onload(); await flush(); }
  assert.ok(calls.length); assert.equal(new Set(calls).size, calls.length); assert.equal(timers.size, 0);
});

test('后台载入：剧情接下来要用的包排到最前；有人在等的包没下完时不开始下别的', async () => {
  const { w, run } = setup(); run('later.js');
  const all = w.document.body.children, src = () => all.map(s => s.src), at = p => all.find(s => s.src === p);
  w.Later.soon([w.Later.miss('cg', 'fitting-0')]); at('assets/bg/pack.js').onload(); await flush();
  assert.equal(src().at(-1), 'assets/cg/pack2.js');
  w.Later.need(w.Later.miss('xu', 'normal')); await flush(); assert.equal(src().at(-1), 'assets/xu/pack.js');
  const n = all.length; at('assets/cg/pack2.js').onload(); await flush(); assert.equal(all.length, n);
  at('assets/xu/pack.js').onerror(); await flush(); assert.equal(src().at(-1), 'assets/xinghe/pack.js');
});
