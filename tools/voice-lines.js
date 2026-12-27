/* 导出主线的日语台词，供语音合成使用。运行：node tools/voice-lines.js > voice-lines.json
   加 --all 时连自由行动一起导出，并标出 opening（第一天的台词），tools/voice-pack.py 用它找开场要先下的句子。 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), canvas = () => ({ getContext: () => ({}) });
const all = process.argv.includes('--all');
const w = { document: { createElement: canvas }, console }; w.window = w; vm.createContext(w);
for (const f of ['js/art.js', 'js/script.js', 'js/story-bookstore.js', ...(all ? ['js/story-roam.js'] : [])]) vm.runInContext(read(f), w);
const ids = Object.fromEntries(w.GAME.chars.map(c => [w.Art.CHARS[c].name, c])), out = {};
let opening = true, days = 0; // 到第二张日期卡或者第一个选项为止
for (const o of w.Script.parse(w.GAME.story).ops) if (o.op === 'choice' || o.op === 'title' && ++days > 1) opening = false; else if (o.ja) { const id = ids[o.who], v = w.Script.voiceId(id, o.ja); out[v] = { file: `assets/voice/${id}/${v}.mp3`, who: id, ja: o.ja, tone: o.tone, zh: o.text, ...(all && { opening }) }; }
console.log(JSON.stringify(Object.values(out), null, 1));
