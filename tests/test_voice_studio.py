"""换声工具的测试，用合成的声音库和假的 GPT-SoVITS 走完整流程，不需要真的模型。运行：python3 tests/test_voice_studio.py（需要 ffmpeg 和 node）"""
import array, collections, http.client, io, json, math, os, pathlib, pickle, random, shutil, subprocess, sys, tarfile, tempfile, threading, time, types, unittest, wave, zipfile
from http.server import ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools' / 'voice-studio'))
sys.dont_write_bytecode = True
import app, audio, library, studio, weights

FAKE_TTS = r'''
import array, json, math, wave
print('GPT-SoVITS 自己的日志，不能混进回答里')
class TTS_Config:
    def __init__(self, path): self.path = path; assert 'v2ProPlus' in open(path, encoding='utf8').read()
class TTS:
    def __init__(self, config): self.log = open(config.path + '.calls', 'a', encoding='utf8')
    def note(self, x): self.log.write(json.dumps(x, ensure_ascii=False) + '\n'); self.log.flush()
    def init_vits_weights(self, p): self.note(['sovits', p])
    def init_t2s_weights(self, p): self.note(['gpt', p])
    def run(self, b):
        print('推理中'); self.note(b)
        with wave.open(b['ref_audio_path']) as w: d = w.getnframes() / w.getframerate()
        if not 3 <= d <= 10 or not b['prompt_text']: raise ValueError('ref must be 3-10 s')
        if 'こわれる' in b['text']: raise OSError('boom')
        n = int(32000 * max(0.4, len(b['text']) * 0.15))
        yield 32000, array.array('h', [0] * 9600 + [int(9000 * math.sin(6.2832 * 240 * i / 32000) * (0.6 + 0.4 * math.sin(i / 1500))) for i in range(n)] + [0] * 12800)
'''


def tone(path, f0, seconds, rate=16000):
    path = pathlib.Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    pcm = array.array('h', [int(3000 * sum(math.sin(2 * math.pi * f0 * k * i / rate) / k for k in (1, 2, 3))) for i in range(int(seconds * rate))])
    audio.write_wav(path, pcm, rate)


def zipped(path, files):
    with zipfile.ZipFile(path, 'w') as z:
        for k, v in files.items():
            z.writestr(k, v)
    return path


def weight(path, obj, head=b'PK'):
    zipped(path, {'archive/data.pkl': pickle.dumps(obj, 2), 'archive/version': '3'}); raw = path.read_bytes(); path.write_bytes(head + raw[2:]); return path


class Evil:
    def __reduce__(self):
        return os.system, ('touch /tmp/voice-studio-pwned',)


