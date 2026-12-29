/* 音乐与音效全部由 WebAudio 实时合成，不含任何音频文件；女主角的配音是 assets/voice 里的 mp3。 */
(function () {
  'use strict';
  let ac, master, bgmBus, seBus, noiseBuf, timer, cur = null, step = 0, next = 0, rainGain, seaGain, score, soon;
  const vol = { bgm: 0.6, se: 0.7, voice: 0.9 };
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  // 下面是《雨停之前》的配乐；《夜航书店》先载入 js/bgm.js，换用那里的同名曲子。
  // 每首曲子：速度、和弦（MIDI 音高）、旋律、环境声强度
  const TRACKS = {
    snow: { bpm: 58, rain: 0, sea: 0.12, chords: [[45, 57, 64, 71], [41, 57, 60, 67], [48, 55, 64, 71], [43, 57, 62, 66]], mel: [83, 0, 0, 79, 0, 76, 0, 0, 78, 0, 0, 74, 71, 0, 0, 0] },
    press: { bpm: 82, rain: 0, sea: 0.05, chords: [[43, 55, 62, 66], [40, 55, 59, 67], [48, 55, 60, 64], [38, 54, 57, 62]], mel: [74, 0, 78, 0, 79, 0, 74, 71, 0, 72, 0, 76, 0, 74, 0, 0] },
    rain: { bpm: 60, rain: 0.5, sea: 0.1, chords: [[45, 57, 60, 64], [41, 53, 57, 64], [48, 55, 60, 67], [43, 55, 59, 62]], mel: [76, 0, 72, 0, 0, 71, 69, 0, 72, 0, 67, 0, 0, 0, 71, 0] },
    warm: { bpm: 74, rain: 0.18, sea: 0, chords: [[41, 57, 60, 64], [43, 55, 59, 65], [40, 55, 59, 62], [45, 55, 60, 64]], mel: [72, 0, 76, 77, 0, 74, 0, 71, 67, 0, 71, 0, 76, 0, 72, 0] },
    sea: { bpm: 88, rain: 0.42, sea: 0.5, chords: [[38, 50, 57, 65], [34, 50, 58, 65], [41, 53, 60, 69], [36, 52, 60, 67]], mel: [69, 0, 0, 74, 0, 77, 0, 76, 72, 0, 0, 69, 67, 0, 64, 0] },
    dawn: { bpm: 68, rain: 0, sea: 0.28, chords: [[48, 60, 64, 71], [43, 59, 62, 67], [45, 57, 60, 67], [41, 57, 60, 65]], mel: [79, 0, 76, 0, 74, 0, 71, 72, 0, 76, 0, 79, 81, 0, 79, 0] },
  };
  function init() {
    if (ac) { ac.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); master = ac.createDynamicsCompressor(); master.connect(ac.destination);
    bgmBus = ac.createGain(); seBus = ac.createGain(); bgmBus.connect(master); seBus.connect(master); setVol({});
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    rainGain = ambient('bandpass', 2600, 0.5); seaGain = ambient('lowpass', 380, 0.4);
    const lfo = ac.createOscillator(), depth = ac.createGain(); lfo.frequency.value = 0.13; depth.gain.value = 160; lfo.connect(depth).connect(seaGain.filter.frequency); lfo.start();
    if (window.BGM) score = window.BGM.create(ac, bgmBus); else timer = setInterval(tick, 120);
    if (cur) play(cur, true);
  }
  function ambient(type, f, q) { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(bgmBus); s.start(); g.filter = fl; return g; }
  function note(m, at, len, g, type = 'sine', bus = bgmBus) { const o = ac.createOscillator(), e = ac.createGain(); o.type = type; o.frequency.value = hz(m); e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(g, at + Math.min(0.03 + len * 0.1, 0.4)); e.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(e).connect(bus); o.start(at); o.stop(at + len + 0.05); }
  function tick() {
    const T = TRACKS[cur]; if (!T || ac.state !== 'running') return;
    const beat = 60 / T.bpm / 2; if (next < ac.currentTime - 1) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.4) {
      const i = step % 32, ch = T.chords[(i / 8) | 0];
      if (i % 8 === 0) ch.forEach((n, k) => note(n, next, beat * 9, k ? 0.045 : 0.09, 'triangle'));
      if (i % 2 === 0) note(ch[1 + (i / 2) % 3] + 12, next, beat * 3, 0.03);
      const m = T.mel[i % 16]; if (m && (step % 128) >= 32) { note(m, next, beat * 4, 0.07); note(m + 12, next, beat * 2, 0.014); }
      step++; next += beat;
    }
  }
  function play(id, force) {
    if (id === cur && !force) return; cur = id; if (!ac) return;
    // 快进和切地点时会连着换好几首，只起最后那一首
    if (score) { clearTimeout(soon); soon = setTimeout(() => { if (window.BGM.TRACKS[id]) score.play(id); else score.stop(); }, 120); return; }
    const T = TRACKS[id] || { rain: 0, sea: 0 };
    step = 0; next = ac.currentTime + 0.3; rainGain.gain.setTargetAtTime(T.rain * 0.16, ac.currentTime, 0.8); seaGain.gain.setTargetAtTime(T.sea * 0.5, ac.currentTime, 0.8);
  }
  function burst(type, f0, f1, len, g) { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), e = ac.createGain(), t = ac.currentTime; s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + len); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(fl).connect(e).connect(seBus); s.start(t, Math.random()); s.stop(t + len + 0.05); }
  const SE = {
    click() { note(88, ac.currentTime, 0.08, 0.06, 'sine', seBus); },
    door() { burst('lowpass', 500, 90, 0.3, 0.7); }, radio() { burst('bandpass', 1900, 2600, 0.35, 0.4); },
    thunder() { burst('lowpass', 300, 40, 2.6, 1.4); }, power() { note(45, ac.currentTime, 0.6, 0.3, 'triangle', seBus); burst('lowpass', 800, 60, 0.4, 0.5); },
    match() { burst('highpass', 2500, 5000, 0.5, 0.25); }, blow() { burst('bandpass', 900, 350, 0.5, 0.4); }, switch() { burst('highpass', 3000, 2000, 0.05, 0.5); },
    bell() { const t = ac.currentTime; [0, 0.28].forEach(d => { note(88, t + d, 0.9, 0.12, 'sine', seBus); note(100, t + d, 0.5, 0.05, 'sine', seBus); }); },
    page() { burst('highpass', 1800, 4200, 0.28, 0.22); }, cup() { note(91, ac.currentTime, 0.25, 0.1, 'triangle', seBus); note(98, ac.currentTime + 0.03, 0.18, 0.05, 'sine', seBus); },
    step() { [0, 420, 840].forEach(d => setTimeout(() => burst('bandpass', 1500, 500, 0.16, 0.32), d)); }, press() { [0, 620, 1240].forEach(d => setTimeout(() => { burst('lowpass', 420, 90, 0.22, 0.8); burst('bandpass', 2400, 1200, 0.08, 0.2); }, d)); },
    pop() { const t = ac.currentTime; note(79, t, 0.07, 0.1, 'triangle', seBus); note(91, t + 0.05, 0.12, 0.09, 'triangle', seBus); },
    flurry() { const t = ac.currentTime; [88, 84, 88, 84].forEach((n, i) => note(n, t + i * 0.06, 0.06, 0.07, 'triangle', seBus)); },
    huff() { burst('bandpass', 760, 320, 0.2, 0.35); }, drip() { const t = ac.currentTime; note(96, t, 0.1, 0.06, 'sine', seBus); note(89, t + 0.11, 0.2, 0.06, 'sine', seBus); },
    dizzy() { const t = ac.currentTime; [83, 79, 83, 79, 76].forEach((n, i) => note(n, t + i * 0.13, 0.16, 0.06, 'sine', seBus)); }, twinkle() { const t = ac.currentTime; [96, 100, 103].forEach((n, i) => note(n, t + i * 0.07, 0.35, 0.05, 'sine', seBus)); },
    heart() { [0, 0.27].forEach((d, i) => { const t = ac.currentTime + d, o = ac.createOscillator(), e = ac.createGain(); o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(i ? 0.3 : 0.46, t + 0.014); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(e).connect(seBus); o.start(t); o.stop(t + 0.24); }); },
    horn() { const t = ac.currentTime; [45, 52, 57].forEach(n => note(n, t, 2.2, 0.16, 'sawtooth', seBus)); },
  };
  function setVol(v) { Object.assign(vol, v); if (ac) { bgmBus.gain.value = vol.bgm; seBus.gain.value = vol.se; } if (voiceEl) voiceEl.volume = vol.voice; }
  // 逐句语音：文件不存在时静默跳过，连续两次失败后本次不再尝试
  let voiceEl = null, misses = 0; const ready = new Map();
  const duck = on => { if (!ac) return; const [low, down, up] = score ? [0.8, 0.5, 1.5] : [0.6, 0.12, 0.5]; bgmBus.gain.setTargetAtTime(vol.bgm * (on ? low : 1), ac.currentTime, on ? down : up); }; // 说话时音乐轻一点；新配乐本身平稳，只让一点，慢慢让
  // 在线版把每个人的语音合成一个文件（tools/voice-pack.py），编号对应 base64；包里没有的，照旧读单独的 mp3
  const idOf = src => src.split('/').pop().replace(/\.\w+$/, '');
  const open = src => { const id = idOf(src), b = (window.VOICE_PACK || {})[id], a = new Audio(); a.voice = id; a.preload = 'auto'; a.src = b ? URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'audio/mpeg' })) : src; return a; };
  const close = a => { if (a && a.src.startsWith('blob:')) URL.revokeObjectURL(a.src); };
  const Voice = {
    play(src) {
      Voice.stop(); if (misses > 1) return; const a = voiceEl = ready.get(src) || open(src), end = () => { close(a); if (voiceEl === a) { voiceEl = null; duck(false); } }; ready.delete(src);
      a.volume = vol.voice; a.onerror = () => { misses++; end(); }; a.onplaying = () => { misses = 0; duck(true); }; a.onended = end; a.play().catch(end);
    },
    // 提前载入接下来几句，点击后马上能听到
    prepare(list) { for (const src of list) if (!ready.has(src)) ready.set(src, open(src)); while (ready.size > 8) { const k = ready.keys().next().value; close(ready.get(k)); ready.delete(k); } },
    // 点得快、话没说完时，用不到 0.1 秒收住，不会“啪”地断掉
    stop() { if (!voiceEl) return; const a = voiceEl, v = a.volume; let k = 6; voiceEl = null; duck(false); const id = setInterval(() => { if (--k > 0) a.volume = v * k / 6; else { a.pause(); close(a); clearInterval(id); } }, 14); },
    busy: () => !!voiceEl,
    // 当前音量 0 到 1，供口型使用；数据由 tools/voice-env.py 生成，每秒 20 个，没有时返回 null
    level() { if (!voiceEl) return null; const e = (window.VOICE_ENV || {})[voiceEl.voice]; return e ? (parseInt(e[Math.floor(voiceEl.currentTime * 20)] || '0', 36) || 0) / 35 : null; },
  };
  window.Sound = { Voice, init, play, setVol, se(id) { if (ac && ac.state === 'running' && SE[id]) SE[id](); }, SE_IDS: Object.keys(SE), BGM_IDS: Object.keys(window.BGM ? window.BGM.TRACKS : TRACKS) };
})();
