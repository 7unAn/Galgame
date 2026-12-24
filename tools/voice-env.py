#!/usr/bin/env python3
"""算出每句语音的音量曲线，让口型跟着声音开合。运行：python3 tools/voice-env.py

读取 assets/voice/<角色>/*.mp3，写入 assets/voice/env.js，每秒 20 个数（0 到 z，36 进制）。
解码用 ffmpeg，没有时用 macOS 自带的 afconvert。
"""
import array, json, math, pathlib, shutil, subprocess, tempfile, wave

RATE, STEP = 16000, 800
folder = pathlib.Path(__file__).resolve().parent.parent / 'assets' / 'voice'
result = {}
with tempfile.TemporaryDirectory() as tmp:
    wav = pathlib.Path(tmp) / 'a.wav'
    for src in sorted(folder.glob('*/*.mp3')):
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
        result[src.stem] = ''.join('0123456789abcdefghijklmnopqrstuvwxyz'[round(v * 35)] for v in level)
(folder / 'env.js').write_text('window.VOICE_ENV = ' + json.dumps(result) + ';\n')
print(f'已写入 {len(result)} 句')
