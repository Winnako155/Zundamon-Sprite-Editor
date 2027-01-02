# Linux 轻量本地包（tar.gz，装完就能用）

Linux 上没有 WebView2，`desktop(wpf)` 那套原生端编译不出来，所以这里**不做原生移植，也不套 Electron / Tauri**：把仓库里同一份静态页（`android(HbuilderX)/index.html`）装进用户目录，配一个启动器（本地 http 服务 + Chromium `--app` 独立窗口）和一个菜单项。运行时依赖只有 `python3` 和一个 Chromium 系浏览器。

仓库里只放脚本，**二进制与素材不进仓库**：图标直接复用仓库里已有的 `assets/app-icon.png`，发版时 `build-tarball.sh` 把「官方发行包里的网页」和「这里的脚本」拼成 `zundamon-sprite-editor-<版本>-linux-x64.tar.gz`（发行包里会带一份图标，安装时优先用包内那份）。

目录上和 Windows 安装包并列：Windows 那套在 `installer/` 根下（`build-installer.ps1` + `zunzun.iss`，Inno Setup），Linux 在本目录 `installer/linux`。两边都是「脚本进仓库、发行包由 CI 拼」，只是 Linux 这边不需要编译器，脚本本身就是发行物的一部分。

## 装完是什么样

全部在用户目录，不写 `/usr`，不需要 root：

```
~/.local/share/zundamon-sprite-editor/
├── web/                  ← 静态页与素材（index.html 在这一层，约 130 MB / 1600+ PNG）
├── uninstall.sh          ← 卸载脚本，装的时候就带一份
├── .install-manifest     ← 装过哪些路径，卸载按这个删
└── profile/              ← --app 窗口的浏览器配置（首次启动时生成，卸载默认保留）

~/.local/bin/zundamon-sprite-editor            ← 启动器
~/.local/share/applications/zundamon-sprite-editor.desktop
~/.local/share/icons/hicolor/512x512/apps/zundamon-sprite-editor.png
```

## 用法

```bash
# 解开发行包
tar -xzf zundamon-sprite-editor-1.7.1-linux-x64.tar.gz
cd zundamon-sprite-editor-1.7.1

./install.sh                  # 装（就地装：用同目录的 web/）
./install.sh --check          # 只做环境检查：python3、浏览器、xdg-open
./install.sh --launch         # 装完直接开一次
./uninstall.sh                # 卸（装完后 ~/.local/share/zundamon-sprite-editor/uninstall.sh 也行）
./uninstall.sh --purge        # 连 profile/ 一起删
./uninstall.sh --dry-run      # 只列出会删什么
```

常用选项：

| 选项 | 说明 |
|---|---|
| `--from <路径>` | 网页资源来源：含 `index.html` 的目录、官方 `.zip`、`.tar.gz`；不写时按 `./web`、`../web`、`../../android(HbuilderX)` 找 |
| `--prefix <目录>` | 安装目录，默认 `~/.local/share/zundamon-sprite-editor` |
| `--bin-dir` / `--app-dir` | 启动器与 `.desktop` 的落点，默认 `~/.local/bin`、`~/.local/share/applications` |
| `--no-desktop` | 只装启动器，不装菜单项（无桌面环境的机器用这个） |
| `--force` | 目标目录非空、又不是本脚本装的，确认后覆盖 |
| `--icon <png>` | 覆盖图标 |

在仓库里直接开发也能装，不用先打包：

```bash
installer/linux/install.sh --from "android(HbuilderX)"
```

### 和已装的旧版并存

默认装到 `~/.local/share/zundamon-sprite-editor`、启动器叫 `zundamon-sprite-editor`，直接装第二份会把旧版盖掉。想留两份（比如试 beta 功能）就换标识：

```bash
./install.sh --id zundamon-sprite-editor-ust \
             --title "俊达萌立绘编辑器（UST BETA）"
```

`--id` 会同时改掉默认安装目录、启动器文件名、菜单项文件名、图标文件名和窗口类名，所以两份互不干扰：

