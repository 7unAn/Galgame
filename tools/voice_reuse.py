"""The 17 reviewed punctuation edits from 46913353 to 3124c3cc."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent


def matching_rules(before, after):
    """IDs alone do not cover tone changes, duplicates or a later rewrite."""
    rules = json.loads((HERE / 'voice_reuse.json').read_text('utf8'))
    snapshot = json.loads((HERE / 'voice_reference.json').read_text('utf8'))
    originals, edits = [{row['id']: row for row in snapshot[version]['rows']}
                        for version in ('@old', '@dec25')]
    if (len({r['new'] for r in rules}) != len(rules)
            or any(r['mode'] not in ('auto', 'listen', 'synthesize') for r in rules)):
        raise ValueError('复用清单有重复目标或未知操作')
    fields = ('who', 'ja', 'tone', 'zh', 'expr')
    strip = str.maketrans('', '', '、。！？…，,!?. \t\u3000')
    for rule in rules:
        old, new = rule['old'], rule['new']
        if (len(before.get(old, [])) != 1 or len(after.get(new, [])) != 1
                or new in before or old in after):
            continue
        first, last = before[old][0], after[new][0]
        if any(row[k] != ref[k] for row, ref in ((first, originals[old]), (last, edits[new]))
               for k in fields):
            continue
        if (any(first[k] != last[k] for k in ('who', 'tone', 'zh', 'expr'))
                or first['ja'].translate(strip) != last['ja'].translate(strip)):
            raise ValueError(f'清单中的改动不只涉及标点 {new}')
        yield rule


def checked_bytes(src, digest):
    if src.is_symlink() or src.parent.is_symlink() or not src.is_file():
        raise ValueError('源文件不可用')
    data = src.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('旧音频在扫描或试听后发生变化，请重新扫描')
    return data


def publish(src, dest, digest):
    """Publish a fully written independent inode, with no replace window."""
    if src.parent != dest.parent:
        raise ValueError('源和目标必须在同一个角色目录')
    data = checked_bytes(src, digest)
    with tempfile.TemporaryDirectory(prefix='.voice-copy-', dir=dest.parent) as tmp:
        stage = Path(tmp) / 'ready'
        with stage.open('xb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        # Only link our temporary copy, never the original recording. Even if
        # another writer just created dest, link() fails without touching it.
        os.link(stage, dest)


def play(src, digest):
    data = checked_bytes(src, digest)
    for name, flags in [('afplay', []), ('ffplay', ['-nodisp', '-autoexit', '-v', 'error']),
                        ('mpv', ['--no-config', '--no-video', '--really-quiet'])]:
        binary = shutil.which(name)
        if binary:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / 'listen.mp3'
                path.write_bytes(data)
                result = subprocess.run([binary, *flags, str(path)], stdin=subprocess.DEVNULL,
                                        capture_output=True, timeout=120)
                if result.returncode or result.stderr.strip() and name == 'ffplay':
                    raise ValueError('播放器无法正常播放，请检查本机音频输出')
                return
    raise ValueError('需要本机播放器 afplay、ffplay 或 mpv')


def listen(rule, first, last, src, digest):
    print(f"\n#{rule['no']:02}  {first['id']} → {last['id']}  {last['zh']}")
    print(f"旧  {first['ja']}\n新  {last['ja']}\n语气  {last['tone']}\n{rule['note']}", flush=True)
    while True:
        play(src, digest)
        while True:
            try:
                choice = input('y 复用 / n 重合成 / r 重播 / s 跳过 / q 结束试听 [s] ').strip().lower()
            except EOFError:
                return 'quit'
            if choice == 'r':
                break
            if choice in ('y', 'n', 's', 'q', ''):
                return {'y':'approved', 'n':'rejected', 'q':'quit'}.get(choice, 'skip')


def route(before, after, folder, work, audio, mode, inspect, save, reconsider=False):
    """Return per-ID outcomes. Only scan and listen may publish audio."""
    results = {}
    interactive = mode == 'listen'
    for rule in matching_rules(before, after):
        old, new = rule['old'], rule['new']
        first, last = before[old][0], after[new][0]
        directory = folder / last['who']
        src, dest = directory / (old + '.mp3'), directory / (new + '.mp3')
        source, target = audio[old], audio[new]
        item = results[new] = dict(rule, source_status=source['status'])
        if target['status'] != 'missing':
            item['result'] = 'exists' if target['status'] == 'valid' else 'protected'
            continue
        if rule['mode'] == 'synthesize':
            item['result'] = 'synthesize'
            continue
        if source['status'] != 'valid':
            item['result'] = ('source_unverified' if source['status'] in ('unknown','lfs')
                              else 'source_unavailable')
            continue
        digest = source['sha256']
        item['source_sha256'] = digest
        try:
            if rule['mode'] == 'listen':
                record = work / 'reviews' / f'listen-{old}-{new}-{digest}.json'
                decision = None
                if record.is_file() and not record.is_symlink():
                    entry = json.loads(record.read_text('utf8'))
                    if isinstance(entry, dict) and entry.get('binding') == [old, new, digest, last['tone']]:
                        decision = entry.get('decision')
                if interactive and (decision is None or reconsider):
                    answer = listen(rule, first, last, src, digest)
                    if answer == 'quit':
                        interactive = False
                    if answer in ('approved', 'rejected'):
                        checked_bytes(src, digest)
                        save(record, dict(binding=[old, new, digest, last['tone']], decision=answer))
                        decision = answer
                if decision != 'approved':
                    item['result'] = 'rejected' if decision == 'rejected' else 'awaiting_listen'
                    continue
            if mode not in ('scan', 'listen'):
                item['result'] = 'would_copy'
                continue
            try:
                publish(src, dest, digest)
            except FileExistsError:
                item['result'] = 'exists'
            else:
                item['result'] = 'copied'
            audio[new] = inspect(dest)
            if audio[new]['status'] != 'valid':
                item['result'] = 'protected'
        except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
            item.update(result='error', error=str(exc))
            print(f'保留待复核 {new}，{exc}')
    return results
