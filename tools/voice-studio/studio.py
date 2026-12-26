"""换声工具的核心：声音库清单、三位角色各用谁的声音、批量生成、替换和换回。

全部数据放在 assets/voice/studio/（已被 .gitignore 排除）：
  library/<编号>/   导入的声音库和识别结果
  refs/             交给模型的参考音频
  takes/<角色>/<声音>/  生成的台词；重录会另存一版，旧的留着
  backups/<时间>/   每次替换前的录音和 env.js
这里没有任何删除文件的功能。
"""
import hashlib, json, os, pathlib, re, shutil, tempfile, threading, time, traceback

import audio, library
from engine import Engine, find
from library import NAMES, Problem

# 音高目标（Hz）：三位都是二十多岁以上的成年女性，自动分配时按这个挑
TARGET = {'xu': 237, 'sumian': 245, 'xinghe': 290}
SAFE = re.compile(r'^[a-z]+-[0-9a-z]+$')


def load(path, default):
    try:
        return json.loads(pathlib.Path(path).read_text('utf8'))
    except (OSError, ValueError):
        return default


def save(path, data):
    path = pathlib.Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_text(data if isinstance(data, str) else json.dumps(data, ensure_ascii=False), 'utf8')
    os.replace(tmp, path)


def put(src, dst):
    dst = pathlib.Path(dst); dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + '.tmp'); shutil.copyfile(src, tmp); os.replace(tmp, dst)


