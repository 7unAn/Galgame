/* 用电脑上已有的 Chrome 打开游戏，把剧情 CG 逐张点开截图，看有没有缺图和报错。不用安装任何东西（Node 22+）。
   node tests/look.js <bookstore.html 的路径> <截图文件夹> [CG 编号,…]
   例：node tests/look.js game/bookstore.html work/shots k_dark,k_roof,k_sugar,k_ticket
   不写编号就看全部。浏览器用的是临时的用户资料夹，不会碰到平时的存档。找不到 Chrome 时，把路径写进环境变量 CHROME。 */
'use strict';
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { pathToFileURL } = require('node:url');
const [, , page, out, only] = process.argv;
if (!page || !out) { console.error('用法：node tests/look.js <bookstore.html 的路径> <截图文件夹> [CG 编号,…]'); process.exit(2); }
const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
if (!CHROME) { console.error('没有找到 Chrome'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 启动浏览器，返回 { send, on, close }；send 发一条调试指令并等结果 */
async function open() {
  const args = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'look-')), '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=1280,720', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean), 'about:blank'];
  const child = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((done, fail) => {
    let text = ''; const timer = setTimeout(() => fail(Error('Chrome 30 秒内没有启动')), 30000);
    child.stderr.on('data', d => { text += d; const m = text.match(/DevTools listening on (ws:\S+)/); if (m) { clearTimeout(timer); done(m[1]); } });
    child.on('exit', code => { clearTimeout(timer); fail(Error(`Chrome 退出了（${code}）\n${text.slice(-600)}`)); });
  });
  const ws = new WebSocket(url), waiting = new Map(), hooks = []; let id = 0;
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(Error('连不上 Chrome')); });
  ws.onmessage = e => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w[1](Error(m.error.message)) : w[0](m.result); } else for (const h of hooks) h(m); };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => { waiting.set(++id, [done, fail]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  return { send, on: h => hooks.push(h), close: () => { ws.close(); child.kill(); } };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await open(), problems = [];
  try {
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true }), send = (m, p) => b.send(m, p, sessionId);
    b.on(m => {
      if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map(a => a.value ?? a.description).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url || ''}`);
    });
    const run = async code => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const until = async (code, seconds, what) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) if (await run(`return !!(${code})`)) return; throw Error(`等了 ${seconds} 秒，${what}`); };
    const shot = async name => { const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(data, 'base64')); };
    for (const d of ['Runtime', 'Page', 'Log']) await send(d + '.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: pathToFileURL(path.resolve(page)).href });
    await until(`document.querySelector('#title [data-act=gallery]')?.disabled === false`, 60, '标题还不能点'); await shot('00-标题');
    await until('window.Later && Later.done()', 180, '图片包还没有全部载入');
    // 剧情会用到的图是不是都在包里
    const missing = await run(`const P = window.ART_PACK || {}, lack = [];
      for (const id of GAME.cgs) Scenes.CG[id].variants.forEach((_, i) => { if (!P.cg?.[id + '-' + i]) lack.push('cg/' + id + '-' + i); });
      for (const id in GAME.actors) for (const w of ['', ...(GAME.wears?.[id] || [])]) for (const n of ['normal', 'smile', 'tender', 'laugh', 'shy', 'tease', 'serious', 'surprise', 'sad', 'closed', 'pout', 'sulk', 'jito', 'dizzy', 'dot', 'bliss', 'proud', 'panic', 'teary', 'talk1', 'talk2']) if (!P[id]?.[(w && w + '-') + n]) lack.push(id + '/' + (w && w + '-') + n);
      return lack;`);
    console.log(missing.length ? `缺 ${missing.length} 张图：${missing.join('、')}` : '剧情用到的图都在包里');
    const ids = (only ? only.split(',') : await run('return [...GAME.cgs]')), names = await run('return Object.fromEntries(GAME.cgs.map(id => [id, Scenes.CG[id].title]))'); let n = 0;
    for (const id of ids) {
      if (!names[id]) { problems.push(`没有编号是 ${id} 的 CG`); continue; }
      await run(`document.querySelector('[data-act=gallery]').click(); document.querySelector('#body .unlock')?.click(); await new Promise(r => setTimeout(r, 100));
        const tile = [...document.querySelectorAll('#body button')].find(b => b.textContent.includes(${JSON.stringify(names[id])})); if (!tile) throw Error('鉴赏里没有「${names[id]}」'); tile.click();`);
      const count = await run(`return document.querySelectorAll('#vvars button').length`);
      for (let i = 0; i < count; i++) {
        await run(`document.querySelectorAll('#vvars button')[${i}].click()`);
        const drawn = `((window.ART_PACK || {}).cg || {})['${id}-${i}'] ? Scenes.picture('cg', '${id}-${i}') : true`;
        await until(drawn, 20, `${id}-${i} 还没解码好`); await sleep(1200); await shot(`${String(++n).padStart(2, '0')}-${id}-${i}`);
      }
      await run(`document.querySelector('#viewer [data-act=vback]').click()`);
    }
    console.log(`截图 ${n} 张，在 ${path.resolve(out)}`);
    if (missing.length) process.exitCode = 1;
  } catch (e) { problems.push(e.message); }
  if (problems.length) { console.log('有问题：\n' + [...new Set(problems)].join('\n')); process.exitCode = 1; } else console.log('没有报错');
  b.close();
})();
