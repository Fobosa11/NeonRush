#!/usr/bin/env python3
"""Neon Rush — генератор иконки приложения (PNG mipmap) без внешних ассетов."""
import os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android", "res")
S = 768
SS = 4  # supersample

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def make_icon():
    W = S * SS
    img = Image.new("RGBA", (W, W), (6, 3, 15, 255))
    d = ImageDraw.Draw(img)

    # vertical gradient sky
    for y in range(W):
        t = y / W
        if t < 0.5:
            c = lerp((36, 10, 66), (120, 18, 96), t / 0.5)
        else:
            c = lerp((255, 92, 150), (12, 5, 26), min(1.0, (t - 0.5) / 0.45))
        d.line([(0, y), (W, y)], fill=c + (255,))

    # horizon glow
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-W * 0.3, W * 0.38, W * 1.3, W * 0.9], fill=(255, 70, 160, 170))
    glow = glow.filter(ImageFilter.GaussianBlur(W * 0.09))
    img.alpha_composite(glow)

    # synthwave sun with stripes
    sun = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun)
    r = int(W * 0.30)
    cx, cy = W // 2, int(W * 0.55)
    sd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 214, 140, 255))
    sd.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(255, 250, 230, 255), width=int(W * 0.012))
    sun = sun.filter(ImageFilter.GaussianBlur(W * 0.004))
    mask = Image.new("L", (W, W), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    for i in range(9):
        yy = cy + int(r * (0.08 + i * 0.105))
        hh = max(2, int(W * 0.006 + i * W * 0.0022))
        md.rectangle([cx - r, yy, cx + r, yy + hh], fill=0)
    sun.putalpha(Image.composite(sun.getchannel("A"), Image.new("L", (W, W), 0), mask))
    img.alpha_composite(sun)

    # ground
    gd2 = ImageDraw.Draw(img)
    gd2.rectangle([0, int(W * 0.62), W, W], fill=(10, 4, 24, 255))
    # perspective grid
    for i in range(-8, 9):
        x0 = W // 2 + i * W * 0.16
        gd2.line([(x0, W), (W // 2 + i * W * 0.012, int(W * 0.62))], fill=(255, 58, 160, 70), width=int(W * 0.004))
    for i in range(1, 9):
        y = int(W * 0.62 + (W * 0.38) * (i / 8.0) ** 2.1)
        gd2.line([(0, y), (W, y)], fill=(255, 58, 160, 55), width=int(W * 0.003))

    # big neon N
    font = None
    for name in ("segoeuib.ttf", "seguisb.ttf", "ariblk.ttf", "arialbd.ttf"):
        p = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", name)
        if os.path.exists(p):
            font = ImageFont.truetype(p, int(W * 0.66))
            break
    if font is None:
        font = ImageFont.load_default()

    text = "N"
    tmp = Image.new("L", (W, W), 0)
    td = ImageDraw.Draw(tmp)
    bbox = td.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (W - tw) // 2 - bbox[0]
    ty = int(W * 0.30) - bbox[1]
    td.text((tx, ty), text, font=font, fill=255)

    grad = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gdd = ImageDraw.Draw(grad)
    for y in range(W):
        t = y / W
        c = lerp((150, 250, 255), (255, 70, 165), min(1.0, max(0.0, (t - 0.15) / 0.75)))
        gdd.line([(0, y), (W, y)], fill=c + (255,))

    # glow layers (pink behind + cyan in front)
    for color, blur, alpha in (((255, 58, 160), 0.045, 200), ((63, 233, 255), 0.022, 180)):
        layer = Image.new("RGBA", (W, W), color + (0,))
        layer.putalpha(tmp.point(lambda v: int(v * alpha / 255)))
        layer = layer.filter(ImageFilter.GaussianBlur(W * blur))
        img.alpha_composite(layer)

    img.paste(grad, (0, 0), tmp)

    # top light streak
    streak = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sdd = ImageDraw.Draw(streak)
    sdd.line([(W * 0.16, W * 0.18), (W * 0.84, W * 0.08)], fill=(255, 255, 255, 90), width=int(W * 0.008))
    streak = streak.filter(ImageFilter.GaussianBlur(W * 0.012))
    img.alpha_composite(streak)

    # subtle vignette
    vig = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    vd.ellipse([-W * 0.15, -W * 0.15, W * 1.15, W * 1.15], fill=(0, 0, 0, 0))
    vig = vig.filter(ImageFilter.GaussianBlur(W * 0.1))
    return img.resize((S, S), Image.LANCZOS)

def main():
    icon = make_icon()
    sizes = {"mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96,
             "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192}
    for folder, px in sizes.items():
        out_dir = os.path.join(RES, folder)
        os.makedirs(out_dir, exist_ok=True)
        icon.resize((px, px), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher.png"), "PNG", optimize=True)
        print("icon", folder, px)
    # preview for the docs
    docs = os.path.join(ROOT, "docs")
    os.makedirs(docs, exist_ok=True)
    icon.save(os.path.join(docs, "icon-512.png"), "PNG")

if __name__ == "__main__":
    main()
