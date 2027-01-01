; ============================================================================
;  俊达萌立绘编辑器（桌面端 zunzunWebView2）Windows 安装包
;  Inno Setup 脚本，6 和 7 都能编（7 的 32 位 / 64 位版本都行）
;
;  编译（在 Windows 上）：
;    "C:\Program Files\Inno Setup 7\ISCC.exe" installer\zunzun.iss
;  或直接跑 installer\build-installer.ps1（会先 msbuild 编译桌面端，再调 ISCC）
;
;  关于安装位置：桌面端用 WebView2 承载界面，WebView2 的用户数据目录默认落在
;  exe 旁边（<安装目录>\zunzunWebView2.exe.WebView2\），首次启动就要在那里建缓存。
;  装进 Program Files 的话，普通用户对这个目录没有写权限，程序一启动就会失败。
;  所以这里默认装到当前用户目录（%LocalAppData%\Programs），并且不允许改成
;  Program Files。（正式版启动流程不做网页资源自更新，见 App.xaml.cs 的
;  isDebugMode；会把资源写回安装目录的只有内测模式，那条路不对外发布。）
; ============================================================================

#define MyAppName "俊达萌立绘编辑器"
#define MyAppNameEn "Zundamon Sprite Editor"
#define MyAppPublisher "Winnako155"
#define MyAppURL "https://github.com/Winnako155/Zundamon-Sprite-Editor"
#define MyAppExeName "zunzunWebView2.exe"

; 许可协议：仓库根的 LICENSE（GPL-3.0 原文）。安装向导第二页就是这个协议页，
; 必须勾「我接受」才能继续。Inno Setup 只支持一个 LicenseFile、不随 [Languages]
; 切语言，所以中英日哪个界面显示的都是这份英文原文；译文不放进来，避免改动协议文本。
#define MyLicenseFile "..\LICENSE"

; 版本号默认取桌面端 AssemblyInfo.cs 里的 AssemblyVersion，可由 build-installer.ps1
; 用 /DMyAppVersion=x.y.z 覆盖（Build 脚本会自动读，不用手改这里）
#ifndef MyAppVersion
  #define MyAppVersion "1.7.1"
#endif

; 桌面端 Release 输出目录（相对脚本所在目录）
#ifndef MySourceDir
  #define MySourceDir "..\desktop(wpf)\zunzunWebView2\bin\Release"
#endif

; 可选：把两个运行时安装包放到 installer\redist\ 下，装包就会在缺运行时时静默装
;   1) MicrosoftEdgeWebview2Setup.exe —— WebView2 Evergreen 引导器（约 2 MB）
;   2) NDP472-KB4054530-x86-x64-AllOS-ENU.exe —— .NET Framework 4.7.2 离线安装包（约 60 MB）
; 找不到这两个文件时脚本照样能编译，只是改成提示用户自己去下载。
#define WebView2SetupName "MicrosoftEdgeWebview2Setup.exe"
#define DotNetSetupName "NDP472-KB4054530-x86-x64-AllOS-ENU.exe"

; 有没有带 redist 只能在编译期判断：[Files] 是把这两个文件「编进 setup.exe」，
; 装的时候才解到 {tmp}，所以运行期 {src}\redist 是空的，靠它判断永远得到「没带」。
; ISPP 的 FileExists 在编译时就看得到 redist 目录，用 #if 直接决定 [Code] 里写哪一句
; （不能把 FileExists 的结果当值吐进 Pascal：它吐出来的是 0/1，`Result := (0) or ...`
;  在 Pascal Script 里类型不对，编译期就报 Syntax error）

