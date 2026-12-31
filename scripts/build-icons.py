"""Generate MRGA platform icons (PNG, ICNS, ICO) and installer artwork (DMG, NSIS)."""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = REPO_ROOT / "build"


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in candidates:
        p = Path(path)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def build_squircle_icon(source_path: Path) -> Image.Image:
    raw = Image.open(source_path).convert("RGBA")
    side = min(raw.width, raw.height)
    left = (raw.width - side) // 2
    top = (raw.height - side) // 2
    square = raw.crop((left, top, left + side, top + side)).resize((1024, 1024), Image.Resampling.LANCZOS)

    # macOS standard inner safe box (~824x824 centered inside 1024x1024 canvas, ~10% margin)
    inner_size = 824
    margin = (1024 - inner_size) // 2
    radius = int(inner_size * 0.225)

    inner = square.resize((inner_size, inner_size), Image.Resampling.LANCZOS)

    # Supersampled mask for razor-sharp anti-aliased rounded corners
    ss = 4
    mask_hi = Image.new("L", (inner_size * ss, inner_size * ss), 0)
    mdraw = ImageDraw.Draw(mask_hi)
    mdraw.rounded_rectangle(
        [0, 0, inner_size * ss - 1, inner_size * ss - 1],
        radius=radius * ss,
        fill=255,
    )
    mask = mask_hi.resize((inner_size, inner_size), Image.Resampling.LANCZOS)

    # Subtle ambient drop shadow beneath the icon tile
    canvas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    shadow_alpha = Image.new("L", (1024, 1024), 0)
    shadow_alpha.paste(mask.point(lambda p: int(p * 0.34)), (margin, margin + 12))
    shadow_alpha = shadow_alpha.filter(ImageFilter.GaussianBlur(radius=18))
    shadow = Image.new("RGBA", (1024, 1024), (0, 0, 0, 255))
    shadow.putalpha(shadow_alpha)
    canvas = Image.alpha_composite(canvas, shadow)

    # Paste masked squircle emblem
    emblem = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    emblem.paste(inner, (margin, margin), mask)

    # Subtle crisp rim highlight so the dark tile reads cleanly on dark docks
    rim_hi = Image.new("RGBA", (inner_size * ss, inner_size * ss), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rim_hi)
    rdraw.rounded_rectangle(
        [ss, ss, inner_size * ss - ss - 1, inner_size * ss - ss - 1],
        radius=radius * ss,
        outline=(255, 255, 255, 58),
        width=ss * 2,
    )
    rim = rim_hi.resize((inner_size, inner_size), Image.Resampling.LANCZOS)
    rim_layer = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    rim_layer.paste(rim, (margin, margin), mask)

    canvas = Image.alpha_composite(canvas, emblem)
    canvas = Image.alpha_composite(canvas, rim_layer)
    return canvas


def save_icns(icon_1024: Image.Image, out_path: Path) -> None:
    iconset = BUILD_DIR / "MRGA.iconset"
    if iconset.exists():
        shutil.rmtree(iconset)
    iconset.mkdir(parents=True, exist_ok=True)

    specs = [
        ("icon_16x16.png", 16),
        ("icon_16x16@2x.png", 32),
        ("icon_32x32.png", 32),
        ("icon_32x32@2x.png", 64),
        ("icon_128x128.png", 128),
        ("icon_128x128@2x.png", 256),
        ("icon_256x256.png", 256),
        ("icon_256x256@2x.png", 512),
        ("icon_512x512.png", 512),
        ("icon_512x512@2x.png", 1024),
    ]
    for filename, px in specs:
        resized = icon_1024.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(iconset / filename, format="PNG")

    try:
        subprocess.run(
            ["/usr/bin/iconutil", "-c", "icns", str(iconset), "-o", str(out_path)],
            check=True,
        )
    finally:
        if iconset.exists():
            shutil.rmtree(iconset)


def save_ico(icon_1024: Image.Image, out_path: Path) -> None:
    # Crop slightly tighter for Windows ICO so small 16px/24px/32px taskbar icons fill cleanly
    crop = icon_1024.crop((80, 80, 944, 944)).resize((512, 512), Image.Resampling.LANCZOS)
    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    crop.save(out_path, format="ICO", sizes=sizes)


