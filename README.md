# Galgame

两部原创简体中文视觉小说短篇，共用一个引擎：

- **雨停之前**：打开 `index.html`
- **夜航书店**：打开 `bookstore.html`。舞台是虚构的日本北国小城「冬灯市」。大四学生汐见朔也（22 岁）搬进旧书店楼上的下宿，和三位成年女性相遇：高中国语老师久世知遥（32 岁）、玩 cos 的服装设计大四生鸣海星禾（22 岁）、喫茶店女仆长黑濑木绵（26 岁）。310 句台词，4 个结局，16 组动态 CG，其中 6 组是镜头推近的近景；三位角色各有 19 种表情和一套便装，可以在鉴赏里逐个看

## 雨停之前

原创简体中文视觉小说短篇，带实时动态 CG。台风让末班船停航，声音修复师沈砚被困在临汐岛三夜，遇见深夜电台主播林栀夏和渡轮船长顾澜。

所有登场角色均为成年人（27、29、31 岁）。亲密情节以淡出和留白处理，不含色情图像。

## 开始玩

下载仓库后双击 `index.html`，用 Chrome、Edge、Firefox 或 Safari 打开即可，不需要安装，也不需要联网。手机请横屏。

- 双女主，7 处选项，3 个结局
- 9 组动态 CG，共 24 个差分：眨眼、呼吸、发丝、视线、口型、天气、光影和运镜都是实时绘制
- 存读档、快速存档、自动、快进已读、回顾（能跳回任何一句或重新做选择，画面、表情、音乐一起回到当时）、章节选择、CG 鉴赏（调速、缩放、拖动、切换差分）
- 音乐和音效由浏览器实时合成

## 修改剧本

剧情在 `js/story.js` 和 `js/story-bookstore.js`，一行一句：

| 写法 | 作用 |
| --- | --- |
| `普通文字` | 旁白 |
| `林栀夏(smile)：台词` | 台词，括号里是表情，可省略 |
| `# 标签` | 段落名，供跳转使用 |
| `* 选项文字 -> 标签 \| lin+1` | 选项；竖线后是好感变化，可省略 |
| `@bg harbor` | 换背景：harbor studio studio_day lounge bridge bridge_day deck pier bookshop street tram tram_day workshop room room_day gallery atelier cafe cafe_day stage shrine kotatsu black |
| `@wear gu rain` | 换装：林栀夏 knit blouse，顾澜 uniform casual rain，`default` 恢复 |
| `@cg radio 1` / `@cg off` | 显示 CG 的某个差分（从 0 开始）/ 关闭 |
| `@show gu smile 390` / `@hide all` | 显示立绘（表情、横坐标）/ 隐藏 |
| `@bgm rain` / `@se door` | 音乐 / 音效 |
| `@if lin>=4 标签` / `@jump 标签` | 条件跳转 / 跳转 |
| `@title 主标题\|副标题` / `@fade` / `@ending lin` | 章节卡 / 淡出 / 结局 |
| `@node 名称\|一句话简介` | 流程图上的一段重要剧情，写在这段剧情开始的地方。加减都不影响旧存档 |

表情：normal smile laugh serious shy sad surprise tease tender closed。《夜航书店》另有 pout（鼓脸）jito（半眯眼）sulk（闹别扭）dizzy（转圈眼）dot（豆豆眼）bliss（幸福）proud（得意）panic（慌张）teary（泪汪汪）。

改完后可运行 `node tests/check-story.js`，它会检查标签、素材名、走不到的段落和无法达成的结局。想看画面，运行 `node tests/look.js bookstore.html 截图文件夹`，它用电脑上已有的 Chrome 把鉴赏里的 CG 逐张打开截图，并列出缺图和报错。

## 加入自己的动态 CG

把文件放进 `assets/custom/`，在 `assets/custom/manifest.js` 里登记，文件里有现成的示例。支持四种类型：

| type | 素材 |
| --- | --- |
| `video` | webm 或 mp4，每个差分一段，默认循环静音，`sound: true` 开启声音 |
| `frames` | PNG 或 WebP 序列帧，可设帧率 |
| `layers` | 分层图片，每层可设 `breathe`、`sway`、`float`、`drift`、`blink` 动作 |
| `image` | 单张图片 |

画布为 1280×720，其他比例会居中裁切；`layers` 按画布坐标摆放。登记后可在剧本里写 `@cg 你的id 0`，`unlocked: true` 表示不通关也能在鉴赏里看到。

## 图片立绘与日语语音（只放在本机）

《夜航书店》支持图片立绘、背景、CG 和逐句语音。文件不存在时，游戏会自动改用代码绘制的画面，并且不播放人声。这些文件夹已写进 `.gitignore`，不会上传到公开仓库：

