"""检查别人训练好的 GPT-SoVITS 权重（.ckpt / .pth）能不能放心加载。

这两种文件里装的是 pickle，直接用 torch.load 打开等于运行对方的代码。这里用一个受限的解包器先走一遍：
它只认张量和普通数据，类和函数一律换成空壳，碰到名单以外的东西就拒绝，全程不执行文件里的任何代码。
"""
import collections, pickle, zipfile

HEADERS = {b'00', b'01', b'02', b'03', b'04', b'05', b'06', b'07', b'08'}  # GPT-SoVITS 把压缩包开头的 PK 换成了版本号
STORAGES = {t + 'Storage' for t in ('Float', 'Half', 'BFloat16', 'Double', 'Long', 'Int', 'Short', 'Char', 'Byte', 'Bool', 'Untyped')}
SIZE_LIMIT = 6 << 30


class Unsafe(ValueError):
    pass


class Shell:
    """代替文件里提到的类和函数，只记录数据，不做任何事。"""
    def __init__(self, *args, **kwargs):
        pass

    def __setitem__(self, key, value):
        self.__dict__[str(key)] = value


class Checker(pickle.Unpickler):
    def find_class(self, module, name):
        if (module, name) == ('collections', 'OrderedDict'):
            return collections.OrderedDict
        ok = (module == 'torch' and name in STORAGES) or (module == 'torch.storage' and name in STORAGES) \
            or (module == 'torch._utils' and name in ('_rebuild_tensor_v2', '_rebuild_parameter')) \
            or (module == 'torch' and name in ('Size', 'float16', 'float32', 'bfloat16')) \
            or (module.split('.')[-1] == 'utils' and module in ('utils', 'GPT_SoVITS.utils') and name == 'HParams')
        if not ok:
            raise Unsafe(f'文件想调用 {module}.{name}，这不是模型权重该有的东西')
        return type(name, (Shell,), {})

    def persistent_load(self, pid):
        return Shell()


class Patched:
    """把开头两个字节读成 PK，其余原样。不改动原文件。"""
    def __init__(self, path):
        self.f = open(path, 'rb')

    def read(self, n=-1):
        at, data = self.f.tell(), self.f.read(n)
        return (b'PK'[at:] + data[2 - at:])[:len(data)] if at < 2 and data else data

    def seek(self, *a):
        return self.f.seek(*a)

    def tell(self):
        return self.f.tell()

    def seekable(self):
        return True

    def close(self):
        self.f.close()


def _get(x, key):
    return x.get(key) if isinstance(x, dict) else getattr(x, '__dict__', {}).get(key)


def inspect(path):
    """返回 {'kind': 'gpt' | 'sovits' | 'other', 'why': 说明}；不安全或打不开时抛出 Unsafe。"""
    with open(path, 'rb') as f:
        head = f.read(4)
    if head[:2] != b'PK' and head[:2] not in HEADERS:
        raise Unsafe('不是新版 PyTorch 的权重格式，没办法在不运行它的情况下检查')
    src = Patched(path)
    try:
        with zipfile.ZipFile(src) as z:
            names = z.namelist()
            pkls = [n for n in names if n.lower().endswith('.pkl')]
            if len(names) != len(set(names)) or len(pkls) != 1 or not pkls[0].endswith('data.pkl') or any('constants' in n or '/code/' in n for n in names):
                raise Unsafe('压缩包结构不像普通权重文件')
            info = z.getinfo(pkls[0])
            if info.file_size > 64 << 20 or sum(i.file_size for i in z.infolist()) > SIZE_LIMIT:
                raise Unsafe('文件大得不正常')
            with z.open(info) as f:
                data = Checker(f).load()
    except Unsafe:
        raise
    except Exception as e:
        raise Unsafe(f'读不出来：{type(e).__name__}')
    finally:
        src.close()
    config, weight = _get(data, 'config'), _get(data, 'weight')
    if isinstance(config, (list, tuple)) and _get(data, 'f0') is not None:
        return {'kind': 'other', 'why': '这是 RVC 变声模型，只能把一段录音换成另一个声音，不能直接念文字'}
    if weight is not None and config is not None:
        if _get(config, 'data') is not None and _get(config, 'model') is not None and _get(_get(config, 'data'), 'sampling_rate'):
            return {'kind': 'sovits', 'why': ''}
        if _get(config, 'model') is not None and _get(_get(config, 'model'), 'vocab_size'):
            return {'kind': 'gpt', 'why': ''}
    return {'kind': 'other', 'why': '不是 GPT-SoVITS 训练出来的权重'}
