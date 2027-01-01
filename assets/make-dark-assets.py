#!/usr/bin/env python3
"""生成深色模式用的派生素材（源图都是浅色版，改版后可重跑本脚本）。

跑法（在仓库根目录）：
    python3 assets/make-dark-assets.py

产出：
    assets/app-icon-dark.png                                  暗色底的应用图标
    desktop(wpf)/…/zunzun/res/favicon-dark.png    64×64 标签页图标
    desktop(wpf)/…/zunzun/res/no-image-dark.png   预览区暗色占位图
    desktop(wpf)/…/zunzun/res/img/mode_*-dark.png 模式选择弹窗三张配图
    android(HbuilderX)/res/…                      同上四类，安卓端用同一套（路径与桌面一致）
    desktop(wpf)/zunzunWebView2/ico_256x256_dark.ico           深色窗口图标（多尺寸）

只依赖 Pillow。改色都是"保住原画"的思路：
- 图标 / ICO：从圆角方形四角向内泛洪填充，只吃掉浅色低饱和的底图，遇到角色描边就停，
  所以白衬衫、肤色这些浅色仍原样保留；底图换成与 --ui-surface 同色系的深色。
- 占位图：只动左侧文案区（x < 350，右侧是立绘插画，逐像素不动）；
  深绿描边提亮成浅薄荷，badge"深绿底 + 白字"的板子靠连通域面积识别出来，
  换成亮一档的深绿，里面的白字才不会变成浅底浅字。
- 模式配图：整块底板换成同色系的深色，右侧文案按"离底色的距离"反向提亮，
  左侧的立绘 / 图标 / 声波原样保留。
"""
import colorsys
import os
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, 'desktop(wpf)', 'zunzunWebView2', 'zunzun')
# 安卓端的 web 目录结构跟桌面一模一样，暗色素材按同一套文件名落在对应位置，
# 两边共用的 theme.js 才能不改路径直接生效
WEB_ANDROID = os.path.join(ROOT, 'android(HbuilderX)')
WEBS = [WEB, WEB_ANDROID]
ICON = os.path.join(ROOT, 'assets', 'app-icon.png')
ICON_DARK = os.path.join(ROOT, 'assets', 'app-icon-dark.png')
FAVICON_DARK = os.path.join(WEB, 'res', 'favicon-dark.png')
PLACEHOLDER = os.path.join(WEB, 'res', 'no-image.png')
PLACEHOLDER_DARK = os.path.join(WEB, 'res', 'no-image-dark.png')
MODE_IMGS = ['mode_sprite', 'mode_bqb', 'mode_lip']
MODE_DIR = os.path.join(WEB, 'res', 'img')
ICO_DARK = os.path.join(ROOT, 'desktop(wpf)', 'zunzunWebView2', 'ico_256x256_dark.ico')
ICO_SIZES = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)]

PLATE = (32, 36, 41)      # 与 theme.css 的 --ui-surface 同色系


