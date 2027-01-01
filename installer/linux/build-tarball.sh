#!/usr/bin/env bash
# 俊达萌立绘编辑器 · Linux 轻量本地包打包脚本
# SPDX-License-Identifier: GPL-3.0-only
#
# 输入一份网页资源（目录 / 官方发行 zip / tar.gz），输出一个装完就能用的 tar.gz：
#
#   dist/zundamon-sprite-editor-<版本>-linux-x64.tar.gz
#     └── zundamon-sprite-editor-<版本>/
#           ├── install.sh / uninstall.sh / zundamon-sprite-editor.desktop.in
#           ├── res/app-icon.png
#           ├── VERSION
#           └── web/            ← 静态页与素材（index.html 在这一层）
#
# 仓库里不放二进制和素材：这个脚本的作用就是把「官方发行包里的网页」和「仓库里的脚本」
# 拼到一起，交给 CI 在发版时跑一遍（和 Windows 那边的 build-installer.ps1 一个思路）。
#
# 用法：
#   ./build-tarball.sh --src ../../Win.zun1.7.1.zip --version 1.7.1
#   ./build-tarball.sh --src "../../android(HbuilderX)" --version 1.7.2-rc --out /tmp
#   ./build-tarball.sh --src ... --version 1.7.1 --self-test   # 打完就地装一遍再卸掉

set -eu

APP_ID="zundamon-sprite-editor"
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)

SRC=""
VERSION=""
OUT_DIR="$REPO_ROOT/dist"
SELF_TEST=0

say() { printf '%s\n' "$*"; }
step() { printf '· %s\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*" >&2; }
die() { printf '\033[31mx %s\033[0m\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
    case "$1" in
        --src) SRC="${2:-}"; shift 2 ;;
        --version) VERSION="${2:-}"; shift 2 ;;
        --out) OUT_DIR="${2:-}"; shift 2 ;;
        --self-test) SELF_TEST=1; shift ;;
        -h|--help) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) die "不认识的参数：$1" ;;
    esac
done

[ -n "$SRC" ] || die "要 --src（含 index.html 的目录，或官方发行 zip）
  例：--src ../../Win.zun1.7.1.zip"
[ -e "$SRC" ] || die "来源不存在：$SRC"

if [ -z "$VERSION" ]; then
    VERSION=$(git -C "$REPO_ROOT" describe --tags --always 2>/dev/null || printf '0.0.0')
    warn "没给 --version，用 $VERSION"
fi

staging=$(mktemp -d "${TMPDIR:-/tmp}/zse-pack.XXXXXX")
trap 'rm -rf "$staging"' EXIT

# ---------- 解来源，找含 index.html 的那一层 ----------
src_dir=""
case "$SRC" in
    *.zip)
        command -v unzip >/dev/null 2>&1 || die "解 zip 需要 unzip"
        unzip -q "$SRC" -d "$staging/src" || die "解压失败：$SRC"
        src_dir="$staging/src"
        ;;
    *.tar.gz|*.tgz)
        mkdir -p "$staging/src"
        tar -xzf "$SRC" -C "$staging/src" || die "解压失败：$SRC"
        src_dir="$staging/src"
        ;;
    *)
        [ -d "$SRC" ] || die "不认识的来源：$SRC"
        src_dir="$SRC"
        ;;
esac

if [ -f "$src_dir/index.html" ]; then
    web_src="$src_dir"
else
    hit=$(find "$src_dir" -maxdepth 3 -name index.html -type f 2>/dev/null | head -n 1 || true)
    [ -n "$hit" ] || die "来源里找不到 index.html：$SRC"
    web_src=$(dirname "$hit")
fi
step "网页资源：$web_src"

# ---------- 拼目录 ----------
pkg_name="$APP_ID-$VERSION"
pkg_root="$staging/pkg/$pkg_name"
mkdir -p "$pkg_root/res"

cp -a "$web_src" "$pkg_root/web"
[ -f "$pkg_root/web/index.html" ] || die "复制后没有 index.html"

install -m 755 "$SCRIPT_DIR/install.sh" "$pkg_root/install.sh"
install -m 755 "$SCRIPT_DIR/uninstall.sh" "$pkg_root/uninstall.sh"
install -m 644 "$SCRIPT_DIR/zundamon-sprite-editor.desktop.in" "$pkg_root/zundamon-sprite-editor.desktop.in"
install -m 644 "$SCRIPT_DIR/README.md" "$pkg_root/README.md"

icon=""
for cand in "$SCRIPT_DIR/res/app-icon.png" "$REPO_ROOT/assets/app-icon.png"; do
    [ -f "$cand" ] && { icon="$cand"; break; }
done
[ -n "$icon" ] || die "找不到图标（res/app-icon.png 或 assets/app-icon.png）"
install -m 644 "$icon" "$pkg_root/res/app-icon.png"

printf '%s\n' "$VERSION" > "$pkg_root/VERSION"

# ---------- 打包 ----------
mkdir -p "$OUT_DIR"
out_file="$OUT_DIR/$pkg_name-linux-x64.tar.gz"
tar -C "$staging/pkg" -czf "$out_file" "$pkg_name"

size_mb=$(du -m "$out_file" | cut -f1)
step "产出：$out_file（${size_mb} MB）"

# ---------- 可选自测：解出来装一遍，再卸掉 ----------
if [ "$SELF_TEST" -eq 1 ]; then
    test_root=$(mktemp -d "${TMPDIR:-/tmp}/zse-selftest.XXXXXX")
    tar -xzf "$out_file" -C "$test_root"
    pkg="$test_root/$pkg_name"
    step "自测：装到 $test_root/prefix"
    "$pkg/install.sh" --from "$pkg/web" \
        --prefix "$test_root/prefix" \
        --bin-dir "$test_root/bin" \
        --app-dir "$test_root/applications" \
        --icon "$pkg/res/app-icon.png" >/dev/null
    [ -f "$test_root/prefix/web/index.html" ] || die "自测失败：没装出 web/index.html"
    [ -x "$test_root/bin/$APP_ID" ] || die "自测失败：没生成启动器"
    [ -f "$test_root/applications/$APP_ID.desktop" ] || die "自测失败：没生成菜单项"
    if ! "$test_root/bin/$APP_ID" --self-check >/dev/null 2>&1; then
        die "自测失败：启动器 --self-check 没通过"
    fi
    "$test_root/prefix/uninstall.sh" --prefix "$test_root/prefix" \
        --bin-dir "$test_root/bin" --app-dir "$test_root/applications" >/dev/null
    if [ -e "$test_root/prefix/web" ]; then die "自测失败：卸载后 web/ 还在"; fi
    step "自测通过：装 → 启动器 → 卸载"
    rm -rf "$test_root"
fi
