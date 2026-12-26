# 《夜航书店》增量配音与本地试听

在游戏根目录运行。需要 Python 3.9+、Node.js 18+、FFmpeg（macOS 也可用 afconvert）。试听按顺序查找 afplay、ffplay、mpv 中的一个。Windows 可用 `py -3` 代替 `python3`。无第三方 Python 或 npm 依赖，无合成、上传或网络服务。

## 快速开始

```bash
python3 tools/voice_delta.py scan --dry-run
python3 tools/voice_delta.py scan
python3 tools/voice_delta.py listen
```

1. 第一步可选。仅预览，会写报告与解码缓存，不复制 MP3。若全部缺失，请先确认这是有本机音频的游戏目录。
2. 第二步自动复制清单允许的旧录音。已有新配音优先，空文件、损坏文件和符号链接也不会被覆盖。
3. 第三步逐句播放旧音频，显示编号、新旧台词、语气和试听重点。根据最新一次输出的 pending 清单安排剩余配音。listen 也会处理尚未复制的自动项。

| 按键 | 效果 |
| --- | --- |
| y | 确认整段复用，立即按新 ID 复制 |
| n | 不复用，放回该角色的待合成清单 |
| r | 重播这句 |
| s 或回车 | 暂不决定 |
| q | 结束本轮试听，输出最新清单 |

决定逐条保存到工作目录的 reviews，绑定新旧 ID、源音频 SHA-256 与目标语气。重跑 listen 只处理尚未决定的条目。源录音变化后旧决定失效。若已生成目标文件，始终优先保留该文件。若要重新听已拒绝且尚无新配音的条目，使用 `listen --reconsider`。播放失败不会自动确认。试听只支持整段复制，不做静音裁剪。

## 12 月 25 日的 17 条

编号对应两版剧本中只改标点或空白的台词，按出现顺序排列。具体 ID 和试听提示见 [voice_reuse.json](voice_reuse.json)。

| 处理 | 编号 | 有完整旧版且无新版时 |
| --- | --- | ---: |
| 自动复用 | 06、07、11、12、13、14 | 6 |
| 等待试听 | 01、02、04、09、10 | 5 |
| 仍需合成 | 03、05、08、15、16、17 | 6 |

在这个假设下，首次 scan 得到 36 条就绪（30 条原 ID 加 6 条复制）、5 条待试听、117 条待合成（含 111 条其他日语变化）。每拒绝一条，待合成加一。实际数量由本机文件决定。

仅当清单里的新旧 ID 与两版快照相符、角色及原文等字段通过校验、没有重复或语气冲突时才应用。不会把后来新增的标点修改自动列为可复用。旧音频缺失、空、静音或解码失败时改排合成。缺解码器、仅有 LFS 指针、权限不足或无法安全复制时先复核。不会对旧 MP3 进行写入、移动或删除。

复制会检查源文件哈希，在同一角色目录内完整写入临时副本，再以不覆盖方式创建目标文件。新旧文件互相独立。若文件系统不支持硬链接或目标被其他进程抢先创建，工具不会尝试强制替换。默认扫描 `assets/voice/<角色>/<voiceId>.mp3`，跳过 lab。

## 报告与断点续作

每次运行打印独立输出目录。默认在 `.voice-work/`，已加入 Git 忽略列表。每补完一批就重跑 scan。只使用最新且带有 complete.json 的报告目录。

- `pending/{xu,xinghe,sumian}.json` 沿用 voice-lines.js 的任务结构。JSON 内 file 始终是游戏相对路径。工具本身不调用合成服务。
- `review/<角色>.json` 包括试听项、语气冲突和需人工检查的文件。
- `inventory.json` 的 reuse 记录旧 ID、新 ID、决策和本次结果。target 记录所有目标音频状态，retired 和 other_mp3 仅盘点。ID 相同但 tone 改变且有音频时，核听后可用 `scan --accept 目标ID`。这个参数不能跳过 5 条试听的确认。
- `diff.csv` 与 `diff.json` 给出新旧日文、中文、语气、表情、标点和 ID 的逐句变化。无法唯一配对时保留未匹配标记。行号按 GAME.story 计算。
- `env.preview.js` 只包含可用的目标音频，包括本轮成功复制的音频。缺失的目标不会错误沿用旧 ID 的口型。

缓存按文件内容做校验。同名文件被替换时会重新解码，`--refresh` 可强制刷新。可用 `--root "/path/to/Galgame"` 指定游戏根目录，`--audio-dir` 指定音频根目录，`--out` 指定工作目录，相对路径均按游戏根目录解析。每次保持相同选项才能复用试听记录。只加载自己信任的项目 JS，Node vm 不提供安全隔离。

## 版本与口型

默认从内置 `@old`（46913353）对比到 `worktree`（当前本地剧本）。`@dec25` 是 3124c3cc 的快照。也支持本地 Git 引用和 `file:路径`。读取历史剧本不切换分支。若需要严格复现 12 月 25 日版本，给所有命令加 `--target @dec25`。

```bash
python3 tools/voice_delta.py diff --base @old --target @dec25
python3 tools/voice_delta.py env --refresh
python3 tools/voice_delta.py env --apply
```

env 只重建口型，不复制音频。继续沿用盘点时的版本参数。正式写入默认要求全部就绪。只在确实要试玩部分配音时使用 `env --apply --allow-partial`。游戏加载正式口型表后会跳过不在表内的配音。部分写入会纳入全部有效音频，含尚待语气复核的有效文件。空表禁止写入。替换已有且不同的 env.js 前在本次报告目录备份 env.previous.js。恢复时将备份复制回音频目录，命名为 env.js。

## 验证

```bash
python3 -m unittest discover -s tests -p "test_voice*.py" -v
python3 tests/check_voice_project.py --history
```

第二条检查实际 voice-lines.js、voice-env.py 与两版历史快照。浅克隆可去掉 --history 跳过历史校验。测试在临时目录运行，不需要用户的录音。解码检查不能判断台词念得是否正确或演出是否自然。
