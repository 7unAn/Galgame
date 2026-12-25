"""声音库：导入（文件夹、压缩包）、自动识别里面的音频、文字、说话人、情绪、许可和模型权重。

只读取声音库，从不改动或删除里面的文件。
"""
import csv, hashlib, io, json, os, pathlib, posixpath, re, shutil, stat, subprocess, tarfile, unicodedata, zipfile
from concurrent.futures import ThreadPoolExecutor

import audio, weights

AUDIO = {'.wav', '.flac', '.ogg', '.opus', '.mp3', '.m4a', '.aac', '.aif', '.aiff'}
TEXT = {'.txt', '.csv', '.tsv', '.list', '.json', '.jsonl', '.lab', '.yaml', '.yml'}
ARCHIVE = ('.zip', '.tar', '.tar.gz', '.tgz', '.tar.bz2', '.tbz2', '.tar.xz', '.txz', '.7z', '.rar')
MAX_FILES, MAX_BYTES = 400000, 200 << 30


class Problem(ValueError):
    """能直接显示给用户看的错误。"""


# ---------- 解压 ----------

def is_archive(name):
    return str(name).lower().endswith(ARCHIVE)


def safe_rel(name):
    """压缩包里的文件名转成安全的相对路径；想跑到外面去的返回 None。"""
    name = name.replace('\\', '/')
    parts = [p for p in name.split('/') if p not in ('', '.')]
    if name.startswith('/') or re.match(r'^[A-Za-z]:', name) or '..' in parts or '\0' in name or not parts:
        return None
    if parts[0] == '__MACOSX' or parts[-1] in ('.DS_Store', 'Thumbs.db') or parts[-1].startswith('._'):
        return None
    return '/'.join(parts)


def zip_name(info):
    """日文、中文 Windows 打的包，文件名常常不是 UTF-8，这里还原回来。"""
    if info.flag_bits & 0x800:
        return info.filename
    try:
        raw = info.filename.encode('cp437')
    except UnicodeEncodeError:
        return info.filename
    return decode_text(raw)


def _room(dest, need):
    if need > MAX_BYTES:
        raise Problem('解压后超过 200 GB，没有解压')
    if need > shutil.disk_usage(dest).free - (2 << 30):
        raise Problem(f'磁盘空间不够，解压需要 {need / 1e9:.1f} GB')


def _copy(src, target, limit):
    target.parent.mkdir(parents=True, exist_ok=True)
    with open(target, 'xb') as f:
        left = limit
        while True:
            block = src.read(1 << 20)
            if not block:
                break
            left -= len(block)
            if left < 0:
                raise Problem('压缩包标的大小和实际不符，已停止解压')
            f.write(block)


def extract(path, dest):
    """解压到一个新的空文件夹。"""
    dest = pathlib.Path(dest); dest.mkdir(parents=True)
    try:
        if zipfile.is_zipfile(path) and not str(path).lower().endswith(('.7z', '.rar')):
            with zipfile.ZipFile(path) as z:
                items = [i for i in z.infolist() if not i.is_dir()]
                if len(items) > MAX_FILES:
                    raise Problem('压缩包里的文件太多')
                if any(i.flag_bits & 1 for i in items):
                    raise Problem('压缩包有密码，请先自己解压，再选解压后的文件夹')
                _room(dest, sum(i.file_size for i in items))
                for i in items:
                    rel = safe_rel(zip_name(i))
                    if rel and not stat.S_ISLNK(i.external_attr >> 16) and not (dest / rel).exists():
                        with z.open(i) as src:
                            _copy(src, dest / rel, i.file_size)
        elif tarfile.is_tarfile(path):
            total = count = 0
            with tarfile.open(path) as t:
                for m in t:
                    rel = safe_rel(m.name)
                    if not m.isfile() or not rel or (dest / rel).exists():
                        continue
                    total += m.size; count += 1
                    if count > MAX_FILES:
                        raise Problem('压缩包里的文件太多')
                    if count % 500 == 1 or m.size > 1 << 28:
                        _room(dest, m.size)
                    if total > MAX_BYTES:
                        raise Problem('解压后超过 200 GB，没有解压')
                    _copy(t.extractfile(m), dest / rel, m.size)
        else:
            _bsdtar(path, dest)
    except (zipfile.BadZipFile, tarfile.TarError, EOFError, NotImplementedError) as e:
        raise Problem(f'压缩包损坏或格式不支持：{e}')


