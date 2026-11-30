"""產生 BY-005 golden fixture：合成圖片（自繪，無外部素材授權問題）→ 現有 Python 引擎 convert.py → JSON。

用法：python scripts/golden/make_golden.py
輸出：tests/golden/images/*.png（原圖）與 tests/golden/*.golden.json（Python 引擎結果）。
`resize-*` 以外的 fixture：圖片尺寸＝網格尺寸，LANCZOS 縮放是恆等，只比對顏色匹配與統計。
`resize-*` fixture（BY-006）：原圖大於網格，比對 Pillow LANCZOS（含 RGBA 預乘）與 TS 移植。
"""
import base64
import csv
import json
import math
import random
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[2]
CONVERT = ROOT / "scripts" / "convert.py"
OUT = ROOT / "tests" / "golden"
IMAGES = OUT / "images"


def logo():
    im = Image.new("RGBA", (24, 24), (255, 255, 255, 255))
    d = ImageDraw.Draw(im)
    d.ellipse((3, 3, 20, 20), fill=(230, 57, 70, 255))
    d.rectangle((9, 9, 14, 14), fill=(255, 214, 10, 255))
    d.line((0, 23, 23, 0), fill=(29, 53, 87, 255), width=1)
    return im


def portrait():
    im = Image.new("RGBA", (28, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((4, 3, 23, 28), fill=(241, 194, 158, 255))
    d.rectangle((4, 2, 23, 9), fill=(70, 45, 30, 255))
    for x in (10, 17):
        d.point((x, 15), fill=(20, 20, 20, 255))
        d.point((x, 14), fill=(255, 255, 255, 255))
    d.line((11, 22, 16, 22), fill=(190, 80, 90, 255))
    return im


def transparent_edges():
    im = Image.new("RGBA", (20, 16), (0, 0, 0, 0))
    px = im.load()
    for y in range(16):
        for x in range(20):
            alpha = min(255, max(0, int(255 * (1 - abs(x - 9.5) / 10))))
            px[x, y] = (40, 120, 200, alpha)
    return im


def gradient():
    im = Image.new("RGBA", (32, 32))
    px = im.load()
    for y in range(32):
        for x in range(32):
            px[x, y] = (x * 8, y * 8, 255 - (x + y) * 4, 255)
    return im


def line_art():
    im = Image.new("RGBA", (24, 24), (255, 255, 255, 255))
    d = ImageDraw.Draw(im)
    d.rectangle((2, 2, 21, 21), outline=(0, 0, 0, 255))
    d.line((2, 2, 21, 21), fill=(0, 0, 0, 255))
    d.line((12, 2, 12, 21), fill=(60, 60, 60, 255))
    return im


def flat_text():
    im = Image.new("RGBA", (36, 20), (122, 199, 79, 255))
    d = ImageDraw.Draw(im)
    d.text((3, 4), "BY 1", fill=(255, 255, 255, 255))
    return im


def extreme_aspect():
    im = Image.new("RGBA", (60, 4))
    px = im.load()
    for x in range(60):
        for y in range(4):
            px[x, y] = (int(127 + 127 * math.sin(x / 6)), 90, int(127 + 127 * math.cos(x / 9)), 255)
    return im


def noise_photo():
    rng = random.Random(20261130)
    im = Image.new("RGBA", (40, 40))
    px = im.load()
    for y in range(40):
        for x in range(40):
            px[x, y] = (rng.randrange(256), rng.randrange(256), rng.randrange(256), 255)
    return im


def dense_200():
    im = Image.new("RGBA", (200, 200))
    px = im.load()
    for y in range(200):
        for x in range(200):
            px[x, y] = ((x // 25) * 36, (y // 25) * 36, ((x + y) // 50) * 50, 255 if (x - 100) ** 2 + (y - 100) ** 2 < 95 ** 2 else 0)
    return im




def big_photo():
    # 220×160：平滑漸層＋高頻條紋＋半透明圓，用來測縮放
    im = Image.new("RGBA", (220, 160))
    px = im.load()
    for y in range(160):
        for x in range(220):
            r = int(128 + 120 * math.sin(x / 11.0))
            g = int(128 + 120 * math.cos(y / 7.0))
            b = (x * 3 + y * 5) % 256
            a = 255
            if (x - 160) ** 2 + (y - 60) ** 2 < 40 ** 2:
                a = 90 + (x + y) % 120
            if x < 30 and y % 4 < 2:
                r, g, b = 10, 10, 10
            px[x, y] = (r, g, b, a)
    return im


def tall_logo():
    # 60×300：高度縮得比寬度多兩倍以上，走 Pillow「先垂直後水平」路徑
    im = Image.new("RGBA", (60, 300), (255, 255, 255, 0))
    d = ImageDraw.Draw(im)
    for i in range(0, 300, 30):
        d.ellipse((5, i + 2, 55, i + 28), fill=(30 + i % 200, 90, 200 - i % 150, 255))
    return im


def run_case(name, factory, brand, max_colors, grid=None):
    image = factory()
    path = IMAGES / f"{name}.png"
    image.save(path, optimize=True)
    with Image.open(path) as opened:
        rgba = opened.convert("RGBA")
        src_width, src_height = rgba.size
        raw = rgba.tobytes()
    width, height = grid or (src_width, src_height)
    resized_b64 = None
    if (width, height) != (src_width, src_height):
        # 與 convert.py 同一步驟：exif_transpose → RGBA → LANCZOS
        with Image.open(path) as opened:
            resized = ImageOps.exif_transpose(opened).convert("RGBA").resize((width, height), Image.Resampling.LANCZOS)
            resized_b64 = base64.b64encode(zlib.compress(resized.tobytes(), 9)).decode("ascii")
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "out"
        subprocess.run(
            [sys.executable, str(CONVERT), str(path), "--output", str(out), "--brand", brand,
             "--width", str(width), "--height", str(height), "--max-colors", str(max_colors)],
            check=True, capture_output=True,
        )
        usage = json.loads((out / "usage.json").read_text(encoding="utf-8"))
        with (out / "coordinates.csv").open(encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))
    assert len(rows) == width * height
    cells = [row["code"] or None for row in rows]
    deltas = [float(row["delta_e00"]) if row["delta_e00"] else None for row in rows]
    golden = {
        "fixture": name,
        "image": f"images/{name}.png",
        "engine": {"name": "ymzz-bead-atlas convert.py", "settings": usage["settings"]},
        "brand": brand,
        "maxColors": max_colors,
        "background": usage["settings"]["background"],
        "width": width,
        "height": height,
        "sourceWidth": src_width,
        "sourceHeight": src_height,
        "pixelsRgbaDeflateBase64": base64.b64encode(zlib.compress(raw, 9)).decode("ascii"),
        **({"resizedRgbaDeflateBase64": resized_b64} if resized_b64 else {}),
        "cells": cells,
        "deltaE00": deltas,
        "materials": [{"code": m["code"], "count": m["bead_count"], "referenceHex": m["reference_hex"]} for m in usage["materials"]],
        "metrics": {
            "totalBeads": usage["local_usage"]["placed_beads"],
            "emptyCells": usage["local_usage"]["blank_cells"],
            "usedColors": usage["local_usage"]["used_colors"],
            "meanDeltaE00": usage["match_quality"]["mean_delta_e00"],
            "maxDeltaE00": usage["match_quality"]["max_delta_e00"],
        },
    }
    (OUT / f"{name}.golden.json").write_text(json.dumps(golden, ensure_ascii=False) + "\n", encoding="utf-8")
    return name, width, height, golden["metrics"]


CASES = [
    ("logo", logo, "mard", 32),
    ("portrait-transparent", portrait, "perler", 16),
    ("transparent-edges", transparent_edges, "hama", 8),
    ("gradient", gradient, "artkal_s", 0),
    ("line-art", line_art, "mard", 4),
    ("flat-text", flat_text, "hama_mini", 32),
    ("extreme-aspect", extreme_aspect, "perler_mini", 12),
    ("noise-photo", noise_photo, "mard", 24),
    ("dense-200", dense_200, "artkal_s", 32),
    ("resize-photo-48", big_photo, "mard", 24, (48, 35)),
    ("resize-photo-up-300", logo, "perler", 8, (100, 100)),
    ("resize-tall-12x60", tall_logo, "hama", 12, (12, 60)),
    ("resize-tall-vfirst-20x20", tall_logo, "hama", 12, (20, 20)),
    ("resize-dense-200-to-64", dense_200, "artkal_s", 32, (64, 64)),
]


def main():
    IMAGES.mkdir(parents=True, exist_ok=True)
    for case in CASES:
        print(run_case(*case))


if __name__ == "__main__":
    main()
