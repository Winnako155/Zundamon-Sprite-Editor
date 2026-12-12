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

## 命令参考

| 命令 | 作用 |
|---|---|
| `zse list` | 列出全部立绘（静态解析 `decideView.js`，毫秒级） |
| `zse parts <id>` | 列出分组/素材、当前预设码、画布尺寸 |
| `zse render` | 渲染单张 |
| `zse batch <file>` | 按任务文件批量渲染 |
| `zse sheet` | 遍历某个分组，拼成网格图 |
| `zse anim` | 用音频驱动口型，合成一段 GIF 动画 |
| `zse doctor` | 体检依赖、浏览器、仓库结构、端口 |
| `zse serve` | 只起本地服务器，用浏览器手动打开编辑器 |
| `zse setup-browser` | 安装/更新 Chromium |

### render

```bash
zse render (-c <id> | --preset <码>) [选项]
```

| 选项 | 说明 |
|---|---|
| `-c, --char <id>` | 立绘 id |
| `--preset <码>` | 预设码，自动从中解析人物 id |
| `--preset-file <文件>` | 从文件读预设码（`#` 开头的行会被忽略） |
| `--set "分组=素材"` | 点选素材，可重复；名称或 id 都认 |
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

### batch

```json
{
  "outdir": "out",
  "defaults": { "scale": 1, "bg": "none" },
  "jobs": [
    { "char": "ankomon", "set": { "眼睛": "闭眼", "嘴巴": "微笑" }, "out": "微笑.png" },
    { "char": "kiritan", "sets": ["眼睛=闭眼", "嘴巴=微笑"], "trim": true, "pad": 24 },
    { "preset": "ankomon|2.3,3.5,6.1", "out": "还原.png" },
    { "char": "zun2.3", "set": { "眼睛": "微笑" }, "size": "512x768" }
  ]
}
```

- `defaults` 与每项合并，每项优先；
- `set` 是对象写法，`sets` 是字符串数组写法，二者等价；
- 单条失败不会中断整体，最后汇总 `完成 N/M`，有失败则退出码为 `2`；
- `--fail-fast` 可让第一条失败就中止。

### sheet

```bash
zse sheet -c ankomon -l 嘴巴 --cols 5 --thumb 0.15 [--items 1,3,5] [--label] [-o out.png]
```

`--items` 只取指定序号，`--label` 在每格右下角画序号（用纯数字，避免容器里中日文字体缺失变豆腐块）。

### anim

```bash
zse anim (-c <id> | --preset <码>) --audio <文件> [选项]
```

编辑器里的「朗读对口型模式」是唯一能产出逐帧动画的地方，这条命令把它整个搬到命令行：

| 选项 | 说明 |
|---|---|
| `-c, --char <id>` | 立绘 id |
| `--preset <码>` | 预设码；其中的眼睛/腮红等静态层照用，嘴部由音频驱动 |
| `--set "分组=素材"` | 预选静态层，可重复（`--set "眼睛=笑眯眯"`） |
| `--audio <文件>` | 必填，mp3 / wav / m4a / ogg |
| `--width <像素>` | GIF 宽度，默认 480（编辑器对 GIF 的上限就是 480） |
| `--fps <帧率>` | 默认 30，上限 60 |
| `--sensitivity <百分比>` | 口型灵敏度 20~200，默认 100，喊得响的音频可调低 |
| `--smooth <百分比>` | 口型平滑 0~100，默认 40，越大嘴动得越柔和 |
| `--bob` / `--no-bob` | 说话时整体上下浮动；不给就沿用编辑器当前设置 |
| `--bob-amp <百分比>` | 浮动幅度 0~100，默认 50 |
| `--bob-freq <数值>` | 浮动频率，10~60 对应 1.0~6.0Hz，默认 30 |
| `-o, --out <文件>` | 默认 `./<id>.gif` |

实测（安可萌，3.4s 音频，360×792，20fps）：68 帧、2.4 MB、3.5s 出片，其中 GIF 编码占大部分时间。

链路是纯离线的：`decodeAudioData` → 每 20ms 统计能量得到张嘴包络 → 按包络挑嘴部素材逐帧绘制 → 页面内置的 LZW 编码器拼 GIF89a。所以**不依赖实时播放**，同样参数每次输出一致。

两处取舍值得提前知道：

- **只做 GIF，不做 MP4。** 编辑器的 MP4 出片走 `MediaRecorder` 实时录制（10 秒音频就要录 10 秒，还带蓝底、依赖扬声器通路），塞进批处理没有意义。要 MP4 就从 GIF 转：先铺底色再编，否则透明区会变成黑底。

  ```bash
  # 透明 → 白底（ImageMagick）
  convert 说话.gif -coalesce -background white -alpha remove -alpha off -loop 0 实底.gif
  # 再转 MP4
  ffmpeg -i 实底.gif -movflags +faststart 说话.mp4
  ```
- **GIF 自带透明背景**（调色板索引 255 为透明色），叠在任何底图上都不会有白边。

---

## 环境变量

| 变量 | 作用 |
|---|---|
| `ZSE_ROOT` | 指定仓库根目录（等价于 `--root`） |
| `ZSE_DEBUG` | 出错时打印完整调用栈 |
| `PLAYWRIGHT_BROWSERS_PATH` | Chromium 存放路径 |
| `NO_COLOR` | 关掉 ANSI 颜色 |

**输出分流**：进度、警告这类日志走 **stderr**；`list` / `parts` / `doctor` 的表格和 `--json` 的 JSON 走 **stdout**。所以 `zse list | head`、`zse parts ankomon --json | jq` 都能正常工作，不会混进彩色日志。

---

## 已知限制

1. **表情包模式（`bqb`）的排版不搬。** 它靠拖拽摆字、状态全在 DOM 上，命令行里没有对等物；需要表情包就直接 `render` 出图再自己拼。对口型模式（`lip`）已经支持，见上面的 `anim`。
2. **画师禁止二次配布的立绘无法渲染**（如 平鱼俊达萌 `zunFlatfish`、侧坐 `kiritanFlatfish`）：仓库里只有说明文字，图层要求使用者自己导入 PSD。CLI 会明确报错而不是给你一张空白图。
3. **依赖页面内部实现**。`render()` / `switchActor()` / `allRowLists` 这些是主项目的既有约定，作者若改签名或 DOM id，CLI 需要跟着改。所以出错信息里都带了"可用列表"，方便第一时间定位。
4. **串行渲染**。所有任务共享一个页面上下文（这是复用渲染管线、省掉每次冷启动的代价），所以 batch 不做并发；单张约 1.3–2s，1400×3300 的图约 5s 含启动。
5. **全透明保护**：如果渲染结果整张透明（素材全缺/分组写错），CLI 会报错并以退出码 `1` 结束，不会假装成功。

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
│   └── engine.mjs       # 无头引擎：装载立绘/勾选/渲染/后处理/拼图/口型动画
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