[Setup]
; AppId 一旦发布就不要再改，否则新版本会被当成另一个软件重复安装
; Inno Setup 7 引入了 SetupArchitecture：设成 x64 会产出 64 位安装包并连带把
; ArchitecturesInstallIn64BitMode 默认成 x64compatible。这里显式钉成 32 位，
; 这样用 6 还是 7、用哪个版本来编，产出的安装包行为都一样
; （程序本体是 AnyCPU 的 .NET Framework，两种安装模式下都能跑）
#if VER >= EncodeVer(7,0,0)
SetupArchitecture=x86
#endif
AppId={{4F0720FD-0592-4E68-AE33-FC3A1F1461F0}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppNameEn} Setup
VersionInfoProductName={#MyAppNameEn}
DefaultDirName={localappdata}\Programs\ZundamonSpriteEditor
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
; Inno 6 起欢迎页默认是关掉的（DisableWelcomePage 默认 yes）。这里显式打开，
; 一是有地方放那张大图，二是能在 [Code] 里把「装到哪 / 要不要管理员 / 缺什么运行时」先说清楚
DisableWelcomePage=no
; 许可协议页（wpLicense）：正文在编译时被压进安装包，运行时不需要旁边带 LICENSE；
; 用户必须选「我接受」才能继续，选「我不接受」向导直接退出。
; 静默安装（/SILENT、/VERYSILENT）不显示协议页，这是 Inno 的固定行为。
LicenseFile={#MyLicenseFile}
; 界面上「接受/不接受」这段标签本身由 ISL 语言文件翻译，跟上面三种语言一致
; 装到用户目录 + 不需要管理员，跟上面说的自更新写权限是配套的
PrivilegesRequired=lowest
; WebView2 运行时与 .NET Framework 4.7.2 都要求 Win7 SP1 以上
MinVersion=6.1sp1
OutputDir=..\dist
OutputBaseFilename=ZundamonSpriteEditor-{#MyAppVersion}-setup
; 安装包自己的图标（exe 图标、任务栏、控制面板里的卸载项都用它）
SetupIconFile=..\desktop(wpf)\zunzunWebView2\ico_256x256.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
; ---- 向导外观 ----
; 左边那张大图：显示区按 Inno 6.6+ 是 202x386（100% DPI），这里给 404x772 的 2 倍图，
; 各 DPI 由安装程序自己缩，不会糊。图片和脚本一起放在 installer\assets\ 下，
; 想换风格就改 make-wizard-images.py 重跑一遍。
WizardImageFile=assets\wizard-light.png
WizardSmallImageFile=assets\wizard-small-light.png
#if VER >= EncodeVer(6,6,0)
; Inno 6.6 起支持深色模式：WizardStyle=dynamic 跟着 Windows 的深浅色走，
; 系统在深色模式下时，下面两张 DynamicDark 会盖掉上面那两张。
; 6.6 之前的版本没有这两个指令，所以用条件编译兜住，老版本退回 modern。
WizardStyle=dynamic
WizardImageFileDynamicDark=assets\wizard-dark.png
WizardSmallImageFileDynamicDark=assets\wizard-small-dark.png
#else
WizardStyle=modern
#endif
CloseApplications=yes
RestartApplications=no
AllowNoIcons=yes
SetupLogging=yes
; 卸载时把用户改过的配置留着，只清程序自身
UsePreviousAppDir=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
; 简体中文：优先用仓库自带的 installer\languages\ChineseSimplified.isl（取自 Inno Setup
; 官方 issrc，文件头标了适用版本）。Inno Setup 6.5 之前的官方包不带中文语言文件，
; 所以以前用 CI 的 Inno 6 编译时中文向导根本没进过包；自带一份之后 6 / 7 都能编出来。
; 文件被删掉时退回编译器自带的那份；两处都没有、或 build-installer.ps1 传了 /DMyNoZhcn，
; 就整体跳过中文界面（英文/日文照常），而不是让编译失败在 include 上。
; 注意这里用 #ifndef 判断"符号有没有定义"：命令行 /D 传进来的值是字符串，
; 写成 #if MyNoZhcn == 0 会报 "Operator not applicable to this operand type"。
; build-installer.ps1 会把选好的语言文件路径用 /DMyZhcnIsl 传进来（编译器自带的那份
; 版本一定对得上，优先用它；老版 Inno 没有才用仓库自带的）。手动跑 ISCC 没传这个
; 定义时，默认用仓库自带的那份。
#ifndef MyNoZhcn
#ifdef MyZhcnIsl
Name: "zhcn"; MessagesFile: "{#MyZhcnIsl}"
#else
Name: "zhcn"; MessagesFile: "languages\ChineseSimplified.isl"
#endif
#endif
Name: "ja"; MessagesFile: "compiler:Languages\Japanese.isl"

[CustomMessages]
; 三语文案。中文整段用 #ifndef 包着：编译器里没有 ChineseSimplified.isl 时一起跳过

; ---- 英文 ----
en.LaunchApp=Launch {#MyAppNameEn}
en.InstallWebView2=Microsoft Edge WebView2 Runtime (required by the app)
en.InstallDotNet=.NET Framework 4.7.2 (required by the app)
en.MissingRuntime=WebView2 Runtime is not installed on this machine.%n%nThe installer did not find a bundled copy, so it cannot install it for you. After finishing, please install "Microsoft Edge WebView2 Runtime" from Microsoft's download page, otherwise the app will not start.%n%nContinue anyway?
en.MissingDotNet=.NET Framework 4.7.2 or newer was not found.%n%nThe app needs it. No bundled installer was found either, so please install it manually and run this setup again.%n%nContinue anyway?
en.ProgramFilesWarn=The app hosts its UI in WebView2, and WebView2 creates its user data folder next to the executable on first start. A normal user cannot write there under Program Files, so the app would fail to launch. Please keep the default folder under your user directory.
en.WelcomeTitle=Welcome to the {#MyAppNameEn} Setup Wizard
en.WelcomeDesc=Version {#MyAppVersion}. This installs {#MyAppNameEn} into your own user folder, so no administrator rights are needed. The app runs on WebView2 Runtime and .NET Framework 4.7.2 or newer.%n%nClick Next to continue.

; ---- 日文 ----
ja.LaunchApp=起動する
ja.InstallWebView2=Microsoft Edge WebView2 ランタイム（必須）
ja.InstallDotNet=.NET Framework 4.7.2（必須）
ja.MissingRuntime=この PC には WebView2 ランタイムが入っていません。%n%n同梱のインストーラーも見つからないため、こちらでは導入できません。インストール完了後、Microsoft の配布ページから「Microsoft Edge WebView2 Runtime」を導入してください。導入しないとアプリは起動しません。%n%nこのまま続行しますか？
ja.MissingDotNet=.NET Framework 4.7.2 以上が見つかりません。%n%nアプリの実行に必要です。同梱のインストーラーも無いため、手動で導入してから再度セットアップを実行してください。%n%nこのまま続行しますか？
ja.ProgramFilesWarn=アプリは UI を WebView2 で表示しており、WebView2 は初回起動時に実行ファイルの隣へユーザーデータフォルダーを作ります。Program Files 以下では一般ユーザーに書き込み権限がなく、起動に失敗します。既定のユーザーフォルダーのままにしてください。
ja.WelcomeTitle={#MyAppName} セットアップウィザードへようこそ
ja.WelcomeDesc=バージョン {#MyAppVersion}。ユーザー自身のフォルダーにインストールするため、管理者権限は不要です。実行には WebView2 ランタイムと .NET Framework 4.7.2 以上が必要です。%n%n「次へ」で続行します。

; ---- 简体中文（仅在编译器带中文语言文件时生效） ----
#ifndef MyNoZhcn
zhcn.LaunchApp=启动俊达萌立绘编辑器
zhcn.InstallWebView2=Microsoft Edge WebView2 运行时（程序必须依赖）
zhcn.InstallDotNet=.NET Framework 4.7.2（程序必须依赖）
zhcn.MissingRuntime=这台机器上没装 WebView2 运行时。%n%n安装包里也没有附带安装器，所以没法替你装上。装完之后请到微软官方页面下载「Microsoft Edge WebView2 Runtime」安装，否则程序打不开。%n%n仍然继续吗？
zhcn.MissingDotNet=没检测到 .NET Framework 4.7.2 或更高版本。%n%n程序需要它才能跑，安装包里也没附带离线安装器。请先手动装好 .NET Framework 4.7.2，再重新运行这个安装包。%n%n仍然继续吗？
zhcn.ProgramFilesWarn=程序的界面跑在 WebView2 里，而 WebView2 首次启动会在 exe 旁边建用户数据目录。装到 Program Files 下普通用户没有写权限，程序会启动失败。请把安装路径留在默认的用户目录里。
zhcn.WelcomeTitle=欢迎安装{#MyAppName}
zhcn.WelcomeDesc=版本 {#MyAppVersion}。会装到你自己的用户目录里，不需要管理员权限。程序运行需要 WebView2 运行时和 .NET Framework 4.7.2 或更高版本。%n%n点「下一步」继续。
#endif

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; 桌面端 Release 输出：exe、WebView2 的 dll、ico、以及整份 zunzun 网页资源
Source: "{#MySourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; GPL-3.0 要求分发二进制时随附协议原文，装一份到安装目录（桌面端顺手也换成 .txt）
Source: "{#MyLicenseFile}"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
; 运行时安装包（放 redist\ 下才带；没有就跳过，不影响编译）
Source: "redist\{#WebView2SetupName}"; DestDir: "{tmp}"; Flags: deleteafterinstall skipifsourcedoesntexist; Check: NeedWebView2()
Source: "redist\{#DotNetSetupName}"; DestDir: "{tmp}"; Flags: deleteafterinstall skipifsourcedoesntexist; Check: NeedDotNet()

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon
Name: "{autoprograms}\卸载 {#MyAppName}"; Filename: "{uninstallexe}"

[Run]
; 缺运行时先静默装，再启动程序
Filename: "{tmp}\{#WebView2SetupName}"; Parameters: "/silent /install"; StatusMsg: "{cm:InstallWebView2}"; Flags: waituntilterminated runhidden; Check: NeedWebView2() and BundledWebView2()
Filename: "{tmp}\{#DotNetSetupName}"; Parameters: "/q /norestart"; StatusMsg: "{cm:InstallDotNet}"; Flags: waituntilterminated runhidden; Check: NeedDotNet() and BundledDotNet()
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; 自更新会把整份 zunzun 换成本地下载的新版本，安装记录里没有这些文件，得手动清
Type: filesandordirs; Name: "{app}\zunzun"
Type: filesandordirs; Name: "{app}\zunzun_new"

[Code]
const
  WebView2ClientKey = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  DotNetFullKey = 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full';
  DotNetMinRelease = 461808;  { 4.7.2 }

{ ---------- 运行时检测 ---------- }

function RegValueNonEmpty(RootKey: Integer; SubKey, ValueName: String): Boolean;
var
  Value: String;
begin
  Result := RegQueryStringValue(RootKey, SubKey, ValueName, Value) and (Value <> '') and (Value <> '0.0.0.0');
end;

function WebView2Installed: Boolean;
begin
  { 64 位机器上系统级安装落在 WOW6432Node，用户级安装落在 HKCU }
  Result :=
    RegValueNonEmpty(HKLM, 'SOFTWARE\WOW6432Node\' + WebView2ClientKey, 'pv') or
    RegValueNonEmpty(HKLM, 'SOFTWARE\' + WebView2ClientKey, 'pv') or
    RegValueNonEmpty(HKCU, 'Software\' + WebView2ClientKey, 'pv');
end;

function DotNetInstalled: Boolean;
var
  Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, DotNetFullKey, 'Release', Release) and (Release >= DotNetMinRelease);
  if not Result then
  begin
    { 用户级安装少见，但 .NET 4.7.2+ 也可能只对当前用户装 }
    Result := RegQueryDWordValue(HKCU, DotNetFullKey, 'Release', Release) and (Release >= DotNetMinRelease);
  end;
end;

{ ---------- 是否带了 redist 安装器 ---------- }
{ 带没带 redist 由文件头的 #if 在编译期决定（见上面的注释）；
  {tmp} 那半句是兜底：万一以后改成装的时候从 {src}\redist 拷，也能认出来 }

function BundledWebView2: Boolean;
begin
#if FileExists(AddBackslash(SourcePath) + 'redist\' + WebView2SetupName)
  Result := True;
#else
  Result := FileExists(ExpandConstant('{tmp}\{#WebView2SetupName}'));
#endif
end;

function BundledDotNet: Boolean;
begin
#if FileExists(AddBackslash(SourcePath) + 'redist\' + DotNetSetupName)
  Result := True;
#else
  Result := FileExists(ExpandConstant('{tmp}\{#DotNetSetupName}'));
#endif
end;

{ [Files] / [Run] 的 Check 只看到"缺不缺"，[Run] 里还要确认 redist 真的在 }
function NeedWebView2: Boolean;
begin
  Result := not WebView2Installed;
end;

function NeedDotNet: Boolean;
begin
  Result := not DotNetInstalled;
end;

{ ---------- 安装前先把缺的东西讲清楚 ---------- }

function InitializeSetup: Boolean;
begin
  Result := True;
  if not DotNetInstalled and not BundledDotNet then
  begin
    { 静默安装（/SILENT、/VERYSILENT）时不能弹窗，否则无人值守的流程会被挂在这里；
      改成只写日志，事后翻安装日志就能看到 }
    if WizardSilent then
      Log('未检测到 .NET Framework 4.7.2+，安装包也没带离线安装器；静默安装继续，但程序启动会失败，需要手动装')
    else if MsgBox(ExpandConstant('{cm:MissingDotNet}'), mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
  if Result and not WebView2Installed and not BundledWebView2 then
  begin
    if WizardSilent then
      Log('未检测到 WebView2 运行时，安装包也没带安装器；静默安装继续，但程序启动会失败，需要手动装')
    else if MsgBox(ExpandConstant('{cm:MissingRuntime}'), mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
end;

{ ---------- 兜一层：装到 Program Files 会让 WebView2 建不出用户数据目录 ---------- }

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = wpSelectDir then
  begin
    if Pos(ExpandConstant('{commonpf}'), WizardForm.DirEdit.Text) = 1 then
    begin
      MsgBox(ExpandConstant('{cm:ProgramFilesWarn}'), mbError, MB_OK);
      Result := False;
    end;
  end;
end;

{ ---------- 欢迎页文案 ---------- }

{ 默认的欢迎页只有一句套话。这里换成三种语言各一段的说明，讲清楚装到哪、
  要不要管理员、需要什么运行时，省得用户进到目录页才发现问题。
  只在交互式向导里有用；静默安装根本不会显示这一页。 }
procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpWelcome then
  begin
    WizardForm.WelcomeLabel1.Caption := ExpandConstant('{cm:WelcomeTitle}');
    WizardForm.WelcomeLabel2.Caption := ExpandConstant('{cm:WelcomeDesc}');
  end;
end;
