# zse —— 俊达萌立绘编辑器命令行工具

把编辑器当成一个**无头导出器**来用：不开窗口、不点鼠标，一条命令出一张透明底立绘，或者一次出一整套表情。

```
$ zse render -c ankomon --set "眼睛=闭眼" --set "嘴巴=微笑" -o smile.png
✓ 安可萌 → /path/smile.png
· 1500x3300  662 KB  用时 5.22s
```

> 本项目是 [俊达萌立绘编辑器](https://github.com/Winnako155/Zundamon-Sprite-Editor) 的配套工具，遵循 GPL v3。
> **对主项目零侵入**：所有代码都在 `cli/` 目录里，不修改 `index.html`、`scrpit.js` 等任何一个既有文件。

---

## 为什么是"外部驱动器"

编辑器是 HBuilderX 5+ App 工程，本质是一个单页 Canvas 应用。它没法被 `require()`，因为：

| 事实 | 位置 | 后果 |
|---|---|---|
| 模块顶层就取 DOM 节点 | `scrpit.js:14` `let canvas = document.getElementById("canvas")` | 没有 DOM 就无法加载 |
| 图层注册直接造节点 | `rowList.js:9` `rowList_init()` 里 `createElement("div")` | 数据与 UI 不可分离 |
| 选中状态挂在 DOM 元素上 | `rowList.js` `item.isSelected` | 必须真实节点才能勾选 |
| 渲染是纯函数 | `scrpit.js:73` `render()` 只依赖 `canvasSizeX/Y` + `allRowLists` | 给定勾选，输出唯一确定 |

所以本工具的做法是：起一个**只监听 127.0.0.1 的静态服务器**（必须有 http 源，否则 `toDataURL` 会因跨域污染 canvas 抛 `SecurityError`），用 Playwright 拉起无头 Chromium 打开 `android(HbuilderX)/index.html`，然后调用页面里本来就有的全局函数：

```
switchActor(name, jsPath, key)   → 装载结构脚本，建好素材面板
parsePresetCode / applyPresetPicks → 按预设码勾选
item.dispatchEvent(click)         → 按分组名点选（保留立绘联动钩子）
render()                          → 合成到 canvas
canvas.toDataURL("image/png")     → 取图
```

页面只在内存里打了三个补丁，不落盘、不改源码：

1. `showActorIntro` / `showDialog` 静音，避免遮罩干扰；
2. `preloadItem` 容忍加载失败——原实现只挂 `onload`，素材缺失时 `render()` 会**永久挂起**；
3. 注入 `__zseResolve` 分组解析器，处理同名分组（安可萌的"面部"出现了两次）。

---

## 安装

需要 **Node.js ≥ 18.17**。

```bash
cd cli
npm install
npx playwright install chromium     # 或者：npm run zse -- setup-browser
npm run zse -- doctor               # 体检，全 ✓ 就能用
```

国内网络装 Chromium 慢的话，可以设镜像：

```bash
export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
npx playwright install chromium
```

如果 `doctor` 提示 `PLAYWRIGHT_BROWSERS_PATH` 指向一个不可写目录（有些云主机预置了这个变量），改成自己的路径即可：

```bash
export PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright
```

导出 MP4 时建议装个 ffmpeg（`apt install ffmpeg`）：页面只负责编码画面，音轨交给 ffmpeg 直接封装，
不用重编码。没有 ffmpeg 也能用，只是音轨改由页面自己编（Opus）或干脆不封音轨，`doctor` 会标出来。

---

## 快速上手

```bash
# 1. 看有哪些立绘
zse list

# 2. 看某个立绘的分组与素材（会直接告诉你当前预设码）
zse parts ankomon

# 3. 出一张图
zse render -c ankomon --set "眼睛=闭眼" --set "嘴巴=微笑" -o smile.png

# 4. 裁掉透明边、加白底、缩一半
zse render -c ankomon --set "眼睛=笑眯眯" --trim --pad 20 --bg "#ffffff" --scale 0.5 -o half.png

# 5. 把"嘴巴"分组里 20 个素材全渲一遍并拼成一张网格
zse sheet -c ankomon -l 嘴巴 --cols 5 --thumb 0.15 -o mouths.png

# 6. 批量
zse batch jobs.example.json --outdir ./小剧场

# 7. 让角色对着一段音频开口说话，出一张透明底 GIF
zse anim -c ankomon --audio 台词.wav -o 说话.gif

# 8. 出蓝底 MP4（离线编码，30 秒的音频几秒就完）
zse anim -c ankomon --audio 台词.wav --format mp4 --width 720 --fps 30 -o 说话.mp4
```

`zse list` 的输出长这样，第一列就是要传给 `-c` 的 id：

```
id                 名称            角色            画师
ankomon            安可萌             安可萌             坂本アヒル
kiritan            东北切蒲英         东北切蒲英          坂本アヒル
zun2.3             俊达萌             俊达萌             坂本アヒル
```

---

## 预设码互通（重点）

编辑器里导出的**预设码**可以直接喂给 CLI，反过来也行：

```bash
# 用 GUI 里复制出来的预设码还原同一张图
zse render --preset "ankomon|2.3,3.5,6.1,7.5,8.1,9.1,10.1,11.1,12.1" -o from-gui.png

# 渲染完把等效预设码打出来，方便贴回 GUI 继续微调
zse render -c ankomon --set "眼睛=闭眼" --print-preset -o x.png
```

实测：同一组勾选，`--set` 与 `--preset` 两种写法的输出**字节级一致**（MD5 相同），所以这套东西可以放心塞进流水线。

---

## 项目文件 `.zseproj`

编辑器里「朗读对口型 → 标题右侧「项目文件」→ 保存项目」存下来的 `.zseproj`，CLI 可以直接读：立绘、图层勾选、口型参数（灵敏度 / 平滑 / 浮动 / 眨眼）、区间样式、导出尺寸与帧率，全部按文件里的来，命令行出的画面和存盘时界面里看到的一致。

```bash
# 只给项目文件就够，立绘 id 从文件里读
zse anim --project 小剧场.zseproj --audio 台词.wav -o 说话.gif

# 静态图也一样，适合用来给项目生成一张缩略图 / 封面
zse render --project 小剧场.zseproj -o 封面.png
```

几条约定：

- 项目里记的是**设置**，音频默认只记文件名、大小、时长，不带字节。要连音频一起带走，请在界面里勾「连音频一起打包」；CLI 读到的带音频项目会忽略内嵌音频，仍按 `--audio` 走。
- 导出尺寸、帧率、背景色、导出类型（GIF / MP4，项目里记的是「手动录屏」就按实时录制走）和编码方式都按项目来；想让某几项用命令行覆盖（例如这次换个尺寸），照常给参数即可——次序是**命令行 > 项目 > CLI 默认值**。`zse anim --project a.zseproj` 不给 `--width / --fps` 时，输出的就是项目里存的那一档。
- `--char` 与项目里的立绘不一致会直接报错；项目里的立绘不在本机时也会拒绝（不会把它的勾选套到当前立绘上装成功）。
- `--project` 与 `--preset` / `--set` 混用时以项目为准，会提示一句。
- 文件格式是 UTF-8 JSON，`format` 为 `zundamon-sprite-editor-project`、`version` 目前是 `1`；版本比 CLI 新会提示升级，格式不对会直接拒绝。
- 批量任务文件里 `project` 可以写路径，也可以内联整份对象。

---

## 命令参考

| 命令 | 作用 |
|---|---|
| `zse list` | 列出全部立绘（静态解析 `decideView.js`，毫秒级） |
| `zse parts <id>` | 列出分组/素材、当前预设码、画布尺寸 |
| `zse info` | 读取立绘元信息：模式、勾选数、缺失素材、是否会全透明 |
| `zse preset` | 只输出等效预设码，或 `--decode` 纯解析预设码 |
| `zse render` | 渲染单张（可读 `.zseproj`） |
| `zse batch <file>` | 按任务文件批量出图（render / anim / bqb） |
| `zse sheet` | 遍历某个分组，拼成网格图 |
| `zse anim` | 用音频驱动口型，合成 GIF / MP4 / WebM，或导出 PNG 序列帧（可读 `.zseproj`） |
| `zse bqb` | 表情包合成：人物层 + 图片图层 + 字幕，输出 PNG |
| `zse doctor` | 体检依赖、浏览器、仓库结构、端口；`--json` 并按严重程度给退出码 |
| `zse serve` | 只起本地服务器，用浏览器手动打开编辑器 |
| `zse setup-browser` | 安装/更新 Chromium |

### render

```bash
zse render (-c <id> | --preset <码> | --project <文件>) [选项]
```

| 选项 | 说明 |
|---|---|
| `-c, --char <id>` | 立绘 id |
| `--preset <码>` | 预设码，自动从中解析人物 id |
| `--preset-file <文件>` | 从文件读预设码（`#` 开头的行会被忽略） |
| `--set "分组=素材"` | 点选素材，可重复；名称或 id 都认 |
| `--project <文件>` | 读 `.zseproj`：立绘、勾选、参数、导出设置全按项目来 |
| `--direct` | 直接置位、不模拟点击（更快，但跳过立绘联动钩子） |
| `-o, --out <文件>` | 输出路径，默认 `./<id>.png` |
| `--scale <倍率>` | 缩放，默认 1 |
| `--bg <颜色\|none>` | 铺底色，默认 `none`（透明） |
| `--trim` / `--pad <px>` | 裁掉透明边 / 裁完留白 |
| `--size <宽x高>` | 输出尺寸，等比缩放居中 |
| `--print-preset` | 把等效预设码打出来 |

**同名分组**用序号消歧：安可萌有两个「面部」，第 7 组才是脸颊——

```bash
zse render -c ankomon --set "面部#7=脸红" -o blush.png
```

名字写错时不会瞎猜，直接把可选项列给你：

```
✗ 分组「眼睛」里没有「闭眼眼」。可选：向上看1、向上看2、〇〇、笑眯眯、闭眼、温和、晕眩眼、><
```

### info / preset

不一定要出图。排查当前勾选、把预设码贴进流水线时用这两条：

```bash
# 只读元信息：画布、模式、分组数、勾选数、缺失素材、是否会全透明
zse info -c ankomon --json

# 纯解析预设码语法，不改页面勾选
zse preset --decode "ankomon|2.3,3.5,6.1"

# 按当前点选结果输出等效预设码
zse preset -c ankomon --set "眼睛=闭眼" --set "嘴巴=微笑"
```

`info` 的 `missing` 是本次页面加载失败的素材；`empty=true` 说明整张画布会是透明的，通常是分组名或素材名写错。

### batch

```json
{
  "outdir": "out",
  "defaults": { "scale": 1, "bg": "none" },
  "jobs": [
    { "type": "render", "char": "ankomon", "set": { "眼睛": "闭眼", "嘴巴": "微笑" }, "out": "微笑.png" },
    { "type": "render", "char": "kiritan", "sets": ["眼睛=闭眼", "嘴巴=微笑"], "trim": true, "pad": 24 },
    { "type": "anim", "char": "ankomon", "audio": "assets/台词.wav", "format": "gif", "fps": 20 },
    { "type": "bqb", "char": "ankomon", "subtitle": { "text": "晚安" }, "layers": [], "out": "表情包.png" }
  ]
}
```

- `type` 缺省为 `render`；可选 `render` / `anim` / `bqb`，三类任务复用同一个 Engine 会话；
- `defaults` 与每项合并，每项优先；`set` 是对象写法，`sets` 是字符串数组写法，二者等价；
- 单条结果会带 `cliVersion`、`generatedAt`、`params` 和实际输出路径；`manifest: true`（或全局 `--manifest`）会再写一份 `<输出文件>.manifest.json`；
- 单条失败不会中断整体，最后汇总 `完成 N/M`，有失败则退出码为 `2`；`--fail-fast` 可让第一条失败就中止。

### sheet

```bash
zse sheet -c ankomon -l 嘴巴 --cols 5 --thumb 0.15 [--items 1,3,5] [--label] [-o out.png]
```

`--items` 只取指定序号，`--label` 在每格右下角画序号（用纯数字，避免容器里中日文字体缺失变豆腐块）。

### anim

```bash
zse anim (-c <id> | --preset <码> | --project <文件>) --audio <文件> [选项]
```

编辑器里的「朗读对口型模式」是唯一能产出逐帧动画的地方，这条命令把它整个搬到命令行：

| 选项 | 说明 |
|---|---|
| `-c, --char <id>` | 立绘 id |
| `--preset <码>` | 预设码；其中的眼睛/腮红等静态层照用，嘴部由音频驱动 |
| `--set "分组=素材"` | 预选静态层，可重复（`--set "眼睛=笑眯眯"`） |
| `--project <文件>` | 读 `.zseproj`：立绘、勾选、口型参数、区间样式、导出设置全按项目来 |
| `--audio <文件>` | 必填，mp3 / wav / m4a / ogg |
| `--width <像素>` | GIF 宽度，默认 480（编辑器对 GIF 的上限就是 480） |
| `--fps <帧率>` | 默认 30，上限 60 |
| `--sensitivity <百分比>` | 口型灵敏度 20~200，默认 100，喊得响的音频可调低 |
| `--smooth <百分比>` | 口型平滑 0~100，默认 40，越大嘴动得越柔和 |
| `--bob` / `--no-bob` | 说话时整体上下浮动；不给就沿用编辑器当前设置 |
| `--bob-amp <百分比>` | 浮动幅度 0~100，默认 50 |
| `--bob-freq <数值>` | 浮动频率，10~60 对应 1.0~6.0Hz，默认 30 |
| `--blink` | 自动眨眼（BETA）：按随机间隔走「睁 → 半闭 → 闭 → 半闭 → 睁」，需要该立绘自带闭眼素材；**不给就是关**，和编辑器默认一致（用 `--project` 时改为沿用项目里的设定） |
| `--blink-speed <倍率>` | 眨眼速度 0.5~2.0，默认 1.0；间隔和合眼时长一起缩放，越快眨得越频繁 |
| `--ust <文件>` | 导入 `.ust` 乐谱，按音符的元音挑嘴型（BETA），比只看响度准；见下方「UST 乐谱对口型」 |
| `--ust-offset <毫秒>` | 乐谱与音频的手动偏移，正数=乐谱往后挪；不给就自动对齐（互相关估算） |
| `--format <gif\|mp4\|webm>` | 默认 `gif`；`mp4` 走离线编码，`webm` 仍走实时录制 |
| `--encoder <auto\|offline\|record>` | MP4 编码方式，默认 `auto`：先试离线编码，环境不支持才退回实时录制；`record` 是老的 `MediaRecorder` 实时录制，不先探测，长音频在低内存机器上更稳（与页面「编码方式」下拉同义） |
| `--bg <颜色\|none>` | MP4 背景色，默认 `#0000ff`（编辑器同款蓝底）；`none` = 透明底，但 MP4 不带 alpha，实际会填黑 |
| `--bitrate <比特/秒>` | MP4 视频码率，默认按 `宽×高×fps×0.1` 估 |
| `--no-audio` | 只出画面，不封音轨 |
| `--audio-bitrate <码率>` | 由 ffmpeg 补音轨时的 AAC 码率，默认 `128k` |
| `--frames-dir <目录>` | 额外导出 PNG 序列帧；离线、可复现，后续可用 ffmpeg 自行封装 |
| `-o, --out <文件>` | 默认 `./<id>.gif`；视频后缀会按实际 MIME 改成 `.mp4` 或 `.webm` |

### UST 乐谱对口型（BETA）

不传 `--ust` 时，口型只按响度判断「嘴张多大」，不分元音；传了 `.ust` 之后，
每个音符的歌词会被翻成韵腹（拼音/汉字/假名都认），再由元音直接指定嘴型素材，响度只用来决定开合同步。

```bash
# 乐谱和音频一起给：元音定嘴型，响度定开合，自动对齐时间轴
zse anim -c zun3.2 --audio 台词.wav --ust 台词.ust -o 说话.gif

# 手动纠正偏移（正数=乐谱往后挪）
zse anim -c zun3.2 --audio 台词.wav --ust 台词.ust --ust-offset 120 -o 说话.gif
```

- 嘴部对照表覆盖仓库内置的**全部 23 款立绘**；素材名里找不到对应元音时只跳过该项，不会报错。外部导入的 PSD 立绘没有对照表，传 `--ust` 会静默退回响度判断（`ust.vowels` 为空）。
- 歌词支持五十音（含拗音、外来语小字）、带声调的拼音（`hao3`）、尾横线延长音（`a-`）、`u:` / `ü`，以及 GB2312 常用汉字；多音字取常用读音。
- **只看第一轨**：多轨工程请先在 UTAU / OpenUtau 里合成一轨；第二轨之后的 `Tempo=` 不会参与第一轨的时长换算。
- 元音只会在**编辑器里勾选、真正参与口型**的嘴部素材里挑，取消勾选后对应元音直接跳过，不会动没勾的图。
- 导入失败（空谱、不是第一轨、文件坏了）会明确报错并清掉上一份乐谱，不会拿旧乐谱继续导出。
- `--json` 会带回 `ust: { notes, tempo, offsetMs, vowels, enabled }`，批量任务里同样可用 `ust` / `ust-offset` 两个键。

实测（Linux 桌面 Chromium，俊达萌，30s 音频，720×1098，30fps）：900 帧、868 KB、**编码 3.5s（约 8.5× 实时）**，
从启动浏览器到落盘 8.5s。老的实时录制方式同一份音频要等 30 秒以上，且掉帧会让视频短于音频。

**手机端（HBuilderX Android WebView / WebView2）还没有实测数据**，所以下面这张表留空待补：
编辑器里「推荐」标记只在检测到 `WebCodecs` 时才出现，帮助文案也不再承诺具体速度。

| 环境 | WebCodecs H.264 | 页面 AAC | 页面 Opus | 30s / 720p 编码耗时 | 备注 |
|---|---|---|---|---|---|
| Linux Chromium（作者机） | 支持 | 支持 | 支持 | 3.5s（约 8.5× 实时） | 已测 |
| Android WebView（HBuilderX） | 未测 | 未测 | 未测 | 未测 | 待补：系统版本 + WebView 版本 |
| WebView2（桌面端） | 未测 | 未测 | 未测 | 未测 | 待补：WebView2 版本 |

GIF 链路是纯离线的：`decodeAudioData` → 每 20ms 统计能量得到张嘴包络 → 按包络挑嘴部素材逐帧绘制 → 页面内置的 LZW 编码器拼 GIF89a。所以**不依赖实时播放**，同样参数每次输出一致。

眨眼是页面的 BETA 功能，CLI 这边只是把勾选框和速度滑条按同一条事件路径推一遍，所以行为与界面完全一致：

- 时刻表用固定种子的伪随机数生成，**同一段音频、同一个速度，任何时候重建都是同一串时刻**，这也是它可复现的原因；
- 立绘没有闭眼素材时页面会忽略眨眼，CLI 会打一条 `这个立绘没有闭眼素材，自动眨眼本次无效` 的警告，不报错；
- 批量任务之间不会互相串状态：不写 `blink` 就是关，不会沿用上一条任务的设置；
- JSON 输出和 `--manifest` 里带 `blink: {enabled, speed, hasEyeSwap, closedName, windows}`，`windows` 是这一版实际眨了几次。

```bash
zse anim -c zunzun --audio 台词.wav --blink --blink-speed 1.5 -o 眨眼.gif
```

三种输出的边界要提前知道：

- **GIF 自带透明背景**（调色板索引 255 为透明色），叠在任何底图上都不会有白边。
- **MP4 默认离线编码**：页面用 WebCodecs 逐帧编 H.264，不再等音频播完，帧数精确；
  - 页面没有 AAC 编码器时（Chromium 上游构建、部分 WebView），视频流已经是 H.264，
    装了 ffmpeg 的机器会**只做封装**（`-c:v copy` + `-c:a aac`），不重编码也不掉画质；
  - 既没有 ffmpeg、内核也编不了任何音轨，才会出无声 MP4，并在日志里说清楚。
- **WebM 仍是实时录制**：时长约等于音频长度；无头环境不支持 `MediaRecorder` 或 `canvas.captureStream` 时会报清晰错误，不会假装成功。
- **PNG 序列帧与 GIF 同源离线绘制**，适合批量后期封装：

  ```bash
  # ffmpeg 把序列帧封装成 MP4（帧率与 anim 的 --fps 保持一致）
  ffmpeg -framerate 20 -i out/frames/frame_%04d.png -movflags +faststart -pix_fmt yuv420p 说话.mp4
  ```

  需要透明视频时可先把序列帧压成 WebM/VP9，不要直接从透明 GIF 转 MP4。

### bqb

表情包模式把当前主画布作为人物层，再叠图片图层和字幕，最后截 `bqbCanvas`：

```bash
zse bqb -c ankomon --layers-file sticker.json -o sticker.png --manifest
```

`sticker.json` 的最小结构：

```json
{
  "bg": "#ffffff",
  "actor": { "size": 78, "x": 256, "y": 292, "rotation": 0, "flipX": false },
  "layers": [
    { "file": "assets/sticker.png", "name": "贴纸", "x": 384, "y": 128, "size": 36, "rotation": -8 }
  ],
  "subtitle": {
    "text": "这么晚还在写代码？",
    "color": "#FFFFFF",
    "strokeColor": "#000000",
    "strokeSize": 8,
    "fontSize": 46,
    "bottomMargin": 26
  }
}
```

图层数组顺序就是画布叠放顺序（自下而上）；图片既可以写 `file` 本地路径，也可以直接写 `dataUrl`。人物层和图层的 `x/y` 是 512×512 表情包画布上的坐标，`size` 是相对原图的百分比。CLI 不模拟拖拽，只按配置调用编辑器既有 `drawBqbResult()`。

---

## 环境变量

| 变量 | 作用 |
|---|---|
| `ZSE_ROOT` | 指定仓库根目录（等价于 `--root`） |
| `ZSE_DEBUG` | 出错时打印完整调用栈 |
| `PLAYWRIGHT_BROWSERS_PATH` | Chromium 存放路径 |
| `NO_COLOR` | 关掉 ANSI 颜色 |

**输出分流**：进度、警告这类日志走 **stderr**；`list` / `parts` / `doctor` 的表格和 `--json` 的 JSON 走 **stdout**。所以 `zse list | head`、`zse parts ankomon --json | jq` 都能正常工作，不会混进彩色日志。

**退出码**：`0` 成功；`1` 是运行硬错误、`doctor` 存在 bad 项、或渲染结果全透明；`2` 表示 `batch` 中有至少一条任务失败。`warn` 只提示，不会让 `doctor` 失败。

---

## 已知限制

编辑器界面本身支持简体中文 / English / 日本語，但 CLI 会把界面语言固定成简体中文再操作——
脚本里按中文标签找元素的逻辑不能被系统语言影响，所以别指望用 `--lang` 之类切英文界面来跑。

1. **表情包只做静态配置合成，不搬拖拽交互。** `zse bqb` 用配置里的坐标、缩放、旋转和字幕生成结果；编辑器里手动拖拽、图层选中态、缩略图面板这些 DOM 交互没有命令行对等物。
2. **MP4 依赖 WebCodecs，WebM 依赖实时媒体能力。** MP4 离线编码只需 `VideoEncoder`（Chromium 94+ 就有）；
   缺 WebCodecs 的老内核会自动退回 `MediaRecorder` 实时录制，两者都不行时再建议改用 GIF/序列帧。
   `--encoder offline` 只出 H.264 MP4，和 `--format webm` 同时给会直接报错；`--format webm` 会钉死容器，
   内核对 WebM 录制不支持时报错，不会给你一个改了后缀的 MP4。
3. **画师禁止二次配布的立绘无法渲染**（如 平鱼俊达萌 `zunFlatfish`、侧坐 `kiritanFlatfish`）：仓库里只有说明文字，图层要求使用者自己导入 PSD。CLI 会明确报错而不是给你一张空白图。
4. **依赖页面内部实现**。`render()` / `switchActor()` / `allRowLists` 这些是主项目的既有约定，作者若改签名或 DOM id，CLI 需要跟着改。所以出错信息里都带了"可用列表"，方便第一时间定位。
5. **串行渲染**。所有任务共享一个页面上下文（这是复用渲染管线、省掉每次冷启动的代价），所以 batch 不做并发；单张约 1.3–2s，1400×3300 的图约 5s 含启动。
6. **全透明保护**：如果渲染结果整张透明（素材全缺/分组写错），CLI 会报错并以退出码 `1` 结束，不会假装成功。

---

## 目录结构

```
cli/
├── bin/zse.mjs          # 入口：参数解析、子命令分发
├── lib/
│   ├── paths.mjs        # 定位仓库与编辑器入口
│   ├── catalog.mjs      # 静态解析角色表（addItem）
│   ├── log.mjs          # 日志（stderr）与结果输出（stdout）
│   ├── server.mjs       # 127.0.0.1 静态服务器（解 canvas 跨域）
│   └── engine.mjs       # 无头引擎：装载立绘/勾选/渲染/后处理/拼图/口型动画/表情包合成
├── jobs.example.json    # batch 示例
└── package.json
```

---

## 许可证

GPL-3.0-only，与主项目一致。详见仓库根目录 `LICENSE`。

```
Copyright (C) 2026  Zundamon Sprite Editor CLI contributors
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License version 3.
```