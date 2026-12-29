/* 夜航书店 · 第二版
 * 普通脚本。play 按音频时钟循环，schedule 的起止点是绝对秒数。
 * 每行八格。格内一个字符是八分音符，- 延音，. 留空。
 * 1…7 是调内音级，8 9 a b c 是高八度的 1…5，0 z y 向下数。
 * 和弦用级数，默认七和弦，+ 加九，s 加六，t 三和弦，! 小调属和弦。
 * 斜线后为低音。复拍子的 bpm 以附点四分音符计。
 */
(function () {
  'use strict';

  const TRACKS = {};
  function song(id, key, tonic, bpm, meter, lead, lines, swing = 0) {
    // 2/4 和祭典的 6/8 每两小节共用一格和声。
    const bars = id === 'atelier' || id === 'festa' ? 2 : 1;
    const ticks = { '2/4': 4, '3/4': 6, '4/4': 8, '6/8': 6, '12/8': 12 }[meter] * bars;
    const span = ticks * 60 / (bpm * (meter.endsWith('/8') ? 3 : 2));
    const score = [];
    for (const [section, harmony, tune] of lines) {
      const changes = harmony.split(/ +/);
      tune.split(/ +/).forEach((melody, i) => {
        score.push({ section, chord: changes[i], melody });
      });
    }
    TRACKS[id] = { key, tonic, bpm, meter, lead, ticks, span, score, swing,
      duration: span * score.length };
  }

  // 合页上的月亮。三五六五是翻页的手势，第二次从低声部的六级接回。
  song('shop', 'F', 65, 84, '6/8', 'piano', [
    ['A', '1+ 1/3 4 5s 3 6 2 5',
          '3-565- 3-2-1- 2-4432 2--01- 3-532- 1-323- 4-321- 2--12-'],
    ['A', '1+ 1/3 4 5 6 3 4 1/3',
          '3-565- 3-2-1- 2-4465 5--45- 6-853- 5-23-- 4-324- 3--21-'],
    ['B', '2 3 4 1/3 2 6 4 5',
          '4-565- 5-357- 8-658- 5--32- 4-642- 3-356- 6-543- 2--45-'],
    ['B', '6 3 4 1/3 2 4 5 5',
          '6-868- 7-535- 6-865- 3--12- 4-642- 1-246- 5-425- 2--12-'],
    ['A', '1+ 1/3 4 5s 3 6 2 5',
          '3-565- 3-212- 4-6432 2--01- 3-532- 1-325- 4-321- 2--12-'],
    ['C', '6 1/3 4 1+ 2 3 4 5',
          '3-656- 5-3-2- 1-245- 3--21- 2-414- 3-535- 4-321- 2--01-']
  ]);

  // 斑马线上两行脚印。第二拍的拨奏回答首拍的盒琴。
  song('snow', 'D', 62, 88, '3/4', 'box', [
    ['A', '1s 4 2 5 3 6 4 5',
          '5--356 6-54-- 4-242- 3-2-35 7--532 3-56-- 6-421- 2--345'],
    ['B', '4 5 6 3 2 1/3 4 5',
          '6-8-98 7-52-- 3-6-86 5--357 9-864- 5-32-- 4-6564 5--235'],
    ['B', '4 5 1 6 2 3 4 5',
          '6-8-98 7-57-- 8-9-a8 6--356 9-864- 5-35-- 6-421- 2--345'],
    ['A', '1s 4 2 5 6 3 2 5',
          '5--356 6-54-- 4-242- 3-2-35 6--863 5-32-- 1-2421 2--235']
  ]);

  // 白昼，靠窗位。旋律越过第三拍，吉他在两格之间轮换切分。
  song('cafe', 'Bb', 58, 104, '4/4', 'tine', [
    ['A', '1 1s 2 5 3 6 2 5',
          '3-21-2-5 6--53-2- 4-64-2-1 2--45-2- 3-57-5-3 6--53-1- 2-46-4-2 5--42-1-'],
    ['A', '1 1s 2 5 3 6 4 5',
          '3-21-2-5 6--53-2- 4-64-2-4 5--78-7- 5-35-7-9 8--65-3- 4-56-4-3 2--45-5-'],
    ['B', '4 5 3 6 2 5 1 1s',
          '6--89-86 7-52-5-- 7--9a-97 8-63-6-- 9--86-42 5-47-5-- 3--56-53 2-13-3--'],
    ['C', '2 5 3 6 2 5 1 5',
          '4-64-2-4 5--78-7- 5-57-5-3 6--53-1- 2-46-4-2 5--42-0- 1-35-3-1 2--45-2-']
  ]);

  // 彩线轴。连着的两针、一针长线；B 段把长针挪到前面。
  song('atelier', 'G', 55, 108, '2/4', 'mallet', [
    ['A', '1s 3 4 5 1 6 2 5',
          '535-655- 757-975- 646-864- 525-45-- 535-658- 686-531- 242-464- 575-32--'],
    ['A', '1s 3 4 5 6 3 4 5',
          '535-655- 757-975- 646-868- 757-89-- a86-865- 753-235- 686-543- 252-45--'],
    ['B', '4 1/3 2 6 4 1 2 5',
          '8-689-86 5-358-53 4-246-42 3-136-53 4-658-98 5-358-a8 9-864-32 5-752-35'],
    ['C', '1s 3 4 5 6 3 2 5',
          '535-655- 757-975- 646-864- 525-45-- 686-865- 753-532- 424-642- 575-32--']
  ]);

  // 铅字。每格前半保持同音支点，后半随低音变更方向。
  song('press', 'C', 60, 100, '4/4', 'upright', [
    ['A', '1+ 2 3 4 1/3 6 2 5',
          '3-235-32 4-246-42 5-357-53 6-458--- 7-535-32 3-136-53 4-246-54 2-012---'],
    ['B', '6 5 4 3 2 1/3 4 5',
          '3--565-3 2--454-2 1--242-1 0--235-- 4--646-4 3--535-3 4--686-4 5--752--'],
    ['A', '1+ 2 3 4 1/3 6 2 5',
          '3-235-32 4-246-42 5-357-53 6-458--- 7-535-57 8-656-53 4-246-54 2-012---'],
    ['C', '4 3 2 1 6 3 4 5',
          '4-346-54 3-235-32 2-124-32 1-235--- 6-356-53 5-235-32 4-214-32 2-532---']
  ]);

  // 锅盖起雾。圆舞曲的三拍里，簧片时常把尾音带进下一小节。
  song('home', 'Eb', 63, 96, '3/4', 'reed', [
    ['A', '1s 5 6 3 4 1/3 2 5',
          '3-345- 2-235- 6-531- 3--235 6-654- 5-321- 2-432- 2--012'],
    ['A', '1s 5 6 3 4 5 1 1',
          '3-345- 2-257- 8-653- 5--357 8-654- 5-420- 1-231- 3--345'],
    ['B', '4 5 3 6 4 1/3 2 5',
          '6--864 5-757- 5--755 6-868- 6--865 3-531- 2--464 5-245-'],
    ['B', '4 5 3 6 2 3 4 5',
          '6--864 5-757- 5--755 6-865- 4--642 3-535- 4--321 2-012-'],
    ['A', '1s 5 6 3 4 1/3 2 5',
          '3-345- 2-235- 6-531- 3--235 6-854- 5-325- 4-321- 2--012']
  ]);

  // 过桥的电车。弱八分起步，一路把句头推过小节线。
  song('tram', 'A', 57, 112, '4/4', 'pipe', [
    ['A', '1+ 5/7 6 4 1/3 2 4 5',
          '.355-32- .257-52- .368-65- 4-245-6- .357-53- .246-42- 1-46-54- 2--01-2-'],
    ['A', '1+ 5/7 6 4 1/3 2 4 5',
          '.355-32- .257-52- .368-69- 8-645-6- .557-97- .536-86- 5-68-65- 7--65-7-'],
    ['B', '6 3 4 1 2 6 4 5',
          '8-9a-986 7-69--67 8-98-654 5-58--53 4-56-542 3-36--53 4-56-864 5-42--12'],
    ['C', '1+ 5/7 6 4 1/3 2 5 5',
          '.355-32- .257-52- .368-65- 4-245-6- .357-53- .246-42- 5-42-01- 2--45-2-']
  ]);

  // 鸟居前的灯。多用五声音阶，第三个三连组由筝声接住笛尾。
  song('festa', 'E', 64, 110, '6/8', 'flute', [
    ['A', '1+ 4s 6 5s 1 4s 2 5s',
          '3--56-5--32- 1--23-6--53- 6--86-5-32-- 2--35-2--12- 3--56-5--68- 6--53-2--36- 6-532-1--23- 5--32-2--35-'],
    ['B', '4s 1 2 6 4s 1 2 5s',
          '6-58--6-53-- 5-68--5--32- 2-36--6-53-- 3-36--3--56- 8-69--8-65-- 5-68--5--32- 2-36--5-32-- 5--65-2--35-'],
    ['B', '6 1 4s 5s 6 1 2 5s',
          '8-69--8-65-- 5-68--5--32- 1-36--6-58-- 5-32--5--56- 8-69--8-65-- 3-25--3--21- 2-36--5-32-- 5--32-2--12-'],
    ['A', '1+ 4s 6 5s 1 4s 2 5s',
          '3--56-5--32- 1--23-6--53- 6--86-5-32-- 2--35-2--12- 3--56-5--68- 6--53-2--36- 6-532-1--23- 5--65-2--12-']
  ]);

  // 晒到窗沿的太阳。二度向上摸到三度，再把同一个开头移到四级上。
  song('dawn', 'Ab', 56, 102, '4/4', 'bright', [
    ['A', '1 4 3 6 2 5 1 5',
          '123-5-65 456-8-98 757-9-75 653-1-23 456-4-24 574-5-42 135-3-21 2--32-0-'],
    ['B', '6 4 1 5 6 4 2 5',
          '3-68--65 4-68--98 5-58--53 2-57--54 3-68--9a 8-64--56 4-36--42 5-42--10'],
    ['A', '1 4 3 6 2 5 1 1s',
          '123-5-65 456-8-98 757-9-75 653-1-23 456-4-24 574-5-42 135-3-25 6--53-5-'],
    ['C', '4 3 2 6 4 1/3 2 5',
          '6-89--86 5-79--75 4-68--64 3-36--35 468-6-54 357-5-32 246-4-21 2--32-0-']
  ]);

  // 毛毯的另一半。十二八拍，指弹错开一个三连音，电钢琴靠近人声区。
  song('warm', 'Db', 61, 76, '12/8', 'velvet', [
    ['A', '1 3 4 5 6 3 2 5',
          '3---235--32- 0--23-5---3- 4---564--21- 2--35-2---0- 1---233--56- 5--32-3---5- 4---242--10- 2--01-2---1-'],
    ['B', '4 5 3 6 2 1/3 4 5',
          '4--56---8-65 5--47---5-32 3--57---9-75 6--58---6-53 4--36---4-21 3--25---3-12 4--56---4-32 2--01---2-12'],
    ['A', '1 3 4 5 6 3 2 5',
          '3---235--32- 0--23-5---3- 4---564--21- 2--35-2---5- 6---853--56- 5--32-3---5- 4---242--10- 2--01-2---1-']
  ]);

  // 谁拿了找零。摇摆八分，木管和闷音弦把两个短音扔来扔去。
  song('joy', 'B', 59, 126, '4/4', 'clarinet', [
    ['A', '1s 6 2 5 1 6 2 5',
          '3-535-65 3-636-53 4-642-34 5-757-52 3-535-68 6-863-56 4-642-34 525-2-12'],
    ['A', '1s 6 2 5 3 6 2 5',
          '3-535-65 3-636-53 4-642-34 5-757-89 7-957-53 6-863-56 4-642-34 525-7-57'],
    ['B', '4 1/3 4 5 6 3 2 5',
          '86-46-86 75-35-75 86-46-89 75-25-57 86-36-86 75-35-73 42-24-64 52-02-12'],
    ['C', '1s 6 2 5 1 6 2 5',
          '3-535-65 3-636-53 4-642-34 5-757-52 3-535-68 6-863-56 4-642-34 525-2-12']
  ], 0.16);

  // 没说完的话。升 F 小调。先下行，B 段反向走；最后的导音只在内声部。
  song('sad', 'F#m', 66, 66, '3/4', 'cello', [
    ['A', '1t 7 6 3/5 4 1/3 2 5!',
          '5--432 4--320 1--23- 3--210 z--12- 1--35- 4--321 2--34-'],
    ['B', '6 7 3 1 4 6 2 5!',
          '3-1-23 4-2-34 5-3-54 3---21 z-1-24 3-1-23 4-2-12 2---34'],
    ['A', '1t 7 6 3/5 4 1/3 2 5!',
          '5--432 4--320 1--23- 3--235 4--21z 1--35- 4--321 2--34-']
  ]);

  // 各音色共用一枚中音区采样。基音包络由琴键时值控制，泛音各自衰减。
  // 参数为参考 MIDI、起音、松键、自然衰减率、分音 [频率比, 强度, 额外衰减率]。
  const voices = {
    piano:    [64,.010,.34,.88, [[2,.51,1.6],[3.004,.33,3],[4.01,.18,4],[6.03,.1,9],[7.05,.11,13],[1.002,.24,1]]],
    upright:  [61,.010,.18,1.1, [[2,.56,2],[3,.3,4],[4.02,.19,6],[5.02,.11,9],[.997,.19,2]]],
    bright:   [64,.012,.24,.87, [[2,.5,1],[3,.22,2],[5.01,.16,4],[7.01,.08,9],[1.004,.16,2]]],
    tine:     [64,.013,.28,.7, [[2,.14,3],[3,.32,2],[5,.08,4],[6.96,.1,7],[1.003,.15,1]]],
    velvet:   [62,.024,.36,.53, [[2,.22,2],[3,.18,1],[4.99,.07,4],[.998,.17,1]]],
    box:      [67,.013,.47,1.1, [[2,.17,2],[2.76,.19,4],[5.41,.085,7],[8.9,.03,14],[1.003,.13,1]]],
    mallet:   [61,.008,.18,1.65, [[2,.18,5],[4,.39,8],[9.14,.1,24],[1.01,.16,6]]],
    nylon:    [57,.007,.22,1.28, [[2,.52,1.9],[3,.3,4],[4,.09,6],[5,.19,9],[6,.11,15],[8,.13,22]]],
    pluck:    [59,.006,.14,2.15, [[2,.56,4],[3,.34,5],[4,.23,10],[5,.18,17],[7,.14,25]]],
    koto:     [60,.009,.25,1.55, [[2,.42,2],[3,.39,4],[4,.21,9],[5,.17,10],[1.009,.21,5]]],
    bass:     [45,.025,.16,.46, [[2,.31,1],[3,.17,2],[4,.08,4]]],
    hush:     [59,.15,.25,.04, [[2,.13,.3],[3,.09,.4],[1.003,.1,.4]]],
    reed:     [66,.044,.115,.19, [[2,.51,.4],[3,.3,.3],[4,.16,.6],[5,.08,1],[1.006,.32,.2],[2.012,.16,.5]]],
    pipe:     [65,.032,.10,.27, [[2,.11,1],[3,.35,.6],[4,.07,1],[5,.11,1.2]]],
    flute:    [67,.045,.14,.25, [[2,.32,.8],[3,.12,1],[4,.035,2],[.997,.14,.9]]],
    clarinet: [65,.019,.075,.53, [[2,.12,2],[3,.49,.8],[5,.16,1.2],[7,.09,2]]],
    cello:    [64,.085,.18,.14, [[2,.47,.3],[3,.3,.4],[4,.14,.5],[5,.13,.7],[6,.06,1],[.998,.16,.3]]]
  };
  const drums = {
    // 长度、起音、衰减率、鼓腔频率、滑音幅度、噪声量、噪声带宽
    kick:  [.34,.007,14, 78,56,.035,.17],
    wood:  [.16,.004,30,516,14,.14,.36],
    rim:   [.13,.004,32,354,30,.52,.44],
    brush: [.33,.035,10,170, 0,1,.39],
    sand:  [.13,.009,24,210, 0,1,.54],
    skin:  [.28,.007,13,136,32,.23,.24]
  };
  const TAU = 2 * Math.PI;
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const clamp = x => Math.max(0, Math.min(x, 1));
  const smooth = x => x*x*(3 - 2*x);

  function sample(ctx, name) {
    const drum = drums[name];
    const [root, attack, release, decay, partials] = voices[name] || [0, drum[1], 0, drum[2]];
    const rate = 16000;
    const seconds = drum ? drum[0] : Math.min(4, 4.2 / decay);
    const buffer = ctx.createBuffer(1, Math.ceil(seconds * rate), rate);
    const pcm = buffer.getChannelData(0);
    let seed = 5213, fast = 0, slow = 0, phase = 0;
    const vibrato = { cello: .003, flute: .002, pipe: .0012, reed: .001 }[name] || 0;
    const base = hz(root) * TAU / rate;
    // 二阶递推产生衰减正弦。每个分音只在初始化时计算一次三角函数。
    if (!drum) {
      let startPhase = 0;
      for (const [ratio,gain,loss] of [[1,1,0], ...partials]) {
        const freq = base * ratio;
        const drop = Math.exp(-loss/rate);
        const a = 2 * drop * Math.cos(freq), b = drop * drop;
        let x = gain * Math.sin(startPhase), y = gain * Math.sin(startPhase-freq) / drop;
        for (let i=0; i<pcm.length; i++) {
          pcm[i] += x;
          const next = a*x - b*y;
          y = x;
          x = next;
        }
        startPhase += .83;
      }
    }
    const fall = Math.exp(-decay / rate);
    const touch = { nylon:.34, pluck:.39, koto:.36, piano:.14, upright:.17, bright:.14 }[name];
    let env = 1;
    for (let i = 0; i < pcm.length; i++) {
      const t = i / rate;
      let x = 0;
      if (drum) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        fast += drum[6] * (noise - fast);
        slow += .17 * (fast - slow);
        phase += TAU / rate * (drum[3] + drum[4] * Math.exp(-32*t));
        x = (1-drum[5]) * (Math.sin(phase) + .26*Math.sin(1.62*phase)) + drum[5]*2*(fast-slow);
        if (name === 'brush' || name === 'sand') x *= .68;
      } else {
        x = pcm[i];
        if (touch && t < .09) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          fast += .46 * (seed / 2147483648 - 1 - fast);
          slow += .11 * (fast - slow);
          x += touch * (fast-slow) * Math.exp(-54*t);
        }
      }
      pcm[i] = x * env * smooth(clamp(t / attack)) * smooth(clamp((seconds-t) * 30));
      env *= fall;
    }
    if (vibrato) {
      const dry = pcm.slice();
      let pos = 0;
      for (let i=0; i<pcm.length-1; i++) {
        const k = pos|0;
        if (k+1 >= dry.length) break;
        pcm[i] = dry[k] + (dry[k+1]-dry[k]) * (pos-k);
        pos += 1 + vibrato * clamp(i*4/rate) * Math.sin(31*i/rate);
      }
    }
    return { buffer, root, release };
  }

  // 以调内音级写各自的伴奏谱。节奏按格计算，音长和松键分开，
  // 因而短音型之间仍有琴身余音；跨段的副旋律用两格时间收放。
  function arrange(id) {
    const track = TRACKS[id];
    const { tonic, ticks, span, score, swing } = track;
    const minor = track.key.endsWith('m');
    const scale = minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11];
    const pitch = d => tonic + scale[(d+6)%7] + 12*Math.floor((d-1)/7);
    const fold = (n, low) => low + (n - low + 48) % 12;
    const events = [];
    const time = x => (x + swing * (1-Math.abs(x%2-1))) * span / ticks;
    score.forEach(({ chord, melody }, i) => {
      const degree = Number(chord[0]);
      const root = pitch(degree);
      const third = pitch(degree+2) + Number(chord.includes('!'));
      const fifth = pitch(degree+4);
      const color = chord.includes('+') ? pitch(degree+8) : chord.includes('s') ? pitch(degree+5)
        : chord.includes('t') ? root : pitch(degree+6);
      const bass = fold(chord.includes('/') ? pitch(Number(chord.at(-1))) : root, 38);
      const alt = fold(fifth, 40);
      const voicing = [root, third, fifth].map(n => fold(n, 51)).sort((a,b) => a-b);
      const [lo, mid, hi] = voicing;
      const tint = fold(color, 58);
      const odd = i % 2;
      function note(name, n, at, length, level, pan = 0) {
        if (!level) return;
        const begin = time(i*ticks + at);
        events.push({ name, n, begin, gate: time(i*ticks + at + length) - begin, level, pan });
      }
      const drum = (name, at, level, pan) => note(name, 0, at, 1, level, pan);
      const walk = (steps, level = .54) => steps.forEach(([at,n], j) =>
        note('bass', n, at, (steps[j+1]?.[0] ?? ticks) - at, level));
      function pick(name, rhythm, length, level, pan) {
        rhythm.forEach(([at,n], j) => note(name, n, at, length, level, pan + (j%2 ? .07 : -.07)));
      }
      function strum(name, rhythm, length, level, pan) {
        rhythm.forEach((at, j) => {
          const notes = j%2 ? [lo,mid,hi] : [lo,mid,tint];
          notes.forEach((n,k) => note(name, n, at + k*.028, length, level, pan));
        });
      }

      // 中声部一对长音衔接每次换和弦，音量始终低于拨奏和旋律。
      note('hush', fold(third, 51), 0, ticks, .21, -.35);
      note('hush', fold(color, 55), 0, ticks, .19, .38);
      const gate = { joy:.69, atelier:.79, press:.76, tram:.9, sad:1.015 }[id] || .97;
      for (let j = 0; j < ticks; j++) {
        const d = 'yz0123456789abc'.indexOf(melody[j]) - 2;
        if (d < -2) continue;
        let end = j+1;
        while (melody[end] === '-') end++;
        note(track.lead, pitch(d), j, (end-j)*gate, track.lead === 'reed' ? .57 : .71, .055);
      }
      const section = offset => score[(i+offset+score.length)%score.length].section;
      const shade = [-1,0,1].reduce((sum,k) => sum + (section(k) === 'B' ? k ? .25 : .5 : 0), 0);
      const reply = (name, a, b) => {
        note(name, fold(third, 56), a, 1.6, .24*shade, .45);
        note(name, fold(fifth, 56), b, 1.7, .23*shade, .39);
      };
      switch (id) {
        case 'shop':
          walk([[0,bass],[3,odd ? alt : bass]]);
          pick('piano', [[0,lo],[1,mid],[2,hi],[3,mid],[4,odd ? tint : hi],[5,mid]], 2.1,.36,-.32);
          note('nylon', hi, 1.5, 2.9,.26,.38);
          note('nylon', mid, 4.5, 1.7,.26,.38);
          reply('velvet', 2, 4);
          break;
        case 'snow':
          walk([[0,bass],[4,alt]],.47);
          pick('pluck', [[0,lo],[1,mid],[2,hi],[3,mid],[4,hi],[5,odd ? lo : tint]], 1.5,.41,-.35);
          strum('velvet', [1.04,3.04], 2,.20,.31);
          drum('sand',1,.115,-.22);
          drum('sand',4,.115,.24);
          reply('box', 1, 4);
          break;
        case 'cafe':
          walk([[0,bass],[3,alt],[4,alt],[7,bass]],.51);
          strum('nylon', odd ? [0,2,3.5,5,7] : [0,1.5,3,5,6.5], 1.65,.31,-.38);
          pick('tine', [[1,mid],[4,hi],[6,lo]], 2.2,.23,.39);
          for (const at of [0,4]) {
            drum('kick',at,.31);
            drum('brush',at+2,.42,.26);
            drum('sand',at+1,.13,-.36);
            drum('sand',at+3,.14,-.36);
          }
          reply('nylon', 2, 5.5);
          break;
        case 'atelier':
          walk([[0,bass],[2,alt],[4,bass],[6,alt]],.48);
          pick('pluck', [[0,lo],[1,hi],[2,mid],[3,hi],[4,lo],[5,tint],[6,mid],[7,hi]], 1.1,.44,-.36);
          strum('mallet',[1.5,3,5.5,7],1.1,.18,.37);
          for (const at of [0,4]) {
            drum('skin',at,.26);
            drum('rim',at+2,.25,.23);
            drum('sand',at+3.5,.17,-.23);
          }
          reply('pluck', 2.5, 6.5);
          break;
        case 'press':
          walk([[0,bass],[4,bass]]);
          for (let j=0; j<8; j++) {
            drum(j%2 ? 'rim' : 'wood',j,j%2 ? .22 : .17,j%2 ? .3 : -.3);
            drum('sand',j+.5,.105,.12);
            note('upright', [lo,mid,hi,mid,lo,mid,tint,mid][j], j,.81,.4,-.32);
          }
          strum('nylon',[1,3,5,7],1.75,.2,.33);
          reply('mallet', 1, 5);
          break;
        case 'home':
          walk([[0,bass],[3,alt]],.5);
          strum('nylon',[0,2,4],1.85,.29,-.34);
          pick('pluck', [[1,mid],[3,hi],[5,odd ? mid : tint]], 1.4,.43,.37);
          drum('brush',2,.25,.15);
          drum('brush',4,.24,.15);
          reply('piano', 1, 3);
          break;
        case 'tram':
          walk([[0,bass],[3,alt],[5,bass],[7,alt]],.49);
          strum('tine',[0,1.5,3,4.5,6],1.6,.24,.29);
          for (let j=0; j<8; j++) {
            note('nylon', [lo,hi,mid,tint,lo,hi,mid,hi][j],j,1.3,.37,-.4);
            drum('sand',j,.16,j%2 ? .35 : -.32);
            if (j%2 === 0) drum(j%4 ? 'rim' : 'kick',j,.28);
          }
          reply('bright', 3.5, 6.5);
          break;
        case 'festa':
          walk([[0,bass],[3,alt],[6,bass],[9,alt]]);
          for (const at of [0,6]) {
            pick('koto', [[at,lo],[at+1,mid],[at+2,hi],[at+3,lo],[at+4,hi],[at+5,tint]], 2.5,.42,-.38);
            note('box',fold(at ? fifth : root,65), at+1, 3.5,.22,.4);
            drum('skin',at,.38);
            drum('wood',at+3,.15,.25);
            drum('sand',at+5,.18,.29);
          }
          reply('box', 4, 9);
          break;
        case 'dawn':
          walk([[0,bass],[2,alt],[4,bass],[6,odd ? bass : alt]],.48);
          strum('nylon',[1,3,5,7],1.7,.26,-.36);
          pick('mallet', [[0,lo],[1,mid],[2,hi],[3,mid],[4,lo],[5,mid],[6,tint],[7,hi]], 1.4,.35,.35);
          for (const at of [0,4]) {
            drum('skin',at,.21);
            drum('brush',at+2,.26,.16);
            drum('sand',at+3,.15,-.21);
          }
          reply('flute', 2, 6);
          break;
        case 'warm':
          walk([[0,bass],[6,alt]],.53);
          for (const at of [0,6]) {
            pick('nylon', [[at,lo],[at+2,mid],[at+3,hi],[at+5,mid]], 3,.37,-.25);
            note('velvet', at ? tint : mid, at+1, 4.6,.26,.32);
            drum('brush',at+3,.19,.24);
          }
          reply('nylon', 4, 10);
          break;
        case 'joy':
          walk([[0,bass],[2,alt],[4,bass],[6,alt]],.46);
          strum('pluck',[1,3,5,7],1,.35,-.38);
          pick('mallet', [[0,lo],[1,mid],[2,hi],[3,mid],[4,lo],[5,hi],[6,tint],[7,mid]],1.2,.4,.34);
          for (const at of [0,4]) {
            drum('kick',at,.28);
            drum('rim',at+2,.27,.18);
            drum('brush',at+2,.3,-.22);
            drum('sand',at+1,.17,.21);
            drum('sand',at+3,.17,.21);
          }
          reply('upright', 1, 5);
          break;
        case 'sad':
          walk([[0,bass],[3,alt]],.49);
          pick('piano', [[0,lo],[1,mid],[2,hi],[3,odd ? mid : lo],[4,hi],[5,mid]], 2.4,.35,-.27);
          note('velvet', fold(color,53), 1, 4.4,.22,.28);
          reply('velvet', 2, 4);
          break;
      }
    });
    return events;
  }

  // 实时每次混两格，离线可合并更多格。音符起点取整一次，之后所有偏移都按采样帧计算。
  // 每块两侧多算一小段，供跨界的松键、房间反射和响度统计共用。
  function renderer(ctx, id, bank, rows = 2) {
    const track = TRACKS[id];
    const rate = ctx.sampleRate / Math.max(1, Math.floor(ctx.sampleRate / 14500));
    const frames = Math.round(track.duration * rate);
    const count = track.score.length / rows;
    const cells = rows * 48;
    const blocks = count * cells;
    const frame = index => Math.round(index * frames / blocks);
    const notes = [];
    // 同音色、音高、按键时长的音只做一次变调和包络计算。
    const waves = new Map();
    for (const event of arrange(id)) {
      if (!bank.has(event.name)) bank.set(event.name, sample(ctx,event.name));
      const { buffer, root, release } = bank.get(event.name);
      const pcm = buffer.getChannelData(0);
      const step = buffer.sampleRate / rate * 2 ** ((event.n-root)/12);
      const begin = Math.round(event.begin * rate);
      const hold = root ? Math.round(event.gate * rate) : Math.ceil(pcm.length/step);
      const tail = Math.round(release * rate);
      const length = Math.min(Math.floor((pcm.length-1)/step), hold+tail);
      const left = event.level * Math.sqrt(1-event.pan);
      const right = event.level * Math.sqrt(1+event.pan);
      const key = event.name + event.n + '/' + hold;
      let wave = waves.get(key);
      if (!wave) {
        wave = new Float32Array(length);
        for (let i=0; i<length; i++) {
          const pos = i*step, k = pos|0;
          let x = pcm[k] + (pcm[k+1]-pcm[k])*(pos-k);
          if (i > hold) x *= smooth(1 - (i-hold)/tail);
          wave[i] = x;
        }
        waves.set(key,wave);
      }
      notes.push({ begin, length, left, right, wave });
    }

    function render(index) {
      const block = index * cells;
      const start = frame(block);
      const end = frame(block+cells);
      const radius = Math.ceil(.64 * blocks / track.duration);
      const edge = frame(block-radius);
      const base = edge - Math.ceil(.24*rate);
      const size = frame(block+cells+radius) - base;
      const L = new Float32Array(size), R = new Float32Array(size);
      for (const note of notes) {
        const { begin, length, left, right, wave } = note;
        // 前一轮的尾音参与第一拍，下一轮的起音也参与最后一拍的电平计算。
        let offset = begin - base;
        if (offset + length > frames) offset -= frames;
        if (offset + length <= 0) offset += frames;
        if (offset >= size) continue;
        const limit = Math.min(length, size-offset);
        for (let i = Math.max(0,-offset); i < limit; i++) {
          const x = wave[i];
          L[offset+i] += x*left;
          R[offset+i] += x*right;
        }
      }
      // 交叉的早期反射，倒序卷积以便复用干声工作区。
      const delays = [.019,.031,.047,.068,.093,.126,.173,.221].map(t => Math.round(t*rate));
      const [a,b,c,d,e,f,g,h] = delays;
      for (let j=size-1; j>=edge-base; j--) {
        L[j] += .13*R[j-a] - .11*L[j-c] + .08*R[j-d] + .065*L[j-e] - .048*R[j-g] + .032*L[j-h];
        R[j] += .13*L[j-b] + .11*R[j-c] - .08*L[j-d] + .065*R[j-f] + .048*L[j-g] - .032*R[j-h];
      }

      // 离线查看前后各 0.64 秒的能量；缓慢修正乐器组合的差异，保留拍内瞬态。
      const power = [];
      for (let j=-radius; j<cells+radius; j++) {
        const from = frame(block+j)-base, to = frame(block+j+1)-base;
        let sum = 0;
        for (let k=from; k<to; k++) sum += L[k]*L[k] + R[k]*R[k];
        power.push(.5*sum/(to-from));
      }
      // 多留下一块的首帧供浏览器重采样插值，源仍在精确的边界停止。
      const output = ctx.createBuffer(2, end-start+1, rate);
      const l = output.getChannelData(0), r = output.getChannelData(1);
      let gain = 0;
      for (let j=0; j<=cells; j++) {
        let energy = 0;
        for (let k=0; k<radius; k++) {
          energy += (power[j+k]+power[j+2*radius-1-k]) * (k+.5);
        }
        const target = .03855 * radius / Math.sqrt(Math.max(.001,energy));
        if (j) {
          const from = frame(block+j-1), to = frame(block+j);
          const slope = (target-gain)/(to-from);
          for (let k=from; k<to; k++) {
            const amp = gain + slope*(k-from);
            l[k-start] = amp * L[k-base];
            r[k-start] = amp * R[k-base];
          }
        }
        gain = target;
      }
      l[end-start] = gain * L[end-base];
      r[end-start] = gain * R[end-base];
      return output;
    }
    return { count, render, rate, frames, at: index => frame(index*cells),
      clear() {
        notes.length = 0;
        waves.clear();
      }
    };
  }

  const FADE = 1.5;
  const sine = x => Math.sin(Math.PI * .5 * clamp(x));
  function fadeOut(gain, at, seconds, volume = 1) {
    gain.setValueAtTime(volume, at);
    for (let i=1; i<=24; i++) {
      const fraction = i/24;
      gain.linearRampToValueAtTime(volume * sine(1-fraction), at+seconds*fraction);
    }
  }

  // 普通换曲是正弦/余弦交叉。若上一次还未结束，则逐点扣除所有余音的功率。
  // 只保留这次的增益曲线，不让新会话长期引用旧的音频缓冲。
  function fadeIn(gain, at, seconds, sessions, live, opening) {
    const curve = new Float32Array(65);
    const old = live ? Array.from(sessions).filter(s => s.live) : [];
    const energy = t => old.reduce((sum,s) => sum + s.level(t)**2, 0);
    const missing = clamp(1-energy(at));
    gain.setValueAtTime(0, at);
    // 多次打断时沿用第一次起音的时间，避免尚未补齐的音量逐次丢失。
    for (let i=1; i<=64; i++) {
      const fraction = (i/64)**2;
      const t = at + seconds*fraction;
      const target = live && opening < at ? sine((t-opening)/seconds)**2
        : 1 - missing*sine(1-fraction)**2;
      curve[i] = Math.sqrt(clamp(target - energy(t)));
      gain.linearRampToValueAtTime(curve[i],t);
    }
    return curve;
  }

  function create(ctx, destination = ctx.destination) {
    const bank = new Map();
    const sessions = new Set();
    const offline = typeof ctx.startRendering === 'function';
    const valid = id => Object.prototype.hasOwnProperty.call(TRACKS, id);
    let current = null, opening = 0;

    // 一条会话在任一时刻只播放一块。仅在大量手工排片重叠时检查容量，
    // 先处理同一时刻的结束点，让首尾相接的片段仍能共用一个名额。
    function full(from, to) {
      if (sessions.size < 32) return false;
      const points = [];
      for (const s of sessions) {
        const a = Math.max(from,s.from), b = Math.min(to,s.end);
        if (a < b) points.push([a,1],[b,-1]);
      }
      points.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
      let count = 0;
      for (const [,delta] of points) {
        count += delta;
        if (count >= 32) return true;
      }
      return false;
    }

    function start(id, from, to, live) {
      if (full(Math.max(from,ctx.currentTime), to)) return;
      const music = renderer(ctx, id, bank, offline && to-from > 15 ? 8 : 2);
      // 冷启动先备好首块再读时钟。实时播放只提前排少量块，不常驻整首 PCM。
      const first = music.render(0);
      const now = ctx.currentTime;
      if (live) {
        from = offline ? now : now + .02;
        if (!current) opening = from;
        const old = Array.from(sessions).filter(s => s.live);
        old.sort((a,b) => b.level(now) - a.level(now));
        old.forEach((s,i) => s.release(now, i < 8 ? FADE : .015));
      } else from = Math.max(from, now);
      if (from >= to) return;

      const master = ctx.createGain();
      master.connect(destination);
      const attack = Math.min(FADE, (to-from)/2);
      const tail = Math.min(.02, (to-from)/4);
      const curve = fadeIn(master.gain, from, attack, sessions, live, opening);
      if (Number.isFinite(to)) fadeOut(master.gain, to-tail, tail);
      const active = new Map();
      let timer = null, decay = null, cursor = 0;
      const session = { id, live, from, end: to, level, release };
      sessions.add(session);
      if (live) current = session;

      function dispose() {
        if (timer !== null) clearInterval(timer);
        timer = null;
        music.clear();
        master.disconnect();
        sessions.delete(session);
        if (current === session) current = null;
      }

      function level(t) {
        if (decay) return decay.volume * sine((decay.end-t)/decay.seconds);
        const x = 4096 * clamp((t-from)/attack);
        const k = Math.min(63, Math.floor(Math.sqrt(x)));
        const u = (x-k*k)/(2*k+1);
        return (curve[k] + u*(curve[k+1]-curve[k])) * sine((to-t)/tail);
      }

      function release(t, seconds) {
        if (t >= to || (decay && decay.end <= t+seconds)) return;
        if (timer !== null) clearInterval(timer);
        timer = null;
        music.clear();
        const volume = level(t);
        const end = volume ? Math.min(t+seconds,to) : t;
        session.end = end;
        decay = { volume, end, seconds: Math.max(.00001,end-t) };
        master.gain.cancelScheduledValues(t);
        if (volume) fadeOut(master.gain, t, end-t, volume);
        else master.gain.setValueAtTime(0,t);
        for (const [node,finish] of active) {
          if (finish > end) node.stop(end);
        }
        if (!active.size) dispose();
      }

      function enqueue(buffer, begin, end) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(master);
        active.set(src,end);
        src.onended = () => {
          src.onended = null;
          src.disconnect();
          active.delete(src);
          if (!active.size && timer === null) dispose();
        };
        const late = Math.max(0,ctx.currentTime-begin);
        src.start(begin+late, late);
        src.stop(end);
      }

      // 用绝对帧号换算时刻，避免多次循环后积累舍入误差。
      function when(n) {
        const cycle = Math.floor(n/music.count);
        return from + (cycle*music.frames + music.at(n%music.count))/music.rate;
      }

      enqueue(first, from, Math.min(to,when(1)));
      cursor = 1;
      if (Number.isFinite(to)) {
        // 离线及显式 schedule 不依赖计时器。多轮渲染复用同一批块。
        const cache = [first];
        while (when(cursor) < to) {
          const i = cursor % music.count;
          if (!cache[i]) cache[i] = music.render(i);
          enqueue(cache[i], when(cursor), Math.min(to,when(cursor+1)));
          cursor++;
        }
        music.clear();
      } else {
        timer = setInterval(() => {
          if (ctx.state === 'closed') {
            for (const node of active.keys()) {
              node.onended = null;
              node.disconnect();
            }
            active.clear();
            dispose();
            return;
          }
          // 每次回调至多混一块。计时器若曾被系统挂起，跳过已经错过的拍子。
          const t = ctx.currentTime;
          if (when(cursor) >= t+12) return;
          if (when(cursor+1) <= t) {
            cursor = Math.floor((t-from)*music.rate/music.frames) * music.count;
            while (when(cursor+1) <= t) cursor++;
          }
          const buffer = music.render(cursor%music.count);
          if (when(cursor+1) > ctx.currentTime) enqueue(buffer, when(cursor), when(cursor+1));
          cursor++;
        }, 250);
      }
    }

    function play(id) {
      if (!valid(id) || current?.id === id) return;
      const end = offline ? ctx.length / ctx.sampleRate : Infinity;
      if (ctx.currentTime < end) start(id, 0, end, true);
    }

    function schedule(id, from, to) {
      if (!valid(id) || !Number.isFinite(from) || !Number.isFinite(to)
          || to <= Math.max(ctx.currentTime,from)) return;
      start(id, from, to, false);
    }

    function stop() {
      const t = ctx.currentTime;
      for (const session of sessions) session.release(t,FADE);
      current = null;
    }

    return { play, stop, schedule };
  }

  window.BGM = { TRACKS, create };
})();
