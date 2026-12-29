/* 夜航书店 · 原创配乐。普通脚本，接到游戏已有的 bgmBus 即可。
 * play(id) 实时循环。schedule(id, from, to) 在音频时钟的 [from, to)
 * 内从曲首播放，单位为秒，一次排完。stop() 淡出并撤掉未来的音。 */
(function () {
  'use strict';

  // 每行是五条独立声部在此处的音高（MIDI，从低到高），不表示齐奏起音。
  // span 为每行的秒数，blend 为换音的重叠秒数。keys 单独记 [秒, 音高]。
  const TRACKS = {
    // 雪窗 · 从 B 的空五度和九音开始，中段让 D 大调短暂透出来。
    snow: {
      span: 7.5, blend: 4.2, width: 0.72,
      levels: [32, 26, 21, 17, 12], piano: 7,
      chords: [
        [47, 54, 61, 64, 69], [47, 54, 59, 62, 69],
        [45, 54, 59, 64, 69], [43, 54, 59, 62, 69],
        [43, 52, 59, 62, 67], [45, 52, 59, 62, 66],
        [45, 54, 57, 62, 64], [47, 54, 57, 62, 66],
        [50, 54, 57, 61, 66], [49, 52, 57, 61, 66],
        [47, 52, 59, 62, 66], [45, 52, 61, 64, 69]
      ],
      keys: [
        [3.6, 76], [11, 74], [20.2, 71], [26, 69], [35.4, 71],
        [43, 69], [49.5, 71], [57.6, 74], [64, 76], [71.8, 73],
        [79.2, 71], [86, 73]
      ]
    },

    // 排字台 · G 大调，两次上行经过 A、B 到 C，第二次把内声部也带上去。
    press: {
      span: 5, blend: 2.6, width: 0.58,
      levels: [31, 25, 22, 18, 14], piano: 8,
      chords: [
        [43, 50, 57, 59, 64], [45, 52, 57, 60, 64],
        [47, 55, 59, 62, 64], [48, 55, 59, 62, 64],
        [48, 55, 57, 60, 64], [47, 55, 57, 62, 66],
        [45, 52, 57, 62, 66], [45, 54, 57, 60, 64],
        [43, 55, 59, 62, 64], [45, 55, 60, 62, 64],
        [47, 55, 59, 62, 67], [48, 55, 60, 64, 67],
        [47, 55, 59, 64, 67], [45, 52, 60, 64, 67],
        [43, 52, 60, 62, 67], [42, 50, 57, 62, 64]
      ],
      keys: [
        [2.3, 71], [6.1, 72], [9.4, 71], [13.2, 69], [18, 67],
        [21.6, 69], [25.8, 71], [29.4, 69], [33.1, 66], [37.6, 69],
        [42.2, 67], [46.8, 69], [50.5, 71], [53.7, 74], [57.4, 72],
        [61.8, 71], [66.6, 72], [70.3, 69], [73.6, 67], [77.7, 69]
      ]
    },

    // 檐雨 · D 小调，低音两次下沉，第二次停在降 B 上，保留高处的 A。
    rain: {
      span: 8, blend: 4, width: 0.48, rain: 1.85,
      levels: [33, 26, 21, 17, 13], piano: 7,
      chords: [
        [50, 57, 60, 65, 69], [48, 55, 60, 64, 69],
        [46, 53, 60, 62, 69], [45, 53, 60, 64, 69],
        [43, 53, 58, 62, 67], [45, 52, 57, 62, 67],
        [46, 53, 57, 62, 65], [48, 55, 58, 62, 65],
        [50, 57, 60, 62, 65], [48, 55, 60, 64, 67],
        [46, 53, 60, 65, 69], [46, 53, 58, 62, 69]
      ],
      keys: [
        [4, 77], [10.2, 76], [19.1, 74], [27.4, 72], [37.5, 70],
        [45, 69], [51.7, 70], [60, 72], [68.6, 74], [75, 72],
        [85.4, 74], [92, 77]
      ]
    },

    // 暖灯 · 降 E 大调，三度和六度聚在中音区，钢琴轻声回应。
    warm: {
      span: 7, blend: 3.5, width: 0.42,
      levels: [32, 26, 22, 17, 13], piano: 8,
      chords: [
        [39, 51, 55, 58, 63], [41, 51, 56, 60, 63],
        [43, 51, 55, 58, 63], [44, 51, 55, 60, 63],
        [44, 53, 56, 60, 65], [46, 53, 58, 62, 65],
        [48, 55, 58, 63, 67], [46, 55, 58, 63, 67],
        [44, 51, 60, 63, 67], [43, 51, 58, 63, 65],
        [41, 51, 56, 60, 63], [41, 53, 56, 58, 62]
      ],
      keys: [
        [2.7, 67], [7.9, 68], [12.1, 65], [17.5, 67], [24.4, 70],
        [30.8, 68], [37, 70], [41, 72], [46.5, 70], [53.2, 67],
        [59, 68], [66.4, 70], [73, 68], [79.8, 65]
      ]
    },

    // 远岸 · F 与 C 之间的宽音程，顶声部的 G 横跨数次换和弦。
    sea: {
      span: 9, blend: 4.8, width: 1, sea: 4.1,
      levels: [33, 25, 20, 17, 12], piano: 7,
      chords: [
        [41, 48, 57, 65, 67], [41, 48, 55, 64, 67],
        [40, 48, 55, 62, 67], [38, 45, 53, 60, 67],
        [36, 43, 52, 60, 67], [38, 45, 53, 60, 65],
        [41, 48, 53, 62, 65], [43, 50, 53, 62, 69],
        [45, 52, 55, 60, 69], [43, 50, 55, 62, 70],
        [41, 48, 57, 62, 69], [41, 48, 55, 64, 69]
      ],
      keys: [
        [5.2, 72], [15, 76], [22.4, 74], [31, 72], [41.2, 74],
        [50, 69], [60.4, 72], [67.2, 74], [76, 76], [85.5, 74],
        [94.5, 72], [103.7, 69]
      ]
    },

    // 破晓 · 从升 C 小调向 A 大调展开，顶声部先落到 E 再级进到 A。
    dawn: {
      span: 6.5, blend: 3.2, width: 0.8,
      levels: [31, 25, 21, 18, 13], piano: 7.4,
      chords: [
        [49, 56, 59, 64, 68], [47, 56, 59, 63, 66],
        [45, 52, 59, 61, 64], [45, 54, 57, 61, 66],
        [47, 54, 57, 62, 66], [49, 56, 59, 64, 68],
        [50, 57, 61, 64, 69], [50, 57, 62, 66, 69],
        [49, 57, 61, 64, 69], [47, 54, 59, 62, 69],
        [47, 56, 59, 64, 68], [45, 52, 59, 64, 68]
      ],
      keys: [
        [3.1, 71], [9.6, 73], [15, 71], [20.5, 69], [24.8, 71],
        [29.1, 74], [35, 76], [40.4, 78], [44.6, 76], [49.5, 74],
        [55.3, 73], [61, 71], [67.6, 73], [72.9, 76]
      ]
    }
  };

  // 合成几块很短的立体声波表。每个分音在表内走整数圈，循环时相位连续。
  // 以稳定的基音为主，把泛音分散到相邻频率，避免整组振荡器失谐拍频。
  const RATE = 12000;
  const ROOT = 192;
  const KEY_ROOT = 480;
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const spectra = {
    low:   [1, 0.24, 0.115, 0.046, 0.025, 0.012],
    felt:  [1, 0.18, 0.095, 0.038, 0.018, 0.009],
    air:   [1, 0.09, 0.055, 0.022, 0.012],
    piano: [1, 0.26, 0.20, 0.035, 0.022, 0.016, 0.095]
  };

  function instrument(ctx, name) {
    const key = name === 'piano';
    const size = 6 * RATE;
    const buf = ctx.createBuffer(2, size, RATE);
    const sine = new Float32Array(size);
    for (let i = 0; i < size; i++) sine[i] = Math.sin(i * 2 * Math.PI / size);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      const side = ch ? 1 : -1;
      function partial(cycles, amplitude, phase, damping) {
        let pos = Math.floor((phase % 1) * size);
        for (let i = 0; i < size; i++) {
          data[i] += amplitude * sine[pos];
          amplitude *= damping;
          pos += cycles;
          if (pos >= size) pos -= size;
        }
      }
      spectra[name].forEach((level, i) => {
        const h = i + 1;
        const cycles = 6 * h * (key ? KEY_ROOT : ROOT);
        const phase = 1 + 0.19 * i + side * 0.012 * h;
        if (key) {
          // 击弦后亮的分音先退，琴身余音由外层包络控制。
          partial(cycles + Math.round(i * i * 0.5), level, phase, Math.exp(-1.5 * i / RATE));
        } else {
          const spread = i ? 0.72 : 0.14;
          partial(cycles, level * (i ? 1 - spread : 0.96), phase, 1);
          partial(cycles + side * h, level * spread * 0.48, phase + 0.3, 1);
          partial(cycles - side * (h + 1), level * spread * 0.32, phase + 0.65, 1);
          partial(cycles + side * (h + 3), level * spread * 0.20, phase + 0.91, 1);
        }
      });
    }
    return buf;
  }

  // 固定频带、固定电平。用两路低通的差去掉直流，再做一次低通柔化高频。
  // 预跑一段表尾再从头滤波，接缝处的滤波器状态与连续播放相同。
  function ambience(ctx, rain) {
    const size = 11 * RATE;
    const buf = ctx.createBuffer(2, size, RATE);
    const fast = 1 - Math.exp(-2 * Math.PI * (rain ? 2650 : 490) / RATE);
    const slow = 1 - Math.exp(-2 * Math.PI * (rain ? 580 : 75) / RATE);
    let seed = rain ? 731 : 1931;
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < size; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        d[i] = seed / 2147483648 - 1;
      }
      let a = 0, b = 0, c2 = 0, energy = 0;
      for (let i = -RATE; i < size; i++) {
        const x = d[i < 0 ? size + i : i];
        a += fast * (x - a);
        b += slow * (x - b);
        c2 += fast * (a - b - c2);
        if (i >= 0) {
          d[i] = c2;
          energy += d[i] * d[i];
        }
      }
      const scale = Math.sqrt(size / energy);
      for (let i = 0; i < size; i++) d[i] *= scale;
    }
    return buf;
  }

  const FADE = 2;
  const LOOKAHEAD = 8;
  const voices = ['low', 'felt', 'felt', 'air', 'air'];
  const pan = [0, -0.32, 0.36, -0.46, 0.24, 0.09];
  const offset = [0, 0.09, -0.13, 0.16, -0.06];

  // 正弦、余弦成对使用，交接中点各约 -3 dB。分段斜坡允许中途换曲。
  function fade(param, at, length, up, level = 1) {
    param.setValueAtTime(up ? 0 : level, at);
    for (let i = 1; i <= 16; i++) {
      const fraction = i / 16;
      const gain = Math.sin((up ? fraction : 1 - fraction) * Math.PI / 2);
      param.linearRampToValueAtTime(level * gain, at + length * fraction);
    }
  }

  function create(ctx, destination = ctx.destination) {
    const buffers = new Map();
    const sessions = new Set();
    let current = null;

    function prepare(id) {
      if (!Object.prototype.hasOwnProperty.call(TRACKS, id)) return null;
      const track = TRACKS[id];
      for (const name of Object.keys(spectra)) {
        if (!buffers.has(name)) buffers.set(name, instrument(ctx, name));
      }
      const noise = track.rain ? 'rain' : track.sea ? 'sea' : null;
      if (noise && !buffers.has(noise)) buffers.set(noise, ambience(ctx, noise === 'rain'));
      return track;
    }

    function start(track, from, to, fadeIn = FADE) {
      const master = ctx.createGain();
      master.connect(destination);
      const attack = Math.min(fadeIn, (to - from) / 2);
      fade(master.gain, from, attack, true);
      // 有界渲染只在末端做极短的去咔哒处理，不把最后几秒渲染成静音。
      const tail = Math.min(0.02, (to - from) / 4);
      if (Number.isFinite(to)) fade(master.gain, to - tail, tail, false);

      const nodes = new Map();
      const outputs = [];
      function channel(level, position) {
        const gain = ctx.createGain();
        outputs.push(gain);
        gain.gain.value = level / 1000;
        if (position && ctx.createStereoPanner) {
          const panner = ctx.createStereoPanner();
          outputs.push(panner);
          panner.pan.value = position * track.width;
          gain.connect(panner);
          panner.connect(master);
        } else {
          gain.connect(master);
        }
        return gain;
      }
      const lanes = track.levels.map((level, i) => channel(level, pan[i]));
      const keys = channel(track.piano, pan[5]);
      let timer = null;
      let decay = null;
      const session = { release, levelAt };
      sessions.add(session);

      function dispose() {
        for (const node of outputs) node.disconnect();
        master.disconnect();
        sessions.delete(session);
        if (current === session) current = null;
      }

      function source(name, rate, begin, end, output, envelope) {
        const finish = Math.min(end, to);
        if (finish <= ctx.currentTime) return;
        const src = ctx.createBufferSource();
        src.buffer = buffers.get(name);
        src.loop = name !== 'piano';
        src.playbackRate.value = rate;
        const amp = envelope ? ctx.createGain() : null;
        if (amp) {
          envelope(amp.gain);
          src.connect(amp);
          amp.connect(output);
        } else {
          src.connect(output);
        }
        nodes.set(src, finish);
        src.onended = () => {
          src.onended = null;
          src.disconnect();
          if (amp) amp.disconnect();
          nodes.delete(src);
          if (!nodes.size && timer === null) dispose();
        };
        src.start(begin);
        if (Number.isFinite(finish)) src.stop(finish);
      }

      if (track.rain || track.sea) {
        source(track.rain ? 'rain' : 'sea', 1, from, to, channel(track.rain || track.sea, 0));
      }

      const { chords, span, blend } = track;
      const period = span * chords.length;
      const next = voices.map(() => 0);
      let keyIndex = 0;

      // 游标指向下一次真正的换音。跨过谱尾仍按同样的方式查找共同音。
      function fill(until) {
        voices.forEach((name, v) => {
          const time = row => from + row * span + (offset[v] - 0.5) * blend;
          const pitch = row => chords[row % chords.length][v];
          while (next[v] !== Infinity) {
            const row = next[v];
            const begin = row ? time(row) : from;
            if (begin >= until) break;
            const note = pitch(row);
            let change = row + 1;
            while (change < row + chords.length && pitch(change) === note) change++;
            if (change === row + chords.length) change = Infinity;
            next[v] = change;
            const out = time(change);
            source(name, hz(note) / ROOT, begin, out + blend, lanes[v], gain => {
              if (row) fade(gain, begin, blend, true);
              if (out < to) fade(gain, out, blend, false);
            });
          }
        });
        while (true) {
          const [seconds, note] = track.keys[keyIndex % track.keys.length];
          const begin = from + Math.floor(keyIndex / track.keys.length) * period + seconds;
          if (begin >= until) break;
          keyIndex++;
          source('piano', hz(note) / KEY_ROOT, begin, begin + 3.55, keys, gain => {
            gain.setValueAtTime(0, begin);
            gain.linearRampToValueAtTime(0.96, begin + 0.055);
            gain.exponentialRampToValueAtTime(0.48, begin + 0.46);
            gain.exponentialRampToValueAtTime(0.012, begin + 3.35);
            gain.linearRampToValueAtTime(0, begin + 3.55);
          });
        }
      }

      function levelAt(now) {
        if (decay) {
          const left = Math.max(0, decay.end - now);
          return decay.level * Math.sin(left / decay.duration * Math.PI / 2);
        }
        const progress = Math.max(0, Math.min(1, (now - from) / attack, (to - now) / tail));
        return Math.sin(progress * Math.PI / 2);
      }

      function release(now, seconds = FADE) {
        if (now >= to) return 0;
        if (decay && decay.end <= now + seconds) return Math.max(0, decay.end - now);
        if (timer !== null) clearInterval(timer);
        timer = null;
        const level = levelAt(now);
        const duration = Math.min(seconds, to - now);
        const end = level ? now + duration : now;
        decay = { level, duration, end };
        master.gain.cancelScheduledValues(now);
        fade(master.gain, now, duration, false, level);
        for (const [node, finish] of nodes) {
          if (finish > end) node.stop(end);
        }
        if (!nodes.size) dispose();
        return end - now;
      }

      if (Number.isFinite(to)) {
        fill(to);
      } else {
        // 定时器只补谱，发声、音量和停止全部由音频时钟决定。
        fill(from + LOOKAHEAD);
        timer = setInterval(() => {
          if (ctx.state === 'closed') {
            clearInterval(timer);
            for (const node of nodes.keys()) node.onended();
            dispose();
          } else fill(ctx.currentTime + LOOKAHEAD);
        }, 500);
      }
      return session;
    }

    function schedule(id, from, to) {
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return;
      const track = prepare(id);
      from = Math.max(ctx.currentTime, from);
      if (track && to > from) start(track, from, to);
    }

    function play(id) {
      if (current && current.id === id) return;
      const track = prepare(id);
      if (!track) return;
      const now = ctx.currentTime;
      const offline = typeof ctx.startRendering === 'function';
      const end = offline ? ctx.length / ctx.sampleRate : Infinity;
      const begin = offline ? now : now + 0.025;
      // 连续跳场景时，留下当前最响的一首继续淡出，其余在新曲起音前收住。
      // 显式 schedule 的片段独立于 play 的切换。
      let loudest = null;
      for (const s of sessions) {
        if (!s.id) continue;
        if (!loudest || s.levelAt(now) > loudest.levelAt(now)) loudest = s;
      }
      for (const s of sessions) {
        if (s.id && s !== loudest) s.release(now, 0.025);
      }
      const remaining = loudest ? loudest.release(now) : 0;
      if (begin < end) {
        current = start(track, begin, end, Math.max(1, remaining || FADE));
        current.id = id;
      }
    }

    function stop() {
      const now = ctx.currentTime;
      for (const session of sessions) session.release(now);
      current = null;
    }

    return { play, stop, schedule };
  }

  window.BGM = { TRACKS, create };
})();
