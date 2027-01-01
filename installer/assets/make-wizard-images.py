#!/usr/bin/env python3
"""生成安装向导用的图片（wizard-light.png 等四个）。

用法（在仓库根目录执行，需要 Pillow）：
    python3 installer/assets/make-wizard-images.py

字体不写死在某一个系统上：按 Linux / macOS / Windows 的常见路径依次找，
也可以用环境变量 ZSE_FONT_LATIN / ZSE_FONT_CJK 直接指定。找不到会明确报错，
而不是静默画出一张没有字的图。

产出（都写在 installer/assets/ 下，直接提交进仓库，编译时不需要 Python）：
    wizard-light.png         向导左侧大图，浅色模式
    wizard-dark.png          向导左侧大图，深色模式（WizardStyle=dynamic 时用）
    wizard-small-light.png   右上角小徽标，浅色模式
    wizard-small-dark.png    右上角小徽标，深色模式

尺寸按 Inno Setup 6.6+ 的显示区取：大图 202x386、小图 58x58（100% DPI），
这里都按 2 倍出图（404x772 / 116x116），缩到各 DPI 档位都够清晰。
"""

import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ICON = os.path.join(ROOT, "assets", "app-icon.png")

# 拉丁字母与中文各找一个字体；三平台都列上，找得到哪个用哪个
LATIN_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",          # Debian / Ubuntu
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",                      # Arch
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",                   # Fedora
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",             # macOS
    "C:/Windows/Fonts/arialbd.ttf",                                  # Windows
]
CJK_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",           # Debian / Ubuntu
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",                # Arch / Fedora
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",                  # 文泉驿兜底
    "/System/Library/Fonts/PingFang.ttc",                            # macOS
    "C:/Windows/Fonts/msyhbd.ttc",                                   # Windows 微软雅黑
]


def pick_font(candidates, env_key, what):
    """环境变量优先，其次按候选列表第一个存在的路径。"""
    env = os.environ.get(env_key)
    if env:
        if not os.path.exists(env):
            raise SystemExit(f"{env_key} 指向的字体不存在：{env}")
        return env
    for path in candidates:
        if os.path.exists(path):
            return path
    raise SystemExit(
        f"找不到{what}字体，试过：\n  " + "\n  ".join(candidates) +
        f"\n可以用环境变量 {env_key}=/path/to/font 指定一个。"
    )


FONT_LATIN = pick_font(LATIN_CANDIDATES, "ZSE_FONT_LATIN", "拉丁")
FONT_CJK = pick_font(CJK_CANDIDATES, "ZSE_FONT_CJK", "中文")

BIG = (404, 772)      # 202x386 @2x，比例 164:314
SMALL = (116, 116)    # 58x58 @2x

LIGHT = {
    "bg_top": (247, 253, 249),
    "bg_bottom": (176, 222, 192),
    "ink": (24, 62, 43),
    "ink_soft": (72, 112, 88),
    "ring": (255, 255, 255, 90),
    "chip": (255, 255, 255, 200),
    "shadow": (24, 62, 43, 60),
    "badge": (255, 255, 255),
    "badge_edge": (176, 222, 192),
}

DARK = {
    "bg_top": (10, 20, 15),
    "bg_bottom": (22, 62, 42),
    "ink": (222, 245, 230),
    "ink_soft": (178, 226, 200),
    "ring": (255, 255, 255, 26),
    "chip": (255, 255, 255, 34),
    "shadow": (0, 0, 0, 120),
    "badge": (16, 34, 25),
    "badge_edge": (52, 116, 82),
}


