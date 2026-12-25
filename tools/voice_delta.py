#!/usr/bin/env python3
"""Offline voice inventory and lip-sync builder for 夜航书店. Python 3.9+."""
import argparse
import array
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from collections import Counter, defaultdict
from datetime import datetime

import voice_reuse

HERE = Path(__file__).resolve().parent
STORY = 'js/story-bookstore.js'
RATE, STEP = 16000, 800
DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
CACHE_VERSION = 'pcm16-20hz-v1'
CUES = '、。！？…，,!?.'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + '\n'


def atomic(path, data):
    """Replace one generated file, never write through an existing symlink."""
    if path.is_symlink():
        raise ValueError(f'拒绝写入符号链接 {path}')
    if isinstance(data, str):
        data = data.encode('utf8')
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        name = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
        except BaseException:
            tmp.close()
            name.unlink(missing_ok=True)
            raise
    try:
        os.replace(name, path)
    finally:
        name.unlink(missing_ok=True)


def command(cmd, root, data=None):
    env = dict(os.environ, GIT_NO_LAZY_FETCH='1', GIT_TERMINAL_PROMPT='0', GIT_ALLOW_PROTOCOL='')
    result = subprocess.run(cmd, input=data, cwd=root, capture_output=True,
                            timeout=40, env=env)
    if result.returncode:
        raise ValueError(result.stderr.decode('utf8', 'replace').strip() or str(cmd))
    return result.stdout


def source(root, spec):
    if spec in ('@old', '@dec25'):
        return json.loads((HERE / 'voice_reference.json').read_text('utf8'))[spec]
    if spec == 'worktree' or spec.startswith('file:'):
        path = root / (STORY if spec == 'worktree' else spec[5:])
        data = path.read_bytes()
        rev = spec
    else:
        if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_./~^-]*', spec):
            raise ValueError(f'不支持的版本 {spec}')
        rev = command(['git', 'rev-parse', '--verify', spec + '^{commit}'], root).decode().strip()
        data = command(['git', 'show', rev + ':' + STORY], root)
    return dict(rev=rev, js=data.decode('utf-8-sig'), sha256=sha(data))


def extract(root, base, target):
    sources = [source(root, s) for s in (base, target)]
    rows = json.loads(command(['node', str(HERE / 'voice_extract.cjs')], root,
                              encode(sources).encode('utf8')))
    meta = [{k: v for k, v in src.items() if k not in ('js', 'rows')} for src in sources]
    return rows, meta


def index(rows, seen):
    groups = defaultdict(list)
    for row in rows:
        key, who = row['id'], row['who']
        if not (re.fullmatch(r'[a-zA-Z0-9_-]+', who) and who != 'lab'
                and re.fullmatch(re.escape(who) + '-[a-z0-9]+', key) and row['ja']):
            raise ValueError(f'角色或 ID 不合法 {who!r} {key!r}')
        if seen.setdefault(key, (who, row['ja'])) != (who, row['ja']):
            raise ValueError(f'voiceId 碰撞 {key}，停止导出')
        groups[key].append(row)
    return dict(groups)


def pair_lines(old, new):
    """Match occurrences with unambiguous anchors only, independent of line order."""
    left, right = set(range(len(old))), set(range(len(new)))
    matches = {}

    def buckets(rows, indices, fields):
        groups = defaultdict(list)
        for i in indices:
            groups[tuple(rows[i][f] for f in fields)].append(i)
        return groups

    for fields in [('who', 'zh', 'id', 'tone'), ('who', 'zh', 'id'),
                   ('who', 'label', 'zh'), ('who', 'zh'), ('id', 'tone'), ('id',)]:
        a, b = buckets(old, left, fields), buckets(new, right, fields)
        for key in a.keys() & b.keys():
            if len(a[key]) == len(b[key]) == 1:
                i, j = a[key][0], b[key][0]
                matches[j] = (i, '+'.join(fields))
                left.remove(i)
                right.remove(j)
    changes = []
    strip = str.maketrans('', '', CUES + ' \t\u3000')
    for j, row in enumerate(new):
        if j not in matches:
            changes.append(dict(before=None, after=row, match=None, flags=['unmatched_new']))
            continue
        i, why = matches[j]
        flags = [k for k in ('id', 'ja', 'tone', 'zh', 'expr') if old[i][k] != row[k]]
        first, second = old[i]['ja'], row['ja']
        delta = {c: second.count(c)-first.count(c) for c in CUES if second.count(c)!=first.count(c)}
        if first != second and first.translate(strip) == second.translate(strip):
            flags.append('punctuation_only')
        changes.append(dict(before=old[i], after=row, match=why, flags=flags, cue_delta=delta))
    for i in sorted(left):
        changes.append(dict(before=old[i], after=None, match=None, flags=['unmatched_old']))
    return changes


