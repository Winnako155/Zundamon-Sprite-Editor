#!/usr/bin/env python3
"""生成深色模式用的两枚派生素材（源图都是浅色版，改版后可重跑本脚本）。

跑法（在仓库根目录）：
    python3 assets/make-dark-assets.py

产出：
    assets/app-icon-dark.png                              暗色底的应用图标
    desktop(wpf)/zunzunWebView2/zunzun/res/favicon-dark.png  64×64 标签页图标
    desktop(wpf)/zunzunWebView2/zunzun/res/no-image-dark.png 预览区暗色占位图

只依赖 Pillow。两处改色都是"保住原画"的思路：
- 图标：从圆角方形四角向内泛洪填充，只吃掉浅色低饱和的底图，遇到角色描边就停，
  所以白衬衫、肤色这些浅色仍原样保留；底图换成与 --ui-surface 同色系的深色。
- 占位图：只动左侧文案区（x < 350，右侧是立绘插画，逐像素不动）；
  深绿描边提亮成浅薄荷，badge"深绿底 + 白字"的板子靠连通域面积识别出来，
  换成亮一档的深绿，里面的白字才不会变成浅底浅字。
"""
import os
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, 'desktop(wpf)', 'zunzunWebView2', 'zunzun')
ICON = os.path.join(ROOT, 'assets', 'app-icon.png')
ICON_DARK = os.path.join(ROOT, 'assets', 'app-icon-dark.png')
FAVICON_DARK = os.path.join(WEB, 'res', 'favicon-dark.png')
PLACEHOLDER = os.path.join(WEB, 'res', 'no-image.png')
PLACEHOLDER_DARK = os.path.join(WEB, 'res', 'no-image-dark.png')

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


if __name__ == '__main__':
    print('icons  ', flood_bg_to_dark(ICON, ICON_DARK))
    Image.open(ICON_DARK).convert('RGBA').resize((64, 64), Image.LANCZOS).save(FAVICON_DARK)
    print('favicon', FAVICON_DARK)
    print('placeholder', darken_placeholder(PLACEHOLDER, PLACEHOLDER_DARK))
