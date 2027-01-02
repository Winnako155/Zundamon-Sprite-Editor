#!/usr/bin/env bash
# 俊达萌立绘编辑器 · Linux 轻量本地包安装脚本
# SPDX-License-Identifier: GPL-3.0-only
#
# 零侵入：全部装进用户目录，不写 /usr、不动包管理器、不需要 root。
# 装完得到三样东西：一份静态页、一个启动器（本地 http 服务 + Chromium --app 窗口）、一个菜单项。
#
# 用法：
#   ./install.sh                        # 就地装（要求本目录下有 web/）
#   ./install.sh --from /path/to/web   # 指定网页资源目录（含 index.html）
#   ./install.sh --from ../../android\(HbuilderX\)   # 直接在仓库里开发时用
#   ./install.sh --check               # 只检查环境，不装
#
# 卸载用同目录的 uninstall.sh，或装完后 PREFIX 下的 uninstall.sh。

set -eu

APP_ID="zundamon-sprite-editor"
APP_ID_DEFAULT="zundamon-sprite-editor"
APP_TITLE="俊达萌立绘编辑器"
APP_TITLE_EN="Zundamon Sprite Editor"
TITLE_GIVEN=0

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"

DEFAULT_PREFIX="$DATA_HOME/$APP_ID"   # 解析完参数后按 APP_ID 重算
DEFAULT_BIN_DIR="$HOME/.local/bin"
DEFAULT_APP_DIR="$DATA_HOME/applications"
ICON_BASE="$DATA_HOME/icons/hicolor"
ICON_DIR_OVERRIDE=""

PREFIX=""
PREFIX_GIVEN=0
BIN_DIR="$DEFAULT_BIN_DIR"
APP_DIR="$DEFAULT_APP_DIR"
SOURCE=""
ICON_SRC=""
WITH_DESKTOP=1
WITH_LAUNCH=0
FORCE=0
CHECK_ONLY=0

say() { printf '%s\n' "$*"; }
step() { printf '· %s\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*" >&2; }
die() { printf '\033[31mx %s\033[0m\n' "$*" >&2; exit 1; }

usage() {
    sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
    cat <<'EOF'

选项：
  --from <路径>        网页资源来源：含 index.html 的目录、官方 zip、tar.gz
                       不写时按 ./web、../web、../../android(HbuilderX) 依次找
  --id <标识>          应用标识，默认 zundamon-sprite-editor；要和已装的版本并存时
                       换一个（如 zundamon-sprite-editor-ust），启动器、菜单项、图标名都跟着变
  --title <名称>       菜单里显示的名字，默认「俊达萌立绘编辑器」
  --prefix <目录>      安装目录，默认 ~/.local/share/<标识>
  --bin-dir <目录>     启动器放哪，默认 ~/.local/bin
  --app-dir <目录>     .desktop 放哪，默认 ~/.local/share/applications
  --no-desktop         不装菜单项（只装启动器）
  --launch             装完立刻启动一次
  --icon <png>         指定图标（默认用包内 res/app-icon.png，其次仓库 assets/app-icon.png）
  --icon-dir <目录>    图标放到哪，默认 ~/.local/share/icons/hicolor/512x512/apps
  --force              目标目录非空且不是旧版安装时仍继续
  --check              只做环境检查
  -h, --help           这段帮助
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --from) SOURCE="${2:-}"; shift 2 ;;
        --id) APP_ID="${2:-}"; shift 2 ;;
        --title) APP_TITLE="${2:-}"; TITLE_GIVEN=1; shift 2 ;;
        --prefix) PREFIX="${2:-}"; PREFIX_GIVEN=1; shift 2 ;;
        --bin-dir) BIN_DIR="${2:-}"; shift 2 ;;
        --app-dir) APP_DIR="${2:-}"; shift 2 ;;
        --icon) ICON_SRC="${2:-}"; shift 2 ;;
        --icon-dir) ICON_DIR_OVERRIDE="${2:-}"; shift 2 ;;
        --no-desktop) WITH_DESKTOP=0; shift ;;
        --launch) WITH_LAUNCH=1; shift ;;
        --force) FORCE=1; shift ;;
        --check) CHECK_ONLY=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) die "不认识的参数：$1（--help 看用法）" ;;
    esac