def tones(rows):
    return sorted({r['tone'] for r in rows})


def compare(old, new):
    seen = {}
    a, b = index(old, seen), index(new, seen)
    changes = pair_lines(old, new)
    roles = {}
    for who in sorted({r['who'] for r in old + new}):
        x, y = [{k for k, v in g.items() if v[0]['who'] == who} for g in (a, b)]
        roles[who] = dict(old=len(x), target=len(y), retained=len(x & y),
                          new_ids=len(y - x), retired=len(x - y))
    totals = {k: sum(r[k] for r in roles.values()) for k in
              ('old', 'target', 'retained', 'new_ids', 'retired')}
    totals.update({k: sum(k in c['flags'] for c in changes)
                   for k in ['id', 'tone', 'expr', 'zh', 'punctuation_only',
                             'unmatched_old', 'unmatched_new']})
    totals['tone_only'] = sum('tone' in c['flags'] and 'id' not in c['flags'] for c in changes)
    totals['tone_conflicts'] = sum(len(tones(v)) > 1 for v in b.values())
    report = dict(counts=totals, roles=roles, changes=changes,
                  new_ids=sorted(b.keys() - a.keys()), retired=sorted(a.keys() - b.keys()),
                  retained=sorted(a.keys() & b.keys()))
    return a, b, report


def task(rows):
    # Same key order and last-occurrence convention as tools/voice-lines.js.
    r = rows[-1]
    t = dict(file=f"assets/voice/{r['who']}/{r['id']}.mp3", who=r['who'], ja=r['ja'])
    if r['tone']:
        t['tone'] = r['tone']
    t['zh'] = r['zh']
    return t


def curve(pcm):
    """Numerically equivalent to tools/voice-env.py for 16 kHz signed mono PCM."""
    if not pcm:
        raise ValueError('没有可解码的样本')
    rms = []
    for start in range(0, len(pcm), STEP):
        frame = pcm[start:start+STEP]
        rms.append(math.sqrt(sum(v*v for v in frame) / len(frame)))
    top = sorted(rms)[int(len(rms) * 0.95)] or 1
    levels = (min(1, max(0, v/top - 0.08) / 0.92) ** 0.7 for v in rms)
    return ''.join(DIGITS[round(v * 35)] for v in levels)


def decoder():
    return shutil.which('ffmpeg') or shutil.which('afconvert')


def check_mp3(data):
    """Check ordinary MPEG Layer III frames, including truncated but decodable files."""
    pos = 0
    while data[pos:pos+3] == b'ID3':
        size = 0
        for byte in data[pos+6:pos+10]:
            size = (size << 7) | (byte & 127)
        pos += 10 + size
    start = pos
    while pos + 4 <= len(data):
        a, b, c, d = data[pos:pos+4]
        version = (b >> 3) & 3
        rate, index = (c >> 2) & 3, c >> 4
        if a != 255 or b & 0xe6 != 0xe2 or version == 1 or rate == 3 or index == 15:
            if pos != start:
                break  # trailing tag or a discontinuity for the decoder to check
            pos += 1
            start = pos
            continue
        if not index:  # free-format MP3 has no fixed frame length in its header
            return
        hz = (44100, 48000, 32000)[rate] >> (0 if version == 3 else 1 if version == 2 else 2)
        high = version == 3
        rates = ((0,32,40,48,56,64,80,96,112,128,160,192,224,256,320) if high else
                 (0,8,16,24,32,40,48,56,64,80,96,112,128,144,160))
        length = (144000 if high else 72000) * rates[index] // hz + ((c >> 1) & 1)
        if pos + length > len(data):
            raise ValueError('MP3 帧被截断')
        if pos == start:
            mono = d >> 6 == 3
            side = (17 if mono else 32) if high else (9 if mono else 17)
            x = pos + 4 + side
            if data[x:x+4] in (b'Xing', b'Info'):
                flags = int.from_bytes(data[x+4:x+8], 'big')
                off = x + 8 + 4 * (flags & 1)
                if flags & 2 and int.from_bytes(data[off:off+4], 'big') > len(data) - start:
                    raise ValueError('文件短于 MP3 头声明的音频长度')
        pos += length
    if pos == start:
        raise ValueError('未找到 MP3 音频帧')


