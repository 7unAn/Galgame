#!/usr/bin/env python3
"""把配好的语音合成每人一个文件，给在线版用（一个页面最多放 512 个文件）。

用法：python3 tools/voice-pack.py <语音文件夹> <输出文件夹>
语音文件夹里要有 env.js 和 xu/、xinghe/、sumian/ 下的 mp3；只打包 env.js 里登记过的句子。
输出 xu.js、xinghe.js、sumian.js，放到在线版的 assets/voice/pack/，由 js/later.js 载入。
另外输出 first.js：第一个选项之前的十几句，最先下载，刚打开时就有声音（这几句在每人的包里也有一份）。
需要 Node.js，用来按剧本顺序找出开场的台词。
"""
import base64
import json
import re
import subprocess
import sys
from pathlib import Path

if len(sys.argv) != 3:
    sys.exit(__doc__)
src, out = Path(sys.argv[1]), Path(sys.argv[2])
env = json.loads(re.search(r"\{.*\}", (src / "env.js").read_text("utf-8"), re.S).group())
out.mkdir(parents=True, exist_ok=True)
lines = json.loads(subprocess.run(["node", Path(__file__).with_name("voice-lines.js"), "--all"], capture_output=True, check=True).stdout)
opening = [Path(o["file"]).stem for o in lines if o["opening"] and Path(o["file"]).stem in env]
for name in ("first", "xu", "xinghe", "sumian"):
    ids = opening if name == "first" else sorted(i for i in env if i.startswith(name + "-"))
    path = {i: src / i.split("-")[0] / f"{i}.mp3" for i in ids}
    lost = [i for i in ids if not path[i].is_file()]
    if lost:
        sys.exit(f"{name} 缺 {len(lost)} 个文件：{lost[:5]}")
    pack = {i: base64.b64encode(path[i].read_bytes()).decode() for i in ids}
    text = "window.VOICE_PACK = Object.assign(window.VOICE_PACK || {}, " + json.dumps(pack, separators=(",", ":")) + ");\n"
    (out / f"{name}.js").write_text(text, "utf-8")
    print(f"{name}.js：{len(ids)} 句，{len(text) / 1e6:.1f} MB")
