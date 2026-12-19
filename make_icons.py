#!/usr/bin/env python3
"""Generates PNG/ICO icons (favicon, Google Search icon, Search Console, PWA, apple-touch, social card)
from the SVG logo using the pre-installed Chromium (Playwright). Run once, or after changing the logo:
    python3 make_icons.py
Output goes to src/assets/icons/ and is copied to dist/ by build.py."""
import asyncio
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).parent.resolve()
sys.path.insert(0, str(ROOT))
import config as C                                 # noqa: E402
from icons import favicon_svg, maskable_svg, og_svg  # noqa: E402
from playwright.async_api import async_playwright    # noqa: E402

OUT = ROOT / "src" / "assets" / "icons"
OUT.mkdir(parents=True, exist_ok=True)


async def shot(browser, svg, w, h, path, transparent=True):
    page = await browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    await page.set_content(f'<html><body style="margin:0;background:transparent">'
                           f'<div style="width:{w}px;height:{h}px">{svg.replace("<svg ", f"<svg width={chr(34)}{w}{chr(34)} height={chr(34)}{h}{chr(34)} ", 1)}</div></body></html>')
    await page.screenshot(path=str(path), omit_background=transparent)
    await page.close()


def make_ico(pngs, dest):
    imgs = [(s, Path(p).read_bytes()) for s, p in pngs]
    head = struct.pack("<HHH", 0, 1, len(imgs))
    off = 6 + 16 * len(imgs)
    ent, data = b"", b""
    for s, b in imgs:
        ent += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(b), off + len(data))
        data += b
    Path(dest).write_bytes(head + ent + data)


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch()
        fav = favicon_svg()
        for s in (16, 32, 48, 96, 144, 192, 512):
            await shot(br, fav, s, s, OUT / (f"icon-{s}.png" if s >= 144 else f"favicon-{s}.png"))
        await shot(br, fav, 180, 180, OUT / "apple-touch-icon.png", transparent=False)
        await shot(br, maskable_svg(), 512, 512, OUT / "maskable-512.png", transparent=False)
        await shot(br, og_svg(C.BIZ["name"], C.BIZ["tagline"] + " - Blue Dart partner"), 1200, 630, OUT / "og-default.png", transparent=False)
        await br.close()
    make_ico([(16, OUT / "favicon-16.png"), (32, OUT / "favicon-32.png"), (48, OUT / "favicon-48.png")], OUT / "favicon.ico")
    (OUT / "favicon.svg").write_text(favicon_svg())
    print("icons written to", OUT)


asyncio.run(main())