class Files(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); self.d = pathlib.Path(self.t.name); self.addCleanup(self.t.cleanup)

    def scan(self, root='lib'):
        info, clips = library.scan(self.d / root, 'demo'); return info, {pathlib.Path(c['p']).stem: c for c in clips}, clips

    def test_jvnv(self):
        for who, f in (('F1', 210), ('F2', 260), ('M1', 120)):
            for mood in ('anger', 'happy'):
                tone(self.d / 'lib/jvnv_v1' / who / mood / 'regular' / f'{who}_{mood}_regular_01.wav', f, 3.5)
        (self.d / 'lib/jvnv_v1/transcription.csv').write_text('anger_regular_01|もう！|もう！いいかげんにして！\nhappy_regular_01|NA|わあ、すごくうれしい。\n', 'utf8')
        (self.d / 'lib/readme.md').write_text('This corpus is licensed under CC BY-SA 4.0. クレジットを表記してください', 'utf8')
        info, by, _ = self.scan()
        self.assertEqual([s['name'] for s in info['speakers']], ['F1', 'F2', 'M1'])
        self.assertEqual((by['F1_anger_regular_01']['e'], by['F2_happy_regular_01']['t']), ('angry', 'わあ、すごくうれしい。'))
        for s, f in zip(info['speakers'], (210, 260, 120)):
            self.assertAlmostEqual(s['f0'], f, delta=f * 0.04)
        self.assertEqual([s['sex'] for s in info['speakers']], ['F', 'F', 'M']); self.assertEqual(library.sex_of('male_01') + library.sex_of('Female') + library.sex_of('Mio'), 'MF')
        self.assertEqual(info['licenses'][0]['tags'], ['CC BY-SA'])

    def test_measure_never_fails(self):  # 噪声、极高和极低的声音都不能让导入中断
        r = random.Random(1); p = self.d / 'x.wav'
        for i in range(60):
            f = r.choice((30, 60, 440, 460, 600, 900)); audio.write_wav(p, array.array('h', [int(6000 * math.sin(f * k / 2546.5) + r.gauss(0, r.choice((1, 900)))) for k in range(8000)]), 16000); audio.measure(p)

    def test_jvs(self):  # 每个人的编号相同，文字各放各的
        for who, line in (('jvs001', 'また、東寺のように。'), ('jvs002', 'ニューイングランド風は、牛乳です。')):
            tone(self.d / 'lib/jvs_ver1' / who / 'parallel100/wav24kHz16bit/VOICEACTRESS100_001.wav', 230, 3.2)
            tone(self.d / 'lib/jvs_ver1' / who / 'whisper10/wav24kHz16bit/VOICEACTRESS100_002.wav', 230, 3.2)
            for part, n in (('parallel100', 1), ('whisper10', 2)):
                (self.d / 'lib/jvs_ver1' / who / part / 'transcripts_utf8.txt').write_text(f'VOICEACTRESS100_00{n}:{line}\n', 'utf8')
        (self.d / 'lib/jvs_ver1/gender_f0range.txt').write_text('speaker Male_or_Female minf0[Hz] maxf0[Hz]\njvs001 M 70 200\njvs002 F 150 400\n', 'utf8')
        info, _, clips = self.scan()
        self.assertEqual({(c['s'], c['e'], c['t']) for c in clips}, {('jvs001', 'normal', 'また、東寺のように。'), ('jvs001', 'whisper', 'また、東寺のように。'), ('jvs002', 'normal', 'ニューイングランド風は、牛乳です。'), ('jvs002', 'whisper', 'ニューイングランド風は、牛乳です。')})
        self.assertEqual([s['sex'] for s in info['speakers']], ['M', 'F'])

    def test_other_layouts(self):
        for n in ('a1', 'a2', 'a3', 'b1', 'c1', 'd1', 'e1'):
            tone(self.d / 'lib/wavs' / (n + '.wav'), 240, 3.1)
        (self.d / 'lib/train.list').write_text('D:\\data\\wavs\\a1.wav|春香|JA|おはようございます。\n', 'utf8')
        (self.d / 'lib/metadata.csv').write_text('a2|今日は寒いですね。|きょうはさむいですね。\n', 'utf8')
        (self.d / 'lib/table.tsv').write_text('client_id\tpath\tsentence\nmei\ta3.mp3\t雪が降っています。\n', 'utf8')
        (self.d / 'lib/meta.json').write_text(json.dumps([{'audio': 'wavs/b1.wav', 'text': '本を読みます。', 'speaker': 'rin', 'emotion': 'sad'}]), 'utf8')
        (self.d / 'lib/wavs/c1.txt').write_bytes('夜の本屋へようこそ。'.encode('cp932'))
        (self.d / 'lib/wavs/c1.lab').write_text('0 3125000 sil\n3125000 3525000 k\n')
        (self.d / 'lib/ita.txt').write_text('d1:えっ、嘘でしょ。,エッウソデショ。\n', 'utf8')
        tone(self.d / 'lib/refs/【开心】また明日も会えるね。.wav', 240, 3.3)
        _, by, clips = self.scan()
        self.assertEqual([by[k]['t'] for k in ('a1', 'a2', 'a3', 'b1', 'c1', 'd1', 'e1')], ['おはようございます。', '今日は寒いですね。', '雪が降っています。', '本を読みます。', '夜の本屋へようこそ。', 'えっ、嘘でしょ。', ''])
        self.assertEqual((by['a1']['s'], by['a3']['s'], by['b1']['s'], by['b1']['e']), ('春香', 'mei', 'rin', 'sad'))
        named = next(c for c in clips if 'refs' in c['p']); self.assertEqual((named['t'], named['e']), ('また明日も会えるね。', 'happy'))

    def test_archives_stay_inside(self):
        z = zipped(self.d / 'bad.zip', {'../out.txt': 'x', '/abs.txt': 'x', 'C:\\x.txt': 'x', 'ok/a.txt': 'fine', '__MACOSX/a': 'x'})
        library.extract(z, self.d / 'z'); self.assertEqual([p.relative_to(self.d / 'z').as_posix() for p in (self.d / 'z').rglob('*') if p.is_file()], ['ok/a.txt'])
        with tarfile.open(self.d / 'bad.tar.gz', 'w:gz') as t:
            link = tarfile.TarInfo('link'); link.type, link.linkname = tarfile.SYMTYPE, str(self.d); t.addfile(link)
            for n in ('link/out2.txt', '../out.txt', 'ok.txt'):
                i = tarfile.TarInfo(n); i.size = 1; t.addfile(i, io.BytesIO(b'x'))
        library.extract(self.d / 'bad.tar.gz', self.d / 't')
        self.assertFalse((self.d / 'out.txt').exists() or (self.d / 'out2.txt').exists()); self.assertTrue((self.d / 't/ok.txt').exists())
        i = zipfile.ZipInfo('x'); i.flag_bits = 0; i.filename = '音声/夜.wav'.encode('cp932').decode('cp437'); self.assertEqual(library.zip_name(i), '音声/夜.wav')
        with self.assertRaises(library.Problem):
            (self.d / 'junk.zip').write_bytes(b'PK\3\4 not a zip'); library.extract(self.d / 'junk.zip', self.d / 'j')

    def test_long_pause(self):
        beep = [int(6000 * math.sin(i * 0.05)) for i in range(32000)]; raw = self.d / 'p.wav'; audio.write_wav(raw, array.array('h', beep + [0] * 32000 + beep + [0] * 4800 + beep), 32000)
        info = audio.finish(raw, self.d / 'p.mp3'); self.assertAlmostEqual(info['dur'], 3 + 0.5 + 0.15, delta=0.1); self.assertLess(info['quiet'], 0.22)

    def test_problems(self):
        text = 'わたしのこいびとです。じはひどいけど、いいひとなんですよ'  # 26 拍
        self.assertEqual([audio.problems(text, {'dur': d, 'quiet': 0.28}) for d in (2.4, 3.4, 12)], [['可能漏念'], [], ['可能重复或拖长']])

    def test_weights(self):
        utils = types.ModuleType('utils'); H = type('HParams', (), {'__module__': 'utils'}); H.__qualname__ = 'HParams'; utils.HParams = H; old = sys.modules.get('utils'); sys.modules['utils'] = utils
        self.addCleanup(lambda: sys.modules.update(utils=old) if old else sys.modules.pop('utils', None))
        def hp(**k):
            h = H(); h.__dict__.update(k); return h
        sovits = {'weight': collections.OrderedDict(a=1), 'config': hp(data=hp(sampling_rate=32000), model=hp(x=1)), 'info': '8epoch'}
        gpt = {'weight': collections.OrderedDict(a=1), 'config': {'model': {'vocab_size': 1025}}, 'info': 'GPT-e15'}
        self.assertEqual(weights.inspect(weight(self.d / 's.pth', sovits))['kind'], 'sovits')
        self.assertEqual(weights.inspect(weight(self.d / 's5.pth', sovits, b'05'))['kind'], 'sovits')
        self.assertEqual(weights.inspect(weight(self.d / 'g.ckpt', gpt))['kind'], 'gpt')
        self.assertIn('RVC', weights.inspect(weight(self.d / 'r.pth', {'weight': {}, 'config': [1], 'f0': 1}))['why'])
        for name, obj in (('e1', Evil()), ('e2', {'weight': {'a': Evil()}, 'config': {'model': {'vocab_size': 1}}})):
            with self.assertRaises(weights.Unsafe):
                weights.inspect(weight(self.d / (name + '.pth'), obj))
        with self.assertRaises(weights.Unsafe):
            (self.d / 'old.pth').write_bytes(pickle.dumps(Evil())); weights.inspect(self.d / 'old.pth')
        self.assertFalse(os.path.exists('/tmp/voice-studio-pwned'))

    def test_finish(self):
        raw = self.d / 'r.wav'; pcm = array.array('h', [0] * 16000 + [int(1500 * math.sin(i * 0.05)) for i in range(48000)] + [0] * 32000); audio.write_wav(raw, pcm, 32000)
        info = audio.finish(raw, self.d / 'o.mp3'); self.assertAlmostEqual(info['dur'], 1.55, delta=0.12)
        err = audio.run(['-i', self.d / 'o.mp3', '-af', 'ebur128=peak=true', '-f', 'null', '-'])[2]
        self.assertAlmostEqual(float(err.split('I:')[-1].split()[0]), -20, delta=1.2)
        with tempfile.TemporaryDirectory() as g:  # 口型曲线和 tools/voice-env.py 一致
            g = pathlib.Path(g); (g / 'tools').mkdir(); shutil.copy(ROOT / 'tools/voice-env.py', g / 'tools'); (g / 'assets/voice/xu').mkdir(parents=True); shutil.copy(self.d / 'o.mp3', g / 'assets/voice/xu/xu-1.mp3')
            subprocess.run([sys.executable, g / 'tools/voice-env.py'], check=True, stdout=subprocess.DEVNULL)
            self.assertIn(json.dumps({'xu-1': info['env']}), (g / 'assets/voice/env.js').read_text())


