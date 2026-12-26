#!/usr/bin/env python3
"""把配好的语音合成每人一个文件，给在线版用（一个页面最多放 512 个文件）。

用法：python3 tools/voice-pack.py <语音文件夹> <输出文件夹>
语音文件夹里要有 env.js 和 xu/、xinghe/、sumian/ 下的 mp3；只打包 env.js 里登记过的句子。
输出 xu.js、xinghe.js、sumian.js，放到在线版的 assets/voice/pack/，由 js/later.js 载入。
"""
import base64
import json
import re
import sys
from pathlib import Path

if len(sys.argv) != 3:
    sys.exit(__doc__)
src, out = Path(sys.argv[1]), Path(sys.argv[2])
env = json.loads(re.search(r"\{.*\}", (src / "env.js").read_text("utf-8"), re.S).group())
out.mkdir(parents=True, exist_ok=True)
for who in ("xu", "xinghe", "sumian"):
    ids = sorted(i for i in env if i.startswith(who + "-"))
    lost = [i for i in ids if not (src / who / f"{i}.mp3").is_file()]
    if lost:
        sys.exit(f"{who} 缺 {len(lost)} 个文件：{lost[:5]}")
    pack = {i: base64.b64encode((src / who / f"{i}.mp3").read_bytes()).decode() for i in ids}
    text = "window.VOICE_PACK = Object.assign(window.VOICE_PACK || {}, " + json.dumps(pack, separators=(",", ":")) + ");\n"
    (out / f"{who}.js").write_text(text, "utf-8")
    print(f"{who}.js：{len(ids)} 句，{len(text) / 1e6:.1f} MB")