def digest(*x):
    return hashlib.sha1(json.dumps(x, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]


# 生成时的随机程度：平静的句子收着念，激动的放开一点。12-26 用户按这套参数试听选定了声线
STEADY, LIVELY = {'temperature': 0.8, 'top_p': 0.9, 'top_k': 12}, {'temperature': 0.9, 'top_p': 0.93, 'top_k': 15}


class Studio:
    def __init__(self, game, home=None):
        self.game = pathlib.Path(game).resolve()
        self.voice = self.game / 'assets' / 'voice'
        self.home = pathlib.Path(home) if home else self.voice / 'studio'
        self.home.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.conf = {'cast': {}, 'lines': {}, 'readings': {'白昼': 'ハクチュウ', 'はくちゅう': 'ハクチュウ', 'くろせゆう': 'クロセ・ユウ'}, 'engine': '', **load(self.home / 'settings.json', {})}
        self.libs, self.clips = {}, {}
        for f in sorted((self.home / 'library').glob('*/library.json')):
            lib = load(f, None)
            if lib:
                self.libs[lib['id']] = lib
        self.lines, self.names, self.takes = [], {}, {}
        # 逐句的声音指导（可选）：游戏文件夹旁边的 art/voice-direction.json，写了每句的情绪、语速和随机程度
        notes = load(self.game.parent / 'art' / 'voice-direction.json', {})
        self.notes = {x['id']: x for v in (notes.values() if isinstance(notes, dict) else [notes]) if isinstance(v, list) for x in v if isinstance(x, dict) and x.get('id')}
        self.job = {'kind': '', 'state': 'idle', 'text': '', 'done': 0, 'total': 0, 'fails': [], 'left': 0}
        self.stopping, self.measured = False, load(self.home / 'measured.json', {})
        self.engine = Engine(self.home / 'engine')
        self.locate()

    def locate(self):
        self.sovits, self.python = find(self.game, self.conf['engine'])
        audio.find_ffmpeg([str(p) for p in (self.python and self.python.parent.parent, self.sovits, self.sovits and self.sovits.parent) if p])

    def keep(self):
        save(self.home / 'settings.json', self.conf)

    # ---------- 后台任务 ----------

    def work(self, kind, text, fn):
        with self.lock:
            if self.job['state'] == 'running':
                raise Problem('还有一件事在进行，等它做完或先停下')
            self.stopping = False
            self.job = {'kind': kind, 'state': 'running', 'text': text, 'done': 0, 'total': 0, 'fails': [], 'left': 0}

        def body():
            job = self.job
            try:
                fn(job); job['state'] = 'done'
            except InterruptedError:
                job.update(state='stopped', text='已停下，做好的都留着')
            except Problem as e:
                job.update(state='failed', text=str(e))
            except Exception as e:
                traceback.print_exc(); job.update(state='failed', text=str(e) or type(e).__name__)
        threading.Thread(target=body, daemon=True).start()

    # ---------- 声音库 ----------

    def add(self, path):
        """导入本机的文件夹或压缩包。文件夹就地读取，不复制。"""
        p = pathlib.Path(os.path.expanduser(str(path).strip().strip('\'"'))).resolve()
        if not p.exists():
            raise Problem('找不到这个位置：' + str(p))
        if p.is_dir() and (p == pathlib.Path.home() or len(p.parts) < 3):
            raise Problem('这个文件夹太大了，请选声音库自己的文件夹')
        if p.is_file() and not library.is_archive(p.name):
            raise Problem('请选文件夹或压缩包（zip、tar.gz、7z、rar）')
        same = next((x for x in self.libs.values() if x['source'] == str(p)), None)
        self._import(p, p.name, same and same['id'], str(p))

    def upload_dir(self, batch):
        if not re.fullmatch(r'[0-9a-f]{8,32}', batch):
            raise Problem('上传编号不对')
        return self.home / 'uploads' / batch

    def finish_upload(self, batch):
        d = self.upload_dir(batch); top = [x for x in d.iterdir() if not x.name.startswith('.')] if d.exists() else []
        if not top:
            raise Problem('没有收到文件')
        p = top[0] if len(top) == 1 and (top[0].is_dir() or library.is_archive(top[0].name)) else d
        self._import(p, p.name if p != d else f'上传的 {len(top)} 个文件', None, str(p))

    def _import(self, p, name, old, source):
        label = re.sub(r'\.(zip|tar|tar\.\w+|tgz|tbz2|txz|7z|rar)$', '', name, flags=re.I)

        def go(job):
            lid = old or library.new_id(label); here = self.home / 'library' / lid; root = p
            if p.is_file():
                root = here / ('files' if not (here / 'files').exists() else 'files-' + time.strftime('%Y%m%d%H%M%S'))
                job['text'] = '正在解压 ' + name
                here.mkdir(parents=True, exist_ok=True); library.extract(p, root)
            info, clips = library.scan(root, label, lambda s: job.update(text=s))
            before = self.libs.get(lid, {})
            lib = {'id': lid, 'name': label, 'source': source, 'root': str(root), 'added': time.strftime('%Y-%m-%d %H:%M'), 'confirmed': before.get('confirmed', ''), 'texts': before.get('texts', {}), 'hidden': False, **info}
            save(here / 'clips.json', clips); save(here / 'library.json', lib)
            with self.lock:
                self.libs[lid] = lib; self.clips.pop(lid, None)
            job['text'] = f'「{label}」识别好了：{len(info["speakers"])} 位说话人，{len(clips)} 段音频'
            job['lib'] = lid
        self.work('import', '正在读取 ' + name, go)

    def lib(self, lid):
        if lid not in self.libs:
            raise Problem('没有这个声音库')
        return self.libs[lid]

    def keep_lib(self, lib):
        save(self.home / 'library' / lib['id'] / 'library.json', lib)

    def clips_of(self, lid):
        if lid not in self.clips:
            self.clips[lid] = load(self.home / 'library' / self.lib(lid)['id'] / 'clips.json', [])
        return self.clips[lid]

    def clip(self, lid, i):
        lib, clips = self.lib(lid), self.clips_of(lid)
        if not 0 <= i < len(clips):
            raise Problem('没有这段音频')
        c = dict(clips[i], i=i); own = lib['texts'].get(c['p'])
        if own:
            c.update(t=own, l=library.lang_of(own))
        return c

    def clip_path(self, lid, i):
        return pathlib.Path(self.lib(lid)['root']) / self.clip(lid, i)['p']

    def confirm(self, lid, yes):
        lib = self.lib(lid); lib['confirmed'] = time.strftime('%Y-%m-%d %H:%M') if yes else ''; self.keep_lib(lib)

    def hide(self, lid, yes=True):
        lib = self.lib(lid); lib['hidden'] = yes; self.keep_lib(lib)
        if yes:
            for who in [w for w, c in self.conf['cast'].items() if lid in (c['lib'], (c.get('tone') or {}).get('lib'))]:
                del self.conf['cast'][who]
            self.keep()

    def set_text(self, lid, i, text):
        lib = self.lib(lid); text = re.sub(r'\s+', ' ', text).strip()
        if text and not library.lang_of(text):
            raise Problem('请填这段录音里说的原话')
        lib['texts'][self.clip(lid, i)['p']] = text; self.keep_lib(lib)

    def person(self, lid, name):
        return next((s for s in self.lib(lid)['speakers'] if s['name'] == name), None) or self._no('声音库里没有这位说话人')

    @staticmethod
    def _no(text):
        raise Problem(text)

    # ---------- 挑参考音频 ----------

    def quality(self, lid, i):
        p = self.clip_path(lid, i); key = f'{lid}/{self.clips_of(lid)[i]["p"]}'
        if key not in self.measured:
            try:
                self.measured[key] = audio.measure(p)
            except Exception:
                self.measured[key] = {'f0': 0, 'quiet': 1, 'peak': 1}
        return self.measured[key]

    def references(self, lid, name):
        """每种情绪挑几条最合适的参考：3 到 10 秒、有准确文字、不削波、停顿少、音高接近本人平时。"""
        person = self.person(lid, name); base = person['f0'] or 230; groups = {}
        for i, raw in enumerate(self.clips_of(lid)):
            if raw['s'] == name and raw['e'] != 'other' and raw['d'] <= 10 and raw['d'] >= 0.8:
                c = self.clip(lid, i)
                if c['t'] or raw['d'] >= 3:
                    groups.setdefault(c['e'] or 'normal', []).append(c)
        out = {}
        for mood, items in groups.items():
            def first(c):
                rate = len(c['t']) / c['d'] if c['t'] else 0
                return (not c['t'], c['d'] < 3, not 2.5 <= rate <= 9, abs(c['d'] - 5.5))
            short = sorted(items, key=first)[:8]
            for c in short:
                q = self.quality(lid, c['i']); c.update(f0=q['f0'], quiet=q['quiet'])
                drift = abs(q['f0'] / base - 1) if q['f0'] else 0.5
                c['score'] = (0 if c['t'] else 9) + (3 if c['d'] < 3 else 0) + abs(c['d'] - 5.5) * 0.12 + q['quiet'] * 3 + (2 if q['peak'] > 0.995 else 0) + drift * (3 if mood in ('normal', 'whisper') else 1)
            out[mood] = [{k: c[k] for k in ('i', 'p', 't', 'l', 'd', 'f0')} for c in sorted(short, key=lambda c: c['score'])]
        save(self.home / 'measured.json', self.measured)
        return out

    def _refs(self, lid, name, cache):
        if (lid, name) not in cache:
            cache[lid, name] = self.references(lid, name)
        return cache[lid, name]

    def pick(self, cast, mood_list, cache):
        """返回 (情绪, [主参考片段], 主参考所在的库, [辅助参考片段], 辅助所在的库)。"""
        tone = cast.get('tone') or {'lib': cast['lib'], 'speaker': cast['speaker']}
        main = self._refs(tone['lib'], tone['speaker'], cache); chosen = cast.get('refs', {})
        ready = {m: [c for c in v if c['t']] for m, v in main.items()}; ready = {m: v for m, v in ready.items() if v}
        if not ready:
            raise Problem(f'「{tone["speaker"]}」的录音没有对应文字。请在角色卡片里试听一条，把它说的话填进去')
        mood = next((m for m in mood_list if m in ready), None)
        if not mood:  # 库里没有平静的录音时，用离本人平时音高最近的那条
            base = self.person(tone['lib'], tone['speaker'])['f0'] or 230
            mood = min(ready, key=lambda m: abs(ready[m][0]['f0'] - base))
        items = ready[mood]
        first = next((c for c in items if c['i'] == chosen.get(mood)), items[0]); picked = [first]
        for c in items:  # 模型要求主参考至少 3 秒，短句就接几条
            if sum(x['d'] for x in picked) + 0.25 * (len(picked) - 1) >= 3.1:
                break
            if c is not first and c['l'] == first['l'] and sum(x['d'] for x in picked) + c['d'] < 9:
                picked.append(c)
        if sum(x['d'] for x in picked) + 0.25 * (len(picked) - 1) < 3:
            raise Problem(f'「{tone["speaker"]}」的录音都太短，凑不够 3 秒的参考')
        voice = self._refs(cast['lib'], cast['speaker'], cache)
        calm = voice.get('normal') or max(voice.values(), key=len, default=[])
        aux = [c for c in calm if c['d'] >= 2 and not (cast['lib'] == tone['lib'] and c['i'] in [x['i'] for x in picked])][:3]
        return mood, picked, tone['lib'], aux, cast['lib']

    def ref_file(self, lid, items):
        paths = [self.clip_path(lid, c['i']) for c in items]
        out = self.home / 'refs' / (digest([str(p) for p in paths], [os.path.getsize(p) for p in paths]) + '.wav')
        if not out.exists():
            out.parent.mkdir(exist_ok=True); tmp = out.with_name(out.name + '.tmp')
            audio.make_ref(paths, tmp); os.replace(tmp, out)
        return out

    # ---------- 角色用谁的声音 ----------

    def assign(self, who, cast):
        if who not in self.names:
            raise Problem('没有这个角色')
        if not cast:
            self.conf['cast'].pop(who, None); self.keep(); return
        old = self.conf['cast'].get(who, {})
        new = {'lib': cast['lib'], 'speaker': cast['speaker'], 'refs': {str(k): int(v) for k, v in (cast.get('refs') or {}).items()}, 'speed': min(1.3, max(0.7, float(cast.get('speed') or 1))),
               'follow': cast.get('follow', True) is not False, 'tone': None, 'model': None}
        parts = [new]
        if cast.get('tone'):
            new['tone'] = {'lib': cast['tone']['lib'], 'speaker': cast['tone']['speaker']}; parts.append(new['tone'])
        for x in parts:
            if self.person(x['lib'], x['speaker'])['minor']:
                raise Problem('这个声音标明是未成年或幼年声线。三位女主角都是成年人，请换一个')
        if (new['tone'] or new) != (old.get('tone') or old) and [(new['tone'] or new)[k] for k in ('lib', 'speaker')] != [(old.get('tone') or old or {'lib': 0, 'speaker': 0})[k] for k in ('lib', 'speaker')]:
            new['refs'] = {}
        pairs = self.models(new['lib']); want = cast.get('model', 'auto')
        if want == 'auto':
            mine = [p for p in pairs if p['speaker'] == new['speaker']]
            want = mine[0]['id'] if mine else None
        new['model'] = want if any(p['id'] == want for p in pairs) else None
        self.conf['cast'][who] = new; self.keep()

    def models(self, lid):
        """把同一位说话人的 GPT 和 SoVITS 权重配成一对，训练轮数多的优先。"""
        good = [w for w in self.lib(lid)['weights'] if w['ok']]; out = []
        for who in dict.fromkeys(w['speaker'] for w in good):
            g, s = [sorted([w for w in good if w['speaker'] == who and w['kind'] == k], key=lambda w: -w['epoch']) for k in ('gpt', 'sovits')]
            if g and s:
                out.append({'id': digest(g[0]['p'], s[0]['p']), 'speaker': who, 'gpt': g[0]['p'], 'sovits': s[0]['p']})
        return out

    def auto_cast(self):
        """给三位角色各挑一个不同的说话人：成年女声、文字齐、音高最接近设定。"""
        pool = [(l['id'], s) for l in self.libs.values() if not l['hidden'] for s in l['speakers'] if s['usable'] and s['f0'] and not s['minor'] and s['sex'] != 'M']
        women = [x for x in pool if x[1]['sex'] == 'F' or x[1]['f0'] >= 170]
        if not women:
            raise Problem('没有找到合适的女声：需要 3 到 10 秒、带文字的录音。可以手动选')
        used = []
        for who in sorted(self.names, key=lambda w: -TARGET.get(w, 240)):
            goal = TARGET.get(who, 240)
            free = [x for x in women if (x[0], x[1]['name']) not in used] or women
            lid, s = min(free, key=lambda x: abs(x[1]['f0'] - goal) + (0 if x[1]['usable'] >= 5 else 15))
            used.append((lid, s['name'])); self.assign(who, {'lib': lid, 'speaker': s['name']})
        return len(set(used))

    # ---------- 台词 ----------

    def set_lines(self, names, lines):
        clean, seen = [], set()
        for l in lines:
            if l['who'] in names and SAFE.match(l['id']) and l['id'] not in seen and l['id'].startswith(l['who'] + '-'):
                seen.add(l['id']); clean.append({k: str(l.get(k) or '')[:600] for k in ('id', 'who', 'ja', 'zh', 'tone')})
        self.names, self.lines = {str(k): str(v)[:40] for k, v in names.items() if re.fullmatch('[a-z]+', k)}, clean

    def reading(self, line):
        own = self.conf['lines'].get(line['id'], {}).get('read')
        text = own or line['ja']
        if not own:
            for a, b in self.conf['readings'].items():
                text = text.replace(a, b) if a else text
        return re.sub(r'[「」『』（）]', '', text).strip()

    def set_line(self, lid, read=None, mood=None, take=None):
        line = next((l for l in self.lines if l['id'] == lid), None) or self._no('没有这句台词')
        own = self.conf['lines'].setdefault(lid, {})
        if read is not None:
            own['read'] = '' if read.strip() == line['ja'] else read.strip()[:600]
        if mood is not None:
            own['mood'] = mood if mood in NAMES else ''
        self.keep()
        if take is not None:
            meta = self.meta(line['who']); t = meta.get(lid)
            if t and 0 <= take < len(t['all']):
                t['cur'] = take; self.keep_meta(line['who'])

    def take_dir(self, who):
        c = self.conf['cast'].get(who)
        return self.home / 'takes' / who / digest(c['lib'], c['speaker'], c.get('tone'), c.get('model')) if c else None

    def meta(self, who):
        d = self.take_dir(who)
        if not d:
            return {}
        if d not in self.takes:
            self.takes[d] = load(d / 'takes.json', {})
        return self.takes[d]

    def keep_meta(self, who):
        d = self.take_dir(who); save(d / 'takes.json', self.takes[d])

    def take_path(self, who, lid, n=None):
        t = self.meta(who).get(lid) or self._no('这句还没有生成')
        return self.take_dir(who) / t['all'][t['cur'] if n is None else n]['file']

    # ---------- 生成 ----------

    def ready(self):
        if not audio.find_ffmpeg():
            raise Problem('没有找到 ffmpeg，处理音频要用它。装了 Homebrew 的话在终端运行 brew install ffmpeg')
        if not self.sovits or not self.python:
            raise Problem('没有找到 GPT-SoVITS，请在“生成模型”里填它的文件夹')

    def permitted(self, who):
        c = self.conf['cast'].get(who) or self._no(f'还没给{self.names[who]}选声音')
        for lid in {c['lib'], (c.get('tone') or c)['lib']}:
            if not self.lib(lid)['confirmed']:
                raise Problem(f'请先确认「{self.lib(lid)["name"]}」的使用授权')
        return c

    def generate(self, who=None, ids=None, sample=False, again=False, apply=False):
        self.ready()
        people = [who] if who else [w for w in self.names if w in self.conf['cast']]
        if not people:
            raise Problem('先给角色选声音')
        for w in people:
            self.permitted(w)
        lines = [l for l in self.lines if l['who'] in people and (not ids or l['id'] in ids)]
        if sample:  # 每人两句，长度适中，语气尽量不同
            picked = []
            for w in people:
                mine = [l for l in lines if l['who'] == w and 14 <= len(l['ja']) <= 45] or [l for l in lines if l['who'] == w]
                picked += [mine[0]] + [l for l in mine[1:] if library.tone_emotions(l['tone'])[0] != library.tone_emotions(mine[0]['tone'])[0]][:1]
            lines = picked
        if not lines:
            raise Problem('没有要生成的台词')
        self.work('generate', '正在启动 GPT-SoVITS，第一次要等一两分钟', lambda job: self._generate(job, lines, again, people if apply else None))

    def plan(self, line, cache):
        cast = self.conf['cast'][line['who']]; own, note = self.conf['lines'].get(line['id'], {}), self.notes.get(line['id'], {}) if cast['follow'] else {}
        moods = [own['mood'], 'normal'] if own.get('mood') else library.tone_emotions(line['tone']) if cast['follow'] else ['normal']
        tone, hint = cast.get('tone') or cast, library.emotion_of(note.get('ref_emotion', ''))
        if 'normal' in self._refs(tone['lib'], tone['speaker'], cache):
            note, hint = {}, ''  # 这份指导是给没有平静录音的声音库（JVNV）配的，有平静录音时用不上
        if hint and not own.get('mood'):
            moods = [hint] + moods
        mood, main, mlib, aux, alib = self.pick(cast, moods, cache)
        # post 是后期处理的版本，改了 audio.finish 就加一，下次生成会全部重做
        plan = {'text': self.reading(line), 'mood': mood, 'prompt': ''.join(c['t'] if re.search(r'[。！？!?.]$', c['t']) else c['t'] + '。' for c in main), 'lang': main[0]['l'],
                'post': 3, 'main': [mlib, [c['i'] for c in main]], 'aux': [alib, [c['i'] for c in aux]], 'speed': round(cast['speed'] * float(note.get('speed') or 1), 3), **(STEADY if mood in ('normal', 'whisper', 'sad') else LIVELY)}
        if note.get('temperature'):
            plan['temperature'] = float(note['temperature'])
        return plan, main, aux

    def _generate(self, job, lines, again, apply):
        cache, todo = {}, []
        for l in lines:
            plan, main, aux = self.plan(l, cache); key = digest(plan); t = self.meta(l['who']).get(l['id'])
            if again or not t or t['all'][t['cur']]['key'] != key:
                todo.append((l, plan, main, aux, key))
        # 同一个模型的台词排在一起，少换几次模型
        order = lambda x: str(self.conf['cast'][x[0]['who']]['model'] or '')
        todo.sort(key=order); job['total'], begun, streak = len(todo), None, 0
        check = lambda: self.stopping
        for l, plan, main, aux, key in todo:
            if self.stopping:
                raise InterruptedError
            cast = self.conf['cast'][l['who']]; pair = next((m for m in self.models(cast['lib']) if m['id'] == cast['model']), None)
            root = self.lib(cast['lib'])['root']
            self.engine.use(pair and (os.path.join(root, pair['gpt']), os.path.join(root, pair['sovits'])), self.sovits, self.python, check)
            begun = begun or time.time()
            job['text'] = f'{self.names[l["who"]]}：{l["zh"]}'
            try:
                self._record(l, plan, main, aux, key); streak = 0
            except InterruptedError:
                raise
            except Exception as e:
                job['fails'].append({'id': l['id'], 'why': str(e)[:300]}); streak += 1
                if streak >= 3:
                    raise RuntimeError(f'连续三句都没生成出来，先停下了。{e}')
            job['done'] += 1; job['left'] = round((time.time() - begun) / job['done'] * (job['total'] - job['done']))
        bad = len(job['fails']); made = job['done'] - bad
        job['text'] = f'生成好 {made} 句' + (f'，{bad} 句失败' if bad else '') if todo else '这些台词都已经是最新的，不用重新生成'
        if apply and not bad:
            job['text'] += '。' + self.apply(apply)

    def _record(self, line, plan, main, aux, key):
        ref = self.ref_file(plan['main'][0], main); extra = [self.ref_file(plan['aux'][0], [c]) for c in aux]
        folder, meta = self.take_dir(line['who']), self.meta(line['who']); folder.mkdir(parents=True, exist_ok=True)
        entry = meta.get(line['id'], {'cur': 0, 'all': []}); n = len(entry['all'])
        while (folder / f'{line["id"]}~{n}.mp3').exists():
            n += 1
        best, start = None, int(digest(line['id'], n), 16) % 900000
        with tempfile.TemporaryDirectory() as tmp:
            for attempt in range(3):  # 漏念、重复时换个随机数再来，最多三次，留问题最少的
                if self.stopping:
                    raise InterruptedError
                seed = start + attempt; raw, out = os.path.join(tmp, f'{attempt}.wav'), os.path.join(tmp, f'{attempt}.mp3')
                self.engine.say(raw, plan['text'], ref, plan['prompt'], plan['lang'], extra, seed, plan)
                try:
                    info = audio.finish(raw, out)
                except RuntimeError:
                    if attempt == 2 and not best:
                        raise
                    continue
                flags = audio.problems(plan['text'], info)
                if not best or len(flags) < len(best[1]):
                    best = (info, flags, seed, out)
                if not flags:
                    break
            info, flags, seed, out = best
            put(out, folder / f'{line["id"]}~{n}.mp3')
        entry['all'].append({'file': f'{line["id"]}~{n}.mp3', 'key': key, 'mood': plan['mood'], 'seed': seed, 'flags': flags, **info})
        entry['cur'] = len(entry['all']) - 1; meta[line['id']] = entry; self.keep_meta(line['who'])

    # ---------- 替换和换回 ----------

    def env(self):
        try:
            s = (self.voice / 'env.js').read_text('utf8'); return json.loads(s[s.index('{'):s.rindex('}') + 1])
        except (OSError, ValueError):
            return {}

    def backup(self, people, why):
        base = time.strftime('%Y%m%d-%H%M%S'); name, k = base, 2
        while (self.home / 'backups' / name).exists():
            name = f'{base}-{k}'; k += 1
        d = self.home / 'backups' / name; d.mkdir(parents=True); count = 0
        for w in people:
            for f in sorted((self.voice / w).glob('*.mp3')):
                put(f, d / w / f.name); count += 1
        env = self.env(); applied = load(self.home / 'applied.json', {})
        if (self.voice / 'env.js').exists():
            put(self.voice / 'env.js', d / 'env.js')
        mine = {k: v for k, v in env.items() if k.split('-')[0] in people}
        save(d / 'backup.json', {'id': name, 'time': time.strftime('%m-%d %H:%M'), 'people': people, 'files': count, 'why': why, 'env': mine, 'applied': {w: applied[w] for w in people if w in applied}, 'voiced': len(mine)})
        return name

    def _switch(self, people, files, env, applied):
        """先放录音，最后才换 env.js：中途断电时游戏最多是口型不准，不会坏。"""
        for src, dst in files:
            put(src, dst)
        merged = {k: v for k, v in self.env().items() if k.split('-')[0] not in people}; merged.update(env)
        save(self.voice / 'env.js', 'window.VOICE_ENV = ' + json.dumps(merged) + ';\n')
        now = {k: v for k, v in load(self.home / 'applied.json', {}).items() if k not in people}; now.update(applied)
        save(self.home / 'applied.json', now)

    def apply(self, people=None):
        with self.lock:
            files, env, applied = [], {}, {}
            for w in [p for p in (people or self.names) if p in self.names and p in self.conf['cast']]:
                self.permitted(w); mine = [l for l in self.lines if l['who'] == w and l['id'] in self.meta(w)]
                for l in mine:
                    t = self.meta(w)[l['id']]; files.append((self.take_path(w, l['id']), self.voice / w / (l['id'] + '.mp3'))); env[l['id']] = t['all'][t['cur']]['env']
                if mine:
                    c = self.conf['cast'][w]; applied[w] = {'speaker': c['speaker'], 'lib': self.lib(c['lib'])['name'], 'count': len(mine), 'time': time.strftime('%m-%d %H:%M'), 'licenses': [t for x in self.lib(c['lib'])['licenses'] for t in x['tags']][:1]}
            if not files:
                raise Problem('还没有生成好的台词')
            who = list(applied); self.backup(who, '替换前'); self._switch(who, files, env, applied)
            return f'已替换到游戏：{"、".join(self.names[w] for w in who)}，共 {len(files)} 句。原来的录音已备份'

    def backups(self):
        return [b for b in (load(f, None) for f in sorted((self.home / 'backups').glob('*/backup.json'), reverse=True)) if b]

    def restore(self, name):
        with self.lock:
            b = next((x for x in self.backups() if x['id'] == name), None) or self._no('没有这个备份')
            d = self.home / 'backups' / b['id']; self.backup(b['people'], '换回前')
            self._switch(b['people'], [(f, self.voice / w / f.name) for w in b['people'] for f in (d / w).glob('*.mp3')], b['env'], b['applied'])
            return f'已换回 {b["time"]} 的声音'

    # ---------- 给界面 ----------

    def state(self):
        with self.lock:
            libs = [{**{k: l[k] for k in ('id', 'name', 'source', 'added', 'confirmed', 'speakers', 'licenses', 'weights', 'packed')}, 'models': self.models(l['id']), 'here': os.path.isdir(l['root'])} for l in self.libs.values() if not l['hidden']]
            applied, lines = load(self.home / 'applied.json', {}), []
            for l in self.lines:
                t, own = self.meta(l['who']).get(l['id']), self.conf['lines'].get(l['id'], {}); now = t and t['all'][t['cur']]
                lines.append({**l, 'read': own.get('read', ''), 'mood': own.get('mood', ''), 'say': self.reading(l), 'take': now and {'n': t['cur'], 'count': len(t['all']), 'mood': now['mood'], 'dur': now['dur'], 'flags': audio.problems(self.reading(l), now), 'file': now['file']}})
            return {'names': self.names, 'libs': libs, 'cast': self.conf['cast'], 'lines': lines, 'job': self.job, 'applied': applied, 'readings': self.conf['readings'], 'moods': NAMES, 'targets': TARGET,
                    'backups': [{k: b[k] for k in ('id', 'time', 'people', 'voiced', 'why', 'applied')} for b in self.backups()[:30]],
                    'engine': {'home': str(self.sovits or ''), 'python': str(self.python or ''), 'ffmpeg': bool(audio.FFMPEG), 'custom': self.conf['engine'], 'on': self.engine.running()}}