def vertical_gradient(size, top, bottom):
    w, h = size
    img = Image.new("RGB", size, top)
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(h - 1, 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        draw.line([(0, y), (w, y)], fill=color)
    return img


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return mask


def load_icon(side):
    icon = Image.open(ICON).convert("RGBA")
    icon = icon.resize((side, side), Image.LANCZOS)
    return icon


def drop_shadow(canvas, box, radius, palette):
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer = Image.new("RGBA", (box[2] - box[0], box[3] - box[1]), (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle(
        [0, 0, layer.size[0] - 1, layer.size[1] - 1], radius=radius, fill=palette["shadow"]
    )
    layer = layer.filter(ImageFilter.GaussianBlur(14))
    shadow.paste(layer, (box[0], box[1] + 8), layer)
    return Image.alpha_composite(canvas, shadow)


def draw_big(palette):
    w, h = BIG
    canvas = vertical_gradient(BIG, palette["bg_top"], palette["bg_bottom"]).convert("RGBA")

    decor = Image.new("RGBA", BIG, (0, 0, 0, 0))
    d = ImageDraw.Draw(decor)
    # 右上角同心圆弧，淡淡的，别抢主体
    for i in range(4):
        r = 150 + i * 46
        d.ellipse([w - r, -r + 40, w + r, r + 40], outline=palette["ring"], width=2)
    # 左下角点阵
    for gx in range(0, 120, 22):
        for gy in range(h - 190, h - 70, 22):
            d.ellipse([gx, gy, gx + 3, gy + 3], fill=palette["ring"])
    canvas = Image.alpha_composite(canvas, decor)

    icon_side = 296
    x = (w - icon_side) // 2
    y = 96
    canvas = drop_shadow(canvas, (x, y, x + icon_side, y + icon_side), 56, palette)
    icon = load_icon(icon_side)
    canvas.alpha_composite(icon, (x, y))

    draw = ImageDraw.Draw(canvas)
    latin = ImageFont.truetype(FONT_LATIN, 36)
    cjk = ImageFont.truetype(FONT_CJK, 31, index=0)
    tiny = ImageFont.truetype(FONT_LATIN, 20)

    def centered(text, font, top, fill):
        box = draw.textbbox((0, 0), text, font=font)
        draw.text(((w - (box[2] - box[0])) / 2 - box[0], top), text, font=font, fill=fill)

    centered("Zundamon", latin, 452, palette["ink"])
    centered("Sprite Editor", latin, 500, palette["ink"])
    centered("俊达萌立绘编辑器", cjk, 568, palette["ink_soft"])

    # 底部小标：GPL-3.0
    label = "GPL-3.0"
    box = draw.textbbox((0, 0), label, font=tiny)
    tw, th = box[2] - box[0], box[3] - box[1]
    pad_x, pad_y = 18, 10
    chip_w, chip_h = tw + pad_x * 2, th + pad_y * 2
    chip_x, chip_y = (w - chip_w) // 2, 668
    chip = Image.new("RGBA", (chip_w, chip_h), (0, 0, 0, 0))
    ImageDraw.Draw(chip).rounded_rectangle(
        [0, 0, chip_w - 1, chip_h - 1], radius=chip_h // 2, fill=palette["chip"]
    )
    canvas.alpha_composite(chip, (chip_x, chip_y))
    draw = ImageDraw.Draw(canvas)
    draw.text(
        (chip_x + pad_x - box[0], chip_y + pad_y - box[1]),
        label,
        font=tiny,
        fill=palette["ink_soft"],
    )
    return canvas.convert("RGB")


def draw_small(palette):
    side = SMALL[0]
    canvas = Image.new("RGBA", SMALL, (0, 0, 0, 0))
    badge = Image.new("RGBA", SMALL, (0, 0, 0, 0))
    ImageDraw.Draw(badge).rounded_rectangle(
        [0, 0, side - 1, side - 1], radius=22, fill=palette["badge"]
    )
    canvas.alpha_composite(badge)
    icon = load_icon(side - 14)
    canvas.alpha_composite(icon, (7, 7))
    edge = Image.new("RGBA", SMALL, (0, 0, 0, 0))
    ImageDraw.Draw(edge).rounded_rectangle(
        [0, 0, side - 1, side - 1], radius=22, outline=palette["badge_edge"], width=2
    )
    canvas.alpha_composite(edge)
    return canvas.convert("RGB")


def main():
    draw_big(LIGHT).save(os.path.join(HERE, "wizard-light.png"), optimize=True)
    draw_big(DARK).save(os.path.join(HERE, "wizard-dark.png"), optimize=True)
    draw_small(LIGHT).save(os.path.join(HERE, "wizard-small-light.png"), optimize=True)
    draw_small(DARK).save(os.path.join(HERE, "wizard-small-dark.png"), optimize=True)
    print("ok")


if __name__ == "__main__":
    main()
