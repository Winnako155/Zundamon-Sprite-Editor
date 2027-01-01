# Windows 安装包（Inno Setup 7 / 6）

给桌面端 `desktop(wpf)/zunzunWebView2` 做安装包的脚本。产出单个 `ZundamonSpriteEditor-<版本>-setup.exe`，中英日三语向导，不需要管理员权限。

Inno Setup **7（推荐）或 6** 都能编：7 的 32 位版、64 位版都试过路径，脚本会自动找；安装包里固定是 32 位安装包（`SetupArchitecture=x86`，只在 7 下生效），这样换编译器不改产物行为。

## 文件

| 文件 | 作用 |
|---|---|
| `zunzun.iss` | Inno Setup 6 脚本本体，安装逻辑都在这 |
| `build-installer.ps1` | 一键：nuget restore → MSBuild 编译桌面端 → 读版本号 → ISCC 打包 |
| `redist/`（可选，需自建） | 放运行时安装包，见下 |

## 编译

需要三样东西：

1. **Inno Setup 7**（推荐，<https://jrsoftware.org/isdl.php>）或 6 — 装哪个版本、32 位还是 64 位版都行，`build-installer.ps1` 会按卸载登记信息和常见安装目录自己找 ISCC
2. **Visual Studio 或 Build Tools**（含 MSBuild；项目是 .NET Framework 4.7.2 + WPF）
3. **nuget.exe** 在 PATH 里。脚本找不到会自动下到 `installer\.tools\nuget.exe`

```powershell
# 完整流程
powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1

# 已经编译过，只重打安装包
powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1 -SkipBuild

# 指定版本 + 先清理
powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1 -Version 1.7.2 -Clean
```

产物落在仓库根的 `dist\`。

也可以完全手动：

```powershell
nuget restore "desktop(wpf)\zunzunWebView2.sln"
:: 这里必须写 AnyCPU（不带空格）：老式 csproj 里的条件是 'Release|AnyCPU'，
:: 传解决方案里显示的 "Any CPU" 匹配不上，MSBuild 会报 OutputPath 没设置
msbuild "desktop(wpf)\zunzunWebView2\zunzunWebView2.csproj" /p:Configuration=Release /p:Platform=AnyCPU
"C:\Program Files\Inno Setup 7\ISCC.exe" installer\zunzun.iss
```

> 手动跑 ISCC 时版本号取 `zunzun.iss` 里的默认值（`#define MyAppVersion`），要跟 `AssemblyInfo.cs` 对齐就自己改，或者加 `/DMyAppVersion=1.7.1`。

## 几处刻意的设计

**装到当前用户目录，不要管理员权限。** 界面跑在 WebView2 里，WebView2 的用户数据目录默认就建在 exe 旁边（`<安装目录>\zunzunWebView2.exe.WebView2\`），首次启动就要往里写缓存。装进 Program Files，普通用户对这个目录没有写权限，程序一启动就失败。所以安装位置默认是 `%LocalAppData%\Programs\ZundamonSpriteEditor`；向导里选到 Program Files 会弹一次警告说明后果，点「是」仍可继续装（不硬拦），点「否」回目录页重选。（正式版启动不做网页资源自更新：`App.xaml.cs` 里 `isDebugMode = false`，只有内测模式才会去替换 `<安装目录>\zunzun`。）

**中文界面不依赖编译器版本。** 简体中文语言文件在 Inno Setup 6.5 之前的官方包里没有，`installer/languages/ChineseSimplified.isl`（取自 Inno Setup 官方 issrc，文件头标了适用版本）随仓库带了一份：`build-installer.ps1` 优先用编译器自带的那份（版本一定匹配），没有才用仓库这份。仓库那份被删掉就跳过中文界面，不会让编译失败在 include 上。

**有一步许可协议。** 向导第二页（`wpLicense`）显示仓库根的 `LICENSE`（GPL-3.0 原文），必须选「我接受」才能继续，选「我不接受」直接退出。正文在编译时被压进安装包，不用在 `zunzun.iss` 旁边另放副本；同一份文件还会装成 `%安装目录%\LICENSE.txt`，符合 GPL-3.0 分发二进制时随附协议原文的要求。Inno Setup 只支持一个 `LicenseFile`、不随 `[Languages]` 切语言，所以中英日界面下显示的都是这份英文原文——协议文本本身不做翻译。静默安装（`/SILENT`、`/VERYSILENT`）不显示协议页，这是 Inno 的固定行为。

**向导有自己的图。** 左边那张大图（`WizardImageFile`）和右上角的小徽标（`WizardSmallImageFile`）都在 `installer/assets/` 下，浅色一套、深色一套。尺寸按 Inno 6.6+ 的显示区取（大图 202x386、小图 58x58 @100% DPI），这里按 2 倍出图（404x772 / 116x116），各 DPI 档位由安装程序自己缩，不会糊。

深色那套只在 Inno 6.6 以上生效：`WizardStyle=dynamic` 会跟着 Windows 的深浅色切换，切到深色时 `WizardImageFileDynamicDark` / `WizardSmallImageFileDynamicDark` 覆盖浅色图；6.6 之前的编译器没有这几个指令，用 `#if VER >= EncodeVer(6,6,0)` 兜住，退回 `WizardStyle=modern`。想换风格就改 `installer/assets/make-wizard-images.py`（Python + Pillow，只在生成图时用，编译安装包不需要）重跑一遍。

