'use strict';
// Match tools/voice-lines.js. The project supplies both the parser and the ID algorithm.
// Only load trusted project files. Node vm is not a security boundary.
const fs = require('node:fs');
const vm = require('node:vm');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const read = path => fs.readFileSync(path, 'utf8');

function extract(source) {
  const w = { document: { createElement: () => ({getContext: () => ({})}) },
    console: { log: console.error, warn: console.warn, error: console.error } };
  w.window = w;
  vm.createContext(w);
  const run = (code, filename) => vm.runInContext(code, w, {filename, timeout: 8000});
  run(read('js/art.js'), 'js/art.js');
  run(read('js/script.js'), 'js/script.js');
  if (source.rows) {
    for (const row of source.rows) {
      if (row.id !== w.Script.voiceId(row.who, row.ja))
        throw Error('快照 ID 与当前 Script.voiceId 不一致，请改用对应 Git 版本的剧本');
    }
    return source.rows;
  }
  run(source.js, 'js/story-bookstore.js');
  const ids = new Map(w.GAME.chars.map(c => [w.Art.CHARS[c].name, c]));
  if (ids.size !== w.GAME.chars.length) throw Error('角色名称重复');
  const {ops, labels, errors} = w.Script.parse(w.GAME.story);
  if (errors.length) throw Error(errors.join('\n'));
  const at = new Map(Object.entries(labels).map(([name, pc]) => [pc, name]));
  const rows = [];
  let label = '';
  for (const [pc, o] of ops.entries()) {
    if (at.has(pc)) label = at.get(pc);
    if (!o.ja) continue;
    const who = ids.get(o.who);
    if (!who) throw Error('未知配音角色 ' + o.who + '，剧本行 ' + o.line);
    rows.push({id:w.Script.voiceId(who, o.ja), who, zh:o.text, ja:o.ja,
      tone:o.tone ?? '', expr:o.expr ?? '', label, line:o.line});
  }
  return rows;
}
process.stdout.write(JSON.stringify(input.map(extract)));