def decode(data, binary):
    # Decode the exact bytes we hashed, isolated from concurrent file replacement.
    check_mp3(data)
    with tempfile.TemporaryDirectory() as tmp:
        src, wav = Path(tmp) / 'clip.mp3', Path(tmp) / 'clip.wav'
        src.write_bytes(data)
        if Path(binary).stem == 'ffmpeg':
            args = [binary, '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist',
                    'file,pipe', '-f', 'mp3', '-i', str(src), '-vn', '-ac', '1',
                    '-ar', str(RATE), '-c:a', 'pcm_s16le', str(wav)]
        else:
            args = [binary, '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '1', str(src), str(wav)]
        result = subprocess.run(args, capture_output=True, timeout=90)
        if result.returncode:
            raise ValueError(result.stderr.decode('utf8', 'replace')[:500] or '解码失败')
        with wave.open(str(wav), 'rb') as f:
            if (f.getframerate(), f.getsampwidth(), f.getnchannels()) != (RATE, 2, 1):
                raise ValueError('解码格式异常')
            pcm = array.array('h', f.readframes(f.getnframes()))
            if sys.byteorder == 'big':
                pcm.byteswap()
    return curve(pcm), len(pcm)


def inspect_audio(path, binary, cache, refresh=False):
    if path.is_symlink() or path.parent.is_symlink():
        return dict(status='unknown', error='跳过符号链接')
    try:
        path.stat()
        if not path.is_file():
            return dict(status='unknown', error='不是普通文件')
        data = path.read_bytes()
    except FileNotFoundError:
        return dict(status='missing')
    except OSError as exc:
        return dict(status='unknown', error=str(exc))
    digest = sha(data)
    info = dict(sha256=digest, bytes=len(data))
    if not data:
        return dict(info, status='empty')
    if data.startswith(b'version https://git-lfs.github.com/spec/'):
        return dict(info, status='lfs', error='仅有 Git LFS 指针')
    if not binary:
        return dict(info, status='unknown', error='缺少 ffmpeg / afconvert')
    key = sha(f'{CACHE_VERSION}:{binary}:{digest}'.encode())
    saved = cache / (key + '.json')
    if not refresh and saved.is_file() and not saved.is_symlink():
        try:
            item = json.loads(saved.read_text('utf8'))
            if (item['sha256'] == digest and item['samples'] > 0
                    and re.fullmatch('[0-9a-z]+', item['curve'])
                    and len(item['curve']) == (item['samples'] + STEP-1)//STEP):
                return dict(info, status='valid', curve=item['curve'],
                            samples=item['samples'], cached=True)
        except (KeyError, TypeError, ValueError):
            pass
    try:
        levels, n = decode(data, binary)
    except (ValueError, wave.Error, EOFError) as exc:
        return dict(info, status='invalid', error=str(exc))
    except (OSError, subprocess.TimeoutExpired) as exc:
        return dict(info, status='unknown', error=str(exc))
    if not levels.strip('0'):
        return dict(info, status='silent', samples=n)
    item = dict(info, status='valid', curve=levels, samples=n)
    atomic(saved, encode(item))
    return dict(item, cached=False)


def mkdir(path):
    if path.is_symlink():
        raise ValueError(f'拒绝写入符号链接 {path}')
    path.mkdir(parents=True, exist_ok=True)
    return path


def audio_path(folder, row):
    return folder / row['who'] / (row['id'] + '.mp3')


def approve_key(rows, info):
    # A review is specific to the audio bytes, speaker, text AND requested tone.
    return sha(encode([rows[0]['id'], rows[0]['ja'], tones(rows), info['sha256']]).encode())


def inventory(a, b, folder, work, *, accept=(), refresh=False, mode="scan", reconsider=False):
    cache = mkdir(work / 'cache')
    reviews = mkdir(work / 'reviews')
    binary = decoder()
    groups = {**b, **{k: v for k, v in a.items() if k not in b}}
    def inspect(path):
        return inspect_audio(path, binary, cache, refresh)

    audio = {key: inspect(audio_path(folder, rows[0])) for key, rows in groups.items()}
    eligible = {k for k in b.keys() & a.keys() if len(tones(b[k])) == 1
                and tones(a[k]) != tones(b[k]) and audio[k]['status'] == 'valid'}
    invalid = set(accept) - eligible
    if invalid:
        raise ValueError('只能确认已有可用音频且语气变化的 ID：' + ', '.join(sorted(invalid)))
    reuse = voice_reuse.route(a, b, folder, work, audio, mode, inspect,
                              lambda path, data: atomic(path, encode(data)), reconsider)
    levels = {}
    for key, info in audio.items():
        if info['status'] == 'valid':
            value = info.pop('curve')
            if key in b:
                levels[key] = value
    checks, pending, review = {}, defaultdict(list), defaultdict(list)
    for key, rows in b.items():
        info = audio[key]
        old_tones, now = tones(a.get(key, [])), tones(rows)
        reasons = []
        outcome = reuse.get(key, {}).get('result')
        if outcome in ('awaiting_listen', 'protected', 'error', 'source_unverified', 'would_copy'):
            reasons.append(outcome)
        if len(now) > 1:
            reasons.append('conflicting_tones')
        if key in a and old_tones != now:
            reasons.append('tone_changed')
        if info['status'] in ('unknown', 'lfs', 'silent'):
            reasons.append(info['status'])
        if reasons == ['tone_changed'] and info['status'] == 'valid':
            token = approve_key(rows, info)
            record = reviews / (token + '.json')
            if key in accept or (record.is_file() and record.read_text('utf8') == encode([key, token])):
                reasons = []
                info['approved'] = True
        if reasons and (info['status'] not in ('missing', 'empty', 'invalid')
                        or 'conflicting_tones' in reasons or outcome in reasons):
            action = 'review'
            review[rows[0]['who']].append(dict(id=key, reasons=reasons, audio=info,
                                              previous_tones=old_tones, occurrences=rows,
                                              reuse=reuse.get(key),
                                              task=task(rows) if len(now) == 1 else None))
        elif info['status'] == 'valid':
            action = 'ready'
        else:
            action = 'pending'
            pending[rows[0]['who']].append(task(rows))
        checks[key] = dict(who=rows[0]['who'], file=task(rows)['file'], audio=info,
                           id_status='retained' if key in a else 'new',
                           previous_tones=old_tones, target_tones=now, action=action,
                           lines=[r['line'] for r in rows])
    for key in set(accept):
        token = approve_key(b[key], audio[key])
        atomic(reviews / (token + '.json'), encode([key, token]))
    retired = {k: dict(file=task(a[k])['file'], audio=audio[k]) for k in a if k not in b}
    known = {audio_path(folder, v[0]) for v in groups.values()}
    extra = []
    if folder.is_dir():
        for sub in folder.iterdir():
            if sub.name == 'lab' or sub.is_symlink() or not sub.is_dir():
                continue
            extra.extend(p.relative_to(folder).as_posix() for p in sub.glob('*.mp3') if p not in known)
    summary = dict(target=len(b), valid=len(levels), ready=0, pending=0, review=0)
    summary.update(Counter(v['action'] for v in checks.values()))
    summary['audio'] = dict(Counter(audio[k]['status'] for k in b))
    summary['cache_hits'] = sum(bool(audio[k].get('cached')) for k in b)
    summary['per_role'] = {
        who: dict(Counter(v['action'] for v in checks.values() if v['who'] == who))
        for who in sorted({v['who'] for v in checks.values()})}
    summary['reuse'] = dict(Counter(item['result'] for item in reuse.values()))
    result = dict(folder=str(folder), decoder=binary, summary=summary, target=checks, reuse=reuse,
                  retired=retired, other_mp3=sorted(extra))
    return result, pending, review, levels


def env_text(levels):
    return 'window.VOICE_ENV = ' + json.dumps(levels, sort_keys=True) + ';\n'


def install(folder, run, result, levels, partial):
    if not levels:
        raise ValueError('没有可用音频，禁止写入空口型表')
    if not partial and result['summary']['ready'] != result['summary']['target']:
        raise ValueError('仍有待配音或待复核项。确认需要部分口型时再加 --allow-partial')
    dest = folder / 'env.js'
    if dest.is_symlink():
        raise ValueError('拒绝替换符号链接 env.js')
    for key in levels:
        item = result['target'][key]
        path = folder / item['who'] / (key + '.mp3')
        if path.is_symlink() or path.parent.is_symlink() or sha(path.read_bytes()) != item['audio']['sha256']:
            raise ValueError(f'检查后音频发生变化，请重新扫描 {key}')
    content = env_text(levels).encode('utf8')
    if dest.exists():
        before = dest.read_bytes()
        if before == content:
            return '口型文件内容相同，未改写'
        atomic(run / 'env.previous.js', before)
        if dest.read_bytes() != before:
            raise ValueError('env.js 有并发修改，已停止')
    atomic(dest, content)
    return f'已写入 {dest}，共 {len(levels)} 条'


def csv_diff(path, changes):
    with path.open('x', encoding='utf-8-sig', newline='') as f:
        out = csv.writer(f)
        fields = ('line', 'id', 'ja', 'tone', 'expr', 'zh')
        out.writerow(['who', 'flags', 'match', 'cue_delta'] +
                     [s+'_'+k for k in fields for s in ('old', 'new')])
        for c in changes:
            old, new = c['before'] or {}, c['after'] or {}
            values = [r.get(k, '') for k in fields for r in (old, new)]
            # Keep spreadsheet programs from evaluating dialogue as formulas.
            values = ["'" + v if isinstance(v, str) and v.lstrip().startswith(('=', '+', '-', '@'))
                      else v for v in values]
            cue = json.dumps(c['cue_delta'], ensure_ascii=False) if c.get('cue_delta') else ''
            out.writerow([(new or old)['who'], ','.join(c['flags']), c['match'], cue] + values)


def arguments():
    p = argparse.ArgumentParser(description='夜航书店 · 本地配音管理（无合成、无上传）')
    p.add_argument('mode', choices=['diff', 'scan', 'listen', 'env'],
                   help='对比 / 自动复用并导出 / 本地试听确认并导出 / 重建口型')
    p.add_argument('--root', type=Path, default=Path.cwd(), help='游戏根目录（默认当前目录）')
    p.add_argument('--base', default='@old', help='@old（默认）、@dec25、Git 版本、worktree、file:路径')
    p.add_argument('--target', default='worktree', help='默认 worktree，支持与 --base 相同的来源')
    p.add_argument('--audio-dir', type=Path, default=Path('assets/voice'), help='音频根目录')
    p.add_argument('--out', type=Path, default=Path('.voice-work'), help='工作目录')
    p.add_argument('--refresh', action='store_true', help='忽略缓存，重新解码')
    p.add_argument('--accept', action='append', default=[], metavar='ID', help='scan 时确认语气，可重复')
    p.add_argument('--dry-run', action='store_true', help='scan 仅预览复用，不复制音频')
    p.add_argument('--reconsider', action='store_true', help='listen 重新试听已有决定且新文件仍缺失的项目')
    p.add_argument('--apply', action='store_true', help='仅 env 可用，备份后正式写入')
    p.add_argument('--allow-partial', action='store_true', help='允许写入不完整的口型表')
    args = p.parse_args()
    if args.dry_run and (args.mode != 'scan' or args.accept):
        p.error('--dry-run 只用于 scan，不能与 --accept 同用')
    if args.reconsider and args.mode != 'listen':
        p.error('--reconsider 只用于 listen')
    if args.apply and args.mode != 'env' or args.allow_partial and not args.apply:
        p.error('--apply 只用于 env，--allow-partial 必须与 --apply 一起使用')
    if args.accept and args.mode != 'scan':
        p.error('--accept 只用于 scan')
    return args


def main(args):
    root = args.root.resolve()
    folder = (root / args.audio_dir).resolve()
    work = (root / args.out).resolve()
    if folder.name.lower() == 'lab' or folder in (work, *work.parents):
        raise ValueError('不允许选择 lab 或把工作目录放在音频目录内')
    if args.mode != 'diff' and folder.exists() and not folder.is_dir():
        raise ValueError('音频目录不是文件夹')
    (old, new), meta = extract(root, args.base, args.target)
    a, b, report = compare(old, new)
    report.update(base=meta[0], target=meta[1])
    if not b:
        raise ValueError('目标剧本没有配音行，请检查剧本或解析器')
    mkdir(work)
    run = Path(tempfile.mkdtemp(prefix=datetime.now().strftime('%Y%m%d-%H%M%S-'), dir=work))
    atomic(run / 'diff.json', encode(report))
    csv_diff(run / 'diff.csv', report['changes'])
    c = report['counts']
    print(f"目标 {c['target']} | 新 ID {c['new_ids']} | 保留 {c['retained']} | 退出 {c['retired']}"
          f" | 语气变化 {c['tone']} | 表情变化 {c['expr']}")
    if args.mode != 'diff':
        if not folder.is_dir():
            print(f'注意：未找到 {folder}，请核对是否指向真实音频目录。', file=sys.stderr)
        result, pending, review, levels = inventory(a, b, folder, work, accept=args.accept,
                                                    refresh=args.refresh, reconsider=args.reconsider,
                                                    mode='preview' if args.dry_run else args.mode)
        atomic(run / 'inventory.json', encode(result))
        for name, tasks in [('pending', pending), ('review', review)]:
            sub = mkdir(run / name)
            for who in report['roles']:
                atomic(sub / (who + '.json'), encode(tasks[who]))
        atomic(run / 'env.preview.js', env_text(levels))
        s = result['summary']
        print(f"可解码且非静音 {s['valid']} | 就绪 {s['ready']} | 待合成 {s['pending']}"
              f" | 待复核 {s['review']} | 命中缓存 {s['cache_hits']}")
        outcomes = s['reuse']
        if outcomes:
            print(f"复用清单 | 已复制 {outcomes.get('copied',0)} | 待试听 {outcomes.get('awaiting_listen',0)}"
                  f" | 已有 {outcomes.get('exists',0)} | 预览可复制 {outcomes.get('would_copy',0)}")
            if outcomes.get('awaiting_listen'):
                print('运行 listen 并沿用相同目录及版本参数，逐句试听并决定。')
        for who, counts in s['per_role'].items():
            print(f"  {who}: 就绪 {counts.get('ready',0)} / 待合成 {counts.get('pending',0)}"
                  f" / 待复核 {counts.get('review',0)}")
        if s['audio'].get('unknown'):
            print('有音频无法检查，请查看 inventory.json 的 error 字段。', file=sys.stderr)
    atomic(run / 'complete.json', encode(dict(mode=args.mode, target=meta[1])))
    print('输出目录', run, flush=True)
    if args.apply:
        print(install(folder, run, result, levels, args.allow_partial))


if __name__ == '__main__':
    try:
        main(arguments())
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        print('错误：', exc, file=sys.stderr)
        sys.exit(2)
    except KeyboardInterrupt:
        print('已中断，重跑即可利用已完成的缓存。', file=sys.stderr)
        sys.exit(130)