done

# ---------- 环境检查 ----------

find_browser() {
    for b in chromium chromium-browser google-chrome google-chrome-stable \
             brave-browser microsoft-edge vivaldi-stable vivaldi yandex-browser; do
        if command -v "$b" >/dev/null 2>&1; then command -v "$b"; return 0; fi
    done
    for p in /usr/lib/chromium/chromium /snap/bin/chromium /opt/google/chrome/chrome \
             /var/lib/flatpak/exports/bin/com.google.Chrome; do
        if [ -x "$p" ]; then printf '%s\n' "$p"; return 0; fi
    done
    return 1
}

check_env() {
    local ok=0
    if command -v python3 >/dev/null 2>&1; then
        step "python3：$(python3 -V 2>&1)（$(command -v python3)）"
        if ! python3 -c 'import http.server' >/dev/null 2>&1; then
            warn "python3 缺 http.server 模块，通常说明装的是残缺的 python3-minimal"
            ok=1
        fi
    else
        warn "没找到 python3 —— 启动器要用它起本地服务（apt install python3）"
        ok=1
    fi

    local browser
    if browser=$(find_browser); then
        step "浏览器：$browser"
    else
        warn "没找到 Chromium / Chrome / Edge / Brave —— 会退回系统默认浏览器（朗读模式的 TTS 可能不可用）"
    fi

    if command -v xdg-open >/dev/null 2>&1; then
        step "xdg-open：可用"
    else
        warn "没有 xdg-open，也没有 Chromium 系浏览器的话就没法打开界面"
    fi

    say ""
    if [ "$ok" -eq 0 ]; then step "环境检查通过"; else warn "环境检查有缺项，见上"; fi
    return "$ok"
}

if [ "$CHECK_ONLY" -eq 1 ]; then
    check_env
    exit $?
fi

# ---------- 找网页资源 ----------

# 把 zip / tar.gz 解到临时目录，返回含 index.html 的那一层
staging=""
cleanup_staging() {
    if [ -n "$staging" ]; then
        rm -rf "$staging"
    fi
}
trap cleanup_staging EXIT

pick_web_root() {
    # $1 = 目录；由浅入深找第一个含 index.html 的目录
    local d="$1" hit
    if [ -f "$d/index.html" ]; then printf '%s\n' "$d"; return 0; fi
    hit=$(find "$d" -maxdepth 3 -name index.html -type f 2>/dev/null | head -n 1 || true)
    [ -n "$hit" ] && { dirname "$hit"; return 0; }
    return 1
}

# 结果写进全局 WEB_SRC，不用 $(...) 取返回值：那样函数整个跑在子 shell 里，
# 它 mktemp 出来的临时目录和 EXIT trap 都留在子 shell，父 shell 看不见也删不掉。
resolve_source() {
    if [ -n "$SOURCE" ]; then
        [ -e "$SOURCE" ] || die "来源不存在：$SOURCE"
        if [ -d "$SOURCE" ]; then
            WEB_SRC=$(pick_web_root "$SOURCE") || die "$SOURCE 里找不到 index.html"
            return 0
        fi
        staging=$(mktemp -d "${TMPDIR:-/tmp}/zse-install.XXXXXX")
        case "$SOURCE" in
            *.zip)
                command -v unzip >/dev/null 2>&1 || die "解 zip 需要 unzip（apt install unzip）"
                unzip -q "$SOURCE" -d "$staging" || die "解压失败：$SOURCE"
                ;;
            *.tar.gz|*.tgz|*.tar.xz|*.tar)
                tar -xf "$SOURCE" -C "$staging" || die "解压失败：$SOURCE"
                ;;
            *) die "不认识的来源类型：$SOURCE（要目录 / .zip / .tar.gz）" ;;
        esac
        WEB_SRC=$(pick_web_root "$staging") || die "压缩包里找不到 index.html"
        return 0
    fi

    local cand
    for cand in "$SCRIPT_DIR/web" "$SCRIPT_DIR/../web" "$SCRIPT_DIR/../../android(HbuilderX)" "$SCRIPT_DIR/../android(HbuilderX)"; do
        if [ -f "$cand/index.html" ]; then
            WEB_SRC="$cand"
            return 0
        fi
    done
    die "找不到网页资源，用 --from 指一个含 index.html 的目录（或官方 zip）"
}

