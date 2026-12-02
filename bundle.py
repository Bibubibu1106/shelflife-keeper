#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import math
import struct
import urllib.parse
import zlib
from pathlib import Path
import icon_art

BASE = Path(__file__).resolve().parent
SRC = BASE / "src"


def sd_round_rect(px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float) -> float:
    dx = max(abs(px - cx) - (hw - r), 0.0)
    dy = max(abs(py - cy) - (hh - r), 0.0)
    return math.hypot(dx, dy) - r


def sd_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    h = max(0.0, min(1.0, (pax * bax + pay * bay) / (bax * bax + bay * bay + 1e-9)))
    return math.hypot(pax - bax * h, pay - bay * h)


def make_fridge_dial_png(size: int) -> bytes:
    """使用抗锯齿 SDF 距离场渲染「暖白冰箱 × 鲜期时计倒计时盘」日式极简 PNG"""
    raw = bytearray()
    s = float(size)
    aa = 1.2 / s

    def smoothCov(dist: float) -> float:
        return max(0.0, min(1.0, 0.5 - dist / aa))

    def blend(bg, fg, alpha: float):
        a = max(0.0, min(1.0, alpha))
        return (
            int(bg[0] * (1.0 - a) + fg[0] * a),
            int(bg[1] * (1.0 - a) + fg[1] * a),
            int(bg[2] * (1.0 - a) + fg[2] * a),
        )

    for y in range(size):
        raw.append(0)
        ny = (y + 0.5) / s
        for x in range(size):
            nx = (x + 0.5) / s
            # 1. 亚麻暖灰和纸渐变底座 (#EFECE6 -> #E0DAD0)
            t = nx * 0.45 + ny * 0.55
            col = (
                int(239 * (1 - t) + 224 * t),
                int(236 * (1 - t) + 218 * t),
                int(230 * (1 - t) + 208 * t),
            )

            # 2. 底部柔和落影
            d_shadow = math.hypot((nx - 0.5) / 0.23, (ny - 0.865) / 0.035) - 1.0
            if d_shadow < 0.25:
                sh_a = max(0.0, min(1.0, (0.25 - d_shadow) / 0.45)) * 0.28
                col = blend(col, (180, 172, 160), sh_a)

            # 3. 冰箱圆润主体 (center 0.50, 0.495, hw=0.273, hh=0.367, r=0.13)
            d_fridge = sd_round_rect(nx, ny, 0.50, 0.495, 0.273, 0.367, 0.13)
            if 0.0 < d_fridge < 0.045:
                amb = (1.0 - d_fridge / 0.045) ** 2 * 0.08
                col = blend(col, (43, 41, 39), amb)

            # 冰箱边框与奶油白柜体
            col = blend(col, (216, 210, 199), smoothCov(d_fridge))
            col = blend(col, (253, 252, 250), smoothCov(d_fridge + 0.010))

            # 4. 冰箱上下门水平分缝线 (y = 0.36)
            if d_fridge < -0.008:
                d_seam = abs(ny - 0.360) - 0.0055
                col = blend(col, (226, 221, 211), smoothCov(d_seam))

            # 5. 胡桃木/黄铜竖把手 (x = 0.31)
            d_h1 = sd_round_rect(nx, ny, 0.310, 0.250, 0.014, 0.046, 0.014)
            col = blend(col, (176, 132, 85), smoothCov(d_h1))
            d_h2 = sd_round_rect(nx, ny, 0.310, 0.490, 0.014, 0.070, 0.014)
            col = blend(col, (176, 132, 85), smoothCov(d_h2))

            # 6. 下门「鲜期时计」倒计时圆盘 (center 0.516, 0.610, r = 0.164)
            dcx, dcy, dr = 0.516, 0.610, 0.164
            d_dial = math.hypot(nx - dcx, ny - dcy) - dr
            col = blend(col, (247, 245, 240), smoothCov(d_dial))
            # 表盘细环与若竹绿保鲜进度弧
            d_ring = abs(math.hypot(nx - dcx, ny - dcy) - dr) - 0.012
            if d_ring < aa:
                ang = math.atan2(ny - dcy, nx - dcx)  # -pi..pi, -pi/2 is 12 o'clock
                # 顺时针从 12点 (-pi/2) 到 8点 (+5*pi/6)
                in_arc = (ang >= -math.pi * 0.5) or (ang <= -math.pi * 0.85)
                ring_c = (91, 122, 94) if in_arc else (226, 221, 211)
                col = blend(col, ring_c, smoothCov(d_ring))

            # 墨黑分针 (指向 12 点)
            d_hand = sd_segment(nx, ny, dcx, dcy, dcx, dcy - 0.095) - 0.009
            col = blend(col, (43, 41, 39), smoothCov(d_hand))

            # 若竹绿保鲜嫩叶时针 (指向 3 点方向)
            d_l1 = math.hypot(nx - (dcx + 0.058), ny - (dcy - 0.036)) - 0.068
            d_l2 = math.hypot(nx - (dcx + 0.058), ny - (dcy + 0.036)) - 0.068
            d_leaf = max(d_l1, d_l2)
            col = blend(col, (91, 122, 94), smoothCov(d_leaf))

            # 中心轴芯
            d_dot = math.hypot(nx - dcx, ny - dcy) - 0.018
            col = blend(col, (43, 41, 39), smoothCov(d_dot))

            raw.extend((col[0], col[1], col[2], 255))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def build_all():
    icon_svg = icon_art.build_shelflife_icon_svg()
    (BASE / "icon.svg").write_text(icon_svg, encoding="utf-8")
    (BASE / "apple-touch-icon.png").write_bytes(make_fridge_dial_png(180))
    (BASE / "icon-192.png").write_bytes(make_fridge_dial_png(192))

    tpl = (SRC / "template.html").read_text(encoding="utf-8")
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    store_js = (SRC / "store.js").read_text(encoding="utf-8")
    sync_js = (SRC / "sync.js").read_text(encoding="utf-8")
    app_js = (SRC / "app.js").read_text(encoding="utf-8")

    (BASE / "styles.css").write_text(css, encoding="utf-8")
    (BASE / "store.js").write_text(store_js, encoding="utf-8")
    (BASE / "sync.js").write_text(sync_js, encoding="utf-8")
    (BASE / "app.js").write_text(app_js, encoding="utf-8")

    logo_data_uri = "data:image/svg+xml;utf8," + urllib.parse.quote(icon_svg.strip())

    html = tpl.replace('src="icon.svg"', f'src="{logo_data_uri}"')
    html = html.replace("<!-- BUILD_CSS_INJECT -->", f"<style>\n{css}\n</style>")
    html = html.replace(
        "<!-- BUILD_JS_INJECT -->",
        f"<script>\n{store_js}\n</script>\n<script>\n{sync_js}\n</script>\n<script>\n{app_js}\n</script>",
    )
    (BASE / "index.html").write_text(html, encoding="utf-8")
    print("Built 赏味志 (v3.0 Japanese Minimalist) index.html and icons successfully.")


if __name__ == "__main__":
    build_all()