def build_dmg_background(scale: int) -> Image.Image:
    w, h = 660 * scale, 400 * scale
    img = Image.new("RGBA", (w, h), (19, 20, 22, 255))
    draw = ImageDraw.Draw(img)

    # Subtle obsidian depth gradient
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(23 - 6 * t)
        g = int(24 - 6 * t)
        b = int(28 - 7 * t)
        draw.line([(0, y), (w, y)], fill=(r, g, b, 255))

    # Slim terracotta-orange accent bar across the top
    draw.rectangle([0, 0, w, 5 * scale], fill=(224, 109, 59, 255))

    # Subtle hairline border panel
    draw.rounded_rectangle(
        [24 * scale, 98 * scale, w - 24 * scale, h - 54 * scale],
        radius=12 * scale,
        fill=(25, 27, 30, 255),
        outline=(43, 47, 54, 255),
        width=max(1, scale),
    )

    serif_paths = [
        "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
        "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
        "/System/Library/Fonts/NewYork.ttf",
    ]
    sans_paths = [
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    sans_bold_paths = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/HelveticaNeue.ttc",
    ]

    title_font = load_font(serif_paths, 30 * scale)
    subtitle_font = load_font(sans_paths, 13 * scale)
    hint_font = load_font(sans_bold_paths, 12 * scale)

    # Top title and subtitle centered
    title = "MRGA"
    tb = draw.textbbox((0, 0), title, font=title_font)
    tw = tb[2] - tb[0]
    draw.text(((w - tw) // 2, 24 * scale), title, fill=(236, 238, 239, 255), font=title_font)

    subtitle = "Misha's Reddit Great Again"
    sb = draw.textbbox((0, 0), subtitle, font=subtitle_font)
    sw = sb[2] - sb[0]
    draw.text(((w - sw) // 2, 62 * scale), subtitle, fill=(154, 161, 169, 255), font=subtitle_font)

    # Minimal crisp arrow between MRGA (175, 220) and Applications (485, 220)
    cy = 220 * scale
    ax1 = 268 * scale
    ax2 = 392 * scale
    stroke = max(2, 3 * scale)
    arrow_color = (224, 109, 59, 255)
    draw.line([(ax1, cy), (ax2 - 8 * scale, cy)], fill=arrow_color, width=stroke)
    head = [
        (ax2, cy),
        (ax2 - 14 * scale, cy - 10 * scale),
        (ax2 - 14 * scale, cy + 10 * scale),
    ]
    draw.polygon(head, fill=arrow_color)

    # Footer hint
    hint = "Drag MRGA into Applications"
    hb = draw.textbbox((0, 0), hint, font=hint_font)
    hw = hb[2] - hb[0]
    draw.text(((w - hw) // 2, h - 35 * scale), hint, fill=(154, 161, 169, 255), font=hint_font)

    return img.convert("RGB")


def build_nsis_sidebar(icon_1024: Image.Image) -> Image.Image:
    w, h = 164, 314
    img = Image.new("RGB", (w, h), (19, 20, 22))
    draw = ImageDraw.Draw(img)

    # Vertical terracotta-to-obsidian gradient
    for y in range(h):
        t = y / (h - 1)
        if t < 0.55:
            p = t / 0.55
            r = int(180 - 124 * p)
            g = int(74 - 42 * p)
            b = int(34 - 10 * p)
        else:
            p = (t - 0.55) / 0.45
            r = int(56 - 37 * p)
            g = int(32 - 12 * p)
            b = int(24 - 2 * p)
        draw.line([(0, y), (w, y)], fill=(r, g, b))

    # Crisp divider on right edge
    draw.line([(w - 1, 0), (w - 1, h)], fill=(43, 47, 54))

    small_icon = icon_1024.resize((96, 96), Image.Resampling.LANCZOS)
    img.paste(small_icon, ((w - 96) // 2, 54), small_icon)

    serif_font = load_font(
        [
            "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
            "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
        ],
        24,
    )
    sub_font = load_font(
        [
            "/System/Library/Fonts/Supplemental/Arial.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
        ],
        10,
    )

    tb = draw.textbbox((0, 0), "MRGA", font=serif_font)
    draw.text(((w - (tb[2] - tb[0])) // 2, 162), "MRGA", fill=(236, 238, 239), font=serif_font)

    line1 = "Misha's Reddit"
    line2 = "Great Again"
    b1 = draw.textbbox((0, 0), line1, font=sub_font)
    b2 = draw.textbbox((0, 0), line2, font=sub_font)
    draw.text(((w - (b1[2] - b1[0])) // 2, 198), line1, fill=(218, 205, 196), font=sub_font)
    draw.text(((w - (b2[2] - b2[0])) // 2, 212), line2, fill=(218, 205, 196), font=sub_font)

    return img


def build_nsis_header(icon_1024: Image.Image) -> Image.Image:
    w, h = 150, 57
    img = Image.new("RGB", (w, h), (19, 20, 22))
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, w, 3], fill=(224, 109, 59))
    draw.line([(0, h - 1), (w, h - 1)], fill=(43, 47, 54))

    small_icon = icon_1024.resize((40, 40), Image.Resampling.LANCZOS)
    img.paste(small_icon, (w - 40 - 10, (h - 40) // 2 + 1), small_icon)
    return img


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: build_icons_and_art.py <source_icon_path>")
    src = Path(sys.argv[1])
    if not src.exists():
        raise SystemExit(f"Source icon not found: {src}")

    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    icon_1024 = build_squircle_icon(src)

    icon_1024.save(BUILD_DIR / "icon.png", format="PNG")
    save_icns(icon_1024, BUILD_DIR / "icon.icns")
    save_ico(icon_1024, BUILD_DIR / "icon.ico")

    build_dmg_background(1).save(BUILD_DIR / "dmg-background.png", format="PNG")
    build_dmg_background(2).save(BUILD_DIR / "dmg-background@2x.png", format="PNG")

    build_nsis_sidebar(icon_1024).save(BUILD_DIR / "nsis-sidebar.bmp", format="BMP")
    build_nsis_header(icon_1024).save(BUILD_DIR / "nsis-header.bmp", format="BMP")

    print("Generated build assets successfully:")
    for p in sorted(BUILD_DIR.iterdir()):
        print(f"  {p.name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
