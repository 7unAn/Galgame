/* 导出全部日语台词，供语音合成使用。运行：node tools/voice-lines.js > voice-lines.json；加 --all 连自由行动的台词一起导出 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), canvas = () => ({ getContext: () => ({}) });
const w = { document: { createElement: canvas }, console }; w.window = w; vm.createContext(w);
for (const f of ['js/art.js', 'js/script.js', 'js/story-bookstore.js', ...(process.argv.includes('--all') ? ['js/story-roam.js'] : [])]) vm.runInContext(read(f), w);
const ids = Object.fromEntries(w.GAME.chars.map(c => [w.Art.CHARS[c].name, c])), out = {};
for (const o of w.Script.parse(w.GAME.story).ops) if (o.ja) { const id = ids[o.who], v = w.Script.voiceId(id, o.ja); out[v] = { file: `assets/voice/${id}/${v}.mp3`, who: id, ja: o.ja, tone: o.tone, zh: o.text }; }
console.log(JSON.stringify(Object.values(out), null, 1));
