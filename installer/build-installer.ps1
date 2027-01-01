<#
.SYNOPSIS
    编译桌面端（zunzunWebView2）并用 Inno Setup 打出 Windows 安装包。

.DESCRIPTION
    1) nuget restore（老式 csproj + packages.config，包落在 desktop(wpf)\packages）
    2) MSBuild 编译 Release
    3) 从 AssemblyInfo.cs 读版本号（或用 -Version 覆盖）
    4) ISCC 编译 installer\zunzun.iss → dist\ZundamonSpriteEditor-<版本>-setup.exe

.PARAMETER Configuration
    Debug / Release，默认 Release。Debug 打出来的包同样能装，只是体积大、带 pdb。

.PARAMETER Version
    覆盖版本号，形如 1.7.2（三段）。默认取 desktop(wpf)\zunzunWebView2\Properties\AssemblyInfo.cs。

.PARAMETER SkipBuild
    跳过 nuget restore + MSBuild，直接用现有的 bin\<Configuration> 目录打安装包。

.PARAMETER Clean
    编译前清掉 bin / obj 与 dist。

.PARAMETER InnoPath
    ISCC.exe 的路径。默认自动在 PATH、Program Files (x86)\Inno Setup 6、Program Files\Inno Setup 6 里找。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1 -Version 1.7.2 -Clean
#>
[CmdletBinding()]
param(
    [ValidateSet('Debug', 'Release')]
    [string]$Configuration = 'Release',
    [string]$Version,
    [switch]$SkipBuild,
    [switch]$Clean,
    [string]$InnoPath
)

$ErrorActionPreference = 'Stop'

$installerDir = $PSScriptRoot
$root = Split-Path -Parent $installerDir
$wpfDir = Join-Path $root 'desktop(wpf)'
$projDir = Join-Path $wpfDir 'zunzunWebView2'
$slnPath = Join-Path $wpfDir 'zunzunWebView2.sln'
$csprojPath = Join-Path $projDir 'zunzunWebView2.csproj'
$issPath = Join-Path $installerDir 'zunzun.iss'
$outDir = Join-Path $root 'dist'
$appExe = Join-Path $projDir ("bin\$Configuration\zunzunWebView2.exe")

function Write-Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

# ProgramFiles(x86) 这个环境变量名带括号，某些环境下取不到，取一次备用
$pf32 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
if (-not $pf32) { $pf32 = [Environment]::GetEnvironmentVariable('ProgramFiles') }

function Find-MSBuild {
    if (-not $pf32) { throw ' 取不到 ProgramFiles 路径，环境异常' }
    $vswhere = Join-Path $pf32 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path $vswhere) {
        $found = & $vswhere -latest -products * -requires Microsoft.Component.MSBuild `
            -find 'MSBuild\**\Bin\MSBuild.exe' | Select-Object -First 1
        if ($found -and (Test-Path $found)) { return $found }
    }
    $cmd = Get-Command msbuild.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw ' 找不到 MSBuild.exe：请装 Visual Studio（含 .NET 桌面开发）或 Build Tools，或改用 -SkipBuild'
}

function Find-NuGet {
    $cmd = Get-Command nuget.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    # 项目是 packages.config 老式工程，msbuild /t:restore 不认它，只能用 nuget.exe
    $local = Join-Path $installerDir '.tools\nuget.exe'
    if (-not (Test-Path $local)) {
        Write-Step '没找到 nuget.exe，从 dist.nuget.org 下载一份到 installer\.tools\'
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $local) | Out-Null
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri 'https://dist.nuget.org/win-x86-commandline/latest/nuget.exe' -OutFile $local -UseBasicParsing
    }
    return $local
}

function Find-ISCC {
    if ($InnoPath) {
        if (-not (Test-Path $InnoPath)) { throw " -InnoPath 指向的文件不存在：$InnoPath" }
        return $InnoPath
    }
    $cmd = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $candidates = @()

    # 1) 卸载登记里找：Inno Setup 6 / 7 的 32 位版与 64 位版都挂在这里，
    #    直接按 DisplayName 模糊匹配，省得跟着版本号改注册表键名
    foreach ($base in @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall')) {
        if (-not (Test-Path $base)) { continue }
        Get-ChildItem $base -ErrorAction SilentlyContinue | ForEach-Object {
            $entry = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
            if ($entry -and $entry.DisplayName -like 'Inno Setup*' -and $entry.InstallLocation) {
                $candidates += (Join-Path $entry.InstallLocation 'ISCC.exe')
            }
        }
    }

    # 2) 常见安装目录：7 的 64 位版在 Program Files，32 位版在 Program Files (x86)
    foreach ($pf in @($pf32, ${env:ProgramFiles})) {
        if (-not $pf) { continue }
        foreach ($ver in @('7', '6')) {
            foreach ($edition in @('', ' (64-bit)')) {
                $candidates += (Join-Path $pf ("Inno Setup $ver$edition\ISCC.exe"))
            }
        }
    }

    # 7 比 6 新，优先用；同一版本里先找到哪个算哪个
    $found = $candidates | Where-Object { Test-Path $_ } | Select-Object -Unique
    if ($found) {
        return ($found | Sort-Object -Property @{ Expression = { if ($_ -match 'Inno Setup 7') { 0 } else { 1 } } } | Select-Object -First 1)
    }
    throw ' 找不到 ISCC.exe：请先装 Inno Setup（7 或 6 都行，https://jrsoftware.org/isdl.php），或用 -InnoPath 指定'
}

function Get-AppVersion {
    if ($Version) { return $Version }
    $line = Select-String -Path (Join-Path $projDir 'Properties\AssemblyInfo.cs') `
        -Pattern 'AssemblyVersion\("([\d\.]+)"\)' | Select-Object -First 1
    if (-not $line) { throw ' 读不出 AssemblyVersion，请用 -Version 手动指定' }
    $ver = $line.Matches[0].Groups[1].Value
    # 1.7.1.0 → 1.7.1（安装包文件名用三段就够，第四段留给 VersionInfo）
    return ($ver -split '\.')[0..2] -join '.'
}