# --id 会影响默认安装目录与窗口类名，所以统一放在解析完参数之后算
[ -n "$APP_ID" ] || die "--id 不能是空的"
case "$APP_ID" in
    *[!A-Za-z0-9._-]*) die "--id 只能用字母、数字、点、下划线、连字符：$APP_ID" ;;
esac
[ "$PREFIX_GIVEN" -eq 1 ] || PREFIX="$DATA_HOME/$APP_ID"
# 窗口类名：去掉 - . _ 后按段首字母大写，Chromium 的 --class 认这个
WM_CLASS=$(printf '%s' "$APP_ID" | awk -F'[-._]' '{ out=""; for (i = 1; i <= NF; i++) { if ($i != "") out = out toupper(substr($i,1,1)) substr($i,2) } print out }')
[ -n "$WM_CLASS" ] || WM_CLASS="ZundamonSpriteEditor"
# 并存安装时菜单名默认带上标识，免得两条一模一样的菜单项
if [ "$TITLE_GIVEN" -eq 0 ] && [ "$APP_ID" != "$APP_ID_DEFAULT" ]; then
    APP_TITLE="$APP_TITLE（$APP_ID）"
fi

WEB_SRC=""
resolve_source
[ -n "$WEB_SRC" ] && [ -f "$WEB_SRC/index.html" ] || die "网页资源目录里没有 index.html：${WEB_SRC:-（没找到）}"

# ---------- 目标目录 ----------

if [ -e "$PREFIX" ] && [ -n "$(ls -A "$PREFIX" 2>/dev/null || true)" ]; then
    if [ -f "$PREFIX/.install-manifest" ]; then
        step "检测到旧版安装，按覆盖升级处理：$PREFIX"
    elif [ "$FORCE" -eq 1 ]; then
        warn "目标目录非空，按 --force 覆盖：$PREFIX"
    else
        die "$PREFIX 已存在且非空，不是本脚本装的。换 --prefix，或确认后用 --force"
    fi
fi

LAUNCHER="$BIN_DIR/$APP_ID"
DESKTOP_FILE="$APP_DIR/$APP_ID.desktop"
ICON_DIR="${ICON_DIR_OVERRIDE:-$ICON_BASE/512x512/apps}"
ICON_DST="$ICON_DIR/$APP_ID.png"
PROFILE_DIR="$PREFIX/profile"
MANIFEST="$PREFIX/.install-manifest"

if [ -z "$ICON_SRC" ]; then
    for cand in "$SCRIPT_DIR/res/app-icon.png" "$SCRIPT_DIR/../../assets/app-icon.png" "$SCRIPT_DIR/../assets/app-icon.png"; do
        [ -f "$cand" ] && { ICON_SRC="$cand"; break; }
    done
fi

# ---------- 写文件 ----------

step "安装到 $PREFIX"
mkdir -p "$PREFIX" "$BIN_DIR"
rm -rf "$PREFIX/web"
cp -a "$WEB_SRC" "$PREFIX/web"
[ -f "$PREFIX/web/index.html" ] || die "复制后没有 index.html，来源目录结构不对：$WEB_SRC"

# 启动器：路径在生成时写死，运行时不再依赖脚本所在位置
mkdir -p "$BIN_DIR"
cat > "$LAUNCHER.tmp" <<'LAUNCHER_EOF'
#!/bin/sh
# 俊达萌立绘编辑器 · 启动器（由 install.sh 生成，别手改）
# SPDX-License-Identifier: GPL-3.0-only
set -eu

WEB_DIR='@WEB_DIR@'
PROFILE_DIR='@PROFILE_DIR@'
PORT_MIN=8752
PORT_MAX=8760

