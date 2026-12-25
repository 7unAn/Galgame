// 从 js/cg-art.js 的眼睛和嘴的位置算出 tools/cg-boxes.txt，打在线包时只保留这些地方的清晰画面。
// 用法：node tools/cg-boxes.js
const fs = require('fs'), path = require('path'), at = (...p) => path.join(__dirname, ...p);
global.window = {}; require(at('..', 'js', 'cg-art.js'));
const box = ([cx, cy, w, h, a = 0]) => { // 倾斜的椭圆占的方框
  const W = Math.hypot(w * Math.cos(a), h * Math.sin(a)), H = Math.hypot(w * Math.sin(a), h * Math.cos(a));
  return [Math.floor(cx - W), Math.floor(cy - H), Math.ceil(W * 2), Math.ceil(H * 2)];
};
const lines = [];
for (const [key, art] of Object.entries(window.CG_ART)) {
  const cast = art.cast || [art], eyes = cast.flatMap(p => p.eyes || []), mouths = cast.filter(p => p.mouth).map(p => p.mouth);
  if (eyes.length) lines.push(`${key}-closed ${JSON.stringify(eyes.map(box))}`);
  if (mouths.length) lines.push(`${key}-talk ${JSON.stringify(mouths.map(box))}`);
}
fs.writeFileSync(at('cg-boxes.txt'), lines.join('\n') + '\n'); console.log(`写好 ${lines.length} 行`);
