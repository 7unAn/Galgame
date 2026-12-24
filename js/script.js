/* 剧本解析与检查，浏览器和测试共用。 */
(function (root) {
  'use strict';
  function parse(src) {
    const ops = [], labels = {}, errors = [];
    src.split(/\r?\n/).forEach((raw, n) => {
      const s = raw.trim(), line = n + 1; let m; if (!s || s.startsWith('//')) return;
      if ((m = s.match(/^#\s*(\S+)$/))) { if (labels[m[1]] !== undefined) errors.push(`第 ${line} 行：标签 ${m[1]} 重复`); labels[m[1]] = ops.length; return; }
      if (s[0] === '@') { const [cmd, ...args] = s.slice(1).split(/\s+/); ops.push({ op: cmd, args, rest: s.slice(cmd.length + 1).trim(), line }); return; }
      if (s[0] === '*') {
        m = s.match(/^\*\s*(.+?)\s*->\s*(\S+)(?:\s*\|\s*(\w+)([+-]\d+))?$/); if (!m) { errors.push(`第 ${line} 行：选项格式有误`); return; }
        const c = { text: m[1], to: m[2], key: m[3], add: Number(m[4] || 0) }, last = ops[ops.length - 1];
        if (last && last.op === 'choice' && last.end === line - 1) { last.list.push(c); last.end = line; } else ops.push({ op: 'choice', list: [c], line, end: line }); return;
      }
      m = s.match(/^([^：（(「」，。！？…]{1,8})(?:\((\w+)\))?：(.+)$/);
      ops.push(m ? { op: 'say', who: m[1], expr: m[2], text: m[3], line } : { op: 'say', who: '', text: s, line });
    });
    return { ops, labels, errors };
  }
  root.Script = { parse, COND: /^(\w+)>=(\d+)$/ };
})(typeof window === 'undefined' ? globalThis : window);