**欢迎页的文案是改过的。** 默认那句「欢迎使用…安装向导」没说清装到哪、要不要管理员、缺什么运行时，所以用 `CurPageChanged` 把 `WelcomeLabel1/2` 换成三种语言各一段说明（`[CustomMessages]` 里的 `WelcomeTitle` / `WelcomeDesc`）。静默安装不显示这一页。

注意 Inno 6 起欢迎页**默认是关的**（`DisableWelcomePage` 默认 `yes`），脚本里显式写了 `DisableWelcomePage=no`，不然上面那张大图和这段文案都不会出现。

**运行时检测。** 装之前检查两样：

- **WebView2 Runtime** — 查 `HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-...}`、32 位视图和 `HKCU` 三处的 `pv`
- **.NET Framework 4.7.2+** — 查 `NDP\v4\Full` 的 `Release` 是否 ≥ 461808

缺了就先弹窗说明；如果 `redist/` 里带了安装包，会在装完后静默装上再启动程序，没带就提示用户自己去下载（问「仍然继续吗」，不硬拦，方便离线机器先装主程序）。

**卸载时会清掉更新过的网页资源。** 自更新换进来的文件不在安装记录里，所以 `[UninstallDelete]` 显式删 `{app}\zunzun` 与 `{app}\zunzun_new`。

## 可选：内置运行时安装包

想让安装包在完全离线的机器上也能装好，把这两个文件放进 `installer/redist/`：

| 文件 | 来源 |
|---|---|
| `MicrosoftEdgeWebview2Setup.exe` | <https://go.microsoft.com/fwlink/p/?LinkId=2124703>（Evergreen 引导器，约 2 MB） |
| `NDP472-KB4054530-x86-x64-AllOS-ENU.exe` | 微软 .NET Framework 4.7.2 离线安装包，约 60 MB |

两个都是可选的，缺了照样能编译（`[Files]` 用了 `skipifsourcedoesntexist`）。带上会让安装包大 60 MB 左右。

## 已知限制

- 脚本在 Linux 上写的。**已实测**：wine 10 + Inno Setup 7.1.1 能编出可用安装包（约 40 s / 101 MB），静默安装、卸载都跑通（装 1802 个文件、卸完 0 残留、HKCU 卸载登记正确）。**没实测的**：交互向导（三语界面、协议页勾选、选到 Program Files 的警告弹窗与继续装）、`redist/` 带运行时的分支、装完程序能不能正常启动——wine 里没有 .NET Framework，桌面端跑不起来，这几项要在真 Windows 上看一眼。
- 三语界面对应的 `ChineseSimplified.isl` / `Japanese.isl` 是 Inno Setup 官方自带的语言文件（6、7 都带）；如果你的编译器里没有（老版本、精简版），删掉 `[Languages]` 里那一行即可，其余不受影响。
- 安装包只处理**程序本体**：`zunzun` 网页资源的后续更新靠程序自己的自更新，不通过安装包。
- 没有签名。Windows SmartScreen 会拦一下「未知发布者」，要消掉得买代码签名证书。