class Flow(unittest.TestCase):
    """从导入到替换、换回，全程走网页接口。"""
    @classmethod
    def setUpClass(cls):
        cls.t = tempfile.TemporaryDirectory(); d = cls.d = pathlib.Path(cls.t.name).resolve(); game = d / 'game'
        (game / 'assets/voice/xu').mkdir(parents=True); shutil.copytree(ROOT / 'js', game / 'js'); shutil.copy(ROOT / 'bookstore.html', game)
        repo = d / 'tools/gpt-sovits/repo'; (d / 'tools/gpt-sovits/env/bin').mkdir(parents=True); os.symlink(sys.executable, d / 'tools/gpt-sovits/env/bin/python')
        for f in ('s1v3.ckpt', 'v2Pro/s2Gv2ProPlus.pth'):
            p = repo / 'GPT_SoVITS/pretrained_models' / f; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b'')
        (repo / 'GPT_SoVITS/TTS_infer_pack').mkdir(); (repo / 'GPT_SoVITS/TTS_infer_pack/TTS.py').write_text(FAKE_TTS, 'utf8')
        (d / 'tools/gpt-sovits/env.sh').write_text('echo setup; export T=1\n')
        cls.lines = json.loads(subprocess.run(['node', ROOT / 'tools/voice-lines.js', '--all'], stdout=subprocess.PIPE, check=True).stdout)
        assert len(cls.lines) > 158; cls.lines = cls.lines[:80] + cls.lines[-10:]  # 主线加自由行动，取一部分，跑得快些
        for l in cls.lines:
            l['id'] = pathlib.Path(l['file']).stem
        cls.old = next(l for l in cls.lines if l['who'] == 'xu'); (game / cls.old['file']).write_bytes(b'old voice'); (game / 'assets/voice/xu/xu-legacy.mp3').write_bytes(b'legacy')
        (game / 'assets/voice/env.js').write_text('window.VOICE_ENV = {"%s": "0z"};\n' % cls.old['id'])
        src = d / 'src'
        for who, f in (('Aoi', 236), ('Mio', 246), ('Rei', 292), ('Ken', 110)):
            for mood in ('normal', 'happy', 'sad'):
                for n in (1, 2):
                    tone(src / 'corpus' / who / mood / f'{who}_{mood}_{n}.wav', f + n, 1.8 if mood == 'sad' else 4 + n * 0.3)
        (src / 'corpus/list.csv').write_text('file,text\n' + ''.join(f'{w}_{m}_{n}.wav,今日はとても{n}日静かですね\n' for w in ('Aoi', 'Mio', 'Rei', 'Ken') for m in ('normal', 'happy', 'sad') for n in (1, 2)), 'utf8')
        cls.zip = d / 'corpus.zip'
        with zipfile.ZipFile(cls.zip, 'w') as z:
            for p in src.rglob('*'):
                z.write(p, p.relative_to(src))
        cls.game, cls.studio = game, studio.Studio(game); cls.server = ThreadingHTTPServer(('127.0.0.1', 0), app.Handler); app.Handler.studio, app.Handler.port = cls.studio, cls.server.server_port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.studio.engine.stop(); cls.server.shutdown(); cls.server.server_close(); cls.t.cleanup()

    def call(self, method, path, body=None, headers=None, code=200):
        c = http.client.HTTPConnection('127.0.0.1', self.server.server_port); c.request(method, path, body if isinstance(body, (bytes, type(None))) else json.dumps(body), {'X-Voice-Studio': '1', **(headers or {})}); r = c.getresponse(); data = r.read(); c.close()
        self.assertEqual(r.status, code, data[:300]); return json.loads(data) if 'json' in r.getheader('Content-Type') else data

    def post(self, path, code=200, **body):
        return self.call('POST', '/api/' + path, body, code=code)

    def wait(self, state='done'):
        for _ in range(1800):
            j = self.call('GET', '/api/state')['job']
            if j['state'] != 'running':
                self.assertEqual(j['state'], state, j); return j
            time.sleep(0.05)
        self.fail('等太久')

    def test_flow(self):
        voice = self.game / 'assets/voice'; before = {p: p.read_bytes() for p in voice.rglob('*') if p.is_file() and 'studio' not in p.parts}
        # 别的网站指使不了它，也读不到游戏以外的文件
        self.call('GET', '/api/state', headers={'Host': 'evil.example'}, code=403); self.call('POST', '/api/stop', {}, {'X-Voice-Studio': ''}, 403)
        for p in ('/game/../src/corpus/list.csv', '/game/%2e%2e/corpus.zip', '/game/assets/voice/studio/settings.json', '/game/.git/config'):
            self.call('GET', p, code=404)
        self.assertEqual(self.call('GET', '/game/js/script.js', headers={'Range': 'bytes=0-1'}, code=206), b'/*')
        self.post('lines', names={'xu': '久世知遥', 'xinghe': '鸣海星禾', 'sumian': '黑濑木绵'}, lines=self.lines)
        self.call('PUT', '/api/upload?batch=aabbccdd&name=../x.zip', b'x', code=400)
        self.call('PUT', '/api/upload?batch=aabbccdd&name=corpus.zip', self.zip.read_bytes()); self.post('library/uploaded', batch='aabbccdd'); self.wait()
        lib = self.call('GET', '/api/state')['libs'][0]; self.assertEqual([s['name'] for s in lib['speakers']], ['Aoi', 'Ken', 'Mio', 'Rei'])
        self.assertEqual(self.post('cast/auto')['people'], 3); cast = self.call('GET', '/api/state')['cast']
        self.assertEqual({w: c['speaker'] for w, c in cast.items()}, {'xu': 'Aoi', 'sumian': 'Mio', 'xinghe': 'Rei'})
        self.assertIn('授权', self.post('generate', code=400)['error']); self.post('library/confirm', lib=lib['id'], yes=True)
        self.post('generate', sample=True); self.wait(); s = self.call('GET', '/api/state'); self.assertEqual(sum(bool(l['take']) for l in s['lines']), 6)
        self.post('generate'); time.sleep(1.5); self.post('stop'); self.wait('stopped')
        self.post('generate'); j = self.wait(); self.assertEqual(j['fails'], [])
        s = self.call('GET', '/api/state'); self.assertTrue(all(l['take'] for l in s['lines'])); self.assertEqual({l['take']['mood'] for l in s['lines']}, {'normal', 'happy', 'sad'})
        self.assertTrue(all(l['take']['count'] == 1 for l in s['lines']))  # 停下再继续，不会重录做好的
        self.post('generate'); self.assertIn('最新', self.wait()['text'])
        calls = [json.loads(x) for x in (voice / 'studio/engine/tts_infer.yaml.calls').read_text('utf8').splitlines() if x[0] == '{']
        self.assertTrue(any('ハクチュウ' in c['text'] for c in calls)); self.assertFalse(any('白昼' in c['text'] for c in calls)); self.assertTrue(all(len(c['aux_ref_audio_paths']) for c in calls))
        self.assertIn('v2ProPlus', (voice / 'studio/engine/tts_infer.yaml').read_text('utf8'))
        self.assertEqual(before, {p: p.read_bytes() for p in before})  # 生成时不碰游戏里的声音
        self.post('apply'); env = self.studio.env(); self.assertEqual(set(env), {l['id'] for l in self.lines})
        for l in self.lines:
            self.assertEqual((self.game / l['file']).read_bytes(), self.studio.take_path(l['who'], l['id']).read_bytes())
        # 改一句的念法和语气，只重录这一句，旧的一版还在
        one = self.lines[5]; self.post('line', id=one['id'], read='てすとです、よろしくね', mood='sad'); self.post('generate'); self.wait()
        s = self.call('GET', '/api/state'); self.assertEqual({l['id']: l['take']['count'] for l in s['lines'] if l['take']['count'] > 1}, {one['id']: 2}); self.assertEqual(next(l for l in s['lines'] if l['id'] == one['id'])['take']['mood'], 'sad')
        self.post('line', id=one['id'], take=0)
        # 一句出错不影响其他句；训练好的权重会换上
        self.post('line', id=one['id'], read='こわれる'); self.post('generate', ids=[one['id']]); self.assertIn('boom', self.wait()['fails'][0]['why']); self.post('line', id=one['id'], read='なおった、よかった'); self.post('generate', ids=[one['id']]); self.assertEqual(self.wait()['fails'], [])
        self.studio.engine.use(('g.ckpt', 's.pth'), self.studio.sovits, self.studio.python, lambda: False); self.assertIn('["gpt", "g.ckpt"]', (voice / 'studio/engine/tts_infer.yaml.calls').read_text('utf8'))
        # 换回：和替换前一样，原来的录音一个不少
        self.assertEqual(len(s['backups']), 1); self.post('restore', id=s['backups'][0]['id'])
        self.assertEqual(self.studio.env(), {self.old['id']: '0z'}); self.assertEqual({p: p.read_bytes() for p in before if p.suffix == '.mp3'}, {p: b for p, b in before.items() if p.suffix == '.mp3'})
        s = self.call('GET', '/api/state'); self.assertEqual((s['applied'], len(s['backups'])), ({}, 2)); self.post('restore', id=s['backups'][0]['id']); self.assertEqual(len(self.studio.env()), len(self.lines))
        again = studio.Studio(self.game); again.set_lines(self.studio.names, self.lines); self.assertTrue(all(l['take'] for l in again.state()['lines']))  # 关掉再打开，进度还在
        # 声音指导：库里没有平静录音时才用
        line = next(l for l in self.lines if l['who'] == 'xu' and library.tone_emotions(l['tone']) == ['normal']); again.notes = {line['id']: {'ref_emotion': 'sad', 'speed': 0.9, 'temperature': 0.7}}
        plan = again.plan(line, {})[0]; self.assertEqual((plan['mood'], plan['speed'], plan['temperature']), ('normal', 1, 0.8))
        c = again.conf['cast']['xu']; cache = {(c['lib'], c['speaker']): {k: v for k, v in again.references(c['lib'], c['speaker']).items() if k != 'normal'}}
        plan = again.plan(line, cache)[0]; self.assertEqual((plan['mood'], plan['speed'], plan['temperature']), ('sad', 0.9, 0.7))


if __name__ == '__main__':
    unittest.main()