if ($Clean) {
    Write-Step '清理 bin / obj / dist'
    foreach ($p in @((Join-Path $projDir 'bin'), (Join-Path $projDir 'obj'), $outDir)) {
        if (Test-Path $p) { Remove-Item -Recurse -Force $p }
    }
}

if (-not $SkipBuild) {
    $msbuild = Find-MSBuild
    $nuget = Find-NuGet
    Write-Step "还原 NuGet 包 → desktop(wpf)\packages"
    & $nuget restore $slnPath -NonInteractive
    if ($LASTEXITCODE -ne 0) { throw " nuget restore 失败（退出码 $LASTEXITCODE）" }

    Write-Step "MSBuild 编译 $Configuration"
    # 注意：这里必须写 AnyCPU（不带空格）。老式 csproj 里的条件是 '$(Configuration)|$(Platform)' == 'Release|AnyCPU'，
    # 传 "Any CPU"（解决方案里的显示名）匹配不上，MSBuild 会报 OutputPath 没设置
    & $msbuild $csprojPath /nologo /v:m /p:Configuration=$Configuration /p:Platform=AnyCPU
    if ($LASTEXITCODE -ne 0) { throw " MSBuild 失败（退出码 $LASTEXITCODE）" }
}

if (-not (Test-Path $appExe)) { throw " 编译产物不存在：$appExe（确认 Configuration 与 -SkipBuild 是否对得上）" }

$appVersion = Get-AppVersion
$iscc = Find-ISCC
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }

Write-Step "ISCC 打包（版本 $appVersion）"
$isccArgs = @(
    "/DMyAppVersion=$appVersion"
    "/DMySourceDir=..\desktop(wpf)\zunzunWebView2\bin\$Configuration"
)

# ChineseSimplified.isl 只有 Inno Setup 7 的官方安装包才带，6 里没有。
# 中文语言文件优先用仓库自带的 installer\languages\ChineseSimplified.isl，
# 这样 Inno 6.5 以下（官方包不带中文）也能编出中文向导。
# 仓库那份被删掉了，才回去看编译器里有没有；两处都没有才跳过中文界面（英文/日文照常），
# 而不是让编译直接失败在 include 上。
# 优先级：编译器自带的那份（版本一定匹配当前 ISCC）> 仓库自带的 installer\languages 那份
# （给 6.5 以下、官方包还没中文语言文件的老版本用）。
$zhIslCompiler = Join-Path (Split-Path -Parent $iscc) 'Languages\ChineseSimplified.isl'
$zhIslRepo = Join-Path $installerDir 'languages\ChineseSimplified.isl'
if (Test-Path $zhIslCompiler) {
    Write-Step "中文界面用编译器自带的语言文件：$zhIslCompiler"
    $isccArgs += "/DMyZhcnIsl=$zhIslCompiler"
} elseif (Test-Path $zhIslRepo) {
    Write-Step "编译器里没有中文语言文件（Inno 6.5 以下的官方包就是这样），改用仓库自带的：$zhIslRepo"
    $isccArgs += "/DMyZhcnIsl=$zhIslRepo"
} else {
    Write-Step '仓库和编译器里都没有 ChineseSimplified.isl，本次不生成中文界面'
    $isccArgs += '/DMyNoZhcn'
}

& $iscc @isccArgs $issPath
if ($LASTEXITCODE -ne 0) { throw " ISCC 编译失败（退出码 $LASTEXITCODE）" }

$setupExe = Join-Path $outDir "ZundamonSpriteEditor-$appVersion-setup.exe"
if (-not (Test-Path $setupExe)) { throw " 没生成安装包：$setupExe" }
$size = [Math]::Round((Get-Item $setupExe).Length / 1MB, 2)
Write-Host ''
Write-Host "完成：$setupExe（$size MB）" -ForegroundColor Green