def _bsdtar(path, dest):
    # macOS 自带的 tar 就是 bsdtar，能打开 7z 和 rar，默认拒绝 .. 和绝对路径，也不会顺着链接写到外面
    tool = next((t for t in (shutil.which('bsdtar'), '/usr/bin/bsdtar', '/usr/bin/tar') if t and os.path.exists(t) and b'bsdtar' in subprocess.run([t, '--version'], stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout), None)
    if not tool:
        raise Problem('这台电脑打不开这种压缩包，请先自己解压，再选解压后的文件夹')
    listing = subprocess.run([tool, '-tvf', str(path)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    if listing.returncode:
        raise Problem('压缩包打不开，可能有密码或已损坏。请先自己解压，再选解压后的文件夹')
    rows = listing.stdout.decode('utf8', 'replace').splitlines()
    if len(rows) > MAX_FILES:
        raise Problem('压缩包里的文件太多')
    _room(dest, sum(int(r.split()[4]) for r in rows if len(r.split()) > 5 and r.split()[4].isdigit()))
    p = subprocess.run([tool, '-xf', str(path), '-C', str(dest), '--no-same-owner', '--no-same-permissions'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    if p.returncode:
        raise Problem('解压失败：' + p.stderr.decode('utf8', 'replace').strip()[-200:])


# ---------- 识别文字 ----------

def decode_text(raw):
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'):
        return raw.decode('utf-16', 'replace')
    try:
        return raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        pass
    best = None
    for enc in ('cp932', 'gb18030', 'big5'):
        try:
            s = raw.decode(enc)
        except UnicodeDecodeError:
            continue
        # 编码猜错时会出现大量半角假名和生僻字
        odd = len(re.findall(r'[\uff61-\uff9f\ue000-\uf8ff]', s)) + 0.3 * len(re.findall(r'[^\x00-\x7f\u3000-\u30ff\u4e00-\u9fa5\uff00-\uff60]', s))
        if best is None or odd < best[0]:
            best = (odd, s)
    return best[1] if best else raw.decode('utf-8', 'replace')


KEYS = {
    'file': ('path', 'file', 'filename', 'file_name', 'audio', 'audio_path', 'audio_filepath', 'audio_file', 'wav', 'wav_path', 'id', 'utt_id', 'name'),
    'text': ('text', 'sentence', 'transcript', 'transcription', 'content', 'txt', 'normalized_text', 'kanji', 'text_level2', '台詞', 'セリフ', '文本', '台词'),
    'speaker': ('speaker', 'spk', 'speaker_id', 'speaker_name', 'client_id', 'character', '話者', '说话人'),
    'emotion': ('emotion', 'emo', 'style', '感情', '情绪'),
}


def _row(d):
    low = {str(k).strip().lower(): v for k, v in d.items() if k is not None}
    out = {}
    for want, names in KEYS.items():
        for n in names:
            v = low.get(n)
            if isinstance(v, dict) and want == 'file':
                v = v.get('path')
            if isinstance(v, (str, int)) and str(v).strip():
                out[want] = str(v).strip(); break
    return out if 'file' in out and 'text' in out else None


def stem(name):
    base = unicodedata.normalize('NFC', str(name)).replace('\\', '/').rstrip('/').split('/')[-1]
    root, ext = posixpath.splitext(base)
    return root if ext.lower() in AUDIO | {'.lab', '.txt'} else base


def clean(text):
    text = unicodedata.normalize('NFC', str(text)).strip().strip('"').strip()
    m = re.match(r'^(.*?[^ァ-ヴー、。・\s].*?),[ァ-ヴー、。・？！?!\s]+$', text)  # ITA 语料：正文,片假名读音
    return re.sub(r'\s+', ' ', m[1] if m else text)


def lang_of(text):
    if re.search(r'[ぁ-んァ-ヴ]', text):
        return 'ja'
    if re.search(r'[가-힣]', text):
        return 'ko'
    return 'zh' if re.search(r'[一-龥]', text) else 'en' if re.search(r'[A-Za-z]{2}', text) else ''


def read_table(path, known):
    """从一个文字文件里找出 {音频名: {text, speaker, emotion}}。known(名字) 判断库里有没有这条音频。"""
    if path.stat().st_size > 60 << 20:
        return {}
    s, ext, rows = decode_text(path.read_bytes()), path.suffix.lower(), []
    if ext in ('.json', '.jsonl'):
        try:
            data = [json.loads(x) for x in s.splitlines() if x.strip()] if ext == '.jsonl' else json.loads(s)
        except ValueError:
            return {}

        def walk(x, depth=0):
            if depth > 6:
                return
            if isinstance(x, dict):
                r = _row(x)
                if r:
                    rows.append(r); return
                for k, v in x.items():
                    if isinstance(v, str) and known(stem(k)):
                        rows.append({'file': k, 'text': v})
                    elif isinstance(v, dict) and known(stem(k)):
                        r = _row({'file': k, **v})
                        rows.extend([r] if r else [])
                    else:
                        walk(v, depth + 1)
            elif isinstance(x, list):
                for v in x:
                    walk(v, depth + 1)
        walk(data)
    else:
        lines = [x for x in s.splitlines() if x.strip()]
        first = lines[0].lower() if lines else ''
        for d in ('\t', ',', '|'):
            head = [c.strip().strip('"') for c in first.split(d)]
            if len(head) > 1 and any(k in head for k in KEYS['file']) and any(k in head for k in KEYS['text']):
                rows = [r for r in map(_row, csv.DictReader(io.StringIO(s), delimiter=d, quoting=csv.QUOTE_NONE if d == '|' else csv.QUOTE_MINIMAL)) if r]
                break
        else:
            last = None
            for x in lines:
                part = x.split('|')
                if len(part) >= 4 and known(stem(part[0].strip())):  # GPT-SoVITS：路径|说话人|语言|文字
                    rows.append({'file': part[0].strip(), 'speaker': part[1].strip(), 'text': '|'.join(part[3:])}); continue
                if 2 <= len(part) <= 3 and known(stem(part[0].strip())):  # LJSpeech：编号|文字|规范化文字
                    # JVNV 是 编号|感叹词（没有时写 NA）|整句，录音念的是整句
                    whole = part[2].strip() if len(part) > 2 else ''
                    rows.append({'file': part[0].strip(), 'text': whole if part[1].strip() in ('', 'NA', '-') or part[1].strip() in whole and len(whole) > len(part[1].strip()) else part[1]}); continue
                if last and re.match(r'^\s+text_level2\s*:', x):  # JSUT 标注的 yaml
                    rows.append({'file': last, 'text': x.split(':', 1)[1]}); continue
                for sep in (':', '：', '\t', ',', None):
                    k, v = (x.strip().split(sep, 1) + [''])[:2]
                    if known(stem(k.strip())):
                        if v.strip():
                            rows.append({'file': k.strip(), 'text': v.split('\t')[0]})
                        else:
                            last = k.strip()
                        break
    out = {}
    for r in rows:
        k, t = stem(r['file']), clean(r['text'])
        if known(k) and lang_of(t) and k not in out:
            out[k] = {'text': t, 'speaker': r.get('speaker', ''), 'emotion': r.get('emotion', '')}
    return out


# ---------- 情绪、说话人 ----------

EMOTIONS = [
    ('whisper', r'whisper\w*', r'ささやき|囁|ヒソヒソ|ひそひそ|耳语|低语'),
    ('surprise', r'surpris\w*|amaz\w*', r'驚|惊|びっくり'),
    ('angry', r'ang(er|ry)|mad|tsun\w*', r'怒|生气|愤|ツンツン'),
    ('sad', r'sad(ness)?|sorrow|cry\w*', r'悲|哀|难过|伤心|泣'),
    ('fear', r'fear\w*|scared?|anxi\w*', r'恐|怖|害怕|不安'),
    ('disgust', r'disgust\w*', r'嫌|厌'),
    ('happy', r'happy|happiness|joy\w*|amuse\w*|sweet|laugh\w*', r'喜|嬉|楽|开心|高兴|快乐|あまあま|甘|撒娇'),
    ('normal', r'normal|neutral|calm|plain|parallel|nonpara', r'平静|ノーマル|普通|中性|默认'),
    ('other', r'falset\w*|sexy|nonverbal|breath\w*|scream\w*', r'裏声|セクシー|喘|吐息|性感'),
]
NAMES = {'normal': '平静', 'happy': '开心', 'sad': '难过', 'angry': '生气', 'surprise': '惊讶', 'fear': '不安', 'whisper': '小声', 'disgust': '嫌弃'}
GENERIC = re.compile(r'^(wavs?|audios?|voices?|sounds?|data(set)?|corpus|clips?|files?|raw|sliced?|slicer_opt|denoise(_opt)?|reference_audios?|refer(ence)?_?audios?|refs?|参考音频|音频|音声|train|test|val(id)?|dev|regular|phrase|recitation|emotion|parallel\d*|nonpara\d*|falset\d*|whisper\d*|wav\d+khz\w*|\d+khz\w*|\d+k|basic5000|utparaphrase512|onomatopee300|countersuffix26|loanword128|voiceactress100|travel1000|precedent130|repeat500|\d+)$', re.I)
MINOR = re.compile(r'loli|shota|ロリ|ショタ|幼女|幼児|児童|子供|子ども|女児|男児|小学生|中学生|高校生|女子高|儿童|小孩|萝莉|正太|少年音|\b(child(ren)?|kids?|schoolgirl)\b', re.I)


def sex_of(name):
    """没有性别表时，从 F1、M02、female_a 这类名字里看。"""
    m = re.match(r'^([FM])[-_]?\d{1,3}$', name) or re.search(r'(?<![a-z])(f)emale(?![a-z])|(?<![a-z])(m)ale(?![a-z])', name, re.I)
    return next(g for g in m.groups() if g).upper() if m else 'F' if re.search('女', name) else 'M' if re.search('男', name) else ''


def emotion_of(*parts):
    for p in parts:
        p = str(p)
        words = [w for w in re.split(r'[^a-z]+', re.sub(r'([a-z])([A-Z])', r'\1 \2', p).lower()) if w]
        for name, en, cjk in EMOTIONS:
            if any(re.fullmatch(en, w) for w in words) or re.search(cjk, p):
                return name
    return ''


# 台词里写的语气 → 依次尝试的情绪
TONES = [
    ('sad', r'涙|泣|切な|寂し|沈んで|しゃくり|消え入る|かみしめ'),
    ('angry', r'怒|抗議|すね|むくれ|ふくらま|とがらせ|ぴしゃり|命令|仕返し|つんと|厳しく'),
    ('surprise', r'驚|はっと|動揺|不意|息をの|慌て|あわて|叫|悲鳴|裏返|固まって|しどろもどろ|きょとん'),
    ('whisper', r'ささや|小声|声を落と|ひそめ|小さな声'),
    ('happy', r'うれし|笑|幸せ|得意|誇らし|元気|わくわく|はしゃ|飛び|明る|からか|輝|甘|いたずら|にやにや|気合|堂々|うっとり|楽し|弾ませ|ほころ|おどけ'),
    ('fear', r'不安|緊張|震え'),
]


def tone_emotions(tone):
    """按语气在文字里出现的先后排序；最先写的那种最重要。"""
    found = [(m.start(), name) for name, pat in TONES for m in [re.search(pat, tone or '')] if m]
    return [n for _, n in sorted(found)] + ['normal']


# ---------- 许可 ----------

TERMS = [
    ('CC0', 'ok', r'CC0|creative\s?commons\s+zero|public domain'),
    ('CC BY-NC-ND', 'nd', r'(CC[ -]?)?BY[ -]NC[ -]ND|表示\s*-\s*非営利\s*-\s*改変禁止|NonCommercial-NoDerivatives'),
    ('CC BY-NC-SA', 'nc', r'(CC[ -]?)?BY[ -]NC[ -]SA|表示\s*-\s*非営利\s*-\s*継承|NonCommercial-ShareAlike'),
    ('CC BY-NC', 'nc', r'CC[ -]?BY[ -]NC(?![ -][SN])|Attribution-NonCommercial(?!-)'),
    ('CC BY-ND', 'nd', r'CC[ -]?BY[ -]ND|Attribution-NoDeriv'),
    ('CC BY-SA', 'by', r'CC[ -]?BY[ -]SA|Attribution-ShareAlike|表示\s*-\s*継承'),
    ('CC BY', 'by', r'CC[ -]?BY(?![ -][SN])|Creative Commons Attribution(?! ?-?(Non|Share|NoD))'),
    ('MIT', 'by', r'MIT License|Permission is hereby granted, free of charge'),
    ('Apache-2.0', 'by', r'Apache License'),
]
WARN = [
    ('提到不得用于 AI 或语音合成', r'(AI|人工智能|機械学習|音声合成|声音合成|语音合成|深度学习)[^。\n]{0,24}(禁止|禁じ|不可|不得|できません|ご遠慮|お断り)|(禁止|不得|禁じ)[^。\n]{0,16}(AI\s*(学習|训练|合成)|音声合成|语音合成|声音克隆|voice cloning)|no (ai|voice cloning|synthesis)'),
    ('只限非商用或研究', r'non-?commercial|非営利|非商用|商用利用(は)?(不可|禁止)|研究(目的|用途)|academic|research (use|purpose)'),
    ('不得再分发', r're-?distribut|再配布|不得转载|禁止二传|二次配布'),
    ('需要署名', r'クレジット(表記|を)|credit|attribution|署名'),
    ('有成人内容限制', r'R-?18|アダルト|公序良俗|成人向'),
]


def licenses(files, root):
    out = []
    for f in files:
        name = f.name.lower()
        strong = re.search(r'licen[sc]e|licence|copying|terms|規約|利用|许可|授权|协议|注意|copyright', name)
        if not (strong or 'readme' in name or 'はじめに' in name) or f.suffix.lower() not in ('', '.txt', '.md', '.html', '.rtf') or f.stat().st_size > 2 << 20:
            continue
        s = decode_text(f.read_bytes())
        if f.suffix.lower() == '.html':
            s = re.sub(r'<[^>]+>', ' ', s)
        tags = [t for t, _, pat in TERMS if re.search(pat, s, re.I)][:1]
        warn = [w for w, pat in WARN if re.search(pat, s, re.I)]
        if strong or tags or warn:
            hit = re.search(r'licen[sc]e|規約|許諾|许可|授权|ライセンス', s, re.I)
            at = max(0, hit.start() - 80) if hit and not strong else 0
            out.append({'file': f.relative_to(root).as_posix(), 'tags': tags, 'warn': warn, 'text': s[at:at + 1500].strip()})
    return sorted(out, key=lambda x: (not x['tags'], x['file'].count('/')))[:6]


# ---------- 整库扫描 ----------

def scan(root, name, progress=lambda s: None):
    root = pathlib.Path(root)
    sounds, texts, models, docs, packed = [], [], [], [], 0
    for base, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in ('__MACOSX', '.git', 'node_modules') and not os.path.islink(os.path.join(base, d)))
        for n in sorted(names):
            p = pathlib.Path(base, n); ext = p.suffix.lower()
            if n.startswith('.') or p.is_symlink():
                continue
            if ext in AUDIO:
                sounds.append(p)
            elif ext in ('.ckpt', '.pth', '.pt'):
                models.append(p)
            elif is_archive(n):
                packed += 1
            if ext in TEXT:
                texts.append(p)
            if ext in ('', '.txt', '.md', '.html', '.rtf'):
                docs.append(p)
        if len(sounds) > MAX_FILES:
            raise Problem('音频文件太多，请只选一个声音库的文件夹')
    if not sounds and not models:
        raise Problem('里面有别的压缩包，请先解压它们再导入' if packed else '没有在里面找到音频文件')
    progress(f'找到 {len(sounds)} 段音频，正在对文字')

    rels = [p.relative_to(root) for p in sounds]
    stems = [stem(r.name) for r in rels]
    known_set = set(stems)
    for s in list(known_set):  # JVNV 的文字表省略了说话人前缀：F1_anger_regular_01 → anger_regular_01
        parts = s.split('_')
        known_set.update('_'.join(parts[i:]) for i in (1, 2) if len(parts) > i + 1)
    tables, everywhere = {}, {}
    for p in texts:
        k, d = stem(p.name), p.parent.relative_to(root)
        try:
            if k in known_set and p.suffix.lower() in ('.txt', '.lab'):  # 和音频同名的一句话文本
                t = clean(decode_text(p.read_bytes()[:4000]))
                got = {k: {'text': t, 'speaker': '', 'emotion': ''}} if lang_of(t) and len(t) < 400 and not re.match(r'^[\d.]+\s+[\d.]+\s', t) else {}
                homes = (d, d.parent)
            else:
                got, homes = read_table(p, known_set.__contains__), (d,)
        except (OSError, ValueError, csv.Error, RecursionError):
            continue
        for h in homes:
            for key, v in got.items():
                tables.setdefault(h, {}).setdefault(key, v)
        for key, v in got.items():
            everywhere[key] = v if key not in everywhere or everywhere[key]['text'] == v['text'] else None

    def lookup(rel, s):
        parts = s.split('_')
        for key in [s] + ['_'.join(parts[i:]) for i in (1, 2) if len(parts) > i + 1]:
            for d in rel.parents:
                if key in tables.get(d, ()):
                    return tables[d][key]
            if everywhere.get(key):
                return everywhere[key]
        return None

    shared = os.path.commonpath([str(r.parent) for r in rels]) if rels else ''
    clips = []
    for rel, s in zip(rels, stems):
        hit = lookup(rel, s) or {}
        mood = re.search(r'[【\[（(]([^】\]）)]+)[】\]）)]', s)
        text = hit.get('text', '')
        if not text:  # 不少模型包直接拿台词当文件名
            t = re.sub(r'[【\[][^】\]]*[】\]]', '', s).strip()
            text = t if len(re.findall(r'[ぁ-んァ-ヴ一-龥가-힣]', t)) >= 6 else ''
        inner = rel.parent.parts[len(pathlib.PurePath(shared).parts):] if shared else rel.parent.parts
        who = hit.get('speaker') or next((d for d in inner if not GENERIC.match(d) and not emotion_of(d)), '')
        if not who:
            who = next((d for d in reversed(pathlib.PurePath(shared).parts) if not GENERIC.match(d) and not emotion_of(d)), '') or name
        clips.append({'p': rel.as_posix(), 's': who, 'e': emotion_of(hit.get('emotion', ''), mood[1] if mood else '', s, *reversed(inner)), 't': text, 'l': lang_of(text)})
    with ThreadPoolExecutor(8) as pool:
        for c, d in zip(clips, pool.map(audio.duration, sounds)):
            c['d'] = round(d, 2)

    sex = {}
    for p in texts:  # JVS 的 gender_f0range.txt 之类
        if re.search(r'gender|speaker|spk', p.name, re.I) and p.stat().st_size < 1 << 20:
            for m in re.finditer(r'^\s*([^\s,|]+)[\s,|]+(M|F|male|female|男|女)\b', decode_text(p.read_bytes()), re.M | re.I):
                sex[m[1]] = 'F' if m[2].upper() in ('F', 'FEMALE', '女') else 'M'
    people = {}
    for i, c in enumerate(clips):
        people.setdefault(c['s'], []).append(i)
    if len(people) > 2000:
        raise Problem('认出的说话人太多，请只选一个声音库的文件夹')
    speakers = []
    for n, (who, ids) in enumerate(sorted(people.items()), 1):
        progress(f'正在听第 {n} / {len(people)} 位说话人')
        usable = [i for i in ids if 3 <= clips[i]['d'] <= 10]
        calm = [i for i in usable if clips[i]['e'] in ('', 'normal')] or usable or ids
        pitch = []
        for i in calm[::max(1, len(calm) // 4)][:4]:
            try:
                pitch.append(audio.measure(sounds[i])['f0'])
            except Exception:  # 个别文件坏了，不影响整个库
                pass
        pitch = sorted(x for x in pitch if x)
        moods = {}
        for i in ids:
            moods[clips[i]['e'] or 'normal'] = moods.get(clips[i]['e'] or 'normal', 0) + 1
        speakers.append({'name': who, 'clips': len(ids), 'text': sum(bool(clips[i]['t']) for i in ids), 'usable': sum(bool(clips[i]['t']) for i in usable),
                         'minutes': round(sum(clips[i]['d'] for i in ids) / 60, 1), 'moods': moods, 'f0': pitch[len(pitch) // 2] if pitch else 0,
                         'sex': sex.get(who) or sex_of(who), 'minor': bool(MINOR.search(who)) or bool(MINOR.search(name) and len(people) == 1)})

    found = []
    for n, p in enumerate(models[:60], 1):
        progress(f'正在检查第 {n} 个模型文件')
        item = {'p': p.relative_to(root).as_posix(), 'speaker': '', 'ok': False}
        try:
            item.update(weights.inspect(p)); item['ok'] = item['kind'] != 'other'
        except (weights.Unsafe, OSError) as e:
            item.update(kind='other', why=f'没通过安全检查，不会加载：{e}')
        label = re.split(r'[-_]e\d+', p.stem)[0]
        item['speaker'] = next((s['name'] for s in speakers if s['name'].lower() == label.lower() or s['name'] in p.relative_to(root).parts), speakers[0]['name'] if len(speakers) == 1 else label)
        m = re.search(r'[-_=]e(?:poch=?)?(\d+)', p.stem)
        item['epoch'] = int(m[1]) if m else 0
        found.append(item)
    return {'speakers': speakers, 'licenses': licenses(docs, root), 'weights': found, 'packed': packed}, clips


def new_id(name):
    return hashlib.sha1((name + os.urandom(8).hex()).encode()).hexdigest()[:10]
