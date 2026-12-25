#!/usr/bin/env python3
"""算出每句语音的音量曲线，让口型跟着声音开合。运行：python3 tools/voice-env.py

读取 assets/voice/<角色>/*.mp3，写入 assets/voice/env.js，每秒 20 个数（0 到 z，36 进制）。
挑声线时运行 python3 tools/voice-env.py --lab e f g：读取 assets/voice/lab/<角色>-<组>-<句>.mp3 和
lines.json（每人的台词、译文、表情），写入 assets/voice/lab/env.js，人物鉴赏里就会出现“声线试听”。
解码用 ffmpeg，没有时用 macOS 自带的 afconvert。
"""
import array, json, math, pathlib, shutil, subprocess, sys, tempfile, wave

RATE, STEP = 16000, 800
folder = pathlib.Path(__file__).resolve().parent.parent / 'assets' / 'voice'


def curve(src):
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp) / 'a.wav'
        if shutil.which('ffmpeg'):
            cmd = ['ffmpeg', '-v', 'error', '-y', '-i', src, '-ac', '1', '-ar', str(RATE), wav]
        else:
            cmd = ['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '1', src, wav]
        subprocess.run([str(c) for c in cmd], check=True)
        with wave.open(str(wav)) as f:
            pcm = array.array('h', f.readframes(f.getnframes()))
    rms = [math.sqrt(sum(v * v for v in pcm[i:i + STEP]) / max(1, len(pcm[i:i + STEP]))) for i in range(0, len(pcm), STEP)]
    top = sorted(rms)[int(len(rms) * 0.95)] or 1
    # 压低底噪，抬高中间音量，口型才会有明显的开合
    level = [min(1, max(0, v / top - 0.08) / 0.92) ** 0.7 for v in rms]
    return ''.join('0123456789abcdefghijklmnopqrstuvwxyz'[round(v * 35)] for v in level)


if sys.argv[1:2] == ['--lab']:
    lab, sets, levels = folder / 'lab', {}, {}
    lines = json.loads((lab / 'lines.json').read_text(encoding='utf8'))
    for who, texts in lines.items():
        for group in sys.argv[2:]:
            found = [(f'{who}-{group}-{i}', t) for i, t in enumerate(texts, 1) if (lab / f'{who}-{group}-{i}.mp3').exists()]
            if found:
                sets.setdefault(who, []).append({'name': group.upper(), 'lines': [{'id': k, 'text': t['zh'], 'ja': t['ja'], 'expr': t.get('expr', 'normal')} for k, t in found]})
                levels.update({k: curve(lab / f'{k}.mp3') for k, _ in found})
    (lab / 'env.js').write_text('window.VOICE_LAB = ' + json.dumps(sets, ensure_ascii=False) + ';\nObject.assign(window.VOICE_ENV = window.VOICE_ENV || {}, ' + json.dumps(levels) + ');\n', encoding='utf8')
    print(f'已写入 {len(levels)} 条样音')
else:
    result = {p.stem: curve(p) for p in sorted(folder.glob('*/*.mp3')) if p.parent.name != 'lab'}
    (folder / 'env.js').write_text('window.VOICE_ENV = ' + json.dumps(result) + ';\n')
    print(f'已写入 {len(result)} 句')
