#!/usr/bin/env bash
# 俊达萌立绘编辑器 · Linux 轻量本地包卸载脚本
# SPDX-License-Identifier: GPL-3.0-only
#
# 只删 install.sh 记过的路径（$PREFIX/.install-manifest），外加可选的浏览器配置目录。
# 用法：
#   ./uninstall.sh                 # 默认按 ~/.local/share/zundamon-sprite-editor 卸
#   ./uninstall.sh --prefix /x     # 装到别处时对应指一下
#   ./uninstall.sh --id <标识>     # 装的时候改过 --id 时对应指一下
#   ./uninstall.sh --dry-run       # 只列出会删什么
#   ./uninstall.sh --purge         # 连浏览器配置目录（--app 窗口的 user-data-dir）一起删

set -eu

APP_ID="zundamon-sprite-editor"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"

PREFIX=""     # 解析完参数后按 --prefix / --id 定
BIN_DIR="$HOME/.local/bin"
APP_DIR="$DATA_HOME/applications"
ICON_BASE="$DATA_HOME/icons/hicolor"
ICON_DIR_OVERRIDE=""
PROFILE_DIR="$PREFIX/profile"
PREFIX_GIVEN=0
PURGE=0
DRY=0

say() { printf '%s\n' "$*"; }
step() { printf '· %s\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*" >&2; }
die() { printf '\033[31mx %s\033[0m\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
    case "$1" in
        --id) APP_ID="${2:-}"; shift 2 ;;
        --prefix) PREFIX="${2:-}"; PREFIX_GIVEN=1; shift 2 ;;
        --bin-dir) BIN_DIR="${2:-}"; shift 2 ;;
        --app-dir) APP_DIR="${2:-}"; shift 2 ;;
        --icon-dir) ICON_DIR_OVERRIDE="${2:-}"; shift 2 ;;
        --purge) PURGE=1; shift ;;
        --dry-run|-n) DRY=1; shift ;;
        -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) die "不认识的参数：$1" ;;
    esac
done

[ -n "$APP_ID" ] || die "--id 不能是空的"
[ "$PREFIX_GIVEN" -eq 1 ] || PREFIX="$DATA_HOME/$APP_ID"
[ -n "$PREFIX" ] || die "PREFIX 是空的，不敢删"
# --prefix 可能刚改过，浏览器配置目录跟着它走
PROFILE_DIR="$PREFIX/profile"
case "$PREFIX" in
    /|"$HOME"|"$HOME"/) die "PREFIX 指到了 $PREFIX，明显不对，停下" ;;
esac

MANIFEST="$PREFIX/.install-manifest"
DESKTOP_FILE="$APP_DIR/$APP_ID.desktop"
ICON_DIR="${ICON_DIR_OVERRIDE:-$ICON_BASE/512x512/apps}"
ICON_FILE="$ICON_DIR/$APP_ID.png"
LAUNCHER="$BIN_DIR/$APP_ID"

# 只允许删这几个根下面的东西，防止清单被改坏之后误删家目录。
# 光做前缀匹配不够：`$PREFIX/../..` 之类照样匹配 `"$PREFIX"/*`，再往下就出界了。
# 所以先把路径按字面归一（realpath -m，不要求文件存在），再逐段拒绝 ".."，
# 最后用「等于根 或 根 + / 开头」判containment。
path_normalize() {
    realpath -m -- "$1" 2>/dev/null || printf '%s\n' "$1"
}

has_dotdot() {
    local seg
    local oldifs="$IFS"
    IFS='/'
    for seg in $1; do
        if [ "$seg" = ".." ]; then
            IFS="$oldifs"
            return 0
        fi
    done
    IFS="$oldifs"
    return 1
}

under_root() {
    # $1 = 已归一的根，$2 = 已归一的路径
    case "$2" in
        "$1"|"$1"/*) return 0 ;;
    esac
    return 1
}

inside_allowed() {
    local raw="$1" target root
    [ -n "$raw" ] || return 1
    has_dotdot "$raw" && return 1
    target=$(path_normalize "$raw")
    has_dotdot "$target" && return 1
    for root in "$PREFIX" "$BIN_DIR" "$APP_DIR" "$ICON_BASE" "$ICON_DIR" "$PROFILE_DIR"; do
        [ -n "$root" ] || continue
        under_root "$(path_normalize "$root")" "$target" && return 0
    done
    return 1
}

remove_path() {
    local p="$1"
    [ -n "$p" ] || return 0
    [ -e "$p" ] || [ -L "$p" ] || return 0
    if ! inside_allowed "$p"; then
        warn "跳过不在允许范围内的路径：$p"
        return 0
    fi
    if [ "$DRY" -eq 1 ]; then
        step "会删 $p"
        return 0
    fi
    rm -rf -- "$p"
    step "删了 $p"
}

if [ ! -d "$PREFIX" ]; then
    warn "没有安装目录：$PREFIX（已经卸过？或者装到了别的前缀，用 --prefix 指定）"
    found=0
    [ -e "$LAUNCHER" ] && found=1
    [ -e "$DESKTOP_FILE" ] && found=1
    [ "$found" -eq 0 ] && exit 0
fi

if [ -f "$MANIFEST" ]; then
    while IFS= read -r line; do
        case "$line" in ''|'#'*) continue ;; esac
        remove_path "$line"
    done < "$MANIFEST"
else
    warn "没有清单文件，按已知路径删"
    remove_path "$LAUNCHER"
    remove_path "$DESKTOP_FILE"
    remove_path "$ICON_FILE"
    remove_path "$PREFIX/web"
fi

if [ "$PURGE" -eq 1 ]; then
    remove_path "$PROFILE_DIR"
fi

if [ "$DRY" -eq 0 ]; then
    rm -f -- "$MANIFEST" 2>/dev/null || true
    # 用 --bin-dir / --app-dir / --icon-dir 指到脚本自己建的目录时，删空后把空目录也收掉；
    # 指到 ~/.local/bin 这类日常目录时 rmdir 本来就会失败，忽略即可。
    for d in "$BIN_DIR" "$APP_DIR" "$ICON_DIR"; do
        if [ -d "$d" ]; then rmdir -- "$d" 2>/dev/null || true; fi
    done
    rmdir -- "$PREFIX" 2>/dev/null || true
    if [ -z "$ICON_DIR_OVERRIDE" ]; then
        rmdir -- "$ICON_BASE/512x512/apps" "$ICON_BASE/512x512" 2>/dev/null || true
    fi
    if command -v update-desktop-database >/dev/null 2>&1; then
        update-desktop-database -q "$APP_DIR" 2>/dev/null || true
    fi
    if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$ICON_BASE" ]; then
        gtk-update-icon-cache -q -t -f "$ICON_BASE" 2>/dev/null || true
    fi
    say ""
    step "卸载完成"
    if [ "$PURGE" -eq 0 ] && [ -d "$PROFILE_DIR" ]; then
        say "浏览器配置目录还在（$PROFILE_DIR），要一起删就加 --purge"
    fi
else
    say ""
    step "--dry-run：什么都没删"
fi
