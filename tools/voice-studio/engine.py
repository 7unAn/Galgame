"""启动并调用本机的 GPT-SoVITS。只用它自带的 api_v2.py，只听 127.0.0.1，不改它文件夹里的任何东西。"""
import atexit, glob, json, os, pathlib, re, socket, subprocess, time, urllib.error, urllib.parse, urllib.request

LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find(game, custom=''):
    """返回 (api_v2.py 所在文件夹, python)。找不到的那一项是 None。"""
    game = pathlib.Path(game)
    places = [pathlib.Path(custom).expanduser()] if custom else [game.parent / 'tools' / 'gpt-sovits', game / 'tools' / 'gpt-sovits', game.parent / 'GPT-SoVITS', pathlib.Path.home() / 'GPT-SoVITS']
    for top in places:
        if top.is_file():
            top = top.parent
        for depth in ('', '*/', '*/*/'):
            hit = sorted(glob.glob(os.path.join(glob.escape(str(top)), depth + 'api_v2.py')))
            if hit:
                home = pathlib.Path(hit[0]).parent
                return home, python_for(home, top)
    return None, None


def python_for(home, top):
    names = [d / env / 'bin' / 'python' for d in dict.fromkeys((home, top, home.parent)) for env in ('.venv', 'venv', 'env', '.conda', 'conda', 'runtime', 'python')]
    for d in dict.fromkeys((home, top)):
        names += [pathlib.Path(p) for p in sorted(glob.glob(os.path.join(glob.escape(str(d)), '*', 'bin', 'python')) + glob.glob(os.path.join(glob.escape(str(d)), '*', 'envs', '*', 'bin', 'python')))]
    for conda in ('miniconda3', 'anaconda3', 'miniforge3', 'mambaforge'):
        names += [pathlib.Path(p) for p in glob.glob(str(pathlib.Path.home() / conda / 'envs' / '*' / 'bin' / 'python')) if re.search('sovits|gpt', p, re.I)]
    return next((n for n in names if n.is_file() and os.access(n, os.X_OK)), None)


BASES = [  # 官方基础模型，按音质从高到低，用装了的第一套
    ('v2ProPlus', 's1v3.ckpt', 'v2Pro/s2Gv2ProPlus.pth'),
    ('v2Pro', 's1v3.ckpt', 'v2Pro/s2Gv2Pro.pth'),
    ('v2', 'gsv-v2final-pretrained/s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt', 'gsv-v2final-pretrained/s2G2333k.pth'),
]


def base_config(home):
    models = pathlib.Path(home) / 'GPT_SoVITS' / 'pretrained_models'
    for version, gpt, sovits in BASES:
        if (models / gpt).exists() and (models / sovits).exists():
            custom = {'bert_base_path': models / 'chinese-roberta-wwm-ext-large', 'cnhuhbert_base_path': models / 'chinese-hubert-base', 'device': 'cpu', 'is_half': False,
                      't2s_weights_path': models / gpt, 'version': version, 'vits_weights_path': models / sovits}
            return 'custom:\n' + ''.join(f'  {k}: {json.dumps(v if isinstance(v, bool) else str(v), ensure_ascii=False)}\n' for k, v in custom.items())
    config = pathlib.Path(home) / 'GPT_SoVITS' / 'configs' / 'tts_infer.yaml'
    if not config.exists():
        raise RuntimeError('GPT-SoVITS 的基础模型没有装全')
    return config.read_text('utf8')