case "${1:-}" in
    --self-check)
        # 给打包脚本 / CI 用的自检：不启动窗口，只确认装出来的东西是完整的
        [ -f "$WEB_DIR/index.html" ] || { printf 'x web 目录里没有 index.html：%s\n' "$WEB_DIR" >&2; exit 1; }
        python3 -c 'import http.server' || { printf 'x python3 缺 http.server\n' >&2; exit 1; }
        printf 'ok\t%s\n' "$WEB_DIR"
        exit 0
        ;;
    --print-url)
        # 调试用：起服务、打印地址、前台保持（Ctrl+C 结束）
        ;;
    -h|--help)
        printf '俊达萌立绘编辑器 · 启动器\n\n'
        printf '  %s            正常启动（本地 http 服务 + 独立窗口）\n' "$0"
        printf '  %s --print-url   只起服务并打印地址\n' "$0"
        printf '  %s --self-check  只检查安装完整性\n' "$0"
        exit 0
        ;;
esac

PORT_FILE=$(mktemp "${TMPDIR:-/tmp}/zse-port.XXXXXX")
rm -f "$PORT_FILE"

python3 - "$WEB_DIR" "$PORT_FILE" "$PORT_MIN" "$PORT_MAX" <<'PY' &
import functools
import http.server
import signal
import sys

web, port_file, lo, hi = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(port):
    handler = functools.partial(Quiet, directory=web)
    return http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)


httpd = None
for p in range(lo, hi + 1):
    try:
        httpd = serve(p)
        break
    except OSError:
        continue
if httpd is None:
    httpd = serve(0)  # 整段被占，交给系统分配

with open(port_file, "w") as f:
    f.write(str(httpd.server_address[1]))
    f.flush()


def stop(*_args):
    raise SystemExit(0)


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    httpd.serve_forever(poll_interval=0.5)
finally:
    httpd.server_close()
PY
SERVER_PID=$!

cleanup() {
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    rm -f "$PORT_FILE"
}
trap cleanup EXIT HUP INT TERM

i=0
while [ ! -s "$PORT_FILE" ]; do
    i=$((i + 1))
    if [ "$i" -gt 60 ]; then
        printf 'x 本地服务没能起来（python3 起不来？试试在终端直接跑 python3 -m http.server）\n' >&2
        exit 1
    fi
    sleep 0.1
done

PORT=$(cat "$PORT_FILE")
URL="http://127.0.0.1:$PORT/index.html"

find_browser() {
    if [ -n "${ZSE_BROWSER:-}" ]; then printf '%s\n' "$ZSE_BROWSER"; return 0; fi
    for b in chromium chromium-browser google-chrome google-chrome-stable \
             brave-browser microsoft-edge vivaldi-stable vivaldi yandex-browser; do
        if command -v "$b" >/dev/null 2>&1; then command -v "$b"; return 0; fi
    done
    for p in /usr/lib/chromium/chromium /snap/bin/chromium /opt/google/chrome/chrome \
             /var/lib/flatpak/exports/bin/com.google.Chrome; do
        if [ -x "$p" ]; then printf '%s\n' "$p"; return 0; fi
    done
    return 1
}

if [ "${1:-}" = "--print-url" ]; then
    printf '%s\n' "$URL"
    while :; do sleep 3600; done
fi

if BROWSER=$(find_browser); then
    # --app：无地址栏的独立窗口；独立 user-data-dir 不碰用户日常浏览器的配置
    "$BROWSER" --app="$URL" \
        --class='@WMCLASS@' \
        --user-data-dir="$PROFILE_DIR" \
        --no-first-run --no-default-browser-check \
        >/dev/null 2>&1 &
    BROWSER_PID=$!
    wait "$BROWSER_PID" 2>/dev/null || true
else
    printf '没找到 Chromium 系浏览器，用系统默认浏览器打开。\n'
    printf '关掉页面后回来按 Ctrl+C 结束（服务要一直开着，页面才能继续读素材）。\n\n  %s\n\n' "$URL"
    if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL" >/dev/null 2>&1 || true
    else
        printf '也没有 xdg-open，请手动在浏览器里打开上面的地址。\n'
    fi
    while :; do sleep 3600; done
