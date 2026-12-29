/* 自由线：地图、地点、小游戏和手账。剧本在 js/story-roam.js。
 * 引擎只需要认识四个入口：Roam.takes / open / settle / close，见 js/engine.js 里带「自由线」注释的那几行。 */
(function () {
  'use strict';
  const { W, H, BG, CG } = Scenes, TAU = Math.PI * 2;
  const SLOTS = ['上午', '傍晚', '深夜'], DAYS = ['', '12 月 23 日', '12 月 26 日', '12 月 29 日'];
  const NAMES = { xu: '知遥', xinghe: '星禾', sumian: '木绵' }, KEYS = { xu: ['sx', 'hx'], xinghe: ['sh', 'hh'], sumian: ['sm', 'hm'] };

  // ---------- 地点 ----------
  // xy 是地图上卡片的中心；stand 是一个人在这里时站的位置，不挡住物件；bg 按上午、傍晚、深夜写，null 表示这个时段不开门；looks 是可以点的物件 [x, y, 名称, 标签, 已拿过之后的标签]
  const PLACES = {
    atelier: { name: '星禾的工作间', bgm: 'atelier', stand: 640, xy: [438, 262], bg: [null, 'atelier', 'atelier'], shut: '上午没有人', looks: [[980, 300, '人台', 'look_trunk'], [1040, 190, '星星灯', 'look_lights'], [250, 330, '缝纫机', 'look_sewing', 'look_sewing2', 'it_star']] },
    kotatsu: { name: '合租客厅', bgm: 'home', stand: 1050, xy: [640, 262], bg: [null, 'kotatsu', 'kotatsu'], shut: '上午没有人', looks: [[330, 330, '橘子山', 'look_orange'], [790, 330, '院子', 'look_garden']] },
    bookshop: { name: '夜航书店', bgm: 'shop', stand: 390, xy: [438, 448], bg: [null, null, 'bookshop'], shut: '晚上九点开门', looks: [[720, 440, '铁炉', 'look_stove'], [860, 250, '第三排书架', 'look_shelf', 'look_shelf2', 'it_pen']] },
    cafe: { name: '喫茶「白昼」', bgm: 'cafe', stand: 680, xy: [640, 448], bg: ['cafe_day', 'cafe', 'cafe'], looks: [[245, 270, '虹吸壶', 'look_siphon'], [352, 128, '彩色玻璃灯', 'look_glass'], [1090, 420, '靠窗的座位', 'look_seat']] },
    street: { name: '书店街', bgm: 'snow', stand: 950, xy: [900, 470], bg: [null, 'street', 'street'], shut: '上午在扫雪', looks: [[620, 380, '自动贩卖机', 'look_vending'], [548, 420, '邮筒', 'look_post'], [90, 460, '南天竹', 'look_plant']] },
    stage: { name: '雪灯祭广场', bgm: 'festa', stand: 970, xy: [900, 262], bg: [null, 'stage', 'stage'], shut: '傍晚才点灯', looks: [[90, 380, '雪灯笼', 'look_lantern'], [650, 330, '舞台', 'look_stage0', 'look_stage', 'day']] },
    shrine: { name: '冬灯神社', bgm: 'festa', stand: 1010, xy: [1130, 180], bg: ['shrine', null, null], shut: '天黑后路滑', looks: [[760, 150, '鸟居', 'look_torii'], [430, 350, '石灯笼', 'look_yuzu', 'look_yuzu2', 'it_yuzu'], [225, 300, '二号线电车', 'look_tram']] },
    workshop: { name: '活版印刷所', bgm: 'press', stand: 610, xy: [1130, 530], bg: ['workshop', null, null], shut: '只开上午', looks: [[170, 260, '铅字架', 'look_type'], [1080, 400, '手摇印刷机', 'look_press'], [900, 90, '晾着的样张', 'look_paper']] },
  };
  // 每个时段谁在哪里。黑板上的留言和这张表一起改
  const PLAN = [
    { xu: 'shrine', xinghe: 'workshop', sumian: 'cafe', say: ['神社。去看看今年的错字。', '印刷所！去看大机器！！', '白昼。准时。'] },
    { xu: 'street', xinghe: 'atelier', sumian: 'cafe', say: ['街上散步，顺便读招牌。', '工作间。请勿打扰！（可以打扰）', '白昼。上面那句，请二选一。'] },
    { xu: 'bookshop', xinghe: 'kotatsu', sumian: 'cafe', say: ['书店。校对中，缺一双眼睛。', '客厅。就躺五分钟', '白昼，打烊清点。鸣海小姐已躺三小时。'] },
    { xu: 'workshop', xinghe: 'cafe', sumian: 'shrine', say: ['印刷所。绝对不是在等人。', '白昼！布丁！', '神社早市。布丁有编号，请自重。'] },
    { xu: 'kotatsu', xinghe: 'street', sumian: 'stage', say: ['客厅。作文还剩四十一篇。', '书店街！追捕！（对象：纽扣）', '广场。卖剩下的热可可。'] },
    { xu: 'bookshop', xinghe: 'atelier', sumian: 'cafe', say: ['书店。练习闭着眼睛找书。', '工作间。谁把我的剪刀摆成四十五度了', '白昼。不是我。……是我。'] },
    { xu: 'workshop', xinghe: 'cafe', sumian: 'shrine', say: ['印刷所。今天也不是在等人。', '白昼。来还勺子', '神社。去谈一件公事。'] },
    { xu: 'kotatsu', xinghe: 'kotatsu', sumian: 'kotatsu', say: ['客厅。被传唤。', '客厅！！我是冤枉的！！', '客厅。开庭。全员到场。'] },
    { xu: 'kotatsu', xinghe: 'atelier', sumian: 'cafe', say: ['客厅。火锅还有一点年糕。', '工作间。大衣的最后一针', '白昼。打烊后，有研修。'] },
  ];
  const slotOf = v => Math.min(8, v.slot || 0);
  // 支线：第几章、在哪里、哪些时段。读完上一章才会出现下一章
  const TALES = {
    xu: [['bookshop', [2]], ['workshop', [0]], ['kotatsu', [2]]],
    xinghe: [['atelier', [1, 2]], ['street', [1]], ['atelier', [2]]],
    sumian: [['cafe', [0, 1]], ['shrine', [0]], ['cafe', [2]]],
  };
  const HINTS = {
    xu: ['深夜的书店，她拿着红笔。', '上午的印刷所，要过完平安夜。', '最后一天的深夜，客厅暖桌。'],
    xinghe: ['傍晚的工作间，门没有锁。', '第二天的傍晚，书店街。', '深夜的工作间。'],
    sumian: ['「白昼」上午或傍晚，代班一小时。', '上午的神社，要过完平安夜。', '打烊以后的「白昼」。'],
  };
  const AMB = { xu: { shrine: 'shrine', street: 'street', bookshop: 'book', workshop: 'work', kotatsu: 'kota' }, xinghe: { workshop: 'work', atelier: 'ate', kotatsu: 'kota', cafe: 'cafe', street: 'street' }, sumian: { cafe: 'cafe', shrine: 'shrine', stage: 'stage' } };
  const SHORT = { xu: 'xu', xinghe: 'xh', sumian: 'sm' };
  const here = (v, at) => Object.keys(NAMES).filter(id => PLAN[slotOf(v)][id] === at);
  /** 现在和她说话会发生什么：[标签, 是不是支线] */
  function talk(v, id) {
    const slot = slotOf(v), at = PLAN[slot][id], n = v[KEYS[id][0]] || 0, next = TALES[id][n];
    if (next && next[0] === at && next[1].includes(slot % 3)) return [`${id}_side${n + 1}`, true];
    return [`amb_${SHORT[id]}_${id === 'sumian' && at === 'cafe' && slot % 3 === 2 ? 'night' : AMB[id][at]}`, false];
  }
  // 剩下的时段里，她还会不会去那个地方
  const missed = (v, id, i) => { const [place, parts] = TALES[id][i]; return !PLAN.some((p, s) => s >= (v.slot || 0) && p[id] === place && parts.includes(s % 3)); };
  const trial = v => slotOf(v) === 7;
  const hasTale = (v, id) => trial(v) ? !v.pud : talk(v, id)[1];
  // 最后一晚：支线读过两章以上的人会等你
  const FINAL = { xu: ['bookshop', 'fin_xu', '她说，要还你一页东西。'], xinghe: ['atelier', 'fin_xinghe', '她说，闭眼，伸手。'], sumian: ['cafe', 'fin_sumian', '她留了两张椅子没有翻上去。'] };
  const waitingFor = v => Object.keys(FINAL).filter(id => (v[KEYS[id][0]] || 0) >= 2);
  // 立绘穿什么：出门穿外衣，在家穿家居服
  const dress = (id, at) => id === 'sumian' ? (at === 'shrine' || at === 'stage' ? 'coat' : undefined) : id === 'xinghe' ? 'casual' : at === 'bookshop' || at === 'street' || at === 'shrine' ? undefined : 'knit';

  // ---------- 剧本指令 ----------
  const OPS = ['map', 'place', 'play'], base = { apply: Script.apply, take: Script.take };
  Script.apply = (book, S, o) => {
    if (o.op === 'set') S.vars[o.args[0]] = Number(o.args[1]); else if (o.op === 'add') S.vars[o.args[0]] = (S.vars[o.args[0]] || 0) + Number(o.args[1]); else base.apply(book, S, o);
  };
  // 自由线里同一个地方会来好几次，所以每一次选择都按顺序记在 trail 里（以 ! 开头），回顾和跳回时照着重走一遍
  Script.take = (book, S, c) => { S.trail.push('!' + JSON.stringify({ c: c.to, t: c.text })); return base.take(book, S, c); };
  // 到了某个地点：换背景和音乐，让黑板上写着在这里的人站好
  function stand(S, at) {
    const v = S.vars, who = here(v, at), xs = [[], [PLACES[at].stand], [430, 850], [300, 640, 980]][who.length]; v.at = at; S.bg = PLACES[at].bg[slotOf(v) % 3]; S.bgm = PLACES[at].bgm; S.cg = S.shot = S.near = null; S.wear = { ...S.wear }; for (const id of who) S.wear[id] = dress(id, at); S.chars = who.map((id, i) => ({ id, expr: 'normal', x: xs[i] }));
  }
  // 从流程图直接读某一段时，当时是第几天、第几个时段、她在哪里。seen 是已经读过的标签，用来推算三人支线读到第几章
  function enter(book, S, label, seen) {
    const v = S.vars, m = /^(\w+)_side(\d)$/.exec(label), fin = Object.keys(FINAL).find(id => FINAL[id][1] === label), count = id => TALES[id].filter((_, i) => seen.includes(`${id}_side${i + 1}`)).length;
    let slot = { free_eve: 3, pudding: 7 }[label] ?? 9, at = label === 'pudding' ? 'kotatsu' : null;
    if (m) { slot = -1; for (const [place, parts] of TALES[m[1]].slice(0, m[2])) { do slot++; while (slot < 8 && !(PLAN[slot][m[1]] === place && parts.includes(slot % 3))); at = place; } v[KEYS[m[1]][0]] = m[2] - 1; }
    else for (const id in KEYS) v[KEYS[id][0]] = Math.min(label === 'free_eve' ? 1 : label === 'pudding' ? 2 : 3, Math.max(id === fin ? 2 : 0, count(id)));
    v.slot = slot; const day = label === 'free_eve' ? 1 : Math.min(3, Math.floor(slot / 3) + 1); if (day > 1) v.day = day; const t = book.ops.slice(book.labels[['free_start', 'eve_end', 'free_d3'][day - 1]]).find(o => o.op === 'title'); S.title = t.rest.split('|')[0];
    if (at) stand(S, at); if (S.chars.length === 1) S.chars[0].x = 640; if (label === 'pudding') S.chars = [];
    S.trail.push('!' + JSON.stringify({ j: label, seen: seen.filter(l => /^\w+_side\d$/.test(l)) }), label); S.pc = book.labels[label]; return S;
  }
  function settle(book, S, o, r) {
    if (r.j) return enter(book, S, r.j, r.seen);
    S.trail.push('!' + JSON.stringify(r)); if (r.set) Object.assign(S.vars, r.set);
    if (r.at) stand(S, r.at);
    if (/^(amb_|\w+_side)/.test(r.to || '') && S.chars.length === 1) S.chars[0].x = 640; // 开始说话时走到画面中间
    if (r.to === 'pudding') S.chars = []; // 开庭时木绵站到中间，三个人重新出场，免得和星禾叠在一起
    if (r.to) { S.pc = book.labels[r.to]; S.trail.push(r.to); } else S.pc++;
    return S;
  }
  // step 是当时已经选过几次；没有记下来的旧存档，回到第一次读到这一句的时候
  Script.trace = (book, pc, trail = [], step = 0) => {
    const walk = trail.filter(x => x[0] === '!').map(x => JSON.parse(x.slice(1))), first = Object.assign(Script.fresh(), { step: 0 }), seen = new Set(), copy = S => JSON.parse(JSON.stringify(S));
    first.pc = book.labels.start; first.trail.push('start'); const todo = [first]; let tries = 0;
    // 自由线能一直绕圈，剧本改过以后旧存档可能怎么也走不到那一句：试够次数就算找不到，不能一直找下去把页面撑垮
    while (todo.length && tries++ < 300) for (let S = todo.pop(); ;) {
      const o = book.ops[S.pc], key = S.pc + '/' + S.step + JSON.stringify(S.vars); if (S.pc === pc && S.step >= step) { delete S.step; return S; }
      if (!o || o.op === 'ending' || seen.has(key)) break; seen.add(key); const w = walk[S.step];
      if (o.op === 'choice') {
        const same = w ? o.list.filter(x => x.to === w.c) : [], c = same.find(x => x.text === w.t) || (same.length === 1 && same[0]); /* 选项的字改过以后，去处只有一个的还认得出来 */ if (c) { S.step++; Script.take(book, S, c); continue; }
        todo.push(...[...o.list].reverse().sort((a, b) => trail.includes(a.to) - trail.includes(b.to)).map(x => Script.take(book, copy(S), x))); break;
      }
      if (OPS.includes(o.op)) {
        if (w && !w.c) { S.step++; settle(book, S, o, w); continue; }
        // 没有走过的路线：直接从那一段的开头推演，给流程图和「从这里开始读」用
        const at = Object.keys(book.labels).filter(l => book.labels[l] <= pc).pop(); if (pc < book.labels.free_start) break;
        todo.push(...(o.op === 'play' ? [settle(book, copy(S), o, {})] : [])); const T = copy(S); T.pc = book.labels[at]; T.trail.push(at); todo.push(T);
        // 先试这一段（@node）的开头，时段和服装才对得上；走不到再直接从标签开始
        const node = book.nodes.filter(n => n.pc <= pc).pop(), from = Object.keys(book.labels).find(l => book.labels[l] === node.pc); if (from && from !== 'free_start') todo.push(enter(book, copy(S), from, trail)); break;
      }
      S.pc++; Script.apply(book, S, o);
    }
    return null;
  };

  // ---------- 界面 ----------
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k !== undefined && k !== null)); return e; };
  const btn = (cls, fn, ...kids) => { const b = el('button', cls, ...kids); b.type = 'button'; b.onclick = e => { e.stopPropagation(); fn(b); }; return b; };
  const root = el('div'); root.id = 'roam'; root.hidden = true; const play = document.querySelector('#play'); play.prepend(root);
  let token = 0;
  function close() { token++; root.hidden = true; root.replaceChildren(); play.classList.remove('roaming'); }
  function mount(cls, ...kids) { root.className = cls; root.replaceChildren(...kids); root.hidden = false; play.classList.add('roaming'); play.classList.remove('clean'); }
  const canvas = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')); return cv; };
  // 图片包可能还没到，到了再画
  function paintLater(cv, fn) { const my = token; (function go() { if (my !== token) return; if (!fn(cv.getContext('2d'))) setTimeout(go, 350); })(); return cv; }
  const thumb = bg => paintLater(canvas(376, 212, c => { c.fillStyle = '#1b2a47'; c.fillRect(0, 0, 376, 212); }), c => { const im = Scenes.picture('bg', bg); if (!im) return false; const k = Math.max(376 / im.naturalWidth, 212 / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k; c.imageSmoothingQuality = 'high'; c.drawImage(im, (376 - w) / 2, (212 - h) / 2, w, h); return true; });
  // 头像：从立绘里裁出脸
  function head(id, wear, size = 96) {
    const cv = paintLater(canvas(size, size, () => {}), c => {
      const im = (wear && Scenes.picture(id, wear + '-smile')) || Scenes.picture(id, 'smile'), A = Art.CHARS[id].art; if (!im) return false;
      const k = im.naturalWidth / (A.rig.size || im.naturalWidth), r = 150 * k; c.imageSmoothingQuality = 'high'; c.fillStyle = '#26385c'; c.fillRect(0, 0, size, size); c.drawImage(im, A.cx * k - r, A.eyeY * k - r * 0.95, r * 2, r * 2, 0, 0, size, size); return true;
    });
    const w = el('span', 'head', cv); w.style.setProperty('--c', GAME.colors[id]); w.title = NAMES[id]; return w;
  }
  const lamps = i => el('span', 'lamps', ...SLOTS.map((s, k) => el('i', k === i ? 'on' : k < i ? 'past' : '', s)));

  function openMap(o, S, done) {
    const v = S.vars, last = o.args[0] === 'last', slot = slotOf(v), part = last ? 2 : slot % 3; view.part = part; const again = () => openMap(o, S, done);
    const wait = last ? waitingFor(v) : [];
    const spots = Object.entries(PLACES).map(([id, p]) => {
      const bg = p.bg[part], whos = last ? wait.filter(w => FINAL[w][0] === id) : bg ? here(v, id) : [], final = last && whos[0] && FINAL[whos[0]], open = last ? !!final || id === 'kotatsu' : !!bg;
      const tale = open && !last && whos.some(w => hasTale(v, w)), note = last ? (final ? final[2] : id === 'kotatsu' ? '和大家一起过除夕' : '今晚没有人') : bg ? '' : p.shut;
      const b = btn('spot' + (open ? '' : ' shut') + (tale || final ? ' tale' : ''), () => last ? done({ to: final ? final[1] : 'end_year' }, `最后一晚，去${p.name}`) : done({ at: id, to: 'free_place' }, `去${p.name}`),
        thumb(bg || p.bg.find(Boolean)), el('span', 'label', p.name, note ? el('small', '', note) : null), el('span', 'heads', ...whos.map(w => head(w, dress(w, id)))), tale ? el('em', '', trial(v) ? '开庭' : '有故事') : final ? el('em', '', '在等你') : null);
      b.disabled = !open; b.style.left = p.xy[0] + 'px'; b.style.top = p.xy[1] + 'px'; b.setAttribute('aria-label', `${p.name}${whos.length ? '，' + whos.map(w => NAMES[w]).join('、') + '在这里' : ''}${note ? '，' + note : ''}`); return b;
    });
    const board = last ? el('div', 'board', el('h3', '', '小黑板'), el('p', '', '今晚没有人写去向。'), el('p', '', '只有一行粉笔字：「地图的背面，自己画。」'))
      : el('div', 'board', el('h3', '', '小黑板'), ...['xu', 'xinghe', 'sumian'].map((id, i) => { const p = el('p', '', el('b', '', NAMES[id]), PLAN[slot].say[i]); p.style.setProperty('--c', GAME.colors[id]); return p; }));
    mount('map', el('div', 'when', el('strong', '', last ? '12 月 30 日' : DAYS[v.day || 1]), last ? el('span', 'lamps', el('i', 'on', '最后一晚')) : lamps(part)), board,
      btn('note', () => notebook(S, again), '翻开手账'), el('p', 'left', last ? '想去哪里，就去哪里。' : `还有 ${9 - slot} 个时段。和人说话会过掉一个时段，看东西不会。`), ...spots);
  }
  function openPlace(o, S, done) {
    const v = S.vars, id = v.at, p = PLACES[id], who = here(v, id), again = () => openPlace(o, S, done);
    const dots = (trial(v) && id === 'kotatsu' ? [] : p.looks).map(([x, y, name, label, after, key]) => {
      const seen = v['seen_' + label] || 0, got = key === 'day' ? (v.day || 1) >= 2 : key && v[key]; const b = btn('dot' + (seen ? ' seen' : ''), () => done({ to: got ? after : label, set: { ['seen_' + label]: 1 } }, `看${name}`), el('i'), el('span', '', name)); b.style.left = x + 'px'; b.style.top = y + 'px'; return b;
    });
    const acts = trial(v) && id === 'kotatsu' ? [btn('go tale', () => done({ to: 'pudding' }, '出庭'), '出庭辩护', el('small', '', '过掉这个时段'))]
      : who.map(w => { const [label, tale] = talk(v, w), b = btn('go' + (tale ? ' tale' : ''), () => done({ to: label }, `找${NAMES[w]}`), `找${NAMES[w]}`, el('small', '', tale ? '支线 · 过掉这个时段' : '聊几句 · 过掉这个时段')); b.style.setProperty('--c', GAME.colors[w]); return b; });
    if (!who.length) acts.push(btn('go', () => done({ to: 'free_idle' }, '坐一会儿'), '在这里坐一会儿', el('small', '', '过掉这个时段')));
    mount('place', el('div', 'when', el('strong', '', p.name), lamps(slotOf(v) % 3)), ...dots, el('div', 'acts', ...acts, btn('go plain', () => done({ to: 'free_hub' }, '回到地图'), '回到地图', el('small', '', '不花时间')), btn('go plain', () => notebook(S, again), '手账')));
  }
  function notebook(S, back) {
    const v = S.vars, names = Script.parse(window.ROAM_STORY).nodes, tale = l => names.find(n => n.pc >= parsed.labels[l]); // 章节名取自剧本里的 @node
    const pages = Object.keys(NAMES).map(id => {
      const [k, h] = KEYS[id], n = v[k] || 0, love = Math.min(10, v[h] || 0), d = el('div', 'leaf', el('header', '', head(id, null, 120), el('div', '', el('h4', '', Art.CHARS[id].name === NAMES[id] ? NAMES[id] : NAMES[id]), el('span', 'love', '♥'.repeat(love), el('i', '', '♥'.repeat(10 - love))))),
        ...TALES[id].map((_, i) => { const node = tale(`${id}_side${i + 1}`); return i < n ? el('p', 'done', el('b', '', node.name), node.note) : i === n ? el('p', 'next', el('b', '', '下一章'), missed(v, id, i) ? '这一次错过了时间，下次早一点来。' : HINTS[id][i]) : el('p', 'lock', el('b', '', '？'), '读完上一章以后出现'); }), el('p', n >= 2 ? 'next' : 'lock', el('b', '', '最后一晚'), n >= 2 ? '她会等你。' : '读完两章以后，她会等你。'));
      d.style.setProperty('--c', GAME.colors[id]); return d;
    });
    const keep = [['it_pen', '刻着 C 的铅笔头'], ['it_star', '写着「搭档备用」的星星别针'], ['it_yuzu', '早市大叔送的柚子']].map(([k, n]) => el('li', v[k] ? 'got' : '', v[k] ? n : '还没有找到')); if (v.card) keep.push(el('li', 'got', `一张卡片：「${v.card}」`));
    mount('book', el('div', 'sheet', el('header', '', el('h3', '', '手账'), btn('', back, '合上')), el('div', 'leaves', ...pages), el('div', 'keep', el('b', '', '口袋里的东西'), el('ul', '', ...keep))));
  }
  const parsed = Script.parse(window.ROAM_STORY);

  // ---------- 小游戏 ----------
  // 每个游戏拿到 done(变量) 就结束；都可以跳过
  const frame = (title, sub, done, ...kids) => el('div', 'game', el('header', '', el('h3', '', title), el('p', '', sub), btn('skip', () => done({}), '跳过')), ...kids);
  const GAMES = {
    // 红笔：点出告示里的错字，改正后的五个字连起来是一句话
    proof(done) {
      const LINES = [['光线不够名亮的书架，请自备手电。', '名', '明'], ['晚上九点开门，全添候着，睡不着就来。', '添', '天'], ['旧书可以卖给我，夜可以只来烤火。', '夜', '也'], ['借走的书，年前请还回赖。', '赖', '来'], ['有话想对谁说，就写在页边把。', '把', '吧']];
      const NO = ['那个字没有错。它很努力的。', '再看看？红笔也是会痛的。', '……你刚刚圈掉的，是我最喜欢的一个字。'];
      let left = LINES.length, miss = 0; const tip = el('p', 'tip', '知遥：慢慢来，今天不计时。');
      const sheet = el('div', 'sheet', el('h4', '', '本店年末告示'), ...LINES.map(([s, bad, good], i) => { let hit = false; return el('p', '', el('b', '', '一二三四五'[i] + '、'), ...[...s].map(ch => /[，。]/.test(ch) ? ch : btn('ch', b => {
        if (b.classList.contains('hit')) return; if (ch !== bad || hit) { tip.textContent = '知遥：' + NO[miss++ % NO.length]; b.classList.add('no'); setTimeout(() => b.classList.remove('no'), 500); return; }
        hit = true; b.classList.add('hit'); b.append(el('ins', '', good)); Sound.se('page'); tip.textContent = --left ? `知遥：找到一个。还剩 ${left} 个。` : '知遥：全找到了。……不要从上往下读。'; if (!left) end.hidden = false;
      }, ch))); }));
      const end = btn('go', () => done({ proof: miss }), '交卷'); end.hidden = true; return frame('红笔', '圈出五个错字，每一行有一个。', done, sheet, el('footer', '', tip, end));
    },
    // 铅字：反着的字，挑三块排成一句话
    type(done) {
      const SETS = [['雪', '灯', '粥', '你'], ['下得很大', '还亮着', '又糊了', '正好在这里'], ['请多盛一碗', '请不要改错字', '请不要走太快', '请给我回信']], pick = [null, null, null];
      const card = el('p', 'card', '今夜，＿＿，＿＿。'), end = btn('go', () => { const n = (pick[0] === 3 && pick[1] === 3 ? 1 : 0) + (pick[2] >= 2 ? 1 : 0); done({ cute: n, card: text() }); }, '摇一下，印出来'); end.disabled = true;
      const text = () => `今夜，${SETS[0][pick[0]] || '＿'}${SETS[1][pick[1]] || '＿＿'}，${SETS[2][pick[2]] || '＿＿'}。`;
      const rows = SETS.map((set, r) => el('div', 'types', ...set.map((w, i) => btn('lead', b => { pick[r] = i; for (const x of b.parentNode.children) x.classList.toggle('on', x === b); card.textContent = text(); end.disabled = pick.includes(null); Sound.se('cup'); }, el('span', '', w))))); for (const r of rows) for (const b of r.children) b.setAttribute('aria-label', b.textContent);
      return frame('铅字盘', '铅字是反的。每排挑一块，拼成一句话。', done, ...rows, el('footer', '', card, end));
    },
    // 拔针：按她的话推出顺序。针直接插在立绘上
    pins(done) {
      const PINS = [['blue', '蓝', 833, 583], ['red', '红', 532, 419], ['white', '白', 400, 590], ['green', '绿', 696, 610], ['yellow', '黄', 674, 392]], ORDER = ['blue', 'red', 'white', 'green', 'yellow'];
      const OOPS = ['斗篷滑下来，罩住了她的头。「……我说什么来着！」重新别好，再来。', '「呀——！是那根！不是这根！」重新别好，再来。', '人台倒向了她，她倒向了人台。重新别好，再来。'];
      let n = 0, miss = 0; const tip = el('p', 'tip', '星禾：快点！我的手要断了！'), list = PINS.map(([id, name, x, y]) => { const b = btn('pin ' + id, () => {
        if (ORDER[n] === id) { n++; b.classList.add('out'); b.disabled = true; Sound.se('pop'); tip.textContent = ['', '星禾：手放下来了！活过来了！', '星禾：对，它们是一对的！', '星禾：呼……下摆自由了。', '星禾：最后一根……轻、轻一点。', '拔完了。她还仰着头，没有动。'][n]; if (n === 5) end.hidden = false; }
        else { tip.textContent = OOPS[miss++ % OOPS.length]; n = 0; Sound.se('flurry'); for (const k of list) { k.classList.remove('out'); k.disabled = false; } }
      }, el('i'), el('span', '', name)); b.style.left = x + 'px'; b.style.top = y + 'px'; b.setAttribute('aria-label', name + '色的针'); return b; });
      const end = btn('go', () => done({ pins: miss }), '收好针'); end.hidden = true;
      const f = frame('拔针', '按星禾说的顺序，一根一根拔。', done, el('ul', 'said', ...['「先拔蓝的，不然我的手放不下来！」', '「红的要紧跟着蓝的，它们是一对。」', '「白的没拔之前，绿的不许碰！」', '「黄的在领口，留到最后。……会痒。」'].map(s => el('li', '', s))), ...list, el('footer', '', tip, end)); f.classList.add('over'); return f;
    },
    // 杯柄：转到四十五度时停下，一共三只
    cup(done) {
      const slow = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.45 : 1, V = [46, 68, 92], my = token; let k = 0, good = 0, a = 0, dir = 1, held = false, last = performance.now();
      const tip = el('p', 'tip', '木绵：第一只。请。'), stop = btn('go', () => {
        if (held) { if (k === 3) return done({ cup: good }); held = false; a = 0; dir = 1; stop.textContent = '停'; tip.textContent = ['', '木绵：第二只。会快一点。', '木绵：第三只。……请呼吸。'][k]; return; }
        const deg = Math.round(a), off = Math.abs(deg - 45), hit = off <= 5; held = true; k++; if (hit) good++; Sound.se(hit ? 'cup' : 'drip');
        tip.textContent = '木绵：' + (off === 0 ? '四十五度。……完美。请让我多看一会儿。' : hit ? `${deg} 度。在误差范围内。合格。` : off <= 12 ? `${deg} 度。很接近。但是，它不是四十五度。` : `${deg} 度。……这只杯子，想去别的地方。`); stop.textContent = k === 3 ? '端过去' : '下一只';
      }, '停'), cv = canvas(620, 400, () => {}); cv.onclick = e => { e.stopPropagation(); if (!held) stop.click(); }; // 点杯子也能停
      (function spin() {
        if (my !== token) return; requestAnimationFrame(spin); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (!held) { a += dir * V[Math.min(k, 2)] * slow * dt; if (a > 90) { a = 90; dir = -1; } if (a < 0) { a = 0; dir = 1; } }
        const c = cv.getContext('2d'); c.clearRect(0, 0, 620, 400); c.save(); c.translate(280, 180);
        const wood = c.createLinearGradient(-280, -180, 340, 220); wood.addColorStop(0, '#5b3527'); wood.addColorStop(1, '#3a2019'); c.fillStyle = wood; c.fillRect(-280, -180, 620, 400);
        c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.arc(8, 14, 142, 0, TAU); c.fill(); c.fillStyle = '#f6f1e8'; c.beginPath(); c.arc(0, 0, 140, 0, TAU); c.fill(); c.strokeStyle = '#c9a45c'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 130, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(192,120,60,.7)'; c.setLineDash([8, 8]); c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(Math.PI / 4) * 208, Math.sin(Math.PI / 4) * 208); c.stroke(); c.setLineDash([]); c.fillStyle = '#ffd79a'; c.font = '600 22px sans-serif'; c.fillText('45°', 158, 178);
        c.save(); c.rotate(a * Math.PI / 180); c.strokeStyle = '#fffdf8'; c.lineWidth = 20; c.beginPath(); c.ellipse(112, 0, 34, 26, 0, 0, TAU); c.stroke(); c.strokeStyle = '#d9cbb5'; c.lineWidth = 2; c.beginPath(); c.ellipse(112, 0, 44, 36, 0, 0, TAU); c.stroke(); c.restore();
        c.fillStyle = '#fffdf8'; c.beginPath(); c.arc(0, 0, 96, 0, TAU); c.fill(); c.fillStyle = '#8a5433'; c.beginPath(); c.arc(0, 0, 82, 0, TAU); c.fill(); c.fillStyle = '#c98e5c'; c.beginPath(); c.arc(0, 0, 74, 0, TAU); c.fill();
        c.fillStyle = '#fbeedb'; c.beginPath(); c.moveTo(0, 46); c.bezierCurveTo(-72, 0, -40, -54, 0, -20); c.bezierCurveTo(40, -54, 72, 0, 0, 46); c.fill(); c.restore();
      })();
      return frame('四十五度', '杯柄转到虚线上的时候，按「停」。一共三只。', done, cv, el('footer', '', tip, stop));
    },
    // 申诉：可以一直重抽，但是前面的也算数
    lots(done) {
      const L = [['末吉', '等的人会来。会晚一点。', '木绵：不服。'], ['末吉', '同上。', '木绵：……「同上」？'], ['吉', '失物，在原来的地方。', '木绵：我没有丢东西。……头饰在头上。'], ['末吉', '不要着急。', '木绵：我没有着急。请快一点。'], ['凶', '咖啡会偏苦。', '木绵：这是诽谤。'], ['小吉', '甜的东西，适合两个人吃。', '木绵：……这一张，先单独收好。'], ['末吉', '你又来了。', '木绵：它认识我了。'], ['大吉', '背面写着：捡到的人，请还给十二号签筒。', '木绵：……不是我的。人，要诚实。']];
      let n = 0; const paper = el('div', 'lot'), tip = el('p', 'tip'), rack = el('div', 'rack'), more = btn('go', () => draw(), '再申诉一次');
      const draw = () => { const [big, small, say] = L[n++]; if (paper.firstChild) rack.append(el('span', '', paper.firstChild.textContent)); paper.replaceChildren(el('b', '', big), el('p', '', small)); tip.textContent = say; Sound.se('page'); if (n === L.length) { more.disabled = true; more.textContent = '签筒空了'; } }; draw();
      return frame('签文申诉', '重抽不限次数，但是前面的也都算数。', done, paper, rack, el('footer', '', tip, more, btn('go plain', () => done({ lot: n }), '接受判决')));
    },
  };

  // ---------- 地图的画面 ----------
  const view = { part: 0 }, stills = {};
  const TONE = [['#a9c4e4', '#dfe9f5', '#f4f7fb', '#8fa9c9', '#c4d3e6'], ['#2c2f5c', '#7a5f8c', '#8d8fbb', '#3a3a66', '#5d5f92'], ['#0c1730', '#22395f', '#3b527e', '#14223f', '#2a4068']]; // 天、远处、雪地、远山、近山，按上午、傍晚、深夜
  const TRACK = [[1310, 330], [1130, 330], [1010, 372], [830, 372], [775, 470], [800, 612], [960, 640], [1130, 660], [1310, 640]];
  function rail(c) { c.beginPath(); c.moveTo(...TRACK[0]); for (let i = 1; i < TRACK.length - 1; i++) { const [x, y] = TRACK[i], [p, q] = TRACK[i + 1]; c.quadraticCurveTo(x, y, i === TRACK.length - 2 ? p : (x + p) / 2, i === TRACK.length - 2 ? q : (y + q) / 2); } }
  function mapStill(part) {
    if (stills[part]) return stills[part]; const [sky, far, snow, hill, near] = TONE[part], night = part > 0;
    return (stills[part] = canvas(W * 2, H * 2, c => {
      c.scale(2, 2); let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, sky); g.addColorStop(0.2, far); g.addColorStop(0.34, snow); g.addColorStop(1, near); c.fillStyle = g; c.fillRect(0, 0, W, H);
      let s = 7; const q = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      for (const [y, col, amp] of [[150, hill, 80], [210, near, 50]]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, 330); c.lineTo(0, y); for (let x = 0; x <= W; x += 80) c.quadraticCurveTo(x + 40, y - q() * amp, x + 80, y - q() * amp * 0.4); c.lineTo(W, 330); c.fill(); }
      g = c.createLinearGradient(0, 200, 0, 330); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, snow); c.fillStyle = g; c.fillRect(0, 200, W, 130); c.fillStyle = snow; c.globalAlpha = 0.55; c.fillRect(0, 328, W, H); c.globalAlpha = 1;
      // 小路、电车轨道
      c.lineCap = 'round'; c.strokeStyle = night ? 'rgba(10,18,40,.35)' : 'rgba(120,145,180,.45)'; c.lineWidth = 26; c.setLineDash([]); c.beginPath(); c.moveTo(540, 590); c.quadraticCurveTo(700, 650, 830, 590); c.moveTo(1010, 372); c.quadraticCurveTo(1090, 330, 1130, 262); c.stroke();
      rail(c); c.strokeStyle = night ? 'rgba(12,16,34,.55)' : 'rgba(110,120,150,.5)'; c.lineWidth = 20; c.setLineDash([4, 11]); c.stroke(); c.setLineDash([]); for (const w of [13, 9]) { rail(c); c.strokeStyle = w === 13 ? (night ? '#a9b4d6' : '#6d7896') : (night ? '#46547f' : '#dfe6f1'); c.lineWidth = w; c.stroke(); }
      // 树
      for (let i = 0; i < 34; i++) { const x = q() < 0.5 ? 320 + q() * 960 : 780 + q() * 500, y = 345 + q() * 350, k = 0.5 + (y - 340) / 420; if (x < 780 && y < 640) continue; c.fillStyle = night ? '#1b3150' : '#6f93a8'; for (let j = 0; j < 3; j++) { c.beginPath(); c.moveTo(x, y - (46 - j * 12) * k); c.lineTo(x - (9 + j * 5) * k, y - (22 - j * 12) * k); c.lineTo(x + (9 + j * 5) * k, y - (22 - j * 12) * k); c.fill(); } c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.moveTo(x, y - 46 * k); c.lineTo(x - 6 * k, y - 30 * k); c.lineTo(x + 6 * k, y - 30 * k); c.fill(); }
      // 书店这栋楼的剖面：上层是工作间和客厅，下层是书店和白昼
      c.fillStyle = 'rgba(8,12,28,.32)'; c.beginPath(); c.ellipse(539, 566, 260, 22, 0, 0, TAU); c.fill(); c.fillStyle = '#4b2f2b'; c.fillRect(326, 168, 426, 392); c.fillStyle = '#6a443a'; c.fillRect(336, 178, 406, 372); c.fillStyle = '#3a2422'; c.fillRect(326, 352, 426, 10); c.fillRect(534, 168, 10, 392);
      c.fillStyle = '#2b2436'; c.beginPath(); c.moveTo(292, 176); c.lineTo(400, 92); c.lineTo(678, 92); c.lineTo(786, 176); c.fill(); c.fillStyle = '#f7f9fe'; c.beginPath(); c.moveTo(286, 170); c.quadraticCurveTo(330, 120, 398, 84); c.quadraticCurveTo(540, 74, 680, 84); c.quadraticCurveTo(748, 120, 792, 170); c.quadraticCurveTo(760, 178, 738, 160); c.quadraticCurveTo(640, 140, 539, 144); c.quadraticCurveTo(430, 140, 340, 162); c.quadraticCurveTo(316, 180, 286, 170); c.fill();
      c.fillStyle = '#4a3430'; c.fillRect(626, 48, 30, 48); c.fillStyle = '#f7f9fe'; c.fillRect(621, 42, 40, 10);
      if (night) for (const [x, y, r] of [[539, 330, 330], [900, 262, 190], [900, 470, 190], [1130, 530, 130], [1130, 180, 130]]) { const l = c.createRadialGradient(x, y, 0, x, y, r); l.addColorStop(0, 'rgba(255,196,120,.34)'); l.addColorStop(1, 'rgba(255,196,120,0)'); c.fillStyle = l; c.fillRect(x - r, y - r, r * 2, r * 2); }
    }));
  }
  const bez = (u) => { const n = TRACK.length - 1, i = Math.min(n - 1, Math.floor(u * n)), k = u * n - i, a = TRACK[i], b = TRACK[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  BG.map = { name: '小镇地图', draw(c, t) {
    c.drawImage(mapStill(view.part), 0, 0, W, H);
    for (let i = 0; i < 7; i++) { const u = (t * 0.12 + i / 7) % 1; c.fillStyle = `rgba(255,255,255,${0.22 * Math.sin(u * Math.PI)})`; c.beginPath(); c.arc(641 + Math.sin(t * 0.7 + i) * 8 + u * 26, 42 - u * 60, 7 + u * 15, 0, TAU); c.fill(); }
    // 沿着二号线来回开的小电车
    const u = 0.5 - 0.5 * Math.cos(t * 0.09), [x, y] = bez(u), [x2, y2] = bez(Math.min(1, u + 0.01)); c.save(); c.translate(x, y - 12); c.rotate(Math.atan2(y2 - y, x2 - x)); if (Math.abs(Math.atan2(y2 - y, x2 - x)) > Math.PI / 2) c.scale(1, -1);
    Art.rr(c, -27, -13, 54, 25, 5); c.fillStyle = '#a8413c'; c.fill(); c.fillStyle = '#f3e3c2'; c.fillRect(-27, -9, 54, 10); c.fillStyle = view.part ? '#ffd98c' : '#56718f'; for (let i = 0; i < 4; i++) c.fillRect(-22 + i * 12, -8, 8, 8); c.fillStyle = '#fff'; c.fillRect(-25, -15, 50, 3); c.restore();
    c.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { const a = (i * 0.618) % 1, b = (i * 0.377) % 1, z = (i * 0.211) % 1; c.globalAlpha = 0.35 + z * 0.5; c.beginPath(); c.arc((a * 1320 + Math.sin(t * 0.5 + i) * 18 + 1320) % 1320 - 20, (b * 760 + t * (18 + z * 34)) % 760 - 20, 1 + z * 2.2, 0, TAU); c.fill(); } c.globalAlpha = 1;
  } };

  // ---------- 新动态 CG 的分镜稿 ----------
  // 现在用已有的立绘和背景拼出构图、运镜和动作；画好以后，把同名图片（k_dark-0 等）放进 ART_PACK.cg，就会自动换成正式画
  const soft = (c, x, y, r, col, a = 1, mode = 'lighter') => { c.save(); c.globalCompositeOperation = mode; c.globalAlpha = a; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); };
  const actor = (c, id, v, t, x, bg, near, turn = 0) => Scenes.drawSprite(c, id, { expr: v.expr, outfit: v.wear, talk: v.talk ? 1 : 0, turn }, t, x, bg, 1, near);
  const cut = c => { c.save(); c.fillStyle = 'rgba(9,14,27,.55)'; c.fillRect(104, 84, 74, 28); c.fillStyle = '#ffd79a'; c.font = '15px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('分镜稿', 141, 99); c.restore(); };
  const flame = t => 0.86 + 0.08 * Math.sin(t * 9) + 0.06 * Math.sin(t * 5.3 + 1);
  Object.assign(CG, {
    k_dark: { title: '暖桌底下的嫌疑人', char: 'xu', camera: [[640, 360, 1], [660, 330, 1.12], 14], variants: [{ name: '一片漆黑' }, { name: '烛光', expr: 'shy', wear: 'knit' }, { name: '不还给你', expr: 'tender', wear: 'knit', close: 1 }], draw(c, t, v) {
      Scenes.drawBG(c, 'kotatsu', t); const f = flame(t);
      if (!v.expr) {
        c.fillStyle = 'rgba(5,7,20,.86)'; c.fillRect(-40, -40, W + 80, H + 80); soft(c, 760, 290, 330, 'rgba(90,120,190,.22)');
        // 黑暗里只看得见三双眼睛；右边那双一直不敢看你
        for (const [x, y, k, look, name] of [[300, 330, 1, 0.5, 0], [560, 300, 0.95, 0.1, 1], [905, 345, 1.05, -1, 2]]) { const shut = (t + k * 7) % (name === 2 ? 1.7 : 3.4) < 0.14, jolt = name === 0 ? Math.sin(t * 13) * 2 : 0; for (const e of [-1, 1]) { c.save(); c.translate(x + e * 30 * k + jolt, y); c.fillStyle = '#f4f1ea'; c.beginPath(); c.ellipse(0, 0, 19 * k, (shut ? 2.5 : 23) * k, 0, 0, TAU); c.fill(); if (!shut) { c.fillStyle = ['#c98a1e', '#4a7dc4', '#7a62b8'][name]; c.beginPath(); c.arc(look * 7, name === 2 ? 5 : 0, 10 * k, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(look * 7 - 3, -4, 3, 0, TAU); c.fill(); } c.restore(); } if (name === 2) soft(c, x, y + 38, 70, 'rgba(255,110,120,.55)', 0.5 + 0.3 * Math.sin(t * 3)); }
      } else {
        actor(c, 'xu', v, t, v.close ? 690 : 760, 'kotatsu', v.close ? 1.15 : 0.55, -0.25);
        c.save(); c.globalCompositeOperation = 'multiply'; const g = c.createRadialGradient(330, 560, 60, 420, 470, 860); g.addColorStop(0, '#ffdca8'); g.addColorStop(0.5, '#d09a80'); g.addColorStop(1, '#2a2650'); c.fillStyle = g; c.fillRect(-40, -40, W + 80, H + 80); c.restore();
        soft(c, 300, 560, 520, 'rgba(255,160,70,.5)', f); c.fillStyle = '#f3e6cf'; c.fillRect(286, 590, 28, 150); c.save(); c.translate(300, 588); c.scale(1, f * 1.1); c.fillStyle = '#ffb347'; c.beginPath(); c.moveTo(0, -52); c.quadraticCurveTo(17, -18, 0, 2); c.quadraticCurveTo(-17, -18, 0, -52); c.fill(); c.fillStyle = '#fff3c9'; c.beginPath(); c.ellipse(0, -12, 5, 12, 0, 0, TAU); c.fill(); c.restore();
        for (let i = 0; i < 12; i++) { const u = (t * 0.06 + i * 0.083) % 1; soft(c, 240 + (i * 83) % 420 + Math.sin(t + i) * 18, 640 - u * 520, 5, 'rgba(255,205,130,.9)', Math.sin(u * Math.PI) * 0.8); }
      }
      cut(c);
    } },
    k_roof: { title: '两只手的口袋', char: 'xinghe', camera: [[640, 350, 1.12], [640, 360, 1], 12], variants: [{ name: '一整个镇子的灯', expr: 'tender', wear: 'casual' }, { name: '余量一厘米', expr: 'shy', wear: 'casual', close: 0.7 }, { name: '录取通知', expr: 'closed', wear: 'casual', close: 1.15 }, { name: '嘴巴是热的', expr: 'laugh', wear: 'casual', close: 0.7 }], draw(c, t, v) {
      let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1330'); g.addColorStop(0.55, '#2a3f73'); g.addColorStop(1, '#5d6ea4'); c.fillStyle = g; c.fillRect(-60, -60, W + 120, H + 120);
      for (let i = 0; i < 70; i++) { const x = (i * 197) % 1300, y = (i * 83) % 300; c.fillStyle = `rgba(255,255,255,${0.25 + 0.5 * Math.abs(Math.sin(t * 0.8 + i))})`; c.fillRect(x, y, 2, 2); }
      const dx = Math.sin(t * 0.12) * 10; c.fillStyle = '#1b2a54'; c.beginPath(); c.moveTo(-60, 420); for (let x = -60; x <= 1340; x += 100) c.quadraticCurveTo(x + 50, 330 - (x * 7) % 60, x + 100, 390); c.lineTo(1340, 720); c.lineTo(-60, 720); c.fill();
      for (let i = 0; i < 26; i++) { const x = -40 + i * 54 + dx, h = 60 + (i * 37) % 70, y = 560 - h; c.fillStyle = i % 2 ? '#18244a' : '#141e40'; c.fillRect(x, y, 50, h + 200); c.fillStyle = '#e9eefb'; c.fillRect(x - 3, y - 7, 56, 9); for (let j = 0; j < 4; j++) if ((i * 5 + j * 3) % 4) { c.fillStyle = `rgba(255,205,125,${v.close > 1 ? 0.35 + 0.65 * Math.abs(Math.cos(t * 0.9)) : 0.55 + 0.4 * Math.sin(t * 0.7 + i + j)})`; c.fillRect(x + 8 + (j % 2) * 20, y + 14 + (j >> 1) * 22, 12, 13); } }
      soft(c, 640, 560, 700, 'rgba(255,190,120,.22)'); actor(c, 'xinghe', v, t, v.close ? 640 : 700, 'street', v.close || 0.25, v.close ? 0 : -0.5);
      g = c.createLinearGradient(0, 610, 0, 720); g.addColorStop(0, '#f4f7ff'); g.addColorStop(1, '#a9b7dc'); c.fillStyle = g; if (!v.close) { c.beginPath(); c.moveTo(-40, 640); c.quadraticCurveTo(300, 600, 640, 632); c.quadraticCurveTo(980, 660, 1320, 618); c.lineTo(1320, 780); c.lineTo(-40, 780); c.fill(); }
      c.fillStyle = '#fff'; for (let i = 0; i < 120; i++) { const z = (i * 0.37) % 1; c.globalAlpha = 0.4 + z * 0.5; c.beginPath(); c.arc((i * 131 + Math.sin(t * 0.6 + i) * 26 - t * 10 * z + 9000) % 1340 - 30, (i * 71 + t * (30 + z * 60)) % 770 - 25, 1.4 + z * 3.4, 0, TAU); c.fill(); } c.globalAlpha = 1; cut(c);
    } },
    k_sugar: { title: '只下在吧台里的雪', char: 'sumian', camera: [[640, 330, 1.14], [640, 360, 1], 8], variants: [{ name: '三，二……', expr: 'panic', fall: 1 }, { name: '接住', expr: 'surprise', near: 0.8 }, { name: '没有测', expr: 'tender', near: 1.15 }], draw(c, t, v) {
      c.save(); c.translate(640, 400); c.rotate(v.fall ? -0.1 + Math.sin(t * 5) * 0.015 : -0.06); c.scale(1.12, 1.12); c.translate(-640, -400); Scenes.drawBG(c, 'cafe', t); c.restore();
      c.save(); c.translate(640, 640); c.rotate(v.fall ? 0.2 + Math.sin(t * 5) * 0.02 : 0.13); c.translate(-640, -640); actor(c, 'sumian', v, t, 640, 'cafe', v.near || 0.35, 0.2); c.restore();
      if (v.fall) { c.save(); c.translate(860, 150 + Math.sin(t * 2) * 10); c.rotate(-0.9 + Math.sin(t * 2) * 0.1); Art.rr(c, -46, -62, 92, 124, 14); c.fillStyle = 'rgba(232,242,252,.85)'; c.fill(); c.fillStyle = '#8a5a3c'; c.fillRect(-50, -74, 100, 18); c.fillStyle = '#5b3b2c'; c.font = '20px sans-serif'; c.textAlign = 'center'; c.fillText('糖粉', 0, 10); c.restore(); soft(c, 800, 250, 210, 'rgba(255,255,255,.7)', 0.8, 'source-over'); }
      soft(c, 640, 90, 520, 'rgba(255,205,140,.35)'); c.fillStyle = '#fff'; for (let i = 0; i < 320; i++) { const z = (i * 0.29) % 1, y = (i * 53 + t * (26 + z * 52) * (v.fall ? 3 : 1)) % 780 - 30; c.globalAlpha = (0.35 + z * 0.5); c.beginPath(); c.arc((i * 97) % 1300 - 10 + Math.sin(t * 0.8 + i) * 16, y, 1 + z * 2.6, 0, TAU); c.fill(); } c.globalAlpha = 1; cut(c);
    } },
    k_ticket: { title: '回程票', char: 'sumian', camera: [[640, 440, 1.16], [640, 350, 1.02], 11], variants: [{ name: '两张票', expr: 'shy' }, { name: '放在吧台上', expr: 'tender', near: 0.5 }, { name: '旁边是空的', expr: 'tender', near: 0.75 }], draw(c, t, v) {
      Scenes.drawBG(c, 'cafe', t); actor(c, 'sumian', v, t, 640, 'cafe', v.near || 0.3);
      const y = 610 + Math.sin(t * 1.4) * 4; for (const [x, r, a, b, on] of [[540, -0.12, '冬灯 → 东京', '一月七日', v.near ? 0.55 : 1], [748, 0.1, '东京 → 冬灯', '一月十日　19:40 着', 1]]) { c.save(); c.translate(x, y); c.rotate(r + Math.sin(t * 1.1 + x) * 0.01); c.globalAlpha = on; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 18; Art.rr(c, -118, -58, 236, 116, 8); c.fillStyle = '#e9f0e4'; c.fill(); c.shadowBlur = 0; c.fillStyle = '#4c6b57'; c.fillRect(-118, -58, 236, 12); c.fillStyle = '#23342b'; c.textAlign = 'center'; c.font = '600 28px serif'; c.fillText(a, 0, 6); c.font = '17px sans-serif'; c.fillText(b, 0, 38); c.restore(); }
      if (v.near) soft(c, 748, y, 240, 'rgba(255,214,140,.4)', 0.7 + 0.3 * Math.sin(t * 2)); cut(c);
    } },
  });
  GAME.cgs.push('k_dark', 'k_roof', 'k_sugar', 'k_ticket');

  window.Roam = {
    takes: o => OPS.includes(o.op), settle, close,
    open(o, S, done) { token++; if (o.op === 'map') openMap(o, S, done); else if (o.op === 'place') openPlace(o, S, done); else mount('playing', GAMES[o.args[0]](set => done({ set }))); },
    PLACES, PLAN, TALES, talk, waitingFor, GAMES, // 给测试用
  };
})();