class Engine:
    def __init__(self, work):
        self.work, self.proc, self.port, self.model, self.home = pathlib.Path(work), None, 0, None, None
        atexit.register(self.stop)

    def running(self):
        return bool(self.proc and self.proc.poll() is None)

    def stop(self):
        if self.running():
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None

    def start(self, home, python, cancelled=lambda: False):
        self.stop(); self.work.mkdir(parents=True, exist_ok=True)
        # api_v2.py 换模型时会改写自己的配置，所以给它一份副本
        copy = self.work / 'tts_infer.yaml'; copy.write_text(base_config(home), 'utf8')
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0)); self.port = s.getsockname()[1]
        env = {**os.environ, 'PYTHONUNBUFFERED': '1', 'PYTORCH_ENABLE_MPS_FALLBACK': '1', 'no_proxy': '127.0.0.1,localhost'}
        env['PATH'] = os.pathsep.join([str(pathlib.Path(python).parent), env.get('PATH', ''), '/opt/homebrew/bin', '/usr/local/bin'])
        with open(self.work / 'engine.log', 'wb') as log:
            command = [str(python), 'api_v2.py', '-a', '127.0.0.1', '-p', str(self.port), '-c', str(copy)]
            setup = next((p for p in (pathlib.Path(home) / 'env.sh', pathlib.Path(home).parent / 'env.sh') if p.is_file()), None)
            if setup:  # 安装时写的环境变量（缓存位置、只用 CPU 等）
                command = ['/bin/bash', '-c', 'source "$0" && cd "$1" && shift && exec "$@"', str(setup), str(home)] + command
            self.proc = subprocess.Popen(command, cwd=str(home), env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        self.model, self.home, until = None, home, time.time() + 600
        while time.time() < until:
            if cancelled():
                self.stop(); raise InterruptedError
            if not self.running():
                raise RuntimeError('GPT-SoVITS 没能启动：' + self.tail())
            try:
                socket.create_connection(('127.0.0.1', self.port), 1).close(); return
            except OSError:
                time.sleep(0.5)
        self.stop(); raise RuntimeError('GPT-SoVITS 十分钟还没启动好：' + self.tail())

    def tail(self):
        try:
            lines = [x.strip() for x in (self.work / 'engine.log').read_text('utf8', 'replace').splitlines() if x.strip()]
            return lines[-1][:300] if lines else '没有任何输出'
        except OSError:
            return '没有日志'

    def _call(self, path, body=None, timeout=600):
        req = urllib.request.Request(f'http://127.0.0.1:{self.port}{path}', data=json.dumps(body).encode() if body is not None else None, headers={'Content-Type': 'application/json'})
        try:
            with LOCAL.open(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            raw = e.read().decode('utf8', 'replace')
            try:
                d = json.loads(raw); raw = str(d.get('Exception') or d.get('message') or d.get('detail') or raw)
            except (ValueError, AttributeError):
                pass
            raise RuntimeError('GPT-SoVITS 报错：' + raw[:300])
        except OSError as e:
            raise RuntimeError(f'GPT-SoVITS 没有回应：{e}；{self.tail()}')

    def use(self, model, home, python, cancelled):
        """model 是 None（基础模型）或 (gpt 权重路径, sovits 权重路径)。"""
        if self.running() and self.model == (model or 'base'):
            return
        if not self.running() or not model:
            self.start(home, python, cancelled)
        if model:
            self.model = None
            # 先换 SoVITS：它决定模型版本，GPT 权重要跟着它
            self._call('/set_sovits_weights?' + urllib.parse.urlencode({'weights_path': model[1]}))
            self._call('/set_gpt_weights?' + urllib.parse.urlencode({'weights_path': model[0]}))
        self.model = model or 'base'

    def say(self, text, ref, prompt, lang, aux, seed, opts):
        data = self._call('/tts', {'text': text, 'text_lang': 'all_ja', 'ref_audio_path': str(ref), 'aux_ref_audio_paths': [str(a) for a in aux], 'prompt_text': prompt,
                                   'prompt_lang': {'ja': 'all_ja', 'zh': 'all_zh', 'ko': 'all_ko'}.get(lang, lang), 'text_split_method': 'cut5' if len(text) > 60 else 'cut0', 'batch_size': 1, 'media_type': 'wav',
                                   'streaming_mode': False, 'parallel_infer': False, 'seed': seed, 'top_k': 15, 'top_p': 1, 'temperature': opts.get('temperature', 1), 'speed_factor': opts.get('speed', 1), 'repetition_penalty': 1.35})
        if data[:4] != b'RIFF':
            raise RuntimeError('GPT-SoVITS 没有返回声音')
        return data
