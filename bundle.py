#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import math
import struct
import zlib
from pathlib import Path
import icon_art

BASE = Path(__file__).resolve().parent
SRC = BASE / "src"


def make_cabinet_shield_png(size: int) -> bytes:
    """绘制「物期管家 · 储物柜保质Icon」高清 PNG (用于 iOS apple-touch-icon 与 Android 桌面图标)"""
    raw = bytearray()
    s = float(size)
    for y in range(size):
        raw.append(0)
        ny = y / s
        for x in range(size):
            nx = x / s
            # 1. 薄荷绿 -> 冰川蓝渐变底色 (#0F766E -> #0284C7)
            t = nx * 0.52 + ny * 0.48
            r = int(15 * (1 - t) + 2 * t)
            g = int(118 * (1 - t) + 132 * t)
            b = int(110 * (1 - t) + 199 * t)

            # 2. 白色分格储物柜主体 (nx: 0.18~0.74, ny: 0.14~0.82)
            if 0.18 <= nx <= 0.74 and 0.14 <= ny <= 0.82:
                r, g, b = 248, 253, 252
                # 上左冷藏格 (冰蓝)
                if 0.22 <= nx <= 0.44 and 0.19 <= ny <= 0.45:
                    r, g, b = 224, 242, 254
                    # 格内牛奶盒小贴纸
                    if 0.29 <= nx <= 0.37 and 0.25 <= ny <= 0.41:
                        r, g, b = 14, 165, 233
                # 上右保鲜格 (薄荷绿)
                if 0.48 <= nx <= 0.70 and 0.19 <= ny <= 0.45:
                    r, g, b = 204, 251, 241
                    # 格内护肤瓶小贴纸
                    if 0.55 <= nx <= 0.63 and 0.25 <= ny <= 0.41:
                        r, g, b = 13, 148, 136
                # 中间柜门分隔线
                if 0.485 <= ny <= 0.505 and 0.21 <= nx <= 0.71:
                    r, g, b = 45, 212, 191
                # 下层储物柜抽屉
                if 0.22 <= nx <= 0.70 and 0.54 <= ny <= 0.77:
                    r, g, b = 240, 253, 250
                    # 抽屉把手
                    if 0.39 <= nx <= 0.53 and 0.58 <= ny <= 0.61:
                        r, g, b = 13, 148, 136
                    # 保质期琥珀进度条
                    if 0.28 <= nx <= 0.64 and 0.67 <= ny <= 0.71:
                        r, g, b = (245, 158, 11) if nx <= 0.54 else (204, 251, 241)

            # 3. 右下角翠绿保质护盾 + 倒计时指针徽章 (中心约 0.72, 0.72)
            dc = math.hypot(nx - 0.72, ny - 0.72)
            if dc <= 0.18:
                if dc >= 0.155:
                    r, g, b = 255, 255, 255
                else:
                    r, g, b = 16, 185, 129
                    # 时钟圆环与指针
                    if 0.085 <= dc <= 0.105:
                        r, g, b = 255, 255, 255
                    if (abs(nx - 0.72) < 0.014 and 0.65 <= ny <= 0.725) or (
                        0.72 <= nx <= 0.775 and abs((ny - 0.72) - (nx - 0.72) * 0.65) < 0.014
                    ):
                        r, g, b = 254, 240, 138

            raw.extend((r, g, b, 255))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def build_all():
    icon_svg = icon_art.build_shelflife_icon_svg()
    (BASE / "icon.svg").write_text(icon_svg, encoding="utf-8")
    (BASE / "apple-touch-icon.png").write_bytes(make_cabinet_shield_png(180))
    (BASE / "icon-192.png").write_bytes(make_cabinet_shield_png(192))

    tpl = (SRC / "template.html").read_text(encoding="utf-8")
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    store_js = (SRC / "store.js").read_text(encoding="utf-8")
    sync_js = (SRC / "sync.js").read_text(encoding="utf-8")
    app_js = (SRC / "app.js").read_text(encoding="utf-8")

    # 同步独立文件到根目录（供 APK assets 与 GitHub Pages 缓存）
    (BASE / "styles.css").write_text(css, encoding="utf-8")
    (BASE / "store.js").write_text(store_js, encoding="utf-8")
    (BASE / "sync.js").write_text(sync_js, encoding="utf-8")
    (BASE / "app.js").write_text(app_js, encoding="utf-8")

    # 生成自包含 index.html（内联 CSS、SVG Logo 与全部 JS，打开零延迟）
    import urllib.parse
    logo_data_uri = "data:image/svg+xml;utf8," + urllib.parse.quote(icon_svg.strip())

    html = tpl.replace('src="icon.svg"', f'src="{logo_data_uri}"')
    html = html.replace("<!-- BUILD_CSS_INJECT -->", f"<style>\n{css}\n</style>")
    html = html.replace(
        "<!-- BUILD_JS_INJECT -->",
        f"<script>\n{store_js}\n</script>\n<script>\n{sync_js}\n</script>\n<script>\n{app_js}\n</script>",
    )
    (BASE / "index.html").write_text(html, encoding="utf-8")
    print("Built index.html, icon.svg, icon-192.png, apple-touch-icon.png successfully.")


if __name__ == "__main__":
    build_all()
