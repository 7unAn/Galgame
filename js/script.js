/* 剧本解析与检查，浏览器和测试共用。 */
(function (root) {
  'use strict';
  // 配音文件名：角色 id 加台词哈希，改动日语台词后会自动对应新文件
  const voiceId = (id, ja) => { let h = 5381; for (let i = 0; i < ja.length; i++) h = (h * 33 ^ ja.charCodeAt(i)) >>> 0; return id + '-' + h.toString(36); };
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
      const part = m ? m[3].split(/\s*‖\s*/) : [];
      ops.push(m ? { op: 'say', who: m[1], expr: m[2], text: part[0], ja: part[1], tone: part[2], line } : { op: 'say', who: '', text: s, line });
    });
    return { ops, labels, errors };
  }
  root.Script = { parse, voiceId, COND: /^(\w+)>=(\d+)$/ };
})(typeof window === 'undefined' ? globalThis : window);
