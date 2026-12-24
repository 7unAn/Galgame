/* 自定义动态 CG：读取 assets/custom/manifest.js，把视频、序列帧、分层图片接入同一个播放器。 */
(function () {
  'use strict';
  const { W, H, CG } = Scenes, BASE = 'assets/custom/', TAU = Math.PI * 2;
  function image(src) { const im = new Image(); im.onerror = () => { im.failed = true; }; im.src = BASE + src; return im; }
  const ready = im => im && im.complete && im.naturalWidth > 0;
  function cover(c, m, w, h) { const s = Math.max(W / w, H / h); c.drawImage(m, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s); }
  function message(c, text) { c.fillStyle = '#10151f'; c.fillRect(0, 0, W, H); c.fillStyle = '#c9d4e4'; c.font = '26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H / 2); }
  function framesOf(v) { if (Array.isArray(v.src)) return v.src; const out = []; for (let i = v.from; i <= v.to; i++) out.push(v.src.replace('{n}', String(i).padStart(v.pad || 0, '0'))); return out; }

  const TYPES = {
    image: { load: v => ({ im: image(v.src) }), draw(c, r) { return ready(r.im) ? (cover(c, r.im, r.im.naturalWidth, r.im.naturalHeight), true) : r.im.failed ? null : false; } },
    frames: {
      load: v => ({ ims: framesOf(v).map(image) }),
      draw(c, r, t, v) { if (r.ims.some(i => i.failed)) return null; if (!r.ims.every(ready)) return false; const im = r.ims[Math.floor(t * (v.fps || 12)) % r.ims.length]; cover(c, im, im.naturalWidth, im.naturalHeight); return true; },
    },
    video: {
      load(v) { const el = document.createElement('video'); el.muted = v.sound !== true; el.loop = v.loop !== false; el.playsInline = true; el.preload = 'auto'; const r = { el }; el.onerror = () => { r.failed = true; }; el.src = BASE + v.src; return r; },
      draw(c, r, t, v, ctl) {
        if (r.failed) return null; const el = r.el; r.used = performance.now();
        if (el.playbackRate !== ctl.speed) el.playbackRate = ctl.speed;
        if (ctl.playing && el.paused && !el.ended) el.play().catch(() => {}); else if (!ctl.playing && !el.paused) el.pause();
        if (el.readyState < 2) return false; cover(c, el, el.videoWidth, el.videoHeight); return true;
      },
    },
    layers: {
      load: v => ({ ims: v.layers.map(l => image(l.src)) }),
      draw(c, r, t, v) {
        if (r.ims.some(i => i.failed)) return null; if (!r.ims.every(ready)) return false;
        v.layers.forEach((l, i) => {
          const im = r.ims[i], m = l.motion || {}, w = l.w || im.naturalWidth, h = l.h || im.naturalHeight, [px, py] = m.pivot || [w / 2, h];
          const u = Math.sin((t / (m.period || 4)) * TAU + (m.phase || 0)), a = m.amp || 0;
          if (m.type === 'blink' && (t + (m.phase || 0)) % (m.period || 4) > 0.14) return;
          c.save(); c.translate((l.x || 0) + px, (l.y || 0) + py);
          if (m.type === 'sway') c.rotate(u * a * Math.PI / 180);
          if (m.type === 'breathe') c.scale(1 - u * a * 0.3, 1 + u * a);
          if (m.type === 'float') c.translate(0, u * a);
          if (m.type === 'drift') c.translate(u * a, 0);
          if (l.alpha !== undefined) c.globalAlpha *= l.alpha;
          c.drawImage(im, -px, -py, w, h); c.restore();
        });
        return true;
      },
    },
  };
  const ctl = { playing: true, speed: 1 };
  const errors = [], videos = [];
  for (const g of window.CUSTOM_CGS || []) {
    const T = TYPES[g.type];
    if (!T || !g.id || CG[g.id] || !(g.variants || []).length) { errors.push(`自定义 CG「${g.id || '未命名'}」配置有误：检查 type、variants，且 id 不能重复`); continue; }
    const res = [];
    CG[g.id] = Object.assign({}, g, { custom: true, title: g.title || g.id, draw(c, t, v) {
      const src = g.variants.find(x => x.name === v.name) || g.variants[0], i = g.variants.indexOf(src);
      if (!res[i]) { res[i] = T.load(src); if (res[i].el) videos.push(res[i]); }
      const ok = T.draw(c, res[i], t, src, ctl);
      if (ok === null) message(c, `素材加载失败：${g.title || g.id} · ${src.name || i + 1}，请检查 assets/custom/ 里的文件名`); else if (!ok) message(c, '素材载入中…');
    } });
  }
  if (errors.length) console.warn(errors.join('\n'));
  // 不再显示的视频自动暂停并回到开头
  setInterval(() => videos.forEach(r => { if (!r.el.paused && performance.now() - (r.used || 0) > 500) { r.el.pause(); r.el.currentTime = 0; } }), 500);
  window.CustomCG = { ctl, errors };
})();
