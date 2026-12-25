"""由 GPT-SoVITS 自己的 Python 运行：加载模型，按标准输入里的要求念台词。不开网络端口，也不需要网页框架。

参数：GPT-SoVITS 的文件夹、配置文件（必须是副本，GPT-SoVITS 换模型时会改写它）。
每行一个 JSON：{"op": "use", "gpt": …, "sovits": …} 换模型；{"op": "say", "out": wav 路径, "input": {…}} 念一句。
回答也是每行一个 JSON，走原来的标准输出；GPT-SoVITS 自己打印的内容都转到标准错误里。
"""
import json, os, sys, traceback, wave

home, config = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
answers = os.fdopen(os.dup(1), 'w', encoding='utf8')
os.dup2(2, 1)
sys.path[0:1] = [home, os.path.join(home, 'GPT_SoVITS')]  # 顺便去掉本文件夹，免得同名文件被它误用
os.chdir(home)


def answer(**data):
    answers.write(json.dumps(data, ensure_ascii=False) + '\n'); answers.flush()


def say(tts, out, text):
    rate, parts = 0, []
    for rate, part in tts.run(text):
        if getattr(getattr(part, 'dtype', None), 'kind', '') == 'f':
            part = (part.clip(-1, 1) * 32767).astype('int16')
        parts.append(part.tobytes())
    if not rate:
        raise RuntimeError('没有生成声音')
    with wave.open(out, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(int(rate)); w.writeframes(b''.join(parts))


def main():
    try:
        from TTS_infer_pack.TTS import TTS, TTS_Config
        tts = TTS(TTS_Config(config))
    except Exception as e:
        traceback.print_exc(); return answer(error=f'{type(e).__name__}: {e}')
    answer(ready=True)
    for line in sys.stdin:
        try:
            job = json.loads(line)
            if job['op'] == 'use':  # 先换 SoVITS：它决定模型版本，GPT 权重要跟着它
                tts.init_vits_weights(job['sovits']); tts.init_t2s_weights(job['gpt'])
            else:
                say(tts, job['out'], job['input'])
            answer(ok=True)
        except Exception as e:
            traceback.print_exc(); answer(error=f'{type(e).__name__}: {e}')


if __name__ == '__main__':
    main()