def flood_bg_to_dark(src, dst, lum_min=170, sat_max=0.30):
    """把圆角方形里的浅色底图换成深色板，角色本体不动。"""
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    px = im.load()

    def is_bg(p):
        r, g, b, a = p
        if a < 200:
            return False
        return min(r, g, b) >= lum_min and (max(r, g, b) - min(r, g, b)) <= 255 * sat_max

    seen = bytearray(w * h)
    q = deque()
    for x0, y0 in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
                   (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if is_bg(px[x0, y0]):
            seen[y0 * w + x0] = 1
            q.append((x0, y0))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                i = ny * w + nx
                if not seen[i] and is_bg(px[nx, ny]):
                    seen[i] = 1
                    q.append((nx, ny))

    out = im.copy()
    opx = out.load()
    for y in range(h):
        for x in range(w):
            if seen[y * w + x]:
                opx[x, y] = PLATE + (px[x, y][3],)
    out.save(dst)
    return out.size


def darken_placeholder(src, dst, split_x=350, ink_v_max=150, plate_min_area=400):
    """把占位图左侧文案改成深色模式配色，右侧插画原样保留。"""
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    px = im.load()

    def is_dark_ink(p):
        r, g, b, a = p
        if a < 24:
            return False
        return max(r, g, b) <= ink_v_max and g >= r and g >= b

    ink = bytearray(w * h)
    for y in range(h):
        for x in range(split_x):
            if is_dark_ink(px[x, y]):
                ink[y * w + x] = 1

    # badge 底板 = 面积够大、宽高像"牌子"的连通域；文字笔画都是小连通域
    plate = bytearray(w * h)
    seen = bytearray(w * h)
    for y0 in range(h):
        for x0 in range(split_x):
            i0 = y0 * w + x0
            if not ink[i0] or seen[i0]:
                continue
            q = deque([(x0, y0)])
            seen[i0] = 1
            cells = []
            while q:
                x, y = q.popleft()
                cells.append((x, y))
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < split_x and 0 <= ny < h:
                            ni = ny * w + nx
                            if ink[ni] and not seen[ni]:
                                seen[ni] = 1
                                q.append((nx, ny))
            xs = [c[0] for c in cells]
            ys = [c[1] for c in cells]
            if len(cells) >= plate_min_area and max(xs) - min(xs) + 1 >= 60 and max(ys) - min(ys) + 1 >= 10:
                for x, y in cells:
                    plate[y * w + x] = 1

    out = im.copy()
    opx = out.load()
    for y in range(h):
        for x in range(split_x):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if plate[y * w + x]:
                opx[x, y] = (40, 110, 66, a)                    # 牌子底：亮一档的深绿
            elif is_dark_ink((r, g, b, a)):
                t = min(1.0, max(0.0, (max(r, g, b) - 40) / max(1, ink_v_max - 40)))
                opx[x, y] = (int(198 + 34 * (1 - t)), int(238 + 16 * (1 - t)),
                             int(202 + 30 * (1 - t)), a)        # 描边：浅薄荷
            elif g > r + 20 and g > b + 20 and max(r, g, b) > ink_v_max:
                opx[x, y] = (min(255, int(r * 1.15 + 30)), min(255, int(g * 1.1 + 6)),
                             min(255, int(b * 1.2 + 26)), a)    # 不太暗的绿条：略提亮
    out.save(dst)
    return out.size


def darken_mode_card(src, dst, keep_x_max=112, plate_tol=26, plate_l=0.14, plate_s=0.28):
    """模式配图：底板换深色，右侧文案反向提亮，左侧图形区不动。"""
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    px = im.load()
    plate = px[w // 2, 0]          # 顶边中点就是底板色
    ph, pl, ps = colorsys.rgb_to_hls(plate[0] / 255, plate[1] / 255, plate[2] / 255)
    dark_plate = tuple(round(c * 255) for c in colorsys.hls_to_rgb(ph, plate_l, plate_s))

    out = im.copy()
    opx = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if max(abs(r - plate[0]), abs(g - plate[1]), abs(b - plate[2])) <= plate_tol:
                opx[x, y] = dark_plate + (a,)
                continue
            if x <= keep_x_max:     # 左侧图形区（立绘 / 图标 / 声波）原样保留
                continue
            hh, ll, ss = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            # 明度按"离底色的距离"反向映射：底色越浅、字越暗，反过来字就越亮；
            # 直接 1-L 反相会让蓝色（本身明度就中等）压得太暗，这里补一档偏移
            nl = max(0.30, min(0.96, 0.38 + (pl - ll) * 0.95))
            opx[x, y] = tuple(round(c * 255) for c in
                              colorsys.hls_to_rgb(hh, nl, min(1.0, ss * 1.05))) + (a,)
    out.save(dst)
    return out.size, plate, dark_plate


if __name__ == '__main__':
    print('icon      ', flood_bg_to_dark(ICON, ICON_DARK))
    ico_img = Image.open(ICON_DARK).convert('RGBA')
    for web in WEBS:
        fav = os.path.join(web, 'res', 'favicon-dark.png')
        ico_img.resize((64, 64), Image.LANCZOS).save(fav)
        print('favicon   ', fav)
    ico_img.save(ICO_DARK, format='ICO', sizes=ICO_SIZES)
    print('ico       ', ICO_DARK)
    for web in WEBS:
        print('placeholder', darken_placeholder(os.path.join(web, 'res', 'no-image.png'),
                                                  os.path.join(web, 'res', 'no-image-dark.png')))
        mode_dir = os.path.join(web, 'res', 'img')
        for name in MODE_IMGS:
            print('mode      ', darken_mode_card(os.path.join(mode_dir, name + '.png'),
                                                 os.path.join(mode_dir, name + '-dark.png')))
