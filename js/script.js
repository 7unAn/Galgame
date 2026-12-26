/* 剧本的解析和推演，浏览器和测试共用。 */
(function (root) {
  'use strict';
  // 配音文件名：角色 id 加台词哈希，改动日语台词后会自动对应新文件
  const voiceId = (id, ja) => { let h = 5381; for (let i = 0; i < ja.length; i++) h = (h * 33 ^ ja.charCodeAt(i)) >>> 0; return id + '-' + h.toString(36); };
  function parse(src) {
    const ops = [], labels = {}, nodes = [], errors = [];
    src.split(/\r?\n/).forEach((raw, n) => {
      const s = raw.trim(), line = n + 1; let m; if (!s || s.startsWith('//')) return;
      if ((m = s.match(/^#\s*(\S+)$/))) { if (labels[m[1]] !== undefined) errors.push(`第 ${line} 行：标签 ${m[1]} 重复`); labels[m[1]] = ops.length; return; }
      // 流程图上的一格，只是标记，不算一条指令，加减都不会影响旧存档
      if ((m = s.match(/^@node\s+([^|]+)\|(.+)$/))) { nodes.push({ pc: ops.length, name: m[1].trim(), note: m[2].trim(), line }); return; }
      if (s[0] === '@') { const [cmd, ...args] = s.slice(1).split(/\s+/); ops.push({ op: cmd, args, rest: s.slice(cmd.length + 1).trim(), line }); return; }
      if (s[0] === '*') {
        m = s.match(/^\*\s*(.+?)\s*->\s*(\S+)(?:\s*\|\s*(\w+)([+-]\d+))?$/); if (!m) { errors.push(`第 ${line} 行：选项格式有误`); return; }
        const c = { text: m[1], to: m[2], key: m[3], add: Number(m[4] || 0) }, last = ops[ops.length - 1];
        if (last && last.op === 'choice' && last.end === line - 1) { last.list.push(c); last.end = line; } else ops.push({ op: 'choice', list: [c], line, end: line }); return;
      }
      m = s.match(/^([^：（(「」，。！？…]{1,8})(?:\((\w+)\))?：(.+)$/);
      const part = m ? m[3].split(/\s*‖\s*/) : [];
      ops.push(m ? { op: 'say', who: m[1], expr: m[2], text: part[0], ja: part[1], tone: part[2], line } : { op: 'say', who: '', text: s, line });
    });
    return { ops, labels, nodes, errors };
  }

  // 每条指令让画面变成什么样。正式播放和推演共用这一份，所以跳回某一句时，画面和当时一样
  const COND = /^(\w+)>=(\d+)$/;
  const fresh = () => ({ pc: 0, wear: {}, bg: 'black', cg: null, chars: [], bgm: null, vars: { lin: 0, gu: 0 }, title: '', trail: [] });
  const go = (book, S, label) => { S.pc = book.labels[label]; S.trail.push(label); };
  const take = (book, S, c) => { if (c.key) S.vars[c.key] = (S.vars[c.key] || 0) + c.add; go(book, S, c.to); return S; };
  const STATE = {
    bg(S, [id]) { S.bg = id; S.cg = S.shot = S.near = null; S.shut = S.snow = false; },
    cg(S, [id, v]) { S.shut = false; if (id === 'off') { S.cg = S.shot = null; return; } if (!S.cg || S.cg[0] !== id) S.shot = null; S.cg = [id, Number(v || 0)]; },
    // 推镜头：@cam face 1.8 6 beat 表示 6 秒推到脸上放大 1.8 倍，并带心跳；@cam off 3 拉回
    cam(S, a) { S.shot = a[0] === 'off' ? null : { at: a[0], z: Number(a[1] || 1.6), beat: a.includes('beat') }; },
    // CG 里的人慢慢闭上眼睛：@eyes shut，@eyes open；换画面时自动睁开
    eyes(S, [v]) { S.shut = v === 'shut'; },
    // 白天的窗外也飘起雪：@snow on，@snow off；换背景时自动停
    snow(S, [v]) { S.snow = v === 'on'; },
    // 立绘走近：@near xu，@near off
    near(S, [id]) { S.near = id === 'off' ? null : id; },
    show(S, [id, expr, x]) { const old = S.chars.find(c => c.id === id); if (old) { old.expr = expr; if (x) old.x = Number(x); } else S.chars.push({ id, expr: expr || 'normal', x: Number(x || 640) }); },
    wear(S, [id, set]) { S.wear = { ...S.wear, [id]: set === 'default' ? undefined : set }; },
    hide(S, [id]) { S.near = null; S.chars = id === 'all' ? [] : S.chars.filter(c => c.id !== id); },
    bgm(S, [id]) { S.bgm = id; },
    title(S, a, rest) { S.title = rest.split('|')[0]; },
    jump(S, [label], rest, book) { go(book, S, label); },
    if(S, [cond, label], rest, book) { const m = cond.match(COND); if ((S.vars[m[1]] || 0) >= Number(m[2])) go(book, S, label); },
  };
  function apply(book, S, o) {
    if (o.op === 'say') { const ch = S.chars.find(c => c.id === book.names[o.who]); if (ch && o.expr) ch.expr = o.expr; } else if (STATE[o.op]) STATE[o.op](S, o.args, o.rest, book);
  }
  /** 从故事开头推演到第 pc 条，返回那一刻的画面、服装、音乐和好感，走不到时返回 null。遇到选项先走 trail 里出现过的标签 */
  function trace(book, pc, trail = []) {
    const first = fresh(), todo = [first], seen = new Set(); go(book, first, 'start');
    while (todo.length) {
      for (const S = todo.pop(); ;) {
        const o = book.ops[S.pc], key = S.pc + JSON.stringify(S.vars); if (S.pc === pc) return S;
        if (!o || o.op === 'ending' || seen.has(key)) break; seen.add(key);
        if (o.op === 'choice') { todo.push(...[...o.list].reverse().sort((a, b) => trail.includes(a.to) - trail.includes(b.to)).map(c => take(book, JSON.parse(JSON.stringify(S)), c))); break; }
        S.pc++; apply(book, S, o);
      }
    }
    return null;
  }
  root.Script = { parse, voiceId, COND, fresh, take, apply, trace };
})(typeof window === 'undefined' ? globalThis : window);