- `assets/xu/` `assets/xinghe/` `assets/sumian/`：三位女主角的立绘，透明背景的 PNG，宽高比 2:3。文件名就是表情名，另有口型 `talk1` `talk2`；至少要有 `normal`，缺少的表情会用相近的代替
- 换装的立绘放在同一个文件夹，命名为 `服装-表情.png`，例如 `assets/xu/knit-smile.png`；剧本里写 `@wear xu knit` 换上，`@wear xu default` 换回。可用的服装在剧本文件末尾的 `wears` 里登记
- `assets/bg/`：背景，文件名就是背景名，例如 `bookshop.png`
- `assets/cg/`：CG，命名为 `编号-差分号.png`，例如 `page-0.png`；闭眼和张嘴的版本加 `-closed`、`-talk`
- `assets/voice/<角色>/`：逐句日语语音（mp3）。日语台词和语气写在剧本里（`中文 ‖ 日语 ‖ 语气`），运行 `node tools/voice-lines.js` 可导出主线台词和对应文件名（加 `--all` 连自由行动一起），配好后运行 `python3 tools/voice-env.py`，口型就会跟着声音开合

需要分角色补录、复用旧配音或试听确认时，见[增量配音工具](tools/voice-delta.md)。可先运行 `python3 tools/voice_delta.py scan --dry-run` 预览。

放好图片后运行 `python3 tools/pack-art.py` 打包（生成哪些文件、哪些开场就载入，写在这个脚本开头），画里的人物就会转头、呼吸、眨眼、动嘴，头发、耳环和衣摆带物理摆动。立绘的动作参数在 `js/art.js` 的 `CHARS.*.art`，CG 的动作参数和灯光、飘雪、热气的位置在 `js/cg-art.js`。

### 换一套配音

双击 `换声工具.command`（或运行 `python3 tools/voice-studio/app.py`），浏览器会打开换声工具：

1. **导入声音库**：选文件夹或压缩包（zip、tar.gz，Mac 上还有 7z、rar）。自动找出录音、文字、说话人、语气、许可文件，以及 GPT-SoVITS 训练好的权重。JVNV、JVS、JSUT、GPT-SoVITS 的 `.list`、LJSpeech、带表头的 csv / tsv、json、同名 txt 都认得
2. **给三位角色选声音**：可以自动分配，也可以自己选，参考录音能试听、能换
3. **生成**：先每人试两句，再生成全部台词。单句可以改念法、改语气、重录；中途停下，下次接着做
4. **一键替换**：写入 `assets/voice/` 和 `env.js`，口型一起更新。替换前自动备份，在“设置”里能换回

需要 Python 3.9 以上、ffmpeg 和装好的 [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS)（默认找游戏文件夹旁边的 `tools/gpt-sovits/`，也可以在“设置”里填）。界面只听 127.0.0.1，生成时直接调用 GPT-SoVITS，不另开端口，也不用装它的网页部分；数据都在 `assets/voice/studio/`，不会提交到仓库，也不会删除任何文件。别人训练的权重先经过检查，带可执行代码的不加载。只用声音本人公开授权、允许语音合成的声音库。

测试：`python3 tests/test_voice_studio.py`

在线版一个页面最多放 512 个文件，所以用 `python3 tools/voice-pack.py assets/voice 输出文件夹` 把每个人的语音合成一个文件，放到在线版的 `assets/voice/pack/`。本机版不需要。

声音署名：语音合成使用「AI声優-金苗」（知遥）；音声素材：あみたろの声素材工房（https://amitaro.net/）（星禾、木绵）。语音文件不在仓库里。あみたろ的规约不允许含性表现的作品，公开发布或收费前要先问过本人。

重画 CG 里的人物时，先用 `python3 tools/figure/figure.py 姿势.json 输出文件夹 --room 空房间.png` 画人体结构线稿，按场景自己的机位、透视和坐姿把头身比例、脖子、肩膀和手定下来，再照着线稿出图。姿势文件的写法在脚本开头，例子是 `tools/figure/hotpot.json`。成图要叠上线稿逐处核对，头、领子、袖子没落在线稿上的，用 `tools/figure/align.py` 按控制点挪过去，例子是 `tools/figure/hotpot-align.json`。

想把在线试玩里的图装进本机、又保留本机原图的清晰度，用 `python3 tools/from-web.py`：它逐张比较，一样的地方用原图，修过的地方用在线版补上，结果写进一个新的空文件夹，用法写在脚本开头。

## 文件

`js/art.js` 人物绘制，`js/scenes.js` 背景与 CG，`js/rig.js` 图片的动作系统，`js/cg-art.js` 图片 CG 的参数，`js/custom-cg.js` 自定义素材，`js/audio.js` 声音，`js/script.js` 剧本解析，`js/engine.js` 主程序。