| | 默认 | `--id zundamon-sprite-editor-ust` |
|---|---|---|
| 安装目录 | `~/.local/share/zundamon-sprite-editor` | `~/.local/share/zundamon-sprite-editor-ust` |
| 启动器 | `~/.local/bin/zundamon-sprite-editor` | `~/.local/bin/zundamon-sprite-editor-ust` |
| 菜单项 | `zundamon-sprite-editor.desktop` | `zundamon-sprite-editor-ust.desktop` |
| 图标 | `…/apps/zundamon-sprite-editor.png` | `…/apps/zundamon-sprite-editor-ust.png` |

浏览器配置目录各自在安装目录的 `profile/` 下，两个窗口的 `localStorage`（设置、主题、上次用的立绘）也互相独立。端口在 `8752~8760` 里各挑各的空闲端口，同开两个窗口不冲突。

卸载对应那一份时也带上同一个标识：

```bash
~/.local/share/zundamon-sprite-editor-ust/uninstall.sh --id zundamon-sprite-editor-ust
```

## 启动器做了什么

1. 在 `127.0.0.1` 的 `8752~8760` 里挑第一个空闲端口起一个只监听本机的 `python3 -m http.server`（端口由 python 自己 bind 决定，不会和别的进程抢，日志关掉）；
2. 依次找 `chromium` / `chromium-browser` / `google-chrome` / `brave-browser` / `microsoft-edge` / `vivaldi`，用 `--app=<url> --class=ZundamonSpriteEditor --user-data-dir=<profile>/` 打开独立窗口：无地址栏、独立配置目录、不碰用户日常浏览器的书签与登录态；
3. 找不到 Chromium 系浏览器时退回 `xdg-open` + 默认浏览器（服务保持运行，地址打在终端里）；
4. 窗口关掉后 `trap` 收尾，把本地服务一起停掉，不留后台进程。

调试用两个开关：`ZSE_BROWSER=/path/to/chrome` 指定浏览器，`--print-url` 只起服务并打印地址。

为什么必须起 http：`file://` 下浏览器会拦画布导出（README「本地运行」那节也是这个原因），静态页必须从 http 走。

## 打包（发版用）

```bash
# 官方发行包里的网页 + 这里的脚本 → dist/zundamon-sprite-editor-1.7.1-linux-x64.tar.gz
installer/linux/build-tarball.sh --src Win.zun1.7.1.zip --version 1.7.1

# 打完立刻解出来装一遍、跑启动器自检、再卸掉（CI 里就用这个）
installer/linux/build-tarball.sh --src Win.zun1.7.1.zip --version 1.7.1 --self-test
```

`--src` 也接受已经解开的目录（例如仓库里的 `android(HbuilderX)`），`--out` 指定输出目录（默认仓库根的 `dist/`）。

## 实测与边界

已在 Debian 13 / x86_64 / GNOME + Wayland 上验过：安装、菜单项、`--app` 窗口、角色切换、立绘编辑、导出透明底 PNG、表情包导出、断网使用、卸载全部正常。

没验到 / 已知边界，先写在这儿：

- **朗读模式的 TTS 走浏览器 `SpeechSynthesis`**，Chromium 上一般有声音；退回 Firefox 时可能没有，这一条要在真机上按发行版再确认；
- **Wayland 下 `--app` 窗口的图标**取决于桌面环境对 `StartupWMClass` 的匹配，个别环境会显示成浏览器图标；
- 打包体积：来源是仓库里的 `android(HbuilderX)` 时实测 **71 MB**、7.7 秒出包；来源换成官方发行 zip（素材更全）时约 **108 MB**。素材是 PNG，基本压不动，解压后约 130 MB；
- 启动器需要 `python3`（含标准库 `http.server`），精简系统可能缺，`--check` 会提前说清楚；
- AppImage / `.deb` / Flatpak 这次都不做，需要自带浏览器的单文件版本时再说（体积会到 300 MB 量级）。