fi
LAUNCHER_EOF

# 把路径塞进模板（用 sed 的 | 分隔，替换前把 & 转义掉，避免路径里带 & 时被当成反向引用）
escape_sed() { printf '%s' "$1" | sed 's/[&|\\]/\\&/g'; }
sed -e "s|@WEB_DIR@|$(escape_sed "$PREFIX/web")|g" \
    -e "s|@PROFILE_DIR@|$(escape_sed "$PROFILE_DIR")|g" \
    -e "s|@WMCLASS@|$(escape_sed "$WM_CLASS")|g" \
    "$LAUNCHER.tmp" > "$LAUNCHER"
rm -f "$LAUNCHER.tmp"
chmod 755 "$LAUNCHER"

# 卸载脚本跟着装一份，用户手里没有安装包也能卸
cp "$SCRIPT_DIR/uninstall.sh" "$PREFIX/uninstall.sh"
chmod 755 "$PREFIX/uninstall.sh"

mkdir -p "$PREFIX"
{
    printf '# 由 install.sh 生成；uninstall.sh 按这个清单逐条删，别手改\n'
    printf '%s\n' "$PREFIX/web"
    printf '%s\n' "$LAUNCHER"
    printf '%s\n' "$PREFIX/uninstall.sh"
    [ "$WITH_DESKTOP" -eq 1 ] && printf '%s\n' "$DESKTOP_FILE"
    printf '%s\n' "$ICON_DST"
} > "$MANIFEST"

if [ -f "$SCRIPT_DIR/VERSION" ]; then
    cp "$SCRIPT_DIR/VERSION" "$PREFIX/VERSION"
fi

if [ "$WITH_DESKTOP" -eq 1 ]; then
    mkdir -p "$APP_DIR"
    if [ -f "$SCRIPT_DIR/zundamon-sprite-editor.desktop.in" ]; then
        sed -e "s|@EXEC@|$(escape_sed "$LAUNCHER")|g" \
            -e "s|@ICON@|$(escape_sed "$APP_ID")|g" \
            -e "s|@TITLE@|$(escape_sed "$APP_TITLE")|g" \
            -e "s|@WMCLASS@|$(escape_sed "$WM_CLASS")|g" \
            "$SCRIPT_DIR/zundamon-sprite-editor.desktop.in" > "$DESKTOP_FILE"
        chmod 644 "$DESKTOP_FILE"
        step "菜单项：$DESKTOP_FILE"
    else
        warn "缺 zundamon-sprite-editor.desktop.in，跳过菜单项"
    fi
fi

if [ -n "$ICON_SRC" ] && [ -f "$ICON_SRC" ]; then
    mkdir -p "$ICON_DIR"
    cp "$ICON_SRC" "$ICON_DST"
    step "图标：$ICON_DST"
else
    warn "没找到图标（res/app-icon.png），菜单里会显示默认图标"
fi

# 让菜单和图标缓存立刻生效（工具不在就算了，桌面环境会自己重建）
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database -q "$APP_DIR" 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$ICON_BASE" ]; then
    gtk-update-icon-cache -q -t -f "$ICON_BASE" 2>/dev/null || true
fi

say ""
step "装好了：$PREFIX"
step "命令：$APP_ID   （$BIN_DIR 不在 PATH 的话，用 $LAUNCHER 全路径）"
[ "$WITH_DESKTOP" -eq 1 ] && step "菜单：应用列表里的「$APP_TITLE」"
step "卸载：$PREFIX/uninstall.sh"
say ""
say "运行依赖只有 python3 和一个 Chromium 系浏览器；断网可用，不需要 root。"

if [ "$WITH_LAUNCH" -eq 1 ]; then
    say ""
    step "启动一次…"
    # exec 会顶掉当前进程，EXIT trap 就不再执行，临时目录得在这里先收掉
    cleanup_staging
    staging=""
    exec "$LAUNCHER"
fi
