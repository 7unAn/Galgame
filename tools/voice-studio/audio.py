"""读音频、量音高、整理生成结果。只依赖 ffmpeg，不需要 numpy。"""
import array, glob, math, operator, os, re, shutil, struct, subprocess, sys, wave

FFMPEG = None


def find_ffmpeg(extra=()):
    global FFMPEG
    if FFMPEG and os.path.exists(FFMPEG):
        return FFMPEG
    names = [shutil.which('ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']
    for d in extra:
        names += [os.path.join(d, 'ffmpeg'), os.path.join(d, 'bin', 'ffmpeg')]
        names += glob.glob(os.path.join(glob.escape(d), '*', 'bin', 'ffmpeg')) + glob.glob(os.path.join(glob.escape(d), '*', 'lib', 'python3*', 'site-packages', 'imageio_ffmpeg', 'binaries', 'ffmpeg*'))
    FFMPEG = next((n for n in names if n and os.path.isfile(n) and os.access(n, os.X_OK)), None)
    return FFMPEG


def run(args, data=None):
    if not find_ffmpeg():
        raise RuntimeError('没有找到 ffmpeg')
    p = subprocess.run([FFMPEG, '-hide_banner', '-nostdin' if data is None else '-y', '-y'] + [str(a) for a in args], input=data, stdin=subprocess.DEVNULL if data is None else None, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=300)
    return p.returncode, p.stdout, p.stderr.decode('utf8', 'replace')


def decode(path, rate, extra=()):
    code, out, err = run(['-v', 'error', '-i', 'file:' + str(path), '-map', '0:a:0', *extra, '-ac', 1, '-ar', rate, '-f', 's16le', '-'])
    if code:
        raise RuntimeError('音频打不开：' + err.strip()[-200:])
    pcm = array.array('h'); pcm.frombytes(out[:len(out) // 2 * 2])
    if sys.byteorder == 'big':
        pcm.byteswap()
    return pcm


def duration(path):
    """秒数。wav 和 flac 直接看文件头，一万个文件也只要几秒。"""
    try:
        with open(path, 'rb') as f:
            head = f.read(12)
            if head[:4] == b'RIFF' and head[8:] == b'WAVE':
                rate = 0
                while True:
                    h = f.read(8)
                    if len(h) < 8:
                        return 0
                    size = struct.unpack('<I', h[4:])[0]
                    if h[:4] == b'fmt ':
                        rate = struct.unpack('<I', f.read(size + size % 2)[8:12])[0]
                    elif h[:4] == b'data':
                        return min(size, os.path.getsize(path) - f.tell()) / rate if rate else 0
                    else:
                        f.seek(size + size % 2, 1)
            if head[:4] == b'fLaC':
                f.seek(18); b = int.from_bytes(f.read(8), 'big')
                return (b & ((1 << 36) - 1)) / ((b >> 44) or 1)
        m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', run(['-i', 'file:' + str(path)])[2])
        return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else 0
    except (OSError, struct.error, RuntimeError, subprocess.TimeoutExpired):
        return 0


def _rms(x):
    return math.sqrt(sum(map(operator.mul, x, x)) / len(x)) if len(x) else 0


def measure(path):
    """音高中位数（Hz）、停顿比例、峰值。"""
    rate, win = 8000, 256
    pcm = decode(path, rate)
    frames = [(i, _rms(pcm[i:i + 160])) for i in range(0, max(1, len(pcm) - 160), 160)]
    top = sorted(r for _, r in frames)[int(len(frames) * 0.95)] or 1
    live = [i for i, r in frames if r > top * 0.08]
    quiet = sum(live[0] < i < live[-1] and r <= top * 0.08 for i, r in frames) / max(1, (live[-1] - live[0]) / 160) if len(live) > 1 else 0
    loud = [i for i, r in frames if r > top * 0.35 and i + win + 115 < len(pcm)]
    pitch = []
    for i in loud[::max(1, len(loud) // 28)]:
        mean = sum(pcm[i:i + win + 115]) / (win + 115)
        x = [v - mean for v in pcm[i:i + win + 115]]
        head = x[:win]; e0 = sum(map(operator.mul, head, head)) or 1
        # 归一化自相关，8000 / 18 = 444 Hz 到 8000 / 114 = 70 Hz
        c = []
        for lag in range(17, 115):
            y = x[lag:lag + win]
            c.append(sum(map(operator.mul, head, y)) / math.sqrt(e0 * (sum(map(operator.mul, y, y)) or 1)))
        best = max(c[1:-1])
        if best < 0.6:
            continue
        k = next((j for j in range(1, len(c) - 1) if c[j] >= best * 0.9 and c[j] >= c[j - 1] and c[j] >= c[j + 1]), None)
        if k is None:  # 最高点贴着范围边缘，量不准，跳过这一帧
            continue
        a, b, d = c[k - 1], c[k], c[k + 1]; den = a - 2 * b + d
        pitch.append(rate / (k + 17 + (0.5 * (a - d) / den if den else 0)))
    pitch.sort()
    return {'f0': round(pitch[len(pitch) // 2]) if len(pitch) > 3 else 0, 'quiet': round(quiet, 3), 'peak': max((abs(v) for v in pcm), default=0) / 32768}


def curve(pcm, rate=16000):
    """口型用的音量曲线，算法和 tools/voice-env.py 相同。"""
    step = rate // 20
    rms = [math.sqrt(sum(v * v for v in pcm[i:i + step]) / max(1, len(pcm[i:i + step]))) for i in range(0, len(pcm), step)]
    if not rms:
        return ''
    top = sorted(rms)[int(len(rms) * 0.95)] or 1
    level = [min(1, max(0, v / top - 0.08) / 0.92) ** 0.7 for v in rms]
    return ''.join('0123456789abcdefghijklmnopqrstuvwxyz'[round(v * 35)] for v in level)


def make_ref(sources, out):
    """参考音频统一成 32 kHz 单声道 wav；太短的几条接在一起，中间留 0.25 秒。"""
    pcm = array.array('h')
    for i, s in enumerate(sources):
        if i:
            pcm.extend([0] * 8000)
        pcm.extend(decode(s, 32000))
    write_wav(out, pcm, 32000)
    return len(pcm) / 32000


def write_wav(out, pcm, rate):
    with wave.open(str(out), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        data = array.array('h', pcm)
        if sys.byteorder == 'big':
            data.byteswap()
        w.writeframes(data.tobytes())


def tighten(pcm, rate, longest=0.26):
    """句子中间的停顿最多留 longest 秒。停顿太长是合成语音听着不自然的主要原因。"""
    step = rate // 100; level = [_rms(pcm[i:i + step]) for i in range(0, len(pcm), step)]; quiet = max(level, default=0) * 0.03
    out, i, keep = array.array('h'), 0, int(longest * 100)
    while i < len(level):
        j = i
        while j < len(level) and level[j] <= quiet:
            j += 1
        if j - i > keep:
            a, b = pcm[i * step:(i + keep // 2) * step], pcm[(j - keep + keep // 2) * step:j * step]
            n = min(step, len(a), len(b))  # 接口处交叉淡化 10 毫秒，不留咔哒声
            mix = array.array('h', [int(x * (1 - k / n) + y * k / n) for k, (x, y) in enumerate(zip(a[len(a) - n:], b[:n]))])
            out.extend(a[:len(a) - n]); out.extend(mix); out.extend(b[n:])
        else:
            out.extend(pcm[i * step:j * step])
        if j < len(level):
            out.extend(pcm[j * step:(j + 1) * step])
        i = j + 1
    return out


def finish(raw, out, target=-20.0):
    """生成的 wav 整理成游戏用的 mp3：去掉头尾空白，压短中间的长停顿，响度约 -20 LUFS，不削波，句尾淡出并留 60 毫秒。"""
    rate = 44100
    pcm = decode(raw, rate)
    step = rate // 100
    level = [_rms(pcm[i:i + step]) for i in range(0, len(pcm), step)]
    top = max(level, default=0)
    if top < 60:
        raise RuntimeError('生成出来是空白')
    live = [i for i, v in enumerate(level) if v > max(40, top * 0.012)]
    pcm = pcm[max(0, live[0] - 3) * step:min(len(level), live[-1] + 5) * step]
    pcm = tighten(pcm, rate)
    seconds = len(pcm) / rate
    trimmed = str(raw) + '.trim.wav'
    write_wav(trimmed, pcm, rate)
    m = re.findall(r'I:\s+(-?[\d.]+) LUFS', run(['-i', trimmed, '-af', 'apad=whole_dur=1,ebur128', '-f', 'null', '-'])[2])
    loud = float(m[-1]) if m else -70
    if loud < -60:
        loud = 20 * math.log10(_rms(pcm) / 32768) - 0.7
    fade = min(0.07, seconds / 4)
    chain = f'volume={target - loud:.2f}dB,alimiter=limit=0.84:level=0:attack=2:release=40,afade=t=in:d=0.008,afade=t=out:st={seconds - fade:.3f}:d={fade:.3f},apad=pad_dur=0.06'
    code, _, err = run(['-v', 'error', '-i', trimmed, '-af', chain, '-ac', 1, '-ar', rate, '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', str(out)])
    if code:
        raise RuntimeError('导出 mp3 失败：' + err.strip()[-200:])
    info = measure(out)
    return {'dur': round(seconds, 2), 'env': curve(decode(out, 16000)), 'quiet': info['quiet'], 'f0': info['f0']}


def moras(ja):
    """粗略估计一句话有多少拍，用来发现漏念和重复。汉字按 1.8 拍算。"""
    kana = len(re.findall(r'[ぁ-んァ-ヴー]', ja)) - len(re.findall(r'[ゃゅょぁぃぅぇぉャュョァィゥェォ]', ja))
    return kana + 1.8 * len(re.findall(r'[一-龥々]', ja)) + 2 * len(re.findall(r'[0-9A-Za-z]', ja))


def problems(ja, info):
    n, out = moras(ja), []
    if n >= 4 and info['dur'] < n * 0.108:  # 实测正常最快每秒 8.5 拍，漏了半句的那条是 10.5 拍
        out.append('可能漏念')
    if info['dur'] > n * 0.27 + 1.8 + 0.4 * len(re.findall(r'[、。！？…]', ja)):
        out.append('可能重复或拖长')
    if info['dur'] > 2 and info['quiet'] > 0.4:
        out.append('停顿偏多')
    return out
