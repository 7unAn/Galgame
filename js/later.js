/* 图片包：开场只等标题图，其余等标题出来以后在后台载入。接下来剧情要用的先载（Later.soon）；读得比下载快、读档或跳到后面时，引擎会先等那一段要用的包（Later.miss / need）。 */
(function () {
  'use strict';
  // [文件, 图片组, 名字的开头]。新加的 CG 放进哪个文件，就把编号写到哪一行。写错了也读得到，只是要多等同组的其他包
  const FILES = [
    ['assets/bg/pack.js', 'bg', /^(?!black$)/], ['assets/xinghe/pack.js', 'xinghe', /^[^-]+$/], ['assets/sumian/pack.js', 'sumian', /^[^-]+$/], ['assets/xu/pack.js', 'xu', /^[^-]+$/], // 背景和三个人平时的立绘，按出场先后
    ['assets/cg/pack.js', 'cg', /^(hotpot|page|snow)-/], ['assets/cg/pack2.js', 'cg', /^(fitting|latte|rules)-/], ['assets/cg/near.js', 'cg', /^(collar|foam|scarf)-/], ['assets/wear/pack.js', 'xu', /^knit-/], ['assets/wear/pack2.js', 'xinghe', /^casual-/],
    ['assets/cg/pack3.js', 'cg', /^(morning|tram|press|stage|shrine)-/], ['assets/cg/near2.js', 'cg', /^(lap|paint|ribbon)-/], ['assets/wear/pack3.js', 'sumian', /^coat-/], ['assets/cg/roam.js', 'cg', /^k_/],
  ];
  const CORE = FILES.slice(0, 4).map(f => f[0]), PATIENCE = 45000, jobs = {}, ended = {}, urgent = new Set(); let wanted = [];
  const progress = new EventTarget();
  const watch = (fn, signal) => progress.addEventListener('pack', fn, { signal });
  function finish(src) { ended[src] = 1; progress.dispatchEvent(new Event('pack')); }
  const load = src => jobs[src] || (jobs[src] = new Promise(done => { const s = document.createElement('script'); s.src = src; s.onload = s.onerror = () => { finish(src); done(); }; document.body.append(s); }));
  const has = (g, n) => !!((window.ART_PACK || {})[g] || {})[n];
  /** 这张图在哪个还没到的包里；已经有了、没有这张图或者等过了，返回 null */
  const miss = (g, n) => { if (has(g, n)) return null; const f = FILES.find(f => f[1] === g && f[2].test(n)); return f && !ended[f[0]] ? { src: f[0], g, n } : null; };
  /** 马上载入这个包，到了以后再等图片解码好。最多等 45 秒；背景和平时的立绘没有替代的画面，多等一会儿 */
  const need = ({ src, g, n }) => { urgent.add(src); const seen = (async () => { await load(src); for (const f of FILES) if (f[1] === g && !has(g, n)) await load(f[0]); for (let i = 0; i < 60 && has(g, n) && !Scenes.picture(g, n); i++) await new Promise(r => setTimeout(r, 50)); await Scenes.warm([g + '/' + n]); })(); return Promise.race([seen, new Promise(r => setTimeout(() => { if (!ended[src]) finish(src); r(); }, CORE.includes(src) ? PATIENCE * 4 : PATIENCE))]); };
  /** 接下来要用的包（miss 的结果，按先后）排到最前面；ready：背景和平时的立绘都到了 */
  const soon = list => { wanted = list.map(m => m.src); }, ready = new Promise(done => watch(() => { if (CORE.every(src => ended[src])) done(); }));
  // 语音包：first.js 只有第一个选项之前的十几句，最先下；其余每人一个，等背景和立绘到了再下，接下来谁先说话就先下谁的。没有这些文件时（本机版）读单独的 mp3；包还在路上时先不出声
  const VOICES = ['xinghe', 'xu', 'sumian'], pack = who => `assets/voice/pack/${who}.js`, whose = src => src.split('/').slice(-2)[0], idOf = src => src.split('/').pop().replace(/\.\w+$/, ''); let cast = [], hurry; const soonHeard = new Promise(r => { hurry = r; });
  const voiceWait = src => !(window.VOICE_PACK || {})[idOf(src)] && VOICES.includes(whose(src)) && !ended[pack(whose(src))];
  /** 接下来每一步的语音，没有的是空的，还没配音的不算。十几步之内就要用、又不在 first.js 里（读档、跳转），就不等立绘了 */
  const speak = list => { const lack = src => src && (window.VOICE_ENV || {})[idOf(src)] && voiceWait(src); cast = list.filter(lack).map(whose); if (ended[pack('first')] && list.slice(0, 12).some(lack)) hurry(); };
  const nextVoice = () => [...cast, ...VOICES].find(who => !jobs[pack(who)]);
  window.Later = { miss, need, watch, soon, speak, ready, voiceWait, done: () => FILES.every(f => ended[f[0]]), FILES };
  (async () => { for (let src; (src = wanted.find(s => !jobs[s]) || (FILES.find(f => !jobs[f[0]]) || [])[0]);) { await load(src); await Promise.all([...urgent].map(load)); } })(); // 有人在等的包先下完，再接着下别的
  if (window.VOICE_ENV) (async () => { await load(pack('first')); await Promise.race([ready, soonHeard]); while (nextVoice()) { await Promise.all([...urgent].map(load)); await load(pack(nextVoice())); } })(); // 和 CG 包同时进行；有人在等图片时先让图片
})();
