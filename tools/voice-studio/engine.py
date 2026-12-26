"""启动并调用本机的 GPT-SoVITS：用它自己的 Python 跑 worker.py，经标准输入输出通信，不开端口，也不改它文件夹里的任何东西。"""
import atexit, glob, json, os, pathlib, queue, re, subprocess, threading, time

CORE = 'GPT_SoVITS/TTS_infer_pack/TTS.py'


def find(game, custom=''):
    """返回 (GPT-SoVITS 的代码文件夹, python)。找不到的那一项是 None。"""
    game = pathlib.Path(game)
    places = [pathlib.Path(custom).expanduser()] if custom else [game.parent / 'tools' / 'gpt-sovits', game / 'tools' / 'gpt-sovits', game.parent / 'GPT-SoVITS', pathlib.Path.home() / 'GPT-SoVITS']
    for top in places:
        if top.is_file():
            top = top.parent
        for depth in ('', '*/', '*/*/'):
            hit = sorted(glob.glob(os.path.join(glob.escape(str(top)), depth + CORE)))
            if hit:
                home = pathlib.Path(hit[0]).parents[2]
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
        self.work, self.proc, self.answers, self.model = pathlib.Path(work), None, None, None
        atexit.register(self.stop)

    def running(self):
        return bool(self.proc and self.proc.poll() is None)

    def stop(self):
        proc, self.proc = self.proc, None
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill(); proc.wait()
        if proc:
            proc.stdin.close()

    def start(self, home, python, cancelled=lambda: False):
        self.stop(); self.work.mkdir(parents=True, exist_ok=True)
        # GPT-SoVITS 换模型时会改写配置文件，所以给它一份副本
        copy = self.work / 'tts_infer.yaml'; copy.write_text(base_config(home), 'utf8')
        env = {**os.environ, 'PYTHONUNBUFFERED': '1', 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONIOENCODING': 'utf8', 'PYTORCH_ENABLE_MPS_FALLBACK': '1'}
        env['PATH'] = os.pathsep.join([str(pathlib.Path(python).parent), env.get('PATH', ''), '/opt/homebrew/bin', '/usr/local/bin'])
        command = [str(python), str(pathlib.Path(__file__).with_name('worker.py')), str(home), str(copy)]
        setup = next((p for p in (pathlib.Path(home) / 'env.sh', pathlib.Path(home).parent / 'env.sh') if p.is_file()), None)
        if setup:  # 安装时写的环境变量（缓存位置等）；exec 保证停下时停的就是模型进程本身
            command = ['/bin/bash', '-c', 'source "$0" >&2; exec "$@"', str(setup)] + command
        with open(self.work / 'engine.log', 'wb') as log:
            self.proc = subprocess.Popen(command, cwd=str(home), env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log)
        self.model, self.answers = None, queue.Queue()
        threading.Thread(target=self._listen, args=(self.proc, self.answers), daemon=True).start()
        try:
            self._answer(600, cancelled)
        except InterruptedError:
            self.stop(); raise
        except RuntimeError as e:
            self.stop(); raise RuntimeError(f'GPT-SoVITS 没能启动：{e}')

    @staticmethod
    def _listen(proc, answers):
        for line in proc.stdout:
            try:
                answers.put(json.loads(line))
            except ValueError:
                pass
        proc.stdout.close(); answers.put(None)

    def _answer(self, seconds, cancelled=lambda: False):
        until = time.time() + seconds
        while time.time() < until:
            if cancelled():
                raise InterruptedError
            try:
                got = self.answers.get(timeout=0.3)
            except queue.Empty:
                continue
            if got is None:
                raise RuntimeError('进程意外退出，' + self.tail())
            if got.get('error'):
                raise RuntimeError(got['error'][:300])
            return got
        self.stop(); raise RuntimeError('等太久没有回应，' + self.tail())

    def tail(self):
        try:
            lines = [x.strip() for x in (self.work / 'engine.log').read_text('utf8', 'replace').splitlines() if x.strip()]
            return '日志最后一行：' + lines[-1][:300] if lines else '没有任何日志'
        except OSError:
            return '没有日志'

    def _ask(self, job, seconds):
        try:
            self.proc.stdin.write((json.dumps(job, ensure_ascii=False) + '\n').encode()); self.proc.stdin.flush()
        except (OSError, AttributeError):
            raise RuntimeError('GPT-SoVITS 已经退出，' + self.tail())
        return self._answer(seconds)

    def use(self, model, home, python, cancelled):
        """model 是 None（基础模型）或 (gpt 权重路径, sovits 权重路径)。"""
        if self.running() and self.model == (model or 'base'):
            return
        if not self.running() or not model:
            self.start(home, python, cancelled)
        if model:
            self.model = None; self._ask({'op': 'use', 'gpt': str(model[0]), 'sovits': str(model[1])}, 600)
        self.model = model or 'base'

    def say(self, out, text, ref, prompt, lang, aux, seed, opts):
        self._ask({'op': 'say', 'out': str(out), 'input': {
            'text': text, 'text_lang': 'all_ja', 'ref_audio_path': str(ref), 'aux_ref_audio_paths': [str(a) for a in aux], 'prompt_text': prompt, 'prompt_lang': {'ja': 'all_ja', 'zh': 'all_zh', 'ko': 'all_ko'}.get(lang, lang),
            'text_split_method': 'cut5' if len(text) > 60 else 'cut0', 'batch_size': 1, 'return_fragment': False, 'parallel_infer': False, 'seed': seed, 'top_k': opts.get('top_k', 15), 'top_p': opts.get('top_p', 1),
            'temperature': opts.get('temperature', 1), 'speed_factor': opts.get('speed', 1), 'repetition_penalty': 1.35}}, 600)
