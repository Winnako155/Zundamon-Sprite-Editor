<div align="center">

<img src="assets/app-icon.png" width="96" alt="俊达萌立绘编辑器图标">

# 俊达萌立绘编辑器

**Zundamon Sprite Editor · 一个更直观的俊达萌立绘编辑工具的说~**

[![Release](https://img.shields.io/github/v/release/Winnako155/Zundamon-Sprite-Editor?color=139E4B&label=release)](https://github.com/Winnako155/Zundamon-Sprite-Editor/releases) 
[![License](https://img.shields.io/github/license/Winnako155/Zundamon-Sprite-Editor?color=139E4B)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Android%20%7C%20Web-139E4B)
![Version](https://img.shields.io/badge/version-v1.7.1-4CAF50)

[下载](#下载与安装) · [功能](#功能一览) · [截图](#界面预览) · [使用](#快速上手) · [本地运行](#本地运行) · [外部立绘](#外部立绘需自行导入)

</div>

---


小工具本质是浏览器套壳捏。内置 19 款立绘素材，支持 **完整立绘编辑**、**表情包制作**、**朗读对口型** 三种模式；桌面端（Windows / WebView2）与 Android 端共用同一套界面，也可以直接在浏览器里使用网页版。

> 使用和编辑立绘请遵循各画师的「官方规章」。

![编辑器界面](docs/images/editor.png)

## 功能一览

- **图层化立绘编辑**：切换表情、瞳孔、眉毛、服装、手臂等图层，自由组合角色状态，支持多选叠加。
- **23 款立绘可选**：19 款内置素材 + 4 款需自行导入 PSD 的外部立绘，支持按人物 / 画师分组排列。
- **自动适配人物图层**：一键套用各立绘自带的图层联动逻辑（例如换表情时自动切换瞳孔与眼眶）。
- **表情包模式**：在立绘上叠加图片图层与文本图层，可调大小、位置、旋转、翻转、透明度、背景色，一键导出 PNG。
- **朗读对口型**：导入朗读音频，自动分析音量与音高驱动嘴部图层，支持关键帧区间裁切、口型灵敏度 / 平滑、说话浮动，导出透明 GIF 或蓝底 MP4；MP4 可在「编码方式」里选自动 / 离线编码 / 实时录制——低内存机器直接选实时录制，不先探测 WebCodecs，边播边录、不吃内存（CLI 对应 `--encoder record`）。
- **自动眨眼（BETA）**：朗读模式下按随机间隔自动眨眼，用立绘自带的闭眼素材走「睁眼 → 半闭 → 闭眼 → 半闭 → 睁眼」过渡，可开关、可调速，导出的 GIF / MP4 一样会眨。
- **UST 乐谱对口型（BETA）**：除按响度判断「嘴张多大」外，也可以导入 `.ust` 乐谱，按每个音符的元音直接指定嘴型素材（歌词支持五十音 / 拼音 / 汉字），时间轴自动与音频对齐、可手动微调偏移；勾选框随时关掉就退回响度判断。嘴部对照表覆盖仓库内置的全部 23 款立绘（含 JJ 式、平鱼、向日葵、结月缘、琴叶姐妹等）；素材没有对应口型时按开口高度排，偶尔对不上的元音只跳过那一项，不影响其它元音。只看第一轨，元音只在勾选的口型素材里挑，导入失败会清掉旧乐谱并给出原因；CLI 用 `--ust` / `--ust-offset`。
- **预设码分享**：把当前立绘与图层组合压缩成一段短码，复制分享给他人，导入即可还原。
- **项目文件 `*.zseproj`**：当前立绘、图层组合、朗读参数与区间样式、导出设置一起存成一个文件，下次打开直接还原；还可以顺手把音频一起打包进去。同一个格式既是网页端的手动存档，也是自动保存（存本机；自动保存默认关，在朗读对口型标题右侧的「项目文件」面板里打开，之后重新打开会问一次要不要恢复，取消过就不再打扰）的内容。CLI 也认这份文件：`zse anim --project 项目.zseproj --audio 台词.wav`，命令行出的画面与界面里存的时候一模一样。
- **外部立绘导入**：对禁止二次配布的画师素材，提供下载引导 + PSD 导入校验，导入结果仅保存在本机，可卸载的说。
- **自定义立绘打包 `*.zsepsd`**：在「立绘管理」里把调好的自定义立绘（图层图 + 分组/偏移/缩放/翻转/闭眼与嘴眼标记等本机配置）存成单个 `.zsepsd` 文件，分享给他人后直接导入即可，无需再经过 PSD 解析；导入时留存的原始 PSD 工程文件作为可选 `psd` 字段随包内嵌（base64），未留存源文件的记录只带图层图，素材版权（含原始 PSD 能否二次配布）仍遵循各画师的官方规章。
- **远程立绘导入（双源）**：「立绘管理」里点「从远程导入」即可拉取公开素材仓的清单和 `.zsepsd` 打包，下载后走与本地打包文件相同的登记通道；清单带 `sha256` 时下载后做哈希校验，不一致则拒绝导入。远程源 Gitee 优先，拉不通（超时 / 404 / 限流 / 解析失败）自动回退 GitHub。素材仓与代码仓分开存放——`.zsepsd` 内嵌图层图属素材，不随 GPL 代码仓分发；素材版权仍遵循各画师官方规章。
- **深色模式**：跟随系统 / 浅色 / 深色三态切换（顶栏主题下拉），配色跟着当前人物主题色走，选择记在本机；浅色外观与原来完全一致。深色下这些位图素材会换成暗色版：预览区占位图、模式选择弹窗的三张配图、标签页图标；Windows 端窗口/任务栏图标在系统为深色时也会换成暗色那枚。以上派生素材由 `assets/make-dark-assets.py` 从浅色素材生成，改了源图可重跑。
- **全平台一致**：Windows 桌面端、Android 端、浏览器网页版
- **界面多语言**：简体中文 / English / 日本語。首次打开按系统语言自动选择——繁体中文等中文变体回退简体中文，其它不认识的语言回退英文；顶栏的「中文 / EN / 日」按钮可以随时手动切换。
其他特性也可自行探索的说

## 界面预览

| 立绘款式（23 款可选） | 表情包模式 |
| :---: | :---: |
| ![立绘款式](docs/images/sprites.png) | ![表情包模式](docs/images/emoji-mode.png) |

| 朗读对口型 | 导出与预设码 |
| :---: | :---: |
| ![朗读对口型](docs/images/lipsync-mode.png) | ![导出](docs/images/export.png) |

<div align="center">
<img src="docs/images/mobile.png" width="300" alt="手机端界面">
<br>
<sub>手机端竖屏布局</sub>
</div>

## 下载与安装

| 渠道 | 说明 |
| --- | --- |
| [GitHub Releases](https://github.com/Winnako155/Zundamon-Sprite-Editor/releases) | 官方发布页，版本最新 |
| [Gitee Releases](https://gitee.com/winnako/Zundamon-Sprite-Editor/releases) | 国内代码托管站，下载速度较快 |
| [蓝奏云盘](https://wwazp.lanzouw.com/b00ybc45eh) | 国内直链，提取码：`zunzun` |
| [网页版体验](https://37lpuznh4evuafc9p0w.traesite.cn/zunzun/index.html) | 免安装，浏览器直接打开 |

> 蓝奏云手机端如果提示需要会员，可以在浏览器里切换成「电脑模式」再打开下载页；如果下载页打不开，把链接里的 `lanzouw` 换成 `lanzoul` 或 `lanzou` 再试一次。
> 123狗屎杀猪盘我以后不在上面更新了。
> 

## 注意有些外部立绘需自行导入：

有些画师禁止二次配布，这类立绘不会随软件内置，只登记图层结构、默认选中和联动逻辑。
选中该立绘后按弹窗提示自行下载 PSD，解压后导入其中的 PSD 文件即可；导入结果只保存在本机，可以在「立绘管理」里随时卸载。

| 立绘 | 画师 | 需要的 PSD |
| --- | --- | --- |
| JJ式俊达萌 | じょぶじゅん。（[niconico 静画主页](https://seiga.nicovideo.jp/user/illust/15756073)） | `JJ式_ずんだもん立ち絵_ver1.2.zip` 里的 `ずんだもん立ち絵Ver_1.2.psd` |
| JJ式东北切蒲英 | じょぶじゅん。（[niconico 静画主页](https://seiga.nicovideo.jp/user/illust/15756073)） | `JJ式_東北きりたん立ち絵_ver1.5_修正.zip` 里的 `きりたん立ち絵Ver1.5_修正.psd` |
| 平鱼俊达萌 / 平鱼切蒲英侧坐 | 平鱼 | 见软件内提示 |

如果二配布规约或素材版本有更新，欢迎告知版本号，以便同步校验值的说。



## 高级一些的内容:本地运行

核心应用位于 `android(HbuilderX)/index.html`，是一个纯静态页面。由于浏览器的安全限制，直接双击 `file://` 打开时画布导出会被拦截，建议用任意静态服务器访问：

```bash
# 在仓库根目录执行任意一种即可
python -m http.server 8000 --directory "android(HbuilderX)"
npx serve "android(HbuilderX)"
```

然后打开 <http://localhost:8000/>。

### 构建各端

| 端 | 构建方式 |
| --- | --- |
| Android | 用 HBuilderX 导入 `android(HbuilderX)` 项目（5+ App），云打包或离线打包；原生整屏录制插件见 [`native/ZundaScreenRecorder/README.md`](native/ZundaScreenRecorder/README.md) |
| Windows 桌面端 | 用 Visual Studio 打开 `desktop(wpf)/zunzunWebView2.sln` 构建（WPF + WebView2 外壳） |
| 官网 | `index.html` 与 `intro.html` 为纯静态页面，可直接托管 |


下面都是AI写的归纳的。
## 开发者看的：目录结构

```text
.
├─ android(HbuilderX)/          # Android 端与核心网页应用（index.html 为入口）
│  ├─ res/                      # 立绘素材与图层结构脚本
│  └─ *.js / *.css              # 编辑器逻辑与样式（zseProj.js 为项目文件读写）
├─ desktop(wpf)/                # Windows 桌面端（WPF + WebView2 外壳）
├─ native/ZundaScreenRecorder/  # Android 原生整屏录制插件（离线打包用 AAR）
├─ assets/                      # 站点图标等静态资源
├─ docs/images/                 # README 截图
├─ index.html / intro.html      # 官网首页与简介页（纯静态）
└─ LICENSE                      # GPL v3
```

## 素材授权与致谢

- 本项目以 **GPL v3** 协议开源，代码可自由使用、修改与分发。
- 立绘素材版权归各画师所有，使用与再配布请遵守画师的官方规章；本项目对禁止二次配布的素材只提供导入入口，不随仓库分发。
- 感谢 **坂本アヒル**、**Akihiyo**、**じょぶじゅん。**、**平鱼**、**すころう**、**とらっかぁ**、**のや** 等画师提供的立绘素材。如果有任何立绘争议，请立刻联系我我会马上删除的！

## 反馈与贡献

- 问题反馈与功能建议：[GitHub Issues](https://github.com/Winnako155/Zundamon-Sprite-Editor/issues)
- 立绘请愿：[问卷链接](https://wj.qq.com/s2/28078491/ruwi/)
- 作者 B 站主页：[点击访问](https://space.bilibili.com/696501979)

最后感谢大家支持的说~

欢迎提交 Issue 或 Pull Request，一起把这个小工具做得更好。

## License

[GNU General Public License v3.0](LICENSE)
